package lsp

import (
	"bufio"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"
)

// TestMain doubles as a fake language server when ZEN_LSP_FAKE is set.
func TestMain(m *testing.M) {
	if mode := os.Getenv("ZEN_LSP_FAKE"); mode != "" {
		runFakeServer(mode)
		return
	}
	os.Exit(m.Run())
}

// runFakeServer answers initialize, asks for configuration and watchers after
// initialized, and echoes everything else back as test/echo notifications.
func runFakeServer(mode string) {
	if mode == "crash" {
		fmt.Fprintln(os.Stderr, "boom")
		os.Exit(1)
	}
	in := bufio.NewReader(os.Stdin)
	write := func(v any) {
		data, _ := json.Marshal(v)
		_ = writeMessage(os.Stdout, data)
	}
	for {
		body, err := readMessage(in)
		if err != nil {
			os.Exit(0)
		}
		var msg map[string]any
		_ = json.Unmarshal(body, &msg)
		method, _ := msg["method"].(string)
		switch method {
		case "initialize":
			write(map[string]any{"jsonrpc": "2.0", "id": msg["id"], "result": map[string]any{"capabilities": map[string]any{}, "echo": msg["params"]}})
		case "initialized":
			write(map[string]any{"jsonrpc": "2.0", "id": 100, "method": "workspace/configuration", "params": map[string]any{"items": []any{map[string]any{"section": "python"}}}})
			write(map[string]any{"jsonrpc": "2.0", "id": 101, "method": "client/registerCapability", "params": map[string]any{"registrations": []any{
				map[string]any{"id": "w1", "method": "workspace/didChangeWatchedFiles", "registerOptions": map[string]any{"watchers": []any{map[string]any{"globPattern": "**/*.py"}}}},
				map[string]any{"id": "o1", "method": "textDocument/didSave", "registerOptions": map[string]any{}},
			}}})
		case "shutdown":
			write(map[string]any{"jsonrpc": "2.0", "id": msg["id"], "result": nil})
		case "exit":
			os.Exit(0)
		default:
			write(map[string]any{"jsonrpc": "2.0", "method": "test/echo", "params": msg})
		}
	}
}

type recorder struct {
	mu     sync.Mutex
	events []recorded
}

type recorded struct {
	name string
	data any
}

func (r *recorder) emit(name string, data ...any) {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.events = append(r.events, recorded{name, data[0]})
}

func (r *recorder) find(match func(recorded) bool) bool {
	r.mu.Lock()
	defer r.mu.Unlock()
	for _, e := range r.events {
		if match(e) {
			return true
		}
	}
	return false
}

func (r *recorder) messages(id string) []string {
	r.mu.Lock()
	defer r.mu.Unlock()
	var out []string
	for _, e := range r.events {
		if m, ok := e.data.(MessageData); ok && m.ID == id {
			out = append(out, m.Message)
		}
	}
	return out
}

func waitFor(t *testing.T, what string, cond func() bool) {
	t.Helper()
	deadline := time.Now().Add(10 * time.Second)
	for time.Now().Before(deadline) {
		if cond() {
			return
		}
		time.Sleep(10 * time.Millisecond)
	}
	t.Fatalf("timed out waiting for %s", what)
}

func newFakeService(t *testing.T, mode string) (*Service, *recorder, string) {
	t.Helper()
	t.Setenv("ZEN_LSP_FAKE", mode)
	root := t.TempDir()
	s := New(root)
	rec := &recorder{}
	s.emit = rec.emit
	t.Cleanup(s.stopAll)
	settings := fmt.Sprintf(`{"lsp.servers":{"fake":{"command":[%q],"languages":["python"],"initializationOptions":{"a":{"b":1}}}},"python.interpreterPath":"/opt/py/bin/python"}`, os.Args[0])
	if err := s.SetConfiguration(settings); err != nil {
		t.Fatal(err)
	}
	return s, rec, root
}

func hasState(rec *recorder, state string, gen int) bool {
	return rec.find(func(e recorded) bool {
		st, ok := e.data.(ServerStatus)
		return ok && st.ID == "fake" && st.State == state && st.Generation == gen
	})
}

