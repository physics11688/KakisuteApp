package main

import (
	"context"
	"errors"
	"io"
	"os"
	"strings"
	"sync"
	"testing"
	"time"
)

// A board that answers like the real firmware. Programs are named by content:
// "loop" runs until Ctrl+C, "bad" fails, anything else prints itself.
type fakeBoard struct {
	mu                  sync.Mutex
	out                 []byte
	log                 []string
	unoos, long, python bool
	paste, looping      bool
	editor, unplug      bool
	noPython            bool
	micropython         bool
	again               int // ask for the program once more
	program, partial    string
	closed              bool
	formatted           bool
	wifi, key           string
	link                []string // answers to :remote
}

func (f *fakeBoard) SetReadTimeout(time.Duration) error { return nil }
func (f *fakeBoard) Close() error                       { f.mu.Lock(); f.closed = true; f.mu.Unlock(); return nil }
func (f *fakeBoard) Read(p []byte) (int, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	if f.unplug && len(f.out) == 0 {
		return 0, errors.New("gone")
	}
	if len(f.out) == 0 {
		f.mu.Unlock()
		time.Sleep(time.Millisecond)
		f.mu.Lock()
		return 0, nil
	}
	// Split anywhere, also inside characters and markers.
	n := copy(p[:min(len(p), 7)], f.out)
	f.out = f.out[n:]
	return n, nil
}
func (f *fakeBoard) say(s string) { f.out = append(f.out, s...) }
func (f *fakeBoard) Write(p []byte) (int, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	for _, c := range string(p) {
		if c == 3 {
			f.log = append(f.log, "^C")
			f.partial = ""
			switch {
			case f.editor:
			case f.looping:
				f.looping = false
				f.say("Python error (line 1): KeyboardInterrupt\r\n[RESULT " + f.program + " ERROR]\r\n>>> ")
			case f.unoos && f.python:
				f.python, f.paste = false, false
				f.say("\r\n[Python] 中断しました。\r\nroot@uno:/# ")
			case f.unoos:
				f.say("^C\r\n選択 > ")
			default:
				f.paste = false
				f.say("\nKeyboardInterrupt\r\n>>> ")
			}
			continue
		}
		if c != '\n' {
			f.partial += string(c)
			continue
		}
		line := f.partial
		f.partial = ""
		f.log = append(f.log, line)
		word, token, _ := strings.Cut(line, " ")
		switch {
		case f.unoos && !f.python:
			if line == "format YES" {
				f.formatted = true
				f.say("Formatted\r\nroot@uno:/# ")
			} else if line == "python" && !f.noPython {
				f.python = true
				f.say("Pythonモード\r\n>>> ")
			} else {
				f.say("error: Python runtime not installed\r\nroot@uno:/# ")
			}
		case f.paste && (word == ":end" || word == ":save" || word == ":store" || word == ":wifi" || word == ":key"):
			f.paste = false
			source := f.program
			f.program = token
			status := map[string]string{":end": "OK", ":save": "SAVED", ":store": "STORED", ":wifi": "SAVED", ":key": "SAVED"}[word]
			if word == ":wifi" {
				f.wifi = source
			} else if word == ":key" {
				f.key = source
			}
			if f.again > 0 {
				f.again--
				f.say("[RESULT " + token + " AGAIN]\r\n>>> ")
				continue
			}
			if word == ":end" && strings.Contains(source, "loop") {
				f.looping = true
				f.say("回転中\r\n")
				continue
			}
			if word == ":end" && strings.Contains(source, "bad") {
				status = "ERROR"
				f.say("before\r\nPython error (line 2): unknown name\r\n")
			} else if word == ":end" {
				f.say("[RESULT x\r\n" + strings.ReplaceAll(source, "\n", "\r\n"))
			}
			f.say("[RESULT " + token + " " + status + "]\r\n>>> ")
		case f.paste:
			f.program += line + "\n"
			f.say("... ")
		case line == ":paste":
			f.paste, f.program = true, ""
			f.say("Paste\r\n... ")
		case line == ":help" && f.unoos:
			if f.micropython {
				f.say(":help\r\n[BOARD Raspberry Pi Pico with RP2040]")
			}
			f.say(":help\r\nUnoOS Python 1 | :paste :end :save" + map[bool]string{true: " :key :remote"}[f.link != nil] + " :quit\r\n" + map[bool]string{true: "[LONG 16383 500]\r\n"}[f.long] + ">>> ")
		case line == ":help":
			f.say("UnoPython 0.12 | :paste\r\n>>> ")
		case line == ":save":
			f.say("Saved main.py (plaintext in EEPROM)\r\n>>> ")
		case line == ":remote" && len(f.link) > 0:
			f.say(":remote\r\n[REMOTE " + f.link[0] + "]\r\n>>> ")
			f.link = f.link[1:]
		case line == ":quit":
			f.python = false
			f.say("[Python] 終了しました。\r\nroot@uno:/# ")
		default:
			f.say("<" + line + ">\r\n>>> ")
		}
	}
	return len(p), nil
}

