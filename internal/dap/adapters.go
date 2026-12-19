package dap

import (
	"bufio"
	"bytes"
	"context"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"runtime"
	"slices"
	"strings"
	"time"

	"github.com/Zennixxx/project-zen-editor/internal/logx"
	"github.com/Zennixxx/project-zen-editor/internal/proc"
)

type missingAdapterError struct {
	info MissingAdapter
}

func (e *missingAdapterError) Error() string {
	return e.info.Message
}

type adapterHandle struct {
	rw         *conn
	proc       *proc.Process
	adapterID  string
	launchArgs map[string]any
	request    string
}

type adapterLauncher func(
	ctx context.Context,
	cfg LaunchConfig,
	root, activeFile string,
	r settingsReader,
	logFn func(kind, text string),
	onEvent func(dapEvent),
	onClose func(error),
) (*adapterHandle, error)

var pyLauncherLine = regexp.MustCompile(`^\s*-\S+\s+\*?\s*(.+python[^\\/]*)$`)

func quoteIfSpaces(p string) string {
	if strings.ContainsAny(p, " \t") {
		return `"` + p + `"`
	}
	return p
}

func launchAdapter(
	ctx context.Context,
	cfg LaunchConfig,
	root, activeFile string,
	r settingsReader,
	logFn func(kind, text string),
	onEvent func(dapEvent),
	onClose func(error),
) (*adapterHandle, error) {
	switch strings.ToLower(cfg.Type) {
	case "python":
		return launchPythonAdapter(ctx, cfg, root, activeFile, r, logFn, onEvent, onClose)
	case "coreclr", "csharp", "dotnet":
		return launchCoreCLRAdapter(ctx, cfg, root, activeFile, r, logFn, onEvent, onClose)
	default:
		return nil, fmt.Errorf("unsupported debug adapter type %q", cfg.Type)
	}
}

func spawnAdapterProcess(
	ctx context.Context,
	name, exe string,
	args []string,
	cwd string,
	logFn func(kind, text string),
	onEvent func(dapEvent),
	onClose func(error),
) (*conn, *proc.Process, error) {
	inR, inW, err := os.Pipe()
	if err != nil {
		return nil, nil, fmt.Errorf("create stdin pipe: %w", err)
	}
	outR, outW, err := os.Pipe()
	if err != nil {
		_, _ = inR.Close(), inW.Close()
		return nil, nil, fmt.Errorf("create stdout pipe: %w", err)
	}
	errR, errW, err := os.Pipe()
	if err != nil {
		_, _, _, _ = inR.Close(), inW.Close(), outR.Close(), outW.Close()
		return nil, nil, fmt.Errorf("create stderr pipe: %w", err)
	}

	p, err := proc.Start(ctx, exe, args, proc.Options{
		Dir:    cwd,
		Stdin:  inR,
		Stdout: outW,
		Stderr: errW,
	})
	_, _, _ = inR.Close(), outW.Close(), errW.Close()
	if err != nil {
		_, _, _ = inW.Close(), outR.Close(), errR.Close()
		return nil, nil, fmt.Errorf("start %s: %w", name, err)
	}

	logx.Go("dap.stderr."+name, func() {
		defer func() { _ = errR.Close() }()
		sc := bufio.NewScanner(errR)
		sc.Buffer(make([]byte, 0, 4096), 1<<20)
		for sc.Scan() {
			line := sc.Text()
			if line != "" && logFn != nil {
				logFn("err", line+"\n")
			}
		}
	})

	c := newConn(outR, inW, func() error {
		return p.Kill()
	}, onEvent, onClose)
	return c, p, nil
}

