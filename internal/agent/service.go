// Package agent runs the Gemini coding agent: the model loop, its tools, staged edits and saved conversations.
package agent

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"slices"
	"sort"
	"strings"
	"sync"
	"time"

	"github.com/wailsapp/wails/v3/pkg/application"
	"google.golang.org/genai"

	"github.com/Zennixxx/project-zen-editor/internal/events"
	"github.com/Zennixxx/project-zen-editor/internal/search"
	"github.com/Zennixxx/project-zen-editor/internal/terminal"
)

const modelsTTL = 5 * time.Minute

func init() {
	application.RegisterEvent[AgentEvent](events.AgentEvent)
	application.RegisterEvent[application.Void](events.AgentConversations)
}

// Service is bound to the frontend.
type Service struct {
	// emit sends an event to every window; tests replace it.
	emit      func(name string, data ...any)
	keys      keyStore
	newClient func(ctx context.Context, apiKey string) (modelClient, error)
	settings  settingsReader
	runner    commandRunner
	shellName func() string
	caps      *capabilityMap
	rg        func() (string, error)
	dataDir   string
	// retryBase is the first delay of the 429/503 backoff.
	retryBase time.Duration
	now       func() time.Time

	mu         sync.Mutex
	root       string
	store      *store
	convos     map[string]*convo
	allowlist  []string
	apiKey     string
	client     modelClient
	models     []Model
	modelsAt   time.Time
	modelLimit map[string]int
}

// New creates the service. dataDir is the app data directory and root the open workspace, which may be empty.
func New(dataDir, root string, config settingsReader, terminals *terminal.Service) *Service {
	s := &Service{
		emit:       func(name string, data ...any) { application.Get().Event.Emit(name, data...) },
		keys:       osKeyring{},
		newClient:  newGemini,
		settings:   config,
		runner:     terminalRunner{terminals},
		shellName:  terminalShellName(terminals),
		caps:       defaultCapabilities(),
		rg:         search.Binary,
		dataDir:    dataDir,
		retryBase:  time.Second,
		now:        time.Now,
		convos:     map[string]*convo{},
		modelLimit: map[string]int{},
	}
	s.setRootLocked(root)
	return s
}

func (s *Service) setRootLocked(root string) {
	s.root = root
	s.store = newStore(s.dataDir, root)
	s.allowlist = s.store.loadAllowlist()
}

// SetRoot switches to another workspace and stops running turns.
//
//wails:ignore
func (s *Service) SetRoot(root string) {
	s.stopAll()
	s.mu.Lock()
	s.convos = map[string]*convo{}
	s.setRootLocked(root)
	s.mu.Unlock()
	s.emit(events.AgentConversations)
}

// ServiceShutdown stops running turns.
func (s *Service) ServiceShutdown() error {
	s.stopAll()
	return nil
}

func (s *Service) stopAll() {
	s.mu.Lock()
	all := make([]*convo, 0, len(s.convos))
	for _, c := range s.convos {
		all = append(all, c)
	}
	s.mu.Unlock()
	for _, c := range all {
		c.mu.Lock()
		if c.cancel != nil {
			c.cancel()
		}
		c.mu.Unlock()
	}
}

// HasAPIKey reports whether a Gemini API key is stored.
func (s *Service) HasAPIKey() bool {
	key, err := s.apiKeyValue()
	return err == nil && key != ""
}

func (s *Service) apiKeyValue() (string, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.apiKey != "" {
		return s.apiKey, nil
	}
	key, err := s.keys.Get()
	if err != nil {
		return "", fmt.Errorf("read API key: %w", err)
	}
	s.apiKey = key
	return key, nil
}

