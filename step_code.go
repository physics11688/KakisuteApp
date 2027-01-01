package main

import (
	"errors"
	"regexp"
	"strings"
)

// Running up to a line cuts the program there. These repairs keep the part
// before the cut a complete program.

var errMiddle = errors.New("文やコメントの途中です。文の終わりの行を選んでください")

// maskPython blanks strings and comments. open: the text ends inside a string.
func maskPython(s string) (masked string, open bool) {
	b := []byte(s)
	blank := func(from, to int) {
		for ; from < to; from++ {
			if b[from] != '\n' && b[from] != '\r' {
				b[from] = ' '
			}
		}
	}
	for i := 0; i < len(s); {
		switch c := s[i]; c {
		case '#':
			start := i
			for i < len(s) && s[i] != '\n' {
				i++
			}
			blank(start, i)
		case '"', '\'':
			start, quote := i, string(c)
			if strings.HasPrefix(s[i:], strings.Repeat(quote, 3)) {
				quote = strings.Repeat(quote, 3)
			}
			i += len(quote)
			for i < len(s) && !strings.HasPrefix(s[i:], quote) {
				if len(quote) == 1 && s[i] == '\n' {
					break // an unfinished string: Python explains it
				}
				if s[i] == '\\' {
					i++
				}
				i++
			}
			if i >= len(s) {
				open = len(quote) == 3
				i = len(s)
			} else if s[i] != '\n' {
				i += len(quote)
			}
			blank(start, i)
			// A string is something, unlike a comment.
			b[start] = '0'
		default:
			i++
		}
	}
	return string(b), open
}

// closePython gives a block that was cut right after its first line a body,
// and a try: whose except: comes after the cut an ending.
func closePython(prefix string) (string, error) {
	masked, open := maskPython(prefix)
	if open {
		return "", errMiddle
	}
	type line struct{ indent, text string }
	var lines []line // logical lines: brackets and \ join them
	depth, joined := 0, false
	for _, raw := range strings.Split(masked, "\n") {
		text := strings.TrimSpace(raw)
		if text == "" && !joined {
			continue
		}
		if depth > 0 || joined {
			lines[len(lines)-1].text += " " + text
		} else {
			lines = append(lines, line{raw[:len(raw)-len(strings.TrimLeft(raw, " \t"))], text})
		}
		depth += strings.Count(text, "(") + strings.Count(text, "[") + strings.Count(text, "{")
		depth -= strings.Count(text, ")") + strings.Count(text, "]") + strings.Count(text, "}")
		depth, joined = max(depth, 0), strings.HasSuffix(text, "\\")
	}
	if depth > 0 || joined {
		return "", errMiddle
	}
	if len(lines) == 0 {
		return prefix + "\n", nil
	}
	last := lines[len(lines)-1]
	if strings.HasPrefix(last.text, "@") {
		return "", errMiddle
	}
	if strings.HasSuffix(last.text, ":") && pythonBlock.MatchString(last.text) {
		if strings.HasPrefix(last.text, "match ") {
			prefix += "\n" + last.indent + "    case _: pass"
		} else {
			prefix += "\n" + last.indent + "    pass"
		}
	}
	var tries []string // indents of the try: blocks that are still open
	for _, l := range lines {
		for n := len(tries); n > 0 && len(tries[n-1]) >= len(l.indent); n-- {
			tries = tries[:n-1]
		}
		if tryLine.MatchString(l.text) {
			tries = append(tries, l.indent)
		}
	}
	for i := len(tries) - 1; i >= 0; i-- {
		prefix += "\n" + tries[i] + "finally:\n" + tries[i] + "    pass"
	}
	return prefix + "\n", nil
}

var tryLine = regexp.MustCompile(`^try\s*:`)
var pythonBlock = regexp.MustCompile(`^(?:if|elif|else|for|while|def|class|try|except|finally|with|async|match|case)\b`)

// A block that is still open at the cut.
type openBlock struct {
	kind  string // block, switch, literal, do or try
	end   string
	names []string // Go: declared here, perhaps not used yet
	heads []string // Go: declared in the header
	cases bool
	paren int
}

const endTry = " catch (RuntimeException kakisute_) { throw kakisute_; } catch (Exception kakisute_) { throw new RuntimeException(kakisute_); }"

