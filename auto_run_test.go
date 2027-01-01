package main

import (
	"bytes"
	"encoding/json"
	"net/http/httptest"
	"os/exec"
	"strings"
	"testing"
	"time"
)

func auto(t *testing.T, q request) autoResult {
	t.Helper()
	a := &app{token: "t", dir: t.TempDir()}
	b, _ := json.Marshal(q)
	r := httptest.NewRequest("POST", "/api/auto", bytes.NewReader(b))
	r.Header.Set("X-Kakisute-Token", "t")
	w := httptest.NewRecorder()
	a.api(w, r)
	var s autoResult
	if err := json.Unmarshal(w.Body.Bytes(), &s); err != nil || w.Code != 200 {
		t.Fatal(w.Code, w.Body.String())
	}
	return s
}

func TestAutoRun(t *testing.T) {
	c := "#include <stdio.h>\nint twice(int n);\nint main(void) {\n    int a = twice(4);\n    printf(\"%d\\n\", a);\n    a = \n    return 0;\n}\nint twice(int n) {\n    return n * 2;\n}\n"
	if s := auto(t, request{Lang: "c", Code: c, Line: 5}); s.State != "done" || !strings.Contains(s.Output, "8\n") || !strings.Contains(s.Steps, `"line":10`) {
		t.Fatalf("%+v", s)
	}
	if !hasPython() {
		t.Skip("python is not installed")
	}
	// The line being written is broken, the ones above run.
	if s := auto(t, request{Lang: "py", Code: "x = 2\nfor i in range(3):\n    x += i\n    print(x\n", Line: 3}); s.State != "done" || !strings.Contains(s.Steps, `["x","5","int"]`) {
		t.Fatalf("%+v", s)
	}
	if s := auto(t, request{Lang: "py", Code: "x = (1,\n2)\n", Line: 1}); s.State != "unfinished" {
		t.Fatalf("%+v", s)
	}
	if s := auto(t, request{Lang: "py", Code: "x = = 1\n\n", Line: 1}); s.State != "unfinished" {
		t.Fatalf("%+v", s)
	}
	if s := auto(t, request{Lang: "py", Code: "print(1)\nx = 1 / 0\n\n", Line: 2}); s.State != "done" || !strings.Contains(s.Stderr, "ZeroDivisionError") {
		t.Fatalf("%+v", s)
	}
	start := time.Now()
	if s := auto(t, request{Lang: "py", Code: "x = 1\nwhile True:\n    x += 1\n\n", Line: 3}); s.State != "timeout" || s.Steps == "" || time.Since(start) > 10*time.Second {
		t.Fatalf("%v %s", time.Since(start), s.State)
	}
}

func TestAutoRunAnswers(t *testing.T) {
	if !hasPython() {
		t.Skip("python is not installed")
	}
	c := "#include <stdio.h>\nint main(void) {\n    int a, b;\n    printf(\"a? \");\n    scanf(\"%d\", &a);\n    printf(\"b? \");\n    scanf(\"%d\", &b);\n    printf(\"%d\\n\", a + b);\n\n    return 0;\n}\n"
	java := "import java.util.*;\npublic class Main {\n    public static void main(String[] args) {\n        Scanner s = new Scanner(System.in);\n        System.out.print(\"a? \");\n        int a = s.nextInt();\n        int b = s.nextInt();\n        System.out.println(a + b);\n\n    }\n}\n"
	reader := "import java.util.*;\n\nclass Main {\n    static Scanner in = new Scanner(System.in);\n    static int ask(String s) {\n        System.out.print(s);\n        return Integer.parseInt(in.nextLine());\n    }\n    public static void main(String[] args) {\n        int a = ask(\"a? \");\n        int b = ask(\"b? \");\n        int c = a + b;\n        System.out.println(c);\n\n    }\n}\n"
	lines := "package main\n\nimport (\n\t\"bufio\"\n\t\"fmt\"\n\t\"os\"\n\t\"strconv\"\n)\n\nfunc main() {\n\tin := bufio.NewScanner(os.Stdin)\n\tfmt.Print(\"a? \"); in.Scan(); a, _ := strconv.Atoi(in.Text())\n\tin.Scan(); b, _ := strconv.Atoi(in.Text())\n\tfmt.Println(a + b)\n\n}\n"
	golang := "package main\n\nimport \"fmt\"\n\nfunc main() {\n\tvar a, b int\n\tfmt.Print(\"a? \")\n\tfmt.Scan(&a)\n\tfmt.Scan(&b)\n\tfmt.Println(a + b)\n\n}\n"
	for _, x := range []struct {
		lang, code string
		line       int
		echo       bool
	}{{"java", reader, 13, true}, {"go", lines, 14, true}, {"py", "a = int(input('a? '))\nb = int(input('b? '))\nprint(a + b)\n\n", 3, true}, {"c", c, 8, true}, {"java", java, 8, true}, {"go", golang, 10, true}} {
		if x.lang == "java" && exec.Command("java", "--version").Run() != nil || x.lang == "go" && arduinoEdition {
			continue
		}
		for n, answers := range [][]string{nil, {"3"}, {"3", "4"}} {
			s := auto(t, request{Lang: x.lang, Code: x.code, Line: x.line, Answers: answers, Trace: true})
			if n == 2 && !strings.Contains(s.Steps, `["b","4","int"]`) || strings.Contains(s.Steps, "Feed") {
				t.Fatalf("%s %+v", x.lang, s)
			}
			if want := map[bool]string{true: "done", false: "ask"}[n == 2]; s.State != want || !strings.Contains(s.Output, "a? ") || s.Failure != "" {
				t.Fatalf("%s %d %+v", x.lang, n, s)
			}
			if n == 2 && !strings.Contains(s.Output, "7\n") || x.echo && n > 0 && !strings.Contains(s.Output, "a? 3\n") {
				t.Fatalf("%s %+v", x.lang, s)
			}
		}
	}
}

