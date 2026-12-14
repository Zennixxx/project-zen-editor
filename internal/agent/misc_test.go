package agent

import (
	"slices"
	"strings"
	"testing"

	"google.golang.org/genai"

	"github.com/Zennixxx/project-zen-editor/internal/settings"
)

func TestEmbeddedCapabilityMapIsValid(t *testing.T) {
	m, err := loadCapabilities(capabilitiesJSON)
	if err != nil {
		t.Fatal(err)
	}
	for _, e := range m.Models {
		if !matchID(e.Match, strings.ReplaceAll(e.Match, "*", "x")) {
			t.Errorf("pattern %q does not match its own shape", e.Match)
		}
		if !slices.Contains(e.Levels, e.Default) {
			t.Errorf("%s: default %q is not among %v", e.Match, e.Default, e.Levels)
		}
		if e.Kind == "budget" {
			for _, level := range e.Levels {
				if _, ok := e.Budgets[level]; !ok && level != "off" && level != "dynamic" {
					t.Errorf("%s: level %q has no budget", e.Match, level)
				}
			}
			if slices.Contains(e.Levels, "off") != e.CanDisable {
				t.Errorf("%s: canDisable disagrees with the levels", e.Match)
			}
		}
	}
}

func TestCapabilitiesByModelID(t *testing.T) {
	m := defaultCapabilities()
	cases := []struct {
		id         string
		kind       string
		levels     []string
		canDisable bool
	}{
		{"gemini-3-pro-preview", "level", []string{"low", "high"}, false},
		{"gemini-3.1-pro-preview", "level", []string{"low", "medium", "high"}, false},
		{"gemini-3-flash-preview", "level", []string{"minimal", "low", "medium", "high"}, false},
		{"gemini-2.5-pro", "budget", []string{"dynamic", "low", "medium", "high"}, false},
		{"gemini-2.5-flash", "budget", []string{"off", "dynamic", "low", "medium", "high"}, true},
		{"gemini-2.5-flash-lite", "budget", []string{"off", "dynamic", "low", "medium", "high"}, true},
		{"gemini-2.0-flash", "none", []string{}, false},
		{"something-else", "none", []string{}, false},
	}
	for _, c := range cases {
		got := m.caps(c.id)
		if got.Kind != c.kind || !slices.Equal(got.Levels, c.levels) || got.CanDisable != c.canDisable {
			t.Errorf("caps(%s) = %+v", c.id, got)
		}
	}
	if m.caps("gemini-2.5-flash-lite").Default != "off" || m.caps("gemini-2.5-pro").Default != "dynamic" {
		t.Error("wrong defaults")
	}
	for _, id := range []string{"gemini-2.5-flash-preview-tts", "gemini-2.5-flash-image", "gemma-3-27b-it", "gemini-live-2.5-flash-preview"} {
		if !m.excluded(id) {
			t.Errorf("%s should be excluded", id)
		}
	}
	if m.excluded("gemini-3-pro-preview") || m.excluded("gemini-2.5-flash") {
		t.Error("chat models excluded")
	}
}

