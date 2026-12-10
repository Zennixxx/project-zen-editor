//go:build !windows

package proc

import (
	"bytes"
	"context"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"
)

type collector struct {
	mu  sync.Mutex
	buf bytes.Buffer
}

func (c *collector) String() string {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.buf.String()
}

func collect(p *PTY) *collector {
	c := &collector{}
	go func() {
		data := make([]byte, 4096)
		for {
			n, err := p.Read(data)
			c.mu.Lock()
			c.buf.Write(data[:n])
			c.mu.Unlock()
			if err != nil {
				return
			}
		}
	}()
	return c
}

func waitFor(t *testing.T, c *collector, want string) string {
	t.Helper()
	deadline := time.Now().Add(10 * time.Second)
	for {
		if out := c.String(); strings.Contains(out, want) {
			return out
		}
		if time.Now().After(deadline) {
			t.Fatalf("output %q never contained %q", c.String(), want)
		}
		time.Sleep(10 * time.Millisecond)
	}
}

func TestPTYEchoRoundTrip(t *testing.T) {
	p, err := StartPTY(context.Background(), "/bin/cat", nil, PTYOptions{Cols: 100, Rows: 30})
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = p.Close() }()
	defer func() { _ = p.Kill() }()
	out := collect(p)

	if _, err := p.Write([]byte("hello pty\n")); err != nil {
		t.Fatal(err)
	}
	waitFor(t, out, "hello pty")
	if err := p.Resize(120, 40); err != nil {
		t.Fatal(err)
	}
}

func TestPTYExitCode(t *testing.T) {
	p, err := StartPTY(context.Background(), "/bin/sh", []string{"-c", "exit 7"}, PTYOptions{})
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = p.Close() }()
	collect(p)
	if code := p.Wait(); code != 7 {
		t.Fatalf("exit code = %d, want 7", code)
	}
}

func TestPTYKillTerminatesTree(t *testing.T) {
	p, err := StartPTY(context.Background(), "/bin/sh", []string{"-c", "sleep 60 & echo child=$!; wait"}, PTYOptions{})
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = p.Close() }()
	out := collect(p)

	text := waitFor(t, out, "child=")
	rest := text[strings.Index(text, "child=")+len("child="):]
	for len(rest) == 0 || !strings.ContainsAny(rest, "\r\n") {
		time.Sleep(10 * time.Millisecond)
		text = out.String()
		rest = text[strings.Index(text, "child=")+len("child="):]
	}
	pid, err := strconv.Atoi(strings.TrimSpace(rest))
	if err != nil {
		t.Fatalf("child pid from %q: %v", rest, err)
	}
	if !alive(pid) {
		t.Fatal("child is not running before the kill")
	}

	if err := p.Kill(); err != nil {
		t.Fatal(err)
	}
	p.Wait()
	deadline := time.Now().Add(10 * time.Second)
	for alive(pid) {
		if time.Now().After(deadline) {
			t.Fatalf("grandchild %d survived", pid)
		}
		time.Sleep(20 * time.Millisecond)
	}
}

func TestPTYContextCancelKills(t *testing.T) {
	ctx, cancel := context.WithCancel(context.Background())
	p, err := StartPTY(ctx, "/bin/cat", nil, PTYOptions{})
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = p.Close() }()
	collect(p)
	cancel()
	done := make(chan struct{})
	go func() { p.Wait(); close(done) }()
	select {
	case <-done:
	case <-time.After(10 * time.Second):
		t.Fatal("process survived context cancellation")
	}
}

func TestPTYKillReachesJobControlledOrphans(t *testing.T) {
	// With job control the subshell's background job gets its own process group and is orphaned.
	script := "set -m; (sleep 4321 & echo orphan=$!); sleep 4322"
	p, err := StartPTY(context.Background(), "/bin/sh", []string{"-c", script}, PTYOptions{})
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = p.Close() }()
	out := collect(p)

	var text string
	deadline := time.Now().Add(10 * time.Second)
	for {
		text = out.String()
		if i := strings.Index(text, "orphan="); i >= 0 && strings.ContainsAny(text[i:], "\r\n") {
			text = text[i+len("orphan="):]
			break
		}
		if time.Now().After(deadline) {
			t.Fatalf("orphan pid never reported: %q", text)
		}
		time.Sleep(10 * time.Millisecond)
	}
	pid, err := strconv.Atoi(strings.TrimSpace(strings.SplitN(text, "\n", 2)[0]))
	if err != nil {
		t.Fatalf("orphan pid from %q: %v", text, err)
	}
	if !alive(pid) {
		t.Fatal("orphan is not running before the kill")
	}

	if err := p.Kill(); err != nil {
		t.Fatal(err)
	}
	p.Wait()
	deadline = time.Now().Add(10 * time.Second)
	for alive(pid) {
		if time.Now().After(deadline) {
			t.Fatalf("orphan %d survived", pid)
		}
		time.Sleep(20 * time.Millisecond)
	}
}
