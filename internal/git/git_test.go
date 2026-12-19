package git

import (
	"os"
	"path/filepath"
	"slices"
	"sync"
	"testing"
	"time"

	"golang.org/x/text/encoding/charmap"

	"github.com/Zennixxx/project-zen-editor/internal/events"
)

type recorder struct {
	mu     sync.Mutex
	states []State
	wake   chan struct{}
}

func (r *recorder) emit(name string, data ...any) {
	if name != events.GitChanged {
		return
	}
	r.mu.Lock()
	r.states = append(r.states, data[0].(State))
	r.mu.Unlock()
	select {
	case r.wake <- struct{}{}:
	default:
	}
}

func (r *recorder) count() int {
	r.mu.Lock()
	defer r.mu.Unlock()
	return len(r.states)
}

func (r *recorder) all() []State {
	r.mu.Lock()
	defer r.mu.Unlock()
	return slices.Clone(r.states)
}

func newService(t *testing.T, root string) (*Service, *recorder) {
	t.Helper()
	rec := &recorder{wake: make(chan struct{}, 16)}
	s := New(root, func(paths []string) error {
		for _, p := range paths {
			if err := os.RemoveAll(p); err != nil {
				return err
			}
		}
		return nil
	})
	s.emit = rec.emit
	t.Cleanup(func() { _ = s.ServiceShutdown() })
	return s, rec
}

// cleanTempDir clears read-only bits on Windows so t.TempDir() RemoveAll succeeds.
func cleanTempDir(t *testing.T, dir string) {
	t.Helper()
	t.Cleanup(func() {
		_ = filepath.WalkDir(dir, func(path string, d os.DirEntry, err error) error {
			if err != nil {
				return nil
			}
			if d.IsDir() {
				_ = os.Chmod(path, 0o755)
			} else {
				_ = os.Chmod(path, 0o666)
			}
			return nil
		})
	})
}

// newRepo creates a repository with a local identity in a temporary folder.
func newRepo(t *testing.T) string {
	t.Helper()
	dir, err := filepath.EvalSymlinks(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	cleanTempDir(t, dir)
	if _, ok := (&Service{}).gitVersion(); !ok {
		t.Skip("git is not installed")
	}
	git(t, dir, "init", "-q")
	git(t, dir, "symbolic-ref", "HEAD", "refs/heads/main")
	git(t, dir, "config", "user.name", "Тест Тестов")
	git(t, dir, "config", "user.email", "test@example.com")
	git(t, dir, "config", "core.autocrlf", "false")
	git(t, dir, "config", "commit.gpgsign", "false")
	return dir
}

func git(t *testing.T, dir string, args ...string) string {
	t.Helper()
	out, err := run(invocation{dir: dir, timeout: queryTimeout}, args...)
	if err != nil {
		t.Fatal(err)
	}
	return string(out)
}

func writeFile(t *testing.T, dir, rel, content string) string {
	t.Helper()
	path := filepath.Join(dir, filepath.FromSlash(rel))
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, []byte(content), 0o644); err != nil {
		t.Fatal(err)
	}
	return path
}

func changesOf(t *testing.T, s *Service) map[string]string {
	t.Helper()
	state, err := s.Refresh()
	if err != nil {
		t.Fatal(err)
	}
	out := map[string]string{}
	for _, c := range state.Changes {
		out[c.Group+":"+c.Rel] = c.Status
	}
	return out
}

func wantChanges(t *testing.T, s *Service, want map[string]string) {
	t.Helper()
	got := changesOf(t, s)
	if len(got) != len(want) {
		t.Fatalf("changes = %v, want %v", got, want)
	}
	for key, status := range want {
		if got[key] != status {
			t.Fatalf("changes = %v, want %v", got, want)
		}
	}
}

