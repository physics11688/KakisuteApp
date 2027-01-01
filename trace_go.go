//go:build !unoos

package main

import (
	"context"
	_ "embed"
	"fmt"
	"go/ast"
	"go/parser"
	"go/token"
	"os"
	"path/filepath"
	"regexp"
	"runtime"
	"sort"
	"strconv"
	"strings"
)

//go:embed trace/go_helper.txt
var goTraceHelper string

// traceGo builds the program once more, with a note before every statement,
// and runs that. The lines stay where they are, for the messages of a panic.
func (j *job) traceGo(ctx context.Context, dir, name, code string, args []string) error {
	fed := code
	if j.answers != nil {
		fed = feedGo(code)
	}
	changed, err := recordGo(fed)
	if err != nil {
		return err
	}
	tools, err := os.MkdirTemp("", "kakisute-trace-")
	if err != nil {
		return err
	}
	defer os.RemoveAll(tools)
	helper := strings.ReplaceAll(goTraceHelper, "kkPath)", strconv.Quote(filepath.Join(tools, stepsFile))+")")
	if err = os.WriteFile(filepath.Join(tools, name), []byte(changed), 0600); err != nil {
		return err
	}
	if err = os.WriteFile(filepath.Join(tools, "kakisute_trace.go"), []byte(helper), 0600); err != nil {
		return err
	}
	sources := []string{name, "kakisute_trace.go"}
	if j.answers != nil {
		feed := strings.ReplaceAll(goFeed, "kkAsk", strconv.Quote(filepath.Join(tools, askFile)))
		if err = os.WriteFile(filepath.Join(tools, "kakisute_feed.go"), []byte(feed), 0600); err != nil {
			return err
		}
		sources = append(sources, "kakisute_feed.go")
	}
	exe := filepath.Join(tools, "program")
	if runtime.GOOS == "windows" {
		exe += ".exe"
	}
	if out, err := toolCommand(ctx, tools, "go", append([]string{"build", "-o", exe}, sources...), ""); err != nil {
		if ctx.Err() != nil {
			return err
		}
		if os.Getenv("KAKISUTE_TRACE_DEBUG") != "" {
			j.log(out)
		}
		return errNotRecorded
	}
	j.log("▶ 変数を見る " + strings.Join(append([]string{name}, args...), " "))
	err = j.start(ctx, dir, exe, args...)
	j.readAsk(tools)
	j.readSteps(tools)
	return err
}

//go:embed trace/go_feed.txt
var goFeed string

var (
	goScan  = regexp.MustCompile(`\bfmt\s*\.\s*Scan(ln|f)?\s*\(`)
	goStdin = regexp.MustCompile(`\bos\s*\.\s*Stdin\b`)
)

// feedGo lets the program read the remembered answers. The lines stay.
func feedGo(code string) string {
	at := mask(code)
	type edit struct {
		from, to int
		text     string
	}
	edits := []edit{}
	for _, m := range goScan.FindAllStringSubmatchIndex(at, -1) {
		kind := ""
		if m[2] >= 0 {
			kind = at[m[2]:m[3]]
		}
		edits = append(edits, edit{m[0], m[1], "fmt.Fscan" + kind + "(kkStdin, "})
	}
	stdin := goStdin.FindAllStringIndex(at, -1)
	for _, m := range stdin {
		edits = append(edits, edit{m[0], m[1], "kkStdin"})
	}
	sort.Slice(edits, func(a, b int) bool { return edits[a].from > edits[b].from })
	for _, e := range edits {
		code = code[:e.from] + e.text + code[e.to:]
	}
	if len(stdin) > 0 {
		code += "\n\nvar _ = os.Args\n" // package os stays in use
	}
	return code
}

type goRecorder struct {
	code   string
	fs     *token.FileSet
	insert map[int][]string // at a byte offset, in this order
	fmt    string           // the name of package fmt here
}

// What can be seen at a place, the innermost last.
type goScope struct {
	parent *goScope
	names  []string
	outer  bool // belongs to the function around a func literal
}

