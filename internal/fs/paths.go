package fs

import (
	"cmp"
	"errors"
	"fmt"
	"path/filepath"
	"slices"
	"strings"
	"unicode"
)

var reservedNames = []string{
	"CON", "PRN", "AUX", "NUL",
	"COM1", "COM2", "COM3", "COM4", "COM5", "COM6", "COM7", "COM8", "COM9",
	"LPT1", "LPT2", "LPT3", "LPT4", "LPT5", "LPT6", "LPT7", "LPT8", "LPT9",
}

// CheckPath rejects anything that is not a clean absolute path.
func CheckPath(path string) error {
	if path == "" {
		return errors.New("path is empty")
	}
	if strings.ContainsRune(path, 0) {
		return errors.New("path contains a NUL character")
	}
	if !filepath.IsAbs(path) {
		return fmt.Errorf("path %q is not absolute", path)
	}
	return nil
}

// CheckName rejects names that cannot be used for a file or folder.
func CheckName(name string) error {
	if strings.TrimSpace(name) == "" {
		return errors.New("a name must be provided")
	}
	if name == "." || name == ".." {
		return fmt.Errorf("%q is not a valid name", name)
	}
	if i := strings.IndexFunc(name, func(r rune) bool { return r < 32 || strings.ContainsRune(`<>:"/\|?*`, r) }); i >= 0 {
		return fmt.Errorf("the name cannot contain %q", name[i])
	}
	if strings.HasSuffix(name, ".") || strings.HasSuffix(name, " ") {
		return errors.New("the name cannot end with a dot or a space")
	}
	stem, _, _ := strings.Cut(name, ".")
	if slices.Contains(reservedNames, strings.ToUpper(stem)) {
		return fmt.Errorf("%q is a reserved name", stem)
	}
	return nil
}

// within reports whether path is dir or is inside it.
func within(path, dir string) bool {
	rel, err := filepath.Rel(dir, path)
	return err == nil && rel != ".." && !strings.HasPrefix(rel, ".."+string(filepath.Separator))
}

// naturalCompare orders names case-insensitively and numbers by value.
func naturalCompare(a, b string) int {
	x, y := []rune(strings.ToLower(a)), []rune(strings.ToLower(b))
	i, j := 0, 0
	for i < len(x) && j < len(y) {
		if unicode.IsDigit(x[i]) && unicode.IsDigit(y[j]) {
			startX, startY := i, j
			for i < len(x) && unicode.IsDigit(x[i]) {
				i++
			}
			for j < len(y) && unicode.IsDigit(y[j]) {
				j++
			}
			if c := compareDigits(x[startX:i], y[startY:j]); c != 0 {
				return c
			}
			continue
		}
		if c := cmp.Compare(x[i], y[j]); c != 0 {
			return c
		}
		i++
		j++
	}
	if c := cmp.Compare(len(x)-i, len(y)-j); c != 0 {
		return c
	}
	return cmp.Compare(a, b)
}

func compareDigits(a, b []rune) int {
	trim := func(digits []rune) []rune {
		for len(digits) > 1 && digits[0] == '0' {
			digits = digits[1:]
		}
		return digits
	}
	a, b = trim(a), trim(b)
	if c := cmp.Compare(len(a), len(b)); c != 0 {
		return c
	}
	return slices.Compare(a, b)
}
