package fs

import (
	"bytes"
	"fmt"
	"os"
	"path/filepath"
	"testing"
	"time"
)

func TestStage2DoDUTF8BOMCRLFCSFile(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "Program.cs")
	bom := []byte{0xEF, 0xBB, 0xBF}
	initial := append(append([]byte{}, bom...), []byte("using System;\r\nclass Привет {\r\n    static void Main() {}\r\n}\r\n")...)
	if err := os.WriteFile(path, initial, 0o644); err != nil {
		t.Fatal(err)
	}

	s := newService(t)
	file, err := s.ReadFile(path, "")
	if err != nil {
		t.Fatal(err)
	}
	if file.Encoding != UTF8BOM || file.EOL != CRLF {
		t.Fatalf("got %s/%s, want utf8bom/crlf", file.Encoding, file.EOL)
	}

	editedLF := "using System;\nclass Привет {\n    static void Main() { Console.WriteLine(\"OK\"); }\n}\n"
	res, err := s.WriteFile(WriteRequest{
		Path:     path,
		Text:     editedLF,
		Encoding: file.Encoding,
		EOL:      file.EOL,
		ETag:     file.ETag,
	})
	if err != nil {
		t.Fatal(err)
	}
	if res.Conflict || res.ETag == "" {
		t.Fatalf("unexpected write result: %+v", res)
	}

	onDisk, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	if !bytes.HasPrefix(onDisk, bom) {
		t.Fatalf("UTF-8 BOM was lost: % x", onDisk[:min(8, len(onDisk))])
	}
	withoutBOM := onDisk[len(bom):]
	if bytes.Contains(bytes.ReplaceAll(withoutBOM, []byte("\r\n"), nil), []byte("\n")) {
		t.Fatalf("bare LF found in CRLF file: %q", withoutBOM)
	}
	if !bytes.Contains(withoutBOM, []byte("Console.WriteLine(\"OK\")")) {
		t.Fatalf("edited content missing: %q", withoutBOM)
	}
}

func TestStage2DoDExternalChangeConflictReloadAndOverwrite(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "notes.txt")
	if err := os.WriteFile(path, []byte("v1\r\n"), 0o644); err != nil {
		t.Fatal(err)
	}

	s := newService(t)
	opened, err := s.ReadFile(path, "")
	if err != nil {
		t.Fatal(err)
	}

	// Simulate an external process editing the file while the buffer is dirty.
	if err := os.WriteFile(path, []byte("external-v2\r\n"), 0o644); err != nil {
		t.Fatal(err)
	}

	conflictRes, err := s.WriteFile(WriteRequest{
		Path:     path,
		Text:     "editor-v2\n",
		Encoding: opened.Encoding,
		EOL:      opened.EOL,
		ETag:     opened.ETag,
	})
	if err != nil {
		t.Fatal(err)
	}
	if !conflictRes.Conflict {
		t.Fatal("expected conflict on stale ETag")
	}

	// Reload path: read external changes.
	reloaded, err := s.ReadFile(path, "")
	if err != nil {
		t.Fatal(err)
	}
	if reloaded.Text != "external-v2\r\n" {
		t.Fatalf("reloaded text = %q", reloaded.Text)
	}

	// Overwrite path: Force write wins.
	forced, err := s.WriteFile(WriteRequest{
		Path:     path,
		Text:     "editor-v2\n",
		Encoding: opened.Encoding,
		EOL:      opened.EOL,
		ETag:     opened.ETag,
		Force:    true,
	})
	if err != nil {
		t.Fatal(err)
	}
	if forced.Conflict {
		t.Fatal("force write must not report conflict")
	}
	got, _ := os.ReadFile(path)
	if string(got) != "editor-v2\r\n" {
		t.Fatalf("on-disk after overwrite = %q", got)
	}
}

func TestStage2DoDLargeDirectoryListing(t *testing.T) {
	dir := t.TempDir()
	if err := os.MkdirAll(filepath.Join(dir, "src"), 0o755); err != nil {
		t.Fatal(err)
	}
	for i := range 2000 {
		name := filepath.Join(dir, fmt.Sprintf("file_%04d.txt", i))
		if err := os.WriteFile(name, nil, 0o644); err != nil {
			t.Fatal(err)
		}
	}

	start := time.Now()
	entries, err := newService(t).ListDir(dir)
	if err != nil {
		t.Fatal(err)
	}
	if time.Since(start) > 2*time.Second {
		t.Fatalf("ListDir took too long: %v", time.Since(start))
	}
	if len(entries) != 2001 || !entries[0].IsDir || entries[0].Name != "src" {
		t.Fatalf("unexpected entries count=%d first=%+v", len(entries), entries[0])
	}
}
