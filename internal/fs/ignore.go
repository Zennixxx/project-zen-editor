package fs

import (
	"bytes"
	"context"
	"log/slog"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/Zennixxx/project-zen-editor/internal/proc"
)

const ignoreTimeout = 3 * time.Second

func insideGitRepo(dir string) bool {
	for {
		if _, err := os.Stat(filepath.Join(dir, ".git")); err == nil {
			return true
		}
		parent := filepath.Dir(dir)
		if parent == dir {
			return false
		}
		dir = parent
	}
}

// markIgnored asks git, so nested .gitignore files and global excludes count.
// The dimming is cosmetic: without git the entries simply stay undimmed.
func markIgnored(dir string, entries []Entry) {
	if len(entries) == 0 || !insideGitRepo(dir) {
		return
	}
	var input, output bytes.Buffer
	for _, entry := range entries {
		if entry.Name != ".git" {
			input.WriteString(entry.Name)
			input.WriteByte(0)
		}
	}
	err := proc.Run(context.Background(), "git", []string{"check-ignore", "-z", "--stdin"}, proc.Options{Dir: dir, Stdin: &input, Stdout: &output, Timeout: ignoreTimeout})
	if err != nil && output.Len() == 0 {
		// Exit code 1 means nothing in this folder is ignored.
		if !proc.IsExitCode(err, 1) {
			slog.Debug("git check-ignore", "dir", dir, "err", err)
		}
		return
	}
	ignored := map[string]bool{}
	for name := range strings.SplitSeq(output.String(), "\x00") {
		if name != "" {
			ignored[name] = true
		}
	}
	for i := range entries {
		entries[i].Ignored = ignored[entries[i].Name]
	}
}
