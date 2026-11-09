package window

import (
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"log/slog"
	"os"

	"github.com/Zennixxx/project-zen-editor/internal/appdata"
)

// Windows parks minimised windows around -32000.
const minimisedCoordinate = -30000

// Geometry is a window's position and size.
type Geometry struct {
	X         int  `json:"x"`
	Y         int  `json:"y"`
	Width     int  `json:"width"`
	Height    int  `json:"height"`
	Maximised bool `json:"maximised"`
}

func (g Geometry) valid(minWidth, minHeight int) bool {
	return g.Width >= minWidth && g.Height >= minHeight && g.X > minimisedCoordinate && g.Y > minimisedCoordinate
}

// Popout is a view detached into its own window.
type Popout struct {
	ID       string   `json:"id"`
	Panel    string   `json:"panel"`
	Title    string   `json:"title"`
	Geometry Geometry `json:"geometry"`
}

type state struct {
	Main    Geometry `json:"main"`
	Popouts []Popout `json:"popouts"`
}

func loadState(path string) state {
	data, err := os.ReadFile(path)
	if errors.Is(err, fs.ErrNotExist) {
		return state{}
	}
	if err != nil {
		slog.Warn("read window state", "err", err)
		return state{}
	}
	var st state
	if err := json.Unmarshal(data, &st); err != nil {
		slog.Warn("parse window state", "err", err)
		return state{}
	}
	return st
}

func saveState(path string, st state) error {
	data, err := json.MarshalIndent(st, "", "  ")
	if err != nil {
		return fmt.Errorf("encode window state: %w", err)
	}
	return appdata.WriteFile(path, data)
}