func TestStatusStageCommitWithCyrillicPaths(t *testing.T) {
	dir := newRepo(t)
	s, _ := newService(t, dir)

	state, err := s.Status()
	if err != nil {
		t.Fatal(err)
	}
	if !state.Available || !state.IsRepo || state.Root != dir || state.Branch != "main" || state.Head != "" {
		t.Fatalf("empty repo state = %+v", state)
	}

	a := writeFile(t, dir, "файл один.txt", "привет\n")
	writeFile(t, dir, "папка/документ.txt", "мир\n")
	wantChanges(t, s, map[string]string{"untracked:файл один.txt": "?", "untracked:папка/документ.txt": "?"})

	if err := s.Stage([]string{a}); err != nil {
		t.Fatal(err)
	}
	wantChanges(t, s, map[string]string{"staged:файл один.txt": "A", "untracked:папка/документ.txt": "?"})

	writeFile(t, dir, "файл один.txt", "привет, мир\n")
	wantChanges(t, s, map[string]string{"staged:файл один.txt": "A", "unstaged:файл один.txt": "M", "untracked:папка/документ.txt": "?"})

	if err := s.Unstage([]string{a}); err != nil {
		t.Fatal(err)
	}
	wantChanges(t, s, map[string]string{"untracked:файл один.txt": "?", "untracked:папка/документ.txt": "?"})

	if err := s.StageAll(); err != nil {
		t.Fatal(err)
	}
	if err := s.UnstageAll(); err != nil {
		t.Fatal(err)
	}
	if err := s.StageAll(); err != nil {
		t.Fatal(err)
	}
	if err := s.Commit("  ", false); err == nil {
		t.Fatal("empty message accepted")
	}
	if err := s.Commit("Первый коммит\n\nОписание изменений", false); err != nil {
		t.Fatal(err)
	}
	wantChanges(t, s, map[string]string{})
	msg, err := s.LastCommitMessage()
	if err != nil || msg != "Первый коммит\n\nОписание изменений" {
		t.Fatalf("last message = %q, %v", msg, err)
	}
	if state, _ = s.Status(); state.Head == "" {
		t.Fatal("head is empty after a commit")
	}

	writeFile(t, dir, "файл один.txt", "третья версия\n")
	if err := s.Commit("nothing staged", false); err == nil {
		t.Fatal("commit without staged changes succeeded")
	}
	if err := s.StageAll(); err != nil {
		t.Fatal(err)
	}
	if err := s.Commit("Исправленное сообщение", true); err != nil {
		t.Fatal(err)
	}
	if got := git(t, dir, "rev-list", "--count", "HEAD"); got != "1\n" {
		t.Fatalf("commits after amend = %q", got)
	}
	if msg, _ = s.LastCommitMessage(); msg != "Исправленное сообщение" {
		t.Fatalf("amended message = %q", msg)
	}
	writeFile(t, dir, "ещё.txt", "x")
	if err := s.StageAll(); err != nil {
		t.Fatal(err)
	}
	if err := s.Commit("", true); err != nil {
		t.Fatal(err)
	}
	if msg, _ = s.LastCommitMessage(); msg != "Исправленное сообщение" {
		t.Fatalf("message after --no-edit = %q", msg)
	}
}

func TestRenameAndWorkspaceInSubfolder(t *testing.T) {
	dir := newRepo(t)
	writeFile(t, dir, "папка/старое имя.txt", "содержимое файла, достаточно длинное для поиска переименования\n")
	git(t, dir, "add", "-A")
	git(t, dir, "commit", "-q", "-m", "init")
	git(t, dir, "mv", "папка/старое имя.txt", "папка/новое имя.txt")

	s, _ := newService(t, filepath.Join(dir, "папка"))
	state, err := s.Status()
	if err != nil {
		t.Fatal(err)
	}
	if state.Root != dir {
		t.Fatalf("root = %q, want %q", state.Root, dir)
	}
	if len(state.Changes) != 1 {
		t.Fatalf("changes = %+v", state.Changes)
	}
	c := state.Changes[0]
	if c.Status != "R" || c.Rel != "папка/новое имя.txt" || c.OrigRel != "папка/старое имя.txt" || c.Group != "staged" {
		t.Fatalf("rename = %+v", c)
	}
	if c.Path != filepath.Join(dir, "папка", "новое имя.txt") {
		t.Fatalf("path = %q", c.Path)
	}
}

func TestBranches(t *testing.T) {
	dir := newRepo(t)
	s, _ := newService(t, dir)
	writeFile(t, dir, "a.txt", "1")
	if err := s.StageAll(); err != nil {
		t.Fatal(err)
	}
	if err := s.Commit("главная", false); err != nil {
		t.Fatal(err)
	}

	if err := s.CreateBranch("функция/один", true); err != nil {
		t.Fatal(err)
	}
	if err := s.CreateBranch("запасная", false); err != nil {
		t.Fatal(err)
	}
	if err := s.CreateBranch("-bad", false); err == nil {
		t.Fatal("option-like branch name accepted")
	}
	state, _ := s.Status()
	if state.Branch != "функция/один" {
		t.Fatalf("branch = %q", state.Branch)
	}
	branches, err := s.Branches()
	if err != nil {
		t.Fatal(err)
	}
	var names []string
	for _, b := range branches {
		names = append(names, b.Name)
		if b.Current != (b.Name == "функция/один") || b.Remote || b.Subject != "главная" || b.Head == "" {
			t.Fatalf("branch = %+v", b)
		}
	}
	if !slices.Equal(names, []string{"main", "запасная", "функция/один"}) {
		t.Fatalf("names = %v", names)
	}
	if err := s.Checkout("main"); err != nil {
		t.Fatal(err)
	}
	if state, _ = s.Status(); state.Branch != "main" {
		t.Fatalf("branch after checkout = %q", state.Branch)
	}
	if err := s.Checkout("нет такой"); err == nil {
		t.Fatal("checkout of a missing branch succeeded")
	}
}

