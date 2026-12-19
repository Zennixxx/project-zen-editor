package dap

import "encoding/json"

type protocolMessage struct {
	Seq  int    `json:"seq"`
	Type string `json:"type"`
}

type dapRequest struct {
	Seq       int    `json:"seq"`
	Type      string `json:"type"`
	Command   string `json:"command"`
	Arguments any    `json:"arguments,omitempty"`
}

type dapResponse struct {
	Seq        int             `json:"seq"`
	Type       string          `json:"type"`
	RequestSeq int             `json:"request_seq"`
	Success    bool            `json:"success"`
	Command    string          `json:"command"`
	Message    string          `json:"message,omitempty"`
	Body       json.RawMessage `json:"body,omitempty"`
}

type dapEvent struct {
	Seq   int             `json:"seq"`
	Type  string          `json:"type"`
	Event string          `json:"event"`
	Body  json.RawMessage `json:"body,omitempty"`
}

type initializeArgs struct {
	ClientID                     string `json:"clientID"`
	ClientName                   string `json:"clientName"`
	AdapterID                    string `json:"adapterID"`
	LinesStartAt1                bool   `json:"linesStartAt1"`
	ColumnsStartAt1              bool   `json:"columnsStartAt1"`
	PathFormat                   string `json:"pathFormat"`
	SupportsVariableType         bool   `json:"supportsVariableType"`
	SupportsRunInTerminalRequest bool   `json:"supportsRunInTerminalRequest"`
}

type capabilities struct {
	SupportsConfigurationDoneRequest bool `json:"supportsConfigurationDoneRequest"`
	SupportsConditionalBreakpoints   bool `json:"supportsConditionalBreakpoints"`
	SupportsEvaluateForHovers        bool `json:"supportsEvaluateForHovers"`
}

type source struct {
	Name string `json:"name,omitempty"`
	Path string `json:"path,omitempty"`
}

type sourceBreakpoint struct {
	Line      int    `json:"line"`
	Condition string `json:"condition,omitempty"`
}

type dapBreakpoint struct {
	ID       int     `json:"id,omitempty"`
	Verified bool    `json:"verified"`
	Message  string  `json:"message,omitempty"`
	Source   *source `json:"source,omitempty"`
	Line     int     `json:"line,omitempty"`
}

type setBreakpointsArgs struct {
	Source      source             `json:"source"`
	Breakpoints []sourceBreakpoint `json:"breakpoints"`
}

type setBreakpointsBody struct {
	Breakpoints []dapBreakpoint `json:"breakpoints"`
}

type setExceptionBreakpointsArgs struct {
	Filters []string `json:"filters"`
}

type threadsBody struct {
	Threads []dapThread `json:"threads"`
}

type dapThread struct {
	ID   int    `json:"id"`
	Name string `json:"name"`
}

type stackTraceArgs struct {
	ThreadID   int `json:"threadId"`
	StartFrame int `json:"startFrame,omitempty"`
	Levels     int `json:"levels,omitempty"`
}

type stackTraceBody struct {
	StackFrames []dapStackFrame `json:"stackFrames"`
	TotalFrames int             `json:"totalFrames,omitempty"`
}

type dapStackFrame struct {
	ID               int     `json:"id"`
	Name             string  `json:"name"`
	Source           *source `json:"source,omitempty"`
	Line             int     `json:"line"`
	Column           int     `json:"column"`
	ModuleID         any     `json:"moduleId,omitempty"`
	PresentationHint string  `json:"presentationHint,omitempty"`
}

type scopesArgs struct {
	FrameID int `json:"frameId"`
}

type scopesBody struct {
	Scopes []dapScope `json:"scopes"`
}

type dapScope struct {
	Name               string `json:"name"`
	VariablesReference int    `json:"variablesReference"`
	Expensive          bool   `json:"expensive"`
}

type variablesArgs struct {
	VariablesReference int `json:"variablesReference"`
}

type variablesBody struct {
	Variables []dapVariable `json:"variables"`
}

type dapVariable struct {
	Name               string `json:"name"`
	Value              string `json:"value"`
	Type               string `json:"type,omitempty"`
	VariablesReference int    `json:"variablesReference"`
	EvaluateName       string `json:"evaluateName,omitempty"`
}

type evaluateArgs struct {
	Expression string `json:"expression"`
	FrameID    int    `json:"frameId,omitempty"`
	Context    string `json:"context,omitempty"`
}

type evaluateBody struct {
	Result             string `json:"result"`
	Type               string `json:"type,omitempty"`
	VariablesReference int    `json:"variablesReference"`
}

type threadActionArgs struct {
	ThreadID int `json:"threadId"`
}

type stoppedBody struct {
	Reason            string `json:"reason"`
	Description       string `json:"description,omitempty"`
	ThreadID          int    `json:"threadId"`
	AllThreadsStopped bool   `json:"allThreadsStopped,omitempty"`
}

type continuedBody struct {
	ThreadID            int  `json:"threadId"`
	AllThreadsContinued bool `json:"allThreadsContinued,omitempty"`
}

type outputBody struct {
	Category string  `json:"category,omitempty"`
	Output   string  `json:"output"`
	Source   *source `json:"source,omitempty"`
	Line     int     `json:"line,omitempty"`
}

type breakpointEventBody struct {
	Reason     string        `json:"reason"`
	Breakpoint dapBreakpoint `json:"breakpoint"`
}

type disconnectArgs struct {
	Restart           bool `json:"restart,omitempty"`
	TerminateDebuggee bool `json:"terminateDebuggee,omitempty"`
}
