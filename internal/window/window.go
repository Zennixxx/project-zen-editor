// Package window owns the main window and the popout windows and remembers their geometry.
package window

import (
	"crypto/rand"
	"encoding/hex"
	"fmt"
	"log/slog"
	"net/url"
	"path/filepath"
	"slices"
	"sync"
	"time"

	"github.com/wailsapp/wails/v3/pkg/application"
	wailsevents "github.com/wailsapp/wails/v3/pkg/events"

	"github.com/Zennixxx/project-zen-editor/internal/events"
)

const (
	saveDebounce  = 400 * time.Millisecond
	mainName      = "main"
	mainWidth     = 1366
	mainHeight    = 768
	mainMinWidth  = 640
	mainMinHeight = 400
	popWidth      = 640
	popHeight     = 420
	popMinWidth   = 280
	popMinHeight  = 180
)

// Service is bound to the frontend.
type Service struct {
	path string

	mu       sync.Mutex
	app      *application.App
	st       state
	popouts  map[string]*application.WebviewWindow
	saving   *time.Timer
	quitting bool
}

// New creates a service that keeps its state in dir.
func New(dir string) *Service {
	path := filepath.Join(dir, "windows.json")
	return &Service{path: path, st: loadState(path), popouts: map[string]*application.WebviewWindow{}}
}

// Open creates the main window and restores the popouts of the last session.
func Open(s *Service, app *application.App) {
	s.mu.Lock()
	s.app = app
	geometry := s.st.Main
	saved := slices.Clone(s.st.Popouts)
	s.mu.Unlock()

	options := baseOptions("zen-editor", "/", geometry, mainWidth, mainHeight, mainMinWidth, mainMinHeight)
	options.Name = mainName
	main := app.Window.NewWithOptions(options)

	track(main, func(g Geometry) {
		s.mu.Lock()
		defer s.mu.Unlock()
		s.st.Main = g
		s.scheduleSaveLocked()
	})
	// Closing the main window ends the session; popouts stay recorded for the next start.
	main.RegisterHook(wailsevents.Common.WindowClosing, func(*application.WindowEvent) {
		s.mu.Lock()
		s.quitting = true
		err := s.saveLocked()
		s.mu.Unlock()
		if err != nil {
			slog.Error("save window state", "err", err)
		}
		app.Quit()
	})

	for _, popout := range saved {
		s.create(popout)
	}
}

func baseOptions(title, target string, g Geometry, width, height, minWidth, minHeight int) application.WebviewWindowOptions {
	options := application.WebviewWindowOptions{
		Title:            title,
		URL:              target,
		Frameless:        true,
		Width:            width,
		Height:           height,
		MinWidth:         minWidth,
		MinHeight:        minHeight,
		BackgroundColour: application.NewRGB(16, 17, 20),
		InitialPosition:  application.WindowCentered,
	}
	if g.valid(minWidth, minHeight) {
		options.Width, options.Height = g.Width, g.Height
		options.X, options.Y = g.X, g.Y
		options.InitialPosition = application.WindowXY
		if g.Maximised {
			options.StartState = application.WindowStateMaximised
		}
	}
	return options
}

// track reports geometry changes. A maximised window keeps its last normal size.
func track(w *application.WebviewWindow, report func(Geometry)) {
	var last Geometry
	update := func(*application.WindowEvent) {
		if w.IsMinimised() {
			return
		}
		if w.IsMaximised() {
			last.Maximised = true
			report(last)
			return
		}
		b := w.Bounds()
		last = Geometry{X: b.X, Y: b.Y, Width: b.Width, Height: b.Height}
		report(last)
	}
	w.OnWindowEvent(wailsevents.Common.WindowDidMove, update)
	w.OnWindowEvent(wailsevents.Common.WindowDidResize, update)
}

// Popouts lists the views that are currently in their own windows.
func (s *Service) Popouts() []Popout {
	s.mu.Lock()
	defer s.mu.Unlock()
	return slices.Clone(s.st.Popouts)
}

