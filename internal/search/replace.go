package search

import (
	"errors"
	"fmt"
	"regexp"
	"strings"
	"unicode"
	"unicode/utf8"

	"github.com/Zennixxx/project-zen-editor/internal/fs"
)

// ReplaceResult reports what a replace changed.
type ReplaceResult struct {
	Files        int      `json:"files"`
	Replacements int      `json:"replacements"`
	Errors       []string `json:"errors"`
}

// TextResult is the outcome of replacing inside an open buffer.
type TextResult struct {
	Text         string `json:"text"`
	Replacements int    `json:"replacements"`
}

type replacer struct {
	re        *regexp.Regexp
	template  string
	literal   bool
	wholeWord bool
}

var groupRef = regexp.MustCompile(`\$(\d+|&)`)

func newReplacer(q Query, replacement string) (*replacer, error) {
	pattern := q.Text
	if !q.Regex {
		pattern = regexp.QuoteMeta(pattern)
	}
	if !q.MatchCase {
		pattern = "(?i)" + pattern
	}
	re, err := regexp.Compile(pattern)
	if err != nil {
		return nil, fmt.Errorf("invalid pattern: %w", err)
	}
	r := &replacer{re: re, literal: !q.Regex, wholeWord: q.WholeWord, template: replacement}
	if q.Regex {
		// Go would read "$1a" as a group named "1a".
		r.template = groupRef.ReplaceAllStringFunc(replacement, func(ref string) string {
			if ref == "$&" {
				return "${0}"
			}
			return "${" + ref[1:] + "}"
		})
	}
	return r, nil
}

func isWordRune(r rune) bool {
	return r == '_' || unicode.IsLetter(r) || unicode.IsDigit(r)
}

// Go's \b only knows ASCII, so whole-word matching is checked by hand to work for Cyrillic.
func wordBounded(line string, start, end int) bool {
	if start > 0 {
		if r, _ := utf8.DecodeLastRuneInString(line[:start]); isWordRune(r) {
			return false
		}
	}
	if end < len(line) {
		if r, _ := utf8.DecodeRuneInString(line[end:]); isWordRune(r) {
			return false
		}
	}
	return true
}

func (r *replacer) line(line string) (string, int) {
	matches := r.re.FindAllStringSubmatchIndex(line, -1)
	if matches == nil {
		return line, 0
	}
	var out []byte
	last, count := 0, 0
	for _, m := range matches {
		if r.wholeWord && !wordBounded(line, m[0], m[1]) {
			continue
		}
		out = append(out, line[last:m[0]]...)
		if r.literal {
			out = append(out, r.template...)
		} else {
			out = r.re.ExpandString(out, r.template, line, m)
		}
		last = m[1]
		count++
	}
	if count == 0 {
		return line, 0
	}
	return string(append(out, line[last:]...)), count
}

// text replaces line by line, as ripgrep matches, and keeps every line ending.
func (r *replacer) text(text string) (string, int) {
	var out strings.Builder
	out.Grow(len(text))
	total := 0
	for chunk := range strings.SplitAfterSeq(text, "\n") {
		body := strings.TrimRight(chunk, "\r\n")
		replaced, count := r.line(body)
		out.WriteString(replaced)
		out.WriteString(chunk[len(body):])
		total += count
	}
	return out.String(), total
}

// ReplaceInText applies a replace to the text of an open, unsaved buffer.
func (s *Service) ReplaceInText(q Query, replacement, text string) (TextResult, error) {
	r, err := newReplacer(q, replacement)
	if err != nil {
		return TextResult{}, fmt.Errorf("replace: %w", err)
	}
	replaced, count := r.text(text)
	return TextResult{Text: replaced, Replacements: count}, nil
}

// ReplaceInFiles applies a replace to files on disk, keeping their encoding.
func (s *Service) ReplaceInFiles(q Query, replacement string, paths []string) (ReplaceResult, error) {
	r, err := newReplacer(q, replacement)
	if err != nil {
		return ReplaceResult{}, fmt.Errorf("replace: %w", err)
	}
	files := fs.New("")
	var result ReplaceResult
	for _, path := range paths {
		count, err := replaceFile(files, r, path)
		if err != nil {
			result.Errors = append(result.Errors, err.Error())
			continue
		}
		if count > 0 {
			result.Files++
			result.Replacements += count
		}
	}
	return result, nil
}

func replaceFile(files *fs.Service, r *replacer, path string) (int, error) {
	file, err := files.ReadFile(path, "")
	if err != nil {
		return 0, err
	}
	if file.Binary || file.TooLarge {
		return 0, nil
	}
	replaced, count := r.text(file.Text)
	if count == 0 {
		return 0, nil
	}
	// An empty EOL keeps each line's own ending, even in mixed files.
	result, err := files.WriteFile(fs.WriteRequest{Path: path, Text: replaced, Encoding: file.Encoding, ETag: file.ETag})
	if err != nil {
		return 0, err
	}
	if result.Conflict {
		return 0, errors.New(path + " changed on disk during the replace")
	}
	return count, nil
}
