package agent

import (
	"bytes"
	"encoding/json"
	"flag"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"google.golang.org/genai"
)

var update = flag.Bool("update", false, "rewrite golden files")

const buggyCalc = "package calc\n\nfunc Add(a, b int) int {\n\treturn a - b\n}\n"

func golden(t *testing.T, name string, got []byte) {
	t.Helper()
	path := filepath.Join("testdata", name)
	if *update {
		if err := os.WriteFile(path, got, 0o644); err != nil {
			t.Fatal(err)
		}
		return
	}
	want, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	want = bytes.ReplaceAll(want, []byte("\r\n"), []byte("\n"))
	if !bytes.Equal(bytes.TrimSpace(want), bytes.TrimSpace(got)) {
		t.Fatalf("%s differs from the golden file (run with -update to accept):\n%s", name, got)
	}
}

func prettyJSON(t *testing.T, v any) []byte {
	t.Helper()
	data, err := json.MarshalIndent(v, "", "  ")
	if err != nil {
		t.Fatal(err)
	}
	return data
}

func TestToolLoopFixesBugThroughStagedEdit(t *testing.T) {
	env := newTestEnv(t, loadScript(t, "fix_bug.script.json"))
	env.write(t, "calc.go", buggyCalc)
	conv, userTurn := env.send(t, modeAgent, "Fix the bug in Add")

	got, err := env.s.Open(conv)
	if err != nil {
		t.Fatal(err)
	}
	if got.Running || len(got.Turns) != 2 || got.Turns[0].ID != userTurn || got.Turns[1].ID != userTurn+"-m" {
		t.Fatalf("conversation = %+v", got)
	}
	if got.Title != "Fix the bug in Add" {
		t.Fatalf("title = %q", got.Title)
	}
	model := got.Turns[1]
	if model.Error != "" || model.Stopped {
		t.Fatalf("turn ended with error=%q stopped=%v", model.Error, model.Stopped)
	}
	if textOf(model.Parts, "thought") != "Looking at the project." || textOf(model.Parts, "text") != "Fixed Add: it subtracted before." {
		t.Fatalf("parts = %+v", model.Parts)
	}
	var tools []string
	for _, p := range model.Parts {
		if p.Kind == "tool" {
			tools = append(tools, p.Tool.Name+":"+p.Tool.Status+":"+p.Tool.Summary)
		}
	}
	want := []string{"list_dir:done:1 entries", "read_file:done:5 lines", "replace_in_file:done:staged"}
	if strings.Join(tools, ",") != strings.Join(want, ",") {
		t.Fatalf("tools = %v", tools)
	}
	if model.Usage == nil || model.Usage.Prompt != 500 || model.Usage.Total != 512 {
		t.Fatalf("usage = %+v", model.Usage)
	}

	// Staged, not written.
	if env.read(t, "calc.go") != buggyCalc {
		t.Fatal("the edit must not reach the disk before it is accepted")
	}
	if len(got.PendingEdits) != 1 || got.PendingEdits[0].Kind != editModify || got.PendingEdits[0].Rel != "calc.go" ||
		!strings.Contains(got.PendingEdits[0].Proposed, "return a + b") || got.PendingEdits[0].Original != buggyCalc {
		t.Fatalf("pending edits = %+v", got.PendingEdits)
	}
	if _, err := env.s.Send(SendRequest{ConversationID: conv, Text: "more", Mode: modeAgent, Model: "gemini-3-pro-preview"}); err == nil {
		t.Fatal("Send must be refused while edits are pending")
	}

	// Event stream.
	var types []string
	for _, e := range env.log.all() {
		if e.Type != eventText && e.Type != eventThought {
			types = append(types, e.Type)
		}
	}
	if types[0] != eventTurnStart || types[len(types)-1] != eventTurnEnd {
		t.Fatalf("event types = %v", types)
	}
	if n := len(env.log.ofType(eventUsage)); n != 3 {
		t.Fatalf("usage events = %d", n)
	}

	// The requests carried the thought signatures back to the model.
	reqs := env.model.requestsCopy()
	if len(reqs) != 3 {
		t.Fatalf("requests = %d", len(reqs))
	}
	if reqs[0].Thinking == nil || reqs[0].Thinking.ThinkingLevel != genai.ThinkingLevelLow || reqs[0].Thinking.ThinkingBudget != nil || !reqs[0].Thinking.IncludeThoughts {
		t.Fatalf("thinking config = %+v", reqs[0].Thinking)
	}
	second := reqs[1].Contents
	modelContent := second[1]
	if modelContent.Role != "model" || string(modelContent.Parts[1].ThoughtSignature) != "sig-list-dir" {
		t.Fatalf("thought signature lost in request 2: %+v", modelContent)
	}
	if responses := second[2]; responses.Role != "user" || len(responses.Parts) != 2 || responses.Parts[0].FunctionResponse.Name != "list_dir" || responses.Parts[1].FunctionResponse.Name != "read_file" {
		t.Fatalf("function responses = %+v", responses)
	}
	if reqs[0].System == "" || !strings.Contains(reqs[0].System, "zsh") || !strings.Contains(reqs[0].System, env.root) {
		t.Fatalf("system prompt lacks the environment: %s", reqs[0].System)
	}

	// History survives a restart together with every signature.
	env.s.mu.Lock()
	hist := env.s.convos[conv].historyCopy()
	env.s.mu.Unlock()
	golden(t, "fix_bug.history.golden.json", prettyJSON(t, hist))

	restarted := newTestEnvAt(t, nil, env.root, env.data)
	reopened, err := restarted.s.Open(conv)
	if err != nil {
		t.Fatal(err)
	}
	if len(reopened.Turns) != 2 || len(reopened.PendingEdits) != 1 {
		t.Fatalf("reopened = %+v", reopened)
	}
	reloaded := restarted.s.convos[conv].historyCopy()
	if !bytes.Equal(prettyJSON(t, reloaded), prettyJSON(t, hist)) {
		t.Fatal("history changed across save and load")
	}
	var signatures []string
	for _, c := range reloaded {
		for _, p := range c.Parts {
			if len(p.ThoughtSignature) > 0 {
				signatures = append(signatures, string(p.ThoughtSignature))
			}
		}
	}
	if strings.Join(signatures, ",") != "sig-list-dir,sig-replace,sig-final" {
		t.Fatalf("signatures after reload = %v", signatures)
	}
	list, err := restarted.s.Conversations()
	if err != nil || len(list) != 1 || list[0].ID != conv || list[0].Title != "Fix the bug in Add" {
		t.Fatalf("conversations = %+v, %v", list, err)
	}

	// Accept writes the change; RevertTo restores the file and drops the turn.
	if err := restarted.s.ResolveEdit(conv, reopened.PendingEdits[0].Path, true); err != nil {
		t.Fatal(err)
	}
	if restarted.read(t, "calc.go") != strings.Replace(buggyCalc, "a - b", "a + b", 1) {
		t.Fatalf("accepted file = %q", restarted.read(t, "calc.go"))
	}
	if err := restarted.s.RevertTo(conv, userTurn); err != nil {
		t.Fatal(err)
	}
	if restarted.read(t, "calc.go") != buggyCalc {
		t.Fatal("RevertTo must restore the original file")
	}
	after, _ := restarted.s.Open(conv)
	if len(after.Turns) != 0 || len(after.PendingEdits) != 0 {
		t.Fatalf("after revert = %+v", after)
	}
	if h := restarted.s.convos[conv].historyCopy(); len(h) != 0 {
		t.Fatalf("history after revert has %d contents", len(h))
	}
}

