//go:build !windows

package proc

import (
	"errors"
	"fmt"
	"os/exec"
	"syscall"

	gopty "github.com/aymanbagabas/go-pty"
	"golang.org/x/sys/unix"
)

// sweepAfterExit: background jobs can outlive the shell that started them.
const sweepAfterExit = true

func configure(cmd *exec.Cmd) {
	cmd.SysProcAttr = &syscall.SysProcAttr{Setpgid: true}
}

type tree struct {
	pgid int
	// sid is the session to sweep on kill. Job control moves background jobs into
	// their own process groups and orphans survive their parent, so a group kill misses them.
	sid int
}

// configurePTY does nothing: go-pty makes the child a session leader, so its pid is the group id.
func configurePTY(*gopty.Cmd) {}

func adopt(pid int) (*tree, error) {
	return &tree{pgid: pid}, nil
}

// adoptPTY also covers the whole session, whose id is the pid because go-pty calls Setsid.
func adoptPTY(pid int) (*tree, error) {
	return &tree{pgid: pid, sid: pid}, nil
}

// sessionMembers lists the processes whose session id is sid.
func sessionMembers(sid int) ([]int, error) {
	pids, err := allPids()
	if err != nil {
		return nil, err
	}
	var members []int
	for _, pid := range pids {
		if got, err := unix.Getsid(pid); err == nil && got == sid {
			members = append(members, pid)
		}
	}
	return members, nil
}

// killSession kills the session's processes, repeating to catch ones forked meanwhile.
func (t *tree) killSession() error {
	killed := map[int]bool{}
	for range 5 {
		members, err := sessionMembers(t.sid)
		if err != nil {
			return err
		}
		fresh := false
		for _, pid := range members {
			if killed[pid] {
				continue
			}
			killed[pid] = true
			fresh = true
			if err := syscall.Kill(pid, syscall.SIGKILL); err != nil && !errors.Is(err, syscall.ESRCH) {
				return fmt.Errorf("kill pid %d: %w", pid, err)
			}
		}
		if !fresh {
			return nil
		}
	}
	return nil
}

func (t *tree) kill() error {
	if t.sid != 0 {
		if err := t.killSession(); err != nil {
			return fmt.Errorf("kill session: %w", err)
		}
	}
	err := syscall.Kill(-t.pgid, syscall.SIGKILL)
	// macOS reports EPERM for a group that holds only zombies, which the session sweep leaves behind.
	if err != nil && !errors.Is(err, syscall.ESRCH) && !(t.sid != 0 && errors.Is(err, syscall.EPERM)) {
		return fmt.Errorf("kill process group: %w", err)
	}
	return nil
}

func (t *tree) close() {}
