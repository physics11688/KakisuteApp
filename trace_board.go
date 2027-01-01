package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"regexp"
	"sort"
	"strconv"
	"strings"
)

// Recording variables on a board. Its Python cannot be watched from outside, so
// the program gets a print after every statement; what those print is taken out
// of the output again and becomes the record.
const boardMark = "⁂"

// MicroPython has room for a helper that describes every value. _kr(5)(x) notes
// the value that a function returns and hands it on.
var boardHelper = []string{
	"_kn=[2000]",
	"def _kv(v,d=0):",
	" try:",
	"  if d>2: return '…'",
	"  if isinstance(v,str): return repr(v if len(v)<61 else v[:60]+'…')",
	"  if isinstance(v,(list,tuple)):",
	"   s=', '.join([_kv(x,d+1) for x in v[:20]])+(', …' if len(v)>20 else '')",
	"   return '['+s+']' if isinstance(v,list) else '('+s+(',)' if len(v)==1 else ')')",
	"  if isinstance(v,dict): return '{'+', '.join([_kv(k,d+1)+': '+_kv(v[k],d+1) for k in list(v)[:20]])+(', …' if len(v)>20 else '')+'}'",
	"  if not isinstance(v,type) and hasattr(v,'__dict__') and repr(v)[:1]=='<': return type(v).__name__+'('+', '.join([k+'='+_kv(x,d+1) for k,x in list(v.__dict__.items())[:12]])+')'",
	"  return repr(v)[:150]",
	" except Exception: return '?'",
	"def _kk(n,*a):",
	" if _kn[0]>0:",
	"  _kn[0]-=1",
	"  print('" + boardMark + "%d'%n,end='')",
	"  for v in a: print('\\x1f'+_kv(v)+'\\x1f'+type(v).__name__,end='')",
	"  print('" + boardMark + "')",
	"def _kr(n):",
	" def f(v):",
	"  _kk(n,v)",
	"  return v",
	" return f",
}

type boardNote struct {
	kind  string // line, call or return
	line  int
	unit  int // the function, 0 for the program itself
	names []string
	wide  int    // the first so many names are global
	value string // on return: what is known without the board
	gone  []string
}

type boardUnit struct {
	name string
	line int
}

// boardRecorder holds what was added, and then takes it out of the output.
type boardRecorder struct {
	micropython bool
	lines       []string
	from        []int // the line in the user's program
	notes       []boardNote
	units       []boardUnit
	calls       map[string][]int // lines that call a function

	dst    io.Writer
	rest   string
	events []boardEvent
	out    string
}

type boardEvent struct {
	note   int
	values [][2]string // text and type
	out    string
}

// A statement of Python, which may take several lines.
type pyLine struct {
	first, last int // from 0
	indent      string
	text        string // without a comment
	mask        string // the same with blank strings
}

// pythonLines finds the statements. A string or bracket may hold line breaks.
func pythonLines(code string) ([]pyLine, error) {
	list := []pyLine{}
	text, mask := []byte{}, []byte{}
	first, line, depth := 0, 0, 0
	put := func(s string, hide bool) {
		for i := 0; i < len(s); i++ {
			text = append(text, s[i])
			if hide {
				mask = append(mask, '0')
			} else {
				mask = append(mask, s[i])
			}
		}
	}
	end := func() {
		m := strings.TrimRight(string(mask), " \t")
		t := string(text[:len(m)])
		if body := strings.TrimLeft(m, " \t"); body != "" {
			n := len(m) - len(body)
			list = append(list, pyLine{first, line, m[:n], t[n:], body})
		}
		text, mask = text[:0], mask[:0]
	}
	for i := 0; i < len(code); {
		switch c := code[i]; {
		case c == '#':
			for i < len(code) && code[i] != '\n' {
				i++
			}
		case c == '"' || c == '\'':
			quote := string(c)
			if strings.HasPrefix(code[i:], strings.Repeat(quote, 3)) {
				quote = strings.Repeat(quote, 3)
			}
			start := i
			for i += len(quote); i < len(code) && !strings.HasPrefix(code[i:], quote); i++ {
				if code[i] == '\\' {
					i++
				}
				if i < len(code) && code[i] == '\n' {
					line++
				}
			}
			if i >= len(code) {
				return nil, errors.New("文字列が閉じていません")
			}
			i += len(quote)
			put(code[start:i], true)
		case c == '\\' && strings.HasPrefix(code[i:], "\\\n"):
			put("\\\n", false)
			mask[len(mask)-1], mask[len(mask)-2] = ' ', ' '
			i += 2
			line++
		case c == '\n':
			if depth > 0 {
				put("\n", false)
				mask[len(mask)-1] = ' '
			} else {
				end()
				first = line + 1
			}
			line++
			i++
		default:
			if strings.IndexByte("([{", c) >= 0 {
				depth++
			} else if strings.IndexByte(")]}", c) >= 0 {
				depth = max(0, depth-1)
			}
			put(code[i:i+1], false)
			i++
		}
	}
	end()
	return list, nil
}