func TestRejectLeavesDiskUntouched(t *testing.T) {
	env := newTestEnv(t, []scriptStep{
		{Parts: []*genai.Part{
			call("create_file", map[string]any{"path": "pkg/new.txt", "content": "hello\n"}),
			call("delete_file", map[string]any{"path": "old.txt"}),
		}},
		{Parts: []*genai.Part{textPart("done")}},
	})
	env.write(t, "old.txt", "old\n")
	conv, _ := env.send(t, modeAgent, "reshuffle")
	got, _ := env.s.Open(conv)
	if len(got.PendingEdits) != 2 {
		t.Fatalf("pending = %+v", got.PendingEdits)
	}
	if err := env.s.ResolveAllEdits(conv, false); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(filepath.Join(env.root, "pkg", "new.txt")); err == nil {
		t.Fatal("rejected create must not write")
	}
	if env.read(t, "old.txt") != "old\n" {
		t.Fatal("rejected delete must keep the file")
	}
	if after, _ := env.s.Open(conv); len(after.PendingEdits) != 0 {
		t.Fatalf("pending after reject = %+v", after.PendingEdits)
	}
}

func TestAcceptAllThenRevertRestoresCreatedAndDeleted(t *testing.T) {
	env := newTestEnv(t, []scriptStep{
		{Parts: []*genai.Part{
			call("create_file", map[string]any{"path": "pkg/new.txt", "content": "hello\n"}),
			call("delete_file", map[string]any{"path": "old.txt"}),
		}},
		{Parts: []*genai.Part{textPart("done")}},
	})
	env.write(t, "old.txt", "old\n")
	conv, turn := env.send(t, modeAgent, "reshuffle")
	if err := env.s.ResolveAllEdits(conv, true); err != nil {
		t.Fatal(err)
	}
	if normalizeLF(env.read(t, "pkg/new.txt")) != "hello\n" {
		t.Fatal("created file missing")
	}
	if _, err := os.Stat(filepath.Join(env.root, "old.txt")); err == nil {
		t.Fatal("deleted file still there")
	}
	if err := env.s.RevertTo(conv, turn); err != nil {
		t.Fatal(err)
	}
	if env.read(t, "old.txt") != "old\n" {
		t.Fatal("deleted file not restored")
	}
	if _, err := os.Stat(filepath.Join(env.root, "pkg", "new.txt")); err == nil {
		t.Fatal("created file not removed")
	}
}