func TestAutoRunWaitsForTheButton(t *testing.T) {
	for _, x := range []struct{ lang, code, want string }{
		{"py", "import math, random as r\nfrom collections import deque\n# open('x')\ns = 'import os'\nprint(s)\n", ""},
		{"py", "n = int(input('?'))\n", ""},
		{"py", "import os\n", autoTouches},
		{"py", "import math, shutil\n", autoTouches},
		{"py", "x = 1; import os\n", autoTouches},
		{"py", "if 1: from pathlib import Path\n", autoTouches},
		{"py", "open('a', 'w')\n", autoTouches},
		{"py", "f = open\n", autoTouches},
		{"py", "import util\n", autoTouches},
		{"c", "int main(void){ int removed = 1; /* remove( */ }", ""},
		{"c", "int main(void){ remove(\"a\"); }", autoTouches},
		{"c", "int main(void){ int a; scanf(\"%d\", &a); }", ""},
		{"java", "import java.util.*;\nimport static java.lang.Math.max;\nclass A { String s = \"File\"; }", ""},
		{"java", "import java.util.Scanner;\nclass A { Object o = new Scanner(System.in); }", ""},
		{"java", "import java.nio.file.*;\nclass A { }", autoTouches},
		{"java", "class A { Object o = new java.io.File(\"a\"); }", autoTouches},
		{"java", "class A { void f() throws Exception { Runtime.getRuntime(); } }", autoTouches},
		{"go", "package main\nimport (\n \"fmt\"\n m \"math/rand\"\n)\n", ""},
		{"go", "package main\nimport \"os\"\nfunc main() { os.Exit(1) }\n", ""},
		{"go", "package main\nimport \"os\"\nfunc main() { os.Remove(\"a\") }\n", autoTouches},
		{"go", "package main\nimport . \"os\"\nfunc main() { Remove(\"a\") }\n", autoTouches},
		{"go", "package main\nimport q \"os\"\nfunc main() { q.Remove(\"a\") }\n", autoTouches},
		{"go", "package main\nimport \"fmt\"\nimport (\n \"net/http\"\n)\n", autoTouches},
		{"go", "package main\nimport \"fmt\"\nfunc main() { var n int; fmt.Scan(&n) }\n", ""},
	} {
		if got := autoRefusal(x.lang, x.code, nil); got != x.want {
			t.Errorf("%s %q: %q", x.lang, x.code, got)
		}
	}
	if s := autoRefusal("py", "import util\n", map[string]string{"util.py": "def f():\n    pass\n"}); s != "" {
		t.Error(s)
	}
	if s := autoRefusal("py", "import util\n", map[string]string{"util.py": "import os\n"}); s != autoTouches {
		t.Error(s)
	}
}
