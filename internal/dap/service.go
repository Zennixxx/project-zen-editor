// Package dap runs Debug Adapter Protocol sessions for Python (debugpy) and C# (netcoredbg).
package dap

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"sync"

	"github.com/wailsapp/wails/v3/pkg/application"

	"github.com/Zennixxx/project-zen-editor/internal/appdata"
	"github.com/Zennixxx/project-zen-editor/internal/events"
)

const debugStateFile = "debug.json"

func init() {
	application.RegisterEvent[DebugEvent](events.DAPEvent)
}

type persistedDebugState struct {
	Breakpoints []Breakpoint `json:"breakpoints"`
	Watches     []string     `json:"watches"`
}

// Service is bound to the frontend.
type Service struct {
	dataDir  string
	settings settingsReader
	emit     func(name string, data ...any)
	launcher adapterLauncher

	mu             sync.Mutex
	root           string
	state          SessionState
	configName     string
	adapterType    string
	pauseReason    string
	threadID       int
	threads        []ThreadInfo
	frames         []StackFrameInfo
	activeFrameID  int
	scopes         []ScopeInfo
	locals         []VariableInfo
	watches        []WatchEntry
	breakpoints    []Breakpoint
	console        []ConsoleEntry
	consoleSeq     uint64
	lastError      string
	missing        *MissingAdapter
	lastConfig     *LaunchConfig
	lastActiveFile string
	sess           *session
}

// New creates the debug service. dataDir is the app data directory and root is the open workspace.
func New(dataDir, root string, r settingsReader) *Service {
	s := &Service{
		dataDir:  dataDir,
		settings: r,
		emit:     func(name string, data ...any) { application.Get().Event.Emit(name, data...) },
		launcher: launchAdapter,
		root:     root,
		state:    StateIdle,
	}
	s.loadPersistedLocked()
	return s
}

func newID() string {
	var b [8]byte
	_, _ = rand.Read(b[:])
	return hex.EncodeToString(b[:])
}

// ServiceShutdown stops any active debug session.
func (s *Service) ServiceShutdown() error {
	return s.Stop()
}

// SetRoot switches to another workspace, stopping any active session and loading persisted breakpoints/watches.
//
//wails:ignore
func (s *Service) SetRoot(root string) {
	_ = s.Stop()
	s.mu.Lock()
	s.root = root
	s.console = nil
	s.lastError = ""
	s.missing = nil
	s.lastConfig = nil
	s.lastActiveFile = ""
	s.breakpoints = nil
	s.watches = nil
	s.loadPersistedLocked()
	snap := s.snapshotLocked()
	s.mu.Unlock()
	s.emit(events.DAPEvent, DebugEvent{Kind: "state", Snapshot: &snap})
}

func (s *Service) persistedPathLocked() string {
	if s.dataDir == "" || s.root == "" {
		return ""
	}
	return filepath.Join(appdata.WorkspaceDir(s.dataDir, s.root), debugStateFile)
}

func (s *Service) loadPersistedLocked() {
	path := s.persistedPathLocked()
	if path == "" {
		return
	}
	data, err := os.ReadFile(path)
	if err != nil {
		return
	}
	var saved persistedDebugState
	if err := json.Unmarshal(data, &saved); err != nil {
		return
	}
	for i := range saved.Breakpoints {
		saved.Breakpoints[i].Verified = false
		saved.Breakpoints[i].ActualLine = 0
		saved.Breakpoints[i].Message = ""
		if saved.Breakpoints[i].ID == "" {
			saved.Breakpoints[i].ID = newID()
		}
	}
	s.breakpoints = saved.Breakpoints
	s.watches = make([]WatchEntry, 0, len(saved.Watches))
	for _, expr := range saved.Watches {
		if strings.TrimSpace(expr) != "" {
			s.watches = append(s.watches, WatchEntry{ID: newID(), Expression: expr})
		}
	}
}

