package git

import (
	"bytes"
	"errors"
	"fmt"
	"slices"
	"strings"

	"github.com/Zennixxx/project-zen-editor/internal/fs"
)

// Stage adds files to the index.
func (s *Service) Stage(paths []string) error {
	return s.mutate(func(state State) error {
		list, err := rels(state.Root, paths)
		if err != nil || len(list) == 0 {
			return err
		}
		return write(state.Root, pathspecInput(list), "add", "-A", "--pathspec-from-file=-", "--pathspec-file-nul")
	})
}

// StageAll adds every change to the index.
func (s *Service) StageAll() error {
	return s.mutate(func(state State) error {
		return write(state.Root, "", "add", "-A")
	})
}

// Unstage removes files from the index and keeps their changes in the working tree.
func (s *Service) Unstage(paths []string) error {
	return s.mutate(func(state State) error {
		list, err := rels(state.Root, paths)
		if err != nil || len(list) == 0 {
			return err
		}
		return write(state.Root, pathspecInput(list), "reset", "-q", "--pathspec-from-file=-", "--pathspec-file-nul")
	})
}

// UnstageAll empties the index.
func (s *Service) UnstageAll() error {
	return s.mutate(func(state State) error {
		return write(state.Root, "", "reset", "-q")
	})
}

// Discard throws away working tree changes: tracked files go back to their
// indexed content, untracked ones to the Recycle Bin. Staged changes stay.
func (s *Service) Discard(paths []string) error {
	return s.mutate(func(state State) error {
		list, err := rels(state.Root, paths)
		if err != nil {
			return err
		}
		fresh, err := s.refresh()
		if err != nil {
			return err
		}
		var restore, intent, trash []string
		for _, change := range fresh.Changes {
			if !slices.Contains(list, change.Rel) {
				continue
			}
			switch {
			case change.Group == "untracked":
				trash = append(trash, change.Path)
			case change.Group == "conflict":
				return fmt.Errorf("%s has merge conflicts", change.Rel)
			case change.Group == "unstaged" && change.Status == "A":
				// An intent-to-add file has no indexed content to go back to.
				intent = append(intent, change.Rel)
				trash = append(trash, change.Path)
			case change.Group == "unstaged":
				restore = append(restore, change.Rel)
			}
		}
		if len(restore) > 0 {
			if err := write(state.Root, pathspecInput(restore), "restore", "--worktree", "--pathspec-from-file=-", "--pathspec-file-nul"); err != nil {
				return err
			}
		}
		if len(intent) > 0 {
			if err := write(state.Root, pathspecInput(intent), "reset", "-q", "--pathspec-from-file=-", "--pathspec-file-nul"); err != nil {
				return err
			}
		}
		if len(trash) > 0 {
			if err := s.trash(trash); err != nil {
				return fmt.Errorf("discard: %w", err)
			}
		}
		return nil
	})
}

// Commit records the index. With amend it replaces the last commit; an empty
// message then keeps the old one.
func (s *Service) Commit(message string, amend bool) error {
	message = strings.TrimSpace(message)
	if message == "" && !amend {
		return errors.New("commit message is empty")
	}
	return s.mutate(func(state State) error {
		args := []string{"commit"}
		if amend {
			args = append(args, "--amend")
		}
		if message == "" {
			return write(state.Root, "", append(args, "--no-edit")...)
		}
		return write(state.Root, message, append(args, "-F", "-")...)
	})
}

// LastCommitMessage returns the message of HEAD, for prefilling an amend.
func (s *Service) LastCommitMessage() (string, error) {
	state, err := s.repo()
	if err != nil {
		return "", err
	}
	if state.Head == "" {
		return "", nil
	}
	out, err := query(state.Root, "log", "-1", "--format=%B")
	if err != nil {
		return "", err
	}
	return strings.TrimRight(string(out), " \t\r\n"), nil
}

// Branches lists local branches first, then remote ones.
func (s *Service) Branches() ([]Branch, error) {
	state, err := s.repo()
	if err != nil {
		return nil, err
	}
	return listBranches(state)
}

const branchFormat = "%(refname)%1f%(HEAD)%1f%(upstream:short)%1f%(objectname:short)%1f%(contents:subject)"

func listBranches(state State) ([]Branch, error) {
	out, err := query(state.Root, "for-each-ref", "--format="+branchFormat, "refs/heads", "refs/remotes")
	if err != nil {
		return nil, err
	}
	branches := []Branch{}
	for line := range strings.SplitSeq(string(out), "\n") {
		fields := strings.Split(line, "\x1f")
		if len(fields) < 5 {
			continue
		}
		branch := Branch{Current: fields[1] == "*", Upstream: fields[2], Head: fields[3], Subject: fields[4]}
		switch {
		case strings.HasPrefix(fields[0], "refs/heads/"):
			branch.Name = strings.TrimPrefix(fields[0], "refs/heads/")
		case strings.HasPrefix(fields[0], "refs/remotes/") && !strings.HasSuffix(fields[0], "/HEAD"):
			branch.Name = strings.TrimPrefix(fields[0], "refs/remotes/")
			branch.Remote = true
		default:
			continue
		}
		branches = append(branches, branch)
	}
	// A branch that has no commit yet is not a ref, but it is the current one.
	if state.Branch != "" && !slices.ContainsFunc(branches, func(b Branch) bool { return b.Current }) {
		branches = append([]Branch{{Name: state.Branch, Current: true}}, branches...)
	}
	return branches, nil
}

