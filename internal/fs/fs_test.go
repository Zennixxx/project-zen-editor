package fs

import (
	"bytes"
	"os"
	"path/filepath"
	"runtime"
	"slices"
	"sync"
	"testing"
	"time"
)

func newService(t *testing.T) *Service {
	t.Helper()
	return &Service{watch: newWatcher("", func([]string) {})}
}

func TestRoundTripKeepsEncodingAndEOL(t *testing.T) {
	cases := []struct {
		name     string
		encoding Encoding
		eol      EOL
		raw      []byte
	}{
		{"utf8 lf", UTF8, LF, []byte("a\nб\n")},
		{"utf8 bom crlf", UTF8BOM, CRLF, append([]byte{0xEF, 0xBB, 0xBF}, []byte("using System;\r\nclass Ы {}\r\n")...)},
		{"utf16 le crlf", UTF16LE, CRLF, []byte{0xFF, 0xFE, 'a', 0, '\r', 0, '\n', 0}},
		{"utf16 be lf", UTF16BE, LF, []byte{0xFE, 0xFF, 0, 'a', 0, '\n'}},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			path := filepath.Join(t.TempDir(), "file.txt")
			if err := os.WriteFile(path, c.raw, 0o644); err != nil {
				t.Fatal(err)
			}
			s := newService(t)
			file, err := s.ReadFile(path, "")
			if err != nil {
				t.Fatal(err)
			}
			if file.Encoding != c.encoding || file.EOL != c.eol {
				t.Fatalf("detected %s/%s, want %s/%s", file.Encoding, file.EOL, c.encoding, c.eol)
			}
			// The editor hands text back with its own line endings; the file's must win.
			text := normalizeEOL(file.Text, LF)
			if _, err := s.WriteFile(WriteRequest{Path: path, Text: text, Encoding: file.Encoding, EOL: file.EOL, ETag: file.ETag}); err != nil {
				t.Fatal(err)
			}
			got, err := os.ReadFile(path)
			if err != nil {
				t.Fatal(err)
			}
			if !bytes.Equal(got, c.raw) {
				t.Fatalf("saved % x, want % x", got, c.raw)
			}
		})
	}
}

func TestBinaryAndUnknownEncodings(t *testing.T) {
	cases := map[string][]byte{"nul": {'a', 0, 'b'}, "cp1251": {0xCF, 0xF0, 0xE8, 0xE2, 0xE5, 0xF2}}
	for name, raw := range cases {
		t.Run(name, func(t *testing.T) {
			path := filepath.Join(t.TempDir(), "file")
			if err := os.WriteFile(path, raw, 0o644); err != nil {
				t.Fatal(err)
			}
			file, err := newService(t).ReadFile(path, "")
			if err != nil {
				t.Fatal(err)
			}
			if !file.Binary {
				t.Fatal("want binary")
			}
		})
	}
}

func TestReopenWithWindows1251(t *testing.T) {
	path := filepath.Join(t.TempDir(), "file.txt")
	if err := os.WriteFile(path, []byte{0xCF, 0xF0, 0xE8, 0xE2, 0xE5, 0xF2}, 0o644); err != nil {
		t.Fatal(err)
	}
	file, err := newService(t).ReadFile(path, Windows1251)
	if err != nil {
		t.Fatal(err)
	}
	if file.Text != "Привет" {
		t.Fatalf("decoded %q", file.Text)
	}
	if _, err := Encode("日本語", Windows1251, LF); err == nil {
		t.Fatal("want an error for characters outside windows-1251")
	}
}

func TestWriteConflict(t *testing.T) {
	path := filepath.Join(t.TempDir(), "file.txt")
	if err := os.WriteFile(path, []byte("one"), 0o644); err != nil {
		t.Fatal(err)
	}
	s := newService(t)
	file, err := s.ReadFile(path, "")
	if err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, []byte("two, longer"), 0o644); err != nil {
		t.Fatal(err)
	}

	result, err := s.WriteFile(WriteRequest{Path: path, Text: "mine", Encoding: UTF8, ETag: file.ETag})
	if err != nil {
		t.Fatal(err)
	}
	if !result.Conflict {
		t.Fatal("want a conflict")
	}
	if got, _ := os.ReadFile(path); string(got) != "two, longer" {
		t.Fatalf("conflicting save changed the file: %q", got)
	}

	result, err = s.WriteFile(WriteRequest{Path: path, Text: "mine", Encoding: UTF8, ETag: file.ETag, Force: true})
	if err != nil || result.Conflict {
		t.Fatalf("forced save: %+v, %v", result, err)
	}
	if got, _ := os.ReadFile(path); string(got) != "mine" {
		t.Fatalf("forced save wrote %q", got)
	}
}

