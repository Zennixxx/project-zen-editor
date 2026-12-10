package terminal

import (
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
)

// Shell is a shell found on this machine.
type Shell struct {
	ID   string   `json:"id"`
	Name string   `json:"name"`
	Path string   `json:"path"`
	Args []string `json:"args"`
}

func detectShells() []Shell {
	if runtime.GOOS == "windows" {
		return detectWindows()
	}
	return detectUnix(os.Getenv("SHELL"))
}

func detectUnix(login string) []Shell {
	// macOS GUI apps get a minimal PATH; a login shell runs path_helper and the profile files like Terminal.app does.
	args := []string{}
	if runtime.GOOS == "darwin" {
		args = []string{"-l"}
	}
	var shells []Shell
	seen := map[string]bool{}
	add := func(path string) {
		id := filepath.Base(path)
		if seen[id] || !isExecutable(path) {
			return
		}
		seen[id] = true
		shells = append(shells, Shell{ID: id, Name: id, Path: path, Args: append([]string{}, args...)})
	}
	if login != "" {
		add(login)
	}
	for _, name := range []string{"zsh", "bash", "sh"} {
		if path, err := exec.LookPath(name); err == nil {
			add(path)
		}
	}
	return shells
}

func isExecutable(path string) bool {
	info, err := os.Stat(path)
	return err == nil && !info.IsDir() && info.Mode().Perm()&0o111 != 0
}

func detectWindows() []Shell {
	var shells []Shell
	add := func(id, name, path string, args ...string) {
		if path != "" {
			shells = append(shells, Shell{ID: id, Name: name, Path: path, Args: append([]string{}, args...)})
		}
	}
	add("pwsh", "PowerShell", findPwsh(), "-NoLogo")
	add("powershell", "Windows PowerShell", findWindowsPowerShell(), "-NoLogo")
	add("cmd", "Command Prompt", findCmd())
	add("gitbash", "Git Bash", findGitBash(), "--login", "-i")
	return shells
}

func fileExists(path string) bool {
	info, err := os.Stat(path)
	return err == nil && !info.IsDir()
}

func findPwsh() string {
	if path, err := exec.LookPath("pwsh.exe"); err == nil {
		return path
	}
	return firstFile(filepath.Join(os.Getenv("ProgramFiles"), "PowerShell", "7", "pwsh.exe"))
}

func findWindowsPowerShell() string {
	if root := os.Getenv("SystemRoot"); root != "" {
		if path := firstFile(filepath.Join(root, "System32", "WindowsPowerShell", "v1.0", "powershell.exe")); path != "" {
			return path
		}
	}
	path, _ := exec.LookPath("powershell.exe")
	return path
}

func findCmd() string {
	if path := firstFile(os.Getenv("ComSpec")); path != "" {
		return path
	}
	path, _ := exec.LookPath("cmd.exe")
	return path
}

// findGitBash avoids System32\bash.exe, which is the WSL launcher.
func findGitBash() string {
	if git, err := exec.LookPath("git.exe"); err == nil {
		dir := filepath.Dir(git)
		// git.exe lives in cmd\, bin\ or mingw64\bin\ under the install root.
		for range 3 {
			if path := firstFile(filepath.Join(dir, "bin", "bash.exe")); path != "" {
				return path
			}
			dir = filepath.Dir(dir)
		}
	}
	var roots []string
	for _, env := range []string{"ProgramFiles", "ProgramFiles(x86)", "ProgramW6432"} {
		roots = append(roots, os.Getenv(env))
	}
	if local := os.Getenv("LocalAppData"); local != "" {
		roots = append(roots, filepath.Join(local, "Programs"))
	}
	for _, root := range roots {
		if root == "" {
			continue
		}
		if path := firstFile(filepath.Join(root, "Git", "bin", "bash.exe")); path != "" {
			return path
		}
	}
	return ""
}

func firstFile(path string) string {
	if strings.TrimSpace(path) != "" && fileExists(path) {
		return path
	}
	return ""
}
