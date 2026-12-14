package lsp

import (
	"fmt"
	"io/fs"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
)

// withExecutableExt lists the file names a command may have on this OS.
func withExecutableExt(path string) []string {
	if runtime.GOOS != "windows" {
		return []string{path}
	}
	if filepath.Ext(path) != "" {
		return []string{path}
	}
	exts := []string{".exe", ".cmd", ".bat", ".com"}
	out := make([]string, 0, len(exts))
	for _, ext := range exts {
		out = append(out, path+ext)
	}
	return out
}

func isExecutable(info fs.FileInfo) bool {
	return runtime.GOOS == "windows" || info.Mode()&0o111 != 0
}

func findIn(dir, name string) string {
	for _, candidate := range withExecutableExt(filepath.Join(dir, name)) {
		if info, err := os.Stat(candidate); err == nil && !info.IsDir() && isExecutable(info) {
			return candidate
		}
	}
	return ""
}

// resolveExecutable looks in the pre folders, then PATH, then the post folders.
func resolveExecutable(name string, pre, post []string) (string, error) {
	if strings.ContainsAny(name, `/\`) {
		if found := findIn(filepath.Dir(name), filepath.Base(name)); found != "" {
			return found, nil
		}
		return "", fmt.Errorf("%s not found", name)
	}
	for _, dir := range pre {
		if found := findIn(dir, name); found != "" {
			return found, nil
		}
	}
	if found, err := exec.LookPath(name); err == nil {
		return found, nil
	}
	for _, dir := range post {
		if found := findIn(dir, name); found != "" {
			return found, nil
		}
	}
	return "", fmt.Errorf("%s not found", name)
}

// toolDirs returns where a server's executable may live outside PATH.
func toolDirs(def serverDef, c *config) (pre, post []string) {
	switch def.kind {
	case kindPython:
		if interp := c.interpreter(); interp != "" {
			dir := filepath.Dir(interp)
			pre = []string{dir, filepath.Join(dir, "Scripts"), filepath.Join(dir, "bin")}
		}
	case kindCSharp:
		if home, err := os.UserHomeDir(); err == nil {
			post = []string{filepath.Join(home, ".dotnet", "tools")}
		}
	}
	return pre, post
}
