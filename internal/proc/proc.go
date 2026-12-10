// Package proc is the only place that spawns processes. Children never open a
// console window, and killing a process kills its whole tree.
package proc

import (
	"context"
	"errors"
	"fmt"
	"io"
	"os"
	"os/exec"
	"sync"
	"sync/atomic"
	"time"

	"github.com/Zennixxx/project-zen-editor/internal/logx"
)

// ErrTimeout is returned by Wait when the process exceeded Options.Timeout.
var ErrTimeout = errors.New("process timed out")

// Options configures a child process.
type Options struct {
	Dir string
	// Env holds KEY=VALUE pairs added to the current environment.
	Env    []string
	Stdin  io.Reader
	Stdout io.Writer
	Stderr io.Writer
	// Timeout kills the process tree after this long; zero means no limit.
	Timeout time.Duration
}

// Process is a running child and its descendants.
type Process struct {
	cmd      *exec.Cmd
	tree     *tree
	done     chan struct{}
	waitErr  error
	killOnce sync.Once
	killErr  error
	timedOut atomic.Bool
}

// Start launches name. Cancelling ctx kills the whole process tree.
func Start(ctx context.Context, name string, args []string, opts Options) (*Process, error) {
	cmd := exec.Command(name, args...)
	cmd.Dir = opts.Dir
	cmd.Env = append(os.Environ(), opts.Env...)
	cmd.Stdin = opts.Stdin
	cmd.Stdout = opts.Stdout
	cmd.Stderr = opts.Stderr
	configure(cmd)

	if err := cmd.Start(); err != nil {
		return nil, fmt.Errorf("start %s: %w", name, err)
	}
	t, err := adopt(cmd.Process.Pid)
	if err != nil {
		_ = cmd.Process.Kill()
		_ = cmd.Wait()
		return nil, fmt.Errorf("adopt %s: %w", name, err)
	}

	p := &Process{cmd: cmd, tree: t, done: make(chan struct{})}
	logx.Go("proc.wait", func() {
		defer close(p.done)
		p.waitErr = cmd.Wait()
		t.close()
	})
	logx.Go("proc.watch", func() { p.watch(ctx, opts.Timeout) })
	return p, nil
}

func (p *Process) watch(ctx context.Context, timeout time.Duration) {
	var expired <-chan time.Time
	if timeout > 0 {
		timer := time.NewTimer(timeout)
		defer timer.Stop()
		expired = timer.C
	}
	select {
	case <-p.done:
	case <-ctx.Done():
		_ = p.Kill()
	case <-expired:
		p.timedOut.Store(true)
		_ = p.Kill()
	}
}

// Pid returns the root process ID.
func (p *Process) Pid() int { return p.cmd.Process.Pid }

// Kill terminates the process and all of its descendants.
func (p *Process) Kill() error {
	p.killOnce.Do(func() {
		select {
		case <-p.done:
		default:
			p.killErr = p.tree.kill()
		}
	})
	return p.killErr
}

// Wait blocks until the process exits.
func (p *Process) Wait() error {
	<-p.done
	if p.timedOut.Load() {
		return ErrTimeout
	}
	return p.waitErr
}

// IsExitCode reports whether err is a process exiting with code.
func IsExitCode(err error, code int) bool {
	var exit *exec.ExitError
	return errors.As(err, &exit) && exit.ExitCode() == code
}

// Run starts a process and waits for it.
func Run(ctx context.Context, name string, args []string, opts Options) error {
	p, err := Start(ctx, name, args, opts)
	if err != nil {
		return err
	}
	return p.Wait()
}
