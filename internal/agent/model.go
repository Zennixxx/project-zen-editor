package agent

import (
	"context"

	"google.golang.org/genai"
)

// generateRequest is one model request.
type generateRequest struct {
	Model    string
	System   string
	Contents []*genai.Content
	Tools    []*genai.Tool
	// Thinking is sent as is; it carries a level or a budget, never both.
	Thinking *genai.ThinkingConfig
}

// streamSink receives text as it streams in.
type streamSink interface {
	Thought(delta string)
	Text(delta string)
}

// generateResult is the assembled answer of one request.
type generateResult struct {
	// Parts are all parts of the model's reply with thought signatures intact.
	Parts []*genai.Part
	Usage *genai.GenerateContentResponseUsageMetadata
}

// modelClient is the part of the Gemini API the agent uses. Tests replace it.
type modelClient interface {
	// Generate streams a reply. On error the result holds whatever arrived before it.
	Generate(ctx context.Context, req generateRequest, sink streamSink) (generateResult, error)
	CountTokens(ctx context.Context, model string, contents []*genai.Content) (int, error)
	ListModels(ctx context.Context) ([]*genai.Model, error)
}

// partAssembler merges streamed chunks into whole parts.
type partAssembler struct {
	parts []*genai.Part
}

// add appends a streamed part. Adjacent text of the same kind is merged, but a
// part that already carries a signature is never extended past it.
func (a *partAssembler) add(p *genai.Part) {
	if p == nil {
		return
	}
	if !hasData(p) {
		a.parts = keepSignature(a.parts, p)
		return
	}
	if isPlainText(p) && len(a.parts) > 0 {
		last := a.parts[len(a.parts)-1]
		if isPlainText(last) && last.Thought == p.Thought && len(last.ThoughtSignature) == 0 {
			last.Text += p.Text
			if len(p.ThoughtSignature) > 0 {
				last.ThoughtSignature = p.ThoughtSignature
			}
			return
		}
	}
	cp := *p
	a.parts = append(a.parts, &cp)
}

func isPlainText(p *genai.Part) bool {
	return p.Text != "" && p.FunctionCall == nil && p.FunctionResponse == nil && p.InlineData == nil && p.FileData == nil
}

// hasData reports whether a part sets one of the API's data fields; a part
// without one is rejected with 400 when sent back.
func hasData(p *genai.Part) bool {
	return p.Text != "" || p.FunctionCall != nil || p.FunctionResponse != nil || p.InlineData != nil ||
		p.FileData != nil || p.ExecutableCode != nil || p.CodeExecutionResult != nil
}

// keepSignature drops a part without data. Streams often end with an empty
// text part that carries only the thought signature, so the signature moves to
// the previous part when that one has none.
func keepSignature(parts []*genai.Part, p *genai.Part) []*genai.Part {
	if len(p.ThoughtSignature) == 0 || len(parts) == 0 {
		return parts
	}
	if last := parts[len(parts)-1]; len(last.ThoughtSignature) == 0 {
		cp := *last
		cp.ThoughtSignature = p.ThoughtSignature
		parts[len(parts)-1] = &cp
	}
	return parts
}

// sendable returns contents without parts that have no data, which older
// histories may hold, and without contents left empty by that.
func sendable(contents []*genai.Content) []*genai.Content {
	out := make([]*genai.Content, 0, len(contents))
	for _, c := range contents {
		if c == nil {
			continue
		}
		parts := make([]*genai.Part, 0, len(c.Parts))
		for _, p := range c.Parts {
			switch {
			case p == nil:
			case hasData(p):
				parts = append(parts, p)
			default:
				parts = keepSignature(parts, p)
			}
		}
		if len(parts) == 0 {
			continue
		}
		cp := *c
		cp.Parts = parts
		out = append(out, &cp)
	}
	return out
}