func (s *goScope) inner() *goScope { return &goScope{parent: s} }
func (s *goScope) add(names ...*ast.Ident) {
	for _, n := range names {
		if n != nil && n.Name != "_" {
			s.names = append(s.names, n.Name)
		}
	}
}

// vars lists what can be seen; from around a literal only what it uses.
func (s *goScope) vars(used map[string]bool) string {
	seen, list := map[string]bool{}, []string{}
	outer := false
	for x := s; x != nil; x = x.parent {
		outer = outer || x.outer
		for i := len(x.names) - 1; i >= 0; i-- {
			n := x.names[i]
			hidden := strings.HasPrefix(n, "\x00") // a constant or type covers a variable
			n = strings.TrimPrefix(n, "\x00")
			if seen[n] {
				continue
			}
			seen[n] = true
			if !hidden && (!outer || used[n]) {
				list = append(list, fmt.Sprintf(", kkVar{%q, &%s}", n, n))
			}
		}
	}
	b := strings.Builder{}
	for i := len(list) - 1; i >= 0; i-- {
		b.WriteString(list[i])
	}
	return b.String()
}

func recordGo(code string) (string, error) {
	r := &goRecorder{code: code, fs: token.NewFileSet(), insert: map[int][]string{}}
	f, err := parser.ParseFile(r.fs, "", code, parser.SkipObjectResolution)
	if err != nil {
		return "", err
	}
	for _, spec := range f.Imports {
		if spec.Path.Value == `"fmt"` {
			r.fmt = "fmt"
			if spec.Name != nil {
				r.fmt = spec.Name.Name
			}
		}
	}
	globals := &goScope{}
	for _, d := range f.Decls {
		if g, ok := d.(*ast.GenDecl); ok && g.Tok == token.VAR {
			r.declare(g, globals)
			for _, s := range g.Specs {
				for _, v := range s.(*ast.ValueSpec).Values {
					r.literals(v, &goScope{})
				}
			}
		}
	}
	for _, d := range f.Decls {
		if x, ok := d.(*ast.FuncDecl); ok && x.Body != nil {
			scope := &goScope{}
			if x.Recv != nil {
				r.params(x.Recv, scope)
			}
			r.function(x.Name.Name, x.Type, x.Body, scope, nil)
		}
	}
	places := []int{}
	for at := range r.insert {
		places = append(places, at)
	}
	sort.Ints(places)
	b, done := strings.Builder{}, 0
	for _, at := range places {
		b.WriteString(code[done:at])
		for _, s := range r.insert[at] {
			if n, ok := strings.CutPrefix(s, "\x00skip "); ok { // replaces text
				size, _ := strconv.Atoi(n)
				done = at + size
				at = done
				continue
			}
			b.WriteString(s)
		}
		done = at
	}
	b.WriteString(code[done:])
	b.WriteString("\n\nfunc init() { kkGlobals = func() []kkVar { return []kkVar{" + strings.TrimPrefix(globals.vars(nil), ", ") + "} } }\n")
	if r.fmt != "" && r.fmt != "_" && r.fmt != "." {
		b.WriteString("\nvar _ = " + r.fmt + ".Sprint\n")
	}
	return b.String(), nil
}

func (r *goRecorder) offset(p token.Pos) int { return r.fs.Position(p).Offset }
func (r *goRecorder) line(p token.Pos) int   { return r.fs.Position(p).Line }
func (r *goRecorder) text(n ast.Node) string { return r.code[r.offset(n.Pos()):r.offset(n.End())] }
func (r *goRecorder) put(p token.Pos, s string) {
	r.insert[r.offset(p)] = append(r.insert[r.offset(p)], s)
}

func (r *goRecorder) params(list *ast.FieldList, scope *goScope) {
	if list != nil {
		for _, f := range list.List {
			scope.add(f.Names...)
		}
	}
}

func (r *goRecorder) declare(g *ast.GenDecl, scope *goScope) {
	for _, s := range g.Specs {
		switch s := s.(type) {
		case *ast.ValueSpec:
			for _, n := range s.Names {
				if g.Tok == token.VAR {
					scope.add(n)
				} else {
					scope.names = append(scope.names, "\x00"+n.Name)
				}
			}
		case *ast.TypeSpec:
			scope.names = append(scope.names, "\x00"+s.Name.Name)
		}
	}
}

