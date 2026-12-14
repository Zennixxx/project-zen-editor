package git

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"path/filepath"
	"reflect"
	"strings"
	"sync"
	"time"

	"github.com/wailsapp/wails/v3/pkg/application"

	"github.com/Zennixxx/project-zen-editor/internal/events"
	"github.com/Zennixxx/project-zen-editor/internal/logx"
)

const (
	refreshDelay  = 200 * time.Millisecond
	maxRefreshAge = time.Second
)

func init() {
	application.RegisterEvent[State](events.GitChanged)
}

// Service is bound to the frontend.
type Service struct {
	// emit sends an event to every window; tests replace it.
	emit func(name string, data ...any)
	// trash moves files to the Recycle Bin.
	trash func([]string) error

	// writeMu serializes commands that change the repository.
	writeMu sync.Mutex
	// statusMu keeps status runs from overlapping.
	statusMu sync.Mutex

	versionOnce sync.Once
	version     string
	available   bool

	mu      sync.Mutex
	root    string
	gen     int // bumped on every workspace switch to drop stale results
	loaded  bool
	base    State // the last status, without Syncing
	state   State // what the UI was last told
	syncing string
	timer   *time.Timer
	first   time.Time
	watch   *gitWatch
	off     func()
}

// New creates the service. root is the open workspace and may be empty.
// trash moves files to the Recycle Bin.
func New(root string, trash func([]string) error) *Service {
	return &Service{
		root:  root,
		trash: trash,
		emit:  func(name string, data ...any) { application.Get().Event.Emit(name, data...) },
	}
}

// ServiceStartup follows working tree changes reported by the file watcher.
func (s *Service) ServiceStartup(context.Context, application.ServiceOptions) error {
	off := application.Get().Event.On(events.FilesChanged, func(*application.CustomEvent) {
		s.mu.Lock()
		repo := s.state.IsRepo
		s.mu.Unlock()
		if repo {
			s.schedule()
		}
	})
	s.mu.Lock()
	s.off = off
	s.mu.Unlock()
	return nil
}

// ServiceShutdown stops watching.
func (s *Service) ServiceShutdown() error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.off != nil {
		s.off()
	}
	s.resetLocked()
	return nil
}

// SetRoot switches to another workspace.
//
//wails:ignore
func (s *Service) SetRoot(root string) {
	s.mu.Lock()
	s.root = root
	s.gen++
	s.loaded = false
	s.base, s.state, s.syncing = State{}, State{}, ""
	s.resetLocked()
	s.mu.Unlock()
	logx.Go("git.setroot", func() {
		if _, err := s.refresh(); err != nil {
			slog.Debug("git status", "err", err)
		}
	})
}

func (s *Service) resetLocked() {
	if s.timer != nil {
		s.timer.Stop()
		s.timer = nil
	}
	if s.watch != nil {
		s.watch.close()
		s.watch = nil
	}
}

// Status returns the cached state, reading it from git the first time.
func (s *Service) Status() (State, error) {
	s.mu.Lock()
	if s.loaded {
		state := s.state
		s.mu.Unlock()
		return state, nil
	}
	s.mu.Unlock()
	return s.refresh()
}

// Refresh reads the state from git again.
func (s *Service) Refresh() (State, error) {
	return s.refresh()
}

func (s *Service) gitVersion() (string, bool) {
	s.versionOnce.Do(func() {
		out, err := query("", "--version")
		if err != nil {
			slog.Info("git is not available", "err", err)
			return
		}
		s.available = true
		s.version = strings.TrimPrefix(strings.TrimSpace(string(out)), "git version ")
	})
	return s.version, s.available
}

func (s *Service) refresh() (State, error) {
	s.statusMu.Lock()
	defer s.statusMu.Unlock()

	s.mu.Lock()
	root, gen := s.root, s.gen
	s.mu.Unlock()

	base, gitDir, err := s.read(root)
	if err != nil {
		return State{}, err
	}
	return s.publish(gen, base, gitDir), nil
}

