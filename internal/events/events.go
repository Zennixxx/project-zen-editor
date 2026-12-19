// Package events names the events sent from Go to the frontend.
// Keep it in sync with frontend/src/services/events.ts.
package events

import "github.com/wailsapp/wails/v3/pkg/application"

const (
	// SettingsChanged fires when a settings.json changes on disk.
	SettingsChanged = "settings:changed"
	// ViewDocked asks the main window to take a view back from a closed popout.
	ViewDocked = "window:view-docked"
	// FilesChanged fires, debounced, when entries in watched directories change.
	FilesChanged = "fs:changed"
	// WorkspaceChanged asks every window to reload for another folder.
	WorkspaceChanged = "workspace:changed"
	// SearchResults streams batches of matches of a running search.
	SearchResults = "search:results"
	// SearchDone ends a search.
	SearchDone = "search:done"
	// OpenEditor is sent by popout views to open a file in the main window.
	OpenEditor = "editor:open"
	// EditorMoved is sent by popout views after renaming or moving files.
	EditorMoved = "editor:moved"
	// TerminalData streams a chunk of terminal output.
	TerminalData = "terminal:data"
	// TerminalExit reports that a terminal's process ended.
	TerminalExit = "terminal:exit"
	// TerminalChanged fires when terminals are created, killed, renamed or exit.
	TerminalChanged = "terminal:changed"
	// GitChanged carries the full git.State after a refresh that changed it; the git package registers its payload.
	GitChanged = "git:changed"
	// LSPMessage carries one JSON-RPC message from a language server; the lsp package registers its payload.
	LSPMessage = "lsp:message"
	// LSPStatus carries the lsp.ServerStatus of a server whose state changed.
	LSPStatus = "lsp:status"
	// LSPProgress carries an lsp.Progress update of a server's work-done progress.
	LSPProgress = "lsp:progress"
	// AgentEvent streams the progress of an agent turn; the agent package registers its payload.
	AgentEvent = "agent:event"
	// AgentConversations fires when the list of conversations changed.
	AgentConversations = "agent:conversations"
	// DAPEvent streams debug session state, console, breakpoints and watches; the dap package registers its payload.
	DAPEvent = "dap:event"
	// KeybindingsChanged fires when keybindings.json changes on disk.
	KeybindingsChanged = "settings:keybindings-changed"
	// ThemesChanged fires when custom themes are imported or deleted.
	ThemesChanged = "settings:themes-changed"
	// DocumentChanged fires when a document buffer is updated or opened.
	DocumentChanged = "documents:changed"
	// DocumentClosed fires when a document buffer is closed.
	DocumentClosed = "documents:closed"
)

// ViewDockedData identifies the view that returns to the main window.
type ViewDockedData struct {
	Panel string `json:"panel"`
}

// FilesChangedData lists the directories whose entries changed.
type FilesChangedData struct {
	Dirs []string `json:"dirs"`
}

// SearchMatch is one match with enough of its line for a preview.
// Line and Column are 1-based; Column counts UTF-16 units, as the editor does.
type SearchMatch struct {
	Line   int    `json:"line"`
	Column int    `json:"column"`
	Length int    `json:"length"`
	Before string `json:"before"`
	Text   string `json:"text"`
	After  string `json:"after"`
}

// SearchFile groups the matches of one file.
type SearchFile struct {
	Path    string        `json:"path"`
	Rel     string        `json:"rel"`
	Matches []SearchMatch `json:"matches"`
}

// SearchResultsData is one batch of a search.
type SearchResultsData struct {
	ID    int          `json:"id"`
	Files []SearchFile `json:"files"`
}

// SearchDoneData is the outcome of a search.
type SearchDoneData struct {
	ID        int    `json:"id"`
	Truncated bool   `json:"truncated"`
	Error     string `json:"error"`
}

// OpenEditorData names the file to open and where to put the cursor.
type OpenEditorData struct {
	Path    string `json:"path"`
	Preview bool   `json:"preview"`
	Line    int    `json:"line"`
	Column  int    `json:"column"`
	Length  int    `json:"length"`
}

// MovedPath maps an entry's old path to its new one.
type MovedPath struct {
	From string `json:"from"`
	To   string `json:"to"`
}

// EditorMovedData lists entries that moved, so open tabs can follow them.
type EditorMovedData struct {
	Moves []MovedPath `json:"moves"`
}

// TerminalDataData is one chunk of output. Seq counts chunks of a session from 1.
type TerminalDataData struct {
	ID   string `json:"id"`
	Seq  uint64 `json:"seq"`
	Data string `json:"data"`
}

// TerminalExitData is the exit code of a terminal's process.
type TerminalExitData struct {
	ID   string `json:"id"`
	Code int    `json:"code"`
}

// DocumentData represents the buffer state of an open document.
type DocumentData struct {
	Path     string `json:"path"`
	Text     string `json:"text"`
	Dirty    bool   `json:"dirty"`
	Version  int64  `json:"version"`
	Etag     string `json:"etag"`
	Encoding string `json:"encoding"`
	EOL      string `json:"eol"`
}

// DocumentChangedData announces an update to an open document buffer.
type DocumentChangedData struct {
	Document DocumentData `json:"document"`
	Origin   string       `json:"origin"`
}

// DocumentClosedData announces that an open document buffer was closed.
type DocumentClosedData struct {
	Path   string `json:"path"`
	Origin string `json:"origin"`
}

func init() {
	application.RegisterEvent[EditorMovedData](EditorMoved)
	application.RegisterEvent[application.Void](SettingsChanged)
	application.RegisterEvent[ViewDockedData](ViewDocked)
	application.RegisterEvent[FilesChangedData](FilesChanged)
	application.RegisterEvent[application.Void](WorkspaceChanged)
	application.RegisterEvent[SearchResultsData](SearchResults)
	application.RegisterEvent[SearchDoneData](SearchDone)
	application.RegisterEvent[OpenEditorData](OpenEditor)
	application.RegisterEvent[TerminalDataData](TerminalData)
	application.RegisterEvent[TerminalExitData](TerminalExit)
	application.RegisterEvent[application.Void](TerminalChanged)
	application.RegisterEvent[application.Void](KeybindingsChanged)
	application.RegisterEvent[application.Void](ThemesChanged)
	application.RegisterEvent[DocumentChangedData](DocumentChanged)
	application.RegisterEvent[DocumentClosedData](DocumentClosed)
}
