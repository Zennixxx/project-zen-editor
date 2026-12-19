package dap

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"io"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"
)

func TestFrameRoundTrip(t *testing.T) {
	var buf bytes.Buffer
	payload := []byte(`{"seq":1,"type":"request","command":"initialize"}`)
	if err := writeMessage(&buf, payload); err != nil {
		t.Fatalf("writeMessage: %v", err)
	}
	// Prepend stray blank lines to verify tolerance.
	raw := append([]byte("\r\n\r\n"), buf.Bytes()...)
	r := bufio.NewReader(bytes.NewReader(raw))
	got, err := readMessage(r)
	if err != nil {
		t.Fatalf("readMessage: %v", err)
	}
	if string(got) != string(payload) {
		t.Fatalf("got %q, want %q", got, payload)
	}
	if _, err := readMessage(r); err != io.EOF {
		t.Fatalf("expected EOF, got %v", err)
	}
}

func TestFrameMalformedHeader(t *testing.T) {
	r := bufio.NewReader(strings.NewReader("BadHeaderWithoutColon\r\n\r\n"))
	if _, err := readMessage(r); err == nil {
		t.Fatal("expected error for malformed header")
	}
}

func TestParseAndSubstituteLaunchJSON(t *testing.T) {
	src := `{
		// comment
		"version": "0.2.0",
		"configurations": [
			{
				"name": "Py App",
				"type": "python",
				"request": "launch",
				"program": "${workspaceFolder}/app.py",
				"args": ["--file", "${fileBasenameNoExtension}"],
				"env": {"ROOT": "${workspaceFolder}"},
			},
			{"name": "", "type": "python"}
		]
	}`
	cfgs, problems := parseLaunchJSON(src)
	if len(cfgs) != 1 {
		t.Fatalf("expected 1 valid config, got %d", len(cfgs))
	}
	if len(problems) != 1 {
		t.Fatalf("expected 1 problem, got %v", problems)
	}

	root := t.TempDir()
	active := filepath.Join(root, "main.py")
	sub, missing := substituteConfig(cfgs[0], root, active, nil)
	if len(missing) != 0 {
		t.Fatalf("unexpected missing vars: %v", missing)
	}
	wantProg := filepath.Join(root, "app.py")
	if sub.Program != wantProg {
		t.Fatalf("Program = %q, want %q", sub.Program, wantProg)
	}
	if sub.Args[1] != "main" {
		t.Fatalf("Args[1] = %q, want main", sub.Args[1])
	}
	if sub.Env["ROOT"] != root {
		t.Fatalf("Env[ROOT] = %q, want %q", sub.Env["ROOT"], root)
	}
}

type mockAdapter struct {
	clientR *io.PipeReader
	clientW *io.PipeWriter
	srvR    *io.PipeReader
	srvW    *io.PipeWriter
	wmu     sync.Mutex
	seq     int
	debugpy bool // true: initialized only after launch; false: initialized after initialize
	cmds    []string
	cmdsMu  sync.Mutex
}

func newMockAdapter(debugpyStyle bool) *mockAdapter {
	c2sR, c2sW := io.Pipe()
	s2cR, s2cW := io.Pipe()
	m := &mockAdapter{
		clientR: s2cR,
		clientW: c2sW,
		srvR:    c2sR,
		srvW:    s2cW,
		debugpy: debugpyStyle,
	}
	go m.serve()
	return m
}

func (m *mockAdapter) send(msg any) {
	data, _ := json.Marshal(msg)
	m.wmu.Lock()
	_ = writeMessage(m.srvW, data)
	m.wmu.Unlock()
}

func (m *mockAdapter) sendEvent(event string, body any) {
	m.seq++
	raw, _ := json.Marshal(body)
	m.send(dapEvent{Seq: m.seq, Type: "event", Event: event, Body: raw})
}

func (m *mockAdapter) sendResp(req dapRequest, ok bool, msg string, body any) {
	m.seq++
	var raw json.RawMessage
	if body != nil {
		raw, _ = json.Marshal(body)
	}
	m.send(dapResponse{
		Seq:        m.seq,
		Type:       "response",
		RequestSeq: req.Seq,
		Success:    ok,
		Command:    req.Command,
		Message:    msg,
		Body:       raw,
	})
}

