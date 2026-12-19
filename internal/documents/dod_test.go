package documents

import (
	"testing"
)

func TestStage8DoDDetachedEditorSyncAcrossWindows(t *testing.T) {
	svc := New()
	path := `D:\workspace\detached.py`

	// Main window opens and edits the document without saving.
	if _, err := svc.Open(UpdateRequest{
		Path:     path,
		Text:     "x = 1\n",
		Encoding: "utf8",
		EOL:      "lf",
		Origin:   "main",
	}); err != nil {
		t.Fatal(err)
	}
	if _, err := svc.Update(UpdateRequest{
		Path:   path,
		Text:   "x = 2\n",
		Dirty:  true,
		Origin: "main",
	}); err != nil {
		t.Fatal(err)
	}

	// Popout window attaches to the same document and receives live unsaved text.
	pop, err := svc.Open(UpdateRequest{
		Path:   path,
		Origin: "popout-1",
	})
	if err != nil {
		t.Fatal(err)
	}
	if pop.Text != "x = 2\n" || !pop.Dirty {
		t.Fatalf("popout state = %+v", pop)
	}

	// Popout edits and saves; MarkSaved clears Dirty for both windows.
	if _, err := svc.Update(UpdateRequest{
		Path:   path,
		Text:   "x = 3\n",
		Dirty:  true,
		Origin: "popout-1",
	}); err != nil {
		t.Fatal(err)
	}
	if _, err := svc.MarkSaved(path, "etag-2", "popout-1"); err != nil {
		t.Fatal(err)
	}
	cur, err := svc.Get(path)
	if err != nil || cur == nil || cur.Dirty || cur.Text != "x = 3\n" {
		t.Fatalf("after save = %+v, err=%v", cur, err)
	}

	// Closing popout keeps the document open in main; closing main removes it.
	svc.Close(path, "popout-1")
	cur, err = svc.Get(path)
	if err != nil || cur == nil {
		t.Fatalf("expected document to stay open for main, got %+v, err=%v", cur, err)
	}
	svc.Close(path, "main")
	cur, err = svc.Get(path)
	if err != nil || cur != nil {
		t.Fatalf("expected document closed after last owner left, got %+v, err=%v", cur, err)
	}
}
