package workspace

import (
	"path/filepath"
	"testing"
)

func TestStage2DoDHotExitAcrossRestart(t *testing.T) {
	dataDir := t.TempDir()
	root := t.TempDir()
	csFile := filepath.Join(root, "Исходник.cs")
	pyFile := filepath.Join(root, "app.py")

	first := New(dataDir, root)
	if err := first.SaveSession(`{"tabs":["Исходник.cs","app.py"],"active":"Исходник.cs"}`); err != nil {
		t.Fatal(err)
	}
	if err := first.SaveBackup(Backup{
		Path:     csFile,
		Text:     "class Тест {}\n",
		ETag:     "etag-1",
		Encoding: "utf8bom",
		EOL:      "crlf",
	}); err != nil {
		t.Fatal(err)
	}
	if err := first.SaveBackup(Backup{
		Path:     pyFile,
		Text:     "print('unsaved')\n",
		ETag:     "etag-2",
		Encoding: "utf8",
		EOL:      "lf",
	}); err != nil {
		t.Fatal(err)
	}

	// Simulate restarting the editor with no explicit folder argument.
	restarted := New(dataDir, "")
	if restarted.Current() != root {
		t.Fatalf("restored workspace = %q, want %q", restarted.Current(), root)
	}
	session, err := restarted.LoadSession()
	if err != nil || session != `{"tabs":["Исходник.cs","app.py"],"active":"Исходник.cs"}` {
		t.Fatalf("session = %q, err=%v", session, err)
	}
	backups, err := restarted.LoadBackups()
	if err != nil || len(backups) != 2 {
		t.Fatalf("backups = %+v, err=%v", backups, err)
	}
	byPath := map[string]Backup{}
	for _, b := range backups {
		byPath[b.Path] = b
	}
	if b := byPath[csFile]; b.Text != "class Тест {}\n" || b.Encoding != "utf8bom" || b.EOL != "crlf" {
		t.Fatalf("restored cs backup = %+v", b)
	}
	if b := byPath[pyFile]; b.Text != "print('unsaved')\n" || b.Encoding != "utf8" || b.EOL != "lf" {
		t.Fatalf("restored py backup = %+v", b)
	}
}
