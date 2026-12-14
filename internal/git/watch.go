package git

import (
	"fmt"
	"io/fs"
	"log/slog"
	"os"
	"path/filepath"
	"slices"
	"strings"

	"github.com/fsnotify/fsnotify"

	"github.com/Zennixxx/project-zen-editor/internal/logx"
)

// watchedGitFiles are the top-level entries of the git folder that change what the UI shows.
var watchedGitFiles = []string{"index", "HEAD", "packed-refs", "MERGE_HEAD", "CHERRY_PICK_HEAD", "REBASE_HEAD"}

// gitWatch reports changes of the index, HEAD and branch refs.
type gitWatch struct {
	dir string
	fsw *fsnotify.Watcher
}

func newGitWatch(dir string, onChange func()) (*gitWatch, error) {
	fsw, err := fsnotify.NewWatcher()
	if err != nil {
		return nil, fmt.Errorf("create git watcher: %w", err)
	}
	w := &gitWatch{dir: dir, fsw: fsw}
	if err := fsw.Add(dir); err != nil {
		_ = fsw.Close()
		return nil, fmt.Errorf("watch %s: %w", dir, err)
	}
	for _, sub := range []string{"heads", "remotes"} {
		w.addTree(filepath.Join(dir, "refs", sub))
	}
	logx.Go("git.watch", func() { w.loop(onChange) })
	return w, nil
}

// addTree watches a refs folder and its subfolders, as fsnotify is not recursive.
func (w *gitWatch) addTree(root string) {
	_ = filepath.WalkDir(root, func(path string, entry fs.DirEntry, err error) error {
		if err == nil && entry.IsDir() {
			if err := w.fsw.Add(path); err != nil {
				slog.Debug("watch refs", "dir", path, "err", err)
			}
		}
		return nil
	})
}

func (w *gitWatch) close() {
	_ = w.fsw.Close()
}

func (w *gitWatch) loop(onChange func()) {
	for {
		select {
		case event, ok := <-w.fsw.Events:
			if !ok {
				return
			}
			if w.relevant(event) {
				onChange()
			}
		case err, ok := <-w.fsw.Errors:
			if !ok {
				return
			}
			slog.Warn("git watcher", "err", err)
		}
	}
}

func (w *gitWatch) relevant(event fsnotify.Event) bool {
	if event.Op == fsnotify.Chmod || strings.HasSuffix(event.Name, ".lock") {
		return false
	}
	if filepath.Dir(event.Name) == w.dir {
		return slices.Contains(watchedGitFiles, filepath.Base(event.Name))
	}
	if event.Has(fsnotify.Create) {
		if info, err := os.Stat(event.Name); err == nil && info.IsDir() {
			w.addTree(event.Name)
		}
	}
	return true
}
