// Package settings stores user and workspace settings and the saved layout.
package settings

import (
	"context"
	"errors"
	"fmt"
	"io/fs"
	"log/slog"
	"os"
	"path/filepath"
	"sync"
	"time"

	"github.com/fsnotify/fsnotify"
	"github.com/wailsapp/wails/v3/pkg/application"

	"github.com/Zennixxx/project-zen-editor/internal/appdata"
	"github.com/Zennixxx/project-zen-editor/internal/events"
	"github.com/Zennixxx/project-zen-editor/internal/logx"
)

const (
	settingsFile    = "settings.json"
	keybindingsFile = "keybindings.json"
	layoutFile      = "layout.json"
	workspaceDir    = ".zen"
	watchDebounce   = 100 * time.Millisecond
)

// Scope selects which settings.json to write.
type Scope string

// The settings scopes.
const (
	ScopeUser      Scope = "user"
	ScopeWorkspace Scope = "workspace"
)

// Sources holds the raw JSONC text of each settings file; an absent file is empty.
type Sources struct {
	User      string `json:"user"`
	Workspace string `json:"workspace"`
}

// SettingsPaths holds the absolute paths to the user and workspace settings files.
type SettingsPaths struct {
	User      string `json:"user"`
	Workspace string `json:"workspace"`
}

// Service is bound to the frontend.
type Service struct {
	dir       string
	workspace string
	mu        sync.Mutex
	watcher   *fsnotify.Watcher
}

// New creates a service storing user data in dir. workspace may be empty.
func New(dir, workspace string) *Service {
	return &Service{dir: dir, workspace: workspace}
}

// ServiceStartup starts watching the settings files.
func (s *Service) ServiceStartup(_ context.Context, _ application.ServiceOptions) error {
	watcher, err := fsnotify.NewWatcher()
	if err != nil {
		return fmt.Errorf("create settings watcher: %w", err)
	}
	s.watcher = watcher
	if err := watcher.Add(s.dir); err != nil {
		return fmt.Errorf("watch %s: %w", s.dir, err)
	}
	s.mu.Lock()
	dir := s.workspaceSettingsDir()
	s.mu.Unlock()
	s.watchWorkspace(dir)
	logx.Go("settings.watch", s.watch)
	return nil
}

func (s *Service) watchWorkspace(dir string) {
	if dir == "" {
		return
	}
	if err := s.watcher.Add(dir); err != nil && !errors.Is(err, fs.ErrNotExist) {
		slog.Warn("watch workspace settings", "dir", dir, "err", err)
	}
}

// SetWorkspace points the workspace settings and layout at another folder.
//
//wails:ignore
func (s *Service) SetWorkspace(workspace string) {
	s.mu.Lock()
	previous := s.workspaceSettingsDir()
	s.workspace = workspace
	next := s.workspaceSettingsDir()
	s.mu.Unlock()
	if s.watcher == nil {
		return
	}
	if previous != "" {
		if err := s.watcher.Remove(previous); err != nil && !errors.Is(err, fsnotify.ErrNonExistentWatch) {
			slog.Debug("unwatch workspace settings", "dir", previous, "err", err)
		}
	}
	s.watchWorkspace(next)
}

// ServiceShutdown stops the watcher.
func (s *Service) ServiceShutdown() error {
	if s.watcher == nil {
		return nil
	}
	if err := s.watcher.Close(); err != nil {
		return fmt.Errorf("close settings watcher: %w", err)
	}
	return nil
}

func (s *Service) watch() {
	var settingsTimer *time.Timer
	var keybindingsTimer *time.Timer
	notifySettings := func() {
		defer logx.Recover("settings.notifySettings")
		if app := application.Get(); app != nil {
			app.Event.Emit(events.SettingsChanged)
		}
	}
	notifyKeybindings := func() {
		defer logx.Recover("settings.notifyKeybindings")
		if app := application.Get(); app != nil {
			app.Event.Emit(events.KeybindingsChanged)
		}
	}
	for {
		select {
		case event, ok := <-s.watcher.Events:
			if !ok {
				return
			}
			base := filepath.Base(event.Name)
			switch base {
			case settingsFile:
				if settingsTimer != nil {
					settingsTimer.Stop()
				}
				settingsTimer = time.AfterFunc(watchDebounce, notifySettings)
			case keybindingsFile:
				if keybindingsTimer != nil {
					keybindingsTimer.Stop()
				}
				keybindingsTimer = time.AfterFunc(watchDebounce, notifyKeybindings)
			}
		case err, ok := <-s.watcher.Errors:
			if !ok {
				return
			}
			slog.Warn("settings watcher", "err", err)
		}
	}
}

