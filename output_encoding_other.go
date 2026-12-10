//go:build !windows

package main

func legacyRune(p []byte, final bool) (string, int, bool) {
	return "", 0, false
}
