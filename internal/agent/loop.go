package agent

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"runtime/debug"
	"strings"
	"sync"
	"time"

	"google.golang.org/genai"

	"github.com/Zennixxx/project-zen-editor/internal/events"
	"github.com/Zennixxx/project-zen-editor/internal/logx"
)

const (
	maxRetries     = 5
	maxModelOutput = 100_000
)

// Send starts a model turn in the background and returns the id of the new user turn.
func (s *Service) Send(req SendRequest) (string, error) {
	text := strings.TrimSpace(req.Text)
	if text == "" {
		return "", errors.New("the message is empty")
	}
	if req.Mode != modeAsk && req.Mode != modeAgent {
		return "", fmt.Errorf("unknown mode %q", req.Mode)
	}
	c, err := s.conversation(req.ConversationID)
	if err != nil {
		return "", err
	}
	cfg := loadAgentSettings(s.settings)
	model, thinking := req.Model, req.Thinking
	if model == "" {
		model, thinking = cfg.Model, cfg.Thinking
	}
	if model == "" {
		return "", errors.New("no model is selected")
	}
	setupCtx, cancelSetup := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancelSetup()
	client, err := s.clientFor(setupCtx)
	if err != nil {
		return "", err
	}
	s.mu.Lock()
	root := s.root
	s.mu.Unlock()
	g, err := newGuard(root)
	if err != nil {
		return "", err
	}

	c.mu.Lock()
	if c.running {
		c.mu.Unlock()
		return "", errBusy
	}
	if len(c.overlay.list()) > 0 {
		c.mu.Unlock()
		return "", errors.New("accept or reject the pending edits first")
	}
	c.running = true
	c.mu.Unlock()
	started := false
	defer func() {
		if !started {
			c.mu.Lock()
			c.running = false
			c.mu.Unlock()
		}
	}()

	env := &toolEnv{
		guard: g, overlay: &c.overlay, mode: req.Mode, runner: s.runner, rg: s.rg,
		commandTimeout: time.Duration(cfg.CommandTimeout) * time.Second,
		allowed:        func(command string) bool { return s.commandAllowed(command, cfg.Allowlist) },
	}
	content, notes := env.userContent(req.Context, text)

	userID := newID()
	ctx, cancel := context.WithCancel(context.Background())
	c.mu.Lock()
	c.checkpoints = append(c.checkpoints, &checkpoint{
		TurnID: userID, HistoryLen: len(c.hist), TurnLen: len(c.turns), Files: map[string]*fileSnapshot{},
	})
	c.turns = append(c.turns,
		Turn{ID: userID, Role: "user", Parts: []Part{{Kind: "text", Text: text}}, Context: req.Context},
		Turn{ID: userID + "-m", Role: "model", Parts: []Part{}},
	)
	c.hist = append(c.hist, content)
	c.model, c.mode, c.thinking = model, req.Mode, thinking
	if c.title == "" {
		c.title = titleFrom(text)
	}
	c.updated = s.now()
	c.cancel = cancel
	c.mu.Unlock()
	started = true

	r := &turnRun{
		s: s, c: c, ctx: ctx, cancel: cancel, client: client, env: env,
		model: model, level: thinking, mode: req.Mode, turnID: userID + "-m", maxIter: cfg.MaxIterations, notes: notes,
	}
	r.batch = newBatcher(batchInterval, func(kind, text string) {
		s.send(c, AgentEvent{TurnID: r.turnID, Type: kind, Text: text})
	})
	env.confirm = r.confirm
	s.save(c)
	s.emit(events.AgentConversations)
	logx.Go("agent.turn", r.run)
	return userID, nil
}

// turnRun is one model turn: the loop of requests and tool calls.
type turnRun struct {
	s      *Service
	c      *convo
	ctx    context.Context
	cancel context.CancelFunc
	client modelClient
	env    *toolEnv
	batch  *batcher

	model, level, mode string
	turnID             string
	maxIter            int
	notes              []string
	// thinkingReset is set once the API rejected the thinking config.
	thinkingReset bool
	callCounter   int
}

// Thought and Text implement streamSink.
func (r *turnRun) Thought(delta string) {
	r.c.appendDelta("thought", delta)
	r.batch.add(eventThought, delta)
}