var (
	goDeclared   = regexp.MustCompile(`([\pL_][\pL\pN_]*(?:\s*,\s*[\pL_][\pL\pN_]*)*)\s*:=|\bvar\s+([\pL_][\pL\pN_]*(?:\s*,\s*[\pL_][\pL\pN_]*)*)`)
	goVarBlock   = regexp.MustCompile(`\bvar\s*\(([^()]*(?:\([^()]*\)[^()]*)*)\)`)
	goVarLine    = regexp.MustCompile(`(?m)^[ \t]*([\pL_][\pL\pN_]*(?:\s*,\s*[\pL_][\pL\pN_]*)*)[ \t]*[^\s,]`)
	goHeader     = regexp.MustCompile(`^\s*(?:[\pL_][\pL\pN_]*:\s*)?(?:\}\s*else\s+)?(?:for|if|switch|select)\b`)
	goFunc       = regexp.MustCompile(`\bfunc\s*\(.*\)\s*([^()]*|\([^()]*\)\s*)$`)
	goCase       = regexp.MustCompile(`^(?:case\b|default\s*:)`)
	goLabel      = regexp.MustCompile(`(?m)^([ \t]*)([\pL_][\pL\pN_]*):[ \t\r]*$`)
	typeHead     = regexp.MustCompile(`^(?:static\s+|const\s+)*(typedef\s+)?(?:struct|union|enum)\b[^=()]*$`)
	newClass     = regexp.MustCompile(`\bnew\s+[\w.$<>?,\s]+\([^{}]*\)$`)
	switchValue  = regexp.MustCompile(`(?:=|\breturn|\byield|->|\()\s*switch\s*\([^{}]*\)$`)
	caseArrow    = regexp.MustCompile(`(?:^|[\s:])(?:case\b[^;{}]*|default\s*)->$`)
	braceless    = regexp.MustCompile(`(?:^|[;{}\n:)]|\belse)\s*(?:else|(?:else\s+)?(?:for|if|while)\s*\([^;{}]*(?:;[^;{}]*;[^;{}]*)?\))$`)
	doStatement  = regexp.MustCompile(`\bdo\s+[^{};]+;$`)
	cGoto        = regexp.MustCompile(`\bgoto\s+(\w+)`)
	continuation = regexp.MustCompile(`^\s*(?:[.+*/%?&|,)\]=<>-]|:[^:]|::)`)
)

// closeBlocks returns what completes a masked piece of main. next is the line
// after the cut. Go also refuses variables that are not used yet, so they are
// used there.
func closeBlocks(lang, piece, next string) (string, bool) {
	last := strings.TrimRight(piece, " \t\r\n")
	blocks := []openBlock{{kind: "block"}}
	top := func() *openBlock { return &blocks[len(blocks)-1] }
	declared := map[int][]string{}
	add := func(at int, list string) {
		for _, name := range strings.Split(list, ",") {
			if name = strings.TrimSpace(name); name != "_" && name != "" {
				declared[at] = append(declared[at], name)
			}
		}
	}
	if lang == "go" {
		for _, m := range goDeclared.FindAllStringSubmatchIndex(piece, -1) {
			at, to := m[2], m[3]
			if at < 0 {
				at, to = m[4], m[5]
			}
			add(at, piece[at:to])
		}
		for _, m := range goVarBlock.FindAllStringSubmatchIndex(piece, -1) {
			for _, v := range goVarLine.FindAllStringSubmatchIndex(piece[m[2]:m[3]], -1) {
				add(m[2]+v[2], piece[m[2]+v[2]:m[2]+v[3]])
			}
		}
	}
	var waiting []string // for i := ... { : the name belongs to the block that follows
	tail := ""           // what a closed do or try block still needs
	statement, parens := 0, 0
	for i := 0; i < len(piece); i++ {
		line := strings.LastIndexByte(piece[:i], '\n') + 1
		if lang == "go" {
			if top().kind == "switch" && strings.TrimSpace(piece[line:i]) == "" && goCase.MatchString(piece[i:]) {
				top().names, top().cases = nil, true
			}
			if list := declared[i]; list != nil {
				if goHeader.MatchString(piece[line:i]) && !strings.Contains(piece[line:i], "{") {
					waiting = append(waiting, list...)
				} else {
					top().names = append(top().names, list...)
				}
			}
		}
		if tail != "" && !strings.ContainsRune(" \t\r\n", rune(piece[i])) {
			tail = ""
		}
		switch piece[i] {
		case '(', '[':
			parens++
		case ')', ']':
			parens--
		case ';':
			if parens == 0 {
				statement = i + 1
			}
		case '{':
			b := openBlock{kind: "block", end: "}", paren: parens}
			nested := top().kind == "literal"
			if lang == "go" {
				head := strings.TrimSpace(piece[line:i])
				f := goFunc.FindStringSubmatch(head)
				switch {
				case goHeader.MatchString(head) && !strings.Contains(head, "{"):
					if strings.Contains(head, "switch") || strings.HasPrefix(head, "select") {
						b.kind = "switch"
					}
					b.heads, waiting = waiting, nil
				case f != nil:
					if strings.TrimSpace(f[1]) != "" {
						b.end = "panic(\"\")\n}"
					}
					if strings.HasPrefix(head, "defer ") || strings.HasPrefix(head, "go ") {
						b.end += "()"
					}
				case head == "" && !nested, strings.HasSuffix(head, "else"), strings.HasPrefix(head, "type "), strings.HasSuffix(head, "struct"), strings.HasSuffix(head, "interface"):
				default:
					b.kind = "literal"
				}
			} else {
				head := strings.TrimSpace(piece[statement:i])
				ends := func(s string) bool { return strings.HasSuffix(head, s) }
				t := typeHead.FindStringSubmatch(head)
				switch {
				case nested || ends("=") || ends("]") || ends(","):
					b.kind = "literal"
					if !nested {
						b.end = "};"
					}
				case t != nil && lang == "c":
					b.end = "};"
					if t[1] != "" {
						b.end = "} kakisute_;"
					}
				case loneWord(head, "do"):
					b.kind, b.end = "do", "}"+endDo(lang)
				case lang == "java" && (loneWord(head, "try") || strings.HasPrefix(head, "try")):
					b.kind, b.end = "try", "}"+endTry
				case lang == "java" && (switchValue.MatchString(head) || newClass.MatchString(head)):
					b.kind = "value"
				case lang == "java" && ends("->") && !caseArrow.MatchString(head):
					b.end = "};"
				}
			}
			blocks = append(blocks, b)
			statement = i + 1
		case '}':
			if len(blocks) == 1 {
				return "", false
			}
			if k := top().kind; k == "do" || k == "try" {
				tail = strings.TrimPrefix(top().end, "}")
			}
			blocks = blocks[:len(blocks)-1]
			statement = i + 1
		}
	}
	if waiting != nil || parens != 0 {
		return "", false
	}
	literal := top().kind == "literal"
	if last != "" && !literal {
		if c := last[len(last)-1]; strings.IndexByte(",+-*/%=&|<(.!?", c) >= 0 && !strings.HasSuffix(last, "++") && !strings.HasSuffix(last, "--") || c == '\\' {
			return "", false
		}
		if lang != "go" && !strings.ContainsRune(";{}:", rune(last[len(last)-1])) && continuation.MatchString(next) {
			return "", false
		}
	}
	var b strings.Builder
	if lang != "go" && !literal {
		switch {
		case tail != "":
			b.WriteString(tail + "\n")
		case loneWord(last, "do"):
			b.WriteString("{}" + endDo(lang) + "\n")
		case doStatement.MatchString(last):
			b.WriteString(endDo(lang) + "\n")
		case braceless.MatchString(last):
			b.WriteString("{}\n")
		case strings.HasSuffix(last, ":"):
			b.WriteString(";\n")
		}
	}
	for i := len(blocks) - 1; i >= 0; i-- {
		x := blocks[i]
		if x.kind == "value" || i > 0 && x.paren != 0 {
			return "", false
		}
		if x.kind == "literal" && lang == "go" {
			if i == len(blocks)-1 && !strings.HasSuffix(last, ",") && !strings.HasSuffix(last, "{") {
				b.WriteString(",\n")
			}
			b.WriteString(x.end)
			if blocks[i-1].kind == "literal" {
				b.WriteByte(',')
			}
			b.WriteByte('\n')
			continue
		}
		if x.kind == "switch" && !x.cases && len(x.heads) > 0 {
			b.WriteString("default:\n")
		}
		for _, name := range append(x.heads, x.names...) {
			b.WriteString("_ = " + name + "\n")
		}
		if i == 0 && lang == "c" {
			for _, m := range cGoto.FindAllStringSubmatch(piece, -1) {
				if !regexp.MustCompile(`\b` + m[1] + `\s*:`).MatchString(piece + b.String()) {
					b.WriteString(m[1] + ": ;\n")
				}
			}
		}
		b.WriteString(x.end + "\n")
	}
	return b.String(), true
}

