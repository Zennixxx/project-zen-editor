// Package workspace tracks the open folder, recent folders and the session
// that hot exit restores: open editors and their unsaved text.
package workspace

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	iofs "io/fs"
	"log/slog"
	"os"
	"path/filepath"
	"slices"
	"sync"
	"time"

	"github.com/wailsapp/wails/v3/pkg/application"

	"github.com/Zennixxx/project-zen-editor/internal/appdata"
	"github.com/Zennixxx/project-zen-editor/internal/events"
)

const (
	stateFile   = "workspaces.json"
	sessionFile = "session.json"
	backupsDir  = "backups"
	maxRecent   = 12
)

// Recent is a folder opened before.
type Recent struct {
	Path     string `json:"path"`
	OpenedAt int64  `json:"openedAt"`
}

type state struct {
	Last   string   `json:"last"`
	Recent []Recent `json:"recent"`
}

// Backup is the unsaved text of one file.
type Backup struct {
	Path string `json:"path"`
	Text string `json:"text"`
	// ETag is the version on disk the text was based on.
	ETag     string `json:"etag"`
	Encoding string `json:"encoding"`
	EOL      string `json:"eol"`
}

// Service is bound to the frontend.
type Service struct {
	dir      string
	onChange []func(string)

	mu      sync.Mutex
	current string
	st      state
}

// New loads the saved state. An explicit folder wins over the last one used.
func New(dir, folder string) *Service {
	s := &Service{dir: dir, st: loadState(filepath.Join(dir, stateFile))}
	if folder == "" {
		folder = s.st.Last
	}
	if path, err := resolveFolder(folder); err == nil {
		s.current = path
		s.remember(path)
	}
	return s
}

// OnChange registers a callback for workspace switches. Call before the app runs.
//
//wails:ignore
func (s *Service) OnChange(callback func(string)) {
	s.onChange = append(s.onChange, callback)
}

func loadState(path string) state {
	var st state
	data, err := os.ReadFile(path)
	if err != nil {
		if !errors.Is(err, iofs.ErrNotExist) {
			slog.Warn("read workspace state", "err", err)
		}
		return st
	}
	if err := json.Unmarshal(data, &st); err != nil {
		slog.Warn("parse workspace state", "err", err)
		return state{}
	}
	return st
}

func resolveFolder(folder string) (string, error) {
	if folder == "" {
		return "", errors.New("no folder given")
	}
	path, err := filepath.Abs(folder)
	if err != nil {
		return "", fmt.Errorf("resolve %s: %w", folder, err)
	}
	info, err := os.Stat(path)
	if err != nil {
		return "", fmt.Errorf("open folder: %w", err)
	}
	if !info.IsDir() {
		return "", fmt.Errorf("open folder: %s is not a folder", path)
	}
	return path, nil
}

// remember moves path to the top of the recent list.
func (s *Service) remember(path string) {
	s.st.Last = path
	s.st.Recent = slices.DeleteFunc(s.st.Recent, func(r Recent) bool { return r.Path == path })
	s.st.Recent = slices.Insert(s.st.Recent, 0, Recent{Path: path, OpenedAt: time.Now().UnixMilli()})
	s.st.Recent = s.st.Recent[:min(len(s.st.Recent), maxRecent)]
	s.save()
}

func (s *Service) save() {
	data, err := json.MarshalIndent(s.st, "", "  ")
	if err != nil {
		slog.Error("encode workspace state", "err", err)
		return
	}
	if err := appdata.WriteFile(filepath.Join(s.dir, stateFile), data); err != nil {
		slog.Error("save workspace state", "err", err)
	}
}

// Current returns the open folder, or "" when there is none.
func (s *Service) Current() string {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.current
}

// RecentFolders lists folders opened before, newest first.
func (s *Service) RecentFolders() []Recent {
	s.mu.Lock()
	defer s.mu.Unlock()
	return slices.Clone(s.st.Recent)
}

// RemoveRecent forgets a folder.
func (s *Service) RemoveRecent(path string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.st.Recent = slices.DeleteFunc(s.st.Recent, func(r Recent) bool { return r.Path == path })
	s.save()
}

// PickFolder asks the user for a folder; "" means the dialog was cancelled.
func (s *Service) PickFolder() (string, error) {
	path, err := application.Get().Dialog.OpenFile().
		CanChooseDirectories(true).
		CanChooseFiles(false).
		SetTitle("Open Folder").
		PromptForSingleSelection()
	if err != nil {
		return "", fmt.Errorf("pick folder: %w", err)
	}
	return path, nil
}

// Open switches to a folder. Windows reload when they get the change event.
func (s *Service) Open(folder string) error {
	path, err := resolveFolder(folder)
	if err != nil {
		return err
	}
	s.setCurrent(path)
	return nil
}

// CloseFolder returns to the empty window.
func (s *Service) CloseFolder() {
	s.setCurrent("")
}

func (s *Service) setCurrent(path string) {
	s.mu.Lock()
	s.current = path
	if path != "" {
		s.remember(path)
	} else {
		s.st.Last = ""
		s.save()
	}
	s.mu.Unlock()
	for _, callback := range s.onChange {
		callback(path)
	}
	application.Get().Event.Emit(events.WorkspaceChanged)
}

func (s *Service) sessionDir() string {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.current == "" {
		return filepath.Join(s.dir, "workspaces", "empty")
	}
	return appdata.WorkspaceDir(s.dir, s.current)
}

// SaveSession stores the frontend's session description for this folder.
func (s *Service) SaveSession(session string) error {
	return appdata.WriteFile(filepath.Join(s.sessionDir(), sessionFile), []byte(session))
}

// LoadSession returns the saved session, or "" when there is none.
func (s *Service) LoadSession() (string, error) {
	data, err := os.ReadFile(filepath.Join(s.sessionDir(), sessionFile))
	if errors.Is(err, iofs.ErrNotExist) {
		return "", nil
	}
	if err != nil {
		return "", fmt.Errorf("load session: %w", err)
	}
	return string(data), nil
}

func (s *Service) backupPath(path string) string {
	sum := sha256.Sum256([]byte(path))
	return filepath.Join(s.sessionDir(), backupsDir, hex.EncodeToString(sum[:12])+".json")
}

// SaveBackup stores a file's unsaved text.
func (s *Service) SaveBackup(backup Backup) error {
	data, err := json.Marshal(backup)
	if err != nil {
		return fmt.Errorf("encode backup: %w", err)
	}
	return appdata.WriteFile(s.backupPath(backup.Path), data)
}

// DeleteBackup forgets a file's unsaved text.
func (s *Service) DeleteBackup(path string) error {
	if err := os.Remove(s.backupPath(path)); err != nil && !errors.Is(err, iofs.ErrNotExist) {
		return fmt.Errorf("delete backup: %w", err)
	}
	return nil
}

// LoadBackups returns every unsaved buffer of this folder.
func (s *Service) LoadBackups() ([]Backup, error) {
	dir := filepath.Join(s.sessionDir(), backupsDir)
	items, err := os.ReadDir(dir)
	if errors.Is(err, iofs.ErrNotExist) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("load backups: %w", err)
	}
	backups := make([]Backup, 0, len(items))
	for _, item := range items {
		data, err := os.ReadFile(filepath.Join(dir, item.Name()))
		if err != nil {
			slog.Warn("read backup", "file", item.Name(), "err", err)
			continue
		}
		var backup Backup
		if err := json.Unmarshal(data, &backup); err != nil {
			slog.Warn("parse backup", "file", item.Name(), "err", err)
			continue
		}
		backups = append(backups, backup)
	}
	return backups, nil
}
