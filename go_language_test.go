package main

import (
 "context"
 "os/exec"
 "strings"
 "testing"
 "time"
)

func TestGoScratchLanguage(t *testing.T){
 if detect(goTemplate,"","py")!="go"||detect("","test.go","c")!="go"{t.Fatal("Go detection")}
 r,e:=formatGo("package main\nfunc main(){println(1)}\n")
 if e!=nil||!strings.Contains(r.Code,"func main() {"){t.Fatalf("%+v %v",r,e)}
 if checkGoImports("package demo\n") == nil {t.Fatal("non-main package accepted")}
 if checkGoImports("package main\nimport \"C\"\n") == nil {t.Fatal("cgo accepted")}
 d:=parseGoDiagnostics("./Kakisute_code.go:5:2: declared and not used: x\n","Kakisute_code.go","error")
 if len(d)!=1||d[0].Line!=5||d[0].Column!=2{t.Fatalf("%+v",d)}
 step,e:=stepCode("go","package main\nfunc main(){\n println(1)\n println(2)\n}\n",3)
 if e!=nil||strings.Contains(step,"println(2)"){t.Fatalf("%s %v",step,e)}
}
func TestGoScratchCompiler(t *testing.T){
 if _,e:=exec.LookPath("go");e!=nil{t.Skip("Go compiler unavailable")}
 ctx,cancel:=context.WithTimeout(context.Background(),90*time.Second);defer cancel()
 d,e:=checkCode(ctx,"go","package main\nfunc main(){x:=1}\n")
 if e!=nil||len(d)==0||!strings.Contains(d[0].Message,"declared and not used"){t.Fatalf("%+v %v",d,e)}
 d,e=checkCode(ctx,"go","package main\nimport \"fmt\"\nfunc main(){fmt.Printf(\"%d\", \"x\")}\n")
 if e!=nil{t.Fatal(e)}
 found:=false
 for _,v:=range d{if v.Severity=="warning"{found=true}}
 if !found{t.Fatalf("expected vet warning: %+v",d)}
 runCtx,runCancel:=context.WithCancel(ctx);defer runCancel()
 j:=&job{cancel:runCancel,errorLog:&job{}}
 j.run(runCtx,"go","package main\nimport \"fmt\"\nfunc main(){fmt.Println(\"こんにちは\")}\n",nil,false)
 out,_:=j.snapshot();if !strings.Contains(out,"こんにちは")||!strings.Contains(out,"✓ 完了"){t.Fatal(out)}
}

func TestUnusedImportComesAfterOtherMistakes(t *testing.T){
 d:=parseGoDiagnostics("./Kakisute_code.go:3:8: \"fmt\" imported and not used\n./Kakisute_code.go:6:2: undefined: x\n","Kakisute_code.go","error")
 if len(d)!=2||d[0].Line!=6||d[1].Line!=3{t.Fatalf("unexpected order: %+v",d)}
}

func TestJavaDiagnosticNamesTheMissingSymbol(t *testing.T){
 out:="Main.java:3: error: cannot find symbol\n        a.length();\n         ^\n  symbol:   method length()\n  location: variable a of type int[]\n1 error\n"
 d:=parseDiagnostics(out,"Main.java")
 if len(d)!=1||d[0].Message!="cannot find symbol: method length() [int[]]"{t.Fatalf("unexpected: %+v",d)}
}
