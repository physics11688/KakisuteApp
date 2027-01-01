package main

import (
	"context"
	"encoding/json"
	"os/exec"
	"strconv"
	"strings"
	"testing"
	"time"
)

type step struct {
	Kind   string
	Line   int
	Value  string
	Out    string
	Frames []any
}

func record(t *testing.T, lang, code string, limit time.Duration) (string, []step) {
	t.Helper()
	ctx, cancel := context.WithTimeout(context.Background(), limit)
	defer cancel()
	j := &job{cancel: cancel, errorLog: &job{}, engine: "pycc", tracing: true}
	j.run(ctx, lang, code, nil, true)
	out, _ := j.snapshot()
	var steps []step
	for _, line := range strings.Split(strings.TrimSpace(j.steps), "\n") {
		var s step
		if line == "" {
			continue
		}
		if err := json.Unmarshal([]byte(line), &s); err != nil {
			t.Fatal(err, line, out)
		}
		steps = append(steps, s)
	}
	return out, steps
}

func TestVariablesOfPythonAndC(t *testing.T) {
	if !hasPython() {
		t.Skip("python is not installed")
	}
	for lang, code := range map[string]string{
		"py": "def add(a, b):\n    return a + b\n\ntotal = add(1, 2)\nprint(\"合計\", total)\n",
		"c":  "#include <stdio.h>\nint add(int a, int b) { return a + b; }\nint main(void) {\n    int total = add(1, 2);\n    printf(\"合計 %d\\n\", total);\n    return 0;\n}\n",
	} {
		out, steps := record(t, lang, code, 30*time.Second)
		last := steps[len(steps)-1]
		b, _ := json.Marshal(last.Frames)
		if !strings.Contains(out, "合計 3") || steps[0].Kind != "start" || last.Kind != "end" || !strings.Contains(string(b), `["total","3","int"]`) {
			t.Fatalf("%s: %s %+v", lang, out, steps)
		}
		returned, printed := "", ""
		for _, s := range steps {
			if s.Kind == "return" {
				returned = s.Value
			}
			printed += s.Out
		}
		if returned != "3" || printed != "合計 3\n" {
			t.Fatalf("%s: returned %q printed %q", lang, returned, printed)
		}
	}
}

func frames(s step) string { b, _ := json.Marshal(s.Frames); return string(b) }

func TestVariablesOfJava(t *testing.T) {
	out, err := exec.Command("java", "--version").Output() // Java 8 does not know --version
	if err != nil || len(out) == 0 {
		t.Skip("java is not installed")
	}
	code := `import java.util.*;

public class Main {
    static int add(int a, int b) {
        int c = a + b;
        return c;
    }

    public static void main(String[] args) {
        List<Integer> list = new ArrayList<>();
        for (int i = 0; i < 2; i++) {
            list.add(add(i, 1));
        }
        System.out.println("合計 " + list);
        int[] few = new int[1];
        few[1] = 3;
    }
}
`
	text, steps := record(t, "java", code, 60*time.Second)
	if len(steps) < 3 {
		t.Fatal(text, steps)
	}
	last := steps[len(steps)-1]
	values, printed := "", ""
	for _, s := range steps {
		values += s.Value
		printed += s.Out
	}
	if last.Kind != "error" || last.Line != 16 || !strings.Contains(frames(last), `["list","[1, 2]",`) || !strings.Contains(frames(last), `["few","{0}","int[]"]`) || values != "12" || strings.TrimSpace(printed) != "合計 [1, 2]" || !strings.Contains(text, "ArrayIndexOutOfBounds") {
		t.Fatalf("%s %+v", text, steps)
	}
	if text, steps = record(t, "java", "public class Main {\n  public static void main(String[] a) {\n    int x = \"a\";\n  }\n}\n", 60*time.Second); len(steps) != 0 || !strings.Contains(text, "Main.java:3: error") {
		t.Fatal(text, steps)
	}
}

func TestVariablesAfterAMistakeOrStop(t *testing.T) {
	if !hasPython() {
		t.Skip("python is not installed")
	}
	out, steps := record(t, "py", "x = 5\ny = x / 0\n", 30*time.Second)
	if steps[len(steps)-1].Kind != "error" || steps[len(steps)-1].Line != 2 || !strings.Contains(out, "ZeroDivisionError") || strings.Contains(out, "pytrace") {
		t.Fatal(out, steps)
	}
	if out, _ := record(t, "py", "print('a'\nx = 1\n", 30*time.Second); !strings.Contains(out, "SyntaxError") || strings.Contains(out, "pytrace") {
		t.Fatal(out)
	}
	// Stopped while waiting: what happened so far is still there.
	_, steps = record(t, "py", "import time\nx = 7\ntime.sleep(60)\n", 3*time.Second)
	if b, _ := json.Marshal(steps[len(steps)-1].Frames); !strings.Contains(string(b), `["x","7","int"]`) {
		t.Fatal(steps)
	}
}

func TestOtherTabsCanBeImported(t *testing.T) {
	if !hasPython() {
		t.Skip("python is not installed")
	}
	for _, tracing := range []bool{false, true} {
		ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
		j := &job{cancel: cancel, errorLog: &job{}, tracing: tracing, files: map[string]string{"util.py": "def f():\n    return 42\n"}}
		j.run(ctx, "py", "import util\nprint(util.f())\n", nil, false)
		if out, _ := j.snapshot(); !strings.Contains(out, "42") {
			t.Fatal(tracing, out)
		}
	}
	for _, name := range []string{"../x.py", "a/b.py", "x.txt", "Kakisute_code.py"} {
		if writeModules(t.TempDir(), "Kakisute_code.py", map[string]string{name: ""}) == nil {
			t.Fatal(name)
		}
	}
}

// How a program ended is told rightly, also when the record notices it late.
func TestHowTheRecordEnds(t *testing.T) {
	if !hasPython() {
		t.Skip("python is not installed")
	}
	for code, want := range map[string]string{
		"def f():\n    try:\n        return 1/0\n    finally:\n        print('x')\nf()\n":  "error 3",
		"with open(__file__) as f:\n    y = 1/0\n":                                         "error 2",
		"it = iter([])\nx = next(it)\n":                                                    "error 2",
		"import sys\ndef f():\n    sys.exit(3)\nf()\n":                                     "exit 0",
		"def r(n):\n    return r(n + 1)\nr(0)\n":                                           "limit 0",
		"def f():\n    try:\n        int('a')\n    except ValueError: return 5\nx = f()\n": "end 5",
	} {
		_, steps := record(t, "py", code, 30*time.Second)
		last := steps[len(steps)-1]
		if got := last.Kind + " " + strconv.Itoa(last.Line); got != want {
			t.Errorf("%q: %s, want %s", code, got, want)
		}
	}
	start := time.Now()
	record(t, "py", "a = [[[[1] * 30 for _ in range(20)] for _ in range(20)] for _ in range(20)]\nfor i in range(900):\n    i\n", 60*time.Second)
	if d := time.Since(start); d > 20*time.Second {
		t.Error("a big list makes the record slow:", d)
	}
}