func (r *turnRun) Text(delta string) {
	r.c.appendDelta("text", delta)
	r.batch.add(eventText, delta)
}

func (r *turnRun) emit(ev AgentEvent) {
	r.batch.flush()
	ev.TurnID = r.turnID
	r.s.send(r.c, ev)
}

func (r *turnRun) notice(text string) {
	r.emit(AgentEvent{Type: eventNotice, Notice: text})
}

func (r *turnRun) run() {
	var stopped bool
	var runErr error
	defer func() {
		if p := recover(); p != nil {
			slog.Error("agent turn panic", "panic", p, "stack", string(debug.Stack()))
			runErr = fmt.Errorf("internal error: %v", p)
		}
		r.finish(stopped, runErr)
	}()
	r.emit(AgentEvent{Type: eventTurnStart})
	for _, note := range r.notes {
		r.notice(note)
	}
	stopped, runErr = r.loop()
}

func (r *turnRun) finish(stopped bool, err error) {
	r.batch.flush()
	c := r.c
	c.mu.Lock()
	turn := &c.turns[len(c.turns)-1]
	turn.Stopped = stopped
	if err != nil {
		turn.Error = err.Error()
	}
	for i := range turn.Parts {
		if tool := turn.Parts[i].Tool; tool != nil && (tool.Status == statusRunning || tool.Status == statusAwaiting) {
			tool.Status, tool.Summary, tool.Confirm = statusError, "stopped", nil
		}
	}
	c.running = false
	c.cancel = nil
	c.pending = map[string]*pendingRequest{}
	c.updated = r.s.now()
	c.mu.Unlock()
	r.cancel()

	if err != nil {
		r.emit(AgentEvent{Type: eventError, Error: err.Error()})
	}
	r.emit(AgentEvent{Type: eventEdits, Edits: c.overlay.list()})
	r.s.save(c)
	r.emit(AgentEvent{Type: eventTurnEnd, Stopped: stopped, Error: errText(err)})
	r.s.emit(events.AgentConversations)
}

func errText(err error) string {
	if err == nil {
		return ""
	}
	return err.Error()
}

func (r *turnRun) thinking() *genai.ThinkingConfig {
	if r.thinkingReset {
		return r.s.caps.defaultThinking(r.model)
	}
	return r.s.caps.thinkingConfig(r.model, r.level)
}

func (r *turnRun) loop() (stopped bool, err error) {
	limit := r.s.inputLimit(r.model)
	tools := toolsFor(r.mode)
	for range r.maxIter {
		if r.ctx.Err() != nil {
			return true, nil
		}
		r.fit(limit)
		contents := r.c.historyCopy()
		res, genErr := r.generate(generateRequest{
			Model: r.model, System: systemPrompt(r.mode, r.env.guard.root, r.s.shellName(), r.s.now()),
			Contents: contents, Tools: tools, Thinking: r.thinking(),
		})
		if res.Usage != nil {
			usage := toUsage(res.Usage)
			r.c.setUsage(usage)
			r.c.setTokenCount(usage.Prompt, len(contents))
			r.emit(AgentEvent{Type: eventUsage, Usage: usage})
		}
		if genErr != nil {
			// A call without its response would break the next request, so only text is kept.
			if kept := withoutCalls(res.Parts); len(kept) > 0 {
				r.c.appendHistory(&genai.Content{Role: genai.RoleModel, Parts: kept})
			}
			if r.ctx.Err() != nil {
				return true, nil
			}
			return false, formatAPIError(genErr)
		}
		if len(res.Parts) == 0 {
			return false, errors.New("the model returned an empty response")
		}
		r.c.appendHistory(&genai.Content{Role: genai.RoleModel, Parts: res.Parts})
		r.s.save(r.c)

		var calls []*genai.FunctionCall
		for _, p := range res.Parts {
			if p.FunctionCall != nil {
				calls = append(calls, p.FunctionCall)
			}
		}
		if len(calls) == 0 {
			return false, nil
		}
		r.c.appendHistory(&genai.Content{Role: genai.RoleUser, Parts: r.runTools(calls)})
		r.s.save(r.c)
		if r.ctx.Err() != nil {
			return true, nil
		}
	}
	msg := fmt.Sprintf("Stopped after %d tool iterations. Send a message to continue.", r.maxIter)
	r.Text(msg)
	r.c.appendHistory(&genai.Content{Role: genai.RoleModel, Parts: []*genai.Part{genai.NewPartFromText(msg)}})
	r.notice("The iteration limit was reached.")
	return false, nil
}

