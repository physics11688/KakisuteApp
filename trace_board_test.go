package main

import (
	"context"
	"encoding/json"
	"strconv"
	"strings"
	"testing"
)

func boardSteps(t *testing.T, text string) []step {
	t.Helper()
	list := []step{}
	for _, l := range strings.Split(strings.TrimSpace(text), "\n") {
		s := step{}
		if err := json.Unmarshal([]byte(l), &s); err != nil {
			t.Fatal(err, l)
		}
		list = append(list, s)
	}
	return list
}

const boardProgram = `total = 0
def add(a, b):
    c = a + b
    return c
for i in range(2):
    total = add(total, i)  # 足す
print("合計", total)
names = ["it's", 1.5]
x = total / 0
`

func TestBoardRecordsUno(t *testing.T) {
	r, err := recordBoard(boardProgram, false, true)
	if err != nil {
		t.Fatal(err)
	}
	// What the UNO answers to these notes.
	say := strings.NewReplacer("#", boardMark)
	raw := say.Replace("#0 [0] #\n#4 [0] #\n#1 [0, 0] #\n#2 [0, 0, 0] #\n#3 [0] #\n#5 [0, 0] #\n#4 [1] #\n#1 [0, 1] #\n#2 [1, 0, 1] #\n#3 [1] #\n#5 [1, 1] #\n合計 1\n#6 [1] #\n#7 [['it's', 1.5]] #\n")
	failing := 0
	for i, l := range r.lines {
		if strings.HasPrefix(l, "x = ") {
			failing = i + 1
		}
	}
	raw += "Python error (line " + strconv.Itoa(failing) + "): division by zero\n"
	shown := strings.Builder{}
	r.dst = &shown
	for _, c := range []byte(raw) {
		r.Write([]byte{c})
	}
	r.finish()
	if shown.String() != "合計 1\nPython error (line 9): division by zero\n" {
		t.Fatalf("%q\n%s", shown.String(), strings.Join(r.lines, "\n"))
	}
	steps := boardSteps(t, r.steps(false, 9))
	last, calls, values := steps[len(steps)-1], 0, ""
	for _, s := range steps {
		if s.Kind == "call" {
			calls++
			if s.Line != 6 {
				t.Fatalf("%+v", s)
			}
		}
		values += s.Value
	}
	if last.Kind != "error" || last.Line != 9 || calls != 2 || values != "01" || !strings.Contains(frames(last), `["names","['it's', 1.5]","list"]`) || !strings.Contains(frames(last), `["total","1","int"]`) {
		t.Fatalf("%+v", steps)
	}
}

func TestBoardRecordsMicroPython(t *testing.T) {
	r, err := recordBoard(boardProgram, true, true)
	if err != nil {
		t.Fatal(err)
	}
	text := strings.Join(r.lines, "\n")
	for _, want := range []string{"    return _kr(3)(c)", "    _kk(2,c,a,b)", "def _kk(n,*a):"} {
		if !strings.Contains(text, want) {
			t.Fatal(want, text)
		}
	}
	r.dst = &strings.Builder{}
	u := "\x1f"
	r.Write([]byte(boardMark + "0" + u + "0" + u + "int" + boardMark + "\n" + boardMark + "7" + u + "'a\\n'" + u + "str" + u + "0" + u + "int" + boardMark + "\n"))
	r.finish()
	steps := boardSteps(t, r.steps(true, 0))
	if last := steps[len(steps)-1]; last.Kind != "end" || !strings.Contains(frames(last), `"str"]`) {
		t.Fatalf("%+v\n%s", steps, text)
	}
	// Stopped by hand: not the end.
	if steps = boardSteps(t, r.steps(false, 0)); steps[len(steps)-1].Kind != "line" {
		t.Fatalf("%+v", steps)
	}
}

func TestBoardTracing(t *testing.T) {
	old := openBoardPort
	defer func() { openBoardPort = old }()
	f := &fakeBoard{unoos: true, long: true}
	openBoardPort = func(string) (boardPort, error) { return f, nil }
	j := &job{cancel: func() {}, errorLog: &job{}, tracing: true, board: boardRun{port: "test", interactive: true}}
	j.run(context.Background(), "uno", "x = 1\ny = x\n", nil, false)
	out, _ := j.snapshot()
	if !strings.Contains(strings.Join(f.log, "\n"), `print("`+boardMark+`0",[x],"`+boardMark+`")`) || !strings.Contains(out, "✓ 完了") {
		t.Fatal(out, f.log)
	}
}
