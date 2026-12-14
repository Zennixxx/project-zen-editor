package lsp

import (
	"encoding/json"
	"fmt"
	"io/fs"
	"log/slog"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"time"

	"github.com/fsnotify/fsnotify"

	"github.com/Zennixxx/project-zen-editor/internal/logx"
)

// File change types of workspace/didChangeWatchedFiles.
const (
	changeCreated = 1
	changeChanged = 2
	changeDeleted = 3
)

const (
	watchDebounce = 100 * time.Millisecond
	maxWatchDirs  = 10000
)

var unwatchedDirs = []string{"node_modules", ".git", "bin", "obj", ".venv", "venv", "__pycache__", ".mypy_cache", ".ruff_cache", ".pytest_cache", ".vs", ".idea"}

type fileChange struct {
	Path string
	Type int
}

// globWatcher is one watcher of a didChangeWatchedFiles registration.
type globWatcher struct {
	base string
	re   *regexp.Regexp
	// kinds is a bit set: 1 create, 2 change, 4 delete.
	kinds int
}

func (w globWatcher) matches(change fileChange) bool {
	if w.kinds&(1<<(change.Type-1)) == 0 {
		return false
	}
	rel, err := filepath.Rel(w.base, change.Path)
	if err != nil || rel == ".." || strings.HasPrefix(rel, ".."+string(filepath.Separator)) {
		return false
	}
	return w.re.MatchString(filepath.ToSlash(rel))
}

// parseWatchers reads the registerOptions of a didChangeWatchedFiles registration.
func parseWatchers(options json.RawMessage, root string) ([]globWatcher, error) {
	var opts struct {
		Watchers []struct {
			GlobPattern json.RawMessage `json:"globPattern"`
			Kind        *int            `json:"kind"`
		} `json:"watchers"`
	}
	if err := json.Unmarshal(options, &opts); err != nil {
		return nil, fmt.Errorf("parse watcher options: %w", err)
	}
	var out []globWatcher
	for _, w := range opts.Watchers {
		base, pattern := root, ""
		var plain string
		if err := json.Unmarshal(w.GlobPattern, &plain); err == nil {
			pattern = plain
		} else {
			var rel struct {
				BaseURI json.RawMessage `json:"baseUri"`
				Pattern string          `json:"pattern"`
			}
			if err := json.Unmarshal(w.GlobPattern, &rel); err != nil {
				return nil, fmt.Errorf("parse glob pattern: %w", err)
			}
			pattern = rel.Pattern
			var uri string
			var folder struct {
				URI string `json:"uri"`
			}
			if json.Unmarshal(rel.BaseURI, &uri) == nil && uri != "" {
				base = uriToPath(uri)
			} else if json.Unmarshal(rel.BaseURI, &folder) == nil && folder.URI != "" {
				base = uriToPath(folder.URI)
			}
		}
		if base == "" {
			continue
		}
		re, err := compileGlob(pattern)
		if err != nil {
			return nil, err
		}
		kinds := 7
		if w.Kind != nil {
			kinds = *w.Kind
		}
		out = append(out, globWatcher{base: filepath.Clean(base), re: re, kinds: kinds})
	}
	return out, nil
}

// fileWatcher reports debounced create, change and delete events below a root.
type fileWatcher struct {
	root     string
	fsw      *fsnotify.Watcher
	onChange func([]fileChange)
	dirs     int
}

func newFileWatcher(root string, onChange func([]fileChange)) (*fileWatcher, error) {
	fsw, err := fsnotify.NewWatcher()
	if err != nil {
		return nil, fmt.Errorf("create file watcher: %w", err)
	}
	w := &fileWatcher{root: root, fsw: fsw, onChange: onChange}
	w.addTree(root)
	logx.Go("lsp.filewatch", w.loop)
	return w, nil
}

func (w *fileWatcher) close() { _ = w.fsw.Close() }

func (w *fileWatcher) addTree(dir string) {
	_ = filepath.WalkDir(dir, func(path string, entry fs.DirEntry, err error) error {
		if err != nil || !entry.IsDir() {
			return nil
		}
		if path != w.root && slices.Contains(unwatchedDirs, entry.Name()) {
			return filepath.SkipDir
		}
		if w.dirs >= maxWatchDirs {
			return filepath.SkipAll
		}
		w.dirs++
		if err := w.fsw.Add(path); err != nil {
			slog.Debug("lsp watch dir", "dir", path, "err", err)
		}
		return nil
	})
}

func (w *fileWatcher) loop() {
	pending := map[fileChange]bool{}
	timer := time.NewTimer(time.Hour)
	timer.Stop()
	flush := func() {
		if len(pending) == 0 {
			return
		}
		list := make([]fileChange, 0, len(pending))
		for change := range pending {
			list = append(list, change)
		}
		clear(pending)
		slices.SortFunc(list, func(a, b fileChange) int { return strings.Compare(a.Path, b.Path) })
		w.onChange(list)
	}
	for {
		select {
		case event, ok := <-w.fsw.Events:
			if !ok {
				return
			}
			var kind int
			switch {
			case event.Has(fsnotify.Create):
				kind = changeCreated
				w.addTree(event.Name)
			case event.Has(fsnotify.Write):
				kind = changeChanged
			case event.Has(fsnotify.Remove), event.Has(fsnotify.Rename):
				kind = changeDeleted
			default:
				continue
			}
			pending[fileChange{Path: event.Name, Type: kind}] = true
			timer.Reset(watchDebounce)
		case err, ok := <-w.fsw.Errors:
			if !ok {
				return
			}
			slog.Warn("lsp file watcher", "err", err)
		case <-timer.C:
			flush()
		}
	}
}