func runOn(t *testing.T, f *fakeBoard, code string, o boardRun) (*job, context.CancelFunc, chan struct{}) {
	t.Helper()
	old := openBoardPort
	openBoardPort = func(string) (boardPort, error) { return f, nil }
	t.Cleanup(func() { openBoardPort = old })
	o.port = "test"
	ctx, cancel := context.WithCancel(context.Background())
	j := &job{cancel: cancel, errorLog: &job{}, board: o}
	done := make(chan struct{})
	go func() { j.run(ctx, "uno", code, nil, false); close(done) }()
	return j, cancel, done
}
func wait(t *testing.T, done chan struct{}) {
	t.Helper()
	select {
	case <-done:
	case <-time.After(15 * time.Second):
		t.Fatal("still running")
	}
}
func waitOutput(t *testing.T, j *job, want string) {
	t.Helper()
	for i := 0; i < 1000; i++ {
		if s, _ := j.snapshot(); strings.Contains(s, want) {
			return
		}
		time.Sleep(5 * time.Millisecond)
	}
	s, _ := j.snapshot()
	t.Fatalf("no %q in %q", want, s)
}

func TestBoardRun(t *testing.T) {
	for _, unoos := range []bool{false, true} {
		f := &fakeBoard{unoos: unoos}
		j, _, done := runOn(t, f, "print('あ')\n\nx=1\n", boardRun{})
		wait(t, done)
		s, _ := j.snapshot()
		if !strings.Contains(s, "[RESULT x\nprint('あ')\n\nx=1\n") || !strings.Contains(s, "✓ 完了") || strings.Contains(s, ">>>") || strings.Contains(s, "�") || strings.Count(s, "[RESULT") != 1 {
			t.Fatalf("unoos=%v %q", unoos, s)
		}
		if last := f.log[len(f.log)-1]; (last == ":quit") != unoos || !f.closed {
			t.Fatal(f.log)
		}
	}
}
func TestBoardError(t *testing.T) {
	j, _, done := runOn(t, &fakeBoard{unoos: true}, "x\nbad\n", boardRun{})
	wait(t, done)
	stderr, failure := j.errorSnapshot()
	if stderr != "main.py:2: error: unknown name\n" || failure == "" {
		t.Fatalf("%q %q", stderr, failure)
	}
}
func TestBoardStop(t *testing.T) {
	for _, unoos := range []bool{false, true} {
		f := &fakeBoard{unoos: unoos}
		j, cancel, done := runOn(t, f, "loop\n", boardRun{})
		waitOutput(t, j, "回転中")
		cancel()
		wait(t, done)
		if s, _ := j.snapshot(); !strings.Contains(s, "停止しました") || f.looping || f.python {
			t.Fatalf("%q %v", s, f.log)
		}
	}
}
func TestBoardSave(t *testing.T) {
	for _, unoos := range []bool{false, true} {
		f := &fakeBoard{unoos: unoos}
		j, _, done := runOn(t, f, "print(1)\n", boardRun{save: true})
		wait(t, done)
		s, _ := j.snapshot()
		if !strings.Contains(s, "保存しました") || strings.Contains(strings.Join(f.log, "\n"), ":end") {
			t.Fatalf("%q %v", s, f.log)
		}
	}
}
func TestBoardConsole(t *testing.T) {
	for _, unoos := range []bool{false, true} {
		j, _, done := runOn(t, &fakeBoard{unoos: unoos}, "print(1)\n", boardRun{interactive: true})
		waitOutput(t, j, ">>> ")
		if e := j.send("1+1"); e != nil {
			t.Fatal(e)
		}
		waitOutput(t, j, "<1+1>\n>>> ")
		if e := j.send("exit()"); e != nil {
			t.Fatal(e)
		}
		wait(t, done)
		if s, _ := j.snapshot(); !strings.Contains(s, "✓ 完了") {
			t.Fatalf("%q", s)
		}
	}
}
func TestBoardProblems(t *testing.T) {
	f := &fakeBoard{unoos: true, noPython: true}
	j, _, done := runOn(t, f, "x=1", boardRun{})
	wait(t, done)
	if _, e := j.errorSnapshot(); !strings.Contains(e, "単体版") {
		t.Fatal(e)
	}
	f = &fakeBoard{unplug: true}
	j, _, done = runOn(t, f, "x=1", boardRun{})
	wait(t, done)
	if _, e := j.errorSnapshot(); !strings.Contains(e, "切れました") {
		t.Fatal(e)
	}
	// Text must never be typed into an editor that is open on the board.
	f = &fakeBoard{unoos: true, editor: true}
	_, cancel, done := runOn(t, f, "x=1", boardRun{})
	time.Sleep(1200 * time.Millisecond)
	cancel()
	wait(t, done)
	if strings.Trim(strings.Join(f.log, ""), "^C") != "" {
		t.Fatal(f.log)
	}
	if _, e := modelOf("").choose("", nil); e == nil {
		t.Fatal("no board")
	}
	if _, e := modelOf("").choose("", []foundPort{{"COM3", "uno"}, {"COM4", "uno"}}); e == nil || !strings.Contains(e.Error(), "COM4") {
		t.Fatal(e)
	}
	if n, e := modelOf("").choose("", []foundPort{{"COM3", "uno"}, {"COM9", "uart"}}); n != "COM3" || e != nil {
		t.Fatal(n, e)
	}
}
func TestBoardLimits(t *testing.T) {
	line := func(code string) int {
		d := boardDiagnostics(code)
		if len(d) == 0 {
			return 0
		}
		return d[0].Line
	}
	for code, want := range map[string]int{
		"print(1)\r\n": 0, boardTemplate: 0, strings.Repeat("x=1\n", 500) + "\n# c\n": 0, strings.Repeat("x=1\n", 501): 501,
		"x=1\n" + strings.Repeat("a", 192): 2, "if x:\n\ty=1": 2, "x\n:end": 2, strings.Repeat("#"+strings.Repeat("c", 98)+"\n", 164): 164,
		strings.Repeat("\n", 300) + "x=1": 0, strings.Repeat("#"+strings.Repeat("c", 98)+"\n", 163) + strings.Repeat("c", 82): 0,
		"x=1\x00": 1,
	} {
		if got := line(code); got != want {
			t.Errorf("%.20q: line %d, want %d", code, got, want)
		}
	}
}
func TestBoardLongPrograms(t *testing.T) {
	program := strings.Repeat("x=1\n", 300)
	j, _, done := runOn(t, &fakeBoard{unoos: true, long: true}, program, boardRun{})
	wait(t, done)
	if s, _ := j.snapshot(); !strings.Contains(s, "✓") {
		t.Fatalf("%q", s)
	}
	f := &fakeBoard{unoos: true, long: true, again: 1}
	j, _, done = runOn(t, f, "print(1)\n", boardRun{})
	wait(t, done)
	if s, _ := j.snapshot(); strings.Count(s, "print(1)") != 1 || !strings.Contains(s, "✓") || f.again != 0 {
		t.Fatalf("%q", s)
	}
	// Older firmware: say what to do before anything is sent.
	for _, code := range []string{program, "#" + strings.Repeat("\n", 2100) + "x=1"} {
		f := &fakeBoard{unoos: true}
		j, _, done = runOn(t, f, code, boardRun{})
		wait(t, done)
		s, _ := j.snapshot()
		if !strings.Contains(s, "新しいUnoOS") || strings.Contains(strings.Join(f.log, "\n"), ":paste") {
			t.Fatalf("%q %q", s, f.log)
		}
	}
}
func TestBoardDetect(t *testing.T) {
	if detect("from machine import Pin\n", "", "py") != "uno" || detect("", "blink.py", "uno") != "uno" || detect("import math", "", "py") != "py" {
		t.Fatal("detection")
	}
}

