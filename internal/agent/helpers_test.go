package agent

import (
	"context"
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"

	"google.golang.org/genai"

	"github.com/Zennixxx/project-zen-editor/internal/events"
	"github.com/Zennixxx/project-zen-editor/internal/search"
	"github.com/Zennixxx/project-zen-editor/internal/settings"
)

// scriptStep is one recorded model reply.
type scriptStep struct {
	Parts []*genai.Part                               `json:"parts"`
	Usage *genai.GenerateContentResponseUsageMetadata `json:"usage,omitempty"`
	Error *scriptError                                `json:"error,omitempty"`
	// Block makes the step wait, after streaming its parts, until the request is cancelled.
	Block bool `json:"block,omitempty"`
}

type scriptError struct {
	Code    int    `json:"code"`
	Status  string `json:"status"`
	Message string `json:"message"`
}

func loadScript(t *testing.T, name string) []scriptStep {
	t.Helper()
	data, err := os.ReadFile(filepath.Join("testdata", name))
	if err != nil {
		t.Fatal(err)
	}
	var steps []scriptStep
	if err := json.Unmarshal(data, &steps); err != nil {
		t.Fatalf("parse %s: %v", name, err)
	}
	return steps
}

// fakeModel replays recorded steps and remembers the requests it got.
type fakeModel struct {
	mu       sync.Mutex
	steps    []scriptStep
	requests []generateRequest
	models   []*genai.Model
	tokens   func(contents []*genai.Content) int
}

func (f *fakeModel) Generate(ctx context.Context, req generateRequest, sink streamSink) (generateResult, error) {
	f.mu.Lock()
	req.Contents = append([]*genai.Content(nil), req.Contents...)
	f.requests = append(f.requests, req)
	if len(f.steps) == 0 {
		f.mu.Unlock()
		return generateResult{}, errors.New("fake model: no more steps")
	}
	step := f.steps[0]
	f.steps = f.steps[1:]
	f.mu.Unlock()

	var asm partAssembler
	for _, p := range step.Parts {
		switch {
		case p.Text != "" && p.Thought:
			sink.Thought(p.Text)
		case p.Text != "":
			sink.Text(p.Text)
		}
		asm.add(p)
	}
	if step.Block {
		<-ctx.Done()
		return generateResult{Parts: asm.parts}, ctx.Err()
	}
	if step.Error != nil {
		return generateResult{Parts: asm.parts}, genai.APIError{Code: step.Error.Code, Status: step.Error.Status, Message: step.Error.Message}
	}
	return generateResult{Parts: asm.parts, Usage: step.Usage}, nil
}

func (f *fakeModel) CountTokens(_ context.Context, _ string, contents []*genai.Content) (int, error) {
	if f.tokens != nil {
		return f.tokens(contents), nil
	}
	return estimateTokens(contents), nil
}

func (f *fakeModel) ListModels(context.Context) ([]*genai.Model, error) { return f.models, nil }

func (f *fakeModel) requestsCopy() []generateRequest {
	f.mu.Lock()
	defer f.mu.Unlock()
	return append([]generateRequest(nil), f.requests...)
}

type memKeys struct{ key string }

func (m *memKeys) Get() (string, error) { return m.key, nil }
func (m *memKeys) Set(k string) error   { m.key = k; return nil }
func (m *memKeys) Delete() error        { m.key = ""; return nil }

type fakeRunner struct {
	mu    sync.Mutex
	calls []string
	res   commandResult
}

func (f *fakeRunner) RunCommand(_ context.Context, command, _ string, _ time.Duration) (commandResult, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.calls = append(f.calls, command)
	return f.res, nil
}

func (f *fakeRunner) commands() []string {
	f.mu.Lock()
	defer f.mu.Unlock()
	return append([]string(nil), f.calls...)
}

// eventLog records what the service emits.
type eventLog struct {
	mu     sync.Mutex
	events []AgentEvent
	lists  int
}

func (l *eventLog) emit(name string, data ...any) {
	l.mu.Lock()
	defer l.mu.Unlock()
	switch name {
	case events.AgentEvent:
		l.events = append(l.events, data[0].(AgentEvent))
	case events.AgentConversations:
		l.lists++
	}
}

func (l *eventLog) all() []AgentEvent {
	l.mu.Lock()
	defer l.mu.Unlock()
	return append([]AgentEvent(nil), l.events...)
}