func withoutCalls(parts []*genai.Part) []*genai.Part {
	var out []*genai.Part
	for _, p := range parts {
		if p.FunctionCall == nil {
			out = append(out, p)
		}
	}
	return out
}

func toUsage(m *genai.GenerateContentResponseUsageMetadata) *Usage {
	return &Usage{
		Prompt: int(m.PromptTokenCount), Candidates: int(m.CandidatesTokenCount), Thoughts: int(m.ThoughtsTokenCount),
		Cached: int(m.CachedContentTokenCount), Total: int(m.TotalTokenCount),
	}
}

func asAPIError(err error) (genai.APIError, bool) {
	var value genai.APIError
	if errors.As(err, &value) {
		return value, true
	}
	var ptr *genai.APIError
	if errors.As(err, &ptr) && ptr != nil {
		return *ptr, true
	}
	return genai.APIError{}, false
}

func formatAPIError(err error) error {
	api, ok := asAPIError(err)
	if !ok {
		return err
	}
	msg := fmt.Sprintf("Gemini API error %d", api.Code)
	if api.Status != "" {
		msg += " (" + api.Status + ")"
	}
	if api.Message != "" {
		msg += ": " + api.Message
	}
	return errors.New(msg)
}

// isThinkingError recognizes a rejected thinking config.
func isThinkingError(api genai.APIError) bool {
	return api.Code == 400 && (api.Status == "" || api.Status == "INVALID_ARGUMENT") &&
		strings.Contains(strings.ToLower(api.Message), "thinking")
}

func hasExplicitThinking(cfg *genai.ThinkingConfig) bool {
	return cfg != nil && (cfg.ThinkingBudget != nil || cfg.ThinkingLevel != "")
}

// generate sends one request, falling back to the model's default thinking when
// the config is rejected and backing off on 429 and 503.
func (r *turnRun) generate(req generateRequest) (generateResult, error) {
	attempt := 0
	for {
		res, err := r.client.Generate(r.ctx, req, r)
		if err == nil || r.ctx.Err() != nil {
			return res, err
		}
		api, ok := asAPIError(err)
		if !ok {
			return res, err
		}
		if isThinkingError(api) && !r.thinkingReset && hasExplicitThinking(req.Thinking) {
			r.thinkingReset = true
			req.Thinking = r.thinking()
			r.notice("The thinking setting was rejected by the model; using its default instead.")
			continue
		}
		if (api.Code == 429 || api.Code == 503) && len(res.Parts) == 0 && attempt < maxRetries {
			attempt++
			delay := r.s.retryBase << (attempt - 1)
			reason := "rate limit reached"
			if api.Code == 503 {
				reason = "the model is overloaded"
			}
			r.emit(AgentEvent{Type: eventRetry, Retry: &Retry{Attempt: attempt, DelaySec: int(delay.Seconds()), Reason: reason}})
			select {
			case <-time.After(delay):
			case <-r.ctx.Done():
				return res, r.ctx.Err()
			}
			continue
		}
		return res, err
	}
}

// fit compacts the history when it nears the model's input limit.
func (r *turnRun) fit(limit int) {
	target := int(float64(limit) * fitRatio)
	if r.c.contextEstimate() < target {
		return
	}
	hist := r.c.historyCopy()
	small, changed := shrinkOld(hist)
	count := func(h history) int {
		n, err := r.client.CountTokens(r.ctx, r.model, h)
		if err != nil {
			return estimateTokens(h)
		}
		return n
	}
	n := count(small)
	removed := 0
	for range 5 {
		est := estimateTokens(small)
		if n <= target || est == 0 {
			break
		}
		scale := float64(n) / float64(est)
		dropped := false
		for float64(estimateTokens(small))*scale > float64(target) {
			next, k := dropOldestTurn(small)
			if k == 0 {
				break
			}
			small, removed, dropped = next, removed+k, true
		}
		if !dropped {
			break
		}
		changed = true
		n = count(small)
	}
	if !changed {
		return
	}
	r.c.replaceHistory(small, removed)
	r.notice("Older messages were compacted to fit the context window.")
}

