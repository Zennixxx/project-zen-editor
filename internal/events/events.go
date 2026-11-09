// Package events names the events sent from Go to the frontend.
// Keep it in sync with frontend/src/services/events.ts.
package events

import "github.com/wailsapp/wails/v3/pkg/application"

const (
	// SettingsChanged fires when a settings.json changes on disk.
	SettingsChanged = "settings:changed"
	// ViewDocked asks the main window to take a view back from a closed popout.
	ViewDocked = "window:view-docked"
)

// ViewDockedData identifies the view that returns to the main window.
type ViewDockedData struct {
	Panel string `json:"panel"`
}

func init() {
	application.RegisterEvent[application.Void](SettingsChanged)
	application.RegisterEvent[ViewDockedData](ViewDocked)
}