func TestLaterReadsSeeStagedContent(t *testing.T) {
	env := newTestEnv(t, []scriptStep{
		{Parts: []*genai.Part{call("replace_in_file", map[string]any{"path": "a.txt", "old": "one", "new": "two"})}},
		{Parts: []*genai.Part{call("read_file", map[string]any{"path": "a.txt"})}},
		{Parts: []*genai.Part{textPart("ok")}},
	})
	env.write(t, "a.txt", "one\n")
	env.send(t, modeAgent, "change it")
	reqs := env.model.requestsCopy()
	last := reqs[2].Contents[len(reqs[2].Contents)-1]
	got := last.Parts[0].FunctionResponse.Response["output"]
	if got != "two" {
		t.Fatalf("read after staging returned %q", got)
	}
}

func TestAskModeRefusesWriteTools(t *testing.T) {
	env := newTestEnv(t, []scriptStep{
		{Parts: []*genai.Part{call("create_file", map[string]any{"path": "x.txt", "content": "x"})}},
		{Parts: []*genai.Part{textPart("sorry")}},
	})
	conv, _ := env.send(t, modeAsk, "make a file")
	got, _ := env.s.Open(conv)
	if len(got.PendingEdits) != 0 {
		t.Fatal("ask mode must not stage edits")
	}
	reqs := env.model.requestsCopy()
	for _, decl := range reqs[0].Tools[0].FunctionDeclarations {
		if decl.Name == toolCreate || decl.Name == toolRun {
			t.Fatalf("ask mode offers %s", decl.Name)
		}
	}
	resp := reqs[1].Contents[2].Parts[0].FunctionResponse.Response
	if resp["error"] == nil {
		t.Fatalf("response = %+v", resp)
	}
}

func TestIterationLimit(t *testing.T) {
	var steps []scriptStep
	for range 5 {
		steps = append(steps, scriptStep{Parts: []*genai.Part{call("list_dir", map[string]any{})}})
	}
	env := newTestEnv(t, steps)
	env.s.settings = fixedSettings(`{"agent.maxIterations": 2}`)
	conv, _ := env.send(t, modeAsk, "loop forever")
	got, _ := env.s.Open(conv)
	if n := len(env.model.requestsCopy()); n != 2 {
		t.Fatalf("requests = %d, want 2", n)
	}
	if !strings.Contains(textOf(got.Turns[1].Parts, "text"), "Stopped after 2 tool iterations") {
		t.Fatalf("parts = %+v", got.Turns[1].Parts)
	}
	if len(env.log.ofType(eventNotice)) == 0 {
		t.Fatal("no notice about the limit")
	}
}