const pyName = `[\pL_][\pL\pN_]*`

var (
	pyWord      = regexp.MustCompile(`\.?\s*` + pyName + `(?:\s*=[^=])?`)
	pyAssign    = regexp.MustCompile(`^[^=!<>()]*?[^=!<>:+*/%&|^@-]=(?:[^=]|$)`)
	pyPlain     = regexp.MustCompile(`^` + pyName + `$`)
	pySelf      = regexp.MustCompile(`^` + pyName + `\.` + pyName + `$`)
	pyAnnotated = regexp.MustCompile(`^(` + pyName + `)\s*:[^=]+=`)
	pyAugmented = regexp.MustCompile(`^(` + pyName + `(?:\.` + pyName + `)?)\s*(?:[+\-*/%&|^@]|//|\*\*|<<|>>)=`)
	pyDef       = regexp.MustCompile(`^(?:def|class)\s+(` + pyName + `)`)
	pyFor       = regexp.MustCompile(`^for\s+(.+?)\s+in\b`)
	pyAs        = regexp.MustCompile(`\bas\s+(` + pyName + `)`)
	pyMaybe     = regexp.MustCompile(`\b(?:and|or|if|lambda|for)\b`)
	pyHeader    = regexp.MustCompile(`^(if|elif|else|for|while|def|class|try|except|finally|with|async)\b`)
	pyQuiet     = regexp.MustCompile(`^(?:import|from|global|nonlocal|pass|def|class|@)(?:\b|$)|^@|^0+$`)
	pyCall      = regexp.MustCompile(`(` + pyName + `)\s*\(`)
	pyLiteral   = regexp.MustCompile(`^(?:-?[0-9][0-9._xa-fA-F]*|True|False|None|0+)$`)
)

var pyKeywords = map[string]bool{"False": true, "None": true, "True": true, "and": true, "as": true, "assert": true, "async": true, "await": true, "break": true, "class": true, "continue": true, "def": true, "del": true, "elif": true, "else": true, "except": true, "finally": true, "for": true, "from": true, "global": true, "if": true, "import": true, "in": true, "is": true, "lambda": true, "nonlocal": true, "not": true, "or": true, "pass": true, "raise": true, "return": true, "try": true, "while": true, "with": true, "yield": true}

func (l pyLine) word() string { return pyHeader.FindString(l.mask) }
func (l pyLine) opens() bool  { return l.word() != "" && strings.HasSuffix(l.mask, ":") }

// targets lists the names a statement gives a value, attributes included.
func (l pyLine) targets() []string {
	list := []string{}
	add := func(s string) {
		for _, x := range strings.Split(s, ",") {
			x = strings.Trim(x, " \t()[]*")
			if pyPlain.MatchString(x) || pySelf.MatchString(x) {
				list = append(list, x)
			}
		}
	}
	m := l.mask
	if f := pyFor.FindStringSubmatch(m); f != nil {
		add(f[1])
		return list
	}
	if strings.HasPrefix(m, "with ") || strings.HasPrefix(m, "except ") {
		for _, x := range pyAs.FindAllStringSubmatch(m, -1) {
			add(x[1])
		}
		return list
	}
	if l.word() != "" {
		return list
	}
	if x := pyAugmented.FindStringSubmatch(m); x != nil {
		add(x[1])
		return list
	}
	if x := pyAnnotated.FindStringSubmatch(m); x != nil {
		add(x[1])
		return list
	}
	for at := pyAssign.FindString(m); at != "" && len(at) >= 2; at = pyAssign.FindString(m) {
		n := strings.LastIndexByte(at, '=')
		add(m[:n])
		m = strings.TrimLeft(m[n+1:], " ")
	}
	return list
}

