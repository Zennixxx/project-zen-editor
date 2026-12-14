package git

import (
	"path/filepath"
	"reflect"
	"testing"
)

func TestParseStatus(t *testing.T) {
	root := filepath.FromSlash("/repo")
	data := "# branch.oid 0123456789abcdef\x00# branch.head main\x00# branch.upstream origin/main\x00# branch.ab +2 -3\x00" +
		"1 M. N... 100644 100644 100644 aaa bbb staged.txt\x00" +
		"1 .M N... 100644 100644 100644 aaa bbb dir/файл с пробелом.txt\x00" +
		"1 MM N... 100644 100644 100644 aaa bbb both.txt\x00" +
		"1 AD N... 000000 100644 000000 000 bbb gone.txt\x00" +
		"1 .T N... 100644 100644 120000 aaa bbb typed.txt\x00" +
		"2 R. N... 100644 100644 100644 aaa bbb R100 new name.txt\x00old name.txt\x00" +
		"u UU N... 100644 100644 100644 100644 aaa bbb ccc conflict.txt\x00" +
		"? новый.txt\x00" +
		"! ignored.log\x00"

	state, err := parseStatus([]byte(data), root)
	if err != nil {
		t.Fatal(err)
	}
	if state.Branch != "main" || state.Head != "0123456" || state.Upstream != "origin/main" || state.Ahead != 2 || state.Behind != 3 {
		t.Fatalf("header = %+v", state)
	}
	want := []struct{ rel, orig, group, status string }{
		{"staged.txt", "", "staged", "M"},
		{"dir/файл с пробелом.txt", "", "unstaged", "M"},
		{"both.txt", "", "staged", "M"},
		{"both.txt", "", "unstaged", "M"},
		{"gone.txt", "", "staged", "A"},
		{"gone.txt", "", "unstaged", "D"},
		{"typed.txt", "", "unstaged", "M"},
		{"new name.txt", "old name.txt", "staged", "R"},
		{"conflict.txt", "", "conflict", "U"},
		{"новый.txt", "", "untracked", "?"},
	}
	var got []struct{ rel, orig, group, status string }
	for _, c := range state.Changes {
		got = append(got, struct{ rel, orig, group, status string }{c.Rel, c.OrigRel, c.Group, c.Status})
		if wantPath := filepath.Join(root, filepath.FromSlash(c.Rel)); c.Path != wantPath {
			t.Errorf("path = %q, want %q", c.Path, wantPath)
		}
	}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("changes =\n%v\nwant\n%v", got, want)
	}
}

func TestParseStatusUnbornAndDetached(t *testing.T) {
	state, err := parseStatus([]byte("# branch.oid (initial)\x00# branch.head main\x00"), "/r")
	if err != nil {
		t.Fatal(err)
	}
	if state.Head != "" || state.Branch != "main" || state.Upstream != "" || len(state.Changes) != 0 {
		t.Fatalf("unborn = %+v", state)
	}
	state, err = parseStatus([]byte("# branch.oid abcdef0123\x00# branch.head (detached)\x00"), "/r")
	if err != nil {
		t.Fatal(err)
	}
	if state.Branch != "" || state.Head != "abcdef0" {
		t.Fatalf("detached = %+v", state)
	}
}

func TestParseStatusRejectsTruncatedEntries(t *testing.T) {
	for _, data := range []string{"1 M. N...\x00", "2 R. N... 100644 100644 100644 aaa bbb R100 new\x00", "u UU N...\x00"} {
		if _, err := parseStatus([]byte(data), "/r"); err == nil {
			t.Errorf("parseStatus(%q) succeeded", data)
		}
	}
}

func TestRepoRoot(t *testing.T) {
	ws := filepath.FromSlash("/home/me/repo/a/b")
	for prefix, want := range map[string]string{
		"":     ws,
		"b/":   filepath.FromSlash("/home/me/repo/a"),
		"a/b/": filepath.FromSlash("/home/me/repo"),
	} {
		if got := repoRoot(ws, prefix); got != want {
			t.Errorf("repoRoot(%q) = %q, want %q", prefix, got, want)
		}
	}
}
