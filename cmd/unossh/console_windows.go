package main

import (
	"os"

	"golang.org/x/sys/windows"
)

// colours lets the Windows console understand the board's cursor and colour codes.
func colours() func() {
	out := windows.Handle(os.Stdout.Fd())
	var mode uint32
	if windows.GetConsoleMode(out, &mode) != nil {
		return func() {}
	}
	windows.SetConsoleMode(out, mode|windows.ENABLE_VIRTUAL_TERMINAL_PROCESSING)
	return func() { windows.SetConsoleMode(out, mode) }
}
