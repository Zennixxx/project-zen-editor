package agent

import (
	"context"
	"errors"
	"fmt"
	"maps"
	"strings"
	"sync"
	"time"

	"google.golang.org/genai"
)

// pendingRequest is a confirmation waiting for the user.
type pendingRequest struct {
	conf     Confirmation
	decision chan string
}

// convo is one conversation in memory.
type convo struct {
	id      string
	overlay overlay

	mu          sync.Mutex
	title       string
	model       string
	mode        string
	thinking    string
	updated     time.Time
	turns       []Turn
	hist        history
	checkpoints []*checkpoint
	// promptTokens is the API's count for the first tokensLen contents of hist.
	promptTokens int
	tokensLen    int
	running      bool
	cancel       context.CancelFunc
	pending      map[string]*pendingRequest
}

func newConvo(id string) *convo {
	return &convo{id: id, mode: modeAsk, updated: time.Now(), pending: map[string]*pendingRequest{}}
}

func convoFromStored(st *stored, ckpts []*checkpoint) *convo {
	c := newConvo(st.ID)
	c.title, c.model, c.mode, c.thinking = st.Title, st.Model, st.Mode, st.Thinking
	c.updated = st.Updated
	c.turns, c.hist, c.checkpoints = st.Turns, st.History, ckpts
	c.promptTokens, c.tokensLen = st.PromptTokens, st.HistoryTokensLen
	if c.mode == "" {
		c.mode = modeAsk
	}
	c.overlay.restore(st.Edits)
	c.repairInterrupted()
	return c
}

// repairInterrupted makes a conversation that was cut off by a crash usable again.
func (c *convo) repairInterrupted() {
	for i := range c.turns {
		for j := range c.turns[i].Parts {
			tool := c.turns[i].Parts[j].Tool
			if tool != nil && (tool.Status == statusRunning || tool.Status == statusAwaiting) {
				tool.Status, tool.Summary = statusError, "interrupted"
				tool.Confirm = nil
			}
		}
	}
	if n := len(c.hist); n > 0 && c.hist[n-1].Role == genai.RoleModel {
		var responses []*genai.Part
		for _, p := range c.hist[n-1].Parts {
			if p.FunctionCall != nil {
				resp := genai.NewPartFromFunctionResponse(p.FunctionCall.Name, map[string]any{"error": "interrupted before the tool ran"})
				resp.FunctionResponse.ID = p.FunctionCall.ID
				responses = append(responses, resp)
			}
		}
		if len(responses) > 0 {
			c.hist = append(c.hist, &genai.Content{Role: genai.RoleUser, Parts: responses})
		}
	}
}

// snapshot copies the conversation for the frontend.
func (c *convo) snapshot() Conversation {
	c.mu.Lock()
	defer c.mu.Unlock()
	turns := make([]Turn, len(c.turns))
	for i, t := range c.turns {
		turns[i] = copyTurn(t)
	}
	return Conversation{
		ID: c.id, Title: c.title, Model: c.model, Mode: c.mode, Thinking: c.thinking,
		Turns: turns, PendingEdits: c.overlay.list(), Running: c.running,
	}
}

func copyTurn(t Turn) Turn {
	out := t
	out.Parts = make([]Part, len(t.Parts))
	for i, p := range t.Parts {
		out.Parts[i] = p
		if p.Tool != nil {
			tool := *p.Tool
			if tool.Confirm != nil {
				conf := *tool.Confirm
				tool.Confirm = &conf
			}
			out.Parts[i].Tool = &tool
		}
	}
	out.Context = append([]ContextItem(nil), t.Context...)
	if t.Usage != nil {
		usage := *t.Usage
		out.Usage = &usage
	}
	return out
}

// stored builds the on-disk form. Callers must not hold c.mu.
func (c *convo) stored() (*stored, []*checkpoint) {
	c.mu.Lock()
	defer c.mu.Unlock()
	turns := make([]Turn, len(c.turns))
	for i, t := range c.turns {
		turns[i] = copyTurn(t)
	}
	ckpts := make([]*checkpoint, len(c.checkpoints))
	for i, cp := range c.checkpoints {
		clone := *cp
		clone.Files = maps.Clone(cp.Files)
		ckpts[i] = &clone
	}
	return &stored{
		ID: c.id, Title: c.title, Model: c.model, Mode: c.mode, Thinking: c.thinking, Updated: c.updated,
		Turns: turns, Edits: c.overlay.snapshot(), History: append(history(nil), c.hist...),
		PromptTokens: c.promptTokens, HistoryTokensLen: c.tokensLen,
	}, ckpts
}

