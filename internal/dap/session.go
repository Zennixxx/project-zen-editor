package dap

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"path/filepath"
	"sync"
	"time"

	"github.com/Zennixxx/project-zen-editor/internal/logx"
)

const (
	initTimeout       = 15 * time.Second
	requestTimeout    = 10 * time.Second
	disconnectTimeout = 1500 * time.Millisecond
	consoleFlushDelay = 16 * time.Millisecond
	consoleFlushBatch = 64
	maxConsoleEntries = 2000
)

type session struct {
	svc        *Service
	handle     *adapterHandle
	configName string
	adapterTyp string

	initOnce sync.Once
	initCh   chan struct{}

	stopOnce sync.Once
	closedCh chan struct{}

	eventMu sync.Mutex // serializes stopped/continued state fetches

	consoleMu    sync.Mutex
	consoleQueue []ConsoleEntry
	consoleTimer *time.Timer
}

func newSession(svc *Service, handle *adapterHandle, configName, adapterTyp string) *session {
	return &session{
		svc:        svc,
		handle:     handle,
		configName: configName,
		adapterTyp: adapterTyp,
		initCh:     make(chan struct{}),
		closedCh:   make(chan struct{}),
	}
}

func (s *session) start(ctx context.Context) error {
	initCtx, cancel := context.WithTimeout(ctx, initTimeout)
	defer cancel()

	var caps capabilities
	if err := s.handle.rw.call(initCtx, "initialize", initializeArgs{
		ClientID:                     "zen-editor",
		ClientName:                   "Zen Editor",
		AdapterID:                    s.handle.adapterID,
		LinesStartAt1:                true,
		ColumnsStartAt1:              true,
		PathFormat:                   "path",
		SupportsVariableType:         true,
		SupportsRunInTerminalRequest: false,
	}, &caps); err != nil {
		return fmt.Errorf("initialize: %w", err)
	}

	reqName := s.handle.request
	if reqName == "" {
		reqName = "launch"
	}
	// Send launch/attach asynchronously: debugpy waits for configurationDone before replying
	// and only emits initialized after receiving launch.
	launchCh, err := s.handle.rw.callAsync(reqName, s.handle.launchArgs)
	if err != nil {
		return fmt.Errorf("%s: %w", reqName, err)
	}

	var earlyResp *dapResponse
	select {
	case <-s.initCh:
	case resp, ok := <-launchCh:
		if !ok || resp == nil {
			return errConnClosed
		}
		if !resp.Success {
			if resp.Message != "" {
				return fmt.Errorf("%s: %s", reqName, resp.Message)
			}
			return fmt.Errorf("%s failed", reqName)
		}
		earlyResp = resp
		select {
		case <-s.initCh:
		case <-s.closedCh:
			return errConnClosed
		case <-initCtx.Done():
			return fmt.Errorf("waiting for initialized event: %w", initCtx.Err())
		}
	case <-s.closedCh:
		return errConnClosed
	case <-initCtx.Done():
		return fmt.Errorf("waiting for initialized event: %w", initCtx.Err())
	}

	if err := s.sendAllBreakpoints(initCtx); err != nil {
		return err
	}
	if err := s.handle.rw.call(initCtx, "setExceptionBreakpoints", setExceptionBreakpointsArgs{Filters: []string{}}, nil); err != nil {
		// Some minimal adapters do not support exception breakpoints; ignore unless connection closed.
		if errors.Is(err, errConnClosed) {
			return err
		}
	}
	if err := s.handle.rw.call(initCtx, "configurationDone", map[string]any{}, nil); err != nil {
		return fmt.Errorf("configurationDone: %w", err)
	}

	if earlyResp == nil {
		select {
		case resp, ok := <-launchCh:
			if !ok || resp == nil {
				return errConnClosed
			}
			if !resp.Success {
				if resp.Message != "" {
					return fmt.Errorf("%s: %s", reqName, resp.Message)
				}
				return fmt.Errorf("%s failed", reqName)
			}
		case <-s.closedCh:
			return errConnClosed
		case <-initCtx.Done():
			return fmt.Errorf("waiting for %s response: %w", reqName, initCtx.Err())
		}
	}

	s.svc.markRunningIfStarting(s)
	return nil
}

func (s *session) sendAllBreakpoints(ctx context.Context) error {
	byFile := s.svc.breakpointsByFile()
	for path, bps := range byFile {
		if err := s.sendBreakpointsForFile(ctx, path, bps); err != nil {
			return err
		}
	}
	return nil
}