func TestThinkingConfigNeverSendsBothParameters(t *testing.T) {
	m := defaultCapabilities()
	ids := []string{"gemini-3-pro-preview", "gemini-3.1-pro-preview", "gemini-3-flash-preview", "gemini-2.5-pro", "gemini-2.5-flash", "gemini-2.5-flash-lite", "gemini-2.0-flash", "unknown"}
	for _, id := range ids {
		levels := append(m.caps(id).Levels, "", "bogus", "xhigh", "off")
		for _, level := range levels {
			cfg := m.thinkingConfig(id, level)
			if cfg == nil {
				if m.caps(id).Kind != "none" {
					t.Errorf("%s/%q: no config for a thinking model", id, level)
				}
				continue
			}
			if cfg.ThinkingBudget != nil && cfg.ThinkingLevel != "" {
				t.Errorf("%s/%q sends both a budget and a level: %+v", id, level, cfg)
			}
		}
	}

	level := m.thinkingConfig("gemini-3-flash-preview", "minimal")
	if level.ThinkingLevel != genai.ThinkingLevelMinimal || level.ThinkingBudget != nil || !level.IncludeThoughts {
		t.Errorf("gemini 3 level config = %+v", level)
	}
	if cfg := m.thinkingConfig("gemini-3-pro-preview", "minimal"); cfg.ThinkingLevel != "" || cfg.ThinkingBudget != nil {
		t.Errorf("unsupported level must fall back to the default: %+v", cfg)
	}
	if cfg := m.thinkingConfig("gemini-3-pro-preview", ""); cfg.ThinkingLevel != "" || !cfg.IncludeThoughts {
		t.Errorf("default config = %+v", cfg)
	}

	budget := func(id, level string) *int32 { return m.thinkingConfig(id, level).ThinkingBudget }
	if b := budget("gemini-2.5-flash", "dynamic"); b == nil || *b != -1 {
		t.Errorf("dynamic budget = %v", b)
	}
	if b := budget("gemini-2.5-flash", "off"); b == nil || *b != 0 {
		t.Errorf("off budget = %v", b)
	}
	if cfg := m.thinkingConfig("gemini-2.5-flash", "off"); cfg.IncludeThoughts || cfg.ThinkingLevel != "" {
		t.Errorf("off config = %+v", cfg)
	}
	if b := budget("gemini-2.5-pro", "off"); b != nil {
		t.Errorf("Pro cannot be disabled, got budget %v", *b)
	}
	if b := budget("gemini-2.5-pro", "high"); b == nil || *b != 32768 {
		t.Errorf("pro high budget = %v", b)
	}
	if b := budget("gemini-2.5-flash", "medium"); b == nil || *b != 8192 {
		t.Errorf("flash medium budget = %v", b)
	}
	if cfg := m.thinkingConfig("gemini-2.0-flash", "high"); cfg != nil {
		t.Errorf("non-thinking model got %+v", cfg)
	}
}

type staticSettings settings.Sources

func (s staticSettings) Read() (settings.Sources, error) { return settings.Sources(s), nil }

func TestAgentSettingsFromJSONC(t *testing.T) {
	user := `{
  // user level
  "agent.model": "gemini-3-pro-preview",
  "agent.maxIterations": 10,
  "agent.commandAllowlist": ["git status", "go test",],
  "editor.fontSize": 14, /* ignored */
}`
	ws := `{"agent": {"commandTimeoutSec": 30, "commandAllowlist": ["npm run lint"]}, "agent.maxIterations": 5}`
	got := loadAgentSettings(staticSettings{User: user, Workspace: ws})
	want := agentSettings{
		Model: "gemini-3-pro-preview", MaxIterations: 5, CommandTimeout: 30,
		Allowlist: []string{"git status", "go test", "npm run lint"},
	}
	if got.Model != want.Model || got.MaxIterations != want.MaxIterations || got.CommandTimeout != want.CommandTimeout || !slices.Equal(got.Allowlist, want.Allowlist) {
		t.Fatalf("settings = %+v", got)
	}
	defaults := loadAgentSettings(staticSettings{})
	if defaults.MaxIterations != 25 || defaults.CommandTimeout != 120 {
		t.Fatalf("defaults = %+v", defaults)
	}
	if got := loadAgentSettings(staticSettings{User: "not json"}); got.MaxIterations != 25 {
		t.Fatalf("broken settings = %+v", got)
	}
}

func TestStripJSONCKeepsStrings(t *testing.T) {
	got := string(stripJSONC(`{"url": "http://x//y", "a": "/* not a comment */", "b": [1,2,],}`))
	if got != `{"url": "http://x//y", "a": "/* not a comment */", "b": [1,2]}` {
		t.Fatalf("stripped = %s", got)
	}
}

func TestPartAssemblerMergesTextButKeepsSignatures(t *testing.T) {
	var asm partAssembler
	asm.add(&genai.Part{Text: "a", Thought: true})
	asm.add(&genai.Part{Text: "b", Thought: true})
	asm.add(&genai.Part{Text: "x"})
	asm.add(&genai.Part{Text: "y", ThoughtSignature: []byte("s1")})
	asm.add(&genai.Part{Text: "z"})
	asm.add(&genai.Part{ThoughtSignature: []byte("s3")})
	asm.add(&genai.Part{FunctionCall: &genai.FunctionCall{Name: "f"}, ThoughtSignature: []byte("s2")})
	asm.add(&genai.Part{ThoughtSignature: []byte("s4")})
	asm.add(&genai.Part{})
	got := asm.parts
	if len(got) != 4 {
		t.Fatalf("parts = %+v", got)
	}
	if got[0].Text != "ab" || !got[0].Thought || got[1].Text != "xy" || string(got[1].ThoughtSignature) != "s1" || got[2].Text != "z" {
		t.Fatalf("parts = %+v", got)
	}
	if string(got[2].ThoughtSignature) != "s3" || string(got[3].ThoughtSignature) != "s2" {
		t.Fatalf("signatures lost: %+v", got)
	}
}