// words lists the names that a statement uses, without attributes and name= in calls.
func (l pyLine) words() []string {
	list := []string{}
	for _, at := range pyWord.FindAllStringIndex(l.mask, -1) {
		w := l.mask[at[0]:at[1]]
		if w[0] == '.' || at[0] > 0 && (isNameByte(l.mask[at[0]-1])) {
			continue
		}
		if i := strings.IndexByte(w, '='); i >= 0 {
			if strings.Count(l.mask[:at[0]], "(") > strings.Count(l.mask[:at[0]], ")") {
				continue
			}
			w = w[:i]
		}
		if w = strings.TrimSpace(w); !pyKeywords[w] {
			list = append(list, w)
		}
	}
	return list
}

func isNameByte(c byte) bool {
	return c == '_' || c >= 0x80 || c >= '0' && c <= '9' || c >= 'a' && c <= 'z' || c >= 'A' && c <= 'Z'
}

func (l pyLine) params() []string {
	a, b := strings.IndexByte(l.mask, '('), strings.LastIndexByte(l.mask, ')')
	list := []string{}
	if a < 0 || b < a {
		return list
	}
	depth, from := 0, a+1
	for i := a + 1; i <= b; i++ {
		switch l.mask[i] {
		case '(', '[', '{':
			depth++
		case ')', ']', '}':
			depth--
		}
		if depth < 0 || depth == 0 && l.mask[i] == ',' {
			p, _, _ := strings.Cut(l.mask[from:i], "=")
			p, _, _ = strings.Cut(p, ":")
			if p = strings.Trim(p, " *\t\n\\"); pyPlain.MatchString(p) {
				list = append(list, p)
			}
			from = i + 1
		}
	}
	return list
}

type pyBlock struct {
	list        []pyLine
	r           *boardRecorder
	full        bool            // also note conditions that do not hold
	skip        map[string]bool // functions, classes and modules
	globals     map[string]bool
	alias       map[string][]string // names that may share a list
	wholeNumber map[string]bool
}

// recordBoard adds the notes. full: also where a condition does not hold.
func recordBoard(code string, micropython, full bool) (*boardRecorder, error) {
	source, err := boardLines(code)
	if err != nil {
		return nil, err
	}
	list, err := pythonLines(strings.Join(source, "\n"))
	if err != nil {
		return nil, err
	}
	r := &boardRecorder{micropython: micropython, units: []boardUnit{{}}, calls: map[string][]int{}}
	b := &pyBlock{list: list, r: r, full: full, skip: map[string]bool{}, globals: map[string]bool{}, alias: map[string][]string{}}
	if micropython {
		for _, l := range boardHelper {
			r.add(0, l)
		}
	}
	for _, l := range list {
		if m := pyDef.FindStringSubmatch(l.mask); m != nil {
			b.skip[m[1]] = true
		} else {
			for _, c := range pyCall.FindAllStringSubmatch(l.mask, -1) {
				r.calls[c[1]] = append(r.calls[c[1]], l.first+1)
			}
		}
		if strings.HasPrefix(l.mask, "import ") || strings.HasPrefix(l.mask, "from ") {
			names := l.mask[strings.LastIndex(l.mask, "import ")+7:]
			for _, n := range strings.Split(names, ",") {
				n = strings.Trim(n, " ()\n")
				if _, as, ok := strings.Cut(n, " as "); ok {
					n = strings.TrimSpace(as)
				}
				n, _, _ = strings.Cut(n, ".")
				b.skip[n] = true
			}
		}
		if t := l.targets(); len(t) == 1 && pyPlain.MatchString(t[0]) {
			if _, right, ok := strings.Cut(l.mask, "="); ok && pyPlain.MatchString(strings.TrimSpace(right)) {
				right = strings.TrimSpace(right)
				b.alias[t[0]] = append(b.alias[t[0]], right)
				b.alias[right] = append(b.alias[right], t[0])
			}
		}
	}
	for i := 0; i < len(list); i++ {
		if d := pyDef.FindString(list[i].mask); d != "" {
			i = b.blockEnd(i) - 1
			continue
		}
		for _, n := range list[i].targets() {
			b.globals[n] = true
		}
	}
	for _, l := range list {
		if rest, ok := strings.CutPrefix(l.mask, "global "); ok {
			for _, n := range strings.Split(rest, ",") {
				b.globals[strings.TrimSpace(n)] = true
			}
		}
	}
	if len(list) > 0 {
		b.body(0, len(list), 0, map[string]bool{}, nil)
	}
	return r, nil
}

