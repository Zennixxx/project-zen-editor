package lsp

// Server states reported in ServerStatus.State.
const (
	StateStopped    = "stopped"
	StateStarting   = "starting"
	StateRunning    = "running"
	StateRestarting = "restarting"
	StateCrashed    = "crashed"
	StateMissing    = "missing"
)

// ServerStatus describes one language server for the current workspace.
// Generation changes on every (re)start; clients must reconnect when it does.
type ServerStatus struct {
	ID             string   `json:"id"`
	Name           string   `json:"name"`
	Languages      []string `json:"languages"`
	State          string   `json:"state"`
	Generation     int      `json:"generation"`
	Message        string   `json:"message"`
	InstallCommand string   `json:"installCommand"`
}

// Interpreter is a Python installation the user can pick.
type Interpreter struct {
	Path    string `json:"path"`
	Version string `json:"version"`
	// Kind is "venv", "conda" or "path".
	Kind  string `json:"kind"`
	Label string `json:"label"`
}

// Progress is a server's work-done progress. Percentage is 0 when the server gives none.
type Progress struct {
	Server     string `json:"server"`
	Token      string `json:"token"`
	Title      string `json:"title"`
	Message    string `json:"message"`
	Percentage int    `json:"percentage"`
	Done       bool   `json:"done"`
}

// MessageData is one JSON-RPC message from a server to the client.
type MessageData struct {
	ID         string `json:"id"`
	Generation int    `json:"generation"`
	Message    string `json:"message"`
}
