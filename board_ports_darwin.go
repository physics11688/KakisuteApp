package main

import (
	"strings"

	"go.bug.st/serial"
)

// Reading USB identifiers needs cgo on macOS, which the installer turns off.
// The name is enough there: the UNO R4 WiFi appears as a usbmodem.
func findBoards() ([]string, error) {
	ports, err := serial.GetPortsList()
	found := []string{}
	for _, name := range ports {
		if strings.HasPrefix(name, "/dev/cu.usbmodem") {
			found = append(found, name)
		}
	}
	return found, err
}