func (l *eventLog) ofType(typ string) []AgentEvent {
	var out []AgentEvent
	for _, e := range l.all() {
		if e.Type == typ {
			out = append(out, e)
		}
	}
	return out
}

func (l *eventLog) waitFor(t *testing.T, what string, ok func([]AgentEvent) bool) {
	t.Helper()
	deadline := time.Now().Add(10 * time.Second)
	for !ok(l.all()) {
		if time.Now().After(deadline) {
			t.Fatalf("timed out waiting for %s; events: %+v", what, l.all())
		}
		time.Sleep(2 * time.Millisecond)
	}
}

func (l *eventLog) waitType(t *testing.T, typ string, n int) {
	t.Helper()
	l.waitFor(t, typ, func(evs []AgentEvent) bool {
		count := 0
		for _, e := range evs {
			if e.Type == typ {
				count++
			}
		}
		return count >= n
	})
}

type testEnv struct {
	s      *Service
	log    *eventLog
	model  *fakeModel
	runner *fakeRunner
	root   string
	data   string
}

// newTestEnv builds a service with a fake model over a temporary workspace.
func newTestEnv(t *testing.T, steps []scriptStep) *testEnv {
	t.Helper()
	root, err := filepath.EvalSymlinks(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	return newTestEnvAt(t, steps, root, t.TempDir())
}

func newTestEnvAt(t *testing.T, steps []scriptStep, root, data string) *testEnv {
	t.Helper()
	model := &fakeModel{steps: steps, models: []*genai.Model{
		{Name: "models/gemini-3-pro-preview", DisplayName: "Gemini 3 Pro", InputTokenLimit: 1_000_000},
	}}
	log := &eventLog{}
	runner := &fakeRunner{}
	s := &Service{
		emit:       log.emit,
		keys:       &memKeys{key: "test-key"},
		newClient:  func(context.Context, string) (modelClient, error) { return model, nil },
		runner:     runner,
		shellName:  func() string { return "zsh" },
		caps:       defaultCapabilities(),
		rg:         search.Binary,
		dataDir:    data,
		retryBase:  time.Millisecond,
		now:        time.Now,
		convos:     map[string]*convo{},
		modelLimit: map[string]int{},
	}
	s.setRootLocked(root)
	t.Cleanup(func() { _ = s.ServiceShutdown() })
	return &testEnv{s: s, log: log, model: model, runner: runner, root: root, data: data}
}

func (e *testEnv) write(t *testing.T, rel, content string) string {
	t.Helper()
	path := filepath.Join(e.root, filepath.FromSlash(rel))
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, []byte(content), 0o644); err != nil {
		t.Fatal(err)
	}
	return path
}

func (e *testEnv) read(t *testing.T, rel string) string {
	t.Helper()
	data, err := os.ReadFile(filepath.Join(e.root, filepath.FromSlash(rel)))
	if err != nil {
		t.Fatal(err)
	}
	return string(data)
}

// send starts a turn and waits for it to end.
func (e *testEnv) send(t *testing.T, mode, text string) (conv string, userTurn string) {
	t.Helper()
	conv, err := e.s.NewConversation()
	if err != nil {
		t.Fatal(err)
	}
	return conv, e.sendIn(t, conv, mode, text)
}

func (e *testEnv) sendIn(t *testing.T, conv, mode, text string) string {
	t.Helper()
	before := len(e.log.ofType(eventTurnEnd))
	id, err := e.s.Send(SendRequest{ConversationID: conv, Text: text, Mode: mode, Model: "gemini-3-pro-preview", Thinking: "low"})
	if err != nil {
		t.Fatal(err)
	}
	e.log.waitType(t, eventTurnEnd, before+1)
	return id
}

func textOf(parts []Part, kind string) string {
	var sb strings.Builder
	for _, p := range parts {
		if p.Kind == kind {
			sb.WriteString(p.Text)
		}
	}
	return sb.String()
}

func call(name string, args map[string]any) *genai.Part {
	return &genai.Part{FunctionCall: &genai.FunctionCall{Name: name, Args: args}}
}

func textPart(text string) *genai.Part { return &genai.Part{Text: text} }

type fixedSettings string

func (f fixedSettings) Read() (settings.Sources, error) {
	return settings.Sources{User: string(f)}, nil
}