func (s *session) sendBreakpointsForFile(ctx context.Context, path string, bps []Breakpoint) error {
	srcBps := make([]sourceBreakpoint, 0, len(bps))
	var enabledIDs []string
	for _, bp := range bps {
		if !bp.Enabled {
			continue
		}
		srcBps = append(srcBps, sourceBreakpoint{
			Line:      bp.Line,
			Condition: bp.Condition,
		})
		enabledIDs = append(enabledIDs, bp.ID)
	}
	var body setBreakpointsBody
	err := s.handle.rw.call(ctx, "setBreakpoints", setBreakpointsArgs{
		Source:      source{Name: filepath.Base(path), Path: path},
		Breakpoints: srcBps,
	}, &body)
	if err != nil {
		return fmt.Errorf("setBreakpoints %s: %w", filepath.Base(path), err)
	}
	s.svc.applyBreakpointResults(enabledIDs, body.Breakpoints)
	return nil
}

func (s *session) handleEvent(ev dapEvent) {
	switch ev.Event {
	case "initialized":
		s.initOnce.Do(func() { close(s.initCh) })
	case "stopped":
		var body stoppedBody
		_ = json.Unmarshal(ev.Body, &body)
		logx.Go("dap.stopped", func() { s.onStopped(body) })
	case "continued":
		var body continuedBody
		_ = json.Unmarshal(ev.Body, &body)
		logx.Go("dap.continued", func() { s.onContinued(body) })
	case "breakpoint":
		var body breakpointEventBody
		if err := json.Unmarshal(ev.Body, &body); err == nil {
			s.svc.applyBreakpointEvent(body.Breakpoint)
		}
	case "output":
		var body outputBody
		if err := json.Unmarshal(ev.Body, &body); err == nil {
			s.enqueueOutput(body)
		}
	case "terminated", "exited":
		logx.Go("dap.terminated", func() { s.svc.endSession(s, "") })
	}
}

func (s *session) onClose(err error) {
	s.stopOnce.Do(func() { close(s.closedCh) })
	msg := ""
	if err != nil && !errors.Is(err, errConnClosed) {
		msg = err.Error()
	}
	s.svc.endSession(s, msg)
}

func (s *session) onStopped(body stoppedBody) {
	s.eventMu.Lock()
	defer s.eventMu.Unlock()
	if !s.svc.isCurrentSession(s) {
		return
	}

	ctx, cancel := context.WithTimeout(context.Background(), requestTimeout)
	defer cancel()

	var tBody threadsBody
	_ = s.handle.rw.call(ctx, "threads", nil, &tBody)
	threads := make([]ThreadInfo, 0, len(tBody.Threads))
	for _, t := range tBody.Threads {
		threads = append(threads, ThreadInfo(t))
	}

	threadID := body.ThreadID
	if threadID == 0 && len(threads) > 0 {
		threadID = threads[0].ID
	}

	frames, activeFrameID, scopes, locals := s.fetchThreadDetails(ctx, threadID)
	watches := s.evaluateWatches(ctx, activeFrameID)

	reason := body.Reason
	if body.Description != "" {
		reason = body.Description
	}
	s.svc.applyPausedState(s, reason, threadID, threads, frames, activeFrameID, scopes, locals, watches)
}

func (s *session) onContinued(_ continuedBody) {
	s.eventMu.Lock()
	defer s.eventMu.Unlock()
	if !s.svc.isCurrentSession(s) {
		return
	}
	s.svc.applyRunningState(s)
}

func (s *session) fetchThreadDetails(ctx context.Context, threadID int) ([]StackFrameInfo, int, []ScopeInfo, []VariableInfo) {
	if threadID == 0 {
		return nil, 0, nil, nil
	}
	var stBody stackTraceBody
	if err := s.handle.rw.call(ctx, "stackTrace", stackTraceArgs{ThreadID: threadID, Levels: 50}, &stBody); err != nil {
		return nil, 0, nil, nil
	}
	frames := make([]StackFrameInfo, 0, len(stBody.StackFrames))
	for _, f := range stBody.StackFrames {
		var path string
		var module string
		if f.Source != nil {
			path = f.Source.Path
			module = f.Source.Name
		}
		frames = append(frames, StackFrameInfo{
			ID:     f.ID,
			Name:   f.Name,
			Path:   path,
			Line:   f.Line,
			Column: f.Column,
			Module: module,
			Subtle: f.PresentationHint == "subtle" || f.PresentationHint == "deemphasize",
		})
	}
	if len(frames) == 0 {
		return frames, 0, nil, nil
	}
	activeID := frames[0].ID
	scopes, locals := s.fetchFrameDetails(ctx, activeID)
	return frames, activeID, scopes, locals
}

func (s *session) fetchFrameDetails(ctx context.Context, frameID int) ([]ScopeInfo, []VariableInfo) {
	var scBody scopesBody
	if err := s.handle.rw.call(ctx, "scopes", scopesArgs{FrameID: frameID}, &scBody); err != nil {
		return nil, nil
	}
	scopes := make([]ScopeInfo, 0, len(scBody.Scopes))
	for _, sc := range scBody.Scopes {
		scopes = append(scopes, ScopeInfo(sc))
	}
	var locals []VariableInfo
	for _, sc := range scopes {
		if !sc.Expensive && sc.VariablesReference > 0 {
			vars, err := s.variables(ctx, sc.VariablesReference)
			if err == nil {
				locals = vars
			}
			break
		}
	}
	return scopes, locals
}

