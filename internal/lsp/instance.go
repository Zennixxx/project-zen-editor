package lsp

import (
	"bufio"
	"context"
	"fmt"
	"io"
	"log/slog"
	"os"
	"sync"
	"sync/atomic"
	"time"

	"github.com/Zennixxx/project-zen-editor/internal/logx"
	"github.com/Zennixxx/project-zen-editor/internal/proc"
)

const (
	shutdownID    = "zen-shutdown"
	stderrBurst   = 20
	stderrMaxLine = 1 << 20
	drainTimeout  = 2 * time.Second
)

// shutdownWait is how long a server gets to answer shutdown and then to exit.
var shutdownWait = 1500 * time.Millisecond

// instance is one running server process.
type instance struct {
	gen   int
	proc  *proc.Process
	stdin *os.File
	wmu   sync.Mutex
	// done is closed once the process and its pipes are gone.
	done     chan struct{}
	ack      chan struct{}
	ackOnce  sync.Once
	stopping atomic.Bool
	lastErr  atomic.Value
}

// startInstance spawns the process and starts its reader goroutines.
// onMessage gets every framed message; onExit runs once after the process is gone.
func startInstance(name string, gen int, exe string, args []string, dir string, onMessage func(*instance, []byte), onExit func(*instance, error)) (*instance, error) {
	inR, inW, err := os.Pipe()
	if err != nil {
		return nil, fmt.Errorf("create stdin pipe: %w", err)
	}
	outR, outW, err := os.Pipe()
	if err != nil {
		_, _ = inR.Close(), inW.Close()
		return nil, fmt.Errorf("create stdout pipe: %w", err)
	}
	errR, errW, err := os.Pipe()
	if err != nil {
		_, _, _, _ = inR.Close(), inW.Close(), outR.Close(), outW.Close()
		return nil, fmt.Errorf("create stderr pipe: %w", err)
	}
	// Plain files go to the child directly, so Wait never blocks on a copying goroutine.
	p, err := proc.Start(context.Background(), exe, args, proc.Options{Dir: dir, Stdin: inR, Stdout: outW, Stderr: errW})
	_, _, _ = inR.Close(), outW.Close(), errW.Close()
	if err != nil {
		_, _, _ = inW.Close(), outR.Close(), errR.Close()
		return nil, fmt.Errorf("start %s: %w", name, err)
	}

	inst := &instance{gen: gen, proc: p, stdin: inW, done: make(chan struct{}), ack: make(chan struct{})}
	readDone := make(chan struct{})
	errDone := make(chan struct{})
	logx.Go("lsp.read."+name, func() {
		defer close(readDone)
		reader := bufio.NewReaderSize(outR, 64<<10)
		for {
			body, err := readMessage(reader)
			if err != nil {
				if !inst.stopping.Load() && err != io.EOF {
					slog.Warn("lsp read", "server", name, "err", err)
				}
				return
			}
			onMessage(inst, body)
		}
	})
	logx.Go("lsp.stderr."+name, func() {
		defer close(errDone)
		logStderr(name, errR, inst)
	})
	logx.Go("lsp.wait."+name, func() {
		err := p.Wait()
		for _, pair := range []struct {
			done <-chan struct{}
			file *os.File
		}{{readDone, outR}, {errDone, errR}} {
			select {
			case <-pair.done:
			case <-time.After(drainTimeout):
				// A leftover child may still hold the pipe open.
			}
			_ = pair.file.Close()
			<-pair.done
		}
		_ = inW.Close()
		close(inst.done)
		onExit(inst, err)
	})
	return inst, nil
}

// logStderr forwards server diagnostics to the log, a bounded number per second.
func logStderr(name string, r io.Reader, inst *instance) {
	sc := bufio.NewScanner(r)
	sc.Buffer(make([]byte, 64<<10), stderrMaxLine)
	windowStart := time.Now()
	shown, dropped := 0, 0
	for sc.Scan() {
		line := sc.Text()
		inst.lastErr.Store(line)
		if time.Since(windowStart) >= time.Second {
			if dropped > 0 {
				slog.Info("lsp stderr suppressed", "server", name, "lines", dropped)
			}
			windowStart, shown, dropped = time.Now(), 0, 0
		}
		if shown < stderrBurst {
			shown++
			slog.Info("lsp stderr", "server", name, "line", line)
		} else {
			dropped++
		}
	}
	_, _ = io.Copy(io.Discard, r)
}

// send writes one message to the server's stdin.
func (i *instance) send(body []byte) error {
	i.wmu.Lock()
	defer i.wmu.Unlock()
	return writeMessage(i.stdin, body)
}

func (i *instance) acknowledgeShutdown() {
	i.ackOnce.Do(func() { close(i.ack) })
}

// shutdown asks the server to exit and kills it when it does not.
func (i *instance) shutdown() {
	i.stopping.Store(true)
	if err := i.send([]byte(`{"jsonrpc":"2.0","id":"` + shutdownID + `","method":"shutdown"}`)); err == nil {
		select {
		case <-i.ack:
		case <-i.done:
		case <-time.After(shutdownWait):
		}
		_ = i.send([]byte(`{"jsonrpc":"2.0","method":"exit"}`))
	}
	select {
	case <-i.done:
		return
	case <-time.After(shutdownWait):
	}
	if err := i.proc.Kill(); err != nil {
		slog.Warn("lsp kill", "err", err)
	}
	select {
	case <-i.done:
	case <-time.After(2 * drainTimeout):
		slog.Warn("lsp server did not exit after kill")
	}
}
