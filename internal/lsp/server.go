package lsp

import (
	"encoding/json"
	"fmt"
	"log/slog"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"time"

	"github.com/Zennixxx/project-zen-editor/internal/events"
	"github.com/Zennixxx/project-zen-editor/internal/logx"
)

var (
	// restartBackoff is the wait before the nth automatic restart within crashWindow.
	restartBackoff = []time.Duration{time.Second, 2 * time.Second, 4 * time.Second}
	crashWindow    = 3 * time.Minute
	maxCrashes     = 5
)

// server is one configured language server and its current process.
type server struct {
	svc *Service

	mu     sync.Mutex
	def    serverDef
	status ServerStatus
	gen    int
	inst   *instance
	// wanted is set by Start and cleared by Stop; it enables automatic restarts.
	wanted   bool
	epoch    int // bumped on manual stop/restart to cancel pending automatic restarts
	retry    *time.Timer
	crashes  []time.Time
	watchers map[string][]globWatcher
	titles   map[string]string
}

func newServer(svc *Service, def serverDef) *server {
	sv := &server{svc: svc, def: def, titles: map[string]string{}}
	sv.status = ServerStatus{State: StateStopped}
	sv.fillStatusLocked()
	return sv
}

func (sv *server) fillStatusLocked() {
	sv.status.ID, sv.status.Name = sv.def.ID, sv.def.Name
	sv.status.Languages, sv.status.InstallCommand = sv.def.Languages, sv.def.Install
}

func (sv *server) snapshot() ServerStatus {
	sv.mu.Lock()
	defer sv.mu.Unlock()
	return sv.status
}

func (sv *server) setLocked(state, message string) {
	sv.status.State, sv.status.Message, sv.status.Generation = state, message, sv.gen
	sv.svc.emit(events.LSPStatus, sv.status)
}

func (sv *server) start() ServerStatus {
	sv.mu.Lock()
	defer sv.mu.Unlock()
	sv.wanted = true
	if sv.inst != nil {
		return sv.status
	}
	sv.crashes = nil
	sv.launchLocked()
	return sv.status
}

func (sv *server) cancelRetryLocked() {
	if sv.retry != nil {
		sv.retry.Stop()
		sv.retry = nil
	}
}

// launchLocked starts the process; failures become the server's state.
func (sv *server) launchLocked() {
	sv.cancelRetryLocked()
	cfg := sv.svc.config()
	def := sv.def
	pre, post := toolDirs(def, cfg)
	exe, err := resolveExecutable(def.Command[0], pre, post)
	if err != nil {
		sv.setLocked(StateMissing, fmt.Sprintf("%s was not found. Install it with: %s", def.Command[0], def.Install))
		return
	}
	args, dir, hint := launchArgs(def, cfg)
	sv.setLocked(StateStarting, "")
	gen := sv.gen + 1
	inst, err := startInstance(def.ID, gen, exe, args, dir, sv.handleServerMessage, sv.onExit)
	if err != nil {
		slog.Warn("lsp start", "server", def.ID, "err", err)
		sv.wanted = false
		sv.setLocked(StateCrashed, err.Error())
		return
	}
	sv.gen = gen
	sv.inst = inst
	sv.setLocked(StateRunning, hint)
}

// launchArgs returns the arguments, working directory and a hint to show while running.
func launchArgs(def serverDef, cfg *config) (args []string, dir, hint string) {
	args = slices.Clone(def.Command[1:])
	dir = cfg.root
	if def.kind != kindCSharp || cfg.root == "" {
		return args, dir, ""
	}
	project := cfg.str(settingCSharp)
	if project == "" {
		if found := findDotnetProjects(cfg.root); len(found) > 1 {
			hint = "Several solutions or projects found; choose one with the csharp.project setting."
		}
		return args, dir, hint
	}
	path := filepath.Join(cfg.root, filepath.FromSlash(project))
	if isSolution(path) {
		args = append(args, "--solution", path)
	} else {
		dir = filepath.Dir(path)
	}
	return args, dir, ""
}

