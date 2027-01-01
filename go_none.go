//go:build unoos

package main

import (
	"context"
	"errors"
)

// The Arduino edition has no Go tab; leaving out Go's parser and type checker
// makes the download smaller.
var errNoGo = errors.New("この版ではGoを使えません")

func checkGoImports(string) error           { return errNoGo }
func (j *job) traceGo(context.Context, string, string, string, []string) error { return errNoGo }
func formatGo(string) (formatResult, error) { return formatResult{}, errNoGo }
func quickGoCheck(string) []diagnostic      { return []diagnostic{} }
