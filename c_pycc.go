package main

import (
	"context"
	_ "embed"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
)

// pycc is a C interpreter written in Python, so C also works on a PC without
// GCC or Clang. Copied from https://github.com/physics11688/pycc (see docs/usage.md).
//
//go:embed pycc/pycc.py
var pyccSource []byte

func normalizeEngine(engine string) string {
	if engine == "gcc" || engine == "pycc" {
		return engine
	}
	return "auto"
}

// cEngine resolves "auto": beginners get the explanations of pycc. A compiler
// is used when chosen, or when Python is missing.
func cEngine(engine string) string {
	if engine = normalizeEngine(engine); engine != "auto" {
		return engine
	}
	if hasPython() {
		return "pycc"
	}
	return "gcc"
}

// pyccCommand writes the interpreter to dir and returns the command to start it.
func pyccCommand(dir string) (string, []string, error) {
	python, flags, err := pythonCommand()
	if err != nil {
		return "", nil, errors.New("pycc には Python 3.8 以上が必要です。Python 3 が見つかりません")
	}
	path := filepath.Join(dir, "pycc.py")
	if err = os.WriteFile(path, pyccSource, 0600); err != nil {
		return "", nil, err
	}
	// Isolated mode: a source or user file must not replace a standard module.
	return python, append(flags, "-I", "-X", "utf8", path), nil
}

func pyccCheck(ctx context.Context, dir, name string) ([]diagnostic, error) {
	python, args, err := pyccCommand(dir)
	if err != nil {
		return nil, err
	}
	cmd := exec.CommandContext(ctx, python, append(args, "--json", name)...)
	configureProcess(cmd)
	cmd.Dir = dir
	out, err := cmd.Output()
	d := []diagnostic{}
	if e := json.Unmarshal(out, &d); e != nil {
		if err == nil {
			err = e
		}
		return nil, fmt.Errorf("pycc 検査: %w", err)
	}
	return d, nil
}

func (j *job) runPycc(ctx context.Context, dir, name string, args []string) error {
	python, flags, err := pyccCommand(dir)
	if err != nil {
		return err
	}
	j.log("▶ pycc " + strings.Join(append([]string{name}, args...), " "))
	report := filepath.Join(dir, "pycc-report.json")
	if j.answers != nil {
		script := flags[len(flags)-1]
		if flags, err = j.feed(dir, flags[:len(flags)-1]); err != nil {
			return err
		}
		flags = append(flags, script)
	}
	flags = append(flags, "--live", "--report", report)
	if j.tracing {
		flags = append(flags, "--trace", filepath.Join(dir, stepsFile))
	}
	err = j.start(ctx, dir, python, append(append(flags, name), args...)...)
	j.readAsk(dir)
	j.readSteps(dir)
	if b, e := os.ReadFile(report); e == nil {
		d := []diagnostic{}
		if json.Unmarshal(b, &d) == nil {
			j.mu.Lock()
			j.diagnostics = d
			j.mu.Unlock()
		}
	}
	return err
}
