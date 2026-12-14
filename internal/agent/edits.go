package agent

import (
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"sync"

	"github.com/Zennixxx/project-zen-editor/internal/fs"
)

const maxFileBytes = 5 << 20

// stagedFile is a FileEdit plus what is needed to write it back faithfully.
type stagedFile struct {
	FileEdit
	Encoding fs.Encoding `json:"encoding"`
	EOL      fs.EOL      `json:"eol"`
}

// diskFile is the state of a file on disk, as text with LF line endings.
type diskFile struct {
	exists   bool
	binary   bool
	text     string
	encoding fs.Encoding
	eol      fs.EOL
}

// loadDisk reads path as text. Binary content is reported, not decoded.
func loadDisk(path string) (diskFile, error) {
	info, err := os.Stat(path)
	if errors.Is(err, os.ErrNotExist) {
		return diskFile{}, nil
	}
	if err != nil {
		return diskFile{}, fmt.Errorf("stat %s: %w", path, err)
	}
	if info.IsDir() {
		return diskFile{}, fmt.Errorf("%s is a directory", path)
	}
	if info.Size() > maxFileBytes {
		return diskFile{exists: true}, fmt.Errorf("file is too large (%d bytes, limit %d)", info.Size(), maxFileBytes)
	}
	data, err := os.ReadFile(path)
	if err != nil {
		return diskFile{}, fmt.Errorf("read %s: %w", path, err)
	}
	enc, ok := fs.Detect(data)
	if !ok {
		return diskFile{exists: true, binary: true}, nil
	}
	text, err := fs.Decode(data, enc)
	if err != nil {
		return diskFile{exists: true, binary: true}, nil
	}
	return diskFile{exists: true, text: normalizeLF(text), encoding: enc, eol: fs.DetectEOL(text)}, nil
}

func normalizeLF(text string) string {
	return strings.ReplaceAll(text, "\r\n", "\n")
}

// overlay holds the edits the agent staged. Nothing reaches the disk until the user accepts.
type overlay struct {
	mu    sync.Mutex
	files []*stagedFile
}

func (o *overlay) findLocked(abs string) (int, *stagedFile) {
	for i, f := range o.files {
		if f.Path == abs || f.Rel == abs {
			return i, f
		}
	}
	return -1, nil
}

func (o *overlay) list() []FileEdit {
	o.mu.Lock()
	defer o.mu.Unlock()
	out := make([]FileEdit, len(o.files))
	for i, f := range o.files {
		out[i] = f.FileEdit
	}
	return out
}

func (o *overlay) snapshot() []*stagedFile {
	o.mu.Lock()
	defer o.mu.Unlock()
	out := make([]*stagedFile, len(o.files))
	for i, f := range o.files {
		cp := *f
		out[i] = &cp
	}
	return out
}

func (o *overlay) restore(files []*stagedFile) {
	o.mu.Lock()
	defer o.mu.Unlock()
	o.files = files
}

func (o *overlay) clear() {
	o.restore(nil)
}

// staged returns the staged edit of a path, if any.
func (o *overlay) staged(abs string) (stagedFile, bool) {
	o.mu.Lock()
	defer o.mu.Unlock()
	if _, f := o.findLocked(abs); f != nil {
		return *f, true
	}
	return stagedFile{}, false
}

// effective returns what the file looks like with the staged edits applied.
func (o *overlay) effective(abs string) (diskFile, error) {
	if f, ok := o.staged(abs); ok {
		if f.Kind == editDelete {
			return diskFile{}, nil
		}
		return diskFile{exists: true, text: f.Proposed, encoding: f.Encoding, eol: f.EOL}, nil
	}
	return loadDisk(abs)
}

// put stages new content for a file, creating it when it does not exist.
func (o *overlay) put(abs, rel, text string) error {
	o.mu.Lock()
	defer o.mu.Unlock()
	i, f := o.findLocked(abs)
	if f == nil {
		d, err := loadDisk(abs)
		if err != nil {
			return err
		}
		if d.binary {
			return errors.New("binary files cannot be edited")
		}
		f = &stagedFile{FileEdit: FileEdit{Path: abs, Rel: rel, Status: editPending}}
		if d.exists {
			f.Kind, f.Original, f.Encoding, f.EOL = editModify, d.text, d.encoding, d.eol
		} else {
			f.Kind, f.Encoding, f.EOL = editCreate, fs.UTF8, fs.DetectEOL("")
		}
		o.files = append(o.files, f)
		i = len(o.files) - 1
	} else if f.Kind == editDelete {
		f.Kind = editModify
	}
	f.Proposed = text
	if f.Kind == editModify && f.Proposed == f.Original {
		o.files = append(o.files[:i], o.files[i+1:]...)
	}
	return nil
}

