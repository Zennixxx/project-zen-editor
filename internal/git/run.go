package git

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/Zennixxx/project-zen-editor/internal/proc"
)

const (
	queryTimeout = 30 * time.Second
	writeTimeout = 5 * time.Minute
	syncTimeout  = 10 * time.Minute
)

// readOnlyEnv keeps queries from taking index.lock and racing with user commands.
var readOnlyEnv = []string{"GIT_OPTIONAL_LOCKS=0"}

// Error is a failed git command; Error() carries git's own message.
type Error struct {
	Command string
	Message string
	err     error
}

func (e *Error) Error() string { return "git " + e.Command + ": " + e.Message }

func (e *Error) Unwrap() error { return e.err }

type invocation struct {
	dir     string
	timeout time.Duration
	stdin   string
	env     []string
}

// run executes git and returns its stdout. Git never prompts: credentials come
// from the configured credential helper, and an editor is never opened.
func run(in invocation, args ...string) ([]byte, error) {
	full := append([]string{"-c", "core.quotepath=off", "--literal-pathspecs"}, args...)
	var stdout, stderr bytes.Buffer
	opts := proc.Options{
		Dir:     in.dir,
		Env:     append([]string{"GIT_TERMINAL_PROMPT=0", "GIT_EDITOR=true", "GIT_MERGE_AUTOEDIT=no"}, in.env...),
		Stdout:  &stdout,
		Stderr:  &stderr,
		Timeout: in.timeout,
	}
	if in.stdin != "" {
		opts.Stdin = strings.NewReader(in.stdin)
	}
	err := proc.Run(context.Background(), "git", full, opts)
	if err == nil {
		return stdout.Bytes(), nil
	}
	// Some failures, such as an empty commit, are reported on stdout.
	msg := strings.TrimSpace(stderr.String())
	if msg == "" {
		msg = strings.TrimSpace(stdout.String())
	}
	if errors.Is(err, proc.ErrTimeout) {
		msg = "timed out"
	} else if msg == "" {
		msg = err.Error()
	}
	return stdout.Bytes(), &Error{Command: args[0], Message: msg, err: err}
}

func query(dir string, args ...string) ([]byte, error) {
	return run(invocation{dir: dir, timeout: queryTimeout, env: readOnlyEnv}, args...)
}

func write(dir string, stdin string, args ...string) error {
	_, err := run(invocation{dir: dir, timeout: writeTimeout, stdin: stdin}, args...)
	return err
}

// pathspecInput feeds a long list of paths on stdin instead of the command line.
func pathspecInput(rels []string) string {
	return strings.Join(rels, "\x00") + "\x00"
}

var errNoRepo = fmt.Errorf("this folder is not a git repository")
