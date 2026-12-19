package dap

// SessionState describes the lifecycle of a debug session.
type SessionState string

const (
	StateIdle     SessionState = "idle"
	StateStarting SessionState = "starting"
	StateRunning  SessionState = "running"
	StatePaused   SessionState = "paused"
)

// LaunchConfig describes one debug launch or attach configuration.
type LaunchConfig struct {
	Name        string            `json:"name"`
	Type        string            `json:"type"`
	Request     string            `json:"request"`
	Program     string            `json:"program,omitempty"`
	Module      string            `json:"module,omitempty"`
	Project     string            `json:"project,omitempty"`
	Args        []string          `json:"args,omitempty"`
	Cwd         string            `json:"cwd,omitempty"`
	Env         map[string]string `json:"env,omitempty"`
	Python      string            `json:"python,omitempty"`
	Console     string            `json:"console,omitempty"`
	JustMyCode  *bool             `json:"justMyCode,omitempty"`
	StopOnEntry bool              `json:"stopOnEntry,omitempty"`
	Host        string            `json:"host,omitempty"`
	Port        int               `json:"port,omitempty"`
	ProcessID   int               `json:"processId,omitempty"`
}

// ConfigurationsResult is the parsed contents of .zen/launch.json.
type ConfigurationsResult struct {
	Configs  []LaunchConfig `json:"configs"`
	Problems []string       `json:"problems"`
	Exists   bool           `json:"exists"`
}

// Breakpoint is a user breakpoint in a source file.
type Breakpoint struct {
	ID         string `json:"id"`
	Path       string `json:"path"`
	Line       int    `json:"line"`
	Enabled    bool   `json:"enabled"`
	Condition  string `json:"condition,omitempty"`
	Verified   bool   `json:"verified"`
	Message    string `json:"message,omitempty"`
	ActualLine int    `json:"actualLine,omitempty"`
}

// ThreadInfo describes one debuggee thread.
type ThreadInfo struct {
	ID   int    `json:"id"`
	Name string `json:"name"`
}

// StackFrameInfo describes one frame on a call stack.
type StackFrameInfo struct {
	ID     int    `json:"id"`
	Name   string `json:"name"`
	Path   string `json:"path,omitempty"`
	Line   int    `json:"line"`
	Column int    `json:"column"`
	Module string `json:"module,omitempty"`
	Subtle bool   `json:"subtle,omitempty"`
}

// ScopeInfo describes a variable scope of the active stack frame.
type ScopeInfo struct {
	Name               string `json:"name"`
	VariablesReference int    `json:"variablesReference"`
	Expensive          bool   `json:"expensive"`
}

// VariableInfo describes a variable or child property.
type VariableInfo struct {
	Name               string `json:"name"`
	Value              string `json:"value"`
	Type               string `json:"type,omitempty"`
	VariablesReference int    `json:"variablesReference"`
	EvaluateName       string `json:"evaluateName,omitempty"`
}

// WatchEntry is a watch expression and its most recent evaluation.
type WatchEntry struct {
	ID                 string `json:"id"`
	Expression         string `json:"expression"`
	Value              string `json:"value,omitempty"`
	Type               string `json:"type,omitempty"`
	VariablesReference int    `json:"variablesReference"`
	Error              string `json:"error,omitempty"`
}

// ConsoleEntry is one line or evaluation result in the Debug Console.
type ConsoleEntry struct {
	Seq    uint64 `json:"seq"`
	Kind   string `json:"kind"`
	Text   string `json:"text"`
	Source string `json:"source,omitempty"`
	Line   int    `json:"line,omitempty"`
}

// MissingAdapter describes a debug adapter that is not installed.
type MissingAdapter struct {
	Adapter        string `json:"adapter"`
	Message        string `json:"message"`
	InstallCommand string `json:"installCommand,omitempty"`
}

// Snapshot is the complete debug state rendered by the UI.
type Snapshot struct {
	State         SessionState     `json:"state"`
	ConfigName    string           `json:"configName,omitempty"`
	AdapterType   string           `json:"adapterType,omitempty"`
	PauseReason   string           `json:"pauseReason,omitempty"`
	ThreadID      int              `json:"threadId,omitempty"`
	Threads       []ThreadInfo     `json:"threads"`
	Frames        []StackFrameInfo `json:"frames"`
	ActiveFrameID int              `json:"activeFrameId,omitempty"`
	Scopes        []ScopeInfo      `json:"scopes"`
	Locals        []VariableInfo   `json:"locals"`
	Watches       []WatchEntry     `json:"watches"`
	Breakpoints   []Breakpoint     `json:"breakpoints"`
	Console       []ConsoleEntry   `json:"console"`
	LastError     string           `json:"lastError,omitempty"`
	Missing       *MissingAdapter  `json:"missing,omitempty"`
}

// DebugEvent is emitted over Wails events whenever debug state changes.
type DebugEvent struct {
	Kind        string         `json:"kind"`
	Snapshot    *Snapshot      `json:"snapshot,omitempty"`
	Entries     []ConsoleEntry `json:"entries,omitempty"`
	Breakpoints []Breakpoint   `json:"breakpoints,omitempty"`
	Watches     []WatchEntry   `json:"watches,omitempty"`
}
