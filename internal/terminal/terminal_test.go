//go:build !windows

package terminal

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/Zennixxx/project-zen-editor/internal/events"
)

type eventLog struct {
	mu    sync.Mutex
	names []string
	data  strings.Builder
	exits []events.TerminalExitData
}

func (l *eventLog) emit(name string, data ...any) {
	l.mu.Lock()
	defer l.mu.Unlock()
	l.names = append(l.names, name)
	if len(data) != 1 {
		return
	}
	switch payload := data[0].(type) {
	case events.TerminalDataData:
		l.data.WriteString(payload.Data)
	case events.TerminalExitData:
		l.exits = append(l.exits, payload)
	}
}

func (l *eventLog) output() string {
	l.mu.Lock()
	defer l.mu.Unlock()
	return l.data.String()
}

func (l *eventLog) count(name string) int {
	l.mu.Lock()
	defer l.mu.Unlock()
	n := 0
	for _, got := range l.names {
		if got == name {
			n++
		}
	}
	return n
}

func eventually(t *testing.T, what string, ok func() bool) {
	t.Helper()
	deadline := time.Now().Add(10 * time.Second)
	for !ok() {
		if time.Now().After(deadline) {
			t.Fatalf("timed out waiting for %s", what)
		}
		time.Sleep(5 * time.Millisecond)
	}
}

func newTestService(t *testing.T) (*Service, *eventLog) {
	t.Helper()
	log := &eventLog{}
	s := New(t.TempDir())
	s.emit = log.emit
	s.shells = []Shell{{ID: "sh", Name: "sh", Path: "/bin/sh", Args: []string{}}}
	s.detected = true
	t.Cleanup(func() { _ = s.ServiceShutdown() })
	return s, log
}

func TestCreateWriteAndKill(t *testing.T) {
	s, log := newTestService(t)
	info, err := s.Create(CreateOptions{})
	if err != nil {
		t.Fatal(err)
	}
	if info.ID != "1" || info.Title != "sh" || info.Cwd != s.root || info.Pid == 0 {
		t.Fatalf("info = %+v", info)
	}

	if info.Cols != 80 || info.Rows != 24 {
		t.Fatalf("default size = %dx%d", info.Cols, info.Rows)
	}
	if err := s.Resize(info.ID, 120, 40); err != nil {
		t.Fatal(err)
	}
	if err := s.Write(info.ID, "echo zen-$((20+22))\n"); err != nil {
		t.Fatal(err)
	}
	eventually(t, "shell output", func() bool { return strings.Contains(log.output(), "zen-42") })
	snap, err := s.Snapshot(info.ID)
	if err != nil || !strings.Contains(snap.Data, "zen-42") || snap.Seq == 0 || snap.Cols != 120 || snap.Rows != 40 {
		t.Fatalf("snapshot = %+v, %v", snap, err)
	}
	s.Ack(info.ID, snap.Seq)

	if err := s.Kill(info.ID); err != nil {
		t.Fatal(err)
	}
	if got := s.List(); len(got) != 0 {
		t.Fatalf("List after Kill = %+v", got)
	}
	if err := s.Kill(info.ID); err != nil {
		t.Fatalf("killing an unknown terminal must not fail: %v", err)
	}
	if _, err := s.Snapshot(info.ID); err == nil {
		t.Fatal("Snapshot of a killed terminal must fail")
	}
}

func TestExitedSessionStaysListed(t *testing.T) {
	s, log := newTestService(t)
	info, err := s.Create(CreateOptions{})
	if err != nil {
		t.Fatal(err)
	}
	if err := s.Write(info.ID, "exit 3\n"); err != nil {
		t.Fatal(err)
	}
	eventually(t, "exit event", func() bool { return log.count(events.TerminalExit) == 1 })

	got := s.List()
	if len(got) != 1 || !got[0].Exited || got[0].ExitCode != 3 {
		t.Fatalf("List = %+v", got)
	}
	if err := s.Write(info.ID, "ignored\n"); err != nil {
		t.Fatalf("Write to an exited terminal: %v", err)
	}
}

