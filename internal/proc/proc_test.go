package proc

import (
	"bytes"
	"context"
	"errors"
	"os"
	"path/filepath"
	"strconv"
	"testing"
	"time"
)

// TestMain turns the test binary into the child processes the tests need.
func TestMain(m *testing.M) {
	switch os.Getenv("PROC_TEST_ROLE") {
	case "echo":
		_, _ = os.Stdout.WriteString("hello")
		os.Exit(0)
	case "sleep":
		time.Sleep(time.Minute)
		os.Exit(0)
	case "parent":
		runParent()
	}
	os.Exit(m.Run())
}

func runParent() {
	child, err := Start(context.Background(), os.Args[0], nil, Options{Env: []string{"PROC_TEST_ROLE=sleep"}})
	if err != nil {
		os.Exit(3)
	}
	path := os.Getenv("PROC_TEST_PID_FILE")
	if err := os.WriteFile(path+".tmp", []byte(strconv.Itoa(child.Pid())), 0o600); err != nil {
		os.Exit(4)
	}
	if err := os.Rename(path+".tmp", path); err != nil {
		os.Exit(5)
	}
	time.Sleep(time.Minute)
	os.Exit(0)
}

func self(t *testing.T) string {
	t.Helper()
	exe, err := os.Executable()
	if err != nil {
		t.Fatal(err)
	}
	return exe
}

func TestRunCapturesOutput(t *testing.T) {
	var out bytes.Buffer
	err := Run(context.Background(), self(t), nil, Options{Env: []string{"PROC_TEST_ROLE=echo"}, Stdout: &out})
	if err != nil {
		t.Fatal(err)
	}
	if out.String() != "hello" {
		t.Fatalf("output = %q", out.String())
	}
}

func TestTimeoutKillsProcess(t *testing.T) {
	err := Run(context.Background(), self(t), nil, Options{Env: []string{"PROC_TEST_ROLE=sleep"}, Timeout: 100 * time.Millisecond})
	if !errors.Is(err, ErrTimeout) {
		t.Fatalf("err = %v, want ErrTimeout", err)
	}
}

func TestContextCancelKillsProcess(t *testing.T) {
	ctx, cancel := context.WithCancel(context.Background())
	p, err := Start(ctx, self(t), nil, Options{Env: []string{"PROC_TEST_ROLE=sleep"}})
	if err != nil {
		t.Fatal(err)
	}
	cancel()
	select {
	case <-p.done:
	case <-time.After(10 * time.Second):
		t.Fatal("process survived context cancellation")
	}
}

func TestKillTerminatesWholeTree(t *testing.T) {
	pidFile := filepath.Join(t.TempDir(), "pid")
	p, err := Start(context.Background(), self(t), nil, Options{Env: []string{"PROC_TEST_ROLE=parent", "PROC_TEST_PID_FILE=" + pidFile}})
	if err != nil {
		t.Fatal(err)
	}

	var childPid int
	deadline := time.Now().Add(20 * time.Second)
	for childPid == 0 {
		if time.Now().After(deadline) {
			_ = p.Kill()
			t.Fatal("child never reported its pid")
		}
		if data, err := os.ReadFile(pidFile); err == nil {
			childPid, _ = strconv.Atoi(string(data))
		}
		time.Sleep(20 * time.Millisecond)
	}
	if !alive(childPid) {
		t.Fatal("child is not running before the kill")
	}

	if err := p.Kill(); err != nil {
		t.Fatal(err)
	}
	_ = p.Wait()

	deadline = time.Now().Add(10 * time.Second)
	for alive(childPid) {
		if time.Now().After(deadline) {
			t.Fatalf("grandchild %d survived", childPid)
		}
		time.Sleep(20 * time.Millisecond)
	}
}
