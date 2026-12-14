package agent

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"time"

	"google.golang.org/genai"

	"github.com/Zennixxx/project-zen-editor/internal/proc"
)

const (
	maxListEntries  = 300
	maxReadLines    = 2000
	maxReadBytes    = 60_000
	maxGrepResults  = 300
	defGrepResults  = 100
	maxFindResults  = 200
	maxCommandChars = 30_000
	previewChars    = 2000
)

// Tool names.
const (
	toolListDir   = "list_dir"
	toolReadFile  = "read_file"
	toolGrep      = "grep"
	toolFindFiles = "find_files"
	toolReplace   = "replace_in_file"
	toolCreate    = "create_file"
	toolDelete    = "delete_file"
	toolRun       = "run_command"
)

func obj(required []string, props map[string]*genai.Schema) *genai.Schema {
	return &genai.Schema{Type: genai.TypeObject, Properties: props, Required: required}
}

func str(desc string) *genai.Schema { return &genai.Schema{Type: genai.TypeString, Description: desc} }
func integer(desc string) *genai.Schema {
	return &genai.Schema{Type: genai.TypeInteger, Description: desc}
}
func boolean(desc string) *genai.Schema {
	return &genai.Schema{Type: genai.TypeBoolean, Description: desc}
}

func readOnlyDeclarations() []*genai.FunctionDeclaration {
	return []*genai.FunctionDeclaration{
		{
			Name:        toolListDir,
			Description: "List the files and folders in a directory of the workspace. Folders end with a slash.",
			Parameters:  obj(nil, map[string]*genai.Schema{"path": str("Directory, relative to the workspace root. Defaults to the root.")}),
		},
		{
			Name:        toolReadFile,
			Description: "Read a text file of the workspace. Large files are cut; use start_line and end_line to read further.",
			Parameters: obj([]string{"path"}, map[string]*genai.Schema{
				"path":       str("File path, relative to the workspace root."),
				"start_line": integer("First line to read, 1-based. Defaults to 1."),
				"end_line":   integer("Last line to read, inclusive. Defaults to the end of the file."),
			}),
		},
		{
			Name:        toolGrep,
			Description: "Search file contents with a ripgrep regular expression. Returns path:line:text for each match.",
			Parameters: obj([]string{"pattern"}, map[string]*genai.Schema{
				"pattern":     str("Regular expression to search for."),
				"path":        str("File or directory to search, relative to the workspace root. Defaults to the whole workspace."),
				"glob":        str("Only search files matching this glob, for example *.go or src/**/*.ts."),
				"ignore_case": boolean("Match case-insensitively."),
				"max_results": integer("Maximum number of matching lines to return. Defaults to 100."),
			}),
		},
		{
			Name:        toolFindFiles,
			Description: "Find files by glob pattern, for example **/*.test.ts or main.go. Respects .gitignore.",
			Parameters: obj([]string{"pattern"}, map[string]*genai.Schema{
				"pattern": str("Glob pattern matched against file paths."),
				"path":    str("Directory to search in, relative to the workspace root. Defaults to the whole workspace."),
			}),
		},
	}
}

func writeDeclarations() []*genai.FunctionDeclaration {
	return []*genai.FunctionDeclaration{
		{
			Name:        toolReplace,
			Description: "Replace one exact piece of text in a file. old must match the file content exactly once, including whitespace and indentation; include enough surrounding lines to make it unique. The edit is staged for the user's review and is not on disk until accepted.",
			Parameters: obj([]string{"path", "old", "new"}, map[string]*genai.Schema{
				"path": str("File path, relative to the workspace root."),
				"old":  str("The exact text to replace."),
				"new":  str("The replacement text."),
			}),
		},
		{
			Name:        toolCreate,
			Description: "Create a new file with the given content. Fails if the file already exists. The file is staged for the user's review.",
			Parameters: obj([]string{"path", "content"}, map[string]*genai.Schema{
				"path":    str("File path, relative to the workspace root."),
				"content": str("The full content of the new file."),
			}),
		},
		{
			Name:        toolDelete,
			Description: "Delete a file. The deletion is staged for the user's review.",
			Parameters:  obj([]string{"path"}, map[string]*genai.Schema{"path": str("File path, relative to the workspace root.")}),
		},
		{
			Name:        toolRun,
			Description: "Run a shell command in a visible terminal tab and return its output and exit code. The user must approve it first. Staged edits are not on disk yet, so the command sees the files as they were before this turn.",
			Parameters: obj([]string{"command"}, map[string]*genai.Schema{
				"command": str("The command line, written for the user's shell."),
				"cwd":     str("Working directory, relative to the workspace root. Defaults to the root."),
			}),
		},
	}
}

