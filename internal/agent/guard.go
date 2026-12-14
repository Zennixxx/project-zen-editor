package agent

import (
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"runtime"
	"strings"
)

// guard checks every path a tool touches against the workspace.
type guard struct {
	// root is the workspace with symlinks resolved.
	root string
}

func newGuard(workspace string) (*guard, error) {
	if workspace == "" {
		return nil, errors.New("no folder is open")
	}
	root, err := filepath.EvalSymlinks(workspace)
	if err != nil {
		return nil, fmt.Errorf("resolve workspace: %w", err)
	}
	abs, err := filepath.Abs(root)
	if err != nil {
		return nil, fmt.Errorf("resolve workspace: %w", err)
	}
	return &guard{root: abs}, nil
}

// resolve turns a model-supplied path into an absolute path inside the workspace.
// Relative paths are taken from the workspace root. Symlinks are followed, so a
// link that leaves the workspace is refused; paths that do not exist yet are
// checked through their nearest existing ancestor.
func (g *guard) resolve(p string) (string, error) {
	p = strings.TrimSpace(p)
	if p == "" {
		return "", errors.New("path is empty")
	}
	if strings.ContainsRune(p, 0) {
		return "", errors.New("path contains a NUL character")
	}
	if !filepath.IsAbs(p) {
		p = filepath.Join(g.root, p)
	}
	p = filepath.Clean(p)
	real, err := evalExisting(p)
	if err != nil {
		return "", err
	}
	if !isWithin(real, g.root) {
		return "", fmt.Errorf("path %s is outside the workspace", p)
	}
	return real, nil
}

// evalExisting resolves symlinks of the longest existing prefix of p and
// appends the rest unchanged.
func evalExisting(p string) (string, error) {
	rest := ""
	cur := p
	for {
		real, err := filepath.EvalSymlinks(cur)
		if err == nil {
			return filepath.Join(real, rest), nil
		}
		if !errors.Is(err, os.ErrNotExist) {
			return "", fmt.Errorf("resolve %s: %w", p, err)
		}
		parent := filepath.Dir(cur)
		if parent == cur {
			return "", fmt.Errorf("resolve %s: no existing parent", p)
		}
		rest = filepath.Join(filepath.Base(cur), rest)
		cur = parent
	}
}

// resolveWrite is resolve for paths that will be changed: .git is off limits.
func (g *guard) resolveWrite(p string) (string, error) {
	abs, err := g.resolve(p)
	if err != nil {
		return "", err
	}
	if g.inGitDir(abs) {
		return "", fmt.Errorf("writing under .git is not allowed: %s", p)
	}
	return abs, nil
}

func (g *guard) inGitDir(abs string) bool {
	rel, err := filepath.Rel(g.root, abs)
	if err != nil {
		return false
	}
	for _, part := range strings.Split(rel, string(filepath.Separator)) {
		if strings.EqualFold(part, ".git") {
			return true
		}
	}
	return false
}

func (g *guard) rel(abs string) string {
	rel, err := filepath.Rel(g.root, abs)
	if err != nil {
		return abs
	}
	return filepath.ToSlash(rel)
}

func isWithin(path, dir string) bool {
	rel, err := filepath.Rel(dir, path)
	if err != nil {
		return false
	}
	if runtime.GOOS == "windows" && filepath.VolumeName(rel) != "" {
		return false
	}
	return rel != ".." && !strings.HasPrefix(rel, ".."+string(filepath.Separator))
}

// isEnvFile reports whether the file holds secrets by convention (.env, .env.local, ...).
// Template files such as .env.example are not secret.
func isEnvFile(path string) bool {
	name := strings.ToLower(filepath.Base(path))
	if !strings.HasPrefix(name, ".env") {
		return false
	}
	for _, suffix := range []string{".example", ".sample", ".template", ".dist"} {
		if strings.HasSuffix(name, suffix) {
			return false
		}
	}
	return true
}
