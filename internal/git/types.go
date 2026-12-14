// Package git runs the git command line for the source control panel.
package git

// Change is one entry of the working tree status.
type Change struct {
	// Path is absolute, with OS separators.
	Path string `json:"path"`
	// Rel is relative to the repository root, with forward slashes.
	Rel string `json:"rel"`
	// OrigRel is the previous path of a rename or copy.
	OrigRel string `json:"origRel"`
	// Group is "staged", "unstaged", "untracked" or "conflict".
	Group string `json:"group"`
	// Status is "M", "A", "D", "R", "C", "U" or "?".
	Status string `json:"status"`
}

// State is everything the UI shows about a repository.
type State struct {
	Available bool   `json:"available"`
	Version   string `json:"version"`
	IsRepo    bool   `json:"isRepo"`
	Root      string `json:"root"`
	// Branch is empty on a detached HEAD.
	Branch string `json:"branch"`
	// Head is the short commit hash, empty before the first commit.
	Head     string `json:"head"`
	Upstream string `json:"upstream"`
	Ahead    int    `json:"ahead"`
	Behind   int    `json:"behind"`
	// Syncing is "push", "pull" or "fetch" while one runs.
	Syncing string `json:"syncing"`
	// Changes may list a file twice: once staged and once unstaged.
	Changes []Change `json:"changes"`
}

// Branch is a local or remote branch.
type Branch struct {
	// Name is "main", or "origin/main" for a remote branch.
	Name     string `json:"name"`
	Remote   bool   `json:"remote"`
	Current  bool   `json:"current"`
	Upstream string `json:"upstream"`
	Head     string `json:"head"`
	Subject  string `json:"subject"`
}

// FileVersion is a file's content at a revision.
type FileVersion struct {
	Exists bool   `json:"exists"`
	Text   string `json:"text"`
	Binary bool   `json:"binary"`
}