func (m *mockAdapter) serve() {
	br := bufio.NewReader(m.srvR)
	var pendingLaunch *dapRequest
	for {
		body, err := readMessage(br)
		if err != nil {
			return
		}
		var req dapRequest
		if err := json.Unmarshal(body, &req); err != nil {
			continue
		}
		m.cmdsMu.Lock()
		m.cmds = append(m.cmds, req.Command)
		m.cmdsMu.Unlock()

		switch req.Command {
		case "initialize":
			m.sendResp(req, true, "", capabilities{SupportsConfigurationDoneRequest: true})
			if !m.debugpy {
				m.sendEvent("initialized", map[string]any{})
			}
		case "launch":
			if m.debugpy {
				cp := req
				pendingLaunch = &cp
				m.sendEvent("initialized", map[string]any{})
			} else {
				m.sendResp(req, true, "", nil)
			}
		case "setBreakpoints":
			var args setBreakpointsArgs
			_ = json.Unmarshal(mustMarshal(req.Arguments), &args)
			bps := make([]dapBreakpoint, len(args.Breakpoints))
			for i, sb := range args.Breakpoints {
				bps[i] = dapBreakpoint{ID: i + 1, Verified: true, Line: sb.Line}
			}
			m.sendResp(req, true, "", setBreakpointsBody{Breakpoints: bps})
		case "setExceptionBreakpoints":
			m.sendResp(req, true, "", nil)
		case "configurationDone":
			m.sendResp(req, true, "", nil)
			if pendingLaunch != nil {
				m.sendResp(*pendingLaunch, true, "", nil)
				pendingLaunch = nil
			}
			m.sendEvent("output", outputBody{Category: "stdout", Output: "hello from debuggee\n"})
			m.sendEvent("stopped", stoppedBody{Reason: "breakpoint", ThreadID: 1, AllThreadsStopped: true})
		case "threads":
			m.sendResp(req, true, "", threadsBody{Threads: []dapThread{{ID: 1, Name: "MainThread"}}})
		case "stackTrace":
			m.sendResp(req, true, "", stackTraceBody{
				StackFrames: []dapStackFrame{
					{ID: 10, Name: "main", Source: &source{Name: "app.py", Path: "/proj/app.py"}, Line: 12, Column: 1},
				},
			})
		case "scopes":
			m.sendResp(req, true, "", scopesBody{Scopes: []dapScope{{Name: "Locals", VariablesReference: 100}}})
		case "variables":
			var args variablesArgs
			_ = json.Unmarshal(mustMarshal(req.Arguments), &args)
			if args.VariablesReference == 100 {
				m.sendResp(req, true, "", variablesBody{
					Variables: []dapVariable{{Name: "user", Value: "User(name='Ada')", Type: "User", VariablesReference: 101}},
				})
			} else {
				m.sendResp(req, true, "", variablesBody{
					Variables: []dapVariable{{Name: "name", Value: "'Ada'", Type: "str"}},
				})
			}
		case "evaluate":
			var args evaluateArgs
			_ = json.Unmarshal(mustMarshal(req.Arguments), &args)
			if args.Expression == "bad_expr" {
				m.sendResp(req, false, "NameError: name 'bad_expr' is not defined", nil)
			} else {
				m.sendResp(req, true, "", evaluateBody{Result: "42", Type: "int"})
			}
		case "next", "stepIn", "stepOut", "continue":
			m.sendResp(req, true, "", nil)
			if req.Command == "next" || req.Command == "stepIn" || req.Command == "stepOut" {
				m.sendEvent("stopped", stoppedBody{Reason: "step", ThreadID: 1})
			}
		case "disconnect":
			m.sendResp(req, true, "", nil)
			_ = m.srvW.Close()
			_ = m.srvR.Close()
			return
		}
	}
}

func mustMarshal(v any) []byte {
	b, _ := json.Marshal(v)
	return b
}

func waitFor(t *testing.T, timeout time.Duration, cond func() bool, desc string) {
	t.Helper()
	deadline := time.Now().Add(timeout)
	for time.Now().Before(deadline) {
		if cond() {
			return
		}
		time.Sleep(15 * time.Millisecond)
	}
	t.Fatalf("timed out waiting for %s", desc)
}

