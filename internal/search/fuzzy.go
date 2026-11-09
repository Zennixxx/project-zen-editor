package search

import (
	"cmp"
	"path/filepath"
	"slices"
	"strings"
	"unicode"
)

// QuickOpenItem is one Quick Open result. Hits are rune offsets into Rel.
type QuickOpenItem struct {
	Path string `json:"path"`
	Rel  string `json:"rel"`
	Hits []int  `json:"hits"`
}

type indexEntry struct {
	rel       string
	lower     []rune
	original  []rune
	nameStart int
}

func buildIndex(paths []string) []indexEntry {
	entries := make([]indexEntry, 0, len(paths))
	for _, rel := range paths {
		original := []rune(rel)
		lower := make([]rune, len(original))
		nameStart := 0
		for i, r := range original {
			lower[i] = unicode.ToLower(r)
			if r == '/' {
				nameStart = i + 1
			}
		}
		entries = append(entries, indexEntry{rel: rel, lower: lower, original: original, nameStart: nameStart})
	}
	return entries
}

func normalizeQuery(query string) []rune {
	var needle []rune
	for _, r := range query {
		switch {
		case unicode.IsSpace(r):
		case r == '\\':
			needle = append(needle, '/')
		default:
			needle = append(needle, unicode.ToLower(r))
		}
	}
	return needle
}

func boundary(entry *indexEntry, at int) bool {
	if at == 0 {
		return true
	}
	previous := entry.original[at-1]
	if strings.ContainsRune("/\\._- ", previous) {
		return true
	}
	return unicode.IsLower(previous) && unicode.IsUpper(entry.original[at])
}

// match walks the needle through entry.lower from start, preferring a run at a
// word boundary over the first occurrence of each character.
func match(entry *indexEntry, needle []rune, start int) (hits []int, score int, ok bool) {
	from := start
	previous := -2
	hits = make([]int, 0, len(needle))
	for i, r := range needle {
		at := -1
		for j := from; j < len(entry.lower); j++ {
			if entry.lower[j] != r {
				continue
			}
			if at < 0 {
				at = j
			}
			if j == previous+1 || boundary(entry, j) {
				at = j
				break
			}
			// A later boundary must leave room for the rest of the needle.
			if len(entry.lower)-j < len(needle)-i {
				break
			}
		}
		if at < 0 {
			return nil, 0, false
		}
		if at == previous+1 {
			score += 6
		}
		if boundary(entry, at) {
			score += 4
		}
		hits = append(hits, at)
		previous = at
		from = at + 1
	}
	return hits, score, true
}

func rank(index []indexEntry, root, query string, limit int) []QuickOpenItem {
	needle := normalizeQuery(query)
	type scored struct {
		entry *indexEntry
		hits  []int
		score int
	}
	matches := make([]scored, 0, min(len(index), 4096))
	for i := range index {
		entry := &index[i]
		if len(needle) == 0 {
			matches = append(matches, scored{entry: entry})
			continue
		}
		// A match inside the file name beats one spread over the folders.
		hits, score, ok := match(entry, needle, entry.nameStart)
		if ok {
			score += 40
			if len(needle) == len(entry.lower)-entry.nameStart {
				score += 40
			}
		} else if hits, score, ok = match(entry, needle, 0); !ok {
			continue
		}
		matches = append(matches, scored{entry: entry, hits: hits, score: score})
	}
	slices.SortFunc(matches, func(a, b scored) int {
		return cmp.Or(
			cmp.Compare(b.score, a.score),
			cmp.Compare(len(a.entry.lower), len(b.entry.lower)),
			cmp.Compare(a.entry.rel, b.entry.rel),
		)
	})
	items := make([]QuickOpenItem, 0, min(len(matches), limit))
	for _, m := range matches[:min(len(matches), limit)] {
		items = append(items, QuickOpenItem{Path: filepath.Join(root, filepath.FromSlash(m.entry.rel)), Rel: m.entry.rel, Hits: m.hits})
	}
	return items
}