func TestSendableDropsPartsWithoutData(t *testing.T) {
	contents := []*genai.Content{
		{Role: genai.RoleUser, Parts: []*genai.Part{{Text: "hi"}}},
		{Role: genai.RoleModel, Parts: []*genai.Part{{Text: "answer"}, {ThoughtSignature: []byte("s")}}},
		{Role: genai.RoleModel, Parts: []*genai.Part{{}}},
	}
	got := sendable(contents)
	if len(got) != 2 || len(got[1].Parts) != 1 || string(got[1].Parts[0].ThoughtSignature) != "s" {
		t.Fatalf("sendable = %+v", got)
	}
	if len(contents[1].Parts) != 2 || contents[1].Parts[0].ThoughtSignature != nil {
		t.Fatal("sendable must not change the history")
	}
}

func TestSetAPIKeyValidatesAndStores(t *testing.T) {
	env := newTestEnv(t, nil)
	keys := env.s.keys.(*memKeys)
	keys.key = ""
	env.s.apiKey = ""
	if env.s.HasAPIKey() {
		t.Fatal("no key yet")
	}
	if err := env.s.SetAPIKey("  "); err == nil {
		t.Fatal("an empty key must be refused")
	}
	if err := env.s.SetAPIKey("abc"); err != nil || keys.key != "abc" || !env.s.HasAPIKey() {
		t.Fatalf("SetAPIKey: %v, stored %q", err, keys.key)
	}
	models, err := env.s.Models()
	if err != nil || len(models) != 1 || models[0].ID != "gemini-3-pro-preview" || models[0].Thinking.Kind != "level" || models[0].InputTokenLimit != 1_000_000 {
		t.Fatalf("models = %+v, %v", models, err)
	}
	if err := env.s.ClearAPIKey(); err != nil || env.s.HasAPIKey() {
		t.Fatalf("ClearAPIKey: %v", err)
	}
	if _, err := env.s.Send(SendRequest{ConversationID: "x", Text: "hi", Mode: modeAsk, Model: "m"}); err == nil {
		t.Fatal("Send without a key must fail")
	}
}

func TestTitleFrom(t *testing.T) {
	if got := titleFrom("  first line\nsecond"); got != "first line" {
		t.Fatalf("title = %q", got)
	}
	long := strings.Repeat("я", 100)
	if got := titleFrom(long); len([]rune(got)) != 61 || !strings.HasSuffix(got, "…") {
		t.Fatalf("long title = %q", got)
	}
}

func TestConversationsListDeleteAndInterruptedRepair(t *testing.T) {
	env := newTestEnv(t, []scriptStep{{Parts: []*genai.Part{textPart("a")}}, {Parts: []*genai.Part{textPart("b")}}})
	first, _ := env.send(t, modeAsk, "first question")
	second, _ := env.send(t, modeAsk, "second question")
	list, err := env.s.Conversations()
	if err != nil || len(list) != 2 || list[0].ID != second || list[1].ID != first {
		t.Fatalf("list = %+v, %v", list, err)
	}
	if err := env.s.DeleteConversation(first); err != nil {
		t.Fatal(err)
	}
	if list, _ := env.s.Conversations(); len(list) != 1 {
		t.Fatalf("list after delete = %+v", list)
	}
	if _, err := env.s.Open(first); err == nil {
		t.Fatal("deleted conversation opened")
	}

	st := &stored{
		ID: "crashed", Title: "t", Mode: modeAgent,
		Turns:   []Turn{{ID: "u", Role: "user"}, {ID: "u-m", Role: "model", Parts: []Part{{Kind: "tool", Tool: &ToolCall{ID: "c", Status: statusRunning}}}}},
		History: []*genai.Content{{Role: "user", Parts: []*genai.Part{textPart("q")}}, {Role: "model", Parts: []*genai.Part{{FunctionCall: &genai.FunctionCall{ID: "c", Name: "read_file"}}}}},
	}
	c := convoFromStored(st, nil)
	if c.turns[1].Parts[0].Tool.Status != statusError || len(c.hist) != 3 || c.hist[2].Parts[0].FunctionResponse.ID != "c" {
		t.Fatalf("repair = %+v / %+v", c.turns, c.hist)
	}
}
