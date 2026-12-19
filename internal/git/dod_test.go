package git

import (
	"path/filepath"
	"strings"
	"testing"
)

func TestStage4DoDFullCycleCyrillic(t *testing.T) {
	dir := newRepo(t)
	remote, err := filepath.EvalSymlinks(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	cleanTempDir(t, remote)
	git(t, remote, "init", "-q", "--bare")
	git(t, dir, "remote", "add", "origin", remote)

	s, _ := newService(t, dir)
	rel := "исходники/привет.txt"
	writeFile(t, dir, rel, "строка 1\n")
	if err := s.Stage([]string{filepath.Join(dir, filepath.FromSlash(rel))}); err != nil {
		t.Fatal(err)
	}
	if err := s.Commit("первый коммит", false); err != nil {
		t.Fatal(err)
	}
	if err := s.Push(); err != nil {
		t.Fatal(err)
	}

	// Edit the Cyrillic file and verify diff base + status + stage + commit + push.
	writeFile(t, dir, rel, "строка 1\nстрока 2\n")
	st, err := s.Refresh()
	if err != nil {
		t.Fatal(err)
	}
	if len(st.Changes) != 1 || st.Changes[0].Rel != rel || st.Changes[0].Group != "unstaged" {
		t.Fatalf("changes = %+v", st.Changes)
	}
	base, err := s.Show(filepath.Join(dir, filepath.FromSlash(rel)), "HEAD")
	if err != nil || base.Text != "строка 1\n" {
		t.Fatalf("Show(%q, HEAD) = %+v, err=%v", rel, base, err)
	}

	if err := s.Stage([]string{filepath.Join(dir, filepath.FromSlash(rel))}); err != nil {
		t.Fatal(err)
	}
	st, _ = s.Refresh()
	if len(st.Changes) != 1 || st.Changes[0].Group != "staged" {
		t.Fatalf("staged changes = %+v", st.Changes)
	}
	if err := s.Commit("обновление кириллицы", false); err != nil {
		t.Fatal(err)
	}
	if err := s.Push(); err != nil {
		t.Fatal(err)
	}

	st, _ = s.Refresh()
	if len(st.Changes) != 0 || st.Ahead != 0 || st.Behind != 0 {
		t.Fatalf("after push status = %+v", st)
	}
	localHead := strings.TrimSpace(git(t, dir, "rev-parse", "HEAD"))
	remoteHead := strings.TrimSpace(git(t, remote, "rev-parse", "refs/heads/main"))
	if localHead == "" || localHead != remoteHead {
		t.Fatalf("local HEAD %q != remote HEAD %q", localHead, remoteHead)
	}
}