// Read returns the current settings text.
func (s *Service) Read() (Sources, error) {
	user, err := readOptional(s.userSettingsPath())
	if err != nil {
		return Sources{}, err
	}
	var workspace string
	s.mu.Lock()
	dir := s.workspaceSettingsDir()
	s.mu.Unlock()
	if dir != "" {
		if workspace, err = readOptional(filepath.Join(dir, settingsFile)); err != nil {
			return Sources{}, err
		}
	}
	return Sources{User: user, Workspace: workspace}, nil
}

// Write replaces the settings file of one scope.
func (s *Service) Write(scope Scope, text string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	switch scope {
	case ScopeUser:
		return appdata.WriteFile(s.userSettingsPath(), []byte(text))
	case ScopeWorkspace:
		dir := s.workspaceSettingsDir()
		if dir == "" {
			return errors.New("write workspace settings: no workspace is open")
		}
		return appdata.WriteFile(filepath.Join(dir, settingsFile), []byte(text))
	default:
		return fmt.Errorf("write settings: unknown scope %q", scope)
	}
}

// OpenUserSettings opens settings.json in the system's default app.
func (s *Service) OpenUserSettings() error {
	if app := application.Get(); app != nil {
		if err := app.Browser.OpenFile(s.userSettingsPath()); err != nil {
			return fmt.Errorf("open user settings: %w", err)
		}
	}
	return nil
}

// SettingsPaths returns the absolute paths to settings.json for user and workspace scopes.
func (s *Service) SettingsPaths() SettingsPaths {
	s.mu.Lock()
	wsDir := s.workspaceSettingsDir()
	s.mu.Unlock()
	var wsPath string
	if wsDir != "" {
		wsPath = filepath.Join(wsDir, settingsFile)
	}
	return SettingsPaths{
		User:      s.userSettingsPath(),
		Workspace: wsPath,
	}
}

// LoadLayout returns the saved dockview layout, preferring the workspace copy.
// The result is empty when nothing was saved yet.
func (s *Service) LoadLayout() (string, error) {
	s.mu.Lock()
	path := s.workspaceLayoutPath()
	s.mu.Unlock()
	if path != "" {
		layout, err := readOptional(path)
		if err != nil {
			return "", err
		}
		if layout != "" {
			return layout, nil
		}
	}
	return readOptional(filepath.Join(s.dir, layoutFile))
}

// SaveLayout stores the layout globally and for the open workspace.
func (s *Service) SaveLayout(layout string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if err := appdata.WriteFile(filepath.Join(s.dir, layoutFile), []byte(layout)); err != nil {
		return err
	}
	if path := s.workspaceLayoutPath(); path != "" {
		return appdata.WriteFile(path, []byte(layout))
	}
	return nil
}

// ClearLayout forgets the saved layouts, so the next load falls back to the default.
func (s *Service) ClearLayout() error {
	s.mu.Lock()
	defer s.mu.Unlock()
	paths := []string{filepath.Join(s.dir, layoutFile)}
	if path := s.workspaceLayoutPath(); path != "" {
		paths = append(paths, path)
	}
	for _, path := range paths {
		if err := os.Remove(path); err != nil && !errors.Is(err, fs.ErrNotExist) {
			return fmt.Errorf("remove layout: %w", err)
		}
	}
	return nil
}

func (s *Service) userSettingsPath() string {
	return filepath.Join(s.dir, settingsFile)
}

func (s *Service) workspaceSettingsDir() string {
	if s.workspace == "" {
		return ""
	}
	return filepath.Join(s.workspace, workspaceDir)
}

// Layouts are personal, so they stay out of the workspace's .zen folder.
func (s *Service) workspaceLayoutPath() string {
	if s.workspace == "" {
		return ""
	}
	return filepath.Join(appdata.WorkspaceDir(s.dir, s.workspace), layoutFile)
}

func readOptional(path string) (string, error) {
	data, err := os.ReadFile(path)
	if errors.Is(err, fs.ErrNotExist) {
		return "", nil
	}
	if err != nil {
		return "", fmt.Errorf("read %s: %w", path, err)
	}
	return string(data), nil
}
