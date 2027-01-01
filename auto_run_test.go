package main

import (
	"bytes"
	"encoding/json"
	"net/http/httptest"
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

func TestAutoRunWaitsForTheButton(t *testing.T) {
	for _, x := range []struct{ lang, code, want string }{
		{"py", "import math, random as r\nfrom collections import deque\n# open('x')\ns = 'import os'\nprint(s)\n", ""},
		{"py", "n = int(input('?'))\n", autoNeedsInput},
		{"py", "import os\n", autoTouches},
		{"py", "import math, shutil\n", autoTouches},
		{"py", "x = 1; import os\n", autoTouches},
		{"py", "if 1: from pathlib import Path\n", autoTouches},
		{"py", "open('a', 'w')\n", autoTouches},
		{"py", "f = open\n", autoTouches},
		{"py", "import util\n", autoTouches},
		{"c", "int main(void){ int removed = 1; /* remove( */ }", ""},
		{"c", "int main(void){ remove(\"a\"); }", autoTouches},
		{"c", "int main(void){ int a; scanf(\"%d\", &a); }", autoNeedsInput},
		{"java", "import java.util.*;\nimport static java.lang.Math.max;\nclass A { String s = \"File\"; }", ""},
		{"java", "import java.util.Scanner;\nclass A { Object o = new Scanner(System.in); }", autoNeedsInput},
		{"java", "import java.nio.file.*;\nclass A { }", autoTouches},
		{"java", "class A { Object o = new java.io.File(\"a\"); }", autoTouches},
		{"java", "class A { void f() throws Exception { Runtime.getRuntime(); } }", autoTouches},
		{"go", "package main\nimport (\n \"fmt\"\n m \"math/rand\"\n)\n", ""},
		{"go", "package main\nimport \"os\"\n", autoTouches},
		{"go", "package main\nimport \"fmt\"\nimport (\n \"net/http\"\n)\n", autoTouches},
		{"go", "package main\nimport \"fmt\"\nfunc main() { var n int; fmt.Scan(&n) }\n", autoNeedsInput},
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
