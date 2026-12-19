package dap

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"regexp"
	"runtime"
	"strings"

	"github.com/Zennixxx/project-zen-editor/internal/settings"
)

const launchRelPath = ".zen/launch.json"

type settingsReader interface {
	Read() (settings.Sources, error)
}

var varPattern = regexp.MustCompile(`\$\{([^}]+)\}`)

func samePath(a, b string) bool {
	if a == "" || b == "" {
		return false
	}
	ca := filepath.Clean(a)
	cb := filepath.Clean(b)
	if runtime.GOOS == "windows" {
		return strings.EqualFold(ca, cb)
	}
	return ca == cb
}

func readSettingString(r settingsReader, key string) string {
	if r == nil {
		return ""
	}
	src, err := r.Read()
	if err != nil {
		return ""
	}
	var out string
	for _, text := range []string{src.User, src.Workspace} {
		values := parseJSONCMap(text)
		if values == nil {
			continue
		}
		if v, ok := lookupSetting(values, key).(string); ok && strings.TrimSpace(v) != "" {
			out = strings.TrimSpace(v)
		}
	}
	return out
}

func lookupSetting(values map[string]any, key string) any {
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

func parseJSONCMap(text string) map[string]any {
	if strings.TrimSpace(text) == "" {
		return nil
	}
	var out map[string]any
	if err := json.Unmarshal(stripJSONC(text), &out); err != nil {
		return nil
	}
	return out
}

func stripJSONC(text string) []byte {
	return dropTrailingCommas(dropComments([]byte(text)))
}

func dropComments(src []byte) []byte {
	out := make([]byte, 0, len(src))
	inStr := false
	escaped := false
	for i := 0; i < len(src); i++ {
		c := src[i]
		if inStr {
			out = append(out, c)
			if escaped {
				escaped = false
			} else if c == '\\' {
				escaped = true
			} else if c == '"' {
				inStr = false
			}
			continue
		}
		if c == '"' {
			inStr = true
			out = append(out, c)
			continue
		}
		if c == '/' && i+1 < len(src) {
			if src[i+1] == '/' {
				i += 2
				for i < len(src) && src[i] != '\n' {
					i++
				}
				if i < len(src) {
					out = append(out, '\n')
				}
				continue
			}
			if src[i+1] == '*' {
				i += 2
				for i+1 < len(src) && !(src[i] == '*' && src[i+1] == '/') {
					if src[i] == '\n' {
						out = append(out, '\n')
					}
					i++
				}
				i++
				continue
			}
		}
		out = append(out, c)
	}
	return out
}

func dropTrailingCommas(src []byte) []byte {
	out := make([]byte, 0, len(src))
	inStr := false
	escaped := false
	for i := 0; i < len(src); i++ {
		c := src[i]
		if inStr {
			out = append(out, c)
			if escaped {
				escaped = false
			} else if c == '\\' {
				escaped = true
			} else if c == '"' {
				inStr = false
			}
			continue
		}
		if c == '"' {
			inStr = true
			out = append(out, c)
			continue
		}
		if c == ',' {
			j := i + 1
			for j < len(src) && bytes.IndexByte([]byte(" \t\r\n"), src[j]) >= 0 {
				j++
			}
			if j < len(src) && (src[j] == '}' || src[j] == ']') {
				continue
			}
		}
		out = append(out, c)
	}
	return out
}

type launchFile struct {
	Version        string            `json:"version"`
	Configurations []json.RawMessage `json:"configurations"`
}

// parseLaunchJSON tolerantly parses .zen/launch.json, skipping invalid entries
// and returning any problems found.
func parseLaunchJSON(text string) ([]LaunchConfig, []string) {
	if strings.TrimSpace(text) == "" {
		return nil, nil
	}
	var root launchFile
	if err := json.Unmarshal(stripJSONC(text), &root); err != nil {
		return nil, []string{fmt.Sprintf("JSON syntax: %v", err)}
	}
	var configs []LaunchConfig
	var problems []string
	for i, raw := range root.Configurations {
		var cfg LaunchConfig
		if err := json.Unmarshal(raw, &cfg); err != nil {
			problems = append(problems, fmt.Sprintf("Configuration #%d: %v", i+1, err))
			continue
		}
		cfg.Name = strings.TrimSpace(cfg.Name)
		cfg.Type = strings.ToLower(strings.TrimSpace(cfg.Type))
		cfg.Request = strings.ToLower(strings.TrimSpace(cfg.Request))
		if cfg.Request == "" {
			cfg.Request = "launch"
		}
		if cfg.Name == "" || cfg.Type == "" {
			problems = append(problems, fmt.Sprintf("Configuration #%d needs a \"name\" and a \"type\"", i+1))
			continue
		}
		if cfg.Request != "launch" && cfg.Request != "attach" {
			problems = append(problems, fmt.Sprintf("Configuration %q has unsupported request %q", cfg.Name, cfg.Request))
			continue
		}
		configs = append(configs, cfg)
	}
	return configs, problems
}

func substituteValue(text, root, activeFile string, r settingsReader, missing *[]string) string {
	if !strings.Contains(text, "${") {
		return text
	}
	return varPattern.ReplaceAllStringFunc(text, func(match string) string {
		name := match[2 : len(match)-1]
		if strings.HasPrefix(name, "config:") {
			key := strings.TrimPrefix(name, "config:")
			if v := readSettingString(r, key); v != "" {
				return v
			}
			if key == "python.interpreterPath" {
				return "python"
			}
			*missing = append(*missing, match)
			return match
		}
		switch name {
		case "workspaceFolder":
			if root != "" {
				return root
			}
		case "file":
			if activeFile != "" {
				return activeFile
			}
		case "fileDirname":
			if activeFile != "" {
				return filepath.Dir(activeFile)
			}
		case "fileBasename":
			if activeFile != "" {
				return filepath.Base(activeFile)
			}
		case "fileBasenameNoExtension":
			if activeFile != "" {
				base := filepath.Base(activeFile)
				ext := filepath.Ext(base)
				return strings.TrimSuffix(base, ext)
			}
		}
		*missing = append(*missing, match)
		return match
	})
}

func substituteConfig(cfg LaunchConfig, root, activeFile string, r settingsReader) (LaunchConfig, []string) {
	var missing []string
	sub := func(s string) string { return substituteValue(s, root, activeFile, r, &missing) }

	cfg.Program = sub(cfg.Program)
	cfg.Project = sub(cfg.Project)
	cfg.Cwd = sub(cfg.Cwd)
	cfg.Python = sub(cfg.Python)
	cfg.Module = sub(cfg.Module)

	if len(cfg.Args) > 0 {
		args := make([]string, len(cfg.Args))
		for i, a := range cfg.Args {
			args[i] = sub(a)
		}
		cfg.Args = args
	}
	if len(cfg.Env) > 0 {
		env := make(map[string]string, len(cfg.Env))
		for k, v := range cfg.Env {
			env[k] = sub(v)
		}
		cfg.Env = env
	}

	if cfg.Cwd == "" {
		cfg.Cwd = root
	} else if !filepath.IsAbs(cfg.Cwd) && root != "" {
		cfg.Cwd = filepath.Join(root, cfg.Cwd)
	} else {
		cfg.Cwd = filepath.Clean(cfg.Cwd)
	}
	if cfg.Program != "" {
		if !filepath.IsAbs(cfg.Program) && root != "" {
			cfg.Program = filepath.Join(root, cfg.Program)
		} else {
			cfg.Program = filepath.Clean(cfg.Program)
		}
	}
	if cfg.Project != "" {
		if !filepath.IsAbs(cfg.Project) && root != "" {
			cfg.Project = filepath.Join(root, cfg.Project)
		} else {
			cfg.Project = filepath.Clean(cfg.Project)
		}
	}
	return cfg, missing
}

func readLaunchFile(root string) (ConfigurationsResult, error) {
	if root == "" {
		return ConfigurationsResult{}, nil
	}
	path := filepath.Join(root, filepath.FromSlash(launchRelPath))
	data, err := os.ReadFile(path)
	if errors.Is(err, fs.ErrNotExist) {
		return ConfigurationsResult{Exists: false}, nil
	}
	if err != nil {
		return ConfigurationsResult{}, fmt.Errorf("read %s: %w", path, err)
	}
	configs, problems := parseLaunchJSON(string(data))
	return ConfigurationsResult{Configs: configs, Problems: problems, Exists: true}, nil
}

func defaultLaunchJSON(root string) string {
	hasPy := false
	hasCS := false
	if root != "" {
		entries, err := os.ReadDir(root)
		if err == nil {
			for _, e := range entries {
				name := strings.ToLower(e.Name())
				if strings.HasSuffix(name, ".py") {
					hasPy = true
				}
				if strings.HasSuffix(name, ".cs") || strings.HasSuffix(name, ".csproj") || strings.HasSuffix(name, ".sln") {
					hasCS = true
				}
			}
		}
	}
	if !hasPy && !hasCS {
		hasPy = true
		hasCS = true
	}

	var configs []string
	if hasPy {
		configs = append(configs, `    {
      "name": "Python: Current File",
      "type": "python",
      "request": "launch",
      "program": "${file}",
      "cwd": "${workspaceFolder}",
      "console": "internalConsole",
      "justMyCode": true
    }`)
	}
	if hasCS {
		configs = append(configs, `    {
      "name": ".NET: Current Project",
      "type": "coreclr",
      "request": "launch",
      "cwd": "${workspaceFolder}",
      "console": "internalConsole",
      "justMyCode": true
    }`)
	}

	return "{\n  \"version\": \"0.2.0\",\n  \"configurations\": [\n" + strings.Join(configs, ",\n") + "\n  ]\n}\n"
}