func (s *Service) savePersistedLocked() {
	path := s.persistedPathLocked()
	if path == "" {
		return
	}
	watches := make([]string, 0, len(s.watches))
	for _, w := range s.watches {
		watches = append(watches, w.Expression)
	}
	bps := make([]Breakpoint, len(s.breakpoints))
	for i, bp := range s.breakpoints {
		bp.Verified = false
		bp.ActualLine = 0
		bp.Message = ""
		bps[i] = bp
	}
	data, err := json.MarshalIndent(persistedDebugState{Breakpoints: bps, Watches: watches}, "", "  ")
	if err != nil {
		return
	}
	_ = appdata.WriteFile(path, data)
}

func (s *Service) snapshotLocked() Snapshot {
	return Snapshot{
		State:         s.state,
		ConfigName:    s.configName,
		AdapterType:   s.adapterType,
		PauseReason:   s.pauseReason,
		ThreadID:      s.threadID,
		Threads:       slices.Clone(s.threads),
		Frames:        slices.Clone(s.frames),
		ActiveFrameID: s.activeFrameID,
		Scopes:        slices.Clone(s.scopes),
		Locals:        slices.Clone(s.locals),
		Watches:       slices.Clone(s.watches),
		Breakpoints:   slices.Clone(s.breakpoints),
		Console:       slices.Clone(s.console),
		LastError:     s.lastError,
		Missing:       s.missing,
	}
}

// Snapshot returns the current debug state.
func (s *Service) Snapshot() Snapshot {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.snapshotLocked()
}

// Configurations reads and parses .zen/launch.json in the open workspace.
func (s *Service) Configurations() (ConfigurationsResult, error) {
	s.mu.Lock()
	root := s.root
	s.mu.Unlock()
	return readLaunchFile(root)
}

// CreateLaunchConfig creates .zen/launch.json if missing and returns its path.
func (s *Service) CreateLaunchConfig() (string, error) {
	s.mu.Lock()
	root := s.root
	s.mu.Unlock()
	if root == "" {
		return "", errors.New("open a folder first")
	}
	path := filepath.Join(root, filepath.FromSlash(launchRelPath))
	if _, err := os.Stat(path); err == nil {
		return path, nil
	} else if !errors.Is(err, fs.ErrNotExist) {
		return "", fmt.Errorf("stat %s: %w", path, err)
	}
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		return "", fmt.Errorf("create .zen dir: %w", err)
	}
	if err := os.WriteFile(path, []byte(defaultLaunchJSON(root)), 0o644); err != nil {
		return "", fmt.Errorf("write launch.json: %w", err)
	}
	return path, nil
}

// Start launches a debug session for config and activeFile.
func (s *Service) Start(config LaunchConfig, activeFile string) error {
	_ = s.Stop()

	s.mu.Lock()
	root := s.root
	cfgCopy := config
	s.lastConfig = &cfgCopy
	s.lastActiveFile = activeFile
	s.state = StateStarting
	s.configName = config.Name
	s.adapterType = config.Type
	s.pauseReason = ""
	s.threadID = 0
	s.threads = nil
	s.frames = nil
	s.activeFrameID = 0
	s.scopes = nil
	s.locals = nil
	s.lastError = ""
	s.missing = nil
	s.console = nil
	for i := range s.watches {
		s.watches[i].Value = ""
		s.watches[i].Type = ""
		s.watches[i].VariablesReference = 0
		s.watches[i].Error = ""
	}
	for i := range s.breakpoints {
		s.breakpoints[i].Verified = false
		s.breakpoints[i].ActualLine = 0
		s.breakpoints[i].Message = ""
	}
	snap := s.snapshotLocked()
	s.mu.Unlock()
	s.emit(events.DAPEvent, DebugEvent{Kind: "state", Snapshot: &snap})

	resolved, missingVars := substituteConfig(config, root, activeFile, s.settings)
	if len(missingVars) > 0 {
		err := fmt.Errorf("unresolved variable(s) in configuration %q: %s", config.Name, strings.Join(missingVars, ", "))
		s.failStart(err)
		return err
	}

	var sess *session
	logFn := func(kind, text string) {
		entry := s.appendConsoleEntry(kind, text, "", 0)
		s.emitConsoleBatch([]ConsoleEntry{entry})
	}
	handle, err := s.launcher(
		context.Background(),
		resolved,
		root,
		activeFile,
		s.settings,
		logFn,
		func(ev dapEvent) {
			if sess != nil {
				sess.handleEvent(ev)
			}
		},
		func(closeErr error) {
			if sess != nil {
				sess.onClose(closeErr)
			}
		},
	)
	if err != nil {
		s.failStart(err)
		return err
	}

	sess = newSession(s, handle, config.Name, config.Type)
	s.mu.Lock()
	if s.state != StateStarting {
		// Stopped before adapter finished starting.
		s.mu.Unlock()
		sess.stop()
		return nil
	}
	s.sess = sess
	s.mu.Unlock()

	if err := sess.start(context.Background()); err != nil {
		sess.stop()
		s.mu.Lock()
		if s.sess == sess {
			s.sess = nil
		}
		s.mu.Unlock()
		s.failStart(err)
		return err
	}
	return nil
}