func TestRetryOn429And503(t *testing.T) {
	env := newTestEnv(t, []scriptStep{
		{Error: &scriptError{Code: 429, Status: "RESOURCE_EXHAUSTED", Message: "quota"}},
		{Error: &scriptError{Code: 503, Status: "UNAVAILABLE", Message: "overloaded"}},
		{Parts: []*genai.Part{textPart("hello")}},
	})
	conv, _ := env.send(t, modeAsk, "hi")
	retries := env.log.ofType(eventRetry)
	if len(retries) != 2 || retries[0].Retry.Attempt != 1 || retries[1].Retry.Attempt != 2 {
		t.Fatalf("retries = %+v", retries)
	}
	got, _ := env.s.Open(conv)
	if got.Turns[1].Error != "" || textOf(got.Turns[1].Parts, "text") != "hello" {
		t.Fatalf("turn = %+v", got.Turns[1])
	}
}

func TestThinkingErrorFallsBackToDefault(t *testing.T) {
	env := newTestEnv(t, []scriptStep{
		{Error: &scriptError{Code: 400, Status: "INVALID_ARGUMENT", Message: "Thinking level LOW is not supported for this model"}},
		{Parts: []*genai.Part{textPart("fine")}},
	})
	conv, _ := env.send(t, modeAsk, "hi")
	reqs := env.model.requestsCopy()
	if len(reqs) != 2 {
		t.Fatalf("requests = %d", len(reqs))
	}
	if reqs[0].Thinking.ThinkingLevel == "" {
		t.Fatal("first request should carry the level")
	}
	if cfg := reqs[1].Thinking; cfg == nil || cfg.ThinkingLevel != "" || cfg.ThinkingBudget != nil || !cfg.IncludeThoughts {
		t.Fatalf("fallback config = %+v", cfg)
	}
	if len(env.log.ofType(eventNotice)) != 1 {
		t.Fatalf("notices = %+v", env.log.ofType(eventNotice))
	}
	if got, _ := env.s.Open(conv); got.Turns[1].Error != "" {
		t.Fatalf("turn error = %q", got.Turns[1].Error)
	}
}

func TestOtherAPIErrorEndsTurnWithMessage(t *testing.T) {
	env := newTestEnv(t, []scriptStep{
		{Error: &scriptError{Code: 400, Status: "INVALID_ARGUMENT", Message: "API key not valid"}},
	})
	conv, _ := env.send(t, modeAsk, "hi")
	got, _ := env.s.Open(conv)
	if !strings.Contains(got.Turns[1].Error, "400") || !strings.Contains(got.Turns[1].Error, "API key not valid") {
		t.Fatalf("error = %q", got.Turns[1].Error)
	}
	if len(env.log.ofType(eventError)) != 1 {
		t.Fatal("no error event")
	}
}

func TestStopCancelsImmediatelyAndKeepsPartialText(t *testing.T) {
	env := newTestEnv(t, []scriptStep{{Parts: []*genai.Part{textPart("partial answer ")}, Block: true}})
	conv, err := env.s.NewConversation()
	if err != nil {
		t.Fatal(err)
	}
	if _, err := env.s.Send(SendRequest{ConversationID: conv, Text: "hi", Mode: modeAsk, Model: "gemini-3-pro-preview"}); err != nil {
		t.Fatal(err)
	}
	env.log.waitFor(t, "streamed text", func(evs []AgentEvent) bool {
		for _, e := range evs {
			if e.Type == eventText {
				return true
			}
		}
		return false
	})
	start := time.Now()
	if err := env.s.Stop(conv); err != nil {
		t.Fatal(err)
	}
	env.log.waitType(t, eventTurnEnd, 1)
	if time.Since(start) > 2*time.Second {
		t.Fatal("Stop took too long")
	}
	if end := env.log.ofType(eventTurnEnd)[0]; !end.Stopped || end.Error != "" {
		t.Fatalf("turn-end = %+v", end)
	}
	got, _ := env.s.Open(conv)
	if got.Running || !got.Turns[1].Stopped || textOf(got.Turns[1].Parts, "text") != "partial answer " {
		t.Fatalf("conversation = %+v", got)
	}
	if h := env.s.convos[conv].historyCopy(); len(h) != 2 || h[1].Parts[0].Text != "partial answer " {
		t.Fatalf("history = %+v", h)
	}

	env.model.mu.Lock()
	env.model.steps = []scriptStep{{Parts: []*genai.Part{textPart("again")}}}
	env.model.mu.Unlock()
	env.sendIn(t, conv, modeAsk, "retry")
}