// With tests/board_on_pty from UnoOS: KAKISUTE_TEST_PORT=/dev/pts/N go test -run Firmware
func TestBoardFirmware(t *testing.T) {
	port := os.Getenv("KAKISUTE_TEST_PORT")
	if port == "" {
		t.Skip("no firmware attached")
	}
	run := func(code string, save bool) (*job, context.CancelFunc, chan struct{}) {
		ctx, cancel := context.WithCancel(context.Background())
		j := &job{cancel: cancel, errorLog: &job{}, board: boardRun{port: port, save: save}}
		done := make(chan struct{})
		go func() { j.run(ctx, "uno", code, nil, false); close(done) }()
		return j, cancel, done
	}
	for i := 0; i < 3; i++ {
		j, _, done := run("print(6*7,'あ')\n", false)
		wait(t, done)
		if s, _ := j.snapshot(); !strings.Contains(s, "\n42 あ\n✓") {
			t.Fatalf("%q", s)
		}
		j, cancel, done := run("print('go')\nwhile True:\n    pass\n", false)
		waitOutput(t, j, "go\n")
		cancel()
		wait(t, done)
		j, _, done = run("x=1\nprint(y)\n", false)
		wait(t, done)
		if s, _ := j.errorSnapshot(); s != "main.py:2: error: unknown name\n" {
			t.Fatalf("%q", s)
		}
	}
	// 300 lines run and are saved; an error names its line.
	long := "t=0\n" + strings.Repeat("t+=1  # 足す\n", 298)
	j, _, done := run(long+"print(t)\n", false)
	wait(t, done)
	if s, _ := j.snapshot(); !strings.Contains(s, "\n298\n✓") {
		t.Fatalf("%q", s)
	}
	j, _, done = run(long+"\nprint(y)\n", false)
	wait(t, done)
	if s, _ := j.errorSnapshot(); s != "main.py:301: error: unknown name\n" {
		t.Fatalf("%q", s)
	}
	j, _, done = run(long+"print(t)\n", true)
	wait(t, done)
	if s, _ := j.snapshot(); !strings.Contains(s, "保存しました") {
		t.Fatalf("%q", s)
	}
	j, _, done = run("print(1)\n", true)
	wait(t, done)
	if s, _ := j.snapshot(); !strings.Contains(s, "保存しました") {
		t.Fatalf("%q", s)
	}
}

var _ io.ReadWriteCloser = (*fakeBoard)(nil)