func TestTitlesAreUniqueAndRenamable(t *testing.T) {
	s, _ := newTestService(t)
	for range 3 {
		if _, err := s.Create(CreateOptions{}); err != nil {
			t.Fatal(err)
		}
	}
	var titles []string
	for _, info := range s.List() {
		titles = append(titles, info.Title)
	}
	if strings.Join(titles, "|") != "sh|sh (2)|sh (3)" {
		t.Fatalf("titles = %v", titles)
	}
	if err := s.Rename("2", "  build  "); err != nil {
		t.Fatal(err)
	}
	if s.List()[1].Title != "build" {
		t.Fatalf("rename failed: %+v", s.List())
	}
	if err := s.Rename("2", "   "); err == nil {
		t.Fatal("an empty title must be rejected")
	}
}

func TestCreateValidatesInput(t *testing.T) {
	s, _ := newTestService(t)
	if _, err := s.Create(CreateOptions{ShellID: "nope"}); err == nil {
		t.Fatal("unknown shell accepted")
	}
	if _, err := s.Create(CreateOptions{Cwd: filepath.Join(s.root, "missing")}); err == nil {
		t.Fatal("missing cwd accepted")
	}
	file := filepath.Join(s.root, "file")
	if err := os.WriteFile(file, nil, 0o600); err != nil {
		t.Fatal(err)
	}
	if _, err := s.Create(CreateOptions{Cwd: file}); err == nil {
		t.Fatal("a file as cwd accepted")
	}
	if len(s.List()) != 0 {
		t.Fatal("failed creates must not leave sessions behind")
	}
}

func TestSetRootKillsAllSessions(t *testing.T) {
	s, log := newTestService(t)
	if _, err := s.Create(CreateOptions{}); err != nil {
		t.Fatal(err)
	}
	next := t.TempDir()
	s.SetRoot(next)
	if len(s.List()) != 0 {
		t.Fatal("sessions survived a workspace change")
	}
	info, err := s.Create(CreateOptions{})
	if err != nil {
		t.Fatal(err)
	}
	if info.Cwd != next {
		t.Fatalf("cwd = %q, want %q", info.Cwd, next)
	}
	if log.count(events.TerminalChanged) < 3 {
		t.Fatalf("changed events = %d", log.count(events.TerminalChanged))
	}
}

func TestDetectUnixPutsLoginShellFirst(t *testing.T) {
	shells := detectUnix("/bin/sh")
	if len(shells) == 0 || shells[0].ID != "sh" || shells[0].Path != "/bin/sh" {
		t.Fatalf("shells = %+v", shells)
	}
	seen := map[string]bool{}
	for _, shell := range shells {
		if seen[shell.ID] {
			t.Fatalf("duplicate shell %s", shell.ID)
		}
		seen[shell.ID] = true
	}
}

func TestRunCommand(t *testing.T) {
	s, _ := newTestService(t)
	res, err := s.RunCommand(t.Context(), RunOptions{Command: "echo run-$((20+22)); exit 3", Title: "Agent"})
	if err != nil {
		t.Fatal(err)
	}
	if res.ExitCode != 3 || res.TimedOut || res.Closed || !strings.Contains(res.Output, "run-42") {
		t.Fatalf("result = %+v", res)
	}
	list := s.List()
	if len(list) != 1 || list[0].Title != "Agent" || !list[0].Exited {
		t.Fatalf("the tab must stay listed after the command ended: %+v", list)
	}
}

func TestRunCommandTimeoutAndCancel(t *testing.T) {
	s, _ := newTestService(t)
	start := time.Now()
	res, err := s.RunCommand(t.Context(), RunOptions{Command: "sleep 30", Timeout: 200 * time.Millisecond})
	if err != nil || !res.TimedOut {
		t.Fatalf("timeout result = %+v, %v", res, err)
	}
	if time.Since(start) > 10*time.Second {
		t.Fatal("a timed out command must be killed promptly")
	}

	ctx, cancel := context.WithCancel(t.Context())
	time.AfterFunc(100*time.Millisecond, cancel)
	res, err = s.RunCommand(ctx, RunOptions{Command: "sleep 30"})
	if !errors.Is(err, context.Canceled) {
		t.Fatalf("cancel result = %+v, %v", res, err)
	}
}
