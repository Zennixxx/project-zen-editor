package lsp

import (
	"encoding/json"
	"fmt"
	"net/url"
	"path/filepath"
	"runtime"
	"strings"
)

const (
	methodRegister   = "client/registerCapability"
	methodUnregister = "client/unregisterCapability"
	methodWatched    = "workspace/didChangeWatchedFiles"
)

// envelope is the part of a JSON-RPC message the manager looks at.
type envelope struct {
	ID     json.RawMessage `json:"id,omitempty"`
	Method string          `json:"method,omitempty"`
	Params json.RawMessage `json:"params,omitempty"`
}

func parseEnvelope(body []byte) (envelope, error) {
	var env envelope
	if err := json.Unmarshal(body, &env); err != nil {
		return env, fmt.Errorf("parse message: %w", err)
	}
	return env, nil
}

// patchInitialize points the request at the open workspace and merges the
// configured initialization options over the client's.
func patchInitialize(body []byte, root string, initOptions map[string]any) ([]byte, error) {
	var msg map[string]any
	if err := json.Unmarshal(body, &msg); err != nil {
		return nil, fmt.Errorf("parse initialize: %w", err)
	}
	params, _ := msg["params"].(map[string]any)
	if params == nil {
		params = map[string]any{}
	}
	if root == "" {
		params["rootUri"], params["rootPath"], params["workspaceFolders"] = nil, nil, nil
	} else {
		uri := pathToURI(root)
		params["rootUri"] = uri
		params["rootPath"] = root
		params["workspaceFolders"] = []any{map[string]any{"uri": uri, "name": filepath.Base(root)}}
	}
	caps, _ := params["capabilities"].(map[string]any)
	workspace, _ := caps["workspace"].(map[string]any)
	if caps == nil {
		caps = map[string]any{}
	}
	if workspace == nil {
		workspace = map[string]any{}
	}
	workspace["configuration"] = true
	workspace["workspaceFolders"] = true
	watched, _ := workspace["didChangeWatchedFiles"].(map[string]any)
	if watched == nil {
		watched = map[string]any{}
	}
	watched["dynamicRegistration"] = true
	workspace["didChangeWatchedFiles"] = watched
	caps["workspace"] = workspace
	params["capabilities"] = caps
	if len(initOptions) > 0 {
		existing, _ := params["initializationOptions"].(map[string]any)
		params["initializationOptions"] = mergeMaps(existing, initOptions)
	}
	msg["params"] = params
	out, err := json.Marshal(msg)
	if err != nil {
		return nil, fmt.Errorf("encode initialize: %w", err)
	}
	return out, nil
}

// configurationResult answers a workspace/configuration request.
func configurationResult(params json.RawMessage, c *config) ([]any, error) {
	var req struct {
		Items []struct {
			Section string `json:"section"`
		} `json:"items"`
	}
	if err := json.Unmarshal(params, &req); err != nil {
		return nil, fmt.Errorf("parse configuration request: %w", err)
	}
	out := make([]any, len(req.Items))
	for i, item := range req.Items {
		out[i] = c.section(item.Section)
	}
	return out, nil
}

// registration is one entry of client/registerCapability or client/unregisterCapability.
type registration struct {
	ID              string          `json:"id"`
	Method          string          `json:"method"`
	RegisterOptions json.RawMessage `json:"registerOptions,omitempty"`
}

// splitWatchedFiles removes the didChangeWatchedFiles entries from a
// (un)register request. rest is nil when no other entry remains.
func splitWatchedFiles(body []byte, listKey string) (rest []byte, removed []registration, err error) {
	var msg map[string]json.RawMessage
	if err = json.Unmarshal(body, &msg); err != nil {
		return nil, nil, fmt.Errorf("parse registration: %w", err)
	}
	var params map[string]json.RawMessage
	if err = json.Unmarshal(msg["params"], &params); err != nil {
		return nil, nil, fmt.Errorf("parse registration params: %w", err)
	}
	var entries []json.RawMessage
	if err = json.Unmarshal(params[listKey], &entries); err != nil {
		return nil, nil, fmt.Errorf("parse registration list: %w", err)
	}
	var kept []json.RawMessage
	for _, raw := range entries {
		var reg registration
		if err = json.Unmarshal(raw, &reg); err != nil {
			return nil, nil, fmt.Errorf("parse registration entry: %w", err)
		}
		if reg.Method == methodWatched {
			removed = append(removed, reg)
		} else {
			kept = append(kept, raw)
		}
	}
	if len(removed) == 0 {
		return body, nil, nil
	}
	if len(kept) == 0 {
		return nil, removed, nil
	}
	if params[listKey], err = json.Marshal(kept); err != nil {
		return nil, nil, fmt.Errorf("encode registrations: %w", err)
	}
	if msg["params"], err = json.Marshal(params); err != nil {
		return nil, nil, fmt.Errorf("encode registration params: %w", err)
	}
	rest, err = json.Marshal(msg)
	if err != nil {
		return nil, nil, fmt.Errorf("encode registration: %w", err)
	}
	return rest, removed, nil
}

func marshalResponse(id json.RawMessage, result any) ([]byte, error) {
	data, err := json.Marshal(struct {
		JSONRPC string          `json:"jsonrpc"`
		ID      json.RawMessage `json:"id"`
		Result  any             `json:"result"`
	}{"2.0", id, result})
	if err != nil {
		return nil, fmt.Errorf("encode response: %w", err)
	}
	return data, nil
}

func marshalNotification(method string, params any) ([]byte, error) {
	data, err := json.Marshal(struct {
		JSONRPC string `json:"jsonrpc"`
		Method  string `json:"method"`
		Params  any    `json:"params"`
	}{"2.0", method, params})
	if err != nil {
		return nil, fmt.Errorf("encode notification: %w", err)
	}
	return data, nil
}

// progressUpdate decodes a $/progress notification.
func progressUpdate(server string, params json.RawMessage, titles map[string]string) (Progress, bool) {
	var p struct {
		Token json.RawMessage `json:"token"`
		Value struct {
			Kind       string `json:"kind"`
			Title      string `json:"title"`
			Message    string `json:"message"`
			Percentage int    `json:"percentage"`
		} `json:"value"`
	}
	if err := json.Unmarshal(params, &p); err != nil || len(p.Token) == 0 {
		return Progress{}, false
	}
	token := strings.Trim(string(p.Token), `"`)
	out := Progress{Server: server, Token: token, Title: p.Value.Title, Message: p.Value.Message, Percentage: p.Value.Percentage}
	switch p.Value.Kind {
	case "begin":
		titles[token] = p.Value.Title
	case "report":
		out.Title = titles[token]
	case "end":
		out.Title = titles[token]
		out.Done = true
		delete(titles, token)
	default:
		return Progress{}, false
	}
	return out, true
}

func pathToURI(path string) string {
	p := filepath.ToSlash(path)
	if runtime.GOOS == "windows" || (len(p) > 1 && p[1] == ':') {
		p = "/" + p
	}
	return (&url.URL{Scheme: "file", Path: p}).String()
}

func uriToPath(uri string) string {
	u, err := url.Parse(uri)
	if err != nil || u.Scheme != "file" {
		return ""
	}
	p := u.Path
	if len(p) > 2 && p[0] == '/' && p[2] == ':' {
		p = p[1:]
	}
	return filepath.FromSlash(p)
}
