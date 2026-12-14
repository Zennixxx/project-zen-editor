// Package terminal runs shells on pseudo-terminals and streams their output to the frontend.
package terminal

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/wailsapp/wails/v3/pkg/application"

	"github.com/Zennixxx/project-zen-editor/internal/events"
	"github.com/Zennixxx/project-zen-editor/internal/logx"
	"github.com/Zennixxx/project-zen-editor/internal/proc"
)

// CreateOptions describes a new terminal. Zero values pick defaults.
type CreateOptions struct {
	ShellID string `json:"shellId"`
	Cwd     string `json:"cwd"`
	Cols    int    `json:"cols"`
	Rows    int    `json:"rows"`
}

// Info describes a terminal session.
type Info struct {
	ID       string `json:"id"`
	Title    string `json:"title"`
	ShellID  string `json:"shellId"`
	Cwd      string `json:"cwd"`
	Pid      int    `json:"pid"`
	Exited   bool   `json:"exited"`
	ExitCode int    `json:"exitCode"`
	Cols     int    `json:"cols"`
	Rows     int    `json:"rows"`
}

// Snapshot is the replayable tail of a terminal's output.
// Seq is the last chunk it includes; newer chunks arrive as events.
// Cols and Rows are the terminal size the output was produced at.
type Snapshot struct {
	Data string `json:"data"`
	Seq  uint64 `json:"seq"`
	Cols int    `json:"cols"`
	Rows int    `json:"rows"`
}

// Service is bound to the frontend.
type Service struct {
	// emit sends an event to every window; tests replace it.
	emit func(name string, data ...any)

	mu       sync.Mutex
	root     string
	nextID   int
	sessions []*session
	shells   []Shell
	detected bool
}

type session struct {
	info Info // guarded by Service.mu
	pty  *proc.PTY
	out  *output
	done chan struct{} // closed once the reader goroutine is gone
	quit chan struct{} // closed by Kill
	// exited is closed once the process ended and its output was flushed.
	exited chan struct{}
}

// New creates the service. root is the open workspace and may be empty.
func New(root string) *Service {
	return &Service{root: root, emit: func(name string, data ...any) { application.Get().Event.Emit(name, data...) }}
}

// SetRoot switches to another workspace and ends every session.
//
//wails:ignore
func (s *Service) SetRoot(root string) {
	s.mu.Lock()
	s.root = root
	s.mu.Unlock()
	s.killAll()
}

// ServiceShutdown ends every session.
func (s *Service) ServiceShutdown() error {
	s.killAll()
	return nil
}

func (s *Service) killAll() {
	s.mu.Lock()
	all := s.sessions
	s.sessions = nil
	s.mu.Unlock()
	for _, sess := range all {
		sess.stop()
	}
	if len(all) > 0 {
		s.emit(events.TerminalChanged)
	}
}

// Shells lists the shells found on this machine, the default first.
func (s *Service) Shells() ([]Shell, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.shellsLocked(), nil
}

func (s *Service) shellsLocked() []Shell {
	if !s.detected {
		s.shells = detectShells()
		s.detected = true
	}
	return append([]Shell(nil), s.shells...)
}

// Create starts a shell on a new pseudo-terminal.
func (s *Service) Create(opts CreateOptions) (Info, error) {
	s.mu.Lock()
	shells := s.shellsLocked()
	root := s.root
	s.mu.Unlock()

	shell, err := pickShell(shells, opts.ShellID)
	if err != nil {
		return Info{}, err
	}
	cwd, err := resolveCwd(opts.Cwd, root)
	if err != nil {
		return Info{}, err
	}
	cols, rows := opts.Cols, opts.Rows
	if cols <= 0 || rows <= 0 {
		cols, rows = 80, 24
	}
	sess, err := s.start(shell, cwd, shell.Name, cols, rows)
	if err != nil {
		return Info{}, err
	}
	s.mu.Lock()
	info := sess.info
	s.mu.Unlock()
	return info, nil
}