func TestSessionPatchesInitializeAndOwnsConfigurationAndWatchers(t *testing.T) {
	s, rec, root := newFakeService(t, "ok")
	st, err := s.Start("fake")
	if err != nil || st.State != StateRunning || st.Generation != 1 {
		t.Fatalf("Start = %+v, %v", st, err)
	}

	init := `{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"rootUri":null,"capabilities":{},"initializationOptions":{"a":{"c":2}}}}`
	if err := s.Send("fake", init); err != nil {
		t.Fatal(err)
	}
	waitFor(t, "initialize result", func() bool {
		for _, m := range rec.messages("fake") {
			if strings.Contains(m, `"echo"`) {
				var res struct {
					Result struct {
						Echo struct {
							RootURI string         `json:"rootUri"`
							Folders []any          `json:"workspaceFolders"`
							Init    map[string]any `json:"initializationOptions"`
							Caps    struct {
								Workspace struct {
									Configuration bool `json:"configuration"`
								} `json:"workspace"`
							} `json:"capabilities"`
						} `json:"echo"`
					} `json:"result"`
				}
				if err := json.Unmarshal([]byte(m), &res); err != nil {
					t.Fatal(err)
				}
				echo := res.Result.Echo
				if echo.RootURI != pathToURI(root) || len(echo.Folders) != 1 || !echo.Caps.Workspace.Configuration {
					t.Errorf("initialize not patched: %s", m)
				}
				if b := echo.Init["a"].(map[string]any); b["b"] != float64(1) || b["c"] != float64(2) {
					t.Errorf("initialization options not merged: %v", echo.Init)
				}
				return true
			}
		}
		return false
	})

	if err := s.Send("fake", `{"jsonrpc":"2.0","method":"initialized","params":{}}`); err != nil {
		t.Fatal(err)
	}
	// The register request keeps only the non-watcher entry; configuration is never forwarded.
	waitFor(t, "filtered registration", func() bool {
		for _, m := range rec.messages("fake") {
			if strings.Contains(m, "client/registerCapability") {
				if strings.Contains(m, "didChangeWatchedFiles") || !strings.Contains(m, "textDocument/didSave") {
					t.Errorf("registration not filtered: %s", m)
				}
				return true
			}
		}
		return false
	})
	for _, m := range rec.messages("fake") {
		if strings.Contains(m, "workspace/configuration") {
			t.Errorf("configuration request leaked to client: %s", m)
		}
	}
	// The fake echoes the configuration response it got from Go.
	waitFor(t, "configuration answer", func() bool {
		for _, m := range rec.messages("fake") {
			if strings.Contains(m, `"pythonPath":"/opt/py/bin/python"`) {
				return true
			}
		}
		return false
	})

	// A matching file change reaches the server as didChangeWatchedFiles.
	waitFor(t, "file watcher", func() bool { s.mu.Lock(); defer s.mu.Unlock(); return s.watch != nil })
	if err := os.WriteFile(filepath.Join(root, "a.py"), []byte("x"), 0o600); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(root, "b.txt"), []byte("x"), 0o600); err != nil {
		t.Fatal(err)
	}
	waitFor(t, "watched files notification", func() bool {
		for _, m := range rec.messages("fake") {
			if strings.Contains(m, `"method":"workspace/didChangeWatchedFiles"`) {
				if !strings.Contains(m, "a.py") || strings.Contains(m, "b.txt") {
					t.Errorf("unexpected changes: %s", m)
				}
				return true
			}
		}
		return false
	})

	if err := s.Stop("fake"); err != nil {
		t.Fatal(err)
	}
	if got := s.Servers()[3]; got.ID != "fake" || got.State != StateStopped {
		t.Errorf("after Stop: %+v", got)
	}
}

func TestKilledServerRestartsWithNewGeneration(t *testing.T) {
	restartBackoff = []time.Duration{10 * time.Millisecond}
	t.Cleanup(func() { restartBackoff = []time.Duration{time.Second, 2 * time.Second, 4 * time.Second} })
	s, rec, _ := newFakeService(t, "ok")
	if _, err := s.Start("fake"); err != nil {
		t.Fatal(err)
	}
	sv, _ := s.lookup("fake")
	sv.mu.Lock()
	inst := sv.inst
	sv.mu.Unlock()
	if err := inst.proc.Kill(); err != nil {
		t.Fatal(err)
	}
	waitFor(t, "restarting", func() bool { return hasState(rec, StateRestarting, 1) })
	waitFor(t, "running again", func() bool { return hasState(rec, StateRunning, 2) })
	if err := s.Send("fake", `{"jsonrpc":"2.0","id":7,"method":"ping"}`); err != nil {
		t.Fatal(err)
	}
}

func TestRepeatedCrashesGiveUp(t *testing.T) {
	restartBackoff = []time.Duration{5 * time.Millisecond}
	maxCrashes = 3
	t.Cleanup(func() {
		restartBackoff = []time.Duration{time.Second, 2 * time.Second, 4 * time.Second}
		maxCrashes = 5
	})
	s, rec, _ := newFakeService(t, "crash")
	if _, err := s.Start("fake"); err != nil {
		t.Fatal(err)
	}
	waitFor(t, "crashed", func() bool { return hasState(rec, StateCrashed, 3) })
	if st := s.Servers()[3]; !strings.Contains(st.Message, "boom") {
		t.Errorf("message lacks stderr: %q", st.Message)
	}
	if err := s.Send("fake", "{}"); err == nil {
		t.Error("Send to a crashed server should fail")
	}
}

func TestMissingExecutableIsAStateNotAnError(t *testing.T) {
	s := New(t.TempDir())
	s.emit = (&recorder{}).emit
	t.Setenv("PATH", t.TempDir())
	st, err := s.Start("ruff")
	if err != nil || st.State != StateMissing || st.InstallCommand != "pip install ruff" {
		t.Fatalf("Start = %+v, %v", st, err)
	}
	if _, err := s.Start("nope"); err == nil {
		t.Error("unknown server should be an error")
	}
}

func TestSettingsChangesRestartOnlyWhenNeeded(t *testing.T) {
	s, rec, _ := newFakeService(t, "ok")
	if _, err := s.Start("fake"); err != nil {
		t.Fatal(err)
	}
	// Unrelated settings do not restart.
	if err := s.SetConfiguration(fmt.Sprintf(`{"lsp.servers":{"fake":{"command":[%q],"languages":["python"],"initializationOptions":{"a":{"b":1}}}},"python.interpreterPath":"/opt/py/bin/python","editor.x":1}`, os.Args[0])); err != nil {
		t.Fatal(err)
	}
	time.Sleep(100 * time.Millisecond)
	if hasState(rec, StateRunning, 2) {
		t.Fatal("restarted on unrelated change")
	}
	// A user-defined server ignores the interpreter, a changed definition restarts it.
	if err := s.SetConfiguration(fmt.Sprintf(`{"lsp.servers":{"fake":{"command":[%q],"languages":["python"],"initializationOptions":{"a":{"b":2}}}}}`, os.Args[0])); err != nil {
		t.Fatal(err)
	}
	waitFor(t, "restart after definition change", func() bool { return hasState(rec, StateRunning, 2) })
}