func toolsFor(mode string) []*genai.Tool {
	decls := readOnlyDeclarations()
	if mode == modeAgent {
		decls = append(decls, writeDeclarations()...)
	}
	return []*genai.Tool{{FunctionDeclarations: decls}}
}

// readOnlyTool reports whether a tool never changes anything, so calls may run in parallel.
func readOnlyTool(name string) bool {
	switch name {
	case toolListDir, toolReadFile, toolGrep, toolFindFiles:
		return true
	}
	return false
}

// confirmFunc asks the user and returns "allow", "deny" or "always".
type confirmFunc func(ctx context.Context, c Confirmation) (string, error)

// commandRunner runs a command in a visible terminal tab.
type commandRunner interface {
	RunCommand(ctx context.Context, command, cwd string, timeout time.Duration) (commandResult, error)
}

type commandResult struct {
	Output   string
	ExitCode int
	TimedOut bool
	Closed   bool
}

// toolEnv is what the tools of one conversation work with.
type toolEnv struct {
	guard   *guard
	overlay *overlay
	mode    string
	confirm confirmFunc
	runner  commandRunner
	// allowed reports whether a command skips the confirmation.
	allowed        func(command string) bool
	commandTimeout time.Duration
	rg             func() (string, error)
}

// toolOutcome is what a tool call produced.
type toolOutcome struct {
	output  string // text for the model
	summary string
	extra   map[string]any // more fields of the function response
	status  string
	edited  bool // a staged edit changed
}

func fail(format string, args ...any) toolOutcome {
	msg := fmt.Sprintf(format, args...)
	return toolOutcome{output: msg, summary: firstLine(msg), status: statusError}
}

func done(output, summary string) toolOutcome {
	return toolOutcome{output: output, summary: summary, status: statusDone}
}

func firstLine(s string) string {
	line, _, _ := strings.Cut(s, "\n")
	return truncateEnd(line, 120)
}

// exec runs one tool call.
func (e *toolEnv) exec(ctx context.Context, name string, args map[string]any) toolOutcome {
	if !readOnlyTool(name) && e.mode != modeAgent {
		return fail("%s is not available in ask mode", name)
	}
	switch name {
	case toolListDir:
		return e.listDir(args)
	case toolReadFile:
		return e.readFile(ctx, args)
	case toolGrep:
		return e.grep(ctx, args)
	case toolFindFiles:
		return e.findFiles(ctx, args)
	case toolReplace:
		return e.replaceInFile(args)
	case toolCreate:
		return e.createFile(args)
	case toolDelete:
		return e.deleteFile(args)
	case toolRun:
		return e.runCommand(ctx, args)
	}
	return fail("unknown tool %q", name)
}

func argString(args map[string]any, key string) string {
	s, _ := args[key].(string)
	return s
}

func argInt(args map[string]any, key string) int {
	switch v := args[key].(type) {
	case float64:
		return int(v)
	case int:
		return v
	case int64:
		return int(v)
	}
	return 0
}

func argBool(args map[string]any, key string) bool {
	b, _ := args[key].(bool)
	return b
}

