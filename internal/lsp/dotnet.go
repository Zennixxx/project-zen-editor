package lsp

import (
	"io/fs"
	"path/filepath"
	"slices"
	"strings"
)

const (
	maxProjectDepth   = 6
	maxProjectEntries = 20000
)

var skippedProjectDirs = []string{"bin", "obj", "node_modules", ".git", ".vs", ".idea", "packages"}

func isSolution(name string) bool {
	ext := strings.ToLower(filepath.Ext(name))
	return ext == ".sln" || ext == ".slnx"
}

func isProject(name string) bool {
	return strings.ToLower(filepath.Ext(name)) == ".csproj"
}

// findDotnetProjects lists .sln, .slnx and .csproj files below root as
// slash-separated relative paths, solutions first, shallowest first.
func findDotnetProjects(root string) []string {
	out := []string{}
	if root == "" {
		return out
	}
	visited := 0
	_ = filepath.WalkDir(root, func(path string, entry fs.DirEntry, err error) error {
		if err != nil {
			if entry != nil && entry.IsDir() {
				return filepath.SkipDir
			}
			return nil
		}
		visited++
		if visited > maxProjectEntries {
			return filepath.SkipAll
		}
		rel, _ := filepath.Rel(root, path)
		if entry.IsDir() {
			if path != root && (slices.Contains(skippedProjectDirs, entry.Name()) || strings.Count(rel, string(filepath.Separator)) >= maxProjectDepth) {
				return filepath.SkipDir
			}
			return nil
		}
		if isSolution(entry.Name()) || isProject(entry.Name()) {
			out = append(out, filepath.ToSlash(rel))
		}
		return nil
	})
	slices.SortStableFunc(out, func(a, b string) int {
		if sa, sb := isSolution(a), isSolution(b); sa != sb {
			if sa {
				return -1
			}
			return 1
		}
		if da, db := strings.Count(a, "/"), strings.Count(b, "/"); da != db {
			return da - db
		}
		return strings.Compare(a, b)
	})
	return out
}
