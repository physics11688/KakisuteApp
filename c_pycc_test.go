package main

import (
	"context"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
	"time"
)

func runEngine(t *testing.T, engine, code, input string) (string, []diagnostic) {
	t.Helper()
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	j := &job{cancel: cancel, errorLog: &job{}, engine: engine}
	done := make(chan struct{})
	go func() { j.run(ctx, "c", code, nil, false); close(done) }()
	if input != "" {
		for {
			// The prompt has to appear before the program reads.
			if s, _ := j.snapshot(); strings.Contains(s, "n? ") {
				break
			}
			if ctx.Err() != nil {
				t.Fatal("no prompt")
			}
			time.Sleep(20 * time.Millisecond)
		}
		j.mu.Lock()
		in := j.input
		j.mu.Unlock()
		if _, err := in.Write([]byte(input)); err != nil {
			t.Fatal(err)
		}
	}
	<-done
	out, _ := j.snapshot()
	return out, j.diagnostics
}

func TestPyccRun(t *testing.T) {
	if !hasPython() {
		t.Skip("python is not installed")
	}
	out, d := runEngine(t, "pycc", "#include <stdio.h>\nint main(void) {\n    int n;\n    printf(\"n? \");\n    scanf(\"%d\", &n);\n    printf(\"こんにちは %d\\n\", n * 2);\n    return 0;\n}\n", "21\n")
	if !strings.Contains(out, "こんにちは 42") || len(d) != 0 {
		t.Fatal(out, d)
	}
	out, d = runEngine(t, "pycc", "#include <stdio.h>\nint main(void) {\n    int a[3] = {1, 2, 3};\n    for (int i = 0; i <= 3; i++) printf(\"%d\\n\", a[i]);\n    return 0;\n}\n", "")
	if !strings.Contains(out, "実行時エラー") || len(d) != 1 || d[0].Line != 4 || !strings.Contains(d[0].Values, "i = 3") {
		t.Fatal(out, d)
	}
}

func TestPyccCheckWithoutCompiler(t *testing.T) {
	if !hasPython() {
		t.Skip("python is not installed")
	}
	d, err := checkBoardCode(context.Background(), "c", "", "pycc", "#include <stdio.h>\nint main(void) {\n    int x = 5\n    printf(\"%d\\n\", x);\n    return 0;\n}\n")
	if err != nil || len(d) != 1 || d[0].Source != "pycc" || d[0].Severity != "error" || d[0].Line != 3 || d[0].Fix == nil || d[0].Fix.Code != "    int x = 5;" {
		t.Fatalf("%+v %v", d, err)
	}
	// "auto" works without a compiler, and uses a compiler without Python.
	python, _, _ := pythonCommand()
	dir, name := t.TempDir(), "python3"
	if runtime.GOOS == "windows" {
		name += ".exe"
	}
	if err := os.Symlink(python, filepath.Join(dir, name)); err != nil {
		t.Skip(err)
	}
	t.Setenv("PATH", dir)
	if got := cEngine("auto"); got != "pycc" {
		t.Fatal(got)
	}
	if got := cEngine("gcc"); got != "gcc" {
		t.Fatal(got)
	}
	t.Setenv("PATH", t.TempDir())
	if got := cEngine("auto"); got != "gcc" {
		t.Fatal(got)
	}
}