func launchPythonAdapter(
	ctx context.Context,
	cfg LaunchConfig,
	root, activeFile string,
	r settingsReader,
	logFn func(kind, text string),
	onEvent func(dapEvent),
	onClose func(error),
) (*adapterHandle, error) {
	pythonExe := resolvePythonExe(cfg.Python, root, r)
	if pythonExe == "" {
		return nil, &missingAdapterError{info: MissingAdapter{
			Adapter:        "debugpy",
			Message:        "Python interpreter not found. Set python.interpreterPath in settings.json.",
			InstallCommand: "pip install debugpy",
		}}
	}

	checkCtx, cancel := context.WithTimeout(ctx, 4*time.Second)
	defer cancel()
	var checkOut bytes.Buffer
	if err := proc.Run(checkCtx, pythonExe, []string{"-c", "import debugpy"}, proc.Options{
		Dir:    cfg.Cwd,
		Stdout: &checkOut,
		Stderr: &checkOut,
	}); err != nil {
		return nil, &missingAdapterError{info: MissingAdapter{
			Adapter:        "debugpy",
			Message:        "Install debugpy to debug Python files.",
			InstallCommand: fmt.Sprintf("%s -m pip install debugpy", quoteIfSpaces(pythonExe)),
		}}
	}

	reqType := cfg.Request
	if reqType == "" {
		reqType = "launch"
	}
	program := cfg.Program
	if reqType == "launch" && program == "" && cfg.Module == "" {
		if activeFile == "" {
			return nil, errors.New("no Python file is open to debug")
		}
		program = activeFile
	}

	console := cfg.Console
	if console == "" {
		console = "internalConsole"
	}
	justMyCode := true
	if cfg.JustMyCode != nil {
		justMyCode = *cfg.JustMyCode
	}

	launchArgs := map[string]any{
		"type":        "python",
		"request":     reqType,
		"console":     console,
		"justMyCode":  justMyCode,
		"stopOnEntry": cfg.StopOnEntry,
		"python":      []string{pythonExe},
	}
	if cfg.Cwd != "" {
		launchArgs["cwd"] = cfg.Cwd
	}
	if program != "" {
		launchArgs["program"] = program
	}
	if cfg.Module != "" {
		launchArgs["module"] = cfg.Module
	}
	if len(cfg.Args) > 0 {
		launchArgs["args"] = cfg.Args
	}
	if len(cfg.Env) > 0 {
		launchArgs["env"] = cfg.Env
	}
	if reqType == "attach" && cfg.Port > 0 {
		host := cfg.Host
		if host == "" {
			host = "127.0.0.1"
		}
		launchArgs["connect"] = map[string]any{"host": host, "port": cfg.Port}
	}

	cwd := cfg.Cwd
	if cwd == "" {
		cwd = root
	}
	rw, p, err := spawnAdapterProcess(ctx, "debugpy", pythonExe, []string{"-m", "debugpy.adapter"}, cwd, logFn, onEvent, onClose)
	if err != nil {
		return nil, err
	}

	return &adapterHandle{
		rw:         rw,
		proc:       p,
		adapterID:  "debugpy",
		launchArgs: launchArgs,
		request:    reqType,
	}, nil
}

