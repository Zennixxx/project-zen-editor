package search

import (
	"context"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"github.com/Zennixxx/project-zen-editor/internal/events"
)

func TestRankPrefersFileName(t *testing.T) {
	index := buildIndex([]string{"src/orders/service.py", "src/services/orders.py", "docs/srv.md", "a/s/r/v.txt"})
	items := rank(index, filepath.FromSlash("/root"), "srv", 10)
	if len(items) != 4 {
		t.Fatalf("got %d items", len(items))
	}
	if items[0].Rel != "docs/srv.md" {
		t.Fatalf("best match is %s", items[0].Rel)
	}
	if !slices.Equal(items[0].Hits, []int{5, 6, 7}) {
		t.Fatalf("hits = %v", items[0].Hits)
	}
}

func TestRankCyrillicAndPathQuery(t *testing.T) {
	index := buildIndex([]string{"папка/Файл.txt", "src/main.go"})
	items := rank(index, filepath.FromSlash("/root"), "файл", 10)
	if len(items) != 1 || items[0].Rel != "папка/Файл.txt" {
		t.Fatalf("items = %+v", items)
	}
	if items = rank(index, filepath.FromSlash("/root"), `src\main`, 10); len(items) != 1 || items[0].Rel != "src/main.go" {
		t.Fatalf("path query items = %+v", items)
	}
}

func TestRankPerformance(t *testing.T) {
	paths := make([]string, 50000)
	for i := range paths {
		paths[i] = "src/module" + strings.Repeat("x", i%20) + "/component/file" + string(rune('a'+i%26)) + ".tsx"
	}
	index := buildIndex(paths)
	result := testing.Benchmark(func(b *testing.B) {
		for b.Loop() {
			rank(index, "root", "cmpfile", 50)
		}
	})
	if perOp := result.NsPerOp(); perOp > 150_000_000 {
		t.Fatalf("ranking 50k paths took %d ns", perOp)
	}
}

func TestReplaceKeepsLineEndings(t *testing.T) {
	r, err := newReplacer(Query{Text: "foo"}, "bar")
	if err != nil {
		t.Fatal(err)
	}
	got, count := r.text("foo\r\nFOO\nnone\nfoo")
	if got != "bar\r\nbar\nnone\nbar" || count != 3 {
		t.Fatalf("got %q, %d", got, count)
	}
}

func TestReplaceRegexGroups(t *testing.T) {
	r, err := newReplacer(Query{Text: `(\w+)=(\d+)`, Regex: true, MatchCase: true}, "$2a:$1")
	if err != nil {
		t.Fatal(err)
	}
	if got, _ := r.text("x=1 y=22"); got != "1a:x 22a:y" {
		t.Fatalf("got %q", got)
	}
}

func TestReplaceWholeWordUnicode(t *testing.T) {
	r, err := newReplacer(Query{Text: "код", MatchCase: true, WholeWord: true}, "X")
	if err != nil {
		t.Fatal(err)
	}
	if got, _ := r.text("код кодек (код)"); got != "X кодек (X)" {
		t.Fatalf("got %q", got)
	}
}

func TestReplaceLiteralIgnoresDollar(t *testing.T) {
	r, err := newReplacer(Query{Text: "a.b", MatchCase: true}, "$1")
	if err != nil {
		t.Fatal(err)
	}
	if got, _ := r.text("a.b axb"); got != "$1 axb" {
		t.Fatalf("got %q", got)
	}
}

func TestReplaceInFilesKeepsBOM(t *testing.T) {
	path := filepath.Join(t.TempDir(), "file.cs")
	raw := "\xEF\xBB\xBFvar foo = 1;\r\nfoo++;\r\n"
	if err := os.WriteFile(path, []byte(raw), 0o644); err != nil {
		t.Fatal(err)
	}
	result, err := New("").ReplaceInFiles(Query{Text: "foo", MatchCase: true}, "bar", []string{path})
	if err != nil {
		t.Fatal(err)
	}
	if result.Replacements != 2 || result.Files != 1 {
		t.Fatalf("result = %+v", result)
	}
	got, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	if string(got) != "\xEF\xBB\xBFvar bar = 1;\r\nbar++;\r\n" {
		t.Fatalf("file = %q", got)
	}
}

func TestCollectorParsesMatches(t *testing.T) {
	var got []events.SearchFile
	c := newCollector(filepath.FromSlash("/root"), func(files []events.SearchFile) { got = append(got, files...) })
	input := `{"type":"begin","data":{"path":{"text":"a.txt"}}}
{"type":"match","data":{"path":{"text":"dir/a.txt"},"lines":{"text":"  привет мир\r\n"},"line_number":3,"submatches":[{"match":{"text":"мир"},"start":15,"end":21}]}}
`
	if c.read(strings.NewReader(input), func() {}) {
		t.Fatal("unexpected truncation")
	}
	c.flush()
	if len(got) != 1 || got[0].Rel != "dir/a.txt" || len(got[0].Matches) != 1 {
		t.Fatalf("got %+v", got)
	}
	m := got[0].Matches[0]
	if m.Line != 3 || m.Column != 10 || m.Length != 3 || m.Text != "мир" || m.Before != "привет " {
		t.Fatalf("match = %+v", m)
	}
}

func TestExpandGlob(t *testing.T) {
	if got := expandGlob("src"); !slices.Equal(got, []string{"**/src", "**/src/**"}) {
		t.Fatalf("bare name: %v", got)
	}
	if got := expandGlob("*.ts"); !slices.Equal(got, []string{"*.ts", "*.ts/**"}) {
		t.Fatalf("glob: %v", got)
	}
	if got := expandGlob("  "); got != nil {
		t.Fatalf("blank: %v", got)
	}
}

func testBinary(t *testing.T) string {
	t.Helper()
	bundled, err := filepath.Abs("../../frontend/node_modules/@vscode/ripgrep-win32-x64/bin/rg.exe")
	if err == nil {
		if _, err := os.Stat(bundled); err == nil {
			return bundled
		}
	}
	path, err := binary()
	if err != nil {
		t.Skip(err)
	}
	return path
}

func TestRunFindsMatchesWithRipgrep(t *testing.T) {
	rg := testBinary(t)
	root := t.TempDir()
	if err := os.WriteFile(filepath.Join(root, "Файл.txt"), []byte("alpha\nbeta alpha\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	var files []events.SearchFile
	done := run(ctx, cancel, rg, root, Query{Text: "alpha"}, func(batch []events.SearchFile) { files = append(files, batch...) })
	if done.Error != "" || len(files) != 1 || len(files[0].Matches) != 2 {
		t.Fatalf("done = %+v, files = %+v", done, files)
	}
	if files[0].Rel != "Файл.txt" || files[0].Matches[1].Column != 6 {
		t.Fatalf("files = %+v", files)
	}

	ctx, cancel = context.WithCancel(context.Background())
	defer cancel()
	if done = run(ctx, cancel, rg, root, Query{Text: "(", Regex: true}, func([]events.SearchFile) {}); done.Error == "" {
		t.Fatal("want an error for a broken regex")
	}
}
