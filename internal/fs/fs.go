// Package fs gives the frontend the file tree, text files that keep their
// encoding and line endings, Recycle Bin deletes and change notifications.
package fs

import (
	"context"
	"encoding/base64"
	"errors"
	"fmt"
	iofs "io/fs"
	"os"
	"path/filepath"
	"slices"
	"strconv"
	"strings"

	"github.com/wailsapp/wails/v3/pkg/application"

	"github.com/Zennixxx/project-zen-editor/internal/events"
	"github.com/Zennixxx/project-zen-editor/internal/proc"
)

const (
	maxTextBytes  = 512 << 20
	maxImageBytes = 64 << 20
)

// Entry is one row of a directory listing.
type Entry struct {
	Name    string `json:"name"`
	Path    string `json:"path"`
	IsDir   bool   `json:"isDir"`
	Ignored bool   `json:"ignored"`
}

// File is a file opened for editing.
type File struct {
	Path     string   `json:"path"`
	Text     string   `json:"text"`
	Encoding Encoding `json:"encoding"`
	EOL      EOL      `json:"eol"`
	ETag     string   `json:"etag"`
	Size     int64    `json:"size"`
	// Binary is set when the content is not shown as text.
	Binary bool `json:"binary"`
	// TooLarge is set when the file exceeds what the editor can hold.
	TooLarge bool `json:"tooLarge"`
}

// Info describes a path on disk.
type Info struct {
	Exists bool   `json:"exists"`
	IsDir  bool   `json:"isDir"`
	Size   int64  `json:"size"`
	ETag   string `json:"etag"`
}

// WriteRequest saves text to a file.
type WriteRequest struct {
	Path     string   `json:"path"`
	Text     string   `json:"text"`
	Encoding Encoding `json:"encoding"`
	EOL      EOL      `json:"eol"`
	// ETag is the version the text is based on; a different version on disk is a conflict.
	ETag string `json:"etag"`
	// Force writes even when the version on disk differs.
	Force bool `json:"force"`
}

// WriteResult reports the outcome of a save.
type WriteResult struct {
	ETag     string `json:"etag"`
	Conflict bool   `json:"conflict"`
}

// Moved maps an entry's old path to its new one.
type Moved struct {
	From string `json:"from"`
	To   string `json:"to"`
}

// Service is bound to the frontend.
type Service struct {
	watch *watcher
}

// New creates the service. root is the open workspace and may be empty.
func New(root string) *Service {
	return &Service{watch: newWatcher(root, func(dirs []string) {
		application.Get().Event.Emit(events.FilesChanged, events.FilesChangedData{Dirs: dirs})
	})}
}

// ServiceStartup starts the file watcher.
func (s *Service) ServiceStartup(context.Context, application.ServiceOptions) error {
	return s.watch.start()
}

// ServiceShutdown stops the file watcher.
func (s *Service) ServiceShutdown() error {
	return s.watch.stop()
}

// SetRoot switches to another workspace and drops all watches.
//
//wails:ignore
func (s *Service) SetRoot(root string) {
	s.watch.setRoot(root)
}

// SetWatched replaces the directories one owner wants to hear about.
func (s *Service) SetWatched(owner string, dirs []string) {
	s.watch.set(owner, dirs)
}

// ListDir returns a directory's entries: folders first, in natural order.
func (s *Service) ListDir(dir string) ([]Entry, error) {
	if err := CheckPath(dir); err != nil {
		return nil, fmt.Errorf("list dir: %w", err)
	}
	items, err := os.ReadDir(dir)
	if err != nil {
		return nil, fmt.Errorf("list dir: %w", err)
	}
	entries := make([]Entry, 0, len(items))
	for _, item := range items {
		entries = append(entries, Entry{Name: item.Name(), Path: filepath.Join(dir, item.Name()), IsDir: isDirEntry(dir, item)})
	}
	slices.SortFunc(entries, func(a, b Entry) int {
		if a.IsDir != b.IsDir {
			if a.IsDir {
				return -1
			}
			return 1
		}
		return naturalCompare(a.Name, b.Name)
	})
	markIgnored(dir, entries)
	return entries, nil
}

// A symlink to a folder behaves as a folder in the tree.
func isDirEntry(dir string, item iofs.DirEntry) bool {
	if item.Type()&iofs.ModeSymlink == 0 {
		return item.IsDir()
	}
	info, err := os.Stat(filepath.Join(dir, item.Name()))
	return err == nil && info.IsDir()
}

func etagOf(info iofs.FileInfo) string {
	return strconv.FormatInt(info.ModTime().UnixNano(), 36) + "-" + strconv.FormatInt(info.Size(), 36)
}

// Stat describes path; a missing path is not an error.
func (s *Service) Stat(path string) (Info, error) {
	if err := CheckPath(path); err != nil {
		return Info{}, fmt.Errorf("stat: %w", err)
	}
	info, err := os.Stat(path)
	if errors.Is(err, iofs.ErrNotExist) {
		return Info{}, nil
	}
	if err != nil {
		return Info{}, fmt.Errorf("stat: %w", err)
	}
	return Info{Exists: true, IsDir: info.IsDir(), Size: info.Size(), ETag: etagOf(info)}, nil
}

