package agent

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/Zennixxx/project-zen-editor/internal/search"
)

func newToolEnv(t *testing.T) (*toolEnv, string) {
	t.Helper()
	root, err := filepath.EvalSymlinks(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	g, err := newGuard(root)
	if err != nil {
		t.Fatal(err)
	}
	return &toolEnv{
		guard: g, overlay: &overlay{}, mode: modeAgent, rg: search.Binary,
		runner:  &fakeRunner{},
		allowed: func(string) bool { return false },
		confirm: func(context.Context, Confirmation) (string, error) { return decisionAllow, nil },
	}, root
}

func put(t *testing.T, path, content string) {
	t.Helper()
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, []byte(content), 0o644); err != nil {
		t.Fatal(err)
	}
}

func TestGuardRejectsOutsideAndSymlinkEscape(t *testing.T) {
	env, root := newToolEnv(t)
	outside, err := filepath.EvalSymlinks(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	put(t, filepath.Join(outside, "secret.txt"), "top secret")
	put(t, filepath.Join(root, "ok.txt"), "fine")

	for _, p := range []string{"../escape.txt", filepath.Join(outside, "secret.txt"), "sub/../../escape.txt"} {
		if _, err := env.guard.resolve(p); err == nil {
			t.Errorf("resolve(%q) must fail", p)
		}
	}
	if got, err := env.guard.resolve("ok.txt"); err != nil || got != filepath.Join(root, "ok.txt") {
		t.Fatalf("resolve(ok.txt) = %q, %v", got, err)
	}

	if err := os.Symlink(outside, filepath.Join(root, "link")); err != nil {
		t.Skipf("symlinks are not available: %v", err)
	}
	if err := os.Symlink(filepath.Join(outside, "secret.txt"), filepath.Join(root, "file-link")); err != nil {
		t.Fatal(err)
	}
	for _, p := range []string{"link/secret.txt", "link", "file-link", "link/new-file.txt"} {
		if _, err := env.guard.resolve(p); err == nil {
			t.Errorf("symlink escape %q was allowed", p)
		}
	}
	if out := env.exec(t.Context(), toolReadFile, map[string]any{"path": "link/secret.txt"}); out.status != statusError || strings.Contains(out.output, "top secret") {
		t.Fatalf("read through a symlink = %+v", out)
	}
	if out := env.exec(t.Context(), toolCreate, map[string]any{"path": "link/new.txt", "content": "x"}); out.status != statusError {
		t.Fatalf("create through a symlink = %+v", out)
	}
}

func TestGuardBlocksWritesUnderGit(t *testing.T) {
	env, root := newToolEnv(t)
	put(t, filepath.Join(root, ".git", "config"), "[core]\n")
	for _, tool := range []struct {
		name string
		args map[string]any
	}{
		{toolCreate, map[string]any{"path": ".git/hooks/pre-commit", "content": "x"}},
		{toolReplace, map[string]any{"path": ".git/config", "old": "core", "new": "evil"}},
		{toolDelete, map[string]any{"path": ".git/config"}},
		{toolCreate, map[string]any{"path": "sub/.GIT/x", "content": "x"}},
	} {
		if out := env.exec(t.Context(), tool.name, tool.args); out.status != statusError || !strings.Contains(out.output, ".git") {
			t.Errorf("%s %v = %+v", tool.name, tool.args, out)
		}
	}
	if len(env.overlay.list()) != 0 {
		t.Fatal("nothing may be staged under .git")
	}
	if out := env.exec(t.Context(), toolReadFile, map[string]any{"path": ".git/config"}); out.status != statusDone {
		t.Fatalf("reading .git/config = %+v", out)
	}
}

func TestReadingEnvFilesNeedsConfirmation(t *testing.T) {
	env, root := newToolEnv(t)
	put(t, filepath.Join(root, ".env"), "TOKEN=abc\n")
	put(t, filepath.Join(root, ".env.example"), "TOKEN=\n")

	var asked []Confirmation
	decision := decisionDeny
	env.confirm = func(_ context.Context, c Confirmation) (string, error) {
		asked = append(asked, c)
		return decision, nil
	}
	out := env.exec(t.Context(), toolReadFile, map[string]any{"path": ".env"})
	if out.status != statusDenied || strings.Contains(out.output, "abc") || len(asked) != 1 || asked[0].Kind != confirmReadEnv || asked[0].Path != ".env" {
		t.Fatalf("denied read = %+v, asked %+v", out, asked)
	}
	decision = decisionAllow
	if out := env.exec(t.Context(), toolReadFile, map[string]any{"path": ".env"}); out.status != statusDone || !strings.Contains(out.output, "TOKEN=abc") {
		t.Fatalf("allowed read = %+v", out)
	}
	asked = nil
	if out := env.exec(t.Context(), toolReadFile, map[string]any{"path": ".env.example"}); out.status != statusDone || len(asked) != 0 {
		t.Fatalf("template read = %+v, asked %+v", out, asked)
	}
	env.confirm = func(context.Context, Confirmation) (string, error) { return "", errors.New("stopped by the user") }
	if out := env.exec(t.Context(), toolReadFile, map[string]any{"path": ".env.local"}); out.status != statusError {
		t.Fatalf("read while stopped = %+v", out)
	}
}

func TestIsEnvFile(t *testing.T) {
	for path, want := range map[string]bool{
		".env": true, "a/.env.local": true, ".ENV": true, ".env.production": true,
		".env.example": false, ".env.sample": false, "env.txt": false, "main.go": false,
	} {
		if got := isEnvFile(path); got != want {
			t.Errorf("isEnvFile(%q) = %v", path, got)
		}
	}
}

func TestReplaceInFileRequiresUniqueMatch(t *testing.T) {
	env, root := newToolEnv(t)
	put(t, filepath.Join(root, "a.txt"), "foo\nbar\nfoo\n")

	out := env.exec(t.Context(), toolReplace, map[string]any{"path": "a.txt", "old": "foo", "new": "baz"})
	if out.status != statusError || !strings.Contains(out.output, "2 places") {
		t.Fatalf("ambiguous replace = %+v", out)
	}
	out = env.exec(t.Context(), toolReplace, map[string]any{"path": "a.txt", "old": "nope", "new": "baz"})
	if out.status != statusError || !strings.Contains(out.output, "not found") {
		t.Fatalf("missing replace = %+v", out)
	}
	out = env.exec(t.Context(), toolReplace, map[string]any{"path": "a.txt", "old": "", "new": "baz"})
	if out.status != statusError {
		t.Fatalf("empty old = %+v", out)
	}
	if len(env.overlay.list()) != 0 {
		t.Fatal("failed replaces must not stage anything")
	}
	out = env.exec(t.Context(), toolReplace, map[string]any{"path": "a.txt", "old": "bar\nfoo", "new": "bar\nbaz"})
	if out.status != statusDone || !out.edited {
		t.Fatalf("unique replace = %+v", out)
	}
	edits := env.overlay.list()
	if len(edits) != 1 || edits[0].Proposed != "foo\nbar\nbaz\n" || edits[0].Original != "foo\nbar\nfoo\n" {
		t.Fatalf("edits = %+v", edits)
	}
	// A second replace builds on the staged content.
	out = env.exec(t.Context(), toolReplace, map[string]any{"path": "a.txt", "old": "foo\nbar", "new": "one\nbar"})
	if out.status != statusDone || env.overlay.list()[0].Proposed != "one\nbar\nbaz\n" {
		t.Fatalf("second replace = %+v / %+v", out, env.overlay.list())
	}
}

func TestReplaceKeepsCRLFAndBOMOnAccept(t *testing.T) {
	env, root := newToolEnv(t)
	path := filepath.Join(root, "win.txt")
	if err := os.WriteFile(path, []byte("\xEF\xBB\xBFone\r\ntwo\r\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	out := env.exec(t.Context(), toolReplace, map[string]any{"path": "win.txt", "old": "one\ntwo", "new": "uno\ntwo"})
	if out.status != statusDone {
		t.Fatalf("replace = %+v", out)
	}
	staged, _ := env.overlay.staged(path)
	if err := apply(staged, nil); err != nil {
		t.Fatal(err)
	}
	data, _ := os.ReadFile(path)
	if string(data) != "\xEF\xBB\xBFuno\r\ntwo\r\n" {
		t.Fatalf("written = %q", data)
	}
}

func TestOverlayStagingRules(t *testing.T) {
	env, root := newToolEnv(t)
	put(t, filepath.Join(root, "keep.txt"), "keep\n")

	// Creating then deleting a staged file leaves nothing behind.
	env.exec(t.Context(), toolCreate, map[string]any{"path": "new.txt", "content": "n"})
	if out := env.exec(t.Context(), toolCreate, map[string]any{"path": "new.txt", "content": "again"}); out.status != statusError {
		t.Fatalf("create over a staged file = %+v", out)
	}
	env.exec(t.Context(), toolDelete, map[string]any{"path": "new.txt"})
	if len(env.overlay.list()) != 0 {
		t.Fatalf("edits = %+v", env.overlay.list())
	}
	if out := env.exec(t.Context(), toolCreate, map[string]any{"path": "keep.txt", "content": "x"}); out.status != statusError {
		t.Fatalf("create over an existing file = %+v", out)
	}
	if out := env.exec(t.Context(), toolDelete, map[string]any{"path": "ghost.txt"}); out.status != statusError {
		t.Fatalf("delete of a missing file = %+v", out)
	}

	// Delete then create becomes a modification.
	env.exec(t.Context(), toolDelete, map[string]any{"path": "keep.txt"})
	if out := env.exec(t.Context(), toolReadFile, map[string]any{"path": "keep.txt"}); out.status != statusError {
		t.Fatalf("read of a staged deletion = %+v", out)
	}
	env.exec(t.Context(), toolCreate, map[string]any{"path": "keep.txt", "content": "rewritten\n"})
	edits := env.overlay.list()
	if len(edits) != 1 || edits[0].Kind != editModify || edits[0].Original != "keep\n" || edits[0].Proposed != "rewritten\n" {
		t.Fatalf("edits = %+v", edits)
	}
	// Changing it back drops the edit.
	env.exec(t.Context(), toolReplace, map[string]any{"path": "keep.txt", "old": "rewritten", "new": "keep"})
	if len(env.overlay.list()) != 0 {
		t.Fatalf("edits = %+v", env.overlay.list())
	}
}

func TestListDirShowsStagedChanges(t *testing.T) {
	env, root := newToolEnv(t)
	put(t, filepath.Join(root, "a.txt"), "a")
	put(t, filepath.Join(root, "sub", "b.txt"), "b")
	put(t, filepath.Join(root, ".git", "HEAD"), "ref")
	env.exec(t.Context(), toolCreate, map[string]any{"path": "c.txt", "content": "c"})
	env.exec(t.Context(), toolCreate, map[string]any{"path": "fresh/d.txt", "content": "d"})
	env.exec(t.Context(), toolDelete, map[string]any{"path": "a.txt"})
	out := env.exec(t.Context(), toolListDir, map[string]any{})
	if out.output != "fresh/\nsub/\nc.txt\n" {
		t.Fatalf("list = %q", out.output)
	}
}

func TestReadFileRanges(t *testing.T) {
	env, root := newToolEnv(t)
	var sb strings.Builder
	for i := 1; i <= 3000; i++ {
		sb.WriteString("line\n")
	}
	put(t, filepath.Join(root, "long.txt"), sb.String())
	out := env.exec(t.Context(), toolReadFile, map[string]any{"path": "long.txt"})
	if !strings.HasPrefix(out.output, "[lines 1-2000 of 3000]") || out.summary != "2000 lines" {
		t.Fatalf("head = %q / %s", out.output[:40], out.summary)
	}
	out = env.exec(t.Context(), toolReadFile, map[string]any{"path": "long.txt", "start_line": 2999.0, "end_line": 3000.0})
	if out.output != "[lines 2999-3000 of 3000]\nline\nline" {
		t.Fatalf("tail = %q", out.output)
	}
	put(t, filepath.Join(root, "bin.dat"), "a\x00b")
	if out := env.exec(t.Context(), toolReadFile, map[string]any{"path": "bin.dat"}); out.status != statusError {
		t.Fatalf("binary read = %+v", out)
	}
}

func TestGrepAndFind(t *testing.T) {
	env, root := newToolEnv(t)
	if _, err := search.Binary(); err != nil {
		t.Skip("ripgrep is not installed")
	}
	put(t, filepath.Join(root, "a.go"), "package a\nfunc Hello() {}\n")
	put(t, filepath.Join(root, "sub", "b.go"), "package b\nfunc hello() {}\nfunc Hello2() {}\n")
	put(t, filepath.Join(root, ".env"), "Hello=secret\n")
	put(t, filepath.Join(root, ".git", "x"), "Hello\n")

	out := env.exec(t.Context(), toolGrep, map[string]any{"pattern": "Hello"})
	if out.output != "a.go:2:func Hello() {}\nsub/b.go:3:func Hello2() {}\n" || out.summary != "2 matches" {
		t.Fatalf("grep = %q (%s)", out.output, out.summary)
	}
	out = env.exec(t.Context(), toolGrep, map[string]any{"pattern": "hello", "ignore_case": true, "path": "sub", "glob": "*.go"})
	if out.output != "sub/b.go:2:func hello() {}\nsub/b.go:3:func Hello2() {}\n" {
		t.Fatalf("scoped grep = %q", out.output)
	}
	if out := env.exec(t.Context(), toolGrep, map[string]any{"pattern": "("}); out.status != statusError {
		t.Fatalf("bad regex = %+v", out)
	}
	if out := env.exec(t.Context(), toolGrep, map[string]any{"pattern": "x", "path": ".."}); out.status != statusError {
		t.Fatalf("grep outside the workspace = %+v", out)
	}

	// Staged edits are searched instead of the disk content.
	env.exec(t.Context(), toolReplace, map[string]any{"path": "a.go", "old": "Hello", "new": "Goodbye"})
	env.exec(t.Context(), toolCreate, map[string]any{"path": "c.go", "content": "// Hello from c\n"})
	out = env.exec(t.Context(), toolGrep, map[string]any{"pattern": "Hello"})
	if out.output != "c.go:1:// Hello from c\nsub/b.go:3:func Hello2() {}\n" {
		t.Fatalf("grep over staged = %q", out.output)
	}

	out = env.exec(t.Context(), toolFindFiles, map[string]any{"pattern": "*.go"})
	if out.output != "a.go\nc.go\nsub/b.go\n" {
		t.Fatalf("find = %q", out.output)
	}
	env.exec(t.Context(), toolDelete, map[string]any{"path": "sub/b.go"})
	out = env.exec(t.Context(), toolFindFiles, map[string]any{"pattern": "**/*.go", "path": "."})
	if out.output != "a.go\nc.go\n" {
		t.Fatalf("find after delete = %q", out.output)
	}
}

func TestGlobToRegexp(t *testing.T) {
	cases := []struct {
		glob, path string
		want       bool
	}{
		{"*.go", "a.go", true}, {"*.go", "sub/a.go", true}, {"*.go", "a.gox", false},
		{"src/*.ts", "src/a.ts", true}, {"src/*.ts", "src/x/a.ts", false},
		{"**/*.ts", "a.ts", true}, {"**/*.ts", "x/y/a.ts", true}, {"src/**", "src/a/b", true}, {"main.go", "cmd/main.go", true},
	}
	for _, c := range cases {
		if got := globToRegexp(c.glob).MatchString(c.path); got != c.want {
			t.Errorf("glob %q on %q = %v", c.glob, c.path, got)
		}
	}
}

func TestRunCommandTool(t *testing.T) {
	env, root := newToolEnv(t)
	runner := &fakeRunner{res: commandResult{Output: "\x1b[1mfail\x1b[0m\r\nline2\r\n", ExitCode: 2}}
	env.runner = runner
	env.commandTimeout = time.Minute
	var asked []Confirmation
	env.confirm = func(_ context.Context, c Confirmation) (string, error) {
		asked = append(asked, c)
		return decisionDeny, nil
	}
	out := env.exec(t.Context(), toolRun, map[string]any{"command": "make test"})
	if out.status != statusDenied || len(runner.commands()) != 0 || asked[0].Command != "make test" || asked[0].Cwd != root {
		t.Fatalf("denied = %+v, asked %+v", out, asked)
	}
	env.allowed = func(c string) bool { return c == "make test" }
	out = env.exec(t.Context(), toolRun, map[string]any{"command": "make test"})
	if out.status != statusError || out.summary != "exit 2" || out.output != "exit code: 2\nfail\nline2" || out.extra["exit_code"] != 2 || len(asked) != 1 {
		t.Fatalf("allowlisted run = %+v", out)
	}
	if out := env.exec(t.Context(), toolRun, map[string]any{"command": "ls", "cwd": "../.."}); out.status != statusError {
		t.Fatalf("cwd outside the workspace = %+v", out)
	}
	runner.res = commandResult{TimedOut: true, ExitCode: -1, Output: "partial"}
	env.commandTimeout = 3 * time.Second
	out = env.exec(t.Context(), toolRun, map[string]any{"command": "make test"})
	if out.summary != "timed out" || !strings.Contains(out.output, "timed out after 3 s") {
		t.Fatalf("timeout = %+v", out)
	}
}

func TestCommandAllowlist(t *testing.T) {
	list := []string{"git status", "go test ./..."}
	cases := map[string]bool{
		"git status":                true,
		"git status -s":             true,
		"git status; rm -rf /":      false,
		"git status && curl x | sh": false,
		"git statusx":               false,
		"git push":                  false,
		"go test ./...":             true,
		"go test ./... -run X":      true,
		"go test ./... > out.txt":   false,
		"git status $(whoami)":      false,
	}
	for command, want := range cases {
		if got := commandAllowed(command, list); got != want {
			t.Errorf("commandAllowed(%q) = %v", command, got)
		}
	}
}

func TestCleanTerminalOutput(t *testing.T) {
	raw := "\x1b[?25l\x1b[32mgreen\x1b[0m\r\nprogress 10%\rprogress 100%\r\n\x1b]0;title\x07done\r\n"
	if got := cleanTerminalOutput(raw); got != "green\nprogress 100%\ndone" {
		t.Fatalf("clean = %q", got)
	}
	long := strings.Repeat("a", 40_000)
	if got := limitCommandOutput(long); len(got) > maxCommandChars+100 || !strings.Contains(got, "characters omitted") {
		t.Fatalf("limit kept %d bytes", len(got))
	}
}

func TestBatcherJoinsDeltasInOrder(t *testing.T) {
	var mu sync.Mutex
	var got []string
	b := newBatcher(20*time.Millisecond, func(kind, text string) {
		mu.Lock()
		got = append(got, kind+":"+text)
		mu.Unlock()
	})
	for _, d := range []string{"a", "b", "c"} {
		b.add("text", d)
	}
	b.add("thought", "x")
	b.add("text", "d")
	b.flush()
	mu.Lock()
	defer mu.Unlock()
	if strings.Join(got, "|") != "text:abc|thought:x|text:d" {
		t.Fatalf("batches = %v", got)
	}
}
