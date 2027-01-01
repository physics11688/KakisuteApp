package main

import (
	"context"
	_ "embed"
	"errors"
	"os"
	"path/filepath"
	"regexp"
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
	if flags, err = j.feed(tools, append(flags, "-u")); err != nil {
		return err
	}
	err = j.start(ctx, dir, python, append(append(flags, script, filepath.Join(tools, stepsFile), path), args...)...)
	j.readAsk(tools)
	j.readSteps(tools)
	return err
}

//go:embed trace/JavaTrace.java
var javaTraceSource []byte

// traceJava runs the program under a small debugger, which comes with the JDK.
func (j *job) traceJava(ctx context.Context, dir, path string, args []string) error {
	tools, err := os.MkdirTemp("", "kakisute-trace-")
	if err != nil {
		return err
	}
	defer os.RemoveAll(tools)
	script := filepath.Join(tools, "JavaTrace.java")
	if err = os.WriteFile(script, javaTraceSource, 0600); err != nil {
		return err
	}
	j.log("▶ 変数を見る " + strings.Join(append([]string{filepath.Base(path)}, args...), " "))
	flags := []string{"-Dfile.encoding=UTF-8", "-Dstdout.encoding=UTF-8", "-Dstderr.encoding=UTF-8", "-Dsun.stdout.encoding=UTF-8", "-Dsun.stderr.encoding=UTF-8", "--add-modules", "jdk.jdi"}
	err = j.start(ctx, dir, "java", append(append(flags, script, filepath.Join(tools, stepsFile), tools, path), args...)...)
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

var moduleFile = regexp.MustCompile(`^[\pL_][\pL\pN_]*\.py$`)

// writeModules puts the other tabs beside the program, so that it can import them.
func writeModules(dir, program string, files map[string]string) error {
	for name, code := range files {
		if !moduleFile.MatchString(name) || strings.EqualFold(name, program) {
			return errors.New("importできないファイル名です: " + name)
		}
		if err := os.WriteFile(filepath.Join(dir, name), []byte(code), 0600); err != nil {
			return err
		}
	}
	return nil
}
