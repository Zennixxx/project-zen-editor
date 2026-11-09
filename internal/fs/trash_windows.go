//go:build windows

package fs

import (
	"context"
	"fmt"
	"unsafe"

	"golang.org/x/sys/windows"
)

const (
	foDelete         = 3
	fofSilent        = 0x0004
	fofNoConfirm     = 0x0010
	fofAllowUndo     = 0x0040
	fofNoErrorUI     = 0x0400
	fofWantNukeWarn  = 0x4000
	trashFlags       = fofSilent | fofNoConfirm | fofAllowUndo | fofNoErrorUI | fofWantNukeWarn
	operationAborted = 0x4C7
)

type shFileOp struct {
	hwnd          uintptr
	function      uint32
	from          *uint16
	to            *uint16
	flags         uint16
	aborted       int32
	nameMappings  uintptr
	progressTitle *uint16
}

var shFileOperation = windows.NewLazySystemDLL("shell32.dll").NewProc("SHFileOperationW")

func moveToTrash(paths []string) error {
	var list []uint16
	for _, path := range paths {
		encoded, err := windows.UTF16FromString(path)
		if err != nil {
			return fmt.Errorf("encode %s: %w", path, err)
		}
		list = append(list, encoded...)
	}
	// The path list ends with an extra NUL.
	list = append(list, 0)

	op := shFileOp{function: foDelete, from: &list[0], flags: trashFlags}
	result, _, _ := shFileOperation.Call(uintptr(unsafe.Pointer(&op)))
	if result == operationAborted || op.aborted != 0 {
		return fmt.Errorf("recycle bin operation was cancelled")
	}
	if result != 0 {
		return fmt.Errorf("recycle bin operation failed with code %#x", result)
	}
	return nil
}

func reveal(ctx context.Context, path string) error {
	return startDetached(ctx, "explorer", "/select,", path)
}
