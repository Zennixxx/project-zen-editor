package agent

import (
	"context"
	"time"

	"github.com/Zennixxx/project-zen-editor/internal/terminal"
)

// terminalRunner runs commands in tabs of the terminal service.
type terminalRunner struct {
	terminals *terminal.Service
}

func (r terminalRunner) RunCommand(ctx context.Context, command, cwd string, timeout time.Duration) (commandResult, error) {
	res, err := r.terminals.RunCommand(ctx, terminal.RunOptions{
		Command: command, Cwd: cwd, Title: "Agent: " + truncateEnd(command, 30), Timeout: timeout,
	})
	return commandResult{Output: res.Output, ExitCode: res.ExitCode, TimedOut: res.TimedOut, Closed: res.Closed}, err
}

func terminalShellName(terminals *terminal.Service) func() string {
	return func() string {
		shell, err := terminals.DefaultShell()
		if err != nil {
			return "the default shell"
		}
		return shell.Name
	}
}
