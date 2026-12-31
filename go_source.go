//go:build !unoos

package main

import (
 "errors"
 "go/format"
 "go/parser"
 "go/token"
 "strconv"
 "strings"
)

func checkGoImports(code string) error {
 // Reject relative imports, which could unintentionally read arbitrary sources.
 f,e:=parser.ParseFile(token.NewFileSet(),"scratch.go",code,parser.ImportsOnly)
 if e!=nil{return nil} // The real compiler will report syntax errors.
 if f.Name.Name!="main"{return errors.New("実行するGoコードは package main から始めてください")}
 for _,spec:=range f.Imports {
  p,e:=strconv.Unquote(spec.Path.Value)
  if e==nil&&(strings.HasPrefix(p,".")||strings.HasPrefix(p,"/")||p=="C"){
   return errors.New("相対パスのimportやcgoは、この単一ファイル環境では使用できません")
  }
 }
 return nil
}
func formatGo(code string)(formatResult,error){
 b,e:=format.Source([]byte(code));if e!=nil{return formatResult{},e}
 return formatResult{string(b),"gofmt"},nil
}
