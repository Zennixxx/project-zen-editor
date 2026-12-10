//go:build !windows && !darwin && !linux

package proc

func allPids() ([]int, error) { return nil, nil }
