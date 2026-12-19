package agent

import (
	"testing"

	"google.golang.org/genai"
)

func TestStage6DoDAskModeAnswersProjectQuestion(t *testing.T) {
	env := newTestEnv(t, []scriptStep{
		{Parts: []*genai.Part{
			call("list_dir", map[string]any{"path": "."}),
			call("read_file", map[string]any{"path": "app.py"}),
		}},
		{Parts: []*genai.Part{
			textPart("The function answer() returns 42."),
		}},
	})
	original := "def answer():\n    return 42\n"
	env.write(t, "app.py", original)

	conv, _ := env.send(t, modeAsk, "What does answer() return?")
	got, err := env.s.Open(conv)
	if err != nil {
		t.Fatal(err)
	}
	if len(got.PendingEdits) != 0 {
		t.Fatalf("Ask mode must not stage edits: %+v", got.PendingEdits)
	}
	if textOf(got.Turns[1].Parts, "text") != "The function answer() returns 42." {
		t.Fatalf("answer = %+v", got.Turns[1].Parts)
	}
	if env.read(t, "app.py") != original {
		t.Fatal("Ask mode modified disk")
	}
}

func TestStage6DoDHistoryContinuesAfterRestart(t *testing.T) {
	env1 := newTestEnv(t, []scriptStep{
		{Parts: []*genai.Part{
			{FunctionCall: &genai.FunctionCall{Name: "read_file", Args: map[string]any{"path": "a.txt"}}, ThoughtSignature: []byte("sig-turn1")},
		}},
		{Parts: []*genai.Part{
			{Text: "First answer.", ThoughtSignature: []byte("sig-turn1-end")},
		}},
	})
	env1.write(t, "a.txt", "hello\n")
	conv, _ := env1.send(t, modeAsk, "Read a.txt")

	// Restart into a new Service over the same workspace and data dir.
	env2 := newTestEnvAt(t, []scriptStep{
		{Parts: []*genai.Part{
			{Text: "Continued answer.", ThoughtSignature: []byte("sig-turn2")},
		}},
	}, env1.root, env1.data)

	env2.sendIn(t, conv, modeAsk, "Follow up")
	reqs := env2.model.requestsCopy()
	if len(reqs) != 1 {
		t.Fatalf("requests = %d", len(reqs))
	}
	var sigs []string
	for _, c := range reqs[0].Contents {
		for _, p := range c.Parts {
			if len(p.ThoughtSignature) > 0 {
				sigs = append(sigs, string(p.ThoughtSignature))
			}
		}
	}
	if len(sigs) != 2 || sigs[0] != "sig-turn1" || sigs[1] != "sig-turn1-end" {
		t.Fatalf("prior thought signatures not preserved across restart: %v", sigs)
	}
	got, err := env2.s.Open(conv)
	if err != nil {
		t.Fatal(err)
	}
	if len(got.Turns) != 4 {
		t.Fatalf("turns after continuation = %d, want 4", len(got.Turns))
	}
}
