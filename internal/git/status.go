package git

import (
	"fmt"
	"path/filepath"
	"strconv"
	"strings"
)

// parseStatus reads `git status --porcelain=v2 -z --branch`. Entries are
// resolved against root, the repository's top-level folder.
func parseStatus(data []byte, root string) (State, error) {
	state := State{Changes: []Change{}}
	records := strings.Split(string(data), "\x00")
	add := func(rel, orig, group, status string) {
		state.Changes = append(state.Changes, Change{
			Path: filepath.Join(root, filepath.FromSlash(rel)), Rel: rel, OrigRel: orig, Group: group, Status: status,
		})
	}
	for i := 0; i < len(records); i++ {
		rec := records[i]
		if rec == "" {
			continue
		}
		switch rec[0] {
		case '#':
			parseHeader(&state, rec)
		case '1':
			fields := strings.SplitN(rec, " ", 9)
			if len(fields) < 9 {
				return State{}, fmt.Errorf("parse status: bad entry %q", rec)
			}
			addPair(add, fields[1], fields[8], "")
		case '2':
			fields := strings.SplitN(rec, " ", 10)
			if len(fields) < 10 || i+1 >= len(records) || records[i+1] == "" {
				return State{}, fmt.Errorf("parse status: bad rename entry %q", rec)
			}
			i++
			addPair(add, fields[1], fields[9], records[i])
		case 'u':
			fields := strings.SplitN(rec, " ", 11)
			if len(fields) < 11 {
				return State{}, fmt.Errorf("parse status: bad unmerged entry %q", rec)
			}
			add(fields[10], "", "conflict", "U")
		case '?':
			add(strings.TrimPrefix(rec, "? "), "", "untracked", "?")
		}
	}
	return state, nil
}

// addPair splits an XY code into the staged and the unstaged side.
func addPair(add func(rel, orig, group, status string), xy, rel, orig string) {
	if x := statusLetter(xy[0]); x != "" {
		add(rel, orig, "staged", x)
	}
	if y := statusLetter(xy[1]); y != "" {
		// A rename is staged; changes made after it concern the new path only.
		add(rel, "", "unstaged", y)
	}
}

func statusLetter(code byte) string {
	switch code {
	case 'M', 'T':
		return "M"
	case 'A', 'D', 'R', 'C':
		return string(code)
	default:
		return ""
	}
}

func parseHeader(state *State, rec string) {
	fields := strings.Fields(rec)
	if len(fields) < 3 {
		return
	}
	value := strings.Join(fields[2:], " ")
	switch fields[1] {
	case "branch.oid":
		if value != "(initial)" {
			state.Head = value[:min(len(value), 7)]
		}
	case "branch.head":
		if value != "(detached)" {
			state.Branch = value
		}
	case "branch.upstream":
		state.Upstream = value
	case "branch.ab":
		if len(fields) >= 4 {
			state.Ahead, _ = strconv.Atoi(strings.TrimPrefix(fields[2], "+"))
			state.Behind, _ = strconv.Atoi(strings.TrimPrefix(fields[3], "-"))
		}
	}
}
