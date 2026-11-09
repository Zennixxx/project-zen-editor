package workspace

import (
	"os"
	"path/filepath"
	"testing"
)

func TestRestoresLastFolder(t *testing.T) {
	data := t.TempDir()
	folder := t.TempDir()
	if got := New(data, folder).Current(); got != folder {
		t.Fatalf("explicit folder = %q", got)
	}
	s := New(data, "")
	if got := s.Current(); got != folder {
		t.Fatalf("restored folder = %q", got)
	}
	if recent := s.RecentFolders(); len(recent) != 1 || recent[0].Path != folder {
		t.Fatalf("recent = %+v", recent)
	}
}

func TestMissingFolderIsDropped(t *testing.T) {
	if got := New(t.TempDir(), filepath.Join(t.TempDir(), "gone")).Current(); got != "" {
		t.Fatalf("path = %q", got)
	}
}

func TestBackupsAreSeparatePerFolder(t *testing.T) {
	data := t.TempDir()
	first := t.TempDir()
	second := t.TempDir()
	s := New(data, first)
	file := filepath.Join(first, "a.txt")
	if err := s.SaveBackup(Backup{Path: file, Text: "unsaved", ETag: "1", Encoding: "utf8", EOL: "crlf"}); err != nil {
		t.Fatal(err)
	}
	if err := s.SaveSession(`{"tabs":1}`); err != nil {
		t.Fatal(err)
	}

	other := New(data, second)
	if backups, err := other.LoadBackups(); err != nil || len(backups) != 0 {
		t.Fatalf("other folder backups = %+v, %v", backups, err)
	}

	again := New(data, first)
	backups, err := again.LoadBackups()
	if err != nil || len(backups) != 1 || backups[0].Text != "unsaved" {
		t.Fatalf("backups = %+v, %v", backups, err)
	}
	if session, err := again.LoadSession(); err != nil || session != `{"tabs":1}` {
		t.Fatalf("session = %q, %v", session, err)
	}
	if err := again.DeleteBackup(file); err != nil {
		t.Fatal(err)
	}
	if backups, _ := again.LoadBackups(); len(backups) != 0 {
		t.Fatalf("backup not deleted: %+v", backups)
	}
	if err := again.DeleteBackup(file); err != nil {
		t.Fatal(err)
	}
}

func TestRecentListIsBounded(t *testing.T) {
	data := t.TempDir()
	s := New(data, "")
	for range maxRecent + 3 {
		dir, err := os.MkdirTemp(t.TempDir(), "w")
		if err != nil {
			t.Fatal(err)
		}
		s.remember(dir)
	}
	if got := len(s.RecentFolders()); got != maxRecent {
		t.Fatalf("recent has %d entries", got)
	}
}