// remove stages the deletion of a file.
func (o *overlay) remove(abs, rel string) error {
	o.mu.Lock()
	defer o.mu.Unlock()
	i, f := o.findLocked(abs)
	switch {
	case f == nil:
		d, err := loadDisk(abs)
		if err != nil && !d.exists {
			return err
		}
		if !d.exists {
			return errors.New("file does not exist")
		}
		o.files = append(o.files, &stagedFile{
			FileEdit: FileEdit{Path: abs, Rel: rel, Kind: editDelete, Original: d.text, Status: editPending},
			Encoding: d.encoding, EOL: d.eol,
		})
	case f.Kind == editCreate:
		o.files = append(o.files[:i], o.files[i+1:]...)
	case f.Kind == editDelete:
		return errors.New("file does not exist")
	default:
		f.Kind, f.Proposed = editDelete, ""
	}
	return nil
}

// drop forgets the staged edit of a path.
func (o *overlay) drop(abs string) (stagedFile, bool) {
	o.mu.Lock()
	defer o.mu.Unlock()
	i, f := o.findLocked(abs)
	if f == nil {
		return stagedFile{}, false
	}
	o.files = append(o.files[:i], o.files[i+1:]...)
	return *f, true
}

// checkpoint records the files an accepted turn overwrote, so it can be reverted.
type checkpoint struct {
	TurnID string `json:"turnId"`
	// HistoryLen and TurnLen are the sizes of the model transcript and of the chat before the turn.
	HistoryLen int                      `json:"historyLen"`
	TurnLen    int                      `json:"turnLen"`
	Files      map[string]*fileSnapshot `json:"files"`
}

type fileSnapshot struct {
	Existed bool   `json:"existed"`
	Data    []byte `json:"data,omitempty"`
}

// record saves the current bytes of path unless an earlier write already did.
func (c *checkpoint) record(path string) error {
	if _, ok := c.Files[path]; ok {
		return nil
	}
	data, err := os.ReadFile(path)
	switch {
	case errors.Is(err, os.ErrNotExist):
		c.Files[path] = &fileSnapshot{}
	case err != nil:
		return fmt.Errorf("snapshot %s: %w", path, err)
	default:
		c.Files[path] = &fileSnapshot{Existed: true, Data: data}
	}
	return nil
}

// restore puts every recorded file back.
func (c *checkpoint) restore() error {
	var errs []error
	for path, snap := range c.Files {
		if snap.Existed {
			if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
				errs = append(errs, err)
				continue
			}
			if err := os.WriteFile(path, snap.Data, 0o644); err != nil {
				errs = append(errs, fmt.Errorf("restore %s: %w", path, err))
			}
			continue
		}
		if err := os.Remove(path); err != nil && !errors.Is(err, os.ErrNotExist) {
			errs = append(errs, fmt.Errorf("remove %s: %w", path, err))
		}
	}
	return errors.Join(errs...)
}

// apply writes a staged edit to disk, recording the old bytes in cp first.
// It refuses when the file changed on disk since the edit was staged.
func apply(f stagedFile, cp *checkpoint) error {
	current, err := loadDisk(f.Path)
	if err != nil {
		return err
	}
	switch f.Kind {
	case editCreate:
		if current.exists && current.text != f.Proposed {
			return fmt.Errorf("%s was created on disk since the edit was staged", f.Rel)
		}
	default:
		if !current.exists || current.text != f.Original {
			return fmt.Errorf("%s changed on disk since the edit was staged", f.Rel)
		}
	}
	if cp != nil {
		if err := cp.record(f.Path); err != nil {
			return err
		}
	}
	if f.Kind == editDelete {
		if err := os.Remove(f.Path); err != nil {
			return fmt.Errorf("delete %s: %w", f.Rel, err)
		}
		return nil
	}
	data, err := fs.Encode(f.Proposed, f.Encoding, f.EOL)
	if err != nil {
		return fmt.Errorf("encode %s: %w", f.Rel, err)
	}
	if err := os.MkdirAll(filepath.Dir(f.Path), 0o755); err != nil {
		return fmt.Errorf("create folder for %s: %w", f.Rel, err)
	}
	// Written in place so attributes and permissions survive.
	if err := os.WriteFile(f.Path, data, 0o644); err != nil {
		return fmt.Errorf("write %s: %w", f.Rel, err)
	}
	return nil
}