// What a function body needs to know about its function.
type goBody struct {
	results []string        // types
	used    map[string]bool // names in a func literal
	void    bool
}

func (r *goRecorder) function(name string, t *ast.FuncType, body *ast.BlockStmt, scope *goScope, used map[string]bool) {
	f := &goBody{used: used, void: t.Results == nil || len(t.Results.List) == 0}
	r.params(t.Params, scope)
	r.params(t.Results, scope)
	if t.Results != nil {
		for _, x := range t.Results.List {
			for range max(1, len(x.Names)) {
				f.results = append(f.results, r.text(x.Type))
			}
		}
	}
	r.put(body.Lbrace+1, fmt.Sprintf(" kkF := kkEnter(%q); defer kkF.leave();", name))
	inner := scope.inner()
	r.block(body.List, inner, f)
	if f.void {
		r.put(body.Rbrace, fmt.Sprintf("; kkF.at(%d%s); kkF.ret(nil);", r.lastLine(body), inner.vars(used)))
	}
}

// The line that ran last when a body ends: its last statement, which stays
// the current one, so that nothing is noted twice.
func (r *goRecorder) lastLine(body *ast.BlockStmt) int {
	if n := len(body.List); n > 0 {
		switch s := body.List[n-1].(type) {
		case *ast.ForStmt, *ast.RangeStmt, *ast.IfStmt, *ast.SwitchStmt, *ast.TypeSwitchStmt, *ast.SelectStmt, *ast.BlockStmt, *ast.LabeledStmt:
			return r.line(body.Rbrace)
		default:
			return r.line(s.Pos())
		}
	}
	return r.line(body.Rbrace)
}

func (r *goRecorder) block(list []ast.Stmt, scope *goScope, f *goBody) {
	for _, s := range list {
		if _, ok := s.(*ast.EmptyStmt); ok {
			continue
		}
		r.put(s.Pos(), fmt.Sprintf("kkF.at(%d%s); ", r.line(s.Pos()), scope.vars(f.used)))
		r.statement(s, scope, f)
	}
}

// loop notes the header again at both ends of the body, so that every round shows.
func (r *goRecorder) loop(header token.Pos, body *ast.BlockStmt, scope *goScope, f *goBody) {
	note := fmt.Sprintf("kkF.at(%d%s);", r.line(header), scope.vars(f.used))
	r.put(body.Lbrace+1, " "+note)
	r.block(body.List, scope.inner(), f)
	r.put(body.Rbrace, "; "+note)
}

func (r *goRecorder) statement(s ast.Stmt, scope *goScope, f *goBody) {
	switch s := s.(type) {
	case *ast.BlockStmt:
		r.block(s.List, scope.inner(), f)
	case *ast.LabeledStmt:
		r.statement(s.Stmt, scope, f)
	case *ast.DeclStmt:
		r.literals(s, scope)
		r.declare(s.Decl.(*ast.GenDecl), scope)
	case *ast.AssignStmt:
		r.literals(s, scope)
		r.assigned(s, scope)
	case *ast.IfStmt:
		in := scope.inner()
		r.simple(s.Init, in)
		r.literals(s.Cond, in)
		r.block(s.Body.List, in.inner(), f)
		if s.Else != nil {
			r.statement(s.Else, in, f)
		}
	case *ast.ForStmt:
		in := scope.inner()
		r.simple(s.Init, in)
		r.literals(s.Cond, in)
		r.literals(s.Post, in)
		r.loop(s.Pos(), s.Body, in, f)
	case *ast.RangeStmt:
		in := scope.inner()
		r.literals(s.X, scope)
		if s.Tok == token.DEFINE {
			for _, x := range []ast.Expr{s.Key, s.Value} {
				if id, ok := x.(*ast.Ident); ok {
					in.add(id)
				}
			}
		}
		r.loop(s.Pos(), s.Body, in, f)
	case *ast.SwitchStmt:
		in := scope.inner()
		r.simple(s.Init, in)
		r.literals(s.Tag, in)
		r.clauses(s.Body, in, f)
	case *ast.TypeSwitchStmt:
		in := scope.inner()
		r.simple(s.Init, in)
		if a, ok := s.Assign.(*ast.AssignStmt); ok {
			in.add(a.Lhs[0].(*ast.Ident))
		}
		r.clauses(s.Body, in, f)
	case *ast.SelectStmt:
		r.clauses(s.Body, scope, f)
	case *ast.ReturnStmt:
		r.returned(s, f) // first: it goes around what is in the values
		r.literals(s, scope)
	case *ast.ExprStmt:
		if c, ok := s.X.(*ast.CallExpr); ok {
			if name := r.text(c.Fun); name == "os.Exit" || strings.HasPrefix(name, "log.Fatal") {
				r.put(s.Pos(), "kkF.exit(); ")
			}
		}
		r.literals(s, scope)
	default:
		r.literals(s, scope)
	}
}

