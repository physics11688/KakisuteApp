//go:build !unoos

package main

import (
 "go/ast"
 "go/parser"
 "go/scanner"
 "go/token"
 "go/types"
 "strconv"
 "strings"
)

// Quick diagnostics never invoke the toolchain, link a binary, or read files.
// With imports we intentionally leave type checking to the detailed check;
// guessing imported package signatures would produce misleading errors.
func quickGoCheck(code string) []diagnostic {
 out:=[]diagnostic{}
 fs:=token.NewFileSet()
 add:=func(pos token.Position,msg string){
  if len(out)>=100{return}
  line,col:=pos.Line,pos.Column
  if line<1{line=1};if col<1{col=1}
  out=append(out,diagnostic{Line:line,Column:col,Severity:"error",Message:msg,Unit:"byte"})
 }
 f,err:=parser.ParseFile(fs,"scratch.go",code,parser.AllErrors)
 if err!=nil{
  if list,ok:=err.(scanner.ErrorList);ok{for _,e:=range list{add(e.Pos,e.Msg)}}else{add(token.Position{},err.Error())}
  return out
 }
 if f.Name.Name!="main"{add(fs.Position(f.Name.Pos()),"実行するGoコードは package main から始めてください");return out}
 for _,spec:=range f.Imports{
  p,e:=strconv.Unquote(spec.Path.Value)
  if e==nil&&(strings.HasPrefix(p,".")||strings.HasPrefix(p,"/")||p=="C"){add(fs.Position(spec.Pos()),"相対パスのimportやcgoは、この単一ファイル環境では使用できません")}
 }
 if len(f.Imports)>0{return out}
 cfg:=types.Config{Error:func(err error){
  if e,ok:=err.(types.Error);ok{add(fs.Position(e.Pos),e.Msg)}else{add(token.Position{},err.Error())}
 }}
 _,_=cfg.Check("main",fs,[]*ast.File{f},nil)
 return out
}
