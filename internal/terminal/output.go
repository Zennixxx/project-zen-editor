package terminal

import (
	"strings"
	"sync"
	"sync/atomic"
	"time"
	"unicode/utf8"

	"github.com/Zennixxx/project-zen-editor/internal/logx"
)

const (
	flushInterval = 8 * time.Millisecond
	flushSize     = 64 << 10
	ringLimit     = 1 << 20
	pauseAbove    = 512 << 10
	resumeBelow   = 128 << 10
	ackValve      = 5 * time.Second
	valveTick     = 100 * time.Millisecond
)

// splitUTF8 cuts an incomplete multi-byte sequence off the end of b.
func splitUTF8(b []byte) (complete, rest []byte) {
	for i := len(b) - 1; i >= 0 && i >= len(b)-(utf8.UTFMax-1); i-- {
		if !utf8.RuneStart(b[i]) {
			continue
		}
		if !utf8.FullRune(b[i:]) {
			return b[:i], b[i:]
		}
		break
	}
	return b, nil
}

// sanitize turns every invalid byte into U+FFFD.
func sanitize(b []byte) string {
	if utf8.Valid(b) {
		return string(b)
	}
	var sb strings.Builder
	sb.Grow(len(b))
	for len(b) > 0 {
		r, size := utf8.DecodeRune(b)
		if r == utf8.RuneError && size == 1 {
			sb.WriteRune(utf8.RuneError)
		} else {
			sb.Write(b[:size])
		}
		b = b[size:]
	}
	return sb.String()
}

type chunk struct {
	seq  uint64
	data string
}

// ring keeps the newest chunks, up to roughly limit bytes, for replay.
type ring struct {
	limit  int
	chunks []chunk
	size   int
}

func (r *ring) add(seq uint64, data string) {
	r.chunks = append(r.chunks, chunk{seq, data})
	r.size += len(data)
	drop := 0
	for drop < len(r.chunks)-1 && r.size > r.limit {
		r.size -= len(r.chunks[drop].data)
		r.chunks[drop] = chunk{}
		drop++
	}
	r.chunks = r.chunks[drop:]
}

func (r *ring) snapshot() Snapshot {
	if len(r.chunks) == 0 {
		return Snapshot{}
	}
	var sb strings.Builder
	sb.Grow(r.size)
	for _, c := range r.chunks {
		sb.WriteString(c.data)
	}
	return Snapshot{Data: sb.String(), Seq: r.chunks[len(r.chunks)-1].seq}
}

// flow decides when the reader must pause because the view lags behind.
type flow struct {
	high, low int
	valve     time.Duration
	pending   []sentChunk
	unacked   int
	paused    bool
	// valveOpen disables pausing after a stall until the next Ack arrives.
	valveOpen bool
	lastAck   time.Time
}

type sentChunk struct {
	seq  uint64
	size int
}

func (f *flow) sent(seq uint64, size int, now time.Time) {
	f.pending = append(f.pending, sentChunk{seq, size})
	f.unacked += size
	if f.unacked > f.high && !f.paused && !f.valveOpen {
		f.paused = true
		f.lastAck = now
	}
}

func (f *flow) ack(seq uint64, now time.Time) {
	drop := 0
	for drop < len(f.pending) && f.pending[drop].seq <= seq {
		f.unacked -= f.pending[drop].size
		drop++
	}
	f.pending = f.pending[drop:]
	f.lastAck = now
	f.valveOpen = false
	if f.paused && f.unacked < f.low {
		f.paused = false
	}
}

// blocked reports whether the reader must wait; it also lets a stalled view go after the valve time.
func (f *flow) blocked(now time.Time) bool {
	if f.paused && now.Sub(f.lastAck) >= f.valve {
		f.paused = false
		f.valveOpen = true
		f.pending = nil
		f.unacked = 0
	}
	return f.paused
}

// output batches what the reader produces into chunks and keeps the replay state.
type output struct {
	emit func(seq uint64, data string)

	flushMu sync.Mutex // keeps emits in seq order

	mu      sync.Mutex
	pending []byte
	timer   *time.Timer
	seq     uint64
	ring    ring
	flow    flow
	closed  bool
	wake    chan struct{}

	lastWrite atomic.Int64
}

func newOutput(emit func(seq uint64, data string)) *output {
	return &output{
		emit: emit,
		ring: ring{limit: ringLimit},
		flow: flow{high: pauseAbove, low: resumeBelow, valve: ackValve},
		wake: make(chan struct{}, 1),
	}
}

func (o *output) write(b []byte) {
	o.lastWrite.Store(time.Now().UnixNano())
	o.mu.Lock()
	if o.closed {
		o.mu.Unlock()
		return
	}
	o.pending = append(o.pending, b...)
	full := len(o.pending) >= flushSize
	if !full && o.timer == nil {
		o.timer = time.AfterFunc(flushInterval, func() {
			defer logx.Recover("terminal.flush")
			o.mu.Lock()
			o.timer = nil
			o.mu.Unlock()
			o.flush(false)
		})
	}
	o.mu.Unlock()
	if full {
		o.flush(false)
	}
}

// flush emits the pending bytes as one chunk; final also emits an incomplete trailing rune.
func (o *output) flush(final bool) {
	o.flushMu.Lock()
	defer o.flushMu.Unlock()

	o.mu.Lock()
	if o.closed || len(o.pending) == 0 {
		o.mu.Unlock()
		return
	}
	complete, rest := o.pending, []byte(nil)
	if !final {
		complete, rest = splitUTF8(o.pending)
	}
	if len(complete) == 0 {
		o.mu.Unlock()
		return
	}
	data := sanitize(complete)
	o.pending = append(o.pending[:0], rest...)
	o.seq++
	seq := o.seq
	o.ring.add(seq, data)
	o.flow.sent(seq, len(data), time.Now())
	o.mu.Unlock()

	o.emit(seq, data)
}

// waitReadable blocks while the view lags behind. It returns false once the output is closed.
func (o *output) waitReadable() bool {
	for {
		o.mu.Lock()
		closed, blocked := o.closed, o.flow.blocked(time.Now())
		o.mu.Unlock()
		if closed {
			return false
		}
		if !blocked {
			return true
		}
		select {
		case <-o.wake:
		case <-time.After(valveTick):
		}
	}
}

// idleFor reports how long ago output last arrived.
func (o *output) idleFor() time.Duration {
	last := o.lastWrite.Load()
	if last == 0 {
		return time.Hour
	}
	return time.Since(time.Unix(0, last))
}

func (o *output) ack(seq uint64) {
	o.mu.Lock()
	o.flow.ack(seq, time.Now())
	o.mu.Unlock()
	o.signal()
}

func (o *output) snapshot() Snapshot {
	o.mu.Lock()
	defer o.mu.Unlock()
	return o.ring.snapshot()
}

func (o *output) close() {
	o.mu.Lock()
	o.closed = true
	if o.timer != nil {
		o.timer.Stop()
		o.timer = nil
	}
	o.mu.Unlock()
	o.signal()
}

func (o *output) signal() {
	select {
	case o.wake <- struct{}{}:
	default:
	}
}