func (s *Service) failStart(err error) {
	s.mu.Lock()
	s.state = StateIdle
	s.sess = nil
	s.pauseReason = ""
	s.threadID = 0
	s.threads = nil
	s.frames = nil
	s.activeFrameID = 0
	s.scopes = nil
	s.locals = nil
	var miss *missingAdapterError
	if errors.As(err, &miss) {
		info := miss.info
		s.missing = &info
		s.lastError = ""
	} else {
		s.lastError = err.Error()
		s.missing = nil
	}
	snap := s.snapshotLocked()
	s.mu.Unlock()
	s.emit(events.DAPEvent, DebugEvent{Kind: "state", Snapshot: &snap})
}

// Restart restarts the most recent debug configuration.
func (s *Service) Restart() error {
	s.mu.Lock()
	cfg := s.lastConfig
	file := s.lastActiveFile
	s.mu.Unlock()
	if cfg == nil {
		return errors.New("no previous debug configuration to restart")
	}
	return s.Start(*cfg, file)
}

// Stop terminates the active debug session.
func (s *Service) Stop() error {
	s.mu.Lock()
	sess := s.sess
	s.sess = nil
	if sess == nil && s.state == StateIdle {
		s.mu.Unlock()
		return nil
	}
	s.resetSessionLocked("")
	snap := s.snapshotLocked()
	s.mu.Unlock()

	if sess != nil {
		sess.stop()
	}
	s.emit(events.DAPEvent, DebugEvent{Kind: "state", Snapshot: &snap})
	return nil
}

func (s *Service) resetSessionLocked(errMsg string) {
	s.state = StateIdle
	s.pauseReason = ""
	s.threadID = 0
	s.threads = nil
	s.frames = nil
	s.activeFrameID = 0
	s.scopes = nil
	s.locals = nil
	if errMsg != "" {
		s.lastError = errMsg
	}
	for i := range s.breakpoints {
		s.breakpoints[i].Verified = false
		s.breakpoints[i].ActualLine = 0
		s.breakpoints[i].Message = ""
	}
}

func (s *Service) endSession(sess *session, errMsg string) {
	s.mu.Lock()
	if s.sess != sess {
		s.mu.Unlock()
		return
	}
	s.sess = nil
	s.resetSessionLocked(errMsg)
	snap := s.snapshotLocked()
	s.mu.Unlock()
	sess.flushConsole()
	s.emit(events.DAPEvent, DebugEvent{Kind: "state", Snapshot: &snap})
}

func (s *Service) isCurrentSession(sess *session) bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.sess == sess
}

func (s *Service) markRunningIfStarting(sess *session) {
	s.mu.Lock()
	if s.sess != sess || s.state != StateStarting {
		s.mu.Unlock()
		return
	}
	s.state = StateRunning
	snap := s.snapshotLocked()
	s.mu.Unlock()
	s.emit(events.DAPEvent, DebugEvent{Kind: "state", Snapshot: &snap})
}

