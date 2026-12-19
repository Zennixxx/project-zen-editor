package settings

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestStage8DoDSchemaPortableAndNotices(t *testing.T) {
	raw := New("", "").Schema()
	var parsed struct {
		Properties map[string]any `json:"properties"`
	}
	if err := json.Unmarshal([]byte(raw), &parsed); err != nil {
		t.Fatalf("invalid schema JSON: %v", err)
	}
	for _, key := range []string{
		"workbench.accentColor",
		"workbench.colorCustomizations",
		"editor.fontSize",
		"terminal.defaultShell",
		"python.defaultInterpreterPath",
		"agent.model",
	} {
		if _, ok := parsed.Properties[key]; !ok {
			t.Errorf("schema missing %q", key)
		}
	}

	repoRoot := filepath.Join("..", "..")
	notices, err := os.ReadFile(filepath.Join(repoRoot, "THIRD_PARTY_NOTICES"))
	if err != nil || len(strings.TrimSpace(string(notices))) == 0 {
		t.Fatalf("THIRD_PARTY_NOTICES missing or empty: %v", err)
	}
	portable, err := os.ReadFile(filepath.Join(repoRoot, "build", "windows", "portable.ps1"))
	if err != nil || !strings.Contains(string(portable), "rg.exe") {
		t.Fatalf("portable.ps1 missing or does not bundle rg.exe: %v", err)
	}
}
