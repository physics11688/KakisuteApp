package main

import (
	"strings"

	"go.bug.st/serial"
)

// Reading USB identifiers needs cgo on macOS, which the installer turns off, so
// only the name tells what a port may be.
func findBoards() ([]foundPort, error) {
	ports, err := serial.GetPortsList()
	found, uart := []foundPort{}, false
	for _, name := range ports {
		// The maker's driver for CH340 chips adds a second name for the same port.
		if kind := portKindByName(name); kind != "" && !(uart && strings.Contains(name, "wchusbserial")) {
			uart = uart || kind == "uart"
			found = append(found, foundPort{name, kind})
		}
	}
	return found, err
}
