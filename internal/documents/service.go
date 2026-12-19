// Package documents tracks open in-memory document buffers and broadcasts changes.
package documents

import (
	"errors"
	"fmt"
	"sync"

	"github.com/wailsapp/wails/v3/pkg/application"

	"github.com/Zennixxx/project-zen-editor/internal/events"
)

// Document represents an open in-memory document buffer.
type Document struct {
	Path     string `json:"path"`
	Text     string `json:"text"`
	Dirty    bool   `json:"dirty"`
	Version  int64  `json:"version"`
	Etag     string `json:"etag"`
	Encoding string `json:"encoding"`
	EOL      string `json:"eol"`
}

// UpdateRequest contains updates to an open document buffer.
type UpdateRequest struct {
	Path     string `json:"path"`
	Text     string `json:"text"`
	Dirty    bool   `json:"dirty"`
	Etag     string `json:"etag"`
	Encoding string `json:"encoding"`
	EOL      string `json:"eol"`
	Origin   string `json:"origin"`
}

type docEntry struct {
	doc    Document
	owners map[string]struct{}
}

// Service manages open document state across windows.
type Service struct {
	mu   sync.Mutex
	docs map[string]*docEntry
}

// New returns an initialized documents Service.
func New() *Service {
	return &Service{
		docs: make(map[string]*docEntry),
	}
}

// Open creates or retrieves a document buffer, registers origin as an owner, and returns the live snapshot.
func (s *Service) Open(req UpdateRequest) (Document, error) {
	if req.Path == "" {
		return Document{}, errors.New("document path cannot be empty")
	}
	s.mu.Lock()
	defer s.mu.Unlock()

	entry, exists := s.docs[req.Path]
	if !exists {
		entry = &docEntry{
			doc: Document{
				Path:     req.Path,
				Text:     req.Text,
				Dirty:    req.Dirty,
				Version:  1,
				Etag:     req.Etag,
				Encoding: req.Encoding,
				EOL:      req.EOL,
			},
			owners: make(map[string]struct{}),
		}
		s.docs[req.Path] = entry
		if req.Origin != "" {
			entry.owners[req.Origin] = struct{}{}
		}
		result := entry.doc
		s.emitChanged(result, req.Origin)
		return result, nil
	}

	if req.Origin != "" {
		entry.owners[req.Origin] = struct{}{}
	}
	return entry.doc, nil
}

// Get returns a snapshot of an open document, or nil if not open.
func (s *Service) Get(path string) (*Document, error) {
	s.mu.Lock()
	defer s.mu.Unlock()

	entry, exists := s.docs[path]
	if !exists {
		return nil, nil
	}
	snapshot := entry.doc
	return &snapshot, nil
}

// Update mutates an open document's text or metadata and notifies listeners.
func (s *Service) Update(req UpdateRequest) (Document, error) {
	if req.Path == "" {
		return Document{}, errors.New("document path cannot be empty")
	}
	s.mu.Lock()
	defer s.mu.Unlock()

	entry, exists := s.docs[req.Path]
	if !exists {
		entry = &docEntry{
			doc: Document{
				Path:     req.Path,
				Text:     req.Text,
				Dirty:    req.Dirty,
				Version:  1,
				Etag:     req.Etag,
				Encoding: req.Encoding,
				EOL:      req.EOL,
			},
			owners: make(map[string]struct{}),
		}
		s.docs[req.Path] = entry
	} else {
		entry.doc.Text = req.Text
		entry.doc.Dirty = req.Dirty
		entry.doc.Version++
		if req.Etag != "" {
			entry.doc.Etag = req.Etag
		}
		if req.Encoding != "" {
			entry.doc.Encoding = req.Encoding
		}
		if req.EOL != "" {
			entry.doc.EOL = req.EOL
		}
	}

	if req.Origin != "" {
		entry.owners[req.Origin] = struct{}{}
	}

	result := entry.doc
	s.emitChanged(result, req.Origin)
	return result, nil
}

// MarkSaved marks a document as clean with an updated etag and notifies listeners.
func (s *Service) MarkSaved(path, etag, origin string) (Document, error) {
	s.mu.Lock()
	defer s.mu.Unlock()

	entry, exists := s.docs[path]
	if !exists {
		return Document{}, fmt.Errorf("document not open: %s", path)
	}

	entry.doc.Dirty = false
	if etag != "" {
		entry.doc.Etag = etag
	}
	entry.doc.Version++

	result := entry.doc
	s.emitChanged(result, origin)
	return result, nil
}

// Close removes origin from owners and deletes the document only when no owners remain and it is clean.
func (s *Service) Close(path, origin string) {
	s.mu.Lock()
	entry, exists := s.docs[path]
	if !exists {
		s.mu.Unlock()
		return
	}
	if origin != "" {
		delete(entry.owners, origin)
	}
	if len(entry.owners) > 0 || entry.doc.Dirty {
		s.mu.Unlock()
		return
	}
	delete(s.docs, path)
	s.mu.Unlock()

	if app := application.Get(); app != nil {
		app.Event.Emit(events.DocumentClosed, events.DocumentClosedData{
			Path:   path,
			Origin: origin,
		})
	}
}

// Discard clears dirty state, removes origin from owners, and closes the buffer if no owners remain.
func (s *Service) Discard(path, origin string) {
	s.mu.Lock()
	entry, exists := s.docs[path]
	if !exists {
		s.mu.Unlock()
		return
	}
	entry.doc.Dirty = false
	if origin != "" {
		delete(entry.owners, origin)
	}
	if len(entry.owners) > 0 {
		s.mu.Unlock()
		return
	}
	delete(s.docs, path)
	s.mu.Unlock()

	if app := application.Get(); app != nil {
		app.Event.Emit(events.DocumentClosed, events.DocumentClosedData{
			Path:   path,
			Origin: origin,
		})
	}
}

// List returns snapshots of all currently open documents.
func (s *Service) List() []Document {
	s.mu.Lock()
	defer s.mu.Unlock()

	result := make([]Document, 0, len(s.docs))
	for _, entry := range s.docs {
		result = append(result, entry.doc)
	}
	return result
}

func (s *Service) emitChanged(doc Document, origin string) {
	if app := application.Get(); app != nil {
		app.Event.Emit(events.DocumentChanged, events.DocumentChangedData{
			Document: events.DocumentData{
				Path:     doc.Path,
				Text:     doc.Text,
				Dirty:    doc.Dirty,
				Version:  doc.Version,
				Etag:     doc.Etag,
				Encoding: doc.Encoding,
				EOL:      doc.EOL,
			},
			Origin: origin,
		})
	}
}