func (s *Service) applyPausedState(
	sess *session,
	reason string,
	threadID int,
	threads []ThreadInfo,
	frames []StackFrameInfo,
	activeFrameID int,
	scopes []ScopeInfo,
	locals []VariableInfo,
	watches []WatchEntry,
) {
	s.mu.Lock()
	if s.sess != sess {
		s.mu.Unlock()
		return
	}
	s.state = StatePaused
	s.pauseReason = reason
	s.threadID = threadID
	s.threads = threads
	s.frames = frames
	s.activeFrameID = activeFrameID
	s.scopes = scopes
	s.locals = locals
	if len(watches) == len(s.watches) {
		s.watches = watches
	}
	snap := s.snapshotLocked()
	s.mu.Unlock()
	s.emit(events.DAPEvent, DebugEvent{Kind: "state", Snapshot: &snap})
}

func (s *Service) applyRunningState(sess *session) {
	s.mu.Lock()
	if s.sess != sess {
		s.mu.Unlock()
		return
	}
	s.state = StateRunning
	s.pauseReason = ""
	s.frames = nil
	s.activeFrameID = 0
	s.scopes = nil
	s.locals = nil
	snap := s.snapshotLocked()
	s.mu.Unlock()
	s.emit(events.DAPEvent, DebugEvent{Kind: "state", Snapshot: &snap})
}

func (s *Service) activeSession() (*session, int, int, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.sess == nil || s.state == StateIdle {
		return nil, 0, 0, errors.New("no active debug session")
	}
	return s.sess, s.threadID, s.activeFrameID, nil
}

// Continue resumes execution.
func (s *Service) Continue() error {
	sess, tid, _, err := s.activeSession()
	if err != nil {
		return err
	}
	ctx, cancel := context.WithTimeout(context.Background(), requestTimeout)
	defer cancel()
	return sess.continueExec(ctx, tid)
}

// Pause requests the debuggee to pause.
func (s *Service) Pause() error {
	sess, tid, _, err := s.activeSession()
	if err != nil {
		return err
	}
	ctx, cancel := context.WithTimeout(context.Background(), requestTimeout)
	defer cancel()
	return sess.pauseExec(ctx, tid)
}

// StepOver steps over the current line.
func (s *Service) StepOver() error {
	sess, tid, _, err := s.activeSession()
	if err != nil {
		return err
	}
	ctx, cancel := context.WithTimeout(context.Background(), requestTimeout)
	defer cancel()
	return sess.stepOver(ctx, tid)
}

// StepInto steps into the current call.
func (s *Service) StepInto() error {
	sess, tid, _, err := s.activeSession()
	if err != nil {
		return err
	}
	ctx, cancel := context.WithTimeout(context.Background(), requestTimeout)
	defer cancel()
	return sess.stepInto(ctx, tid)
}

// StepOut steps out of the current frame.
func (s *Service) StepOut() error {
	sess, tid, _, err := s.activeSession()
	if err != nil {
		return err
	}
	ctx, cancel := context.WithTimeout(context.Background(), requestTimeout)
	defer cancel()
	return sess.stepOut(ctx, tid)
}

// SelectFrame switches the inspected stack frame and refreshes its scopes, locals, and watches.
func (s *Service) SelectFrame(frameID int) error {
	sess, _, _, err := s.activeSession()
	if err != nil {
		return err
	}
	ctx, cancel := context.WithTimeout(context.Background(), requestTimeout)
	defer cancel()
	scopes, locals := sess.fetchFrameDetails(ctx, frameID)
	watches := sess.evaluateWatches(ctx, frameID)

	s.mu.Lock()
	if s.sess != sess {
		s.mu.Unlock()
		return nil
	}
	s.activeFrameID = frameID
	s.scopes = scopes
	s.locals = locals
	if len(watches) == len(s.watches) {
		s.watches = watches
	}
	snap := s.snapshotLocked()
	s.mu.Unlock()
	s.emit(events.DAPEvent, DebugEvent{Kind: "state", Snapshot: &snap})
	return nil
}

// SelectThread switches the active thread and refreshes its call stack, locals, and watches.
func (s *Service) SelectThread(threadID int) error {
	sess, _, _, err := s.activeSession()
	if err != nil {
		return err
	}
	ctx, cancel := context.WithTimeout(context.Background(), requestTimeout)
	defer cancel()
	frames, activeFrameID, scopes, locals := sess.fetchThreadDetails(ctx, threadID)
	watches := sess.evaluateWatches(ctx, activeFrameID)

	s.mu.Lock()
	if s.sess != sess {
		s.mu.Unlock()
		return nil
	}
	s.threadID = threadID
	s.frames = frames
	s.activeFrameID = activeFrameID
	s.scopes = scopes
	s.locals = locals
	if len(watches) == len(s.watches) {
		s.watches = watches
	}
	snap := s.snapshotLocked()
	s.mu.Unlock()
	s.emit(events.DAPEvent, DebugEvent{Kind: "state", Snapshot: &snap})
	return nil
}

