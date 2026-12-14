// Package lsp runs language servers and relays their JSON-RPC traffic to the frontend.
package lsp

import (
	"fmt"
	"log/slog"
	"sync"
	"sync/atomic"

	"github.com/wailsapp/wails/v3/pkg/application"

	"github.com/Zennixxx/project-zen-editor/internal/events"
)

func init() {
	application.RegisterEvent[MessageData](events.LSPMessage)
	application.RegisterEvent[ServerStatus](events.LSPStatus)
	application.RegisterEvent[Progress](events.LSPProgress)
}

// Service is bound to the frontend.
type Service struct {
	// emit sends an event to every window; tests replace it.
	emit func(name string, data ...any)

	// cfgMu serializes configuration updates; readers use cfg.
	cfgMu sync.Mutex
	cfg   atomic.Pointer[config]

	mu      sync.Mutex
	servers map[string]*server
	watch   *fileWatcher
}

// New creates the service. root is the open workspace and may be empty.
func New(root string) *Service {
	s := &Service{
		emit:    func(name string, data ...any) { application.Get().Event.Emit(name, data...) },
		servers: map[string]*server{},
	}
	s.cfg.Store(buildConfig(root, "", map[string]any{}))
	return s
}

func (s *Service) config() *config { return s.cfg.Load() }

// ServiceShutdown stops every server.
func (s *Service) ServiceShutdown() error {
	s.stopAll()
	return nil
}

// SetRoot switches to another workspace and stops every server.
//
//wails:ignore
func (s *Service) SetRoot(root string) {
	s.cfgMu.Lock()
	old := s.config()
	s.cfg.Store(buildConfig(root, old.raw, old.settings))
	s.cfgMu.Unlock()
	s.stopAll()
}

func (s *Service) stopAll() {
	s.mu.Lock()
	list := s.servers
	s.servers = map[string]*server{}
	s.mu.Unlock()
	var wg sync.WaitGroup
	for _, sv := range list {
		wg.Add(1)
		go func() {
			defer wg.Done()
			sv.stop()
		}()
	}
	wg.Wait()
	s.syncWatcher()
}

// SetConfiguration applies the merged user and workspace settings, a JSON
// object. Servers restart when the interpreter, project or their own
// definition changed; the others are told to reload their configuration.
func (s *Service) SetConfiguration(settingsJSON string) error {
	settings, err := parseSettings(settingsJSON)
	if err != nil {
		return err
	}
	s.cfgMu.Lock()
	old := s.config()
	cfg := buildConfig(old.root, settingsJSON, settings)
	s.cfg.Store(cfg)
	s.cfgMu.Unlock()

	s.mu.Lock()
	var gone, kept []*server
	for id, sv := range s.servers {
		if _, ok := cfg.find(id); ok {
			kept = append(kept, sv)
		} else {
			gone = append(gone, sv)
			delete(s.servers, id)
		}
	}
	s.mu.Unlock()
	for _, sv := range gone {
		sv.stop()
	}
	for _, sv := range kept {
		def, _ := cfg.find(sv.snapshot().ID)
		sv.reconfigure(def, old.raw != cfg.raw)
	}
	return nil
}

// Servers lists the servers configured for the current workspace.
func (s *Service) Servers() []ServerStatus {
	defs := s.config().defs
	out := make([]ServerStatus, 0, len(defs))
	for _, def := range defs {
		out = append(out, s.get(def).snapshot())
	}
	return out
}

func (s *Service) get(def serverDef) *server {
	s.mu.Lock()
	defer s.mu.Unlock()
	sv, ok := s.servers[def.ID]
	if !ok {
		sv = newServer(s, def)
		s.servers[def.ID] = sv
	}
	return sv
}

func (s *Service) lookup(id string) (*server, error) {
	def, ok := s.config().find(id)
	if !ok {
		return nil, fmt.Errorf("unknown language server %q", id)
	}
	return s.get(def), nil
}

// Start launches the server if it is not running. A missing executable is
// reported as state "missing", not as an error.
func (s *Service) Start(id string) (ServerStatus, error) {
	sv, err := s.lookup(id)
	if err != nil {
		return ServerStatus{}, err
	}
	status := sv.start()
	s.syncWatcher()
	return status, nil
}

// Send relays one JSON-RPC message from the client to the server.
func (s *Service) Send(id string, message string) error {
	sv, err := s.lookup(id)
	if err != nil {
		return err
	}
	return sv.send(message)
}

// Stop shuts the server down and disables automatic restarts.
func (s *Service) Stop(id string) error {
	sv, err := s.lookup(id)
	if err != nil {
		return err
	}
	sv.stop()
	return nil
}

// Restart stops the server and starts it again with a new generation.
func (s *Service) Restart(id string) error {
	sv, err := s.lookup(id)
	if err != nil {
		return err
	}
	sv.restart()
	return nil
}

// PythonInterpreters lists the Pythons the user can pick: workspace
// environments, conda environments and the ones on PATH.
func (s *Service) PythonInterpreters() ([]Interpreter, error) {
	return detectInterpreters(s.config().root), nil
}

// DotnetProjects lists the workspace's solutions and projects, relative to its root.
func (s *Service) DotnetProjects() ([]string, error) {
	return findDotnetProjects(s.config().root), nil
}

// syncWatcher keeps the file watcher running only while a server wants file events.
func (s *Service) syncWatcher() {
	s.mu.Lock()
	defer s.mu.Unlock()
	need := false
	for _, sv := range s.servers {
		if sv.hasWatchers() {
			need = true
			break
		}
	}
	root := s.config().root
	switch {
	case need && s.watch == nil && root != "":
		w, err := newFileWatcher(root, s.dispatchFileChanges)
		if err != nil {
			slog.Warn("lsp file watcher", "err", err)
			return
		}
		s.watch = w
	case !need && s.watch != nil:
		s.watch.close()
		s.watch = nil
	}
}

func (s *Service) dispatchFileChanges(changes []fileChange) {
	s.mu.Lock()
	list := make([]*server, 0, len(s.servers))
	for _, sv := range s.servers {
		list = append(list, sv)
	}
	s.mu.Unlock()
	for _, sv := range list {
		sv.notifyFileChanges(changes)
	}
}
