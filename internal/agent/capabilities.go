package agent

import (
	_ "embed"
	"encoding/json"
	"fmt"
	"path"
	"strings"

	"google.golang.org/genai"
)

//go:embed capabilities.json
var capabilitiesJSON []byte

type capabilityEntry struct {
	Match      string         `json:"match"`
	Kind       string         `json:"kind"`
	Levels     []string       `json:"levels"`
	CanDisable bool           `json:"canDisable"`
	Default    string         `json:"default"`
	Budgets    map[string]int `json:"budgets"`
}

// capabilityMap maps model ids to their thinking support. The first matching entry wins.
type capabilityMap struct {
	Exclude []string          `json:"exclude"`
	Models  []capabilityEntry `json:"models"`
}

func loadCapabilities(data []byte) (*capabilityMap, error) {
	var m capabilityMap
	if err := json.Unmarshal(data, &m); err != nil {
		return nil, fmt.Errorf("parse capability map: %w", err)
	}
	return &m, nil
}

func defaultCapabilities() *capabilityMap {
	m, err := loadCapabilities(capabilitiesJSON)
	if err != nil {
		panic(err) // the embedded file is checked by tests
	}
	return m
}

func matchID(pattern, id string) bool {
	ok, err := path.Match(pattern, id)
	return err == nil && ok
}

// excluded reports whether a model is not a chat model usable by the agent.
func (m *capabilityMap) excluded(id string) bool {
	for _, pattern := range m.Exclude {
		if matchID(pattern, id) {
			return true
		}
	}
	return false
}

func (m *capabilityMap) entry(id string) (capabilityEntry, bool) {
	id = strings.ToLower(id)
	for _, e := range m.Models {
		if matchID(e.Match, id) {
			return e, true
		}
	}
	return capabilityEntry{}, false
}

// caps returns the thinking capabilities of a model id.
func (m *capabilityMap) caps(id string) ThinkingCaps {
	e, ok := m.entry(id)
	if !ok {
		return ThinkingCaps{Kind: "none", Levels: []string{}}
	}
	return ThinkingCaps{Kind: e.Kind, Levels: append([]string{}, e.Levels...), CanDisable: e.CanDisable, Default: e.Default}
}

var thinkingLevels = map[string]genai.ThinkingLevel{
	"minimal": genai.ThinkingLevelMinimal,
	"low":     genai.ThinkingLevelLow,
	"medium":  genai.ThinkingLevelMedium,
	"high":    genai.ThinkingLevelHigh,
}

// thinkingConfig builds the thinking part of a request. It sets either a level
// or a budget, never both. An empty or unsupported level leaves the model's
// default in place; thoughts are still requested wherever the model has them.
func (m *capabilityMap) thinkingConfig(modelID, level string) *genai.ThinkingConfig {
	e, ok := m.entry(modelID)
	if !ok {
		return nil
	}
	cfg := &genai.ThinkingConfig{IncludeThoughts: true}
	supported := false
	for _, l := range e.Levels {
		if l == level {
			supported = true
		}
	}
	if level == "" || !supported {
		return cfg
	}
	switch e.Kind {
	case "level":
		cfg.ThinkingLevel = thinkingLevels[level]
	case "budget":
		var budget int32
		switch level {
		case "off":
			if !e.CanDisable {
				return cfg
			}
			cfg.IncludeThoughts = false
			budget = 0
		case "dynamic":
			budget = -1
		default:
			b, ok := e.Budgets[level]
			if !ok {
				return cfg
			}
			budget = int32(b)
		}
		cfg.ThinkingBudget = &budget
	}
	return cfg
}

// defaultThinking is the config that lets the model use its own defaults.
func (m *capabilityMap) defaultThinking(modelID string) *genai.ThinkingConfig {
	if _, ok := m.entry(modelID); !ok {
		return nil
	}
	return &genai.ThinkingConfig{IncludeThoughts: true}
}
