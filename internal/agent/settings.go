package agent

import (
	"encoding/json"
	"strings"

	"github.com/Zennixxx/project-zen-editor/internal/settings"
)

const (
	defaultMaxIterations  = 25
	defaultCommandTimeout = 120
)

// settingsReader gives the raw settings files.
type settingsReader interface {
	Read() (settings.Sources, error)
}

// agentSettings are the agent.* keys, user settings overridden by workspace settings.
type agentSettings struct {
	Model          string
	Thinking       string
	MaxIterations  int
	CommandTimeout int
	Allowlist      []string
}

func loadAgentSettings(r settingsReader) agentSettings {
	out := agentSettings{MaxIterations: defaultMaxIterations, CommandTimeout: defaultCommandTimeout}
	if r == nil {
		return out
	}
	src, err := r.Read()
	if err != nil {
		return out
	}
	for _, text := range []string{src.User, src.Workspace} {
		values := parseJSONC(text)
		if v, ok := lookup(values, "agent.model").(string); ok {
			out.Model = v
		}
		if v, ok := lookup(values, "agent.thinking").(string); ok {
			out.Thinking = v
		}
		if v, ok := lookup(values, "agent.maxIterations").(float64); ok && v >= 1 {
			out.MaxIterations = int(v)
		}
		if v, ok := lookup(values, "agent.commandTimeoutSec").(float64); ok && v >= 1 {
			out.CommandTimeout = int(v)
		}
		if list, ok := lookup(values, "agent.commandAllowlist").([]any); ok {
			for _, item := range list {
				if s, ok := item.(string); ok && strings.TrimSpace(s) != "" {
					out.Allowlist = append(out.Allowlist, strings.TrimSpace(s))
				}
			}
		}
	}
	return out
}

// lookup finds "a.b" either as a flat key or nested objects.
func lookup(values map[string]any, key string) any {
	if v, ok := values[key]; ok {
		return v
	}
	var cur any = values
	for _, part := range strings.Split(key, ".") {
		m, ok := cur.(map[string]any)
		if !ok {
			return nil
		}
		cur = m[part]
	}
	return cur
}

func parseJSONC(text string) map[string]any {
	var out map[string]any
	if err := json.Unmarshal(stripJSONC(text), &out); err != nil {
		return nil
	}
	return out
}

// stripJSONC removes comments and trailing commas.
func stripJSONC(text string) []byte {
	return dropTrailingCommas(dropComments([]byte(text)))
}

// copyString copies the string literal starting at in[i] and returns the index after it.
func copyString(out, in []byte, i int) ([]byte, int) {
	start := i
	for i++; i < len(in) && in[i] != '"'; i++ {
		if in[i] == '\\' {
			i++
		}
	}
	end := min(i+1, len(in))
	return append(out, in[start:end]...), end
}

func dropComments(in []byte) []byte {
	out := make([]byte, 0, len(in))
	for i := 0; i < len(in); {
		switch {
		case in[i] == '"':
			out, i = copyString(out, in, i)
		case in[i] == '/' && i+1 < len(in) && in[i+1] == '/':
			for i < len(in) && in[i] != '\n' {
				i++
			}
		case in[i] == '/' && i+1 < len(in) && in[i+1] == '*':
			i += 2
			for i+1 < len(in) && !(in[i] == '*' && in[i+1] == '/') {
				i++
			}
			i += 2
		default:
			out = append(out, in[i])
			i++
		}
	}
	return out
}

func dropTrailingCommas(in []byte) []byte {
	out := make([]byte, 0, len(in))
	for i := 0; i < len(in); {
		switch {
		case in[i] == '"':
			out, i = copyString(out, in, i)
		case in[i] == ',':
			j := i + 1
			for j < len(in) && strings.IndexByte(" \t\r\n", in[j]) >= 0 {
				j++
			}
			if j < len(in) && (in[j] == '}' || in[j] == ']') {
				i++
				continue
			}
			out = append(out, in[i])
			i++
		default:
			out = append(out, in[i])
			i++
		}
	}
	return out
}

// commandAllowed reports whether command starts with an allowlist entry and
// chains nothing after it: "git status" allows "git status -s" but not "git status; rm x".
func commandAllowed(command string, allowlist []string) bool {
	command = strings.TrimSpace(command)
	for _, entry := range allowlist {
		if command == entry {
			return true
		}
		rest, ok := strings.CutPrefix(command, entry+" ")
		if ok && !strings.ContainsAny(rest, ";&|`$<>\n\r(){}") {
			return true
		}
	}
	return false
}