func (r *turnRun) toolEvent(tc ToolCall) {
	r.batch.flush()
	r.c.upsertTool(tc)
	r.emit(AgentEvent{Type: eventTool, Tool: copyToolCall(tc)})
}

func copyToolCall(tc ToolCall) *ToolCall {
	if tc.Confirm != nil {
		conf := *tc.Confirm
		tc.Confirm = &conf
	}
	return &tc
}

// confirm asks the user and blocks until they answer or the turn is stopped.
func (r *turnRun) confirm(ctx context.Context, conf Confirmation) (string, error) {
	tc := toolFromContext(ctx)
	conf.RequestID = newID()
	req := r.c.newPendingRequest(conf)
	defer r.c.removePending(conf.RequestID)
	tc.Status = statusAwaiting
	asked := conf
	tc.Confirm = &asked
	r.toolEvent(*tc)
	select {
	case decision := <-req.decision:
		asked.Decision = decision
		tc.Status = statusRunning
		r.toolEvent(*tc)
		return decision, nil
	case <-ctx.Done():
		return "", errors.New("stopped by the user")
	}
}

type toolCtxKey struct{}

func toolFromContext(ctx context.Context) *ToolCall {
	tc, _ := ctx.Value(toolCtxKey{}).(*ToolCall)
	return tc
}

// runTools executes the calls of one model reply. Read-only calls run in parallel;
// anything that changes state runs in order. The responses keep the order of the calls.
func (r *turnRun) runTools(calls []*genai.FunctionCall) []*genai.Part {
	ids := make([]string, len(calls))
	parallel := len(calls) > 1
	for i, fc := range calls {
		ids[i] = fc.ID
		if ids[i] == "" {
			r.callCounter++
			ids[i] = fmt.Sprintf("%s-call-%d", r.turnID, r.callCounter)
		}
		if !readOnlyTool(fc.Name) {
			parallel = false
		}
	}
	parts := make([]*genai.Part, len(calls))
	if !parallel {
		for i, fc := range calls {
			parts[i] = r.execCall(fc, r.startCall(fc, ids[i]))
		}
		return parts
	}
	started := make([]*ToolCall, len(calls))
	for i, fc := range calls {
		started[i] = r.startCall(fc, ids[i])
	}
	var wg sync.WaitGroup
	for i, fc := range calls {
		wg.Add(1)
		logx.Go("agent.tool", func() {
			defer wg.Done()
			parts[i] = r.execCall(fc, started[i])
		})
	}
	wg.Wait()
	return parts
}

// startCall shows a tool call in the chat before it runs.
func (r *turnRun) startCall(fc *genai.FunctionCall, id string) *ToolCall {
	tc := &ToolCall{ID: id, Name: fc.Name, Args: marshalArgs(fc.Args), Status: statusRunning}
	r.toolEvent(*tc)
	return tc
}

func (r *turnRun) execCall(fc *genai.FunctionCall, tc *ToolCall) (part *genai.Part) {
	var out toolOutcome
	func() {
		defer func() {
			if p := recover(); p != nil {
				slog.Error("tool panic", "tool", fc.Name, "panic", p, "stack", string(debug.Stack()))
				out = fail("internal error in %s: %v", fc.Name, p)
			}
		}()
		out = r.env.exec(context.WithValue(r.ctx, toolCtxKey{}, tc), fc.Name, fc.Args)
	}()
	if r.ctx.Err() != nil && out.status != statusDenied {
		out.status = statusError
		if out.summary == "" || out.summary == "exit 0" {
			out.summary = "stopped"
		}
	}
	tc.Status, tc.Summary, tc.Result = out.status, out.summary, preview(out.output)
	r.toolEvent(*tc)
	if out.edited {
		r.emit(AgentEvent{Type: eventEdits, Edits: r.c.overlay.list()})
	}

	response := map[string]any{}
	text := truncateEnd(out.output, maxModelOutput)
	if (out.status == statusError || out.status == statusDenied) && out.extra == nil {
		response["error"] = text
	} else {
		response["output"] = text
		for k, v := range out.extra {
			response[k] = v
		}
	}
	part = genai.NewPartFromFunctionResponse(fc.Name, response)
	part.FunctionResponse.ID = fc.ID
	return part
}