func TestPathValidation(t *testing.T) {
	for _, path := range []string{"", "relative/file", "bad\x00" + filepath.Join(os.TempDir(), "x")} {
		if CheckPath(path) == nil {
			t.Errorf("CheckPath(%q) accepted", path)
		}
	}
	if err := CheckPath(os.TempDir()); err != nil {
		t.Error(err)
	}
	for _, name := range []string{"", " ", ".", "..", "a/b", `a\b`, "a:b", "con", "CON.txt", "lpt1.log", "dot.", "space "} {
		if CheckName(name) == nil {
			t.Errorf("CheckName(%q) accepted", name)
		}
	}
	for _, name := range []string{"file.txt", ".gitignore", "Привет.cs", "console.log", "a b"} {
		if err := CheckName(name); err != nil {
			t.Errorf("CheckName(%q): %v", name, err)
		}
	}
}

func TestListDirOrder(t *testing.T) {
	dir := t.TempDir()
	for _, name := range []string{"file10.txt", "file2.txt", "Beta.txt", "alpha.txt"} {
		if err := os.WriteFile(filepath.Join(dir, name), nil, 0o644); err != nil {
			t.Fatal(err)
		}
	}
	if err := os.Mkdir(filepath.Join(dir, "zeta"), 0o755); err != nil {
		t.Fatal(err)
	}
	entries, err := newService(t).ListDir(dir)
	if err != nil {
		t.Fatal(err)
	}
	var names []string
	for _, entry := range entries {
		names = append(names, entry.Name)
	}
	want := []string{"zeta", "alpha.txt", "Beta.txt", "file2.txt", "file10.txt"}
	if !slices.Equal(names, want) {
		t.Fatalf("got %v, want %v", names, want)
	}
}

func TestCopyMoveRename(t *testing.T) {
	dir := t.TempDir()
	s := newService(t)
	file, err := s.CreateFile(dir, "a.txt")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := s.CreateFile(dir, "a.txt"); err == nil {
		t.Fatal("creating over an existing file must fail")
	}
	sub, err := s.CreateDir(dir, "sub")
	if err != nil {
		t.Fatal(err)
	}

	copies, err := s.Copy([]string{file}, dir)
	if err != nil {
		t.Fatal(err)
	}
	if filepath.Base(copies[0]) != "a copy.txt" {
		t.Fatalf("copy named %s", copies[0])
	}

	moved, err := s.Move([]string{file}, sub)
	if err != nil {
		t.Fatal(err)
	}
	if moved[0].To != filepath.Join(sub, "a.txt") {
		t.Fatalf("moved to %s", moved[0].To)
	}

	if _, err := s.Move([]string{sub}, filepath.Join(sub, "inner")); err == nil {
		t.Fatal("moving a folder into itself must fail")
	}

	renamed, err := s.Rename(moved[0].To, "b.txt")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(renamed.To); err != nil {
		t.Fatal(err)
	}
	if _, err := s.Rename(copies[0], "../escape.txt"); err == nil {
		t.Fatal("a rename must stay in its folder")
	}
}

func TestCaseOnlyRename(t *testing.T) {
	if runtime.GOOS != "windows" {
		t.Skip("needs a case-insensitive disk")
	}
	s := newService(t)
	path, err := s.CreateFile(t.TempDir(), "name.txt")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := s.Rename(path, "NAME.txt"); err != nil {
		t.Fatal(err)
	}
}

func TestWatcherBatchesAndSkipsExcluded(t *testing.T) {
	root := t.TempDir()
	skipped := filepath.Join(root, "node_modules")
	if err := os.Mkdir(skipped, 0o755); err != nil {
		t.Fatal(err)
	}
	var mu sync.Mutex
	var batches [][]string
	w := newWatcher(root, func(dirs []string) {
		mu.Lock()
		defer mu.Unlock()
		batches = append(batches, dirs)
	})
	if err := w.start(); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = w.stop() })
	w.set("test", []string{root, skipped})
	if w.active[skipped] {
		t.Fatal("excluded folder is watched")
	}

	for _, name := range []string{"a.txt", "b.txt", "c.txt"} {
		if err := os.WriteFile(filepath.Join(root, name), nil, 0o644); err != nil {
			t.Fatal(err)
		}
	}
	deadline := time.Now().Add(3 * time.Second)
	for {
		mu.Lock()
		count := len(batches)
		mu.Unlock()
		if count > 0 {
			break
		}
		if time.Now().After(deadline) {
			t.Fatal("no change event")
		}
		time.Sleep(10 * time.Millisecond)
	}
	mu.Lock()
	defer mu.Unlock()
	if !slices.Equal(batches[0], []string{root}) {
		t.Fatalf("batch = %v", batches[0])
	}
}