// start launches shell on a new pseudo-terminal and registers the session.
func (s *Service) start(shell Shell, cwd, title string, cols, rows int) (*session, error) {
	sess := &session{done: make(chan struct{}), quit: make(chan struct{}), exited: make(chan struct{})}
	pty, err := proc.StartPTY(context.Background(), shell.Path, shell.Args, proc.PTYOptions{
		Dir: cwd, Env: terminalEnv(), Cols: cols, Rows: rows,
	})
	if err != nil {
		return nil, fmt.Errorf("start %s: %w", shell.Name, err)
	}
	sess.pty = pty

	s.mu.Lock()
	s.nextID++
	id := strconv.Itoa(s.nextID)
	sess.info = Info{ID: id, Title: s.uniqueTitleLocked(title), ShellID: shell.ID, Cwd: cwd, Pid: pty.Pid(), Cols: cols, Rows: rows}
	sess.out = newOutput(func(seq uint64, data string) {
		s.emit(events.TerminalData, events.TerminalDataData{ID: id, Seq: seq, Data: data})
	})
	s.sessions = append(s.sessions, sess)
	s.mu.Unlock()

	logx.Go("terminal.read", func() { sess.readLoop() })
	logx.Go("terminal.exit", func() { s.watchExit(sess) })
	s.emit(events.TerminalChanged)
	return sess, nil
}

func pickShell(shells []Shell, id string) (Shell, error) {
	if len(shells) == 0 {
		return Shell{}, errors.New("no shell found")
	}
	if id == "" {
		return shells[0], nil
	}
	for _, shell := range shells {
		if shell.ID == id {
			return shell, nil
		}
	}
	return Shell{}, fmt.Errorf("unknown shell %q", id)
}

func resolveCwd(cwd, root string) (string, error) {
	if cwd == "" {
		cwd = root
	}
	if cwd == "" {
		home, err := os.UserHomeDir()
		if err != nil {
			return "", fmt.Errorf("find home directory: %w", err)
		}
		cwd = home
	}
	cwd = filepath.Clean(cwd)
	info, err := os.Stat(cwd)
	if err != nil {
		return "", fmt.Errorf("working directory: %w", err)
	}
	if !info.IsDir() {
		return "", fmt.Errorf("working directory %s is not a directory", cwd)
	}
	return cwd, nil
}

func terminalEnv() []string {
	env := []string{"COLORTERM=truecolor", "TERM_PROGRAM=zen-editor"}
	if filepath.Separator == '/' {
		env = append(env, "TERM=xterm-256color")
	}
	return env
}

func (s *Service) uniqueTitleLocked(base string) string {
	title := base
	for n := 2; s.titleTakenLocked(title, nil); n++ {
		title = base + " (" + strconv.Itoa(n) + ")"
	}
	return title
}

func (s *Service) titleTakenLocked(title string, except *session) bool {
	for _, sess := range s.sessions {
		if sess != except && sess.info.Title == title {
			return true
		}
	}
	return false
}

func (s *Service) find(id string) *session {
	s.mu.Lock()
	defer s.mu.Unlock()
	for _, sess := range s.sessions {
		if sess.info.ID == id {
			return sess
		}
	}
	return nil
}

func (s *Service) must(id string) (*session, error) {
	if sess := s.find(id); sess != nil {
		return sess, nil
	}
	return nil, fmt.Errorf("unknown terminal %q", id)
}

// Write sends input to a terminal. Input for an exited terminal is dropped.
func (s *Service) Write(id string, data string) error {
	sess, err := s.must(id)
	if err != nil {
		return err
	}
	s.mu.Lock()
	exited := sess.info.Exited
	s.mu.Unlock()
	if exited {
		return nil
	}
	if _, err := sess.pty.Write([]byte(data)); err != nil {
		return fmt.Errorf("write to terminal: %w", err)
	}
	return nil
}

