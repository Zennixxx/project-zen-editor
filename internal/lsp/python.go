package lsp

import (
	"bytes"
	"context"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"runtime"
	"strings"
	"sync"
	"time"

	"github.com/Zennixxx/project-zen-editor/internal/proc"
)

const versionTimeout = 3 * time.Second

var (
	versionPattern = regexp.MustCompile(`\d+\.\d+(?:\.\d+)?`)
	// pyLauncherLine matches `py -0p` output such as " -V:3.12 *   C:\Python312\python.exe".
	pyLauncherLine = regexp.MustCompile(`^\s*-\S+\s+\*?\s*(.+python[^\\/]*)$`)
)

var workspaceEnvNames = []string{".venv", "venv", "env"}

// pythonCandidates are the executables inside an environment folder.
func pythonCandidates(env string) []string {
	return []string{
		filepath.Join(env, "Scripts", "python.exe"),
		filepath.Join(env, "python.exe"),
		filepath.Join(env, "bin", "python"),
		filepath.Join(env, "bin", "python3"),
	}
}

// workspaceInterpreter is the python of the first environment folder in root, or "".
func workspaceInterpreter(root string) string {
	if root == "" {
		return ""
	}
	for _, name := range workspaceEnvNames {
		if exe := firstFile(pythonCandidates(filepath.Join(root, name))); exe != "" {
			return exe
		}
	}
	return ""
}

func firstFile(paths []string) string {
	for _, path := range paths {
		if info, err := os.Stat(path); err == nil && !info.IsDir() {
			return path
		}
	}
	return ""
}

// detectInterpreters lists the workspace environments, conda environments and
// Pythons found on PATH, without duplicates.
func detectInterpreters(root string) []Interpreter {
	var found []Interpreter
	seen := map[string]bool{}
	add := func(in Interpreter) {
		key := in.Path
		if real, err := filepath.EvalSymlinks(in.Path); err == nil && in.Kind == "path" {
			key = real
		}
		if runtime.GOOS == "windows" {
			key = strings.ToLower(key)
		}
		if seen[key] {
			return
		}
		seen[key] = true
		found = append(found, in)
	}

	if root != "" {
		for _, name := range workspaceEnvNames {
			env := filepath.Join(root, name)
			if exe := firstFile(pythonCandidates(env)); exe != "" {
				add(Interpreter{Path: exe, Version: venvVersion(env), Kind: "venv", Label: name})
			}
		}
	}
	for _, env := range condaEnvs() {
		if exe := firstFile(pythonCandidates(env)); exe != "" {
			label := "conda: " + filepath.Base(env)
			add(Interpreter{Path: exe, Version: condaVersion(env), Kind: "conda", Label: label})
		}
	}
	for _, exe := range pathPythons() {
		add(Interpreter{Path: exe, Kind: "path", Label: "Python on PATH"})
	}

	fillVersions(found)
	return found
}

// fillVersions asks the interpreters that have no version yet, in parallel.
func fillVersions(list []Interpreter) {
	var wg sync.WaitGroup
	for i := range list {
		if list[i].Version != "" {
			continue
		}
		wg.Add(1)
		go func() {
			defer wg.Done()
			list[i].Version = runVersion(list[i].Path)
		}()
	}
	wg.Wait()
}

func runVersion(exe string) string {
	var out bytes.Buffer
	if err := proc.Run(context.Background(), exe, []string{"--version"}, proc.Options{Stdout: &out, Stderr: &out, Timeout: versionTimeout}); err != nil {
		return ""
	}
	return versionPattern.FindString(out.String())
}

// venvVersion reads pyvenv.cfg instead of starting Python.
func venvVersion(env string) string {
	data, err := os.ReadFile(filepath.Join(env, "pyvenv.cfg"))
	if err != nil {
		return ""
	}
	for line := range strings.SplitSeq(string(data), "\n") {
		key, value, ok := strings.Cut(line, "=")
		if !ok {
			continue
		}
		switch strings.TrimSpace(key) {
		case "version", "version_info":
			return versionPattern.FindString(value)
		}
	}
	return ""
}

// condaVersion reads the python package record of a conda environment.
func condaVersion(env string) string {
	matches, _ := filepath.Glob(filepath.Join(env, "conda-meta", "python-[0-9]*.json"))
	for _, match := range matches {
		name := strings.TrimPrefix(filepath.Base(match), "python-")
		if v := versionPattern.FindString(name); v != "" {
			return v
		}
	}
	return ""
}

func condaEnvs() []string {
	home, _ := os.UserHomeDir()
	var bases []string
	if prefix := os.Getenv("CONDA_PREFIX"); prefix != "" {
		bases = append(bases, prefix)
	}
	if home != "" {
		for _, name := range []string{"anaconda3", "miniconda3", "miniforge3", "mambaforge", "micromamba"} {
			bases = append(bases, filepath.Join(home, name))
		}
		bases = append(bases, filepath.Join(home, ".conda"))
		if data, err := os.ReadFile(filepath.Join(home, ".conda", "environments.txt")); err == nil {
			for line := range strings.SplitSeq(string(data), "\n") {
				if line = strings.TrimSpace(line); line != "" {
					bases = append(bases, line)
				}
			}
		}
	}
	for _, key := range []string{"LOCALAPPDATA", "ProgramData"} {
		if dir := os.Getenv(key); dir != "" {
			for _, name := range []string{"anaconda3", "miniconda3", "miniforge3"} {
				bases = append(bases, filepath.Join(dir, name))
			}
		}
	}

	var envs []string
	seen := map[string]bool{}
	add := func(env string) {
		if !seen[env] {
			seen[env] = true
			envs = append(envs, env)
		}
	}
	for _, base := range bases {
		if firstFile(pythonCandidates(base)) != "" {
			add(base)
		}
		sub, _ := filepath.Glob(filepath.Join(base, "envs", "*"))
		for _, env := range sub {
			add(env)
		}
	}
	return envs
}

// pathPythons finds python executables on PATH and, on Windows, from the py launcher.
func pathPythons() []string {
	var out []string
	names := []string{"python3", "python"}
	for _, dir := range filepath.SplitList(os.Getenv("PATH")) {
		for _, name := range names {
			for _, candidate := range withExecutableExt(filepath.Join(dir, name)) {
				if info, err := os.Stat(candidate); err == nil && !info.IsDir() && info.Size() > 0 && isExecutable(info) {
					out = append(out, candidate)
					break
				}
			}
		}
	}
	if runtime.GOOS == "windows" {
		if _, err := exec.LookPath("py"); err == nil {
			var buf bytes.Buffer
			if err := proc.Run(context.Background(), "py", []string{"-0p"}, proc.Options{Stdout: &buf, Timeout: versionTimeout}); err == nil {
				for line := range strings.SplitSeq(buf.String(), "\n") {
					if m := pyLauncherLine.FindStringSubmatch(strings.TrimRight(line, "\r")); m != nil {
						out = append(out, strings.TrimSpace(m[1]))
					}
				}
			}
		}
	}
	return out
}
