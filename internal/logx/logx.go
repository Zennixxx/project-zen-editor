// Package logx sends slog output to a file and keeps goroutine panics from killing the app.
package logx

import (
	"fmt"
	"io"
	"log/slog"
	"os"
	"path/filepath"
	"runtime/debug"
)

const maxLogSize = 5 << 20

// Init makes slog write to <dir>/logs/zen-editor.log. Close the result on exit.
func Init(dir string) (io.Closer, error) {
	logDir := filepath.Join(dir, "logs")
	if err := os.MkdirAll(logDir, 0o700); err != nil {
		return nil, fmt.Errorf("create log dir: %w", err)
	}
	path := filepath.Join(logDir, "zen-editor.log")
	if info, err := os.Stat(path); err == nil && info.Size() > maxLogSize {
		if err := os.Rename(path, path+".1"); err != nil {
			return nil, fmt.Errorf("rotate log: %w", err)
		}
	}
	file, err := os.OpenFile(path, os.O_CREATE|os.O_APPEND|os.O_WRONLY, 0o600)
	if err != nil {
		return nil, fmt.Errorf("open log: %w", err)
	}
	slog.SetDefault(slog.New(slog.NewTextHandler(file, &slog.HandlerOptions{Level: slog.LevelInfo})))
	return file, nil
}

// Recover logs a panic instead of letting it crash the process. Use it with defer.
func Recover(name string) {
	if r := recover(); r != nil {
		slog.Error("goroutine panic", "goroutine", name, "panic", r, "stack", string(debug.Stack()))
	}
}

// Go runs fn in a goroutine guarded by Recover.
func Go(name string, fn func()) {
	go func() {
		defer Recover(name)
		fn()
	}()
}