func (e *toolEnv) listDir(args map[string]any) toolOutcome {
	p := argString(args, "path")
	if p == "" {
		p = "."
	}
	abs, err := e.guard.resolve(p)
	if err != nil {
		return fail("%v", err)
	}
	entries, err := e.dirEntries(abs)
	if err != nil {
		return fail("%v", err)
	}
	var sb strings.Builder
	shown := entries
	if len(shown) > maxListEntries {
		shown = shown[:maxListEntries]
	}
	for _, name := range shown {
		sb.WriteString(name)
		sb.WriteByte('\n')
	}
	if len(entries) > len(shown) {
		fmt.Fprintf(&sb, "[%d more entries not shown]\n", len(entries)-len(shown))
	}
	if len(entries) == 0 {
		sb.WriteString("(empty)\n")
	}
	return done(sb.String(), fmt.Sprintf("%d entries", len(entries)))
}

// dirEntries lists a directory with the staged creates and deletes applied.
func (e *toolEnv) dirEntries(abs string) ([]string, error) {
	items, err := os.ReadDir(abs)
	if err != nil {
		return nil, fmt.Errorf("list %s: %w", e.guard.rel(abs), err)
	}
	names := map[string]bool{}
	for _, item := range items {
		if item.Name() == ".git" {
			continue
		}
		name := item.Name()
		isDir := item.IsDir()
		if item.Type()&os.ModeSymlink != 0 {
			if info, err := os.Stat(filepath.Join(abs, name)); err == nil {
				isDir = info.IsDir()
			}
		}
		if isDir {
			name += "/"
		}
		names[name] = true
	}
	for _, f := range e.overlay.snapshot() {
		rel, err := filepath.Rel(abs, f.Path)
		if err != nil || strings.HasPrefix(rel, "..") {
			continue
		}
		first, _, nested := strings.Cut(filepath.ToSlash(rel), "/")
		name := first
		if nested {
			name += "/"
		}
		switch {
		case f.Kind == editDelete && !nested:
			delete(names, name)
		case f.Kind == editCreate:
			names[name] = true
		}
	}
	out := make([]string, 0, len(names))
	for name := range names {
		out = append(out, name)
	}
	sort.Slice(out, func(i, j int) bool {
		di, dj := strings.HasSuffix(out[i], "/"), strings.HasSuffix(out[j], "/")
		if di != dj {
			return di
		}
		return strings.ToLower(out[i]) < strings.ToLower(out[j])
	})
	return out, nil
}

func (e *toolEnv) readFile(ctx context.Context, args map[string]any) toolOutcome {
	abs, err := e.guard.resolve(argString(args, "path"))
	if err != nil {
		return fail("%v", err)
	}
	if isEnvFile(abs) {
		decision, err := e.confirm(ctx, Confirmation{Kind: confirmReadEnv, Path: e.guard.rel(abs)})
		if err != nil {
			return fail("%v", err)
		}
		if decision == decisionDeny {
			return toolOutcome{output: "the user denied reading this file", summary: "denied", status: statusDenied}
		}
	}
	file, err := e.overlay.effective(abs)
	switch {
	case err != nil:
		return fail("%v", err)
	case !file.exists:
		return fail("file not found: %s", e.guard.rel(abs))
	case file.binary:
		return fail("%s is a binary file", e.guard.rel(abs))
	}
	text, shown, total := sliceLines(file.text, argInt(args, "start_line"), argInt(args, "end_line"))
	out := text
	if shown.partial {
		out = fmt.Sprintf("[lines %d-%d of %d]\n%s", shown.start, shown.end, total, text)
	}
	return done(out, fmt.Sprintf("%d lines", shown.end-shown.start+1))
}

type lineRange struct {
	start, end int
	partial    bool
}

