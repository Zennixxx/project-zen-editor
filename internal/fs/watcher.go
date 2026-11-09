package fs

import (
	"fmt"
	"log/slog"
	"maps"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"time"

	"github.com/fsnotify/fsnotify"

	"github.com/Zennixxx/project-zen-editor/internal/logx"
)

const (
	debounce    = 100 * time.Millisecond
	maxBatchAge = time.Second
)

var unwatchedDirs = []string{"node_modules", ".git", "bin", "obj", ".venv"}

// watcher follows only the directories the UI needs: fsnotify is not recursive
// on Windows, and a handle per folder of a large project would be wasteful.
type watcher struct {
	emit func(dirs []string)

	mu     sync.Mutex
	root   string
	fsw    *fsnotify.Watcher
	owners map[string][]string
	active map[string]bool
	dirty  map[string]bool
	timer  *time.Timer
	first  time.Time
}

func newWatcher(root string, emit func([]string)) *watcher {
	return &watcher{emit: emit, root: root, owners: map[string][]string{}, active: map[string]bool{}, dirty: map[string]bool{}}
}

func (w *watcher) start() error {
	fsw, err := fsnotify.NewWatcher()
	if err != nil {
		return fmt.Errorf("create file watcher: %w", err)
	}
	w.mu.Lock()
	w.fsw = fsw
	w.mu.Unlock()
	logx.Go("fs.watch", w.loop)
	return nil
}

func (w *watcher) stop() error {
	w.mu.Lock()
	defer w.mu.Unlock()
	if w.timer != nil {
		w.timer.Stop()
	}
	if w.fsw == nil {
		return nil
	}
	if err := w.fsw.Close(); err != nil {
		return fmt.Errorf("close file watcher: %w", err)
	}
	return nil
}

func (w *watcher) setRoot(root string) {
	w.mu.Lock()
	defer w.mu.Unlock()
	w.root = root
	clear(w.owners)
	w.reconcileLocked()
}

func (w *watcher) set(owner string, dirs []string) {
	w.mu.Lock()
	defer w.mu.Unlock()
	w.owners[owner] = dirs
	w.reconcileLocked()
}

func (w *watcher) excluded(dir string) bool {
	if w.root == "" || !within(dir, w.root) {
		return false
	}
	rel, err := filepath.Rel(w.root, dir)
	if err != nil {
		return false
	}
	return slices.ContainsFunc(strings.Split(rel, string(filepath.Separator)), func(segment string) bool {
		return slices.Contains(unwatchedDirs, segment)
	})
}

func (w *watcher) reconcile() {
	w.mu.Lock()
	defer w.mu.Unlock()
	w.reconcileLocked()
}

func (w *watcher) reconcileLocked() {
	if w.fsw == nil {
		return
	}
	wanted := map[string]bool{}
	for _, dirs := range w.owners {
		for _, dir := range dirs {
			if !w.excluded(dir) {
				wanted[filepath.Clean(dir)] = true
			}
		}
	}
	for dir := range maps.Clone(w.active) {
		if !wanted[dir] {
			w.removeLocked(dir)
		}
	}
	for dir := range wanted {
		if w.active[dir] {
			continue
		}
		if err := w.fsw.Add(dir); err != nil {
			slog.Debug("watch directory", "dir", dir, "err", err)
			continue
		}
		w.active[dir] = true
	}
}

func (w *watcher) removeLocked(dir string) {
	delete(w.active, dir)
	if err := w.fsw.Remove(dir); err != nil {
		slog.Debug("unwatch directory", "dir", dir, "err", err)
	}
}

// release closes the watches on path and everything below it.
func (w *watcher) release(path string) {
	w.mu.Lock()
	defer w.mu.Unlock()
	if w.fsw == nil {
		return
	}
	for dir := range maps.Clone(w.active) {
		if within(dir, path) {
			w.removeLocked(dir)
		}
	}
}

func (w *watcher) loop() {
	for {
		select {
		case event, ok := <-w.fsw.Events:
			if !ok {
				return
			}
			if event.Op != fsnotify.Chmod {
				w.note(event.Name)
			}
		case err, ok := <-w.fsw.Errors:
			if !ok {
				return
			}
			slog.Warn("file watcher", "err", err)
		}
	}
}

func (w *watcher) note(path string) {
	w.mu.Lock()
	defer w.mu.Unlock()
	w.dirty[filepath.Dir(path)] = true
	if w.active[path] {
		w.dirty[path] = true
	}
	now := time.Now()
	if w.timer == nil {
		w.first = now
	} else {
		w.timer.Stop()
	}
	// A long burst (a build, npm install) still reports at a steady pace.
	delay := debounce
	if now.Sub(w.first) > maxBatchAge {
		delay = 0
	}
	w.timer = time.AfterFunc(delay, w.flush)
}

func (w *watcher) flush() {
	defer logx.Recover("fs.flush")
	w.mu.Lock()
	dirs := slices.Sorted(maps.Keys(w.dirty))
	clear(w.dirty)
	w.timer = nil
	w.mu.Unlock()
	if len(dirs) > 0 {
		w.emit(dirs)
	}
}