// Resize changes the size of a terminal; non-positive sizes are ignored.
func (s *Service) Resize(id string, cols, rows int) error {
	if cols <= 0 || rows <= 0 {
		return nil
	}
	sess, err := s.must(id)
	if err != nil {
		return err
	}
	s.mu.Lock()
	exited := sess.info.Exited
	s.mu.Unlock()
	if exited {
		return nil
	}
	if err := sess.pty.Resize(cols, rows); err != nil {
		return err
	}
	s.mu.Lock()
	sess.info.Cols, sess.info.Rows = cols, rows
	s.mu.Unlock()
	return nil
}

// Rename sets the title of a terminal.
func (s *Service) Rename(id, title string) error {
	title = strings.TrimSpace(title)
	if title == "" {
		return errors.New("terminal title is empty")
	}
	sess, err := s.must(id)
	if err != nil {
		return err
	}
	s.mu.Lock()
	sess.info.Title = title
	s.mu.Unlock()
	s.emit(events.TerminalChanged)
	return nil
}

// Kill ends a terminal and its whole process tree and forgets it.
func (s *Service) Kill(id string) error {
	s.mu.Lock()
	var found *session
	for i, sess := range s.sessions {
		if sess.info.ID == id {
			found = sess
			s.sessions = append(s.sessions[:i:i], s.sessions[i+1:]...)
			break
		}
	}
	s.mu.Unlock()
	if found == nil {
		return nil
	}
	found.stop()
	s.emit(events.TerminalChanged)
	return nil
}

// List returns the terminals in creation order, including exited ones.
func (s *Service) List() []Info {
	s.mu.Lock()
	defer s.mu.Unlock()
	infos := make([]Info, 0, len(s.sessions))
	for _, sess := range s.sessions {
		infos = append(infos, sess.info)
	}
	return infos
}

// Snapshot returns the recent output of a terminal for replay in a new view.
func (s *Service) Snapshot(id string) (Snapshot, error) {
	sess, err := s.must(id)
	if err != nil {
		return Snapshot{}, err
	}
	snap := sess.out.snapshot()
	s.mu.Lock()
	snap.Cols, snap.Rows = sess.info.Cols, sess.info.Rows
	s.mu.Unlock()
	return snap, nil
}

// Ack tells the terminal that the view has processed output up to seq.
func (s *Service) Ack(id string, seq uint64) {
	if sess := s.find(id); sess != nil {
		sess.out.ack(seq)
	}
}

func (sess *session) readLoop() {
	defer close(sess.done)
	buf := make([]byte, 32<<10)
	for sess.out.waitReadable() {
		n, err := sess.pty.Read(buf)
		if n > 0 {
			sess.out.write(buf[:n])
		}
		if err != nil {
			return
		}
	}
}

// stop kills the process tree and releases everything; it is safe to call more than once.
func (sess *session) stop() {
	select {
	case <-sess.quit:
		return
	default:
		close(sess.quit)
	}
	if err := sess.pty.Kill(); err != nil {
		slog.Warn("kill terminal", "pid", sess.pty.Pid(), "err", err)
	}
	sess.out.close()
	logx.Go("terminal.close", func() { _ = sess.pty.Close() })
}

// watchExit reports the end of the process once its output is drained.
func (s *Service) watchExit(sess *session) {
	code := sess.pty.Wait()

	// ConPTY never reports EOF by itself, so let the reader go quiet before closing.
	timeout := time.After(3 * time.Second)
drain:
	for {
		select {
		case <-sess.done:
			break drain
		case <-sess.quit:
			return
		case <-timeout:
			break drain
		case <-time.After(50 * time.Millisecond):
			if sess.out.idleFor() > 150*time.Millisecond {
				break drain
			}
		}
	}
	_ = sess.pty.Close()
	select {
	case <-sess.done:
	case <-time.After(time.Second):
	}
	select {
	case <-sess.quit:
		return
	default:
	}
	sess.out.flush(true)

	s.mu.Lock()
	sess.info.Exited = true
	sess.info.ExitCode = code
	id := sess.info.ID
	s.mu.Unlock()
	close(sess.exited)
	s.emit(events.TerminalExit, events.TerminalExitData{ID: id, Code: code})
	s.emit(events.TerminalChanged)
}
