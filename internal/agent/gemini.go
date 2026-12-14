package agent

import (
	"context"
	"fmt"
	"slices"

	"google.golang.org/genai"
)

// gemini is the modelClient backed by the Gemini API.
type gemini struct {
	client *genai.Client
}

func newGemini(ctx context.Context, apiKey string) (modelClient, error) {
	client, err := genai.NewClient(ctx, &genai.ClientConfig{APIKey: apiKey, Backend: genai.BackendGeminiAPI})
	if err != nil {
		return nil, fmt.Errorf("create Gemini client: %w", err)
	}
	return &gemini{client: client}, nil
}

func (g *gemini) Generate(ctx context.Context, req generateRequest, sink streamSink) (generateResult, error) {
	cfg := &genai.GenerateContentConfig{
		Tools:          req.Tools,
		ThinkingConfig: req.Thinking,
	}
	if req.System != "" {
		cfg.SystemInstruction = genai.NewContentFromText(req.System, genai.RoleUser)
	}
	if len(req.Tools) > 0 {
		cfg.ToolConfig = &genai.ToolConfig{FunctionCallingConfig: &genai.FunctionCallingConfig{Mode: genai.FunctionCallingConfigModeAuto}}
	}

	var asm partAssembler
	var usage *genai.GenerateContentResponseUsageMetadata
	var failure error
	for resp, err := range g.client.Models.GenerateContentStream(ctx, req.Model, sendable(req.Contents), cfg) {
		if err != nil {
			failure = err
			break
		}
		if resp.UsageMetadata != nil {
			usage = resp.UsageMetadata
		}
		if len(resp.Candidates) == 0 || resp.Candidates[0].Content == nil {
			continue
		}
		for _, part := range resp.Candidates[0].Content.Parts {
			switch {
			case part.Text != "" && part.Thought:
				sink.Thought(part.Text)
			case part.Text != "":
				sink.Text(part.Text)
			}
			asm.add(part)
		}
	}
	return generateResult{Parts: asm.parts, Usage: usage}, failure
}

func (g *gemini) CountTokens(ctx context.Context, model string, contents []*genai.Content) (int, error) {
	resp, err := g.client.Models.CountTokens(ctx, model, sendable(contents), nil)
	if err != nil {
		return 0, err
	}
	return int(resp.TotalTokens), nil
}

func (g *gemini) ListModels(ctx context.Context) ([]*genai.Model, error) {
	var out []*genai.Model
	for m, err := range g.client.Models.All(ctx) {
		if err != nil {
			return nil, err
		}
		if slices.Contains(m.SupportedActions, "generateContent") {
			out = append(out, m)
		}
	}
	return out, nil
}
