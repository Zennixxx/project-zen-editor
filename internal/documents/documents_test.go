package documents

import (
	"testing"
)

func TestDocumentsLifecycle(t *testing.T) {
	svc := New()

	// Initial list should be empty non-nil
	list := svc.List()
	if list == nil || len(list) != 0 {
		t.Fatalf("expected empty non-nil list, got %+v", list)
	}

	// Open document
	doc, err := svc.Open(UpdateRequest{
		Path:     "D:/test/file.txt",
		Text:     "hello world",
		Dirty:    false,
		Etag:     "tag1",
		Encoding: "utf-8",
		EOL:      "\n",
		Origin:   "test",
	})
	if err != nil {
		t.Fatalf("Open failed: %v", err)
	}
	if doc.Path != "D:/test/file.txt" || doc.Version != 1 || doc.Dirty {
		t.Fatalf("unexpected open doc: %+v", doc)
	}

	// Get document
	got, err := svc.Get("D:/test/file.txt")
	if err != nil {
		t.Fatalf("Get failed: %v", err)
	}
	if got == nil || got.Text != "hello world" {
		t.Fatalf("unexpected got doc: %+v", got)
	}

	// Update document
	updated, err := svc.Update(UpdateRequest{
		Path:   "D:/test/file.txt",
		Text:   "hello modified",
		Dirty:  true,
		Origin: "test",
	})
	if err != nil {
		t.Fatalf("Update failed: %v", err)
	}
	if updated.Text != "hello modified" || !updated.Dirty || updated.Version != 2 {
		t.Fatalf("unexpected updated doc: %+v", updated)
	}

	// List should have 1 item
	list = svc.List()
	if len(list) != 1 {
		t.Fatalf("expected 1 doc in list, got %d", len(list))
	}

	// MarkSaved
	saved, err := svc.MarkSaved("D:/test/file.txt", "tag2", "test")
	if err != nil {
		t.Fatalf("MarkSaved failed: %v", err)
	}
	if saved.Dirty || saved.Etag != "tag2" || saved.Version != 3 {
		t.Fatalf("unexpected saved doc: %+v", saved)
	}

	// MarkSaved on missing doc should error
	if _, err := svc.MarkSaved("D:/test/missing.txt", "tag3", "test"); err == nil {
		t.Fatal("expected error on MarkSaved for missing doc")
	}

	// Close document
	svc.Close("D:/test/file.txt", "test")
	got, err = svc.Get("D:/test/file.txt")
	if err != nil {
		t.Fatalf("Get after close failed: %v", err)
	}
	if got != nil {
		t.Fatalf("expected nil after close, got %+v", got)
	}

	// Discard document
	_, err = svc.Open(UpdateRequest{Path: "D:/test/file2.txt", Text: "discard me"})
	if err != nil {
		t.Fatal(err)
	}
	svc.Discard("D:/test/file2.txt", "test")
	got, _ = svc.Get("D:/test/file2.txt")
	if got != nil {
		t.Fatalf("expected nil after discard, got %+v", got)
	}
}

func TestDocumentsMultiWindowOwnership(t *testing.T) {
	svc := New()
	const p = "D:/test/handoff.txt"

	// Main window opens and edits document
	if _, err := svc.Open(UpdateRequest{Path: p, Text: "initial", Etag: "e1", Origin: "main"}); err != nil {
		t.Fatal(err)
	}
	if _, err := svc.Update(UpdateRequest{Path: p, Text: "unsaved edit", Dirty: true, Origin: "main"}); err != nil {
		t.Fatal(err)
	}

	// Main window closes during detach handoff while dirty: buffer must remain
	svc.Close(p, "main")
	got, err := svc.Get(p)
	if err != nil || got == nil {
		t.Fatalf("expected dirty buffer to survive main close, got %+v, err=%v", got, err)
	}
	if got.Text != "unsaved edit" || !got.Dirty {
		t.Fatalf("unexpected dirty buffer state: %+v", got)
	}

	// Popout window opens with stale disk payload: Open must return live dirty buffer without overwriting
	popDoc, err := svc.Open(UpdateRequest{Path: p, Text: "initial", Dirty: false, Origin: "popout-1"})
	if err != nil {
		t.Fatal(err)
	}
	if popDoc.Text != "unsaved edit" || !popDoc.Dirty {
		t.Fatalf("Open overwrote live buffer: %+v", popDoc)
	}

	// Save and close popout-1: buffer should now be removed
	if _, err := svc.MarkSaved(p, "e2", "popout-1"); err != nil {
		t.Fatal(err)
	}
	svc.Close(p, "popout-1")
	if got, _ := svc.Get(p); got != nil {
		t.Fatalf("expected buffer to be deleted after final owner closed clean, got %+v", got)
	}

	// Dirty discard with single owner removes buffer
	if _, err := svc.Open(UpdateRequest{Path: p, Text: "dirty", Dirty: true, Origin: "main"}); err != nil {
		t.Fatal(err)
	}
	svc.Discard(p, "main")
	if got, _ := svc.Get(p); got != nil {
		t.Fatalf("expected buffer to be deleted after Discard, got %+v", got)
	}
}

func TestDocumentsValidation(t *testing.T) {
	svc := New()
	if _, err := svc.Open(UpdateRequest{Path: ""}); err == nil {
		t.Fatal("expected error on Open with empty path")
	}
	if _, err := svc.Update(UpdateRequest{Path: ""}); err == nil {
		t.Fatal("expected error on Update with empty path")
	}
}
