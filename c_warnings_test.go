package main

import (
 "context"
 "os/exec"
 "strings"
 "testing"
)

func TestFilterMainParameterWarnings(t *testing.T) {
 code:="int helper(int argc){return 0;}\nint main(int argc, char *argv[]){int x;return 0;}\n"
 raw:="Kakisute_code.c: In function 'main':\nKakisute_code.c:2:14: warning: unused parameter 'argc' [-Wunused-parameter]\n    2 | int main(int argc, char *argv[]){int x;return 0;}\n      |          ~~~~^~~~\nKakisute_code.c:2:26: warning: unused parameter 'argv' [-Wunused-parameter]\nKakisute_code.c:2:37: warning: unused variable 'x' [-Wunused-variable]\nKakisute_code.c: In function 'helper':\nKakisute_code.c:1:16: warning: unused parameter 'argc' [-Wunused-parameter]\n"
 got:=filterMainParameterWarnings(raw,code,"Kakisute_code.c")
 if strings.Contains(got,"2:14")||strings.Contains(got,"2:26")||strings.Contains(got,"~~~~"){t.Fatal(got)}
 if !strings.Contains(got,"unused variable 'x'")||!strings.Contains(got,"1:16"){t.Fatal(got)}
}
func TestMainUnusedWarningsLive(t *testing.T){
 if _,e:=exec.LookPath(cCompiler());e!=nil{t.Skip("C compiler not installed")}
 code:="int helper(int argc){return 0;}\nint main(int argc, char *argv[]){int x;return 0;}\n"
 d,e:=checkBoardCode(context.Background(),"c","","gcc",code)
 if e!=nil{t.Fatal(e)}
 other,local:=false,false
 for _,v:=range d{
  if v.Line==2&&strings.Contains(v.Message,"unused parameter"){t.Fatalf("main warning not suppressed: %+v",v)}
  if v.Line==1&&strings.Contains(v.Message,"unused parameter"){other=true}
  if v.Line==2&&strings.Contains(v.Message,"unused variable"){local=true}
 }
 if !other||!local{t.Fatalf("other warnings missing: %+v",d)}
}
func TestMainUnusedWarningsRun(t *testing.T){
 if _,e:=exec.LookPath(cCompiler());e!=nil{t.Skip("C compiler not installed")}
 ctx,cancel:=context.WithCancel(context.Background())
 defer cancel()
 j:=&job{cancel:cancel,errorLog:&job{},engine:"gcc"}
 j.run(ctx,"c","int main(int argc, char *argv[]){int x;return 0;}\n",nil,false)
 out,_:=j.snapshot()
 if strings.Contains(out,"unused parameter")||!strings.Contains(out,"unused variable")||!strings.Contains(out,"✓ 完了"){t.Fatal(out)}
}
