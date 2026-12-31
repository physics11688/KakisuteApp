//go:build !darwin

package main

import "go.bug.st/serial/enumerator"

func findBoards() ([]foundPort, error) {
	ports, err := enumerator.GetDetailedPortsList()
	found := []foundPort{}
	for _, p := range ports {
		if kind := portKind(p.VID, p.PID); p.IsUSB && kind != "" {
			found = append(found, foundPort{p.Name, kind})
		}
	}
	return found, err
}