// ReadFile loads a text file. An empty encoding means detect it.
func (s *Service) ReadFile(path string, encoding Encoding) (File, error) {
	if err := CheckPath(path); err != nil {
		return File{}, fmt.Errorf("read file: %w", err)
	}
	info, err := os.Stat(path)
	if err != nil {
		return File{}, fmt.Errorf("read file: %w", err)
	}
	if info.IsDir() {
		return File{}, fmt.Errorf("read file: %s is a folder", path)
	}
	file := File{Path: path, ETag: etagOf(info), Size: info.Size()}
	if info.Size() > maxTextBytes {
		file.TooLarge = true
		return file, nil
	}
	data, err := os.ReadFile(path)
	if err != nil {
		return File{}, fmt.Errorf("read file: %w", err)
	}
	if encoding == "" {
		detected, ok := Detect(data)
		if !ok {
			file.Binary = true
			return file, nil
		}
		encoding = detected
	}
	if file.Text, err = Decode(data, encoding); err != nil {
		return File{}, fmt.Errorf("read file: %w", err)
	}
	file.Encoding = encoding
	file.EOL = DetectEOL(file.Text)
	return file, nil
}

// ReadImage returns a file's bytes as base64 for the image preview.
func (s *Service) ReadImage(path string) (string, error) {
	if err := CheckPath(path); err != nil {
		return "", fmt.Errorf("read image: %w", err)
	}
	info, err := os.Stat(path)
	if err != nil {
		return "", fmt.Errorf("read image: %w", err)
	}
	if info.Size() > maxImageBytes {
		return "", fmt.Errorf("read image: %s is too large to preview", path)
	}
	data, err := os.ReadFile(path)
	if err != nil {
		return "", fmt.Errorf("read image: %w", err)
	}
	return base64.StdEncoding.EncodeToString(data), nil
}

// WriteFile saves text in its encoding. A file edited on disk since req.ETag is
// left alone and reported as a conflict unless req.Force is set.
func (s *Service) WriteFile(req WriteRequest) (WriteResult, error) {
	if err := CheckPath(req.Path); err != nil {
		return WriteResult{}, fmt.Errorf("write file: %w", err)
	}
	data, err := Encode(req.Text, req.Encoding, req.EOL)
	if err != nil {
		return WriteResult{}, fmt.Errorf("write file: %w", err)
	}
	if !req.Force && req.ETag != "" {
		info, err := os.Stat(req.Path)
		if err == nil && etagOf(info) != req.ETag {
			return WriteResult{Conflict: true}, nil
		}
		if err != nil && !errors.Is(err, iofs.ErrNotExist) {
			return WriteResult{}, fmt.Errorf("write file: %w", err)
		}
	}
	etag, err := writeInPlace(req.Path, data)
	if err != nil {
		return WriteResult{}, err
	}
	return WriteResult{ETag: etag}, nil
}

// Writing in place keeps the file's attributes, ACLs and hard links.
func writeInPlace(path string, data []byte) (string, error) {
	if err := os.WriteFile(path, data, 0o644); err != nil {
		return "", fmt.Errorf("write file: %w", err)
	}
	info, err := os.Stat(path)
	if err != nil {
		return "", fmt.Errorf("write file: %w", err)
	}
	return etagOf(info), nil
}

// CreateFile makes an empty file and fails when the name is taken.
func (s *Service) CreateFile(dir, name string) (string, error) {
	path, err := childPath(dir, name)
	if err != nil {
		return "", fmt.Errorf("create file: %w", err)
	}
	file, err := os.OpenFile(path, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0o644)
	if err != nil {
		return "", fmt.Errorf("create file: %w", err)
	}
	if err := file.Close(); err != nil {
		return "", fmt.Errorf("create file: %w", err)
	}
	return path, nil
}

// CreateDir makes a folder and fails when the name is taken.
func (s *Service) CreateDir(dir, name string) (string, error) {
	path, err := childPath(dir, name)
	if err != nil {
		return "", fmt.Errorf("create folder: %w", err)
	}
	if err := os.Mkdir(path, 0o755); err != nil {
		return "", fmt.Errorf("create folder: %w", err)
	}
	return path, nil
}

func childPath(dir, name string) (string, error) {
	if err := CheckPath(dir); err != nil {
		return "", err
	}
	if err := CheckName(name); err != nil {
		return "", err
	}
	return filepath.Join(dir, name), nil
}

// Rename gives an entry a new name in the same folder.
func (s *Service) Rename(path, name string) (Moved, error) {
	if err := CheckPath(path); err != nil {
		return Moved{}, fmt.Errorf("rename: %w", err)
	}
	target, err := childPath(filepath.Dir(path), name)
	if err != nil {
		return Moved{}, fmt.Errorf("rename: %w", err)
	}
	if err := s.move(path, target); err != nil {
		return Moved{}, fmt.Errorf("rename: %w", err)
	}
	return Moved{From: path, To: target}, nil
}

