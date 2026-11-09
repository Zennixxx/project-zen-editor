package window

import (
	"os"
	"path/filepath"
	"reflect"
	"testing"
)

func TestStateRoundTrip(t *testing.T) {
	path := filepath.Join(t.TempDir(), "windows.json")
	want := state{
		Main:    Geometry{X: 10, Y: 20, Width: 1200, Height: 800, Maximised: true},
		Popouts: []Popout{{ID: "a", Panel: "terminal", Title: "Terminal", Geometry: Geometry{Width: 600, Height: 400}}},
	}
	if err := saveState(path, want); err != nil {
		t.Fatal(err)
	}
	if got := loadState(path); !reflect.DeepEqual(got, want) {
		t.Fatalf("state = %+v", got)
	}
}

func TestLoadStateToleratesBadFiles(t *testing.T) {
	dir := t.TempDir()
	if got := loadState(filepath.Join(dir, "missing.json")); !reflect.DeepEqual(got, state{}) {
		t.Fatalf("missing file state = %+v", got)
	}
	bad := filepath.Join(dir, "bad.json")
	if err := os.WriteFile(bad, []byte("{"), 0o600); err != nil {
		t.Fatal(err)
	}
	if got := loadState(bad); !reflect.DeepEqual(got, state{}) {
		t.Fatalf("corrupt file state = %+v", got)
	}
}

func TestGeometryValid(t *testing.T) {
	cases := []struct {
		geometry Geometry
		want     bool
	}{
		{Geometry{X: 0, Y: 0, Width: 800, Height: 600}, true},
		{Geometry{X: -1920, Y: 0, Width: 800, Height: 600}, true},
		{Geometry{X: -32000, Y: -32000, Width: 800, Height: 600}, false},
		{Geometry{Width: 10, Height: 600}, false},
		{Geometry{}, false},
	}
	for _, c := range cases {
		if got := c.geometry.valid(100, 100); got != c.want {
			t.Errorf("%+v valid = %v", c.geometry, got)
		}
	}
}