func endDo(lang string) string {
	if lang == "c" {
		return " while (0);"
	}
	return " while (false);"
}

func loneWord(text, word string) bool {
	n := len(text) - len(word)
	return strings.HasSuffix(text, word) && (n == 0 || strings.IndexByte(" \t\r\n;{}):", text[n-1]) >= 0)
}

// dropGoLabels blanks labels whose loop comes after the cut or does not use
// them before it: Go refuses those too.
func dropGoLabels(prefix, masked string) string {
	b := []byte(prefix)
	for _, m := range goLabel.FindAllStringSubmatchIndex(masked, -1) {
		name := masked[m[4]:m[5]]
		if name != "default" && !regexp.MustCompile(`\b(?:break|continue|goto)\s+`+name+`\b`).MatchString(masked) {
			for i := m[4]; i <= m[5]; i++ {
				b[i] = ' '
			}
		}
	}
	return string(b)
}

var goImportLine = regexp.MustCompile(`(?m)^(\s*(?:import\s+)?)([\pL_][\pL\pN_]*\s+)?"([\w./-]+)"`)

// ignoreGoImports keeps packages that are only used after the cut.
func ignoreGoImports(prefix, used string) string {
	return goImportLine.ReplaceAllStringFunc(prefix, func(s string) string {
		m := goImportLine.FindStringSubmatch(s)
		name := strings.TrimSpace(m[2])
		if name == "" {
			name = strings.TrimPrefix(m[3][strings.LastIndexByte(m[3], '/')+1:], "v2")
			if name == "" {
				return s
			}
		}
		if name == "_" || regexp.MustCompile(`\b`+regexp.QuoteMeta(name)+`\.`).MatchString(used) {
			return s
		}
		return m[1] + `_ "` + m[3] + `"`
	})
}
