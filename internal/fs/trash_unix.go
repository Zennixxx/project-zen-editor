//go:build !windows

package fs

import (
	"context"
	"errors"
	"path/filepath"
)

func moveToTrash([]string) error {
	return errors.New("the trash is not available on this platform yet")
}

func reveal(ctx context.Context, path string) error {
	return startDetached(ctx, "xdg-open", filepath.Dir(path))
}
