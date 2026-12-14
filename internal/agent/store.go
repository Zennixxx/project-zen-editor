package agent

import (
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"time"

	"google.golang.org/genai"

	"github.com/Zennixxx/project-zen-editor/internal/appdata"
)

const (
	storeVersion  = 1
	indexFile     = "index.json"
	allowlistFile = "allowlist.json"
)

// stored is a conversation as saved on disk. History holds the full genai
// contents, thought signatures included, so a conversation can continue.
type stored struct {
	Version  int              `json:"version"`
	ID       string           `json:"id"`
	Title    string           `json:"title"`
	Model    string           `json:"model"`
	Mode     string           `json:"mode"`
	Thinking string           `json:"thinking"`
	Updated  time.Time        `json:"updated"`
	Turns    []Turn           `json:"turns"`
	Edits    []*stagedFile    `json:"edits"`
	History  []*genai.Content `json:"history"`
	// PromptTokens is the size of the first HistoryTokensLen contents as the API counted it.
	PromptTokens     int `json:"promptTokens"`
	HistoryTokensLen int `json:"historyTokensLen"`
}

// store keeps one workspace's conversations in a folder.
type store struct {
	dir string
	mu  sync.Mutex
}

func newStore(dataDir, workspace string) *store {
	if workspace == "" {
		return &store{}
	}
	return &store{dir: filepath.Join(appdata.WorkspaceDir(dataDir, workspace), "agent")}
}

func (s *store) enabled() bool { return s.dir != "" }

func (s *store) convPath(id string) string { return filepath.Join(s.dir, id+".json") }
func (s *store) ckptPath(id string) string { return filepath.Join(s.dir, id+".checkpoints.json") }

func validID(id string) bool {
	return id != "" && !strings.ContainsAny(id, `/\.`) && !strings.ContainsRune(id, 0)
}

func newID() string {
	var b [8]byte
	if _, err := rand.Read(b[:]); err != nil {
		return fmt.Sprintf("%x", time.Now().UnixNano())
	}
	return hex.EncodeToString(b[:])
}

func (s *store) save(c *stored, ckpts []*checkpoint) error {
	if !s.enabled() {
		return nil
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	c.Version = storeVersion
	data, err := json.Marshal(c)
	if err != nil {
		return fmt.Errorf("encode conversation: %w", err)
	}
	if err := appdata.WriteFile(s.convPath(c.ID), data); err != nil {
		return err
	}
	data, err = json.Marshal(ckpts)
	if err != nil {
		return fmt.Errorf("encode checkpoints: %w", err)
	}
	if err := appdata.WriteFile(s.ckptPath(c.ID), data); err != nil {
		return err
	}
	index, _ := s.readIndexLocked()
	summary := ConversationSummary{ID: c.ID, Title: c.Title, Updated: c.Updated.Format(time.RFC3339Nano), Model: c.Model}
	if i := slices.IndexFunc(index, func(x ConversationSummary) bool { return x.ID == c.ID }); i >= 0 {
		index[i] = summary
	} else {
		index = append(index, summary)
	}
	return s.writeIndexLocked(index)
}

func (s *store) load(id string) (*stored, []*checkpoint, error) {
	if !s.enabled() || !validID(id) {
		return nil, nil, fmt.Errorf("conversation %q not found", id)
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	data, err := os.ReadFile(s.convPath(id))
	if errors.Is(err, fs.ErrNotExist) {
		return nil, nil, fmt.Errorf("conversation %q not found", id)
	}
	if err != nil {
		return nil, nil, fmt.Errorf("read conversation: %w", err)
	}
	var c stored
	if err := json.Unmarshal(data, &c); err != nil {
		return nil, nil, fmt.Errorf("parse conversation %s: %w", id, err)
	}
	var ckpts []*checkpoint
	if data, err := os.ReadFile(s.ckptPath(id)); err == nil {
		if err := json.Unmarshal(data, &ckpts); err != nil {
			return nil, nil, fmt.Errorf("parse checkpoints %s: %w", id, err)
		}
	}
	return &c, ckpts, nil
}

func (s *store) delete(id string) error {
	if !s.enabled() || !validID(id) {
		return nil
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	for _, path := range []string{s.convPath(id), s.ckptPath(id)} {
		if err := os.Remove(path); err != nil && !errors.Is(err, fs.ErrNotExist) {
			return fmt.Errorf("delete conversation: %w", err)
		}
	}
	index, _ := s.readIndexLocked()
	index = slices.DeleteFunc(index, func(x ConversationSummary) bool { return x.ID == id })
	return s.writeIndexLocked(index)
}

// list returns the conversations, newest first.
func (s *store) list() ([]ConversationSummary, error) {
	if !s.enabled() {
		return []ConversationSummary{}, nil
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	index, err := s.readIndexLocked()
	if err != nil {
		index = s.rebuildIndexLocked()
	}
	slices.SortStableFunc(index, func(a, b ConversationSummary) int { return parseTime(b.Updated).Compare(parseTime(a.Updated)) })
	return index, nil
}

func (s *store) readIndexLocked() ([]ConversationSummary, error) {
	data, err := os.ReadFile(filepath.Join(s.dir, indexFile))
	if err != nil {
		return nil, err
	}
	var index []ConversationSummary
	if err := json.Unmarshal(data, &index); err != nil {
		return nil, err
	}
	return index, nil
}

func (s *store) writeIndexLocked(index []ConversationSummary) error {
	data, err := json.Marshal(index)
	if err != nil {
		return fmt.Errorf("encode index: %w", err)
	}
	return appdata.WriteFile(filepath.Join(s.dir, indexFile), data)
}

// rebuildIndexLocked scans the conversation files when the index is missing or damaged.
func (s *store) rebuildIndexLocked() []ConversationSummary {
	index := []ConversationSummary{}
	items, err := os.ReadDir(s.dir)
	if err != nil {
		return index
	}
	for _, item := range items {
		name := item.Name()
		if strings.HasSuffix(name, ".checkpoints.json") || name == indexFile || name == allowlistFile || !strings.HasSuffix(name, ".json") {
			continue
		}
		data, err := os.ReadFile(filepath.Join(s.dir, name))
		if err != nil {
			continue
		}
		var c stored
		if json.Unmarshal(data, &c) != nil || c.ID == "" {
			continue
		}
		index = append(index, ConversationSummary{ID: c.ID, Title: c.Title, Updated: c.Updated.Format(time.RFC3339Nano), Model: c.Model})
	}
	_ = s.writeIndexLocked(index)
	return index
}

func (s *store) loadAllowlist() []string {
	if !s.enabled() {
		return nil
	}
	data, err := os.ReadFile(filepath.Join(s.dir, allowlistFile))
	if err != nil {
		return nil
	}
	var list []string
	_ = json.Unmarshal(data, &list)
	return list
}

func (s *store) saveAllowlist(list []string) error {
	if !s.enabled() {
		return nil
	}
	data, err := json.Marshal(list)
	if err != nil {
		return fmt.Errorf("encode allowlist: %w", err)
	}
	return appdata.WriteFile(filepath.Join(s.dir, allowlistFile), data)
}

func parseTime(s string) time.Time {
	t, _ := time.Parse(time.RFC3339Nano, s)
	return t
}