// sliceLines cuts text to the requested lines and to the read limits.
func sliceLines(text string, start, end int) (string, lineRange, int) {
	lines := strings.Split(text, "\n")
	if len(lines) > 1 && lines[len(lines)-1] == "" {
		lines = lines[:len(lines)-1]
	}
	total := len(lines)
	if text == "" {
		return "", lineRange{start: 1, end: 0}, 0
	}
	if start < 1 {
		start = 1
	}
	if end < 1 || end > total {
		end = total
	}
	if start > end {
		return "", lineRange{start: start, end: start - 1, partial: true}, total
	}
	if end-start+1 > maxReadLines {
		end = start + maxReadLines - 1
	}
	size := 0
	for i := start - 1; i < end; i++ {
		size += len(lines[i]) + 1
		if size > maxReadBytes && i >= start {
			end = i
			break
		}
	}
	rng := lineRange{start: start, end: end, partial: start > 1 || end < total}
	return strings.Join(lines[start-1:end], "\n"), rng, total
}

func (e *toolEnv) searchRoot(args map[string]any) (abs, rel string, err error) {
	p := argString(args, "path")
	if p == "" {
		p = "."
	}
	abs, err = e.guard.resolve(p)
	if err != nil {
		return "", "", err
	}
	rel = e.guard.rel(abs)
	return abs, rel, nil
}

func (e *toolEnv) runRG(ctx context.Context, args []string) (string, error) {
	rg, err := e.rg()
	if err != nil {
		return "", err
	}
	var out, stderr bytes.Buffer
	err = proc.Run(ctx, rg, args, proc.Options{Dir: e.guard.root, Stdout: &out, Stderr: &stderr})
	if ctx.Err() != nil {
		return "", ctx.Err()
	}
	// Exit code 1 only means nothing matched.
	if err != nil && !proc.IsExitCode(err, 1) && out.Len() == 0 {
		msg := strings.TrimSpace(stderr.String())
		if msg == "" {
			msg = err.Error()
		}
		return "", errors.New(msg)
	}
	return out.String(), nil
}

// searchExcludes keeps .git and secret files out of search results.
var searchExcludes = []string{"--glob", "!**/.git/**", "--glob", "!.git", "--glob", "!**/.env", "--glob", "!**/.env.*", "--glob", "!**/*.env"}

func (e *toolEnv) grep(ctx context.Context, args map[string]any) toolOutcome {
	pattern := argString(args, "pattern")
	if pattern == "" {
		return fail("pattern is empty")
	}
	_, rel, err := e.searchRoot(args)
	if err != nil {
		return fail("%v", err)
	}
	limit := argInt(args, "max_results")
	if limit <= 0 {
		limit = defGrepResults
	}
	limit = min(limit, maxGrepResults)

	rgArgs := []string{"--line-number", "--no-heading", "--with-filename", "--color", "never", "--hidden", "--no-messages",
		"--max-columns", "300", "--max-columns-preview", "--sort", "path"}
	if argBool(args, "ignore_case") {
		rgArgs = append(rgArgs, "--ignore-case")
	}
	glob := argString(args, "glob")
	if glob != "" {
		rgArgs = append(rgArgs, "--glob", glob)
	}
	rgArgs = append(rgArgs, searchExcludes...)
	rgArgs = append(rgArgs, "--regexp", pattern, "--", rel)
	out, err := e.runRG(ctx, rgArgs)
	if err != nil {
		return fail("grep failed: %v", err)
	}

	staged := e.overlay.snapshot()
	hidden := map[string]bool{}
	for _, f := range staged {
		hidden[e.guard.rel(f.Path)] = true
	}
	var lines []string
	for _, line := range strings.Split(strings.TrimRight(out, "\n"), "\n") {
		if line == "" {
			continue
		}
		path, rest, _ := strings.Cut(line, ":")
		path = cleanRGPath(path)
		if hidden[path] {
			continue
		}
		lines = append(lines, path+":"+rest)
	}
	lines = append(lines, e.grepStaged(staged, pattern, rel, glob, argBool(args, "ignore_case"))...)
	sort.SliceStable(lines, func(i, j int) bool { return lineKey(lines[i]) < lineKey(lines[j]) })

	total := len(lines)
	if total > limit {
		lines = lines[:limit]
	}
	var sb strings.Builder
	for _, line := range lines {
		sb.WriteString(line)
		sb.WriteByte('\n')
	}
	if total > limit {
		fmt.Fprintf(&sb, "[%d more matches not shown; narrow the search]\n", total-limit)
	}
	if total == 0 {
		sb.WriteString("no matches\n")
	}
	summary := fmt.Sprintf("%d matches", total)
	if total == 1 {
		summary = "1 match"
	}
	return done(sb.String(), summary)
}

