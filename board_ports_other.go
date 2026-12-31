//go:build !darwin

package main

import (
	"strings"

	"go.bug.st/serial/enumerator"
)

func findBoards() ([]string, error) {
	ports, err := enumerator.GetDetailedPortsList()
	found := []string{}
	for _, p := range ports {
		// 1002: running program, 006D: bootloader.
		if p.IsUSB && p.VID == "2341" && (p.PID == "1002" || strings.EqualFold(p.PID, "006D")) {
			found = append(found, p.Name)
		}
	}
	return found, err
}
