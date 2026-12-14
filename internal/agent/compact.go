package agent

import (
	"encoding/json"

	"google.golang.org/genai"
)

const (
	omittedResult  = "[result omitted to save context]"
	omittedTurns   = "[Earlier conversation omitted to save context.]"
	bigResultChars = 1000
	// fitRatio is the share of the model's input limit the history may use before it is compacted.
	fitRatio = 0.8
)

// hasUserText reports whether c is a user message with text, which starts a turn.
func hasUserText(c *genai.Content) bool {
	if c.Role != genai.RoleUser {
		return false
	}
	for _, p := range c.Parts {
		if p.Text != "" && p.FunctionResponse == nil {
			return true
		}
	}
	return false
}

// currentTurnStart is the index of the latest user message. Gemini 3 checks
// thought signatures from there on, so everything before it may be shrunk.
func currentTurnStart(h history) int {
	for i := len(h) - 1; i >= 0; i-- {
		if hasUserText(h[i]) {
			return i
		}
	}
	return 0
}

// estimateTokens is a rough size of contents, about four characters per token.
func estimateTokens(h history) int {
	n := 0
	for _, c := range h {
		for _, p := range c.Parts {
			n += len(p.Text) + len(p.ThoughtSignature)*4/3
			if p.FunctionCall != nil {
				n += len(p.FunctionCall.Name) + jsonLen(p.FunctionCall.Args)
			}
			if p.FunctionResponse != nil {
				n += len(p.FunctionResponse.Name) + jsonLen(p.FunctionResponse.Response)
			}
			if p.InlineData != nil {
				n += len(p.InlineData.Data) / 2
			}
		}
	}
	return n/4 + 1
}

func jsonLen(v any) int {
	data, err := json.Marshal(v)
	if err != nil {
		return 0
	}
	return len(data)
}

// shrinkOld removes thought summaries and large tool results from turns before the current one.
// The contents it changes are copied; the originals stay untouched.
func shrinkOld(h history) (history, bool) {
	stop := currentTurnStart(h)
	out := make(history, len(h))
	copy(out, h)
	changed := false
	for i := 0; i < stop; i++ {
		var parts []*genai.Part
		touched := false
		for _, p := range h[i].Parts {
			switch {
			case p.Thought:
				touched = true
				continue
			case p.FunctionResponse != nil && jsonLen(p.FunctionResponse.Response) > bigResultChars:
				cp := *p
				fr := *p.FunctionResponse
				fr.Response = map[string]any{"output": omittedResult}
				cp.FunctionResponse = &fr
				p = &cp
				touched = true
			}
			parts = append(parts, p)
		}
		if touched {
			changed = true
			out[i] = &genai.Content{Role: h[i].Role, Parts: parts}
		}
	}
	return out, changed
}

// dropOldestTurn removes the oldest complete turn that precedes the current one.
// It returns how many contents were removed.
func dropOldestTurn(h history) (history, int) {
	stop := currentTurnStart(h)
	next := -1
	for i := 1; i < stop; i++ {
		if hasUserText(h[i]) {
			next = i
			break
		}
	}
	if next < 0 {
		return h, 0
	}
	first := h[next]
	merged := &genai.Content{Role: first.Role, Parts: append([]*genai.Part{genai.NewPartFromText(omittedTurns)}, first.Parts...)}
	out := make(history, 0, len(h)-next)
	out = append(out, merged)
	out = append(out, h[next+1:]...)
	return out, next
}