// read asks git for the status of the repository around root.
func (s *Service) read(root string) (State, string, error) {
	version, ok := s.gitVersion()
	state := State{Available: ok, Version: version, Changes: []Change{}}
	if !ok || root == "" {
		return state, "", nil
	}
	out, err := query(root, "rev-parse", "--show-toplevel", "--absolute-git-dir", "--show-prefix")
	if err != nil {
		var gitErr *Error
		if errors.As(err, &gitErr) {
			return state, "", nil
		}
		return State{}, "", err
	}
	lines := strings.Split(string(out), "\n")
	if len(lines) < 3 {
		return State{}, "", fmt.Errorf("git rev-parse: unexpected output %q", out)
	}
	gitDir := filepath.FromSlash(strings.TrimSpace(lines[1]))
	top := repoRoot(root, strings.TrimSpace(lines[2]))

	out, err = query(top, "status", "--porcelain=v2", "-z", "--branch", "--untracked-files=all")
	if err != nil {
		return State{}, "", err
	}
	parsed, err := parseStatus(out, top)
	if err != nil {
		return State{}, "", err
	}
	parsed.Available, parsed.Version, parsed.IsRepo, parsed.Root = true, version, true, top
	return parsed, gitDir, nil
}

// repoRoot derives the repository's top folder from the workspace and the
// prefix between them, so the path keeps the spelling the editor uses.
func repoRoot(workspace, prefix string) string {
	root := filepath.Clean(workspace)
	if prefix = strings.Trim(prefix, "/"); prefix != "" {
		for range strings.Split(prefix, "/") {
			root = filepath.Dir(root)
		}
	}
	return root
}

// publish stores a fresh status and tells the UI when it differs.
func (s *Service) publish(gen int, base State, gitDir string) State {
	s.mu.Lock()
	defer s.mu.Unlock()
	if gen != s.gen {
		return s.state
	}
	s.base = base
	s.watchLocked(gitDir)
	return s.announceLocked()
}

func (s *Service) announceLocked() State {
	next := s.base
	next.Syncing = s.syncing
	if s.loaded && reflect.DeepEqual(next, s.state) {
		return next
	}
	s.loaded = true
	s.state = next
	s.emit(events.GitChanged, next)
	return next
}

func (s *Service) watchLocked(gitDir string) {
	if s.watch != nil && s.watch.dir == gitDir {
		return
	}
	if s.watch != nil {
		s.watch.close()
		s.watch = nil
	}
	if gitDir == "" {
		return
	}
	w, err := newGitWatch(gitDir, s.schedule)
	if err != nil {
		slog.Warn("watch git folder", "dir", gitDir, "err", err)
		return
	}
	s.watch = w
}

// schedule refreshes shortly, merging bursts of changes into one status run.
func (s *Service) schedule() {
	s.mu.Lock()
	defer s.mu.Unlock()
	now := time.Now()
	delay := refreshDelay
	if s.timer == nil {
		s.first = now
	} else {
		s.timer.Stop()
		if now.Sub(s.first) > maxRefreshAge {
			delay = 0
		}
	}
	gen := s.gen
	s.timer = time.AfterFunc(delay, func() {
		defer logx.Recover("git.refresh")
		s.mu.Lock()
		current := gen == s.gen
		s.timer = nil
		s.mu.Unlock()
		if !current {
			return
		}
		if _, err := s.refresh(); err != nil {
			slog.Debug("git status", "err", err)
		}
	})
}

// repo returns the current state, or an error when there is nothing to run git on.
func (s *Service) repo() (State, error) {
	state, err := s.Status()
	if err != nil {
		return State{}, err
	}
	return state, requireRepo(state)
}

func requireRepo(state State) error {
	if !state.Available {
		return errors.New("git is not installed")
	}
	if !state.IsRepo {
		return errNoRepo
	}
	return nil
}

// mutate runs a command that changes the repository, then refreshes the state
// even when the command failed halfway.
func (s *Service) mutate(op func(state State) error) error {
	s.writeMu.Lock()
	defer s.writeMu.Unlock()
	state, err := s.repo()
	if err != nil {
		return err
	}
	opErr := op(state)
	if _, err := s.refresh(); err != nil && opErr == nil {
		return err
	}
	return opErr
}

// rels turns absolute paths into repository-relative ones.
func rels(root string, paths []string) ([]string, error) {
	out := make([]string, 0, len(paths))
	for _, path := range paths {
		rel, err := filepath.Rel(root, filepath.Clean(path))
		if err != nil || rel == ".." || strings.HasPrefix(rel, ".."+string(filepath.Separator)) {
			return nil, fmt.Errorf("%s is outside the repository", path)
		}
		out = append(out, filepath.ToSlash(rel))
	}
	return out, nil
}