func (r *boardRecorder) add(line int, text string) {
	for i, s := range strings.Split(text, "\n") {
		r.lines = append(r.lines, s)
		at := line
		if line > 0 {
			at += i
		}
		r.from = append(r.from, at)
	}
}

// blockEnd is the first statement after the block that list[i] opens.
func (b *pyBlock) blockEnd(i int) int {
	e := i + 1
	for e < len(b.list) && len(b.list[e].indent) > len(b.list[i].indent) {
		e++
	}
	return e
}

// What a function knows about its names.
type pyScope struct {
	local map[string]bool
}

func (b *pyBlock) note(indent string, n boardNote, sure map[string]bool, scope *pyScope, l pyLine, extra []string) {
	seen := map[string]bool{}
	wide, own := []string{}, []string{}
	maybe := pyMaybe.MatchString(strings.TrimPrefix(strings.TrimPrefix(strings.TrimPrefix(l.mask, "for "), "if "), "elif "))
	add := func(name string, certain bool) {
		base, _, _ := strings.Cut(name, ".")
		if seen[name] || b.skip[base] || strings.HasPrefix(name, "_k") {
			return
		}
		global := scope == nil || !scope.local[base]
		if global && !b.globals[base] || !certain && !sure[base] {
			return
		}
		seen[name] = true
		if scope != nil && global {
			wide = append(wide, name)
		} else {
			own = append(own, name)
		}
	}
	for _, x := range extra {
		add(x, true)
	}
	if b.r.micropython {
		// The value of self.x shows in self.
		for _, x := range extra {
			if base, _, ok := strings.Cut(x, "."); ok {
				delete(seen, x)
				wide, own = drop(wide, x), drop(own, x)
				add(base, true)
			}
		}
	}
	if n.kind == "line" {
		gone := map[string]bool{}
		for _, x := range n.gone {
			gone[x] = true
		}
		for _, x := range l.words() {
			if gone[x] {
				continue
			}
			add(x, !maybe)
			for _, y := range b.alias[x] {
				add(y, false)
			}
		}
	}
	if b.r.micropython {
		// There is room to show everything that certainly has a value.
		all := []string{}
		for x := range sure {
			all = append(all, x)
		}
		sort.Strings(all)
		for _, x := range all {
			add(x, false)
		}
	}
	for {
		n.names, n.wide = append(append([]string{}, wide...), own...), len(wide)
		text := b.r.noteText(indent, n)
		if len(text) <= 190 && len(n.names) <= 12 || len(n.names) == 0 || b.r.micropython && len(text) <= 450 {
			b.r.add(n.line, text)
			break
		}
		if len(wide) > 0 {
			wide = wide[:len(wide)-1]
		} else {
			own = own[:len(own)-1]
		}
	}
	b.r.notes = append(b.r.notes, n)
}

func drop(list []string, name string) []string {
	r := []string{}
	for _, x := range list {
		if x != name {
			r = append(r, x)
		}
	}
	return r
}

func (r *boardRecorder) noteText(indent string, n boardNote) string {
	names := strings.Join(n.names, ",")
	if r.micropython {
		if names != "" {
			names = "," + names
		}
		return fmt.Sprintf("%s_kk(%d%s)", indent, len(r.notes), names)
	}
	if names != "" {
		names = "[" + names + "],"
	}
	return fmt.Sprintf("%sprint(%q,%s%q)", indent, boardMark+strconv.Itoa(len(r.notes)), names, boardMark)
}

func copySet(m map[string]bool) map[string]bool {
	r := map[string]bool{}
	for k := range m {
		r[k] = true
	}
	return r
}