// cleanRGPath turns a path printed by ripgrep into a workspace-relative path with forward slashes.
func cleanRGPath(path string) string {
	return strings.TrimPrefix(filepath.ToSlash(path), "./")
}

// lineKey orders "path:line:text" results by path, then by numeric line.
func lineKey(line string) string {
	path, rest, _ := strings.Cut(line, ":")
	num, _, _ := strings.Cut(rest, ":")
	return fmt.Sprintf("%s\x00%08s", path, num)
}

// grepStaged searches the files whose staged content differs from the disk.
func (e *toolEnv) grepStaged(staged []*stagedFile, pattern, scope, glob string, ignoreCase bool) []string {
	if ignoreCase {
		pattern = "(?i)" + pattern
	}
	re, err := regexp.Compile(pattern)
	if err != nil {
		return nil
	}
	var globRe *regexp.Regexp
	if glob != "" {
		globRe = globToRegexp(glob)
	}
	var out []string
	for _, f := range staged {
		if f.Kind == editDelete || isEnvFile(f.Path) {
			continue
		}
		rel := e.guard.rel(f.Path)
		if !inScope(rel, scope) || (globRe != nil && !globRe.MatchString(rel)) {
			continue
		}
		for i, line := range strings.Split(f.Proposed, "\n") {
			if re.MatchString(line) {
				out = append(out, fmt.Sprintf("%s:%d:%s", rel, i+1, truncateEnd(line, 300)))
			}
		}
	}
	return out
}

func inScope(rel, scope string) bool {
	return scope == "." || rel == scope || strings.HasPrefix(rel, scope+"/")
}

// globToRegexp translates a gitignore-style glob. A pattern without a slash matches at any depth.
func globToRegexp(glob string) *regexp.Regexp {
	glob = filepath.ToSlash(glob)
	var sb strings.Builder
	if !strings.Contains(glob, "/") {
		sb.WriteString("(?:^|/)")
	} else {
		sb.WriteString("^")
		glob = strings.TrimPrefix(glob, "./")
	}
	for i := 0; i < len(glob); i++ {
		switch c := glob[i]; c {
		case '*':
			if i+1 < len(glob) && glob[i+1] == '*' {
				i++
				if i+1 < len(glob) && glob[i+1] == '/' {
					i++
					sb.WriteString("(?:.*/)?")
				} else {
					sb.WriteString(".*")
				}
			} else {
				sb.WriteString("[^/]*")
			}
		case '?':
			sb.WriteString("[^/]")
		default:
			sb.WriteString(regexp.QuoteMeta(string(c)))
		}
	}
	sb.WriteString("$")
	re, err := regexp.Compile(sb.String())
	if err != nil {
		return regexp.MustCompile(`$^`)
	}
	return re
}