// Variables expands a variable reference in the active debug session.
func (s *Service) Variables(ref int) ([]VariableInfo, error) {
	sess, _, _, err := s.activeSession()
	if err != nil {
		return nil, err
	}
	ctx, cancel := context.WithTimeout(context.Background(), requestTimeout)
	defer cancel()
	return sess.variables(ctx, ref)
}

// EvaluateConsole evaluates expression in the active frame and logs input and output to the Debug Console.
func (s *Service) EvaluateConsole(expression string) (ConsoleEntry, error) {
	expr := strings.TrimSpace(expression)
	if expr == "" {
		return ConsoleEntry{}, nil
	}
	inEntry := s.appendConsoleEntry("in", expr, "", 0)
	s.emitConsoleBatch([]ConsoleEntry{inEntry})

	sess, _, frameID, err := s.activeSession()
	if err != nil {
		outEntry := s.appendConsoleEntry("err", err.Error(), "", 0)
		s.emitConsoleBatch([]ConsoleEntry{outEntry})
		return outEntry, nil
	}
	ctx, cancel := context.WithTimeout(context.Background(), requestTimeout)
	defer cancel()
	res, err := sess.evaluate(ctx, expr, frameID, "repl")
	if err != nil {
		outEntry := s.appendConsoleEntry("err", err.Error(), "", 0)
		s.emitConsoleBatch([]ConsoleEntry{outEntry})
		return outEntry, nil
	}
	outEntry := s.appendConsoleEntry("out", res.Result, "", 0)
	s.emitConsoleBatch([]ConsoleEntry{outEntry})
	return outEntry, nil
}

// ClearConsole empties the Debug Console buffer.
func (s *Service) ClearConsole() {
	s.mu.Lock()
	s.console = nil
	snap := s.snapshotLocked()
	s.mu.Unlock()
	s.emit(events.DAPEvent, DebugEvent{Kind: "state", Snapshot: &snap})
}

func (s *Service) appendConsoleEntry(kind, text, src string, line int) ConsoleEntry {
	s.mu.Lock()
	s.consoleSeq++
	entry := ConsoleEntry{
		Seq:    s.consoleSeq,
		Kind:   kind,
		Text:   text,
		Source: src,
		Line:   line,
	}
	s.console = append(s.console, entry)
	if len(s.console) > maxConsoleEntries {
		s.console = s.console[len(s.console)-maxConsoleEntries:]
	}
	s.mu.Unlock()
	return entry
}

func (s *Service) emitConsoleBatch(entries []ConsoleEntry) {
	if len(entries) > 0 {
		s.emit(events.DAPEvent, DebugEvent{Kind: "console", Entries: entries})
	}
}

func (s *Service) breakpointsByFile() map[string][]Breakpoint {
	s.mu.Lock()
	defer s.mu.Unlock()
	out := map[string][]Breakpoint{}
	for _, bp := range s.breakpoints {
		out[bp.Path] = append(out[bp.Path], bp)
	}
	return out
}

func (s *Service) syncBreakpointsForPath(path string) {
	s.mu.Lock()
	sess := s.sess
	var matching []Breakpoint
	for _, bp := range s.breakpoints {
		if samePath(bp.Path, path) {
			matching = append(matching, bp)
		}
	}
	s.mu.Unlock()

	if sess != nil {
		ctx, cancel := context.WithTimeout(context.Background(), requestTimeout)
		_ = sess.sendBreakpointsForFile(ctx, path, matching)
		cancel()
	}
	s.emitBreakpoints()
}

