package search

import (
	"bufio"
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"path/filepath"
	"strings"
	"sync"
	"time"
	"unicode/utf16"
	"unicode/utf8"

	"github.com/Zennixxx/project-zen-editor/internal/events"
	"github.com/Zennixxx/project-zen-editor/internal/logx"
	"github.com/Zennixxx/project-zen-editor/internal/proc"
)

const (
	maxMatches    = 20000
	batchInterval = 60 * time.Millisecond
	batchMatches  = 400
	previewBefore = 40
	previewAfter  = 160
)

// Query is what the search box holds.
type Query struct {
	Text      string   `json:"text"`
	Regex     bool     `json:"regex"`
	MatchCase bool     `json:"matchCase"`
	WholeWord bool     `json:"wholeWord"`
	Include   []string `json:"include"`
	Exclude   []string `json:"exclude"`
}

func searchArgs(q Query) []string {
	args := []string{"--json", "--hidden", "--no-messages"}
	if !q.Regex {
		args = append(args, "--fixed-strings")
	}
	if !q.MatchCase {
		args = append(args, "--ignore-case")
	}
	if q.WholeWord {
		args = append(args, "--word-regexp")
	}
	for _, pattern := range q.Include {
		for _, glob := range expandGlob(pattern) {
			args = append(args, "--glob", glob)
		}
	}
	args = append(args, excludeArgs(q.Exclude)...)
	return append(args, "--regexp", q.Text)
}

// Start begins a search and cancels the previous one. Results arrive as events.
func (s *Service) Start(id int, q Query) error {
	rg, err := binary()
	if err != nil {
		return fmt.Errorf("search: %w", err)
	}
	ctx, cancel := context.WithCancel(context.Background())
	s.mu.Lock()
	if s.root == "" {
		s.mu.Unlock()
		cancel()
		return errors.New("search: no folder is open")
	}
	if s.cancel != nil {
		s.cancel()
	}
	s.cancel = cancel
	root := s.root
	s.mu.Unlock()

	logx.Go("search.run", func() {
		defer cancel()
		data := run(ctx, cancel, rg, root, q, func(files []events.SearchFile) {
			emit(events.SearchResults, events.SearchResultsData{ID: id, Files: files})
		})
		data.ID = id
		emit(events.SearchDone, data)
	})
	return nil
}

// Cancel stops the running search.
func (s *Service) Cancel() {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.cancel != nil {
		s.cancel()
		s.cancel = nil
	}
}

func run(ctx context.Context, cancel context.CancelFunc, rg, root string, q Query, send func([]events.SearchFile)) events.SearchDoneData {
	reader, writer := io.Pipe()
	var stderr strings.Builder
	process, err := proc.Start(ctx, rg, searchArgs(q), proc.Options{Dir: root, Stdout: writer, Stderr: &stderr})
	if err != nil {
		return events.SearchDoneData{Error: err.Error()}
	}

	var waitErr error
	var wg sync.WaitGroup
	wg.Add(1)
	logx.Go("search.wait", func() {
		defer wg.Done()
		waitErr = process.Wait()
		_ = writer.Close()
	})

	collect := newCollector(root, send)
	truncated := collect.read(reader, cancel)
	_ = reader.Close()
	wg.Wait()
	collect.flush()

	result := events.SearchDoneData{Truncated: truncated}
	// Exit code 1 means no matches; a cancelled search reports nothing.
	if waitErr != nil && !proc.IsExitCode(waitErr, 1) && !truncated && ctx.Err() == nil {
		result.Error = strings.TrimSpace(stderr.String())
		if result.Error == "" {
			result.Error = waitErr.Error()
		}
	}
	return result
}

type rgText struct {
	Text  *string `json:"text"`
	Bytes *string `json:"bytes"`
}

func (t rgText) value() string {
	if t.Text != nil {
		return *t.Text
	}
	if t.Bytes != nil {
		raw, err := base64.StdEncoding.DecodeString(*t.Bytes)
		if err == nil {
			return strings.ToValidUTF8(string(raw), "�")
		}
	}
	return ""
}

type rgMessage struct {
	Type string `json:"type"`
	Data struct {
		Path       rgText `json:"path"`
		Lines      rgText `json:"lines"`
		LineNumber int    `json:"line_number"`
		Submatches []struct {
			Start int `json:"start"`
			End   int `json:"end"`
		} `json:"submatches"`
	} `json:"data"`
}

type collector struct {
	root  string
	send  func([]events.SearchFile)
	files []events.SearchFile
	index map[string]int
	count int
	sent  time.Time
	total int
}

func newCollector(root string, send func([]events.SearchFile)) *collector {
	return &collector{root: root, send: send, index: map[string]int{}, sent: time.Now()}
}

// read consumes ripgrep's JSON lines and reports whether the match limit stopped it.
func (c *collector) read(reader io.Reader, cancel context.CancelFunc) bool {
	scanner := bufio.NewScanner(reader)
	// A minified file can put megabytes on one line.
	scanner.Buffer(make([]byte, 64*1024), 256*1024*1024)
	for scanner.Scan() {
		var message rgMessage
		if err := json.Unmarshal(scanner.Bytes(), &message); err != nil || message.Type != "match" {
			continue
		}
		c.add(&message)
		if c.count >= batchMatches || time.Since(c.sent) >= batchInterval {
			c.flush()
		}
		if c.total >= maxMatches {
			cancel()
			return true
		}
	}
	return false
}

func (c *collector) add(message *rgMessage) {
	rel := filepath.ToSlash(message.Data.Path.value())
	at, seen := c.index[rel]
	if !seen {
		at = len(c.files)
		c.index[rel] = at
		c.files = append(c.files, events.SearchFile{Path: filepath.Join(c.root, filepath.FromSlash(rel)), Rel: rel})
	}
	line := strings.TrimRight(message.Data.Lines.value(), "\r\n")
	for _, sub := range message.Data.Submatches {
		if sub.Start > len(line) {
			continue
		}
		end := min(sub.End, len(line))
		c.files[at].Matches = append(c.files[at].Matches, events.SearchMatch{
			Line:   message.Data.LineNumber,
			Column: utf16Len(line[:sub.Start]) + 1,
			Length: utf16Len(line[sub.Start:end]),
			Before: tail(strings.TrimLeft(line[:sub.Start], " \t"), previewBefore),
			Text:   line[sub.Start:end],
			After:  head(line[end:], previewAfter),
		})
		c.count++
		c.total++
	}
}

func (c *collector) flush() {
	c.sent = time.Now()
	if len(c.files) == 0 {
		return
	}
	c.send(c.files)
	c.files = nil
	c.index = map[string]int{}
	c.count = 0
}

func utf16Len(text string) int {
	n := 0
	for _, r := range text {
		n += utf16.RuneLen(r)
	}
	return n
}

func head(text string, runes int) string {
	if utf8.RuneCountInString(text) <= runes {
		return text
	}
	return string([]rune(text)[:runes])
}

func tail(text string, runes int) string {
	all := []rune(text)
	if len(all) <= runes {
		return text
	}
	return "…" + string(all[len(all)-runes:])
}