func (e *toolEnv) findFiles(ctx context.Context, args map[string]any) toolOutcome {
	pattern := argString(args, "pattern")
	if pattern == "" {
		return fail("pattern is empty")
	}
	_, rel, err := e.searchRoot(args)
	if err != nil {
		return fail("%v", err)
	}
	rgArgs := []string{"--files", "--hidden", "--no-messages", "--sort", "path", "--glob", pattern}
	rgArgs = append(rgArgs, searchExcludes...)
	rgArgs = append(rgArgs, "--", rel)
	out, err := e.runRG(ctx, rgArgs)
	if err != nil {
		return fail("find_files failed: %v", err)
	}
	found := map[string]bool{}
	for _, line := range strings.Split(out, "\n") {
		if line != "" {
			found[cleanRGPath(line)] = true
		}
	}
	re := globToRegexp(pattern)
	for _, f := range e.overlay.snapshot() {
		fileRel := e.guard.rel(f.Path)
		switch {
		case f.Kind == editDelete:
			delete(found, fileRel)
		case f.Kind == editCreate && inScope(fileRel, rel) && re.MatchString(fileRel) && !isEnvFile(f.Path):
			found[fileRel] = true
		}
	}
	paths := make([]string, 0, len(found))
	for p := range found {
		paths = append(paths, p)
	}
	sort.Strings(paths)
	total := len(paths)
	if total > maxFindResults {
		paths = paths[:maxFindResults]
	}
	var sb strings.Builder
	for _, p := range paths {
		sb.WriteString(p)
		sb.WriteByte('\n')
	}
	if total > len(paths) {
		fmt.Fprintf(&sb, "[%d more files not shown; narrow the pattern]\n", total-len(paths))
	}
	if total == 0 {
		sb.WriteString("no files found\n")
	}
	return done(sb.String(), fmt.Sprintf("%d files", total))
}

func (e *toolEnv) replaceInFile(args map[string]any) toolOutcome {
	abs, err := e.guard.resolveWrite(argString(args, "path"))
	if err != nil {
		return fail("%v", err)
	}
	old, repl := normalizeLF(argString(args, "old")), normalizeLF(argString(args, "new"))
	if old == "" {
		return fail("old must not be empty; use create_file for new files")
	}
	file, err := e.overlay.effective(abs)
	switch {
	case err != nil:
		return fail("%v", err)
	case !file.exists:
		return fail("file not found: %s", e.guard.rel(abs))
	case file.binary:
		return fail("%s is a binary file", e.guard.rel(abs))
	}
	switch n := strings.Count(file.text, old); {
	case n == 0:
		return fail("old was not found in %s. It must match the file exactly, including whitespace and indentation; read the file again.", e.guard.rel(abs))
	case n > 1:
		return fail("old matches %d places in %s. Include more surrounding lines so it matches exactly once.", n, e.guard.rel(abs))
	}
	if err := e.overlay.put(abs, e.guard.rel(abs), strings.Replace(file.text, old, repl, 1)); err != nil {
		return fail("%v", err)
	}
	out := toolOutcome{
		output:  fmt.Sprintf("Edit to %s staged for the user's review; it is not on disk until accepted. Later reads show the staged content.", e.guard.rel(abs)),
		summary: "staged",
		status:  statusDone,
		edited:  true,
	}
	return out
}

func (e *toolEnv) createFile(args map[string]any) toolOutcome {
	abs, err := e.guard.resolveWrite(argString(args, "path"))
	if err != nil {
		return fail("%v", err)
	}
	file, err := e.overlay.effective(abs)
	if err != nil && !file.exists {
		return fail("%v", err)
	}
	if file.exists {
		return fail("%s already exists; use replace_in_file to change it, or delete_file first", e.guard.rel(abs))
	}
	if err := e.overlay.put(abs, e.guard.rel(abs), normalizeLF(argString(args, "content"))); err != nil {
		return fail("%v", err)
	}
	return toolOutcome{
		output:  fmt.Sprintf("New file %s staged for the user's review; it is not on disk until accepted.", e.guard.rel(abs)),
		summary: "staged",
		status:  statusDone,
		edited:  true,
	}
}

func (e *toolEnv) deleteFile(args map[string]any) toolOutcome {
	abs, err := e.guard.resolveWrite(argString(args, "path"))
	if err != nil {
		return fail("%v", err)
	}
	if err := e.overlay.remove(abs, e.guard.rel(abs)); err != nil {
		return fail("%s: %v", e.guard.rel(abs), err)
	}
	return toolOutcome{
		output:  fmt.Sprintf("Deletion of %s staged for the user's review; it is not on disk until accepted.", e.guard.rel(abs)),
		summary: "staged",
		status:  statusDone,
		edited:  true,
	}
}