// stopWith ends the process and leaves the server in the given state.
func (sv *server) stopWith(state string) {
	sv.mu.Lock()
	sv.wanted = false
	sv.epoch++
	sv.cancelRetryLocked()
	inst := sv.inst
	sv.inst = nil
	sv.watchers = nil
	finished := sv.takeProgressLocked()
	if inst != nil {
		inst.stopping.Store(true)
	}
	if inst != nil || sv.status.State != StateStopped {
		sv.setLocked(state, "")
	}
	sv.mu.Unlock()
	sv.emitProgressDone(finished)
	if inst != nil {
		inst.shutdown()
	}
	sv.svc.syncWatcher()
}

func (sv *server) stop() { sv.stopWith(StateStopped) }

func (sv *server) restart() ServerStatus {
	sv.stopWith(StateRestarting)
	return sv.start()
}

// onExit handles a process that ended; unexpected exits restart with backoff.
func (sv *server) onExit(inst *instance, err error) {
	sv.mu.Lock()
	if sv.inst != inst {
		sv.mu.Unlock()
		return
	}
	sv.inst = nil
	sv.watchers = nil
	finished := sv.takeProgressLocked()
	reason := "exited unexpectedly"
	if err != nil {
		reason = fmt.Sprintf("exited unexpectedly: %v", err)
	}
	if last, _ := inst.lastErr.Load().(string); last != "" {
		reason += " (" + strings.TrimSpace(last) + ")"
	}
	slog.Warn("lsp server exited", "server", sv.def.ID, "reason", reason)

	now := time.Now()
	sv.crashes = append(slices.DeleteFunc(sv.crashes, func(t time.Time) bool { return now.Sub(t) > crashWindow }), now)
	switch {
	case !sv.wanted:
		sv.setLocked(StateStopped, "")
	case len(sv.crashes) >= maxCrashes:
		sv.wanted = false
		sv.setLocked(StateCrashed, fmt.Sprintf("Crashed %d times in a row: %s", len(sv.crashes), reason))
	default:
		delay := restartBackoff[min(len(sv.crashes), len(restartBackoff))-1]
		epoch := sv.epoch
		sv.setLocked(StateRestarting, reason)
		sv.retry = time.AfterFunc(delay, func() {
			defer logx.Recover("lsp.retry")
			sv.mu.Lock()
			defer sv.mu.Unlock()
			if sv.epoch == epoch && sv.wanted && sv.inst == nil {
				sv.launchLocked()
			}
		})
	}
	sv.mu.Unlock()
	sv.emitProgressDone(finished)
	sv.svc.syncWatcher()
}

// reconfigure applies a new definition and restarts the process when it needs to.
func (sv *server) reconfigure(def serverDef, settingsChanged bool) {
	sv.mu.Lock()
	changed := sv.def.runKey != def.runKey
	before := sv.status
	sv.def = def
	sv.fillStatusLocked()
	restart := changed && sv.wanted
	inst := sv.inst
	if !restart && (before.Name != sv.status.Name || before.InstallCommand != sv.status.InstallCommand || !slices.Equal(before.Languages, sv.status.Languages)) {
		sv.svc.emit(events.LSPStatus, sv.status)
	}
	sv.mu.Unlock()
	if restart {
		sv.restart()
		return
	}
	if settingsChanged && inst != nil {
		if body, err := marshalNotification("workspace/didChangeConfiguration", map[string]any{"settings": nil}); err == nil {
			_ = inst.send(body)
		}
	}
}

// send forwards a client message, patching the ones the manager owns.
func (sv *server) send(message string) error {
	sv.mu.Lock()
	inst, state, def := sv.inst, sv.status.State, sv.def
	sv.mu.Unlock()
	if inst == nil {
		slog.Debug("lsp message dropped", "server", def.ID, "state", state)
		if state == StateRestarting || state == StateStarting {
			return nil
		}
		return fmt.Errorf("server %s is %s", def.ID, state)
	}
	body := []byte(message)
	if env, err := parseEnvelope(body); err == nil && env.Method == "initialize" && len(env.ID) > 0 {
		if body, err = patchInitialize(body, sv.svc.config().root, def.InitOptions); err != nil {
			return err
		}
	}
	return inst.send(body)
}

func (sv *server) forward(inst *instance, body []byte) {
	sv.svc.emit(events.LSPMessage, MessageData{ID: sv.def.ID, Generation: inst.gen, Message: string(body)})
}

func (sv *server) reply(inst *instance, id json.RawMessage, result any) {
	body, err := marshalResponse(id, result)
	if err == nil {
		err = inst.send(body)
	}
	if err != nil {
		slog.Warn("lsp reply", "server", sv.def.ID, "err", err)
	}
}