func (s *Service) applyBreakpointResults(enabledIDs []string, results []dapBreakpoint) {
	s.mu.Lock()
	for i, id := range enabledIDs {
		if i >= len(results) {
			break
		}
		res := results[i]
		for j := range s.breakpoints {
			if s.breakpoints[j].ID == id {
				s.breakpoints[j].Verified = res.Verified
				s.breakpoints[j].Message = res.Message
				s.breakpoints[j].ActualLine = res.Line
				break
			}
		}
	}
	s.mu.Unlock()
}

func (s *Service) applyBreakpointEvent(res dapBreakpoint) {
	s.mu.Lock()
	changed := false
	for i := range s.breakpoints {
		bp := &s.breakpoints[i]
		pathMatch := res.Source != nil && res.Source.Path != "" && samePath(bp.Path, res.Source.Path)
		lineMatch := res.Line > 0 && (bp.Line == res.Line || bp.ActualLine == res.Line)
		if (pathMatch && lineMatch) || (res.Source == nil && lineMatch) {
			bp.Verified = res.Verified
			bp.Message = res.Message
			if res.Line > 0 {
				bp.ActualLine = res.Line
			}
			changed = true
		}
	}
	bps := slices.Clone(s.breakpoints)
	s.mu.Unlock()
	if changed {
		s.emit(events.DAPEvent, DebugEvent{Kind: "breakpoints", Breakpoints: bps})
	}
}

func (s *Service) emitBreakpoints() {
	s.mu.Lock()
	bps := slices.Clone(s.breakpoints)
	s.mu.Unlock()
	s.emit(events.DAPEvent, DebugEvent{Kind: "breakpoints", Breakpoints: bps})
}

// ToggleBreakpoint adds or removes a breakpoint at path:line.
func (s *Service) ToggleBreakpoint(path string, line int) ([]Breakpoint, error) {
	if path == "" || line < 1 {
		return nil, errors.New("invalid breakpoint location")
	}
	clean := filepath.Clean(path)
	s.mu.Lock()
	idx := slices.IndexFunc(s.breakpoints, func(bp Breakpoint) bool {
		return samePath(bp.Path, clean) && bp.Line == line
	})
	if idx >= 0 {
		s.breakpoints = append(s.breakpoints[:idx], s.breakpoints[idx+1:]...)
	} else {
		s.breakpoints = append(s.breakpoints, Breakpoint{
			ID:      newID(),
			Path:    clean,
			Line:    line,
			Enabled: true,
		})
	}
	s.savePersistedLocked()
	bps := slices.Clone(s.breakpoints)
	s.mu.Unlock()

	s.syncBreakpointsForPath(clean)
	return bps, nil
}

// SetBreakpointEnabled enables or disables a breakpoint by ID.
func (s *Service) SetBreakpointEnabled(id string, enabled bool) ([]Breakpoint, error) {
	s.mu.Lock()
	var path string
	for i := range s.breakpoints {
		if s.breakpoints[i].ID == id {
			s.breakpoints[i].Enabled = enabled
			if !enabled {
				s.breakpoints[i].Verified = false
			}
			path = s.breakpoints[i].Path
			break
		}
	}
	s.savePersistedLocked()
	bps := slices.Clone(s.breakpoints)
	s.mu.Unlock()

	if path != "" {
		s.syncBreakpointsForPath(path)
	}
	return bps, nil
}

// SetBreakpointCondition updates a breakpoint's condition expression.
func (s *Service) SetBreakpointCondition(id string, condition string) ([]Breakpoint, error) {
	s.mu.Lock()
	var path string
	for i := range s.breakpoints {
		if s.breakpoints[i].ID == id {
			s.breakpoints[i].Condition = strings.TrimSpace(condition)
			path = s.breakpoints[i].Path
			break
		}
	}
	s.savePersistedLocked()
	bps := slices.Clone(s.breakpoints)
	s.mu.Unlock()

	if path != "" {
		s.syncBreakpointsForPath(path)
	}
	return bps, nil
}

