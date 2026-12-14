package terminal

import (
	"context"
	"errors"
	"slices"
	"time"
)

const (
	runCols = 200
	runRows = 40
	// killGrace is how long RunCommand waits for a killed process to report its exit.
	killGrace = 5 * time.Second
)

// RunOptions describes a command to run in a new, visible terminal tab.
type RunOptions struct {
	Command string
	// Cwd defaults to the workspace.
	Cwd string
	// Title is the tab's name.
	Title string
	// Timeout kills the command after this long; zero means no limit.
	Timeout time.Duration
}

// RunResult is the outcome of RunCommand.
type RunResult struct {
	TerminalID string
	// Output is the raw terminal output, escape sequences included.
	Output   string
	ExitCode int
	TimedOut bool
	// Closed reports that the tab was closed before the command ended.
	Closed bool
}

// DefaultShell returns the shell that RunCommand uses.
//
//wails:ignore
func (s *Service) DefaultShell() (Shell, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	return pickShell(s.shellsLocked(), "")
}

// RunCommand runs command with the default shell in a new terminal tab and waits
// for it to end. The tab stays open afterwards. Cancelling ctx kills the command
// and returns ctx's error together with the output so far.
//
//wails:ignore
func (s *Service) RunCommand(ctx context.Context, opts RunOptions) (RunResult, error) {
	if opts.Command == "" {
		return RunResult{}, errors.New("command is empty")
	}
	s.mu.Lock()
	shells := s.shellsLocked()
	root := s.root
	s.mu.Unlock()
	shell, err := pickShell(shells, "")
	if err != nil {
		return RunResult{}, err
	}
	cwd, err := resolveCwd(opts.Cwd, root)
	if err != nil {
		return RunResult{}, err
	}
	shell.Args = commandArgs(shell, opts.Command)
	title := opts.Title
	if title == "" {
		title = opts.Command
	}
	sess, err := s.start(shell, cwd, title, runCols, runRows)
	if err != nil {
		return RunResult{}, err
	}

	var expired <-chan time.Time
	if opts.Timeout > 0 {
		timer := time.NewTimer(opts.Timeout)
		defer timer.Stop()
		expired = timer.C
	}
	result := RunResult{TerminalID: sess.info.ID}
	var runErr error
	select {
	case <-sess.exited:
	case <-sess.quit:
		result.Closed = true
	case <-ctx.Done():
		runErr = ctx.Err()
		s.killAndWait(sess)
	case <-expired:
		result.TimedOut = true
		s.killAndWait(sess)
	}

	result.Output = sess.out.snapshot().Data
	s.mu.Lock()
	result.ExitCode = sess.info.ExitCode
	if !sess.info.Exited {
		result.ExitCode = -1
	}
	s.mu.Unlock()
	return result, runErr
}

func (s *Service) killAndWait(sess *session) {
	_ = sess.pty.Kill()
	select {
	case <-sess.exited:
	case <-sess.quit:
	case <-time.After(killGrace):
	}
}

// commandArgs builds the arguments that make shell run command and exit.
func commandArgs(shell Shell, command string) []string {
	switch shell.ID {
	case "pwsh", "powershell":
		return []string{"-NoLogo", "-NoProfile", "-Command", command}
	case "cmd":
		return []string{"/d", "/s", "/c", command}
	case "gitbash":
		return []string{"--login", "-c", command}
	default:
		return append(slices.Clone(shell.Args), "-c", command)
	}
}