func TestRemoteBranchesPushPullFetch(t *testing.T) {
	dir := newRepo(t)
	remote, err := filepath.EvalSymlinks(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	cleanTempDir(t, remote)
	git(t, remote, "init", "-q", "--bare")
	git(t, dir, "remote", "add", "origin", remote)

	s, rec := newService(t, dir)
	writeFile(t, dir, "a.txt", "1")
	if err := s.StageAll(); err != nil {
		t.Fatal(err)
	}
	if err := s.Commit("один", false); err != nil {
		t.Fatal(err)
	}
	if err := s.Push(); err != nil {
		t.Fatal(err)
	}
	state, _ := s.Status()
	if state.Upstream != "origin/main" || state.Ahead != 0 || state.Behind != 0 || state.Syncing != "" {
		t.Fatalf("after push = %+v", state)
	}
	var sawSyncing bool
	for _, st := range rec.all() {
		sawSyncing = sawSyncing || st.Syncing == "push"
	}
	if !sawSyncing {
		t.Fatal("no event with syncing=push")
	}

	writeFile(t, dir, "b.txt", "2")
	if err := s.StageAll(); err != nil {
		t.Fatal(err)
	}
	if err := s.Commit("два", false); err != nil {
		t.Fatal(err)
	}
	if state, _ = s.Status(); state.Ahead != 1 {
		t.Fatalf("ahead = %d", state.Ahead)
	}

	otherParent := t.TempDir()
	cleanTempDir(t, otherParent)
	other := filepath.Join(otherParent, "clone")
	git(t, filepath.Dir(other), "clone", "-q", remote, other)
	git(t, other, "config", "user.name", "Другой")
	git(t, other, "config", "user.email", "other@example.com")
	git(t, other, "switch", "-q", "-c", "удалённая")
	writeFile(t, other, "c.txt", "3")
	git(t, other, "add", "-A")
	git(t, other, "commit", "-q", "-m", "три")
	git(t, other, "push", "-q", "origin", "удалённая")

	if err := s.Fetch(); err != nil {
		t.Fatal(err)
	}
	branches, err := s.Branches()
	if err != nil {
		t.Fatal(err)
	}
	var remotes []string
	for _, b := range branches {
		if b.Remote {
			remotes = append(remotes, b.Name)
		}
		if b.Name == "origin" || b.Name == "origin/HEAD" {
			t.Fatalf("unexpected branch %q", b.Name)
		}
	}
	slices.Sort(remotes)
	if !slices.Equal(remotes, []string{"origin/main", "origin/удалённая"}) {
		t.Fatalf("remote branches = %v", remotes)
	}
	if err := s.Checkout("origin/удалённая"); err != nil {
		t.Fatal(err)
	}
	state, _ = s.Status()
	if state.Branch != "удалённая" || state.Upstream != "origin/удалённая" {
		t.Fatalf("tracking checkout = %+v", state)
	}
	if err := s.Checkout("origin/удалённая"); err != nil {
		t.Fatalf("checkout again: %v", err)
	}

	git(t, other, "switch", "-q", "main")
	git(t, other, "pull", "-q")
	writeFile(t, other, "a.txt", "конфликт из другого места")
	git(t, other, "commit", "-q", "-am", "другой")
	git(t, other, "push", "-q", "origin", "main")
	if err := s.Checkout("main"); err != nil {
		t.Fatal(err)
	}
	writeFile(t, dir, "a.txt", "локальный конфликт")
	git(t, dir, "commit", "-q", "-am", "локальный")
	err = s.Pull()
	if err == nil {
		t.Fatal("pull of a diverged branch succeeded")
	}
	if len(err.Error()) < 10 {
		t.Fatalf("pull error has no git output: %q", err)
	}
}

func TestShow(t *testing.T) {
	dir := newRepo(t)
	s, _ := newService(t, dir)
	text := "строка 1\r\nстрока 2\r\n"
	cp1251, err := charmap.Windows1251.NewEncoder().String("Привет, мир\n")
	if err != nil {
		t.Fatal(err)
	}
	utf16 := "\xff\xfe" + "\x1f\x04\x40\x04\x38\x04\x32\x04\x35\x04\x42\x04"
	committed := writeFile(t, dir, "файл.txt", text)
	writeFile(t, dir, "win1251.txt", cp1251)
	writeFile(t, dir, "utf16.txt", utf16)
	writeFile(t, dir, "бинарный.bin", "ab\x00cd")
	if err := s.StageAll(); err != nil {
		t.Fatal(err)
	}
	if err := s.Commit("c", false); err != nil {
		t.Fatal(err)
	}

	got, err := s.Show(committed, "HEAD")
	if err != nil || !got.Exists || got.Binary || got.Text != text {
		t.Fatalf("HEAD = %+v, %v", got, err)
	}
	for name, want := range map[string]string{"win1251.txt": "Привет, мир\n", "utf16.txt": "Привет"} {
		got, err = s.Show(filepath.Join(dir, name), "HEAD")
		if err != nil || got.Binary || got.Text != want {
			t.Fatalf("%s = %+v, %v", name, got, err)
		}
	}
	if got, err = s.Show(filepath.Join(dir, "бинарный.bin"), "HEAD"); err != nil || !got.Exists || !got.Binary {
		t.Fatalf("binary = %+v, %v", got, err)
	}

	writeFile(t, dir, "файл.txt", "новое\n")
	if got, _ = s.Show(committed, "INDEX"); got.Text != text {
		t.Fatalf("INDEX before staging = %q", got.Text)
	}
	if err := s.Stage([]string{committed}); err != nil {
		t.Fatal(err)
	}
	if got, _ = s.Show(committed, "INDEX"); got.Text != "новое\n" {
		t.Fatalf("INDEX after staging = %q", got.Text)
	}
	if got, _ = s.Show(committed, "HEAD"); got.Text != text {
		t.Fatalf("HEAD after staging = %q", got.Text)
	}

	fresh := writeFile(t, dir, "новый.txt", "x")
	for _, rev := range []string{"HEAD", "INDEX"} {
		if got, err = s.Show(fresh, rev); err != nil || got.Exists {
			t.Fatalf("untracked at %s = %+v, %v", rev, got, err)
		}
	}
	if _, err = s.Show(committed, "nope"); err == nil {
		t.Fatal("unknown revision accepted")
	}
	if _, err = s.Show(filepath.Join(filepath.Dir(dir), "outside.txt"), "HEAD"); err == nil {
		t.Fatal("path outside the repository accepted")
	}
}

func TestShowBeforeFirstCommit(t *testing.T) {
	dir := newRepo(t)
	s, _ := newService(t, dir)
	path := writeFile(t, dir, "a.txt", "x")
	if got, err := s.Show(path, "HEAD"); err != nil || got.Exists {
		t.Fatalf("HEAD = %+v, %v", got, err)
	}
	if msg, err := s.LastCommitMessage(); err != nil || msg != "" {
		t.Fatalf("message = %q, %v", msg, err)
	}
}

func TestDiscard(t *testing.T) {
	dir := newRepo(t)
	s, _ := newService(t, dir)
	tracked := writeFile(t, dir, "папка/отслеживаемый.txt", "оригинал\n")
	deleted := writeFile(t, dir, "удалённый.txt", "был\n")
	if err := s.StageAll(); err != nil {
		t.Fatal(err)
	}
	if err := s.Commit("c", false); err != nil {
		t.Fatal(err)
	}

	writeFile(t, dir, "папка/отслеживаемый.txt", "изменён\n")
	if err := os.Remove(deleted); err != nil {
		t.Fatal(err)
	}
	untracked := writeFile(t, dir, "неотслеживаемый.txt", "новый\n")
	intent := writeFile(t, dir, "намерение.txt", "ita\n")
	git(t, dir, "add", "-N", "намерение.txt")
	staged := writeFile(t, dir, "подготовленный.txt", "s\n")
	git(t, dir, "add", "подготовленный.txt")

	if err := s.Discard([]string{tracked, deleted, untracked, intent, staged}); err != nil {
		t.Fatal(err)
	}
	if data, _ := os.ReadFile(tracked); string(data) != "оригинал\n" {
		t.Fatalf("tracked = %q", data)
	}
	if _, err := os.Stat(deleted); err != nil {
		t.Fatalf("deleted file not restored: %v", err)
	}
	for _, gone := range []string{untracked, intent} {
		if _, err := os.Stat(gone); !os.IsNotExist(err) {
			t.Fatalf("%s still exists: %v", gone, err)
		}
	}
	wantChanges(t, s, map[string]string{"staged:подготовленный.txt": "A"})
	if _, err := os.Stat(staged); err != nil {
		t.Fatal("staged file was touched")
	}
	if err := s.Discard([]string{filepath.Join(filepath.Dir(dir), "x")}); err == nil {
		t.Fatal("path outside the repository accepted")
	}
}

func TestNotARepoAndInit(t *testing.T) {
	dir, err := filepath.EvalSymlinks(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	cleanTempDir(t, dir)
	if _, ok := (&Service{}).gitVersion(); !ok {
		t.Skip("git is not installed")
	}
	s, rec := newService(t, dir)
	state, err := s.Status()
	if err != nil {
		t.Fatal(err)
	}
	if !state.Available || state.Version == "" || state.IsRepo || state.Changes == nil {
		t.Fatalf("state = %+v", state)
	}
	if err := s.Stage([]string{filepath.Join(dir, "a")}); err == nil {
		t.Fatal("stage outside a repository succeeded")
	}
	if err := s.Init(); err != nil {
		t.Fatal(err)
	}
	if state, _ = s.Status(); !state.IsRepo || state.Root != dir {
		t.Fatalf("after init = %+v", state)
	}
	if rec.count() < 2 {
		t.Fatalf("events = %d", rec.count())
	}

	empty, _ := newService(t, "")
	if state, err = empty.Status(); err != nil || state.IsRepo || !state.Available {
		t.Fatalf("no workspace = %+v, %v", state, err)
	}
}

func TestEmitsOnlyWhenStateDiffers(t *testing.T) {
	dir := newRepo(t)
	s, rec := newService(t, dir)
	if _, err := s.Refresh(); err != nil {
		t.Fatal(err)
	}
	n := rec.count()
	if n != 1 {
		t.Fatalf("first refresh emitted %d events", n)
	}
	if _, err := s.Refresh(); err != nil {
		t.Fatal(err)
	}
	if rec.count() != n {
		t.Fatal("unchanged state was emitted again")
	}
	writeFile(t, dir, "a.txt", "x")
	if _, err := s.Refresh(); err != nil {
		t.Fatal(err)
	}
	if rec.count() != n+1 {
		t.Fatalf("events = %d, want %d", rec.count(), n+1)
	}
}

func waitFor(t *testing.T, rec *recorder, cond func(State) bool) {
	t.Helper()
	deadline := time.After(10 * time.Second)
	for {
		for _, st := range rec.all() {
			if cond(st) {
				return
			}
		}
		select {
		case <-rec.wake:
		case <-deadline:
			t.Fatalf("condition not met; events: %+v", rec.all())
		}
	}
}

func TestIndexChangesFromOutsideRefreshTheState(t *testing.T) {
	dir := newRepo(t)
	s, rec := newService(t, dir)
	if _, err := s.Refresh(); err != nil {
		t.Fatal(err)
	}
	writeFile(t, dir, "внешний.txt", "x")
	git(t, dir, "add", "внешний.txt")
	waitFor(t, rec, func(st State) bool {
		return len(st.Changes) == 1 && st.Changes[0].Group == "staged"
	})
	git(t, dir, "commit", "-q", "-m", "внешний коммит")
	waitFor(t, rec, func(st State) bool { return len(st.Changes) == 0 && st.Head != "" })
	git(t, dir, "switch", "-q", "-c", "ветка")
	waitFor(t, rec, func(st State) bool { return st.Branch == "ветка" })
}

func TestSetRootSwitchesRepository(t *testing.T) {
	first := newRepo(t)
	second := newRepo(t)
	writeFile(t, second, "b.txt", "x")
	s, rec := newService(t, first)
	if _, err := s.Refresh(); err != nil {
		t.Fatal(err)
	}
	s.SetRoot(second)
	waitFor(t, rec, func(st State) bool { return st.Root == second && len(st.Changes) == 1 })
	if state, _ := s.Status(); state.Root != second {
		t.Fatalf("state root = %q", state.Root)
	}
}