// OpenPopout moves a view into a new window. With a position, the window opens there.
func (s *Service) OpenPopout(panel, title string, x, y *int) (Popout, error) {
	s.mu.Lock()
	if i := slices.IndexFunc(s.st.Popouts, func(p Popout) bool { return p.Panel == panel }); i >= 0 {
		existing := s.st.Popouts[i]
		w := s.popouts[existing.ID]
		s.mu.Unlock()
		if w != nil {
			w.Focus()
		}
		return existing, nil
	}
	id, err := newID()
	if err != nil {
		s.mu.Unlock()
		return Popout{}, err
	}
	popout := Popout{ID: id, Panel: panel, Title: title, Geometry: Geometry{Width: popWidth, Height: popHeight}}
	if x != nil && y != nil {
		popout.Geometry.X, popout.Geometry.Y = *x, *y
	} else if main, ok := s.app.Window.GetByName(mainName); ok {
		b := main.Bounds()
		popout.Geometry.X = b.X + (b.Width-popWidth)/2
		popout.Geometry.Y = b.Y + (b.Height-popHeight)/2
	}
	s.st.Popouts = append(s.st.Popouts, popout)
	s.scheduleSaveLocked()
	s.mu.Unlock()

	s.create(popout)
	return popout, nil
}

func (s *Service) create(popout Popout) {
	query := url.Values{"window": {popout.ID}, "panel": {popout.Panel}, "title": {popout.Title}}
	options := baseOptions(popout.Title, "/?"+query.Encode(), popout.Geometry, popWidth, popHeight, popMinWidth, popMinHeight)
	options.Name = "popout-" + popout.ID

	w := s.app.Window.NewWithOptions(options)

	s.mu.Lock()
	s.popouts[popout.ID] = w
	s.mu.Unlock()

	track(w, func(g Geometry) {
		s.mu.Lock()
		defer s.mu.Unlock()
		if i := slices.IndexFunc(s.st.Popouts, func(p Popout) bool { return p.ID == popout.ID }); i >= 0 {
			s.st.Popouts[i].Geometry = g
			s.scheduleSaveLocked()
		}
	})
	w.RegisterHook(wailsevents.Common.WindowClosing, func(*application.WindowEvent) {
		s.release(popout)
	})
}

// A popout that closes during the session gives its view back to the main window.
func (s *Service) release(popout Popout) {
	s.mu.Lock()
	if s.quitting {
		s.mu.Unlock()
		return
	}
	delete(s.popouts, popout.ID)
	before := len(s.st.Popouts)
	s.st.Popouts = slices.DeleteFunc(s.st.Popouts, func(p Popout) bool { return p.ID == popout.ID })
	removed := len(s.st.Popouts) != before
	s.scheduleSaveLocked()
	s.mu.Unlock()

	if removed {
		s.app.Event.Emit(events.ViewDocked, events.ViewDockedData{Panel: popout.Panel})
	}
}

// DockBack closes the popout that holds a view, returning the view to the main window.
func (s *Service) DockBack(panel string) error {
	s.mu.Lock()
	i := slices.IndexFunc(s.st.Popouts, func(p Popout) bool { return p.Panel == panel })
	if i < 0 {
		s.mu.Unlock()
		return fmt.Errorf("dock back: view %q is not in a popout", panel)
	}
	w := s.popouts[s.st.Popouts[i].ID]
	s.mu.Unlock()
	if w == nil {
		return fmt.Errorf("dock back: window for view %q is gone", panel)
	}
	w.Close()
	return nil
}

func (s *Service) scheduleSaveLocked() {
	if s.saving != nil {
		s.saving.Stop()
	}
	s.saving = time.AfterFunc(saveDebounce, func() {
		s.mu.Lock()
		err := s.saveLocked()
		s.mu.Unlock()
		if err != nil {
			slog.Error("save window state", "err", err)
		}
	})
}

func (s *Service) saveLocked() error {
	return saveState(s.path, s.st)
}

func newID() (string, error) {
	var raw [6]byte
	if _, err := rand.Read(raw[:]); err != nil {
		return "", fmt.Errorf("generate window id: %w", err)
	}
	return hex.EncodeToString(raw[:]), nil
}