// lastModelTurn returns the id of the newest model turn, or "".
func (c *convo) lastModelTurnID() string {
	c.mu.Lock()
	defer c.mu.Unlock()
	for i := len(c.turns) - 1; i >= 0; i-- {
		if c.turns[i].Role == "model" {
			return c.turns[i].ID
		}
	}
	return ""
}

// appendDelta adds streamed text to the running model turn, merging it into the last part of the same kind.
func (c *convo) appendDelta(kind, delta string) {
	c.mu.Lock()
	defer c.mu.Unlock()
	t := &c.turns[len(c.turns)-1]
	if n := len(t.Parts); n > 0 && t.Parts[n-1].Kind == kind {
		t.Parts[n-1].Text += delta
		return
	}
	t.Parts = append(t.Parts, Part{Kind: kind, Text: delta})
}

// upsertTool adds a tool part to the running model turn or replaces the one with the same id.
func (c *convo) upsertTool(tc ToolCall) {
	c.mu.Lock()
	defer c.mu.Unlock()
	t := &c.turns[len(c.turns)-1]
	for i := range t.Parts {
		if t.Parts[i].Tool != nil && t.Parts[i].Tool.ID == tc.ID {
			t.Parts[i].Tool = &tc
			return
		}
	}
	t.Parts = append(t.Parts, Part{Kind: "tool", Tool: &tc})
}

func (c *convo) setUsage(u *Usage) {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.turns[len(c.turns)-1].Usage = u
}

func (c *convo) appendHistory(contents ...*genai.Content) {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.hist = append(c.hist, contents...)
}

func (c *convo) historyCopy() history {
	c.mu.Lock()
	defer c.mu.Unlock()
	return append(history(nil), c.hist...)
}

// replaceHistory swaps in a compacted history that dropped removed contents from the front.
func (c *convo) replaceHistory(h history, removed int) {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.hist = h
	for _, cp := range c.checkpoints {
		cp.HistoryLen = max(cp.HistoryLen-removed, 0)
	}
	c.promptTokens, c.tokensLen = 0, 0
}

func (c *convo) setTokenCount(prompt, length int) {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.promptTokens, c.tokensLen = prompt, length
}

// contextEstimate approximates the size of the history: the API's last count plus an estimate for what came after.
func (c *convo) contextEstimate() int {
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.promptTokens > 0 && c.tokensLen <= len(c.hist) {
		return c.promptTokens + estimateTokens(c.hist[c.tokensLen:])
	}
	return estimateTokens(c.hist)
}

// newPendingRequest registers a confirmation and returns the channel the decision arrives on.
func (c *convo) newPendingRequest(conf Confirmation) *pendingRequest {
	c.mu.Lock()
	defer c.mu.Unlock()
	req := &pendingRequest{conf: conf, decision: make(chan string, 1)}
	c.pending[conf.RequestID] = req
	return req
}

func (c *convo) removePending(id string) {
	c.mu.Lock()
	defer c.mu.Unlock()
	delete(c.pending, id)
}

// answer delivers the user's decision to a waiting tool.
func (c *convo) answer(requestID, decision string) (Confirmation, error) {
	c.mu.Lock()
	defer c.mu.Unlock()
	req, ok := c.pending[requestID]
	if !ok {
		return Confirmation{}, fmt.Errorf("no pending request %q", requestID)
	}
	if decision == decisionAlways && req.conf.Kind != confirmCommand {
		decision = decisionAllow
	}
	delete(c.pending, requestID)
	req.decision <- decision
	return req.conf, nil
}

// titleFrom derives a conversation title from the first message.
func titleFrom(text string) string {
	line, _, _ := strings.Cut(strings.TrimSpace(text), "\n")
	line = strings.Join(strings.Fields(line), " ")
	runes := []rune(line)
	if len(runes) > 60 {
		line = string(runes[:60]) + "…"
	}
	if line == "" {
		return "New chat"
	}
	return line
}

var errBusy = errors.New("a turn is already running in this conversation")
