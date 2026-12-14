package lsp

import (
	"bufio"
	"bytes"
	"encoding/json"
	"os"
	"path/filepath"
	"runtime"
	"slices"
	"strings"
	"testing"
	"testing/iotest"
)

func TestFramingRoundTrip(t *testing.T) {
	var buf bytes.Buffer
	bodies := []string{`{"a":1}`, `{"text":"héllo — ünï"}`, ``}
	for _, b := range bodies {
		if err := writeMessage(&buf, []byte(b)); err != nil {
			t.Fatal(err)
		}
	}
	r := bufio.NewReader(iotest.OneByteReader(&buf))
	for _, want := range bodies {
		got, err := readMessage(r)
		if err != nil || string(got) != want {
			t.Fatalf("readMessage = %q, %v; want %q", got, err, want)
		}
	}
	if _, err := readMessage(r); err == nil {
		t.Error("expected EOF")
	}
}

func TestFramingHeadersAndErrors(t *testing.T) {
	in := "content-length: 2\r\nContent-Type: application/vscode-jsonrpc; charset=utf-8\r\n\r\n{}"
	got, err := readMessage(bufio.NewReader(strings.NewReader(in)))
	if err != nil || string(got) != "{}" {
		t.Fatalf("got %q, %v", got, err)
	}
	for _, bad := range []string{"Content-Length: x\r\n\r\n", "Content-Length: 10\r\n\r\nshort", "nonsense\r\n\r\n"} {
		if _, err := readMessage(bufio.NewReader(strings.NewReader(bad))); err == nil {
			t.Errorf("expected error for %q", bad)
		}
	}
}

func TestGlobMatching(t *testing.T) {
	cases := []struct {
		pattern, path string
		want          bool
	}{
		{"**/*.py", "a.py", true},
		{"**/*.py", "x/y/a.py", true},
		{"**/*.py", "a.pyc", false},
		{"*.py", "x/a.py", false},
		{"**/*.{py,pyi}", "pkg/a.pyi", true},
		{"**/*.{py,pyi}", "pkg/a.txt", false},
		{"src/**", "src/a/b.cs", true},
		{"**/.git/**", "x/.git/HEAD", true},
		{"a?.py", "ab.py", true},
		{"[!a]b", "cb", true},
		{"[!a]b", "ab", false},
		{"**/pyrightconfig.json", "pyrightconfig.json", true},
	}
	for _, c := range cases {
		re, err := compileGlob(c.pattern)
		if err != nil {
			t.Fatal(err)
		}
		if got := re.MatchString(c.path); got != c.want {
			t.Errorf("%q vs %q = %v, want %v", c.pattern, c.path, got, c.want)
		}
	}
	if _, err := compileGlob("{a,b"); err == nil {
		t.Error("expected error for unbalanced glob")
	}
}

func TestWatcherMatchingRespectsBaseAndKind(t *testing.T) {
	root := t.TempDir()
	opts := `{"watchers":[{"globPattern":"**/*.py","kind":2},{"globPattern":{"baseUri":"` + pathToURI(filepath.Join(root, "sub")) + `","pattern":"*.cs"}}]}`
	list, err := parseWatchers(json.RawMessage(opts), root)
	if err != nil || len(list) != 2 {
		t.Fatalf("parseWatchers = %v, %v", list, err)
	}
	if !list[0].matches(fileChange{filepath.Join(root, "a.py"), changeChanged}) {
		t.Error("py change should match")
	}
	if list[0].matches(fileChange{filepath.Join(root, "a.py"), changeCreated}) {
		t.Error("kind 2 must not match create")
	}
	if !list[1].matches(fileChange{filepath.Join(root, "sub", "a.cs"), changeDeleted}) {
		t.Error("relative pattern should match under its base")
	}
	if list[1].matches(fileChange{filepath.Join(root, "a.cs"), changeCreated}) {
		t.Error("relative pattern must not match outside its base")
	}
}

func buildTestConfig(t *testing.T, root, settings string) *config {
	t.Helper()
	parsed, err := parseSettings(settings)
	if err != nil {
		t.Fatal(err)
	}
	return buildConfig(root, settings, parsed)
}

func TestSettingsExpansionAndServerMerge(t *testing.T) {
	c := buildTestConfig(t, "/w", `{
		"python.analysis.typeCheckingMode": "strict",
		"python": {"analysis": {"diagnosticMode": "workspace"}},
		"python.interpreterPath": "/venv/bin/python",
		"lsp.servers": {
			"ruff": {"command": ["ruff", "server", "--preview"]},
			"csharp-ls": {"disabled": true},
			"go": {"command": ["gopls"], "languages": ["go"], "install": "go install gopls"},
			"broken": {"command": []}
		}
	}`)
	var ids []string
	for _, d := range c.defs {
		ids = append(ids, d.ID)
	}
	if want := []string{"basedpyright", "ruff", "go"}; !slices.Equal(ids, want) {
		t.Fatalf("servers = %v, want %v", ids, want)
	}
	if ruff, _ := c.find("ruff"); !slices.Equal(ruff.Command, []string{"ruff", "server", "--preview"}) || ruff.Install != "pip install ruff" {
		t.Errorf("ruff = %+v", ruff)
	}
	analysis, _ := c.section("python.analysis").(map[string]any)
	if analysis["typeCheckingMode"] != "strict" || analysis["diagnosticMode"] != "workspace" {
		t.Errorf("python.analysis = %v", analysis)
	}
}

