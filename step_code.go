package main

import (
	"regexp"
	"strings"
)

// Running up to a line cuts the program there. These repairs keep the part
// before the cut a complete program.

// closePython gives a block that was cut right after its first line a body.
func closePython(prefix string) string {
	lines := strings.Split(prefix, "\n")
	for i := len(lines) - 1; i >= 0; i-- {
		text := strings.TrimSpace(lines[i])
		if text == "" || strings.HasPrefix(text, "#") {
			continue
		}
		indent := lines[i][:len(lines[i])-len(strings.TrimLeft(lines[i], " \t"))]
		if pythonBlock.MatchString(text) {
			prefix += "\n" + indent + "    pass"
			lines = append(lines, indent+"    pass")
		}
		break
	}
	// try: needs its except:, which comes after the cut.
	type block struct {
		indent string
		try    bool
	}
	var open []block
	for _, line := range lines {
		text := strings.TrimSpace(line)
		if text == "" || strings.HasPrefix(text, "#") {
			continue
		}
		indent := line[:len(line)-len(strings.TrimLeft(line, " \t"))]
		for len(open) > 0 && len(open[len(open)-1].indent) > len(indent) {
			open = open[:len(open)-1]
		}
		if len(open) > 0 && open[len(open)-1].indent == indent {
			open = open[:len(open)-1]
		}
		if strings.HasPrefix(text, "try:") {
			open = append(open, block{indent, true})
		}
	}
	for i := len(open) - 1; i >= 0; i-- {
		if open[i].try {
			prefix += "\n" + open[i].indent + "finally:\n" + open[i].indent + "    pass"
		}
	}
	return prefix + "\n"
}

var pythonBlock = regexp.MustCompile(`^(?:if|elif|else|for|while|def|class|try|except|finally|with|async)\b.*:\s*(?:#.*)?$`)
var goDeclared = regexp.MustCompile(`([\pL_][\pL\pN_]*(?:\s*,\s*[\pL_][\pL\pN_]*)*)\s*:=|\bvar\s+([\pL_][\pL\pN_]*(?:\s*,\s*[\pL_][\pL\pN_]*)*)`)

// closeBlocks returns the closing braces for a masked piece of a function.
// Go also refuses variables that are not used yet, so they are used there.
func closeBlocks(lang, piece string) (string, bool) {
	if last := strings.TrimRight(piece, " \t\r\n"); last != "" && strings.ContainsRune(",+-*/%=&|<(", rune(last[len(last)-1])) && !strings.HasSuffix(last, "++") && !strings.HasSuffix(last, "--") {
		return "", false
	}
	names, ends := [][]string{nil}, []string{""}
	parens := 0
	declared := map[int][]string{}
	if lang == "go" {
		for _, m := range goDeclared.FindAllStringSubmatchIndex(piece, -1) {
			at, to := m[2], m[3]
			if at < 0 {
				at, to = m[4], m[5]
			}
			for _, name := range strings.Split(piece[at:to], ",") {
				if name = strings.TrimSpace(name); name != "_" {
					declared[at] = append(declared[at], name)
				}
			}
		}
	}
	// for i := ... { : the name belongs to the block that follows.
	var waiting []string
	for i := 0; i < len(piece); i++ {
		if list := declared[i]; list != nil {
			line := piece[strings.LastIndexByte(piece[:i], '\n')+1 : i]
			if header.MatchString(line) {
				waiting = append(waiting, list...)
			} else {
				names[len(names)-1] = append(names[len(names)-1], list...)
			}
		}
		switch piece[i] {
		case '(', '[':
			parens++
		case ')', ']':
			parens--
		case '{':
			end, before := "}\n", strings.TrimSpace(piece[:i])
			if lang != "go" && loneWord(before, "do") {
				end = "} while (false);\n"
				if lang == "c" {
					end = "} while (0);\n"
				}
			} else if lang == "java" && loneWord(before, "try") {
				end = "} finally {}\n"
			}
			names, ends = append(names, waiting), append(ends, end)
			waiting = nil
		case '}':
			if len(names) == 1 {
				return "", false
			}
			names, ends = names[:len(names)-1], ends[:len(ends)-1]
		}
	}
	if parens != 0 || waiting != nil {
		return "", false
	}
	var b strings.Builder
	if lang != "go" && braceless.MatchString(piece) {
		b.WriteString("{}\n")
	}
	for i := len(names) - 1; i >= 0; i-- {
		for _, name := range names[i] {
			b.WriteString("_ = " + name + "\n")
		}
		b.WriteString(ends[i])
	}
	return b.String(), true
}

func loneWord(text, word string) bool {
	return regexp.MustCompile(`(?:^|[^\pL\pN_])` + word + `$`).MatchString(text)
}

// for (...) whose single statement comes after the cut.
var braceless = regexp.MustCompile(`(?:^|\n)[ \t]*(?:\}\s*)?(?:else|(?:else\s+)?(?:for|if|while)\b[^\n]*\))\s*$`)
var header = regexp.MustCompile(`^\s*(?:\}\s*else\s+)?(?:for|if|switch)\b[^{]*$`)
var goImportLine = regexp.MustCompile(`(?m)^(\s*(?:import\s+)?)"([\w./-]+)"`)

// ignoreGoImports keeps packages that are only used after the cut.
func ignoreGoImports(prefix, used string) string {
	return goImportLine.ReplaceAllStringFunc(prefix, func(s string) string {
		m := goImportLine.FindStringSubmatch(s)
		name := m[2][strings.LastIndexByte(m[2], '/')+1:]
		if regexp.MustCompile(`\b` + regexp.QuoteMeta(name) + `\.`).MatchString(used) {
			return s
		}
		return m[1] + `_ "` + m[2] + `"`
	})
}