// RemoveBreakpoint deletes a breakpoint by ID.
func (s *Service) RemoveBreakpoint(id string) ([]Breakpoint, error) {
	s.mu.Lock()
	var path string
	idx := slices.IndexFunc(s.breakpoints, func(bp Breakpoint) bool { return bp.ID == id })
	if idx >= 0 {
		path = s.breakpoints[idx].Path
		s.breakpoints = append(s.breakpoints[:idx], s.breakpoints[idx+1:]...)
	}
	s.savePersistedLocked()
	bps := slices.Clone(s.breakpoints)
	s.mu.Unlock()

	if path != "" {
		s.syncBreakpointsForPath(path)
	}
	return bps, nil
}

// ClearBreakpoints removes all breakpoints.
func (s *Service) ClearBreakpoints() ([]Breakpoint, error) {
	s.mu.Lock()
	paths := map[string]bool{}
	for _, bp := range s.breakpoints {
		paths[bp.Path] = true
	}
	s.breakpoints = nil
	s.savePersistedLocked()
	s.mu.Unlock()

	for p := range paths {
		s.syncBreakpointsForPath(p)
	}
	s.emitBreakpoints()
	return nil, nil
}

func (s *Service) watchesCopy() []WatchEntry {
	s.mu.Lock()
	defer s.mu.Unlock()
	return slices.Clone(s.watches)
}

func (s *Service) evaluateOneWatch(w WatchEntry) WatchEntry {
	s.mu.Lock()
	sess := s.sess
	state := s.state
	frameID := s.activeFrameID
	s.mu.Unlock()
	if sess == nil || state != StatePaused {
		return w
	}
	ctx, cancel := context.WithTimeout(context.Background(), requestTimeout)
	defer cancel()
	res, err := sess.evaluate(ctx, w.Expression, frameID, "watch")
	if err != nil {
		w.Value = ""
		w.Type = ""
		w.VariablesReference = 0
		w.Error = err.Error()
	} else {
		w.Value = res.Result
		w.Type = res.Type
		w.VariablesReference = res.VariablesReference
		w.Error = ""
	}
	return w
}

// AddWatch adds a new watch expression and evaluates it if paused.
func (s *Service) AddWatch(expression string) ([]WatchEntry, error) {
	expr := strings.TrimSpace(expression)
	if expr == "" {
		return s.watchesCopy(), nil
	}
	entry := s.evaluateOneWatch(WatchEntry{ID: newID(), Expression: expr})
	s.mu.Lock()
	s.watches = append(s.watches, entry)
	s.savePersistedLocked()
	out := slices.Clone(s.watches)
	s.mu.Unlock()
	s.emit(events.DAPEvent, DebugEvent{Kind: "watches", Watches: out})
	return out, nil
}

// UpdateWatch updates an existing watch expression and re-evaluates it if paused.
func (s *Service) UpdateWatch(id string, expression string) ([]WatchEntry, error) {
	expr := strings.TrimSpace(expression)
	if expr == "" {
		return s.RemoveWatch(id)
	}
	evaluated := s.evaluateOneWatch(WatchEntry{ID: id, Expression: expr})
	s.mu.Lock()
	for i := range s.watches {
		if s.watches[i].ID == id {
			s.watches[i] = evaluated
			break
		}
	}
	s.savePersistedLocked()
	out := slices.Clone(s.watches)
	s.mu.Unlock()
	s.emit(events.DAPEvent, DebugEvent{Kind: "watches", Watches: out})
	return out, nil
}

// RemoveWatch removes a watch expression by ID.
func (s *Service) RemoveWatch(id string) ([]WatchEntry, error) {
	s.mu.Lock()
	idx := slices.IndexFunc(s.watches, func(w WatchEntry) bool { return w.ID == id })
	if idx >= 0 {
		s.watches = append(s.watches[:idx], s.watches[idx+1:]...)
	}
	s.savePersistedLocked()
	out := slices.Clone(s.watches)
	s.mu.Unlock()
	s.emit(events.DAPEvent, DebugEvent{Kind: "watches", Watches: out})
	return out, nil
}

// ClearWatches removes all watch expressions.
func (s *Service) ClearWatches() ([]WatchEntry, error) {
	s.mu.Lock()
	s.watches = nil
	s.savePersistedLocked()
	s.mu.Unlock()
	s.emit(events.DAPEvent, DebugEvent{Kind: "watches", Watches: nil})
	return nil, nil
}