func resolvePythonExe(explicit, root string, r settingsReader) string {
	candidates := []string{}
	if explicit != "" {
		candidates = append(candidates, explicit)
	}
	if s := readSettingString(r, "python.interpreterPath"); s != "" {
		if !filepath.IsAbs(s) && root != "" && strings.ContainsAny(s, `/\`) {
			s = filepath.Join(root, s)
		}
		candidates = append(candidates, s)
	}
	for _, c := range candidates {
		if strings.ContainsAny(c, `/\`) {
			if info, err := os.Stat(c); err == nil && !info.IsDir() {
				return c
			}
		} else if found, err := exec.LookPath(c); err == nil {
			return found
		}
	}

	if root != "" {
		for _, env := range []string{".venv", "venv", "env"} {
			for _, rel := range []string{
				filepath.Join(env, "Scripts", "python.exe"),
				filepath.Join(env, "python.exe"),
				filepath.Join(env, "bin", "python"),
				filepath.Join(env, "bin", "python3"),
			} {
				p := filepath.Join(root, rel)
				if info, err := os.Stat(p); err == nil && !info.IsDir() {
					return p
				}
			}
		}
	}

	for _, name := range []string{"python3", "python"} {
		if found, err := exec.LookPath(name); err == nil {
			return found
		}
	}
	if runtime.GOOS == "windows" {
		if _, err := exec.LookPath("py"); err == nil {
			var buf bytes.Buffer
			if err := proc.Run(context.Background(), "py", []string{"-0p"}, proc.Options{Stdout: &buf, Timeout: 3 * time.Second}); err == nil {
				for line := range strings.SplitSeq(buf.String(), "\n") {
					if m := pyLauncherLine.FindStringSubmatch(strings.TrimRight(line, "\r")); m != nil {
						return strings.TrimSpace(m[1])
					}
				}
			}
		}
	}
	return ""
}

func launchCoreCLRAdapter(
	ctx context.Context,
	cfg LaunchConfig,
	root, activeFile string,
	r settingsReader,
	logFn func(kind, text string),
	onEvent func(dapEvent),
	onClose func(error),
) (*adapterHandle, error) {
	netcoredbgExe := resolveNetCoreDbg(r)
	if netcoredbgExe == "" {
		return nil, &missingAdapterError{info: MissingAdapter{
			Adapter:        "netcoredbg",
			Message:        "Install netcoredbg and add it to PATH (or set csharp.netcoredbgPath in settings.json).",
			InstallCommand: "winget install Samsung.netcoredbg",
		}}
	}

	reqType := cfg.Request
	if reqType == "" {
		reqType = "launch"
	}

	program := cfg.Program
	cwd := cfg.Cwd
	if reqType == "launch" && (program == "" || strings.HasSuffix(strings.ToLower(program), ".csproj")) {
		csproj := resolveCsproj(cfg, root, activeFile, r)
		if csproj == "" {
			return nil, errors.New("no .csproj found to build and debug")
		}
		if cwd == "" {
			cwd = filepath.Dir(csproj)
		}
		dll, err := buildDotnetProject(ctx, csproj, logFn)
		if err != nil {
			return nil, err
		}
		program = dll
	}
	if cwd == "" {
		if program != "" {
			cwd = filepath.Dir(program)
		} else {
			cwd = root
		}
	}

	justMyCode := true
	if cfg.JustMyCode != nil {
		justMyCode = *cfg.JustMyCode
	}
	console := cfg.Console
	if console == "" {
		console = "internalConsole"
	}

	launchArgs := map[string]any{
		"type":        "coreclr",
		"request":     reqType,
		"console":     console,
		"justMyCode":  justMyCode,
		"stopAtEntry": cfg.StopOnEntry,
	}
	if program != "" {
		launchArgs["program"] = program
	}
	if cwd != "" {
		launchArgs["cwd"] = cwd
	}
	if len(cfg.Args) > 0 {
		launchArgs["args"] = cfg.Args
	}
	if len(cfg.Env) > 0 {
		launchArgs["env"] = cfg.Env
	}
	if reqType == "attach" && cfg.ProcessID > 0 {
		launchArgs["processId"] = cfg.ProcessID
	}

	rw, p, err := spawnAdapterProcess(ctx, "netcoredbg", netcoredbgExe, []string{"--interpreter=vscode"}, cwd, logFn, onEvent, onClose)
	if err != nil {
		return nil, err
	}

	return &adapterHandle{
		rw:         rw,
		proc:       p,
		adapterID:  "coreclr",
		launchArgs: launchArgs,
		request:    reqType,
	}, nil
}

func resolveNetCoreDbg(r settingsReader) string {
	if s := readSettingString(r, "csharp.netcoredbgPath"); s != "" {
		if info, err := os.Stat(s); err == nil && !info.IsDir() {
			return s
		}
	}
	if found, err := exec.LookPath("netcoredbg"); err == nil {
		return found
	}
	exeName := "netcoredbg"
	if runtime.GOOS == "windows" {
		exeName = "netcoredbg.exe"
	}
	var dirs []string
	if home, err := os.UserHomeDir(); err == nil {
		dirs = append(dirs, filepath.Join(home, ".netcoredbg"), filepath.Join(home, ".dotnet", "tools"))
	}
	if local := os.Getenv("LOCALAPPDATA"); local != "" {
		dirs = append(dirs, filepath.Join(local, "netcoredbg"))
	}
	for _, dir := range dirs {
		p := filepath.Join(dir, exeName)
		if info, err := os.Stat(p); err == nil && !info.IsDir() {
			return p
		}
	}
	return ""
}

func resolveCsproj(cfg LaunchConfig, root, activeFile string, r settingsReader) string {
	for _, cand := range []string{cfg.Project, cfg.Program} {
		if strings.HasSuffix(strings.ToLower(cand), ".csproj") {
			if info, err := os.Stat(cand); err == nil && !info.IsDir() {
				return cand
			}
		}
	}
	if s := readSettingString(r, "csharp.project"); s != "" && strings.HasSuffix(strings.ToLower(s), ".csproj") {
		if !filepath.IsAbs(s) && root != "" {
			s = filepath.Join(root, s)
		}
		if info, err := os.Stat(s); err == nil && !info.IsDir() {
			return s
		}
	}

	if activeFile != "" {
		dir := filepath.Dir(activeFile)
		for {
			if found := firstCsprojInDir(dir); found != "" {
				return found
			}
			parent := filepath.Dir(dir)
			if parent == dir || (root != "" && !strings.HasPrefix(strings.ToLower(parent), strings.ToLower(filepath.Clean(root)))) {
				break
			}
			dir = parent
		}
	}

	if root != "" {
		var found string
		_ = filepath.WalkDir(root, func(path string, entry fs.DirEntry, err error) error {
			if err != nil {
				return nil
			}
			if entry.IsDir() {
				if path != root && slices.Contains([]string{"bin", "obj", ".git", "node_modules"}, entry.Name()) {
					return filepath.SkipDir
				}
				return nil
			}
			if strings.HasSuffix(strings.ToLower(entry.Name()), ".csproj") {
				found = path
				return filepath.SkipAll
			}
			return nil
		})
		return found
	}
	return ""
}

func firstCsprojInDir(dir string) string {
	entries, err := os.ReadDir(dir)
	if err != nil {
		return ""
	}
	for _, e := range entries {
		if !e.IsDir() && strings.HasSuffix(strings.ToLower(e.Name()), ".csproj") {
			return filepath.Join(dir, e.Name())
		}
	}
	return ""
}

func buildDotnetProject(ctx context.Context, csproj string, logFn func(kind, text string)) (string, error) {
	if logFn != nil {
		logFn("log", fmt.Sprintf("Building %s...\n", filepath.Base(csproj)))
	}
	var outBuf bytes.Buffer
	buildCtx, cancel := context.WithTimeout(ctx, 2*time.Minute)
	defer cancel()
	err := proc.Run(buildCtx, "dotnet", []string{"build", csproj, "-c", "Debug"}, proc.Options{
		Dir:    filepath.Dir(csproj),
		Stdout: &outBuf,
		Stderr: &outBuf,
	})
	if logFn != nil && outBuf.Len() > 0 {
		logFn("log", outBuf.String())
	}
	if err != nil {
		return "", fmt.Errorf("dotnet build failed: %w", err)
	}

	var targetBuf bytes.Buffer
	propCtx, cancelProp := context.WithTimeout(ctx, 15*time.Second)
	defer cancelProp()
	if err := proc.Run(propCtx, "dotnet", []string{"msbuild", csproj, "-nologo", "-getProperty:TargetPath", "-p:Configuration=Debug"}, proc.Options{
		Dir:    filepath.Dir(csproj),
		Stdout: &targetBuf,
	}); err == nil {
		target := strings.TrimSpace(targetBuf.String())
		if target != "" {
			if info, statErr := os.Stat(target); statErr == nil && !info.IsDir() {
				return target, nil
			}
		}
	}

	name := strings.TrimSuffix(filepath.Base(csproj), filepath.Ext(csproj))
	pattern := filepath.Join(filepath.Dir(csproj), "bin", "Debug", "*", name+".dll")
	if matches, _ := filepath.Glob(pattern); len(matches) > 0 {
		return matches[0], nil
	}
	return "", fmt.Errorf("could not locate built assembly for %s", filepath.Base(csproj))
}