func TestConfigurationAnswers(t *testing.T) {
	c := buildTestConfig(t, "/w", `{"python.interpreterPath":"/venv/bin/python","python.analysis.x":1,"ruff.lint.select":["E"]}`)
	got, err := configurationResult(json.RawMessage(`{"items":[{"section":"python"},{"section":"python.analysis"},{"section":"ruff"},{"section":"unknown.thing"},{"scopeUri":"file:///x"}]}`), c)
	if err != nil || len(got) != 5 {
		t.Fatalf("got %v, %v", got, err)
	}
	if py := got[0].(map[string]any); py["pythonPath"] != "/venv/bin/python" {
		t.Errorf("python = %v", py)
	}
	if got[1].(map[string]any)["x"] != float64(1) {
		t.Errorf("python.analysis = %v", got[1])
	}
	if got[2].(map[string]any)["lint"] == nil {
		t.Errorf("ruff = %v", got[2])
	}
	if got[3] != nil {
		t.Errorf("unknown = %v, want nil", got[3])
	}
	if _, ok := got[4].(map[string]any); !ok {
		t.Errorf("no section should return the whole tree, got %v", got[4])
	}
	empty := buildTestConfig(t, "/w", `{}`)
	if py := empty.section("python").(map[string]any); len(py) != 0 {
		t.Errorf("python without interpreter = %v", py)
	}
	if cs, ok := empty.section("csharp").(map[string]any); !ok || len(cs) != 0 {
		t.Errorf("unset top-level section = %v, want empty object", empty.section("csharp"))
	}
}

func TestSplitWatchedFiles(t *testing.T) {
	both := `{"jsonrpc":"2.0","id":5,"method":"client/registerCapability","params":{"registrations":[{"id":"1","method":"workspace/didChangeWatchedFiles","registerOptions":{"watchers":[]}},{"id":"2","method":"textDocument/didSave"}]}}`
	rest, removed, err := splitWatchedFiles([]byte(both), "registrations")
	if err != nil || len(removed) != 1 || removed[0].ID != "1" {
		t.Fatalf("removed = %+v, %v", removed, err)
	}
	if strings.Contains(string(rest), "didChangeWatchedFiles") || !strings.Contains(string(rest), `"id":5`) || !strings.Contains(string(rest), "didSave") {
		t.Errorf("rest = %s", rest)
	}

	only := `{"id":6,"method":"client/registerCapability","params":{"registrations":[{"id":"1","method":"workspace/didChangeWatchedFiles","registerOptions":{}}]}}`
	if rest, removed, _ := splitWatchedFiles([]byte(only), "registrations"); rest != nil || len(removed) != 1 {
		t.Errorf("only-watchers: rest=%s removed=%v", rest, removed)
	}

	other := `{"id":7,"method":"client/registerCapability","params":{"registrations":[{"id":"1","method":"textDocument/didSave"}]}}`
	if rest, removed, _ := splitWatchedFiles([]byte(other), "registrations"); string(rest) != other || removed != nil {
		t.Errorf("untouched: rest=%s removed=%v", rest, removed)
	}

	unreg := `{"id":8,"method":"client/unregisterCapability","params":{"unregisterations":[{"id":"1","method":"workspace/didChangeWatchedFiles"}]}}`
	if rest, removed, _ := splitWatchedFiles([]byte(unreg), "unregisterations"); rest != nil || len(removed) != 1 {
		t.Errorf("unregister: rest=%s removed=%v", rest, removed)
	}
}

func TestPatchInitializeWithoutWorkspace(t *testing.T) {
	out, err := patchInitialize([]byte(`{"id":1,"method":"initialize","params":{"rootUri":"file:///old"}}`), "", nil)
	if err != nil {
		t.Fatal(err)
	}
	var msg struct {
		Params map[string]any `json:"params"`
	}
	if err := json.Unmarshal(out, &msg); err != nil {
		t.Fatal(err)
	}
	if msg.Params["rootUri"] != nil || msg.Params["workspaceFolders"] != nil {
		t.Errorf("params = %v", msg.Params)
	}
}

