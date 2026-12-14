package agent

import (
	"strings"
	"sync"
	"time"

	"github.com/Zennixxx/project-zen-editor/internal/logx"
)

const batchInterval = 30 * time.Millisecond

// batcher joins small text deltas into one event per interval.
type batcher struct {
	interval time.Duration
	send     func(kind, text string)

	mu    sync.Mutex
	kind  string
	buf   strings.Builder
	timer *time.Timer
}

func newBatcher(interval time.Duration, send func(kind, text string)) *batcher {
	return &batcher{interval: interval, send: send}
}

// add queues a delta. A delta of another kind first flushes what is queued, so order is kept.
func (b *batcher) add(kind, text string) {
	if text == "" {
		return
	}
	b.mu.Lock()
	defer b.mu.Unlock()
	if b.kind != kind {
		b.flushLocked()
		b.kind = kind
	}
	b.buf.WriteString(text)
	if b.timer == nil {
		b.timer = time.AfterFunc(b.interval, func() {
			defer logx.Recover("agent.batch")
			b.flush()
		})
	}
}

func (b *batcher) flush() {
	b.mu.Lock()
	defer b.mu.Unlock()
	b.flushLocked()
}

func (b *batcher) flushLocked() {
	if b.timer != nil {
		b.timer.Stop()
		b.timer = nil
	}
	if b.buf.Len() == 0 {
		return
	}
	text := b.buf.String()
	b.buf.Reset()
	b.send(b.kind, text)
}
