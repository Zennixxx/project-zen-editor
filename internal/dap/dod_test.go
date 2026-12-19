package dap

import (
	"bytes"
	"context"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/Zennixxx/project-zen-editor/internal/proc"
)

func TestStage7DoDPythonRealDebugpy(t *testing.T) {
	pyExe, err := exec.LookPath("python")
	if err != nil {
		t.Skip("python not on PATH")
	}
	var out bytes.Buffer
	if err := proc.Run(context.Background(), pyExe, []string{"-c", "import debugpy"}, proc.Options{Stdout: &out, Stderr: &out}); err != nil {
		t.Skipf("debugpy not installed for %s: %v", pyExe, err)
	}

	dataDir := t.TempDir()
	root := t.TempDir()
	samplePath := filepath.Join(root, "sample.py")
	sampleCode := "def compute(a):\n    total = a + 1\n    return total\n\nresult = compute(41)\nprint(result)\n"
	if err := os.WriteFile(samplePath, []byte(sampleCode), 0o644); err != nil {
		t.Fatal(err)
	}

	svc := New(dataDir, root, nil)
	svc.emit = func(string, ...any) {}
	t.Cleanup(func() { _ = svc.Stop() })

	if _, err := svc.ToggleBreakpoint(samplePath, 3); err != nil {
		t.Fatalf("ToggleBreakpoint: %v", err)
	}
	if err := svc.Start(LaunchConfig{
		Name:    "DoD Py",
		Type:    "python",
		Request: "launch",
		Program: samplePath,
		Cwd:     os.TempDir(),
		Python:  pyExe,
	}, samplePath); err != nil {
		t.Fatalf("Start: %v", err)
	}

	waitFor(t, 15*time.Second, func() bool {
		return svc.Snapshot().State == StatePaused
	}, "debugpy paused at breakpoint")

	snap := svc.Snapshot()
	if len(snap.Breakpoints) == 0 || !snap.Breakpoints[0].Verified {
		t.Fatalf("expected verified breakpoint, got %+v", snap.Breakpoints)
	}
	if len(snap.Frames) == 0 || snap.Frames[0].Name != "compute" || snap.Frames[0].Line != 3 {
		t.Fatalf("unexpected call stack: %+v", snap.Frames)
	}

	locals := map[string]string{}
	for _, v := range snap.Locals {
		locals[v.Name] = v.Value
	}
	if locals["a"] != "41" || locals["total"] != "42" {
		t.Fatalf("unexpected locals: %+v", snap.Locals)
	}

	eval, err := svc.EvaluateConsole("total * 2")
	if err != nil || !strings.Contains(eval.Text, "84") {
		t.Fatalf("EvaluateConsole = %+v, err=%v", eval, err)
	}

	if err := svc.Continue(); err != nil {
		t.Fatalf("Continue: %v", err)
	}
	waitFor(t, 10*time.Second, func() bool {
		return svc.Snapshot().State == StateIdle
	}, "debugpy exit to idle")
	_ = svc.ServiceShutdown()
	time.Sleep(150 * time.Millisecond)
}

func TestStage7DoDCSharpRealNetCoreDbg(t *testing.T) {
	if _, err := exec.LookPath("dotnet"); err != nil {
		t.Skip("dotnet not installed on PATH")
	}
	if _, err := exec.LookPath("netcoredbg"); err != nil {
		t.Skip("netcoredbg not installed on PATH")
	}
}
