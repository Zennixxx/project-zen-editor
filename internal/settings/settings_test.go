package settings

import "testing"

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
