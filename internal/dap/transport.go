package dap

import (
	"bufio"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"sync"

	"github.com/Zennixxx/project-zen-editor/internal/logx"
)

var errConnClosed = errors.New("debug adapter connection closed")

type conn struct {
	r       io.ReadCloser
	w       io.WriteCloser
	closeFn func() error
	onEvent func(dapEvent)
	onClose func(error)

	writeMu sync.Mutex
	seqMu   sync.Mutex
	nextSeq int
	pending map[int]chan *dapResponse
	closed  bool

	closeOnce sync.Once
}

func newConn(r io.ReadCloser, w io.WriteCloser, closeFn func() error, onEvent func(dapEvent), onClose func(error)) *conn {
	c := &conn{
		r:       r,
		w:       w,
		closeFn: closeFn,
		onEvent: onEvent,
		onClose: onClose,
		nextSeq: 1,
		pending: map[int]chan *dapResponse{},
	}
	logx.Go("dap.read", c.readLoop)
	return c
}

func (c *conn) readLoop() {
	br := bufio.NewReaderSize(c.r, 32*1024)
	var loopErr error
	for {
		body, err := readMessage(br)
		if err != nil {
			loopErr = err
			break
		}
		var hdr protocolMessage
		if err := json.Unmarshal(body, &hdr); err != nil {
			continue
		}
		switch hdr.Type {
		case "response":
			var resp dapResponse
			if err := json.Unmarshal(body, &resp); err != nil {
				continue
			}
			c.seqMu.Lock()
			ch := c.pending[resp.RequestSeq]
			delete(c.pending, resp.RequestSeq)
			c.seqMu.Unlock()
			if ch != nil {
				ch <- &resp
				close(ch)
			}
		case "event":
			var ev dapEvent
			if err := json.Unmarshal(body, &ev); err != nil {
				continue
			}
			if c.onEvent != nil {
				c.onEvent(ev)
			}
		}
	}

	c.seqMu.Lock()
	c.closed = true
	pending := c.pending
	c.pending = map[int]chan *dapResponse{}
	c.seqMu.Unlock()
	for _, ch := range pending {
		close(ch)
	}
	if c.onClose != nil {
		c.onClose(loopErr)
	}
}

func (c *conn) callAsync(command string, args any) (<-chan *dapResponse, error) {
	c.seqMu.Lock()
	if c.closed {
		c.seqMu.Unlock()
		return nil, errConnClosed
	}
	seq := c.nextSeq
	c.nextSeq++
	ch := make(chan *dapResponse, 1)
	c.pending[seq] = ch
	c.seqMu.Unlock()

	req := dapRequest{
		Seq:       seq,
		Type:      "request",
		Command:   command,
		Arguments: args,
	}
	data, err := json.Marshal(req)
	if err != nil {
		c.dropPending(seq)
		return nil, fmt.Errorf("marshal %s: %w", command, err)
	}

	c.writeMu.Lock()
	err = writeMessage(c.w, data)
	c.writeMu.Unlock()
	if err != nil {
		c.dropPending(seq)
		return nil, fmt.Errorf("send %s: %w", command, err)
	}
	return ch, nil
}

func (c *conn) dropPending(seq int) {
	c.seqMu.Lock()
	ch := c.pending[seq]
	delete(c.pending, seq)
	c.seqMu.Unlock()
	if ch != nil {
		close(ch)
	}
}

func (c *conn) call(ctx context.Context, command string, args any, out any) error {
	ch, err := c.callAsync(command, args)
	if err != nil {
		return err
	}
	select {
	case resp, ok := <-ch:
		if !ok || resp == nil {
			return errConnClosed
		}
		if !resp.Success {
			if resp.Message != "" {
				return fmt.Errorf("%s: %s", command, resp.Message)
			}
			return fmt.Errorf("%s failed", command)
		}
		if out != nil && len(resp.Body) > 0 {
			if err := json.Unmarshal(resp.Body, out); err != nil {
				return fmt.Errorf("decode %s response: %w", command, err)
			}
		}
		return nil
	case <-ctx.Done():
		return ctx.Err()
	}
}

func (c *conn) close() error {
	var err error
	c.closeOnce.Do(func() {
		if c.w != nil {
			_ = c.w.Close()
		}
		if c.r != nil {
			_ = c.r.Close()
		}
		if c.closeFn != nil {
			err = c.closeFn()
		}
	})
	return err
}