// SetAPIKey checks the key against the API and stores it in the OS keyring.
func (s *Service) SetAPIKey(key string) error {
	key = strings.TrimSpace(key)
	if key == "" {
		return errors.New("the API key is empty")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()
	client, err := s.newClient(ctx, key)
	if err != nil {
		return err
	}
	list, err := client.ListModels(ctx)
	if err != nil {
		return fmt.Errorf("the API key was rejected: %w", err)
	}
	if err := s.keys.Set(key); err != nil {
		return fmt.Errorf("store API key: %w", err)
	}
	s.mu.Lock()
	s.apiKey, s.client = key, client
	s.setModelsLocked(list)
	s.mu.Unlock()
	return nil
}

// ClearAPIKey removes the stored key.
func (s *Service) ClearAPIKey() error {
	if err := s.keys.Delete(); err != nil {
		return fmt.Errorf("delete API key: %w", err)
	}
	s.mu.Lock()
	s.apiKey, s.client, s.models, s.modelsAt = "", nil, nil, time.Time{}
	s.mu.Unlock()
	return nil
}

// clientFor returns the API client for the stored key.
func (s *Service) clientFor(ctx context.Context) (modelClient, error) {
	key, err := s.apiKeyValue()
	if err != nil {
		return nil, err
	}
	if key == "" {
		return nil, errors.New("the Gemini API key is not set")
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.client == nil {
		client, err := s.newClient(ctx, key)
		if err != nil {
			return nil, err
		}
		s.client = client
	}
	return s.client, nil
}

func (s *Service) setModelsLocked(list []*genai.Model) {
	models := make([]Model, 0, len(list))
	for _, m := range list {
		id := strings.TrimPrefix(m.Name, "models/")
		if s.caps.excluded(id) {
			continue
		}
		name := m.DisplayName
		if name == "" {
			name = id
		}
		models = append(models, Model{ID: id, DisplayName: name, InputTokenLimit: int(m.InputTokenLimit), Thinking: s.caps.caps(id)})
		s.modelLimit[id] = int(m.InputTokenLimit)
	}
	sort.SliceStable(models, func(i, j int) bool { return models[i].ID > models[j].ID })
	s.models, s.modelsAt = models, time.Now()
}

// Models lists the models that support generateContent, with their thinking capabilities.
func (s *Service) Models() ([]Model, error) {
	s.mu.Lock()
	if s.models != nil && time.Since(s.modelsAt) < modelsTTL {
		out := slices.Clone(s.models)
		s.mu.Unlock()
		return out, nil
	}
	s.mu.Unlock()

	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()
	client, err := s.clientFor(ctx)
	if err != nil {
		return nil, err
	}
	list, err := client.ListModels(ctx)
	if err != nil {
		return nil, fmt.Errorf("list models: %w", err)
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	s.setModelsLocked(list)
	return slices.Clone(s.models), nil
}

// inputLimit returns the input token limit of a model, falling back to one million.
func (s *Service) inputLimit(model string) int {
	s.mu.Lock()
	limit, ok := s.modelLimit[model]
	s.mu.Unlock()
	if !ok {
		if _, err := s.Models(); err == nil {
			s.mu.Lock()
			limit = s.modelLimit[model]
			s.mu.Unlock()
		}
	}
	if limit <= 0 {
		return 1_000_000
	}
	return limit
}

// Conversations lists the saved conversations of the open workspace, newest first.
func (s *Service) Conversations() ([]ConversationSummary, error) {
	s.mu.Lock()
	st := s.store
	s.mu.Unlock()
	return st.list()
}

// NewConversation creates an empty conversation. It is saved with its first message.
func (s *Service) NewConversation() (string, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.root == "" {
		return "", errors.New("open a folder first")
	}
	id := newID()
	s.convos[id] = newConvo(id)
	return id, nil
}

func (s *Service) conversation(id string) (*convo, error) {
	s.mu.Lock()
	c, ok := s.convos[id]
	st := s.store
	s.mu.Unlock()
	if ok {
		return c, nil
	}
	data, ckpts, err := st.load(id)
	if err != nil {
		return nil, err
	}
	loaded := convoFromStored(data, ckpts)
	s.mu.Lock()
	defer s.mu.Unlock()
	if existing, ok := s.convos[id]; ok {
		return existing, nil
	}
	s.convos[id] = loaded
	return loaded, nil
}

// Open returns a conversation with all its turns and pending edits.
func (s *Service) Open(id string) (Conversation, error) {
	c, err := s.conversation(id)
	if err != nil {
		return Conversation{}, err
	}
	return c.snapshot(), nil
}

// DeleteConversation stops and removes a conversation.
func (s *Service) DeleteConversation(id string) error {
	if c, err := s.conversation(id); err == nil {
		c.mu.Lock()
		if c.cancel != nil {
			c.cancel()
		}
		c.mu.Unlock()
	}
	s.mu.Lock()
	delete(s.convos, id)
	st := s.store
	s.mu.Unlock()
	if err := st.delete(id); err != nil {
		return err
	}
	s.emit(events.AgentConversations)
	return nil
}

func (s *Service) save(c *convo) {
	s.mu.Lock()
	st := s.store
	s.mu.Unlock()
	data, ckpts := c.stored()
	if err := st.save(data, ckpts); err != nil {
		slog.Error("save conversation", "id", c.id, "err", err)
	}
}

func (s *Service) send(c *convo, ev AgentEvent) {
	ev.ConversationID = c.id
	s.emit(events.AgentEvent, ev)
}

// Stop cancels the running turn. What the model produced so far is kept.
func (s *Service) Stop(conversationID string) error {
	c, err := s.conversation(conversationID)
	if err != nil {
		return err
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.cancel != nil {
		c.cancel()
	}
	return nil
}

// Resolve answers a confirmation: decision is "allow", "deny" or "always" (commands only).
func (s *Service) Resolve(conversationID, requestID, decision string) error {
	if decision != decisionAllow && decision != decisionDeny && decision != decisionAlways {
		return fmt.Errorf("unknown decision %q", decision)
	}
	c, err := s.conversation(conversationID)
	if err != nil {
		return err
	}
	conf, err := c.answer(requestID, decision)
	if err != nil {
		return err
	}
	if decision == decisionAlways && conf.Kind == confirmCommand {
		s.addAllowed(conf.Command)
	}
	return nil
}

func (s *Service) addAllowed(command string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if slices.Contains(s.allowlist, command) {
		return
	}
	s.allowlist = append(s.allowlist, command)
	if err := s.store.saveAllowlist(s.allowlist); err != nil {
		slog.Error("save command allowlist", "err", err)
	}
}

func (s *Service) commandAllowed(command string, fromSettings []string) bool {
	s.mu.Lock()
	list := append(slices.Clone(s.allowlist), fromSettings...)
	s.mu.Unlock()
	return commandAllowed(command, list)
}

// ResolveEdit accepts or rejects the staged edit of one file.
func (s *Service) ResolveEdit(conversationID, path string, accept bool) error {
	c, err := s.conversation(conversationID)
	if err != nil {
		return err
	}
	if err := s.resolveEdits(c, []string{path}, accept); err != nil {
		return err
	}
	return nil
}

// ResolveAllEdits accepts or rejects every staged edit.
func (s *Service) ResolveAllEdits(conversationID string, accept bool) error {
	c, err := s.conversation(conversationID)
	if err != nil {
		return err
	}
	var paths []string
	for _, e := range c.overlay.list() {
		paths = append(paths, e.Path)
	}
	return s.resolveEdits(c, paths, accept)
}

func (s *Service) resolveEdits(c *convo, paths []string, accept bool) error {
	c.mu.Lock()
	if c.running {
		c.mu.Unlock()
		return errBusy
	}
	var cp *checkpoint
	if n := len(c.checkpoints); n > 0 {
		cp = c.checkpoints[n-1]
	}
	var errs []error
	for _, path := range paths {
		f, ok := c.overlay.staged(path)
		if !ok {
			errs = append(errs, fmt.Errorf("no staged edit for %s", path))
			continue
		}
		if accept {
			if err := apply(f, cp); err != nil {
				errs = append(errs, err)
				continue
			}
		}
		c.overlay.drop(path)
	}
	c.updated = s.now()
	c.mu.Unlock()

	s.send(c, AgentEvent{TurnID: c.lastModelTurnID(), Type: eventEdits, Edits: c.overlay.list()})
	s.save(c)
	return errors.Join(errs...)
}

// RevertTo restores the files as they were before a user turn and drops that turn and all later ones.
func (s *Service) RevertTo(conversationID, turnID string) error {
	c, err := s.conversation(conversationID)
	if err != nil {
		return err
	}
	c.mu.Lock()
	if c.running {
		c.mu.Unlock()
		return errBusy
	}
	idx := slices.IndexFunc(c.checkpoints, func(cp *checkpoint) bool { return cp.TurnID == turnID })
	if idx < 0 {
		c.mu.Unlock()
		return fmt.Errorf("no checkpoint for turn %q", turnID)
	}
	var errs []error
	for i := len(c.checkpoints) - 1; i >= idx; i-- {
		if err := c.checkpoints[i].restore(); err != nil {
			errs = append(errs, err)
		}
	}
	cp := c.checkpoints[idx]
	c.turns = c.turns[:min(cp.TurnLen, len(c.turns))]
	c.hist = c.hist[:min(cp.HistoryLen, len(c.hist))]
	c.checkpoints = c.checkpoints[:idx]
	c.promptTokens, c.tokensLen = 0, 0
	c.overlay.clear()
	c.updated = s.now()
	c.mu.Unlock()

	s.send(c, AgentEvent{TurnID: turnID, Type: eventEdits, Edits: []FileEdit{}})
	s.save(c)
	s.emit(events.AgentConversations)
	return errors.Join(errs...)
}
