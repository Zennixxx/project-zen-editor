package agent

import "google.golang.org/genai"

// Model is a Gemini model the agent can use.
type Model struct {
	ID              string       `json:"id"`
	DisplayName     string       `json:"displayName"`
	InputTokenLimit int          `json:"inputTokenLimit"`
	Thinking        ThinkingCaps `json:"thinking"`
}

// ThinkingCaps describes how a model's reasoning effort is chosen.
// For kind "budget" the levels are mapped to a thinkingBudget in Go.
type ThinkingCaps struct {
	Kind       string   `json:"kind"` // "level", "budget" or "none"
	Levels     []string `json:"levels"`
	CanDisable bool     `json:"canDisable"`
	Default    string   `json:"default"`
}

// ConversationSummary is one row of the history list.
type ConversationSummary struct {
	ID      string `json:"id"`
	Title   string `json:"title"`
	Updated string `json:"updated"` // RFC3339
	Model   string `json:"model"`
}

// Conversation is everything the chat view shows.
type Conversation struct {
	ID           string     `json:"id"`
	Title        string     `json:"title"`
	Model        string     `json:"model"`
	Mode         string     `json:"mode"`
	Thinking     string     `json:"thinking"`
	Turns        []Turn     `json:"turns"`
	PendingEdits []FileEdit `json:"pendingEdits"`
	Running      bool       `json:"running"`
}

// Turn is one message of the chat.
type Turn struct {
	ID      string        `json:"id"`
	Role    string        `json:"role"` // "user" or "model"
	Parts   []Part        `json:"parts"`
	Usage   *Usage        `json:"usage,omitempty"`
	Context []ContextItem `json:"context,omitempty"`
	Error   string        `json:"error,omitempty"`
	Stopped bool          `json:"stopped,omitempty"`
}

// Part is a piece of a turn: text, a thought summary or a tool call.
type Part struct {
	Kind string    `json:"kind"` // "text", "thought" or "tool"
	Text string    `json:"text,omitempty"`
	Tool *ToolCall `json:"tool,omitempty"`
}

// ToolCall is a tool invocation shown in the chat.
type ToolCall struct {
	ID      string        `json:"id"`
	Name    string        `json:"name"`
	Args    string        `json:"args"`   // JSON
	Status  string        `json:"status"` // "running", "done", "error", "awaiting" or "denied"
	Summary string        `json:"summary"`
	Result  string        `json:"result"` // truncated preview
	Confirm *Confirmation `json:"confirm,omitempty"`
}

// Confirmation is a question the user must answer before a tool proceeds.
type Confirmation struct {
	RequestID string `json:"requestId"`
	Kind      string `json:"kind"` // "command" or "read-env"
	Command   string `json:"command,omitempty"`
	Cwd       string `json:"cwd,omitempty"`
	Path      string `json:"path,omitempty"`
	Decision  string `json:"decision,omitempty"` // "allow", "deny" or "always"
}

// FileEdit is a change staged by the agent and waiting for review.
type FileEdit struct {
	Path     string `json:"path"` // absolute
	Rel      string `json:"rel"`
	Kind     string `json:"kind"` // "create", "modify" or "delete"
	Original string `json:"original"`
	Proposed string `json:"proposed"`
	Status   string `json:"status"` // "pending", "accepted" or "rejected"
}

// Usage is the token usage of the latest model request of a turn.
type Usage struct {
	Prompt     int `json:"prompt"`
	Candidates int `json:"candidates"`
	Thoughts   int `json:"thoughts"`
	Cached     int `json:"cached"`
	Total      int `json:"total"`
}

// ContextItem is something the user attached to a message.
// The frontend fills Text for selections and problems; Go reads files and folders itself.
type ContextItem struct {
	Kind      string `json:"kind"` // "file", "folder", "selection", "activeFile" or "problems"
	Path      string `json:"path,omitempty"`
	Text      string `json:"text,omitempty"`
	StartLine int    `json:"startLine,omitempty"`
	EndLine   int    `json:"endLine,omitempty"`
}

// SendRequest starts a model turn.
type SendRequest struct {
	ConversationID string        `json:"conversationId"`
	Text           string        `json:"text"`
	Mode           string        `json:"mode"` // "ask" or "agent"
	Model          string        `json:"model"`
	Thinking       string        `json:"thinking"` // one of ThinkingCaps.Levels, or empty for the model default
	Context        []ContextItem `json:"context"`
}

// Retry describes a backoff before another attempt.
type Retry struct {
	Attempt  int    `json:"attempt"`
	DelaySec int    `json:"delaySec"`
	Reason   string `json:"reason"`
}

// AgentEvent is the payload of events.AgentEvent.
type AgentEvent struct {
	ConversationID string     `json:"conversationId"`
	TurnID         string     `json:"turnId"`
	Type           string     `json:"type"`
	Text           string     `json:"text,omitempty"`
	Tool           *ToolCall  `json:"tool,omitempty"`
	Usage          *Usage     `json:"usage,omitempty"`
	Edits          []FileEdit `json:"edits,omitempty"`
	Retry          *Retry     `json:"retry,omitempty"`
	Notice         string     `json:"notice,omitempty"`
	Error          string     `json:"error,omitempty"`
	Stopped        bool       `json:"stopped,omitempty"`
}

// Event types of AgentEvent.
const (
	eventTurnStart = "turn-start"
	eventText      = "text"
	eventThought   = "thought"
	eventTool      = "tool"
	eventUsage     = "usage"
	eventEdits     = "edits"
	eventRetry     = "retry"
	eventNotice    = "notice"
	eventError     = "error"
	eventTurnEnd   = "turn-end"
)

// Modes.
const (
	modeAsk   = "ask"
	modeAgent = "agent"
)

// Tool call statuses.
const (
	statusRunning  = "running"
	statusDone     = "done"
	statusError    = "error"
	statusAwaiting = "awaiting"
	statusDenied   = "denied"
)

// Edit kinds and statuses.
const (
	editCreate  = "create"
	editModify  = "modify"
	editDelete  = "delete"
	editPending = "pending"
)

// Confirmation kinds and decisions.
const (
	confirmCommand = "command"
	confirmReadEnv = "read-env"
	decisionAllow  = "allow"
	decisionDeny   = "deny"
	decisionAlways = "always"
)

// history is the model-facing transcript, kept with every part so thought signatures survive.
type history = []*genai.Content
