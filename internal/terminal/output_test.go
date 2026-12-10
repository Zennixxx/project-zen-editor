package terminal

import (
	"strings"
	"sync"
	"testing"
	"time"
	"unicode/utf8"
)

func TestSplitUTF8KeepsIncompleteRune(t *testing.T) {
	euro := []byte("€") // 3 bytes
	cases := []struct {
		name           string
		in             []byte
		complete, rest int
	}{
		{"ascii", []byte("abc"), 3, 0},
		{"whole rune", append([]byte("a"), euro...), 4, 0},
		{"one byte of three", append([]byte("a"), euro[:1]...), 1, 1},
		{"two bytes of three", append([]byte("a"), euro[:2]...), 1, 2},
		{"only a lead byte", euro[:1], 0, 1},
		{"stray continuation byte", []byte{'a', 0x80}, 2, 0},
		{"empty", nil, 0, 0},
	}
	for _, tc := range cases {
		complete, rest := splitUTF8(tc.in)
		if len(complete) != tc.complete || len(rest) != tc.rest {
			t.Errorf("%s: got %d+%d bytes, want %d+%d", tc.name, len(complete), len(rest), tc.complete, tc.rest)
		}
	}
}

func TestSanitizeReplacesInvalidBytes(t *testing.T) {
	got := sanitize([]byte{'a', 0xff, 0xfe, 'b'})
	if got != "a��b" || !utf8.ValidString(got) {
		t.Fatalf("sanitize = %q", got)
	}
}

func TestRingTrimsToChunkBoundaries(t *testing.T) {
	r := ring{limit: 10}
	for seq := uint64(1); seq <= 5; seq++ {
		r.add(seq, strings.Repeat("x", 4))
	}
	snap := r.snapshot()
	if snap.Seq != 5 || len(snap.Data) != 8 {
		t.Fatalf("snapshot = %d bytes, seq %d; want 8 bytes, seq 5", len(snap.Data), snap.Seq)
	}

	r = ring{limit: 3}
	r.add(1, "abcdef")
	if snap := r.snapshot(); snap.Data != "abcdef" || snap.Seq != 1 {
		t.Fatalf("an oversized newest chunk must be kept: %+v", snap)
	}
	if (&ring{limit: 3}).snapshot() != (Snapshot{}) {
		t.Fatal("empty ring must give an empty snapshot")
	}
}

func TestFlowPausesAndResumes(t *testing.T) {
	now := time.Unix(1000, 0)
	f := flow{high: 100, low: 20, valve: time.Second}
	f.sent(1, 60, now)
	if f.blocked(now) {
		t.Fatal("blocked below the high mark")
	}
	f.sent(2, 60, now)
	if !f.blocked(now) {
		t.Fatal("not blocked above the high mark")
	}
	f.ack(1, now)
	if !f.blocked(now) || f.unacked != 60 {
		t.Fatalf("resumed too early: unacked = %d", f.unacked)
	}
	f.ack(2, now)
	if f.blocked(now) || f.unacked != 0 {
		t.Fatalf("still blocked after everything was acked: unacked = %d", f.unacked)
	}
}

func TestFlowValveReleasesStalledView(t *testing.T) {
	now := time.Unix(1000, 0)
	f := flow{high: 100, low: 20, valve: time.Second}
	f.sent(1, 200, now)
	if !f.blocked(now.Add(500 * time.Millisecond)) {
		t.Fatal("released before the valve time")
	}
	if f.blocked(now.Add(time.Second)) {
		t.Fatal("still blocked after the valve time")
	}
	f.sent(2, 500, now.Add(2*time.Second))
	if f.blocked(now.Add(2 * time.Second)) {
		t.Fatal("paused again although the view never acked")
	}
	f.ack(2, now.Add(3*time.Second))
	f.sent(3, 500, now.Add(3*time.Second))
	if !f.blocked(now.Add(3 * time.Second)) {
		t.Fatal("flow control did not come back after an ack")
	}
}

type recorder struct {
	mu     sync.Mutex
	seqs   []uint64
	chunks []string
}

