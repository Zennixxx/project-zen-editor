//go:build windows

package terminal

import (
	"context"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"

	"golang.org/x/sys/windows"

	"github.com/Zennixxx/project-zen-editor/internal/events"
)

type winEventLog struct {
	mu    sync.Mutex
	svc   *Service
	data  strings.Builder
	exits []events.TerminalExitData
}

func (l *winEventLog) emit(name string, data ...any) {
	if len(data) != 1 {
		return
	}
	switch payload := data[0].(type) {
	case events.TerminalDataData:
		l.mu.Lock()
		l.data.WriteString(payload.Data)
		svc := l.svc
		l.mu.Unlock()
		if svc != nil {
			svc.Ack(payload.ID, payload.Seq)
		}
	case events.TerminalExitData:
		l.mu.Lock()
		l.exits = append(l.exits, payload)
		l.mu.Unlock()
	}
}

func (l *winEventLog) output() string {
	l.mu.Lock()
	defer l.mu.Unlock()
	return l.data.String()
}

func winEventually(t *testing.T, timeout time.Duration, what string, ok func() bool) {
	t.Helper()
	deadline := time.Now().Add(timeout)
	for !ok() {
		if time.Now().After(deadline) {
			t.Fatalf("timed out waiting for %s", what)
		}
		time.Sleep(15 * time.Millisecond)
	}
}

func winAlive(pid int) bool {
	handle, err := windows.OpenProcess(windows.PROCESS_QUERY_LIMITED_INFORMATION, false, uint32(pid))
	if err != nil {
		return false
	}
	defer func() { _ = windows.CloseHandle(handle) }()
	var code uint32
	if err := windows.GetExitCodeProcess(handle, &code); err != nil {
		return false
	}
	const stillActive = 259
	return code == stillActive
}

func newWinTerminalService(t *testing.T, dir string) (*Service, *winEventLog) {
	t.Helper()
	cmdExe, err := exec.LookPath("cmd.exe")
	if err != nil {
		t.Skip("cmd.exe not on PATH")
	}
	log := &winEventLog{}
	s := New(dir)
	s.emit = log.emit
	log.svc = s
	s.shells = []Shell{{ID: "cmd", Name: "Command Prompt", Path: cmdExe}}
	s.detected = true
	t.Cleanup(func() { _ = s.ServiceShutdown() })
	return s, log
}

func TestStage3DoDWindowsConPTYBatchingAndPopoutSnapshot(t *testing.T) {
	dir := t.TempDir()
	s, log := newWinTerminalService(t, dir)

	info, err := s.Create(CreateOptions{ShellID: "cmd", Cwd: dir, Cols: 100, Rows: 30})
	if err != nil {
		t.Fatal(err)
	}

	if err := s.Write(info.ID, "for /L %i in (1,1,200) do @echo burst-%i\r\necho ZEN_DONE_MARKER\r\n"); err != nil {
		t.Fatal(err)
	}
	winEventually(t, 15*time.Second, "ConPTY burst output", func() bool {
		out := log.output()
		return strings.Contains(out, "burst-200") && strings.Contains(out, "ZEN_DONE_MARKER")
	})

	snap, err := s.Snapshot(info.ID)
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(snap.Data, "ZEN_DONE_MARKER") {
		t.Fatalf("snapshot missing replay buffer for popout reattach: %q", snap.Data)
	}
}

func TestStage3DoDWindowsKillTerminatesChildProcessTree(t *testing.T) {
	pyExe, err := exec.LookPath("python")
	if err != nil {
		t.Skip("python not on PATH")
	}

	dir := t.TempDir()
	pidFile := filepath.Join(dir, "child.pid")
	script := filepath.Join(dir, "sleep_child.py")
	pyCode := "import os, time\nwith open(r'" + pidFile + "', 'w') as f:\n    f.write(str(os.getpid()))\ntime.sleep(60)\n"
	if err := os.WriteFile(script, []byte(pyCode), 0o644); err != nil {
		t.Fatal(err)
	}

	s, _ := newWinTerminalService(t, dir)
	info, err := s.Create(CreateOptions{ShellID: "cmd", Cwd: dir, Cols: 100, Rows: 30})
	if err != nil {
		t.Fatal(err)
	}

	if err := s.Write(info.ID, `"`+pyExe+`" "`+script+`"`+"\r\n"); err != nil {
		t.Fatal(err)
	}

	var childPid int
	winEventually(t, 10*time.Second, "child pid file", func() bool {
		data, err := os.ReadFile(pidFile)
		if err != nil || len(strings.TrimSpace(string(data))) == 0 {
			return false
		}
		pid, err := strconv.Atoi(strings.TrimSpace(string(data)))
		if err != nil || pid <= 0 {
			return false
		}
		childPid = pid
		return true
	})

	if !winAlive(childPid) {
		t.Fatalf("child %d is not alive before Kill", childPid)
	}
	if err := s.Kill(info.ID); err != nil {
		t.Fatal(err)
	}
	winEventually(t, 5*time.Second, "child process tree termination", func() bool {
		return !winAlive(childPid)
	})
}

func TestStage3And5DoDRunCommandExecutesPythonFile(t *testing.T) {
	dir := t.TempDir()
	s, _ := newWinTerminalService(t, dir)

	cmd := "echo ZEN_RUN_OK"
	if pyExe, err := exec.LookPath("python"); err == nil {
		script := filepath.Join(dir, "hello.py")
		if err := os.WriteFile(script, []byte("print('ZEN_RUN_OK')\n"), 0o644); err != nil {
			t.Fatal(err)
		}
		cmd = pyExe + " " + script
	}

	res, err := s.RunCommand(context.Background(), RunOptions{
		Command: cmd,
		Cwd:     dir,
		Title:   "Run",
		Timeout: 10 * time.Second,
	})
	if err != nil {
		t.Fatal(err)
	}
	if res.ExitCode != 0 || !strings.Contains(res.Output, "ZEN_RUN_OK") {
		t.Fatalf("RunResult = %+v", res)
	}
}