func (r *goRecorder) simple(s ast.Stmt, scope *goScope) {
	if s == nil {
		return
	}
	r.literals(s, scope)
	if a, ok := s.(*ast.AssignStmt); ok {
		r.assigned(a, scope)
	}
}

func (r *goRecorder) assigned(a *ast.AssignStmt, scope *goScope) {
	if a.Tok == token.DEFINE {
		for _, x := range a.Lhs {
			if id, ok := x.(*ast.Ident); ok {
				scope.add(id)
			}
		}
	}
}

func (r *goRecorder) clauses(body *ast.BlockStmt, scope *goScope, f *goBody) {
	for _, s := range body.List {
		in := scope.inner()
		switch c := s.(type) {
		case *ast.CaseClause:
			for _, x := range c.List {
				r.literals(x, scope)
			}
			r.block(c.Body, in, f)
		case *ast.CommClause:
			r.simple(c.Comm, in)
			r.block(c.Body, in, f)
		}
	}
}

// return E becomes return kkR[T](E): worked out once, noted, and passed on.
func (r *goRecorder) returned(s *ast.ReturnStmt, f *goBody) {
	if len(s.Results) == 0 {
		r.put(s.Pos(), "kkF.ret(nil); ")
		return
	}
	names, values, params := []string{}, []string{}, []string{}
	for i, t := range f.results {
		n := "kk" + strconv.Itoa(i)
		names = append(names, n)
		values = append(values, n)
		params = append(params, n+" "+t)
	}
	r.put(s.Results[0].Pos(), fmt.Sprintf("func(%s) (%s) { kkValues(kkF, %s); return %s }(", strings.Join(params, ", "), strings.Join(f.results, ", "), strings.Join(values, ", "), strings.Join(names, ", ")))
	r.put(s.Results[len(s.Results)-1].End(), ")")
}

// literals handles the func literals in an expression or a simple statement,
// and the calls that print.
func (r *goRecorder) literals(n ast.Node, scope *goScope) {
	if n == nil {
		return
	}
	ast.Inspect(n, func(x ast.Node) bool {
		switch x := x.(type) {
		case *ast.FuncLit:
			used := map[string]bool{}
			ast.Inspect(x.Body, func(y ast.Node) bool {
				if id, ok := y.(*ast.Ident); ok {
					used[id.Name] = true
				}
				return true
			})
			around := *scope
			around.outer = true
			r.function("関数", x.Type, x.Body, &goScope{parent: &around}, used)
			return false
		case *ast.SelectorExpr:
			id, ok := x.X.(*ast.Ident)
			if ok && r.fmt != "" && id.Name == r.fmt && !scope.has(r.fmt) {
				switch x.Sel.Name {
				case "Print", "Println", "Printf":
					at := r.offset(x.Pos())
					r.insert[at] = append(r.insert[at], "kk"+x.Sel.Name, fmt.Sprintf("\x00skip %d", len(r.text(x))))
				}
			}
		}
		return true
	})
}

func (s *goScope) has(name string) bool {
	for x := s; x != nil; x = x.parent {
		for _, n := range x.names {
			if strings.TrimPrefix(n, "\x00") == name {
				return true
			}
		}
	}
	return false
}
