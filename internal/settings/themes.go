package settings

import (
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"strings"

	"github.com/wailsapp/wails/v3/pkg/application"

	"github.com/Zennixxx/project-zen-editor/internal/appdata"
	"github.com/Zennixxx/project-zen-editor/internal/events"
)

// ImportedTheme holds metadata and JSON content for an imported VS Code theme.
type ImportedTheme struct {
	ID   string `json:"id"`
	Name string `json:"name"`
	Type string `json:"type"`
	Raw  string `json:"raw"`
}

// ListThemes returns all imported themes from <dir>/themes/*.json.
func (s *Service) ListThemes() ([]ImportedTheme, error) {
	themesDir := filepath.Join(s.dir, "themes")
	entries, err := os.ReadDir(themesDir)
	if errors.Is(err, fs.ErrNotExist) {
		return []ImportedTheme{}, nil
	}
	if err != nil {
		return []ImportedTheme{}, fmt.Errorf("list themes: %w", err)
	}

	result := make([]ImportedTheme, 0, len(entries))
	for _, entry := range entries {
		if entry.IsDir() || !strings.EqualFold(filepath.Ext(entry.Name()), ".json") {
			continue
		}
		path := filepath.Join(themesDir, entry.Name())
		data, err := os.ReadFile(path)
		if err != nil {
			continue
		}
		clean := stripJSONC(string(data))
		var parsed map[string]any
		if err := json.Unmarshal([]byte(clean), &parsed); err != nil {
			continue
		}
		id := strings.TrimSuffix(entry.Name(), filepath.Ext(entry.Name()))
		name, _ := parsed["name"].(string)
		if name == "" {
			name = id
		}
		themeType, _ := parsed["type"].(string)
		if strings.ToLower(themeType) == "light" {
			themeType = "light"
		} else {
			themeType = "dark"
		}
		result = append(result, ImportedTheme{
			ID:   id,
			Name: name,
			Type: themeType,
			Raw:  string(data),
		})
	}
	return result, nil
}

// ImportTheme parses a VS Code theme JSON/JSONC file, sanitizes it, and saves it under <dir>/themes.
func (s *Service) ImportTheme(path string) (ImportedTheme, error) {
	data, err := os.ReadFile(path)
	if err != nil {
		return ImportedTheme{}, fmt.Errorf("read theme file: %w", err)
	}

	clean := stripJSONC(string(data))
	var parsed map[string]any
	if err := json.Unmarshal([]byte(clean), &parsed); err != nil {
		return ImportedTheme{}, fmt.Errorf("parse theme JSON: %w", err)
	}

	name, _ := parsed["name"].(string)
	if strings.TrimSpace(name) == "" {
		name = strings.TrimSuffix(filepath.Base(path), filepath.Ext(path))
	}
	themeType, _ := parsed["type"].(string)
	if strings.ToLower(themeType) == "light" {
		themeType = "light"
	} else {
		themeType = "dark"
	}

	slug := slugify(name)
	formatted, err := json.MarshalIndent(parsed, "", "  ")
	if err != nil {
		formatted = []byte(clean)
	}

	targetPath := filepath.Join(s.dir, "themes", slug+".json")
	if err := appdata.WriteFile(targetPath, formatted); err != nil {
		return ImportedTheme{}, fmt.Errorf("save theme: %w", err)
	}

	theme := ImportedTheme{
		ID:   slug,
		Name: name,
		Type: themeType,
		Raw:  string(formatted),
	}

	if app := application.Get(); app != nil {
		app.Event.Emit(events.ThemesChanged)
	}

	return theme, nil
}

// PickAndImportTheme opens a file picker dialog and imports the chosen theme JSON file.
func (s *Service) PickAndImportTheme() (*ImportedTheme, error) {
	app := application.Get()
	if app == nil {
		return nil, errors.New("application runtime not available")
	}
	path, err := app.Dialog.OpenFile().
		CanChooseFiles(true).
		CanChooseDirectories(false).
		SetTitle("Import Color Theme").
		AddFilter("Theme Files (*.json)", "*.json").
		PromptForSingleSelection()
	if err != nil {
		return nil, fmt.Errorf("pick theme file: %w", err)
	}
	if path == "" {
		return nil, nil
	}
	theme, err := s.ImportTheme(path)
	if err != nil {
		return nil, err
	}
	return &theme, nil
}

// DeleteTheme removes an imported theme by id.
func (s *Service) DeleteTheme(id string) error {
	id = strings.TrimSpace(id)
	if id == "" || strings.ContainsAny(id, `/\`) || strings.Contains(id, "..") || filepath.Clean(id) != id {
		return errors.New("invalid theme id")
	}
	path := filepath.Join(s.dir, "themes", id+".json")
	if err := os.Remove(path); err != nil && !errors.Is(err, fs.ErrNotExist) {
		return fmt.Errorf("delete theme: %w", err)
	}
	if app := application.Get(); app != nil {
		app.Event.Emit(events.ThemesChanged)
	}
	return nil
}

func slugify(name string) string {
	name = strings.ToLower(strings.TrimSpace(name))
	var sb strings.Builder
	for _, r := range name {
		if (r >= 'a' && r <= 'z') || (r >= '0' && r <= '9') {
			sb.WriteRune(r)
		} else if r == '-' || r == '_' || r == ' ' {
			if sb.Len() > 0 && sb.String()[sb.Len()-1] != '-' {
				sb.WriteRune('-')
			}
		}
	}
	res := strings.Trim(sb.String(), "-")
	if res == "" {
		res = "custom-theme"
	}
	return res
}

func stripJSONC(input string) string {
	var sb strings.Builder
	runes := []rune(input)
	n := len(runes)
	inString := false
	var stringChar rune
	isEscaped := false

	i := 0
	for i < n {
		r := runes[i]

		if inString {
			sb.WriteRune(r)
			if isEscaped {
				isEscaped = false
			} else if r == '\\' {
				isEscaped = true
			} else if r == stringChar {
				inString = false
			}
			i++
			continue
		}

		if r == '"' {
			inString = true
			stringChar = r
			isEscaped = false
			sb.WriteRune(r)
			i++
			continue
		}

		// Line comments: //
		if r == '/' && i+1 < n && runes[i+1] == '/' {
			i += 2
			for i < n && runes[i] != '\n' && runes[i] != '\r' {
				i++
			}
			continue
		}

		// Block comments: /* ... */
		if r == '/' && i+1 < n && runes[i+1] == '*' {
			i += 2
			for i+1 < n && !(runes[i] == '*' && runes[i+1] == '/') {
				i++
			}
			if i+1 < n {
				i += 2
			} else {
				i = n
			}
			continue
		}

		// Trailing commas: , followed by whitespace/comments then } or ]
		if r == ',' {
			j := i + 1
			hasClosing := false
			for j < n {
				rj := runes[j]
				if rj == ' ' || rj == '\t' || rj == '\r' || rj == '\n' {
					j++
					continue
				}
				if rj == '/' && j+1 < n && runes[j+1] == '/' {
					j += 2
					for j < n && runes[j] != '\n' && runes[j] != '\r' {
						j++
					}
					continue
				}
				if rj == '/' && j+1 < n && runes[j+1] == '*' {
					j += 2
					for j+1 < n && !(runes[j] == '*' && runes[j+1] == '/') {
						j++
					}
					if j+1 < n {
						j += 2
					} else {
						j = n
					}
					continue
				}
				if rj == '}' || rj == ']' {
					hasClosing = true
				}
				break
			}
			if hasClosing {
				i++
				continue
			}
		}

		sb.WriteRune(r)
		i++
	}

	return sb.String()
}
