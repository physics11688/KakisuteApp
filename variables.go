package main

import (
	"context"
	_ "embed"
	"os"
	"path/filepath"
	"strings"
)

// The record of a program's variables, line by line. pycc --trace and
// pytrace.py write the same format: one JSON object a line.
const stepsFile = "kakisute-steps.jsonl"

//go:embed pycc/pytrace.py
var pytraceSource []byte

func (j *job) tracePython(ctx context.Context, dir, python string, flags []string, name string, args []string) error {
	// Outside the program's directory, so that it cannot be imported by accident.
	tools, err := os.MkdirTemp("", "kakisute-trace-")
	if err != nil {
		return err
	}
	defer os.RemoveAll(tools)
	script := filepath.Join(tools, "pytrace.py")
	if err = os.WriteFile(script, pytraceSource, 0600); err != nil {
		return err
	}
	j.log("▶ 変数を見る " + strings.Join(append([]string{name}, args...), " "))
	path := filepath.Join(dir, name)
	err = j.start(ctx, dir, python, append(append(flags, "-u", script, filepath.Join(tools, stepsFile), path), args...)...)
	j.readSteps(tools)
	return err
}

// readSteps keeps what was recorded, also after the program was stopped.
func (j *job) readSteps(dir string) {
	if !j.tracing {
		return
	}
	b, err := os.ReadFile(filepath.Join(dir, stepsFile))
	if err != nil {
		return
	}
	s := strings.ToValidUTF8(string(b), "?")
	// A stopped program may leave half a line.
	s = s[:strings.LastIndexByte(s, '\n')+1]
	j.mu.Lock()
	j.steps = s
	j.mu.Unlock()
}