func (b *pyBlock) body(from, to, unit int, sure map[string]bool, scope *pyScope) {
	for i := from; i < to; {
		l := b.list[i]
		end := i + 1
		if l.opens() {
			end = b.blockEnd(i)
		}
		indent := l.indent
		next := ""
		if end < to && len(b.list[end].indent) == len(l.indent) {
			next = b.list[end].word()
		}
		joined := next == "elif" || next == "else" || next == "except" || next == "finally"
		put := func() { b.r.add(l.first+1, indent+l.text) }
		line := boardNote{kind: "line", line: l.first + 1, unit: unit}
		switch word := l.word(); {
		case l.opens() && (word == "def" || word == "async"):
			put()
			b.function(i, end, l)
		case l.opens() && word == "class":
			put()
			b.class(i+1, end)
		case strings.HasPrefix(l.mask, "@"):
			put()
			// Code for special hardware must stay as it is.
			if end < to && !strings.HasPrefix(l.mask, "@property") && !strings.HasPrefix(l.mask, "@staticmethod") && !strings.HasPrefix(l.mask, "@classmethod") {
				for end < to && strings.HasPrefix(b.list[end].mask, "@") {
					end++
				}
				stop := b.blockEnd(end)
				for _, x := range b.list[i+1 : min(stop, to)] {
					b.r.add(x.first+1, x.indent+x.text)
				}
				end = min(stop, to)
			}
		case l.opens():
			put()
			inner := copySet(sure)
			if word != "else" && word != "try" && word != "finally" {
				names := l.targets()
				if word == "except" && !b.r.micropython {
					names = nil
				}
				b.note(b.list[min(i+1, len(b.list)-1)].indent, line, sure, scope, l, names)
				for _, n := range names {
					inner[n] = true
				}
			}
			b.body(i+1, end, unit, inner, scope)
			if b.full && (word == "if" || word == "elif") && !joined {
				b.r.add(l.first+1, indent+"else:")
				b.note(indent+" ", line, sure, scope, l, nil)
			}
		case strings.HasPrefix(l.mask, "return"):
			b.returned(l, unit, sure, scope)
		case l.mask == "break" || l.mask == "continue":
			b.note(indent, line, sure, scope, l, nil)
			put()
		case strings.HasPrefix(l.mask, "raise") || pyQuiet.MatchString(l.mask) || joined:
			put()
		default:
			put()
			names := l.targets()
			if rest, ok := strings.CutPrefix(l.mask, "del "); ok && pyPlain.MatchString(strings.TrimSpace(rest)) {
				line.gone = []string{strings.TrimSpace(rest)}
				delete(sure, line.gone[0])
			}
			if l.word() == "" {
				for _, n := range names {
					if !strings.Contains(n, ".") {
						sure[n] = true
					}
				}
			}
			b.note(indent, line, sure, scope, l, names)
		}
		i = end
	}
}

func (b *pyBlock) class(from, to int) {
	for i := from; i < to; {
		l, end := b.list[i], i+1
		if l.opens() {
			end = b.blockEnd(i)
		}
		if strings.HasPrefix(l.mask, "def ") {
			b.r.add(l.first+1, l.indent+l.text)
			b.function(i, end, l)
		} else {
			for _, x := range b.list[i:end] {
				b.r.add(x.first+1, x.indent+x.text)
			}
		}
		i = end
	}
}