func (s *session) variables(ctx context.Context, ref int) ([]VariableInfo, error) {
	var vBody variablesBody
	if err := s.handle.rw.call(ctx, "variables", variablesArgs{VariablesReference: ref}, &vBody); err != nil {
		return nil, err
	}
	out := make([]VariableInfo, 0, len(vBody.Variables))
	for _, v := range vBody.Variables {
		out = append(out, VariableInfo(v))
	}
	return out, nil
}

func (s *session) evaluate(ctx context.Context, expr string, frameID int, evalCtx string) (evaluateBody, error) {
	var body evaluateBody
	err := s.handle.rw.call(ctx, "evaluate", evaluateArgs{
		Expression: expr,
		FrameID:    frameID,
		Context:    evalCtx,
	}, &body)
	return body, err
}

func (s *session) evaluateWatches(ctx context.Context, frameID int) []WatchEntry {
	watches := s.svc.watchesCopy()
	if len(watches) == 0 {
		return watches
	}
	for i := range watches {
		res, err := s.evaluate(ctx, watches[i].Expression, frameID, "watch")
		if err != nil {
			watches[i].Value = ""
			watches[i].Type = ""
			watches[i].VariablesReference = 0
			watches[i].Error = err.Error()
		} else {
			watches[i].Value = res.Result
			watches[i].Type = res.Type
			watches[i].VariablesReference = res.VariablesReference
			watches[i].Error = ""
		}
	}
	return watches
}

func (s *session) enqueueOutput(body outputBody) {
	if body.Output == "" {
		return
	}
	kind := "out"
	switch body.Category {
	case "stderr":
		kind = "err"
	case "console", "telemetry":
		kind = "log"
	}
	var src string
	if body.Source != nil {
		if body.Source.Name != "" {
			src = body.Source.Name
		} else if body.Source.Path != "" {
			src = filepath.Base(body.Source.Path)
		}
	}
	entry := s.svc.appendConsoleEntry(kind, body.Output, src, body.Line)

	s.consoleMu.Lock()
	s.consoleQueue = append(s.consoleQueue, entry)
	flushNow := len(s.consoleQueue) >= consoleFlushBatch
	if flushNow {
		if s.consoleTimer != nil {
			s.consoleTimer.Stop()
			s.consoleTimer = nil
		}
		batch := s.consoleQueue
		s.consoleQueue = nil
		s.consoleMu.Unlock()
		s.svc.emitConsoleBatch(batch)
		return
	}
	if s.consoleTimer == nil {
		s.consoleTimer = time.AfterFunc(consoleFlushDelay, s.flushConsole)
	}
	s.consoleMu.Unlock()
}

func (s *session) flushConsole() {
	s.consoleMu.Lock()
	if s.consoleTimer != nil {
		s.consoleTimer = nil
	}
	batch := s.consoleQueue
	s.consoleQueue = nil
	s.consoleMu.Unlock()
	if len(batch) > 0 {
		s.svc.emitConsoleBatch(batch)
	}
}

func (s *session) continueExec(ctx context.Context, threadID int) error {
	if err := s.handle.rw.call(ctx, "continue", threadActionArgs{ThreadID: threadID}, nil); err != nil {
		return err
	}
	s.svc.applyRunningState(s)
	return nil
}

func (s *session) pauseExec(ctx context.Context, threadID int) error {
	return s.handle.rw.call(ctx, "pause", threadActionArgs{ThreadID: threadID}, nil)
}

func (s *session) stepOver(ctx context.Context, threadID int) error {
	if err := s.handle.rw.call(ctx, "next", threadActionArgs{ThreadID: threadID}, nil); err != nil {
		return err
	}
	s.svc.applyRunningState(s)
	return nil
}

func (s *session) stepInto(ctx context.Context, threadID int) error {
	if err := s.handle.rw.call(ctx, "stepIn", threadActionArgs{ThreadID: threadID}, nil); err != nil {
		return err
	}
	s.svc.applyRunningState(s)
	return nil
}

func (s *session) stepOut(ctx context.Context, threadID int) error {
	if err := s.handle.rw.call(ctx, "stepOut", threadActionArgs{ThreadID: threadID}, nil); err != nil {
		return err
	}
	s.svc.applyRunningState(s)
	return nil
}

func (s *session) stop() {
	s.stopOnce.Do(func() {
		close(s.closedCh)
	})
	s.flushConsole()
	if s.handle != nil {
		ctx, cancel := context.WithTimeout(context.Background(), disconnectTimeout)
		_ = s.handle.rw.call(ctx, "disconnect", disconnectArgs{TerminateDebuggee: true}, nil)
		cancel()
		_ = s.handle.rw.close()
		if s.handle.proc != nil {
			_ = s.handle.proc.Kill()
		}
	}
}
