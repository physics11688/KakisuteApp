package main

import (
 "context"
 "os/exec"
 "strings"
 "testing"
)

func TestParseDiagnostics(t *testing.T) {
 d:=parseDiagnostics("Kakisute_code.c:4:9: error: undeclared identifier\nKakisute_code.c:5:2: warning: unused variable\n","Kakisute_code.c")
 if len(d)!=2||d[0].Line!=4||d[0].Column!=9||d[0].Severity!="error"||d[1].Severity!="warning"{t.Fatalf("%+v",d)}
}
func TestIndentBraces(t *testing.T){
 code:="int main(void) {\nprintf(\"{\");\nif (1) {\nreturn 0;\n}\n}\n"
 want:="int main(void) {\n    printf(\"{\");\n    if (1) {\n        return 0;\n    }\n}\n"
 if got:=indentBraces(code);got!=want{t.Fatalf("%q",got)}
}
func TestPythonChecker(t *testing.T){
 if _,_,e:=pythonCommand();e!=nil{t.Skip("Python not installed")}
 d,e:=checkCode(context.Background(),"py","def f(x):\n    return x + missing\nprint(f(1))\n")
 if e!=nil||len(d)!=1||d[0].Line!=2||!strings.Contains(d[0].Message,"missing"){t.Fatalf("%+v %v",d,e)}
 d,e=checkCode(context.Background(),"py","if True\n    pass\n")
 if e!=nil||len(d)==0||d[0].Severity!="error"{t.Fatalf("%+v %v",d,e)}
 d,e=checkCode(context.Background(),"py","日本語 = 3\nprint(日本語)\n")
 if e!=nil||len(d)!=0{t.Fatalf("%+v %v",d,e)}
}
func TestCChecker(t *testing.T){
 if _,e:=exec.LookPath("gcc");e!=nil{if _,e=exec.LookPath("clang");e!=nil{t.Skip("compiler not installed")}}
 d,e:=checkBoardCode(context.Background(),"c","","gcc","int main(void){ return missing; }\n")
 if e!=nil||len(d)==0||d[0].Severity!="error"{t.Fatalf("%+v %v",d,e)}
}
func TestJavaChecker(t *testing.T){
 if _,e:=exec.LookPath("javac");e!=nil{t.Skip("javac not installed")}
 d,e:=checkCode(context.Background(),"java","public class Scratch { public static void main(String[] args){ System.out.println(missing); }}\n")
 if e!=nil||len(d)==0||d[0].Severity!="error"{t.Fatalf("%+v %v",d,e)}
}

func TestPythonWarning(t *testing.T){
 if _,_,e:=pythonCommand();e!=nil{t.Skip("Python not installed")}
 d,e:=checkCode(context.Background(),"py","if 1 is 2:\n    pass\n")
 if e!=nil{t.Fatal(e)}
 for _,x:=range d{if x.Severity=="warning"&&strings.Contains(x.Message,"SyntaxWarning"){return}}
 t.Fatalf("expected SyntaxWarning: %+v",d)
}