func (b *pyBlock) function(i, end int, l pyLine) {
	plain := strings.HasPrefix(l.mask, "def ")
	scope, free := &pyScope{local: map[string]bool{}}, map[string]bool{}
	params := l.params()
	for _, n := range params {
		scope.local[n] = true
	}
	for _, x := range b.list[i+1 : end] {
		if regexp.MustCompile(`\b(?:yield|await|nonlocal)\b`).MatchString(x.mask) {
			plain = false
		}
		if rest, ok := strings.CutPrefix(x.mask, "global "); ok {
			for _, n := range strings.Split(rest, ",") {
				free[strings.TrimSpace(n)] = true
			}
		}
		for _, n := range x.targets() {
			n, _, _ = strings.Cut(n, ".")
			scope.local[n] = true
		}
	}
	if !plain || i+1 >= end {
		for _, x := range b.list[i+1 : end] {
			b.r.add(x.first+1, x.indent+x.text)
		}
		return
	}
	for n := range free {
		delete(scope.local, n)
	}
	unit := len(b.r.units)
	b.r.units = append(b.r.units, boardUnit{pyDef.FindStringSubmatch(l.mask)[1], l.first + 1})
	sure := map[string]bool{}
	for _, n := range params {
		sure[n] = true
	}
	inner := b.list[i+1].indent
	first := i + 1
	if pyQuiet.MatchString(b.list[first].mask) && strings.Trim(b.list[first].mask, "0") == "" && first+1 < end { // a docstring stays first
		b.r.add(b.list[first].first+1, inner+b.list[first].text)
		first++
	}
	for first+1 < end && strings.HasPrefix(b.list[first].mask, "global ") { // the UNO wants these first
		b.r.add(b.list[first].first+1, inner+b.list[first].text)
		first++
	}
	b.note(inner, boardNote{kind: "call", line: b.list[first].first + 1, unit: unit}, sure, scope, pyLine{}, params)
	b.body(first, end, unit, sure, scope)
	if last := b.list[end-1]; !strings.HasPrefix(last.mask, "return") || last.indent != inner {
		b.note(inner, boardNote{kind: "return", line: last.first + 1, unit: unit}, map[string]bool{}, scope, pyLine{}, nil)
	}
}

func (b *pyBlock) returned(l pyLine, unit int, sure map[string]bool, scope *pyScope) {
	n := boardNote{kind: "return", line: l.first + 1, unit: unit}
	value := strings.TrimSpace(strings.TrimPrefix(l.text, "return"))
	if value == "" {
		b.note(l.indent, n, map[string]bool{}, scope, pyLine{}, nil)
		b.r.add(l.first+1, l.indent+l.text)
		return
	}
	if b.r.micropython {
		n.names = []string{"\x00"}
		b.r.add(l.first+1, fmt.Sprintf("%sreturn _kr(%d)(%s)", l.indent, len(b.r.notes), value))
		b.r.notes = append(b.r.notes, n)
		return
	}
	// The UNO has no room for another call. The value shows when it is a name or
	// a plain value.
	names := []string{}
	if pyPlain.MatchString(value) && !pyKeywords[value] {
		names = append(names, value)
		n.value = "\x00" + value
	} else if pyLiteral.MatchString(strings.TrimSpace(strings.TrimPrefix(l.mask, "return"))) {
		n.value = value
	}
	b.note(l.indent, n, map[string]bool{}, scope, pyLine{}, names)
	b.r.add(l.first+1, l.indent+l.text)
}

// ---- What comes back.

var (
	boardNoteText = regexp.MustCompile(`(?s)^` + boardMark + `(\d+)(.*?)` + boardMark + `\n`)
	boardPlace    = regexp.MustCompile(`^(Python error \(line |Error at line )(\d+)([):])`)
)

func (r *boardRecorder) Write(p []byte) (int, error) {
	r.rest += string(p)
	for r.rest != "" {
		at, wait := r.find(r.rest)
		r.pass(r.rest[:at])
		r.rest = r.rest[at:]
		if r.rest == "" {
			break
		}
		if m := boardNoteText.FindStringSubmatch(r.rest); m != nil {
			if n, _ := strconv.Atoi(m[1]); n < len(r.notes) {
				r.event(n, m[2])
				r.rest = r.rest[len(m[0]):]
				continue
			}
		}
		if m := boardPlace.FindStringSubmatch(r.rest); m != nil {
			n, _ := strconv.Atoi(m[2])
			r.pass(m[1] + strconv.Itoa(r.line(n)) + m[3])
			r.rest = r.rest[len(m[0]):]
			continue
		}
		if m := regexp.MustCompile(`^_kr\(\d+\)`).FindString(r.rest); m != "" {
			r.rest = r.rest[len(m):]
			continue
		}
		if wait && len(r.rest) < 8000 {
			break
		}
		r.pass(r.rest[:1])
		r.rest = r.rest[1:]
	}
	return len(p), nil
}

