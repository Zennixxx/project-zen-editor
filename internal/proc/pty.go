package proc

import (
	"context"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"sync"

	gopty "github.com/aymanbagabas/go-pty"

	"github.com/Zennixxx/project-zen-editor/internal/logx"
)

// PTYOptions configures a child attached to a pseudo-terminal.
type PTYOptions struct {
	Dir string
	// Env holds KEY=VALUE pairs added to the current environment.
	Env        []string
	Cols, Rows int
}

// PTY is a child process attached to a pseudo-terminal, together with its descendants.
type PTY struct {
	pty       gopty.Pty
	cmd       *gopty.Cmd
	tree      *tree
	done      chan struct{}
	exitCode  int
	killOnce  sync.Once
	killErr   error
	closeOnce sync.Once
}

// StartPTY launches name on a new pseudo-terminal. Cancelling ctx kills the whole process tree.
func StartPTY(ctx context.Context, name string, args []string, opts PTYOptions) (*PTY, error) {
	pt, err := gopty.New()
	if err != nil {
		return nil, fmt.Errorf("open pty: %w", err)
	}
	if opts.Cols > 0 && opts.Rows > 0 {
		if err := pt.Resize(opts.Cols, opts.Rows); err != nil {
			_ = pt.Close()
			return nil, fmt.Errorf("size pty: %w", err)
		}
	}

	cmd := pt.Command(name, args...)
	cmd.Dir = opts.Dir
	cmd.Env = append(os.Environ(), opts.Env...)
	configurePTY(cmd)
	if err := cmd.Start(); err != nil {
		_ = pt.Close()
		return nil, fmt.Errorf("start %s: %w", name, err)
	}
	t, err := adoptPTY(cmd.Process.Pid)
	if err != nil {
		_ = cmd.Process.Kill()
		_ = cmd.Wait()
		_ = pt.Close()
		return nil, fmt.Errorf("adopt %s: %w", name, err)
	}
	// Without our copy of the slave end the master reports EOF once the child side closes.
	if unix, ok := pt.(gopty.UnixPty); ok {
		_ = unix.Slave().Close()
	}

	p := &PTY{pty: pt, cmd: cmd, tree: t, done: make(chan struct{})}
	logx.Go("proc.pty.wait", func() {
		defer close(p.done)
		p.exitCode = -1
		if err := cmd.Wait(); err != nil {
			var exit *exec.ExitError
			if errors.As(err, &exit) {
				p.exitCode = exit.ExitCode()
			}
		} else {
			p.exitCode = 0
		}
		t.close()
	})
	logx.Go("proc.pty.watch", func() {
		select {
		case <-p.done:
		case <-ctx.Done():
			_ = p.Kill()
		}
	})
	return p, nil
}

// Read reads terminal output. It fails once the child side is gone or the PTY is closed.
func (p *PTY) Read(b []byte) (int, error) { return p.pty.Read(b) }

// Write sends input to the child.
func (p *PTY) Write(b []byte) (int, error) { return p.pty.Write(b) }

// Resize changes the terminal size.
func (p *PTY) Resize(cols, rows int) error {
	if err := p.pty.Resize(cols, rows); err != nil {
		return fmt.Errorf("resize pty: %w", err)
	}
	return nil
}

// Pid returns the root process ID.
func (p *PTY) Pid() int { return p.cmd.Process.Pid }

// Kill terminates the process and all of its descendants.
func (p *PTY) Kill() error {
	p.killOnce.Do(func() {
		select {
		case <-p.done:
			if !sweepAfterExit {
				return
			}
		default:
		}
		p.killErr = p.tree.kill()
	})
	return p.killErr
}

// Wait blocks until the process exits and returns its exit code, or -1 when it was killed by a signal.
func (p *PTY) Wait() int {
	<-p.done
	return p.exitCode
}

// Close releases the pseudo-terminal. It does not kill the process; Kill first.
func (p *PTY) Close() error {
	var err error
	p.closeOnce.Do(func() { err = p.pty.Close() })
	return err
}