func TestProgressUpdates(t *testing.T) {
	titles := map[string]string{}
	begin, _ := progressUpdate("s", json.RawMessage(`{"token":"t1","value":{"kind":"begin","title":"Indexing","percentage":5}}`), titles)
	report, _ := progressUpdate("s", json.RawMessage(`{"token":7,"value":{"kind":"report","message":"x"}}`), titles)
	titles["t1"] = "Indexing"
	end, ok := progressUpdate("s", json.RawMessage(`{"token":"t1","value":{"kind":"end"}}`), titles)
	if begin.Title != "Indexing" || begin.Percentage != 5 || !ok || !end.Done || end.Title != "Indexing" || report.Token != "7" {
		t.Errorf("begin=%+v report=%+v end=%+v", begin, report, end)
	}
	if len(titles) != 0 {
		t.Errorf("titles = %v", titles)
	}
}

func TestURIRoundTrip(t *testing.T) {
	root := t.TempDir()
	if got := uriToPath(pathToURI(root)); got != root {
		t.Errorf("round trip %q -> %q", root, got)
	}
	if got := uriToPath("file:///c%3A/Users/me"); runtime.GOOS == "windows" && got != `c:\Users\me` {
		t.Errorf("windows uri = %q", got)
	}
}

func writeExe(t *testing.T, path, content string) {
	t.Helper()
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, []byte(content), 0o755); err != nil {
		t.Fatal(err)
	}
}

func TestInterpreterDetection(t *testing.T) {
	home := t.TempDir()
	t.Setenv("HOME", home)
	t.Setenv("USERPROFILE", home)
	t.Setenv("PATH", t.TempDir())
	t.Setenv("CONDA_PREFIX", "")
	root := t.TempDir()

	writeExe(t, filepath.Join(root, ".venv", "bin", "python"), "#!/bin/sh\n")
	writeExe(t, filepath.Join(root, ".venv", "Scripts", "python.exe"), "x")
	if err := os.WriteFile(filepath.Join(root, ".venv", "pyvenv.cfg"), []byte("home = /usr/bin\nversion = 3.12.4\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	env := filepath.Join(home, "miniconda3", "envs", "data")
	writeExe(t, filepath.Join(env, "bin", "python"), "x")
	writeExe(t, filepath.Join(env, "python.exe"), "x")
	if err := os.MkdirAll(filepath.Join(env, "conda-meta"), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(env, "conda-meta", "python-3.11.9-h123_0.json"), []byte("{}"), 0o600); err != nil {
		t.Fatal(err)
	}
	pathDir := t.TempDir()
	t.Setenv("PATH", pathDir)
	writeExe(t, filepath.Join(pathDir, "python3"), "#!/bin/sh\necho Python 3.10.1\n")
	writeExe(t, filepath.Join(pathDir, "python3.exe"), "x")

	got := detectInterpreters(root)
	if len(got) < 2 {
		t.Fatalf("got %+v", got)
	}
	if got[0].Kind != "venv" || got[0].Label != ".venv" || got[0].Version != "3.12.4" {
		t.Errorf("venv = %+v", got[0])
	}
	if got[1].Kind != "conda" || got[1].Label != "conda: data" || got[1].Version != "3.11.9" {
		t.Errorf("conda = %+v", got[1])
	}
	if runtime.GOOS != "windows" {
		if len(got) != 3 || got[2].Kind != "path" || got[2].Version != "3.10.1" {
			t.Errorf("path = %+v", got)
		}
	}
}

func TestDotnetProjects(t *testing.T) {
	root := t.TempDir()
	for _, name := range []string{"App.sln", "src/Lib/Lib.csproj", "src/App/App.csproj", "bin/Debug/Skip.csproj", "node_modules/x/Skip.sln", "obj/Skip.csproj", "readme.md"} {
		writeExe(t, filepath.Join(root, filepath.FromSlash(name)), "")
	}
	got := findDotnetProjects(root)
	want := []string{"App.sln", "src/App/App.csproj", "src/Lib/Lib.csproj"}
	if !slices.Equal(got, want) {
		t.Errorf("got %v, want %v", got, want)
	}
	if got := findDotnetProjects(""); got == nil || len(got) != 0 {
		t.Errorf("empty root = %#v", got)
	}
}

func TestCSharpLaunchArgs(t *testing.T) {
	root := t.TempDir()
	writeExe(t, filepath.Join(root, "A.sln"), "")
	writeExe(t, filepath.Join(root, "src", "B.csproj"), "")
	def := builtinServers()[2]

	_, _, hint := launchArgs(def, buildTestConfig(t, root, `{}`))
	if hint == "" {
		t.Error("several projects without csharp.project should hint")
	}
	args, _, hint := launchArgs(def, buildTestConfig(t, root, `{"csharp.project":"A.sln"}`))
	if len(args) != 2 || args[0] != "--solution" || filepath.Base(args[1]) != "A.sln" || hint != "" {
		t.Errorf("args = %v hint = %q", args, hint)
	}
	args, dir, _ := launchArgs(def, buildTestConfig(t, root, `{"csharp.project":"src/B.csproj"}`))
	if len(args) != 0 || dir != filepath.Join(root, "src") {
		t.Errorf("csproj args = %v dir = %q", args, dir)
	}
}