func (e *toolEnv) runCommand(ctx context.Context, args map[string]any) toolOutcome {
	command := strings.TrimSpace(argString(args, "command"))
	if command == "" {
		return fail("command is empty")
	}
	cwd := e.guard.root
	if rel := argString(args, "cwd"); rel != "" {
		abs, err := e.guard.resolve(rel)
		if err != nil {
			return fail("%v", err)
		}
		cwd = abs
	}
	if !e.allowed(command) {
		decision, err := e.confirm(ctx, Confirmation{Kind: confirmCommand, Command: command, Cwd: cwd})
		if err != nil {
			return fail("%v", err)
		}
		if decision == decisionDeny {
			return toolOutcome{output: "the user denied running this command", summary: "denied", status: statusDenied}
		}
	}
	res, err := e.runner.RunCommand(ctx, command, cwd, e.commandTimeout)
	if err != nil && ctx.Err() == nil {
		return fail("could not run the command: %v", err)
	}
	text := limitCommandOutput(res.Output)
	switch {
	case res.TimedOut:
		text += fmt.Sprintf("\n[timed out after %d s and killed]", int(e.commandTimeout.Seconds()))
	case res.Closed:
		text += "\n[the terminal tab was closed before the command ended]"
	case ctx.Err() != nil:
		text += "\n[stopped by the user]"
	}
	out := toolOutcome{
		output: fmt.Sprintf("exit code: %d\n%s", res.ExitCode, text),
		extra:  map[string]any{"exit_code": res.ExitCode},
		status: statusDone,
	}
	switch {
	case res.TimedOut:
		out.summary, out.status = "timed out", statusError
	case res.ExitCode != 0:
		out.summary, out.status = fmt.Sprintf("exit %d", res.ExitCode), statusError
	default:
		out.summary = "exit 0"
	}
	return out
}

var ansiPattern = regexp.MustCompile(`\x1b\[[0-?]*[ -/]*[@-~]|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|\x1b[()][A-Za-z0-9]|\x1b[=>78MDEHc]`)

// cleanTerminalOutput strips escape sequences and resolves carriage-return redraws.
func cleanTerminalOutput(raw string) string {
	text := ansiPattern.ReplaceAllString(raw, "")
	text = strings.ReplaceAll(text, "\r\n", "\n")
	lines := strings.Split(text, "\n")
	for i, line := range lines {
		if j := strings.LastIndexByte(strings.TrimRight(line, "\r"), '\r'); j >= 0 {
			line = line[j+1:]
		}
		lines[i] = strings.TrimRight(line, "\r")
	}
	return strings.TrimSpace(strings.Join(lines, "\n"))
}

// limitCommandOutput keeps the start and the end of long output, where errors usually are.
func limitCommandOutput(raw string) string {
	text := cleanTerminalOutput(raw)
	if len(text) <= maxCommandChars {
		return text
	}
	head, tail := maxCommandChars/4, maxCommandChars*3/4
	return text[:validCut(text, head)] + fmt.Sprintf("\n[... %d characters omitted ...]\n", len(text)-head-tail) + text[validCut(text, len(text)-tail):]
}

// validCut moves i to a rune boundary.
func validCut(s string, i int) int {
	for i > 0 && i < len(s) && s[i]&0xC0 == 0x80 {
		i--
	}
	return i
}

func truncateEnd(s string, max int) string {
	if len(s) <= max {
		return s
	}
	return s[:validCut(s, max)] + "…"
}

// preview shortens a tool result for the chat view.
func preview(s string) string {
	return truncateEnd(s, previewChars)
}

// marshalArgs renders call arguments for the chat view.
func marshalArgs(args map[string]any) string {
	if len(args) == 0 {
		return "{}"
	}
	data, err := json.Marshal(args)
	if err != nil {
		return "{}"
	}
	return string(data)
}
