package lsp

import (
	"encoding/json"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func waitForLSPMessage(t *testing.T, rec *recorder, serverID string, timeout time.Duration, match func(map[string]any) bool) map[string]any {
	t.Helper()
	deadline := time.Now().Add(timeout)
	for time.Now().Before(deadline) {
		for _, raw := range rec.messages(serverID) {
			var msg map[string]any
			if json.Unmarshal([]byte(raw), &msg) == nil && match(msg) {
				return msg
			}
		}
		time.Sleep(25 * time.Millisecond)
	}
	t.Fatalf("timed out waiting for LSP message from %s; got %d messages", serverID, len(rec.messages(serverID)))
	return nil
}

func sendJSONRPC(t *testing.T, s *Service, serverID string, msg map[string]any) {
	t.Helper()
	data, err := json.Marshal(msg)
	if err != nil {
		t.Fatal(err)
	}
	if err := s.Send(serverID, string(data)); err != nil {
		t.Fatalf("Send(%s): %v", serverID, err)
	}
}

func TestStage5DoDPythonRealBasedpyrightAndRuff(t *testing.T) {
	t.Run("basedpyright", func(t *testing.T) {
		if _, err := exec.LookPath("basedpyright-langserver"); err != nil {
			t.Skip("basedpyright-langserver not on PATH")
		}
		root := t.TempDir()
		pyFile := filepath.Join(root, "app.py")
		src := "def greet(name: str) -> str:\n    return f'hi {name}'\n\nmsg = greet('zen')\nbad: int = 'oops'\n"
		if err := os.WriteFile(pyFile, []byte(src), 0o644); err != nil {
			t.Fatal(err)
		}
		uri := pathToURI(pyFile)

		rec := &recorder{}
		s := New(root)
		s.emit = rec.emit
		t.Cleanup(func() { _ = s.ServiceShutdown() })

		st, err := s.Start("basedpyright")
		if err != nil {
			t.Fatal(err)
		}
		if st.State != StateRunning {
			t.Fatalf("basedpyright state = %+v", st)
		}

		sendJSONRPC(t, s, "basedpyright", map[string]any{
			"jsonrpc": "2.0",
			"id":      1,
			"method":  "initialize",
			"params": map[string]any{
				"processId": nil,
				"rootUri":   pathToURI(root),
				"capabilities": map[string]any{
					"textDocument": map[string]any{
						"hover":      map[string]any{},
						"completion": map[string]any{},
						"definition": map[string]any{},
					},
				},
			},
		})
		waitForLSPMessage(t, rec, "basedpyright", 15*time.Second, func(m map[string]any) bool {
			id, ok := m["id"].(float64)
			return ok && int(id) == 1 && m["result"] != nil
		})

		sendJSONRPC(t, s, "basedpyright", map[string]any{
			"jsonrpc": "2.0",
			"method":  "initialized",
			"params":  map[string]any{},
		})
		sendJSONRPC(t, s, "basedpyright", map[string]any{
			"jsonrpc": "2.0",
			"method":  "textDocument/didOpen",
			"params": map[string]any{
				"textDocument": map[string]any{
					"uri":        uri,
					"languageId": "python",
					"version":    1,
					"text":       src,
				},
			},
		})

		// Diagnostics on `bad: int = 'oops'`.
		diagMsg := waitForLSPMessage(t, rec, "basedpyright", 15*time.Second, func(m map[string]any) bool {
			if m["method"] != "textDocument/publishDiagnostics" {
				return false
			}
			params, _ := m["params"].(map[string]any)
			diags, _ := params["diagnostics"].([]any)
			return len(diags) > 0
		})
		if !strings.Contains(strings.ToLower(mustJSON(diagMsg)), "int") {
			t.Fatalf("expected type diagnostic, got %v", diagMsg)
		}

		// Hover on `greet` call at line 3, char 7.
		sendJSONRPC(t, s, "basedpyright", map[string]any{
			"jsonrpc": "2.0",
			"id":      2,
			"method":  "textDocument/hover",
			"params": map[string]any{
				"textDocument": map[string]any{"uri": uri},
				"position":     map[string]any{"line": 3, "character": 7},
			},
		})
		hover := waitForLSPMessage(t, rec, "basedpyright", 10*time.Second, func(m map[string]any) bool {
			id, ok := m["id"].(float64)
			return ok && int(id) == 2
		})
		if hover["result"] == nil {
			t.Fatalf("expected hover result, got %v", hover)
		}

		// Go-to-definition on `greet` call -> line 0.
		sendJSONRPC(t, s, "basedpyright", map[string]any{
			"jsonrpc": "2.0",
			"id":      3,
			"method":  "textDocument/definition",
			"params": map[string]any{
				"textDocument": map[string]any{"uri": uri},
				"position":     map[string]any{"line": 3, "character": 7},
			},
		})
		def := waitForLSPMessage(t, rec, "basedpyright", 10*time.Second, func(m map[string]any) bool {
			id, ok := m["id"].(float64)
			return ok && int(id) == 3
		})
		if def["result"] == nil {
			t.Fatalf("expected definition result, got %v", def)
		}

		// Completion inside `greet`.
		sendJSONRPC(t, s, "basedpyright", map[string]any{
			"jsonrpc": "2.0",
			"id":      4,
			"method":  "textDocument/completion",
			"params": map[string]any{
				"textDocument": map[string]any{"uri": uri},
				"position":     map[string]any{"line": 3, "character": 8},
			},
		})
		comp := waitForLSPMessage(t, rec, "basedpyright", 10*time.Second, func(m map[string]any) bool {
			id, ok := m["id"].(float64)
			return ok && int(id) == 4
		})
		if comp["result"] == nil {
			t.Fatalf("expected completion result, got %v", comp)
		}
	})

	t.Run("ruff", func(t *testing.T) {
		if _, err := exec.LookPath("ruff"); err != nil {
			t.Skip("ruff not on PATH")
		}
		root := t.TempDir()
		pyFile := filepath.Join(root, "fmt.py")
		src := "x=1+2\n"
		if err := os.WriteFile(pyFile, []byte(src), 0o644); err != nil {
			t.Fatal(err)
		}
		uri := pathToURI(pyFile)

		rec := &recorder{}
		s := New(root)
		s.emit = rec.emit
		t.Cleanup(func() { _ = s.ServiceShutdown() })

		st, err := s.Start("ruff")
		if err != nil {
			t.Fatal(err)
		}
		if st.State != StateRunning {
			t.Fatalf("ruff state = %+v", st)
		}

		sendJSONRPC(t, s, "ruff", map[string]any{
			"jsonrpc": "2.0",
			"id":      1,
			"method":  "initialize",
			"params": map[string]any{
				"processId":    nil,
				"rootUri":      pathToURI(root),
				"capabilities": map[string]any{},
			},
		})
		waitForLSPMessage(t, rec, "ruff", 10*time.Second, func(m map[string]any) bool {
			id, ok := m["id"].(float64)
			return ok && int(id) == 1 && m["result"] != nil
		})
		sendJSONRPC(t, s, "ruff", map[string]any{
			"jsonrpc": "2.0",
			"method":  "initialized",
			"params":  map[string]any{},
		})
		sendJSONRPC(t, s, "ruff", map[string]any{
			"jsonrpc": "2.0",
			"method":  "textDocument/didOpen",
			"params": map[string]any{
				"textDocument": map[string]any{
					"uri":        uri,
					"languageId": "python",
					"version":    1,
					"text":       src,
				},
			},
		})
		sendJSONRPC(t, s, "ruff", map[string]any{
			"jsonrpc": "2.0",
			"id":      2,
			"method":  "textDocument/formatting",
			"params": map[string]any{
				"textDocument": map[string]any{"uri": uri},
				"options":      map[string]any{"tabSize": 4, "insertSpaces": true},
			},
		})
		fmtMsg := waitForLSPMessage(t, rec, "ruff", 10*time.Second, func(m map[string]any) bool {
			id, ok := m["id"].(float64)
			return ok && int(id) == 2
		})
		edits, _ := fmtMsg["result"].([]any)
		if len(edits) == 0 {
			t.Fatalf("expected formatting edits from ruff, got %v", fmtMsg)
		}
	})
}

func TestStage5DoDCSharpConfigAndMissingServer(t *testing.T) {
	root := t.TempDir()
	if err := os.WriteFile(filepath.Join(root, "App.sln"), nil, 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(root, "App.csproj"), []byte("<Project />"), 0o644); err != nil {
		t.Fatal(err)
	}

	s := New(root)
	s.emit = func(string, ...any) {}
	t.Cleanup(func() { _ = s.ServiceShutdown() })

	projects, err := s.DotnetProjects()
	if err != nil || len(projects) != 2 {
		t.Fatalf("DotnetProjects = %v, err=%v", projects, err)
	}

	if _, err := exec.LookPath("csharp-ls"); err != nil {
		st, err := s.Start("csharp-ls")
		if err != nil {
			t.Fatal(err)
		}
		if st.State != StateMissing || !strings.Contains(st.InstallCommand, "csharp-ls") {
			t.Fatalf("missing csharp-ls status = %+v", st)
		}
	}
}

func mustJSON(v any) string {
	b, _ := json.Marshal(v)
	return string(b)
}
