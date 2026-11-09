package logx

import (
	"log/slog"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func TestInitWritesToFileAndGoRecoversPanics(t *testing.T) {
	previous := slog.Default()
	t.Cleanup(func() { slog.SetDefault(previous) })

	dir := t.TempDir()
	closer, err := Init(dir)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = closer.Close() })

	Go("boom", func() { panic("kaboom") })

	path := filepath.Join(dir, "logs", "zen-editor.log")
	for range 200 {
		data, err := os.ReadFile(path)
		if err != nil {
			t.Fatal(err)
		}
		if strings.Contains(string(data), "kaboom") {
			return
		}
		time.Sleep(5 * time.Millisecond)
	}
	t.Fatal("panic was not logged")
}
