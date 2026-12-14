// Package search runs ripgrep for project-wide search and keeps the file index behind Quick Open.
package search

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"log/slog"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"sync"

	"github.com/wailsapp/wails/v3/pkg/application"

	"github.com/Zennixxx/project-zen-editor/internal/logx"
	"github.com/Zennixxx/project-zen-editor/internal/proc"
)

// Service is bound to the frontend.
type Service struct {
	mu        sync.Mutex
	root      string
	index     []indexEntry
	indexDone chan struct{}
	cancel    context.CancelFunc
}

// New creates the service. root is the open workspace and may be empty.
func New(root string) *Service {
	return &Service{root: root}
}

// SetRoot switches to another workspace and forgets the index.
//
//wails:ignore
func (s *Service) SetRoot(root string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.root = root
	s.index = nil
	s.indexDone = nil
	if s.cancel != nil {
		s.cancel()
		s.cancel = nil
	}
}

// Binary finds ripgrep for other packages that run it themselves.
func Binary() (string, error) { return binary() }

// binary finds rg.exe next to the app, then on PATH.
func binary() (string, error) {
	name := "rg"
	if filepath.Separator == '\\' {
		name = "rg.exe"
	}
	if exe, err := os.Executable(); err == nil {
		candidate := filepath.Join(filepath.Dir(exe), name)
		if _, err := os.Stat(candidate); err == nil {
			return candidate, nil
		}
	}
	path, err := exec.LookPath("rg")
	if err != nil {
		return "", errors.New("ripgrep (rg) was not found next to the app or on PATH")
	}
	return path, nil
}

// excludeArgs turns files.exclude patterns into ripgrep globs.
func excludeArgs(patterns []string) []string {
	args := []string{"--glob", "!**/.git/**"}
	for _, pattern := range patterns {
		for _, glob := range expandGlob(pattern) {
			args = append(args, "--glob", "!"+glob)
		}
	}
	return args
}

// expandGlob makes a bare name mean that file or folder anywhere in the tree,
// the way search boxes in editors read it.
func expandGlob(pattern string) []string {
	pattern = strings.Trim(strings.ReplaceAll(strings.TrimSpace(pattern), `\`, "/"), "/")
	if pattern == "" {
		return nil
	}
	if strings.ContainsAny(pattern, "*?[{") {
		return []string{pattern, pattern + "/**"}
	}
	return []string{"**/" + pattern, "**/" + pattern + "/**"}
}

// RefreshIndex rebuilds the Quick Open index in the background; the old one
// keeps answering until the new one is ready.
func (s *Service) RefreshIndex(excludes []string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.startIndexLocked(excludes)
}

func (s *Service) startIndexLocked(excludes []string) {
	if s.root == "" || s.indexDone != nil {
		return
	}
	root := s.root
	done := make(chan struct{})
	s.indexDone = done
	logx.Go("search.index", func() {
		defer close(done)
		paths, err := listFiles(root, excludes)
		if err != nil {
			slog.Error("build file index", "err", err)
		}
		entries := buildIndex(paths)
		s.mu.Lock()
		defer s.mu.Unlock()
		if s.root == root {
			if err == nil {
				s.index = entries
			}
			s.indexDone = nil
		}
	})
}

func listFiles(root string, excludes []string) ([]string, error) {
	rg, err := binary()
	if err != nil {
		return nil, err
	}
	var out, stderr bytes.Buffer
	args := append([]string{"--files", "--hidden", "--null", "--no-messages"}, excludeArgs(excludes)...)
	err = proc.Run(context.Background(), rg, args, proc.Options{Dir: root, Stdout: &out, Stderr: &stderr})
	// Exit code 1 only means no files matched; 2 can be a partial walk with results.
	if err != nil && out.Len() == 0 && !proc.IsExitCode(err, 1) {
		return nil, fmt.Errorf("list files: %w: %s", err, strings.TrimSpace(stderr.String()))
	}
	return splitNull(out.String()), nil
}

func splitNull(text string) []string {
	var paths []string
	for path := range strings.SplitSeq(text, "\x00") {
		if path != "" {
			paths = append(paths, filepath.ToSlash(path))
		}
	}
	return paths
}

// QuickOpen returns the best matches for query. The first call waits for the index.
func (s *Service) QuickOpen(query string, limit int, excludes []string) []QuickOpenItem {
	s.mu.Lock()
	if s.index == nil {
		s.startIndexLocked(excludes)
		done := s.indexDone
		s.mu.Unlock()
		if done != nil {
			<-done
		}
		s.mu.Lock()
	}
	index, root := s.index, s.root
	s.mu.Unlock()
	return rank(index, root, query, limit)
}

func emit(name string, data any) {
	application.Get().Event.Emit(name, data)
}
