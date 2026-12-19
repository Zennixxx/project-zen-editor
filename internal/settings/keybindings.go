package settings

import (
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"

	"github.com/Zennixxx/project-zen-editor/internal/appdata"
)

// ReadKeybindings returns the content of keybindings.json, or a default empty array.
func (s *Service) ReadKeybindings() (string, error) {
	path := filepath.Join(s.dir, keybindingsFile)
	data, err := os.ReadFile(path)
	if errors.Is(err, fs.ErrNotExist) {
		return "[]\n", nil
	}
	if err != nil {
		return "", fmt.Errorf("read keybindings: %w", err)
	}
	return string(data), nil
}

// WriteKeybindings writes the JSON content to keybindings.json.
func (s *Service) WriteKeybindings(text string) error {
	path := filepath.Join(s.dir, keybindingsFile)
	if err := appdata.WriteFile(path, []byte(text)); err != nil {
		return fmt.Errorf("write keybindings: %w", err)
	}
	return nil
}