// Move puts entries into dir.
func (s *Service) Move(paths []string, dir string) ([]Moved, error) {
	if err := CheckPath(dir); err != nil {
		return nil, fmt.Errorf("move: %w", err)
	}
	moved := make([]Moved, 0, len(paths))
	for _, path := range paths {
		if err := CheckPath(path); err != nil {
			return moved, fmt.Errorf("move: %w", err)
		}
		target := filepath.Join(dir, filepath.Base(path))
		if target == path {
			continue
		}
		if within(dir, path) {
			return moved, fmt.Errorf("move: cannot move %s into itself", filepath.Base(path))
		}
		if err := s.move(path, target); err != nil {
			return moved, fmt.Errorf("move: %w", err)
		}
		moved = append(moved, Moved{From: path, To: target})
	}
	return moved, nil
}

// A watch handle inside a folder blocks renaming it on Windows, so the
// folder's watches go first and whatever still exists comes back after.
func (s *Service) move(from, to string) error {
	if !sameFile(from, to) {
		if _, err := os.Lstat(to); err == nil {
			return fmt.Errorf("%s already exists", filepath.Base(to))
		}
	}
	s.watch.release(from)
	defer s.watch.reconcile()
	if err := os.Rename(from, to); err != nil {
		return fmt.Errorf("move %s: %w", filepath.Base(from), err)
	}
	return nil
}

// sameFile is true for a case-only rename on a case-insensitive disk.
func sameFile(a, b string) bool {
	first, err := os.Stat(a)
	if err != nil {
		return false
	}
	second, err := os.Stat(b)
	return err == nil && os.SameFile(first, second)
}

// Copy duplicates entries into dir. A taken name gets a " copy" suffix.
func (s *Service) Copy(paths []string, dir string) ([]string, error) {
	if err := CheckPath(dir); err != nil {
		return nil, fmt.Errorf("copy: %w", err)
	}
	created := make([]string, 0, len(paths))
	for _, path := range paths {
		if err := CheckPath(path); err != nil {
			return created, fmt.Errorf("copy: %w", err)
		}
		if within(dir, path) && dir != filepath.Dir(path) {
			return created, fmt.Errorf("copy: cannot copy %s into itself", filepath.Base(path))
		}
		target := freeName(dir, filepath.Base(path))
		if err := copyTree(path, target); err != nil {
			return created, fmt.Errorf("copy: %w", err)
		}
		created = append(created, target)
	}
	return created, nil
}

func freeName(dir, name string) string {
	target := filepath.Join(dir, name)
	if _, err := os.Lstat(target); err != nil {
		return target
	}
	ext := filepath.Ext(name)
	stem := strings.TrimSuffix(name, ext)
	if ext == name {
		stem, ext = name, ""
	}
	target = filepath.Join(dir, stem+" copy"+ext)
	for n := 2; ; n++ {
		if _, err := os.Lstat(target); err != nil {
			return target
		}
		target = filepath.Join(dir, fmt.Sprintf("%s copy %d%s", stem, n, ext))
	}
}

func copyTree(from, to string) error {
	info, err := os.Stat(from)
	if err != nil {
		return fmt.Errorf("copy %s: %w", filepath.Base(from), err)
	}
	if !info.IsDir() {
		return copyFile(from, to, info.Mode())
	}
	if err := os.Mkdir(to, info.Mode().Perm()); err != nil {
		return fmt.Errorf("copy %s: %w", filepath.Base(from), err)
	}
	items, err := os.ReadDir(from)
	if err != nil {
		return fmt.Errorf("copy %s: %w", filepath.Base(from), err)
	}
	for _, item := range items {
		if err := copyTree(filepath.Join(from, item.Name()), filepath.Join(to, item.Name())); err != nil {
			return err
		}
	}
	return nil
}

func copyFile(from, to string, mode iofs.FileMode) error {
	data, err := os.ReadFile(from)
	if err != nil {
		return fmt.Errorf("copy %s: %w", filepath.Base(from), err)
	}
	if err := os.WriteFile(to, data, mode.Perm()); err != nil {
		return fmt.Errorf("copy %s: %w", filepath.Base(from), err)
	}
	return nil
}

// Delete sends entries to the Recycle Bin.
func (s *Service) Delete(paths []string) error {
	for _, path := range paths {
		if err := CheckPath(path); err != nil {
			return fmt.Errorf("delete: %w", err)
		}
		s.watch.release(path)
	}
	defer s.watch.reconcile()
	if err := moveToTrash(paths); err != nil {
		return fmt.Errorf("delete: %w", err)
	}
	return nil
}

// Reveal shows an entry in the system file manager.
func (s *Service) Reveal(path string) error {
	if err := CheckPath(path); err != nil {
		return fmt.Errorf("reveal: %w", err)
	}
	return reveal(context.Background(), path)
}

func startDetached(ctx context.Context, name string, args ...string) error {
	if _, err := proc.Start(ctx, name, args, proc.Options{}); err != nil {
		return fmt.Errorf("reveal: %w", err)
	}
	return nil
}
