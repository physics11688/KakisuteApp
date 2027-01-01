package main

import (
	"context"
	_ "embed"
	"errors"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"time"
)

// 自動実行: while a program is being written, the lines above the cursor run on
// their own. They run apart from "実行", for a few seconds at most, and only if
// they cannot do any harm when nobody asked for it.

type autoResult struct {
	// done, timeout, ask (needs one more answer), unfinished (cannot run yet) or
	// skipped (must not run by itself)
	State       string       `json:"state"`
	Reason      string       `json:"reason,omitempty"`
	Output      string       `json:"output"`
	Stderr      string       `json:"stderr"`
	Failure     string       `json:"failure"`
	Diagnostics []diagnostic `json:"diagnostics"`
	Steps       string       `json:"steps"`
}

// Only parts that compute. Everything else may touch files, the network or the screen.
var (
	safePython = wordSet("__future__ abc array bisect calendar collections copy dataclasses datetime decimal enum fractions functools heapq itertools json math numbers operator pprint random re statistics string textwrap time types typing unicodedata numpy")
	safeJava   = regexp.MustCompile(`^(?:static\s+)?java\.(?:util|math|text|time|lang)\.(?:[\w.]+|[\w.]*\*)$`)
	safeGo     = wordSet("bufio bytes cmp container/heap container/list container/ring errors fmt maps math math/big math/bits math/cmplx math/rand math/rand/v2 slices sort strconv strings sync time unicode unicode/utf8")

	autoPyImport = regexp.MustCompile(`(?m)(?:^|[;:])[ \t]*(?:import[ \t]+([^\n;]+)|from[ \t]+([\w.]+)[ \t]+import)`)
	autoPyCall   = regexp.MustCompile(`\b(?:open|exec|eval|compile|__import__|breakpoint|__builtins__|__loader__|__subclasses__)\b`)
	autoPyInput  = regexp.MustCompile(`\binput\s*\(`)
	autoC        = regexp.MustCompile(`\b(?:fopen|freopen|tmpfile|remove|rename|system|popen|exec\w*|unlink|fork)\s*\(`)
	autoCInput   = regexp.MustCompile(`\b(?:scanf|getchar|gets|fgets|getc|fgetc|fread|getline|scanf_s|gets_s)\s*\(`)
	autoJava     = regexp.MustCompile(`\b(?:File\w*|Files|Paths?|Runtime|Process\w*|RandomAccessFile|Robot|Socket|ServerSocket|URL|URI|HttpClient|Class|ClassLoader|PrintWriter|PrintStream)\b|\bjavax?\s*\.\s*(?:io|nio|net|awt|sql|rmi|swing|lang\s*\.\s*(?:reflect|invoke))\b|\bjavax\b`)
	autoJavaIn   = regexp.MustCompile(`\bSystem\s*\.\s*(?:in|console)\b|\bIO\s*\.\s*readln\b`)
	autoImport   = regexp.MustCompile(`\bimport\s+([^;]+);`)
	autoGoInput  = regexp.MustCompile(`\bfmt\s*\.\s*(?:Scan|Fscan)\w*\s*\(|\bos\s*\.\s*Stdin\b`)
	autoGoOne    = regexp.MustCompile(`\bimport[ \t]+(?:[\w.]+[ \t]+)?["\x60]([^"\x60]+)["\x60]`)
	autoGoMany   = regexp.MustCompile(`(?s)\bimport[ \t]*\((.*?)\)`)
	goHarmless   = regexp.MustCompile(`\bos\s*\.\s*(?:Stdin|Stdout|Stderr|Args|Exit)\b`)
	autoGoOS     = regexp.MustCompile(`\bos\s*\.`)
	autoGoName   = regexp.MustCompile("[\"`]([^\"`]+)[\"`]")
)

func wordSet(s string) map[string]bool {
	r := map[string]bool{}
	for _, w := range strings.Fields(s) {
		r[w] = true
	}
	return r
}

const autoTouches = "ファイルや通信などを使うかもしれないので、自動では動かしません。「▶ 実行」を押してください"

//go:embed trace/feed.py
var feedSource []byte

const askFile = "kakisute-ask"

// feed puts a small helper before a Python script: it gives the answers.
func (j *job) feed(dir string, flags []string) ([]string, error) {
	if j.answers == nil {
		return flags, nil
	}
	path := filepath.Join(dir, "kakisute_feed.py")
	return append(flags, path, filepath.Join(dir, askFile)), os.WriteFile(path, feedSource, 0600)
}

//go:embed trace/KakisuteFeed.txt
var javaFeed string

// feedJava lets the program read the remembered answers: at the very start of
// the class with main, before its own static fields. The lines stay.
func feedJava(code, ask string) string {
	m := mask(code)
	loc := mainRE.FindStringIndex(m)
	if loc == nil {
		return code
	}
	depth, at := 0, loc[0]-1
	for ; at >= 0; at-- {
		if m[at] == '}' {
			depth++
		} else if m[at] == '{' {
			if depth == 0 {
				break
			}
			depth--
		}
	}
	if at < 0 || !classRE.MatchString(m[strings.LastIndexAny(m[:at], ";}{")+1:at]) {
		return code
	}
	return code[:at+1] + " static { KakisuteFeed.on(); }" + code[at+1:] + strings.Replace(javaFeed, "KAKISUTE_ASK", strconv.QuoteToASCII(ask), 1)
}

var errNotRecorded = errors.New("このプログラムの変数は記録できませんでした。「実行」なら、そのまま動かせます")

func (j *job) readAsk(dir string) {
	if _, err := os.Stat(filepath.Join(dir, askFile)); err == nil {
		j.asked = true
	}
}