func TestToolErrorsGoBackToTheModel(t *testing.T) {
	env := newTestEnv(t, []scriptStep{
		{Parts: []*genai.Part{call("read_file", map[string]any{"path": "missing.go"})}},
		{Parts: []*genai.Part{textPart("it does not exist")}},
	})
	conv, _ := env.send(t, modeAsk, "read it")
	reqs := env.model.requestsCopy()
	resp := reqs[1].Contents[2].Parts[0].FunctionResponse.Response
	if msg, _ := resp["error"].(string); !strings.Contains(msg, "not found") {
		t.Fatalf("response = %+v", resp)
	}
	got, _ := env.s.Open(conv)
	tool := got.Turns[1].Parts[0].Tool
	if tool.Status != statusError {
		t.Fatalf("tool = %+v", tool)
	}
}

func TestCommandConfirmationFlow(t *testing.T) {
	steps := func() []scriptStep {
		return []scriptStep{
			{Parts: []*genai.Part{call("run_command", map[string]any{"command": "go test ./..."})}},
			{Parts: []*genai.Part{textPart("done")}},
		}
	}
	env := newTestEnv(t, steps())
	env.runner.res = commandResult{Output: "\x1b[32mok\x1b[0m pkg 0.1s\r\n", ExitCode: 0}
	conv, err := env.s.NewConversation()
	if err != nil {
		t.Fatal(err)
	}
	if _, err := env.s.Send(SendRequest{ConversationID: conv, Text: "run tests", Mode: modeAgent, Model: "gemini-3-pro-preview"}); err != nil {
		t.Fatal(err)
	}
	var req Confirmation
	env.log.waitFor(t, "confirmation", func(evs []AgentEvent) bool {
		for _, e := range evs {
			if e.Tool != nil && e.Tool.Status == statusAwaiting {
				req = *e.Tool.Confirm
				return true
			}
		}
		return false
	})
	if req.Kind != confirmCommand || req.Command != "go test ./..." || req.RequestID == "" {
		t.Fatalf("confirmation = %+v", req)
	}
	if len(env.runner.commands()) != 0 {
		t.Fatal("the command ran before the user answered")
	}
	if err := env.s.Resolve(conv, req.RequestID, decisionAlways); err != nil {
		t.Fatal(err)
	}
	env.log.waitType(t, eventTurnEnd, 1)
	if cmds := env.runner.commands(); len(cmds) != 1 || cmds[0] != "go test ./..." {
		t.Fatalf("commands = %v", cmds)
	}
	resp := env.model.requestsCopy()[1].Contents[2].Parts[0].FunctionResponse.Response
	if out, _ := resp["output"].(string); out != "exit code: 0\nok pkg 0.1s" {
		t.Fatalf("output = %q", out)
	}

	// "always" is remembered, also across a restart: the next run skips the question.
	restarted := newTestEnvAt(t, steps(), env.root, env.data)
	restarted.runner.res = commandResult{Output: "ok"}
	restarted.send(t, modeAgent, "run tests again")
	if len(restarted.runner.commands()) != 1 {
		t.Fatalf("allowlisted command did not run: %v", restarted.runner.commands())
	}
	for _, e := range restarted.log.all() {
		if e.Tool != nil && e.Tool.Status == statusAwaiting {
			t.Fatal("an allowlisted command must not ask")
		}
	}
}