// find tells where something of ours starts or may start with what comes next.
func (r *boardRecorder) find(s string) (int, bool) {
	for i := 0; i < len(s); i++ {
		for _, x := range []string{boardMark, "Python error (line ", "Error at line ", "_kr("} {
			if s[i] != x[0] {
				continue
			}
			if strings.HasPrefix(s[i:], x) {
				if x == boardMark {
					return i, true
				}
				rest := strings.TrimLeft(s[i+len(x):], "0123456789")
				return i, rest == ""
			}
			if strings.HasPrefix(x, s[i:]) {
				return i, true
			}
		}
	}
	return len(s), false
}

func (r *boardRecorder) pass(s string) {
	if s == "" {
		return
	}
	io.WriteString(r.dst, s)
	if len(r.out) < 2000 {
		r.out += s
	}
}

func (r *boardRecorder) finish() {
	r.pass(r.rest)
	r.rest = ""
}

// line is where a line of the changed program comes from.
func (r *boardRecorder) line(n int) int {
	if n < 1 || n > len(r.from) {
		return n
	}
	return max(r.from[n-1], 1)
}

func (r *boardRecorder) event(n int, text string) {
	e := boardEvent{note: n, out: r.out}
	r.out = ""
	if r.micropython {
		f := strings.Split(strings.TrimPrefix(text, "\x1f"), "\x1f")
		for i := 0; i+1 < len(f); i += 2 {
			e.values = append(e.values, [2]string{f[i], f[i+1]})
		}
	} else if text = strings.TrimSpace(text); len(text) > 2 {
		for _, v := range splitValues(text[1 : len(text)-1]) {
			e.values = append(e.values, [2]string{v, valueType(v)})
		}
	}
	if len(r.events) < traceSteps {
		r.events = append(r.events, e)
	}
}

const traceSteps = 2000

// splitValues cuts what the UNO prints for a list. It does not mark a ' in a
// string, so a string ends where something can follow it.
func splitValues(s string) []string {
	list, depth, from := []string{}, 0, 0
	for i := 0; i < len(s); i++ {
		switch s[i] {
		case '\'':
			for i++; i < len(s); i++ {
				if s[i] == '\'' && (i+1 == len(s) || strings.IndexByte(",]}:)", s[i+1]) >= 0) {
					break
				}
			}
		case '[', '{', '(':
			depth++
		case ']', '}', ')':
			depth--
		case ',':
			if depth == 0 {
				list = append(list, strings.TrimSpace(s[from:i]))
				from = i + 1
			}
		}
	}
	return append(list, strings.TrimSpace(s[from:]))
}

func valueType(v string) string {
	switch {
	case v == "":
	case v[0] == '\'':
		return "str"
	case v[0] == '[':
		return "list"
	case v[0] == '{':
		return "dict"
	case v[0] == '(':
		return "tuple"
	case strings.HasPrefix(v, "b'"):
		return "bytes"
	case v == "True" || v == "False":
		return "bool"
	case v == "None":
		return "NoneType"
	case regexp.MustCompile(`^-?\d+$`).MatchString(v):
		return "int"
	case regexp.MustCompile(`^-?(?:\d|inf|nan)`).MatchString(v):
		return "float"
	}
	if name, _, ok := strings.Cut(v, "("); ok && pyPlain.MatchString(name) {
		return name
	}
	return ""
}