// Checkout switches to a branch. A remote branch gets a tracking local branch.
func (s *Service) Checkout(name string) error {
	if strings.HasPrefix(name, "-") || strings.TrimSpace(name) == "" {
		return fmt.Errorf("invalid branch name %q", name)
	}
	return s.mutate(func(state State) error {
		branches, err := listBranches(state)
		if err != nil {
			return err
		}
		isLocal := func(n string) bool {
			return slices.ContainsFunc(branches, func(b Branch) bool { return !b.Remote && b.Name == n })
		}
		if !isLocal(name) && slices.ContainsFunc(branches, func(b Branch) bool { return b.Remote && b.Name == name }) {
			_, local, _ := strings.Cut(name, "/")
			if !isLocal(local) {
				return write(state.Root, "", "switch", "--track", name)
			}
			name = local
		}
		return write(state.Root, "", "switch", name)
	})
}

// CreateBranch makes a branch at HEAD and optionally switches to it.
func (s *Service) CreateBranch(name string, checkout bool) error {
	name = strings.TrimSpace(name)
	if name == "" || strings.HasPrefix(name, "-") {
		return fmt.Errorf("invalid branch name %q", name)
	}
	return s.mutate(func(state State) error {
		if checkout {
			return write(state.Root, "", "switch", "-c", name)
		}
		return write(state.Root, "", "branch", name)
	})
}

// Push uploads the current branch, creating its upstream on origin when it has none.
func (s *Service) Push() error {
	return s.sync("push", func(state State) ([]string, error) {
		if state.Branch == "" {
			return nil, errors.New("cannot push a detached HEAD")
		}
		if state.Upstream == "" {
			return []string{"push", "-u", "origin", state.Branch}, nil
		}
		return []string{"push"}, nil
	})
}

// Pull fetches and merges the upstream.
func (s *Service) Pull() error {
	return s.sync("pull", func(State) ([]string, error) { return []string{"pull"}, nil })
}

// Fetch downloads new commits without touching the working tree.
func (s *Service) Fetch() error {
	return s.sync("fetch", func(State) ([]string, error) { return []string{"fetch"}, nil })
}

func (s *Service) sync(kind string, command func(State) ([]string, error)) error {
	if kind == "pull" {
		s.writeMu.Lock()
		defer s.writeMu.Unlock()
	}
	state, err := s.refresh()
	if err != nil {
		return err
	}
	if err := requireRepo(state); err != nil {
		return err
	}
	args, err := command(state)
	if err != nil {
		return err
	}

	s.mu.Lock()
	if s.syncing != "" {
		s.mu.Unlock()
		return fmt.Errorf("%s is already running", s.syncing)
	}
	gen := s.gen
	s.syncing = kind
	s.announceLocked()
	s.mu.Unlock()

	_, runErr := run(invocation{dir: state.Root, timeout: syncTimeout}, args...)

	s.mu.Lock()
	if gen == s.gen {
		s.syncing = ""
		s.announceLocked()
	}
	s.mu.Unlock()
	if _, err := s.refresh(); err != nil && runErr == nil {
		return err
	}
	return runErr
}

// Init creates a repository in the workspace folder.
func (s *Service) Init() error {
	s.writeMu.Lock()
	defer s.writeMu.Unlock()
	s.mu.Lock()
	root := s.root
	s.mu.Unlock()
	if root == "" {
		return errors.New("no folder is open")
	}
	if _, ok := s.gitVersion(); !ok {
		return errors.New("git is not installed")
	}
	if err := write(root, "", "init"); err != nil {
		return err
	}
	_, err := s.refresh()
	return err
}

// Show returns a file as it is in HEAD or in the index.
func (s *Service) Show(path string, rev string) (FileVersion, error) {
	state, err := s.repo()
	if err != nil {
		return FileVersion{}, err
	}
	list, err := rels(state.Root, []string{path})
	if err != nil {
		return FileVersion{}, err
	}
	var spec string
	switch rev {
	case "HEAD":
		spec = "HEAD:" + list[0]
	case "INDEX":
		spec = ":" + list[0]
	default:
		return FileVersion{}, fmt.Errorf("unknown revision %q", rev)
	}
	data, err := query(state.Root, "show", spec)
	if err != nil {
		// A missing file is an answer, not a failure.
		if _, probe := query(state.Root, "rev-parse", "--verify", "--quiet", spec); probe != nil {
			return FileVersion{}, nil
		}
		return FileVersion{}, err
	}
	version := FileVersion{Exists: true}
	encoding, ok := fs.Detect(data)
	if !ok {
		// Without a BOM, legacy 8-bit text looks like invalid UTF-8; a NUL byte means binary.
		if bytes.IndexByte(data[:min(len(data), 8000)], 0) >= 0 || encoding != fs.UTF8 {
			version.Binary = true
			return version, nil
		}
		encoding = fs.Windows1251
	}
	if version.Text, err = fs.Decode(data, encoding); err != nil {
		return FileVersion{}, fmt.Errorf("show: %w", err)
	}
	return version, nil
}