// handleServerMessage answers or filters what the manager owns and forwards the rest.
func (sv *server) handleServerMessage(inst *instance, body []byte) {
	env, err := parseEnvelope(body)
	if err != nil {
		slog.Warn("lsp malformed message", "server", sv.def.ID, "err", err)
		return
	}
	switch {
	case env.Method == "" && string(env.ID) == `"`+shutdownID+`"`:
		inst.acknowledgeShutdown()
		return
	case env.Method == "workspace/configuration" && len(env.ID) > 0:
		result, err := configurationResult(env.Params, sv.svc.config())
		if err != nil {
			slog.Warn("lsp configuration", "server", sv.def.ID, "err", err)
			result = []any{}
		}
		sv.reply(inst, env.ID, result)
		return
	case env.Method == methodRegister && len(env.ID) > 0:
		body = sv.filterRegistration(inst, env, body, "registrations", true)
	case env.Method == methodUnregister && len(env.ID) > 0:
		body = sv.filterRegistration(inst, env, body, "unregisterations", false)
	case env.Method == "$/progress":
		sv.publishProgress(env.Params)
	}
	if body != nil {
		sv.forward(inst, body)
	}
}

// filterRegistration keeps didChangeWatchedFiles watchers in Go. It returns
// the message to forward, or nil when nothing is left for the client.
func (sv *server) filterRegistration(inst *instance, env envelope, body []byte, listKey string, register bool) []byte {
	rest, removed, err := splitWatchedFiles(body, listKey)
	if err != nil {
		slog.Warn("lsp registration", "server", sv.def.ID, "err", err)
		return body
	}
	if len(removed) == 0 {
		return body
	}
	sv.mu.Lock()
	if sv.watchers == nil {
		sv.watchers = map[string][]globWatcher{}
	}
	for _, reg := range removed {
		if !register {
			delete(sv.watchers, reg.ID)
			continue
		}
		list, err := parseWatchers(reg.RegisterOptions, sv.svc.config().root)
		if err != nil {
			slog.Warn("lsp watchers", "server", sv.def.ID, "err", err)
			continue
		}
		sv.watchers[reg.ID] = list
	}
	sv.mu.Unlock()
	sv.svc.syncWatcher()
	if rest == nil {
		sv.reply(inst, env.ID, nil)
	}
	return rest
}

func (sv *server) hasWatchers() bool {
	sv.mu.Lock()
	defer sv.mu.Unlock()
	return len(sv.watchers) > 0
}

// notifyFileChanges sends the changes that match the server's registered watchers.
func (sv *server) notifyFileChanges(changes []fileChange) {
	sv.mu.Lock()
	inst := sv.inst
	var all []globWatcher
	for _, list := range sv.watchers {
		all = append(all, list...)
	}
	sv.mu.Unlock()
	if inst == nil || len(all) == 0 {
		return
	}
	var matched []map[string]any
	for _, change := range changes {
		if slices.ContainsFunc(all, func(w globWatcher) bool { return w.matches(change) }) {
			matched = append(matched, map[string]any{"uri": pathToURI(change.Path), "type": change.Type})
		}
	}
	if len(matched) == 0 {
		return
	}
	body, err := marshalNotification(methodWatched, map[string]any{"changes": matched})
	if err == nil {
		err = inst.send(body)
	}
	if err != nil {
		slog.Debug("lsp watched files", "server", sv.def.ID, "err", err)
	}
}

func (sv *server) publishProgress(params json.RawMessage) {
	sv.mu.Lock()
	update, ok := progressUpdate(sv.def.ID, params, sv.titles)
	sv.mu.Unlock()
	if ok {
		sv.svc.emit(events.LSPProgress, update)
	}
}

// takeProgressLocked returns the progress items a dead server left open.
func (sv *server) takeProgressLocked() []Progress {
	var out []Progress
	for token, title := range sv.titles {
		out = append(out, Progress{Server: sv.def.ID, Token: token, Title: title, Done: true})
	}
	sv.titles = map[string]string{}
	return out
}

func (sv *server) emitProgressDone(list []Progress) {
	for _, p := range list {
		sv.svc.emit(events.LSPProgress, p)
	}
}