// steps turns what happened into the record that the page shows.
// done: the program came to its end. errorLine: where it failed, if it did.
func (r *boardRecorder) steps(done bool, errorLine int) string {
	failed := errorLine > 0
	type row [3]string
	type frame struct {
		unit int
		rows []row
		line int
	}
	type step struct {
		Kind   string  `json:"kind"`
		Line   int     `json:"line"`
		Next   int     `json:"next"`
		Frames [][]any `json:"frames"`
		Value  *string `json:"value,omitempty"`
		Out    string  `json:"out,omitempty"`
		unit   int
		depth  int
	}
	if len(r.events) == 0 && !failed {
		return ""
	}
	stack := []*frame{{}}
	list := []*step{}
	waiting := map[int][]*step{} // calls whose line is known once the caller goes on
	set := func(f *frame, name string, v [2]string) {
		if strings.HasPrefix(v[0], "<") && v[0] != "<instance>" || v[1] == "function" || v[1] == "type" || v[1] == "module" {
			return
		}
		if v[0] == "<instance>" {
			v[0] = "オブジェクト"
		}
		if s := []rune(v[0]); len(s) > 160 {
			v[0] = string(s[:156]) + " …"
		}
		for i := range f.rows {
			if f.rows[i][0] == name {
				f.rows[i] = row{name, v[0], v[1]}
				return
			}
		}
		f.rows = append(f.rows, row{name, v[0], v[1]})
	}
	emit := func(s *step) {
		for i, f := range stack {
			if len(stack) > 8 && i >= 2 && i < len(stack)-6 {
				continue
			}
			rows := append([]row{}, f.rows...)
			s.Frames = append(s.Frames, []any{r.units[f.unit].name, rows})
		}
		s.depth = len(stack)
		list = append(list, s)
	}
	settle := func(depth, line int) {
		for d, calls := range waiting {
			if d >= depth {
				for _, s := range calls {
					if d == depth && line > 0 {
						s.Line = line
					}
				}
				delete(waiting, d)
			}
		}
	}
	for _, e := range r.events {
		n := r.notes[e.note]
		top := stack[len(stack)-1]
		if n.kind == "call" {
			top = &frame{unit: n.unit}
			if len(stack) < 200 {
				stack = append(stack, top)
			}
		} else if top.unit != n.unit {
			// Left by an error that was caught further out.
			for len(stack) > 1 && stack[len(stack)-1].unit != n.unit {
				stack = stack[:len(stack)-1]
			}
			top = stack[len(stack)-1]
		}
		for _, x := range n.gone {
			for k := range top.rows {
				if top.rows[k][0] == x {
					top.rows = append(top.rows[:k], top.rows[k+1:]...)
					break
				}
			}
		}
		var value *string
		for k, v := range e.values {
			if k >= len(n.names) {
				break
			}
			if n.names[k] == "\x00" {
				if v[0] != "None" {
					text := v[0]
					value = &text
				}
				continue
			}
			f := top
			if k < n.wide {
				f = stack[0]
			}
			set(f, n.names[k], v)
			if n.value == "\x00"+n.names[k] {
				text := v[0]
				value = &text
			}
		}
		if n.value != "" && n.value[0] != 0 {
			value = &n.value
		}
		if k := len(list) - 1; n.kind == "return" && value == nil && e.out == "" && k >= 0 && list[k].Kind == "line" && list[k].unit == n.unit && list[k].depth == len(stack) && list[k].Line == n.line {
			list[k].Kind = "return" // the last line of a function
			stack = stack[:max(1, len(stack)-1)]
			continue
		}
		s := &step{Kind: n.kind, Line: n.line, Value: value, Out: e.out, unit: n.unit}
		switch n.kind {
		case "call":
			s.Line, s.Next = 0, n.line
			if c := r.calls[r.units[n.unit].name]; len(c) == 1 {
				s.Line = c[0]
			}
			waiting[len(stack)-1] = append(waiting[len(stack)-1], s)
		case "line", "return":
			settle(len(stack), n.line)
		}
		emit(s)
		if n.kind == "return" && len(stack) > 1 {
			stack = stack[:len(stack)-1]
		}
	}
	if len(r.events) >= traceSteps {
		list = append(list, &step{Kind: "limit"})
	} else if failed {
		settle(1, 0)
		emit(&step{Kind: "error", Line: errorLine, Out: r.out})
	} else if last := list[len(list)-1]; done && last.Kind == "line" && last.depth == 1 {
		last.Kind = "end"
	}
	for i, s := range list {
		if s.Kind != "line" {
			continue
		}
		// The next line of this function.
		for _, t := range list[i+1:] {
			if t.Kind == "call" && t.depth == s.depth+1 || t.Kind != "call" && t.depth == s.depth {
				s.Next = t.Line
				break
			}
			if t.depth < s.depth {
				break
			}
		}
	}
	first := &step{Kind: "start", Frames: [][]any{{"", []row{}}}}
	for _, s := range list {
		if first.Next = s.Line; s.Line > 0 {
			break
		}
	}
	b := strings.Builder{}
	for _, s := range append([]*step{first}, list...) {
		if b.Len() > 4000000 {
			b.WriteString("{\"kind\":\"limit\"}\n")
			break
		}
		j, _ := json.Marshal(s)
		b.Write(j)
		b.WriteByte('\n')
	}
	return b.String()
}