func TestCommandDenied(t *testing.T) {
	env := newTestEnv(t, []scriptStep{
		{Parts: []*genai.Part{call("run_command", map[string]any{"command": "rm -rf /"})}},
		{Parts: []*genai.Part{textPart("ok, not running it")}},
	})
	conv, _ := env.s.NewConversation()
	if _, err := env.s.Send(SendRequest{ConversationID: conv, Text: "clean", Mode: modeAgent, Model: "gemini-3-pro-preview"}); err != nil {
		t.Fatal(err)
	}
	var req Confirmation
	env.log.waitFor(t, "confirmation", func(evs []AgentEvent) bool {
		for _, e := range evs {
			if e.Tool != nil && e.Tool.Status == statusAwaiting {
				req = *e.Tool.Confirm
				return true
			}
		}
		return false
	})
	if err := env.s.Resolve(conv, req.RequestID, decisionDeny); err != nil {
		t.Fatal(err)
	}
	env.log.waitType(t, eventTurnEnd, 1)
	if len(env.runner.commands()) != 0 {
		t.Fatal("a denied command ran")
	}
	got, _ := env.s.Open(conv)
	if tool := got.Turns[1].Parts[0].Tool; tool.Status != statusDenied {
		t.Fatalf("tool = %+v", tool)
	}
}

func TestCompactionKeepsCurrentTurnAndSignatures(t *testing.T) {
	env := newTestEnv(t, []scriptStep{{Parts: []*genai.Part{textPart("ok")}}})
	env.model.models[0].InputTokenLimit = 2000
	big := strings.Repeat("x", 4000)
	conv, _ := env.s.NewConversation()
	c, _ := env.s.conversation(conv)
	c.hist = history{
		{Role: "user", Parts: []*genai.Part{textPart("first question")}},
		{Role: "model", Parts: []*genai.Part{{Text: "thinking", Thought: true}, {FunctionCall: &genai.FunctionCall{Name: "read_file", Args: map[string]any{"path": "a"}}}}},
		{Role: "user", Parts: []*genai.Part{{FunctionResponse: &genai.FunctionResponse{Name: "read_file", Response: map[string]any{"output": big}}}}},
		{Role: "model", Parts: []*genai.Part{textPart("answer one " + big)}},
		{Role: "user", Parts: []*genai.Part{textPart("second question")}},
		{Role: "model", Parts: []*genai.Part{textPart("answer two " + big)}},
	}
	env.sendIn(t, conv, modeAsk, "third question")
	req := env.model.requestsCopy()[0]
	first := req.Contents[0]
	if !strings.Contains(first.Parts[0].Text, omittedTurns) {
		t.Fatalf("oldest turns were not dropped: %+v", first.Parts[0])
	}
	last := req.Contents[len(req.Contents)-1]
	if last.Role != "user" || last.Parts[len(last.Parts)-1].Text != "third question" {
		t.Fatalf("the current message must stay last: %+v", last)
	}
	if len(env.log.ofType(eventNotice)) == 0 {
		t.Fatal("no compaction notice")
	}
}

func TestShrinkOldDropsThoughtsAndBigResults(t *testing.T) {
	big := strings.Repeat("x", 3000)
	h := history{
		{Role: "user", Parts: []*genai.Part{textPart("q1")}},
		{Role: "model", Parts: []*genai.Part{{Text: "t", Thought: true}, {FunctionCall: &genai.FunctionCall{Name: "f"}, ThoughtSignature: []byte("s")}}},
		{Role: "user", Parts: []*genai.Part{{FunctionResponse: &genai.FunctionResponse{Name: "f", Response: map[string]any{"output": big}}}}},
		{Role: "model", Parts: []*genai.Part{textPart("a1")}},
		{Role: "user", Parts: []*genai.Part{textPart("q2")}},
		{Role: "model", Parts: []*genai.Part{{Text: "current thought", Thought: true}, textPart("a2")}},
	}
	out, changed := shrinkOld(h)
	if !changed || len(out[1].Parts) != 1 || out[1].Parts[0].FunctionCall == nil || string(out[1].Parts[0].ThoughtSignature) != "s" {
		t.Fatalf("old model content = %+v", out[1])
	}
	if out[2].Parts[0].FunctionResponse.Response["output"] != omittedResult {
		t.Fatal("big result kept")
	}
	if len(out[5].Parts) != 2 {
		t.Fatal("the current turn must stay intact")
	}
	if h[2].Parts[0].FunctionResponse.Response["output"] != big {
		t.Fatal("the original history was modified")
	}
}
