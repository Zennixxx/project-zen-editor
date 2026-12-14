package lsp

import (
	"encoding/json"
	"fmt"
	"maps"
	"slices"
	"strings"
)

const (
	kindPython = "python"
	kindCSharp = "csharp"

	settingInterpreter = "python.interpreterPath"
	settingCSharp      = "csharp.project"
	settingServers     = "lsp.servers"
)

// serverDef is the launch recipe of one language server.
type serverDef struct {
	ID          string
	Name        string
	Languages   []string
	Command     []string
	Install     string
	InitOptions map[string]any
	// kind marks built-ins that need special executable lookup or arguments.
	kind string
	// runKey changes whenever the server has to be restarted.
	runKey string
}

// userServer is an entry of the lsp.servers setting.
type userServer struct {
	Command     []string       `json:"command"`
	Languages   []string       `json:"languages"`
	Install     string         `json:"install"`
	InitOptions map[string]any `json:"initializationOptions"`
	Disabled    bool           `json:"disabled"`
}

func builtinServers() []serverDef {
	return []serverDef{
		{ID: "basedpyright", Name: "basedpyright", Languages: []string{"python"}, Command: []string{"basedpyright-langserver", "--stdio"}, Install: "pip install basedpyright", kind: kindPython},
		{ID: "ruff", Name: "Ruff", Languages: []string{"python"}, Command: []string{"ruff", "server"}, Install: "pip install ruff", kind: kindPython},
		{ID: "csharp-ls", Name: "csharp-ls", Languages: []string{"csharp"}, Command: []string{"csharp-ls"}, Install: "dotnet tool install -g csharp-ls", kind: kindCSharp},
	}
}

// config is an immutable snapshot of the workspace and merged settings.
type config struct {
	root     string
	raw      string
	settings map[string]any
	// tree is settings with dotted keys expanded into nested objects.
	tree map[string]any
	defs []serverDef
}

func parseSettings(text string) (map[string]any, error) {
	if strings.TrimSpace(text) == "" {
		return map[string]any{}, nil
	}
	var settings map[string]any
	if err := json.Unmarshal([]byte(text), &settings); err != nil {
		return nil, fmt.Errorf("parse settings: %w", err)
	}
	if settings == nil {
		settings = map[string]any{}
	}
	return settings, nil
}

func buildConfig(root, raw string, settings map[string]any) *config {
	c := &config{root: root, raw: raw, settings: settings, tree: expandKeys(settings)}
	c.defs = mergeServers(c.tree)
	for i := range c.defs {
		c.defs[i].runKey = c.runKey(c.defs[i])
	}
	return c
}

// expandKeys turns {"a.b": 1, "a": {"c": 2}} into {"a": {"b": 1, "c": 2}}.
func expandKeys(settings map[string]any) map[string]any {
	tree := map[string]any{}
	for _, key := range slices.Sorted(maps.Keys(settings)) {
		setPath(tree, strings.Split(key, "."), settings[key])
	}
	return tree
}

func setPath(tree map[string]any, path []string, value any) {
	for _, part := range path[:len(path)-1] {
		child, ok := tree[part].(map[string]any)
		if !ok {
			child = map[string]any{}
			tree[part] = child
		}
		tree = child
	}
	last := path[len(path)-1]
	if incoming, ok := value.(map[string]any); ok {
		if existing, ok := tree[last].(map[string]any); ok {
			tree[last] = mergeMaps(existing, incoming)
			return
		}
		tree[last] = mergeMaps(nil, incoming)
		return
	}
	tree[last] = value
}

// mergeMaps returns base overlaid with over, merging nested objects.
func mergeMaps(base, over map[string]any) map[string]any {
	out := make(map[string]any, len(base)+len(over))
	maps.Copy(out, base)
	for key, value := range over {
		if incoming, ok := value.(map[string]any); ok {
			if existing, ok := out[key].(map[string]any); ok {
				out[key] = mergeMaps(existing, incoming)
				continue
			}
		}
		out[key] = value
	}
	return out
}

// lookup finds a dotted path in the expanded settings tree.
func lookup(tree map[string]any, path string) (any, bool) {
	var cur any = tree
	for _, part := range strings.Split(path, ".") {
		m, ok := cur.(map[string]any)
		if !ok {
			return nil, false
		}
		if cur, ok = m[part]; !ok {
			return nil, false
		}
	}
	return cur, true
}

func (c *config) str(path string) string {
	v, _ := lookup(c.tree, path)
	s, _ := v.(string)
	return s
}

// interpreter is the selected python, else the workspace environment's.
func (c *config) interpreter() string {
	if path := c.str(settingInterpreter); path != "" {
		return path
	}
	return workspaceInterpreter(c.root)
}

// mergeServers applies the lsp.servers setting on top of the built-ins.
func mergeServers(tree map[string]any) []serverDef {
	defs := builtinServers()
	raw, ok := lookup(tree, settingServers)
	if !ok {
		return defs
	}
	var users map[string]userServer
	data, err := json.Marshal(raw)
	if err == nil {
		err = json.Unmarshal(data, &users)
	}
	if err != nil {
		return defs
	}
	var out []serverDef
	for _, def := range defs {
		user, ok := users[def.ID]
		delete(users, def.ID)
		if !ok {
			out = append(out, def)
			continue
		}
		if user.Disabled {
			continue
		}
		if len(user.Command) > 0 {
			def.Command = user.Command
		}
		if len(user.Languages) > 0 {
			def.Languages = user.Languages
		}
		if user.Install != "" {
			def.Install = user.Install
		}
		def.InitOptions = user.InitOptions
		out = append(out, def)
	}
	for _, id := range slices.Sorted(maps.Keys(users)) {
		user := users[id]
		if user.Disabled || len(user.Command) == 0 || len(user.Languages) == 0 {
			continue
		}
		out = append(out, serverDef{ID: id, Name: id, Languages: user.Languages, Command: user.Command, Install: user.Install, InitOptions: user.InitOptions})
	}
	return out
}

func (c *config) runKey(def serverDef) string {
	key := []any{c.root, def.Command, def.InitOptions}
	switch def.kind {
	case kindPython:
		key = append(key, c.interpreter())
	case kindCSharp:
		key = append(key, c.str(settingCSharp))
	}
	data, _ := json.Marshal(key)
	return string(data)
}

func (c *config) find(id string) (serverDef, bool) {
	for _, def := range c.defs {
		if def.ID == id {
			return def, true
		}
	}
	return serverDef{}, false
}

// section answers a workspace/configuration item.
func (c *config) section(name string) any {
	if name == "" {
		return c.tree
	}
	value, _ := lookup(c.tree, name)
	if name == "python" {
		obj, _ := value.(map[string]any)
		obj = mergeMaps(obj, nil)
		if path := c.interpreter(); path != "" {
			obj["pythonPath"] = path
		}
		return obj
	}
	// Servers such as csharp-ls fail on a null top-level section, so an unset one is an empty object.
	if value == nil && !strings.Contains(name, ".") {
		return map[string]any{}
	}
	return value
}