func (r *recorder) emit(seq uint64, data string) {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.seqs = append(r.seqs, seq)
	r.chunks = append(r.chunks, data)
}

func (r *recorder) joined() string {
	r.mu.Lock()
	defer r.mu.Unlock()
	return strings.Join(r.chunks, "")
}

func TestOutputNeverSplitsRunesAcrossChunks(t *testing.T) {
	rec := &recorder{}
	o := newOutput(rec.emit)
	euro := []byte("€")
	o.write(append([]byte("a"), euro[:2]...))
	o.flush(false)
	o.write(euro[2:])
	o.flush(false)

	if got := rec.joined(); got != "a€" {
		t.Fatalf("joined = %q", got)
	}
	for _, chunk := range rec.chunks {
		if !utf8.ValidString(chunk) {
			t.Fatalf("chunk %q is not valid UTF-8", chunk)
		}
	}
	if rec.seqs[0] != 1 || rec.seqs[1] != 2 {
		t.Fatalf("seqs = %v", rec.seqs)
	}
	if snap := o.snapshot(); snap.Data != "a€" || snap.Seq != 2 {
		t.Fatalf("snapshot = %+v", snap)
	}
}

func TestOutputFinalFlushEmitsIncompleteRune(t *testing.T) {
	rec := &recorder{}
	o := newOutput(rec.emit)
	o.write([]byte("a\xe2\x82"))
	o.flush(true)
	if got := rec.joined(); got != "a��" {
		t.Fatalf("joined = %q", got)
	}
}

func TestOutputFlushesOnInterval(t *testing.T) {
	rec := &recorder{}
	o := newOutput(rec.emit)
	defer o.close()
	o.write([]byte("one"))
	o.write([]byte("two"))
	deadline := time.Now().Add(2 * time.Second)
	for rec.joined() != "onetwo" {
		if time.Now().After(deadline) {
			t.Fatalf("joined = %q", rec.joined())
		}
		time.Sleep(time.Millisecond)
	}
	if len(rec.chunks) != 1 {
		t.Fatalf("chunks = %q, want one batch", rec.chunks)
	}
}

func TestOutputFlushesWhenFull(t *testing.T) {
	rec := &recorder{}
	o := newOutput(rec.emit)
	defer o.close()
	o.write([]byte(strings.Repeat("x", flushSize)))
	if len(rec.chunks) != 1 || len(rec.chunks[0]) != flushSize {
		t.Fatalf("a full buffer must flush immediately, got %d chunks", len(rec.chunks))
	}
}

func TestOutputReaderWaitsForAck(t *testing.T) {
	o := newOutput(func(uint64, string) {})
	defer o.close()
	o.flow.valve = time.Minute
	for range 9 {
		o.write([]byte(strings.Repeat("x", flushSize)))
	}
	if !o.flow.paused {
		t.Fatal("reader not paused above the high mark")
	}

	resumed := make(chan bool, 1)
	go func() { resumed <- o.waitReadable() }()
	select {
	case <-resumed:
		t.Fatal("waitReadable returned while paused")
	case <-time.After(50 * time.Millisecond):
	}
	o.ack(o.seq)
	select {
	case ok := <-resumed:
		if !ok {
			t.Fatal("waitReadable reported closed after an ack")
		}
	case <-time.After(2 * time.Second):
		t.Fatal("ack did not resume the reader")
	}
}

func TestOutputCloseReleasesWaitingReader(t *testing.T) {
	o := newOutput(func(uint64, string) {})
	o.flow.valve = time.Minute
	for range 9 {
		o.write([]byte(strings.Repeat("x", flushSize)))
	}
	resumed := make(chan bool, 1)
	go func() { resumed <- o.waitReadable() }()
	time.Sleep(20 * time.Millisecond)
	o.close()
	select {
	case ok := <-resumed:
		if ok {
			t.Fatal("waitReadable reported readable after close")
		}
	case <-time.After(2 * time.Second):
		t.Fatal("close did not release the reader")
	}
}
