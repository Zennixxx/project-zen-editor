package settings

import (
	"encoding/json"
	"os"
	"path/filepath"
	"testing"
)

func TestReadMissingFilesIsEmpty(t *testing.T) {
	sources, err := New(t.TempDir(), t.TempDir()).Read()
	if err != nil {
		t.Fatal(err)
	}
	if sources != (Sources{}) {
		t.Fatalf("sources = %+v", sources)
	}
}

func TestWriteThenRead(t *testing.T) {
	s := New(t.TempDir(), t.TempDir())
	if err := s.Write(ScopeUser, `{"a":1}`); err != nil {
		t.Fatal(err)
	}
	if err := s.Write(ScopeWorkspace, `{"b":2}`); err != nil {
		t.Fatal(err)
	}
	sources, err := s.Read()
	if err != nil {
		t.Fatal(err)
	}
	if sources.User != `{"a":1}` || sources.Workspace != `{"b":2}` {
		t.Fatalf("sources = %+v", sources)
	}
}

func TestWriteRejectsBadScopes(t *testing.T) {
	s := New(t.TempDir(), "")
	if err := s.Write(ScopeWorkspace, "{}"); err == nil {
		t.Fatal("workspace write without a workspace succeeded")
	}
	if err := s.Write(Scope("nope"), "{}"); err == nil {
		t.Fatal("unknown scope succeeded")
	}
}

func TestLayoutPrefersWorkspaceCopy(t *testing.T) {
	dir := t.TempDir()
	global := New(dir, "")
	if err := global.SaveLayout("global"); err != nil {
		t.Fatal(err)
	}
	workspace := New(dir, t.TempDir())
	if got, err := workspace.LoadLayout(); err != nil || got != "global" {
		t.Fatalf("fallback layout = %q, %v", got, err)
	}
	if err := workspace.SaveLayout("per-workspace"); err != nil {
		t.Fatal(err)
	}
	if got, err := workspace.LoadLayout(); err != nil || got != "per-workspace" {
		t.Fatalf("workspace layout = %q, %v", got, err)
	}
}

func TestClearLayout(t *testing.T) {
	s := New(t.TempDir(), t.TempDir())
	if err := s.SaveLayout("x"); err != nil {
		t.Fatal(err)
	}
	if err := s.ClearLayout(); err != nil {
		t.Fatal(err)
	}
	if got, err := s.LoadLayout(); err != nil || got != "" {
		t.Fatalf("layout = %q, %v", got, err)
	}
	if err := s.ClearLayout(); err != nil {
		t.Fatalf("second clear: %v", err)
	}
}

func TestSchema(t *testing.T) {
	s := New(t.TempDir(), "")
	schema := s.Schema()
	var doc map[string]any
	if err := json.Unmarshal([]byte(schema), &doc); err != nil {
		t.Fatalf("invalid schema JSON: %v", err)
	}
	props, ok := doc["properties"].(map[string]any)
	if !ok {
		t.Fatal("schema missing properties")
	}
	requiredKeys := []string{
		"workbench.colorTheme",
		"workbench.accentColor",
		"editor.fontSize",
		"editor.tabSize",
		"breadcrumbs.enabled",
		"files.autoSave",
		"git.enabled",
	}
	for _, key := range requiredKeys {
		if _, exists := props[key]; !exists {
			t.Errorf("schema missing expected property %q", key)
		}
	}
}

func TestKeybindings(t *testing.T) {
	s := New(t.TempDir(), "")
	content, err := s.ReadKeybindings()
	if err != nil {
		t.Fatal(err)
	}
	if content != "[]\n" {
		t.Fatalf("expected []\\n, got %q", content)
	}

	testData := `[{"key": "ctrl+k", "command": "workbench.action.showCommands"}]`
	if err := s.WriteKeybindings(testData); err != nil {
		t.Fatal(err)
	}
	content, err = s.ReadKeybindings()
	if err != nil {
		t.Fatal(err)
	}
	if content != testData {
		t.Fatalf("expected %q, got %q", testData, content)
	}
}

func TestSettingsPaths(t *testing.T) {
	dir := t.TempDir()
	ws := t.TempDir()
	s := New(dir, ws)
	paths := s.SettingsPaths()
	expectedUser := filepath.Join(dir, "settings.json")
	expectedWs := filepath.Join(ws, ".zen", "settings.json")
	if paths.User != expectedUser {
		t.Errorf("User path = %q, want %q", paths.User, expectedUser)
	}
	if paths.Workspace != expectedWs {
		t.Errorf("Workspace path = %q, want %q", paths.Workspace, expectedWs)
	}
}

func TestThemes(t *testing.T) {
	dir := t.TempDir()
	s := New(dir, "")

	// List on empty directory
	themes, err := s.ListThemes()
	if err != nil {
		t.Fatal(err)
	}
	if themes == nil || len(themes) != 0 {
		t.Fatalf("expected empty non-nil slice, got %+v", themes)
	}

	// Create a temporary JSONC theme file with comments & trailing comma
	jsoncContent := `{
		// A line comment
		"name": "My Custom Theme",
		/* A block
		   comment */
		"type": "dark",
		"colors": {
			"editor.background": "#1e1e1e",
		},
	}`
	themePath := filepath.Join(dir, "theme.json")
	if err := os.WriteFile(themePath, []byte(jsoncContent), 0o600); err != nil {
		t.Fatal(err)
	}

	imported, err := s.ImportTheme(themePath)
	if err != nil {
		t.Fatalf("ImportTheme failed: %v", err)
	}
	if imported.ID != "my-custom-theme" {
		t.Errorf("expected ID 'my-custom-theme', got %q", imported.ID)
	}
	if imported.Name != "My Custom Theme" {
		t.Errorf("expected Name 'My Custom Theme', got %q", imported.Name)
	}
	if imported.Type != "dark" {
		t.Errorf("expected Type 'dark', got %q", imported.Type)
	}

	// List should now find it
	themes, err = s.ListThemes()
	if err != nil {
		t.Fatal(err)
	}
	if len(themes) != 1 {
		t.Fatalf("expected 1 theme, got %d", len(themes))
	}
	if themes[0].ID != "my-custom-theme" {
		t.Errorf("theme list mismatch: %+v", themes[0])
	}

	// Delete invalid ID
	if err := s.DeleteTheme("../bad"); err == nil {
		t.Error("expected error for invalid theme id")
	}

	// Delete valid ID
	if err := s.DeleteTheme("my-custom-theme"); err != nil {
		t.Fatalf("DeleteTheme failed: %v", err)
	}

	themes, err = s.ListThemes()
	if err != nil {
		t.Fatal(err)
	}
	if len(themes) != 0 {
		t.Fatalf("expected 0 themes after delete, got %d", len(themes))
	}
}