func runSessionFlowTest(t *testing.T, debugpyStyle bool) {
	t.Helper()
	dataDir := t.TempDir()
	root := t.TempDir()

	svc := New(dataDir, root, nil)
	svc.emit = func(string, ...any) {}
	var mock *mockAdapter
	svc.launcher = func(_ context.Context, cfg LaunchConfig, _, _ string, _ settingsReader, _ func(string, string), onEvent func(dapEvent), onClose func(error)) (*adapterHandle, error) {
		mock = newMockAdapter(debugpyStyle)
		rw := newConn(mock.clientR, mock.clientW, func() error {
			_ = mock.srvW.Close()
			_ = mock.srvR.Close()
			return nil
		}, onEvent, onClose)
		return &adapterHandle{
			rw:         rw,
			adapterID:  cfg.Type,
			launchArgs: map[string]any{"type": cfg.Type, "request": "launch"},
			request:    "launch",
		}, nil
	}

	if _, err := svc.ToggleBreakpoint(filepath.Join(root, "app.py"), 12); err != nil {
		t.Fatalf("ToggleBreakpoint: %v", err)
	}
	if _, err := svc.AddWatch("x + 1"); err != nil {
		t.Fatalf("AddWatch 1: %v", err)
	}
	if _, err := svc.AddWatch("bad_expr"); err != nil {
		t.Fatalf("AddWatch 2: %v", err)
	}

	if err := svc.Start(LaunchConfig{Name: "Test", Type: "python", Request: "launch"}, filepath.Join(root, "app.py")); err != nil {
		t.Fatalf("Start: %v", err)
	}

	waitFor(t, 3*time.Second, func() bool {
		return svc.Snapshot().State == StatePaused
	}, "paused state")

	snap := svc.Snapshot()
	if len(snap.Frames) != 1 || snap.Frames[0].Name != "main" {
		t.Fatalf("unexpected frames: %+v", snap.Frames)
	}
	if len(snap.Locals) != 1 || snap.Locals[0].Name != "user" {
		t.Fatalf("unexpected locals: %+v", snap.Locals)
	}
	if !snap.Breakpoints[0].Verified {
		t.Fatalf("expected verified breakpoint, got %+v", snap.Breakpoints[0])
	}
	if snap.Watches[0].Value != "42" || snap.Watches[1].Error == "" {
		t.Fatalf("unexpected watches: %+v", snap.Watches)
	}

	children, err := svc.Variables(101)
	if err != nil || len(children) != 1 || children[0].Name != "name" {
		t.Fatalf("Variables(101) = %+v, err=%v", children, err)
	}

	entry, err := svc.EvaluateConsole("x + 1")
	if err != nil || entry.Kind != "out" || entry.Text != "42" {
		t.Fatalf("EvaluateConsole = %+v, err=%v", entry, err)
	}

	if err := svc.StepOver(); err != nil {
		t.Fatalf("StepOver: %v", err)
	}
	waitFor(t, 2*time.Second, func() bool {
		return svc.Snapshot().State == StatePaused && svc.Snapshot().PauseReason == "step"
	}, "step pause")

	if _, err := svc.SetBreakpointCondition(snap.Breakpoints[0].ID, "i > 5"); err != nil {
		t.Fatalf("SetBreakpointCondition: %v", err)
	}
	if err := svc.Continue(); err != nil {
		t.Fatalf("Continue: %v", err)
	}
	if err := svc.Stop(); err != nil {
		t.Fatalf("Stop: %v", err)
	}
	if svc.Snapshot().State != StateIdle {
		t.Fatalf("expected idle after Stop, got %s", svc.Snapshot().State)
	}
}

func TestSessionFlowDebugpyAndNetCoreDbg(t *testing.T) {
	t.Run("debugpy", func(t *testing.T) { runSessionFlowTest(t, true) })
	t.Run("netcoredbg", func(t *testing.T) { runSessionFlowTest(t, false) })
}

func TestBreakpointAndWatchPersistence(t *testing.T) {
	dataDir := t.TempDir()
	rootA := t.TempDir()
	rootB := t.TempDir()

	svc := New(dataDir, rootA, nil)
	svc.emit = func(string, ...any) {}

	if _, err := svc.ToggleBreakpoint(filepath.Join(rootA, "a.py"), 5); err != nil {
		t.Fatalf("ToggleBreakpoint: %v", err)
	}
	if _, err := svc.AddWatch("counter"); err != nil {
		t.Fatalf("AddWatch: %v", err)
	}

	svc.SetRoot(rootB)
	if len(svc.Snapshot().Breakpoints) != 0 || len(svc.Snapshot().Watches) != 0 {
		t.Fatalf("expected empty state on rootB, got %+v", svc.Snapshot())
	}

	svc.SetRoot(rootA)
	snap := svc.Snapshot()
	if len(snap.Breakpoints) != 1 || snap.Breakpoints[0].Line != 5 {
		t.Fatalf("expected restored breakpoint on rootA, got %+v", snap.Breakpoints)
	}
	if len(snap.Watches) != 1 || snap.Watches[0].Expression != "counter" {
		t.Fatalf("expected restored watch on rootA, got %+v", snap.Watches)
	}
}