// asksInput tells whether a program reads the keyboard.
func asksInput(lang, code string) bool {
	switch lang {
	case "py":
		m, _ := maskPython(code)
		return autoPyInput.MatchString(m)
	case "c":
		return autoCInput.MatchString(mask(code))
	case "java":
		return autoJavaIn.MatchString(mask(code))
	case "go":
		return autoGoInput.MatchString(mask(code))
	}
	return false
}

// autoRefusal says why a program must wait for the button, or "".
func autoRefusal(lang, code string, files map[string]string) string {
	switch lang {
	case "py":
		for name, text := range files {
			if name = autoRefusal("py", text, nil); name != "" {
				return name
			}
		}
		m, _ := maskPython(code)
		if autoPyCall.MatchString(m) {
			return autoTouches
		}
		for _, x := range autoPyImport.FindAllStringSubmatch(m, -1) {
			for _, n := range strings.Split(x[1]+x[2], ",") {
				if n = strings.Trim(strings.TrimSpace(n), "("); n == "" {
					continue
				}
				n, _, _ = strings.Cut(strings.Fields(n)[0], ".")
				_, tab := files[n+".py"]
				if !safePython[n] && !tab {
					return autoTouches
				}
			}
		}
	case "c":
		if autoC.MatchString(mask(code)) {
			return autoTouches
		}
	case "java":
		m := mask(code)
		for _, x := range autoImport.FindAllStringSubmatch(m, -1) {
			if !safeJava.MatchString(strings.TrimSpace(x[1])) {
				return autoTouches
			}
		}
		if autoJava.MatchString(m) {
			return autoTouches
		}
	case "go":
		names := autoGoOne.FindAllStringSubmatch(code, -1)
		for _, block := range autoGoMany.FindAllStringSubmatch(code, -1) {
			names = append(names, autoGoName.FindAllStringSubmatch(block[1], -1)...)
		}
		for _, n := range names {
			if n[1] == "os" && !goRenamed(code) && !autoGoOS.MatchString(goHarmless.ReplaceAllString(mask(code), "")) {
				continue
			}
			if !safeGo[n[1]] {
				return autoTouches
			}
		}
	default:
		return "この言語は自動では動かせません"
	}
	return ""
}

var goOSName = regexp.MustCompile("([\\w.]+)[ \\t]+[\"`]os[\"`]")

// goRenamed: package os under another name.
func goRenamed(code string) bool {
	for _, m := range goOSName.FindAllStringSubmatch(code, -1) {
		if m[1] != "import" {
			return true
		}
	}
	return false
}

// cutCode is the program up to a line, made complete.
func cutCode(q request, engine string) (string, error) {
	if q.Lang == "c" && engine == "pycc" && !mainRE.MatchString(mask(q.Code)) {
		return stepCode("py", q.Code, q.Line)
	}
	return stepCode(q.Lang, q.Code, q.Line)
}

func (a *app) autoRun(w http.ResponseWriter, r *http.Request, q request) {
	args, err := splitArgs(q.Args)
	if err != nil {
		fail(w, err)
		return
	}
	if q.Lang == "uno" || q.Line < 1 {
		respond(w, autoResult{State: "skipped", Reason: autoRefusal("", "", nil)})
		return
	}
	code, err := cutCode(q, "pycc")
	if err != nil {
		respond(w, autoResult{State: "unfinished"})
		return
	}
	if reason := autoRefusal(q.Lang, code, q.Files); reason != "" {
		respond(w, autoResult{State: "skipped", Reason: reason})
		return
	}
	limit := 3 * time.Second
	if q.Lang == "java" || q.Lang == "go" {
		limit = map[string]time.Duration{"java": 8 * time.Second, "go": 12 * time.Second}[q.Lang] // these are compiled first
	}
	ctx, cancel := context.WithTimeout(r.Context(), limit)
	defer cancel()
	if a.runContext != nil {
		defer context.AfterFunc(a.runContext, cancel)()
	}
	j := &job{cancel: cancel, errorLog: &job{}, engine: "pycc", files: q.Files, auto: true, tracing: q.Lang != "java" || q.Trace}
	asks := asksInput(q.Lang, code)
	for _, text := range q.Files {
		asks = asks || q.Lang == "py" && asksInput("py", text)
	}
	if asks {
		j.answers = append([]string{}, q.Answers...)
	}
	j.run(ctx, q.Lang, code, args, false)
	late := ctx.Err() == context.DeadlineExceeded
	out, _ := j.snapshot()
	s := autoResult{State: "done", Output: strings.ReplaceAll(out, "\r\n", "\n"), Steps: j.steps, Diagnostics: j.diagnostics}
	s.Stderr, s.Failure = j.errorSnapshot()
	broken := s.Failure != "" && ((q.Lang == "py" || q.Lang == "c") && s.Steps == "" || strings.Contains(out, "error: compilation failed") || strings.Contains(out, "# command-line-arguments"))
	if asks && strings.Contains(s.Stderr, "java.util.NoSuchElementException") {
		j.asked = true
	}
	switch {
	case j.asked:
		s.State, s.Stderr, s.Failure, s.Diagnostics = "ask", "", "", nil
		if q.Lang == "java" { // what the program said before it asked
			s.Output, _, _ = strings.Cut(s.Output, "Exception in thread")
		}
	case late:
		s.State = "timeout"
	case s.Failure != "" && s.Stderr == "" && len(s.Diagnostics) == 0 && s.Steps == "" && !strings.HasPrefix(s.Failure, "exit status"):
		s.State, s.Reason = "skipped", s.Failure // no Python, Java or Go here
	case broken:
		s.State = "unfinished"
	}
	respond(w, s)
}
