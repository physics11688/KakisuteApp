package main

import (
 "reflect"
 "testing"
 "strings"
)
func TestSplitArgs(t *testing.T){
 got,e:=splitArgs(`one "two words" '' C:\Users\test`)
 want:=[]string{"one","two words","",`C:\Users\test`}
 if e!=nil||!reflect.DeepEqual(got,want){t.Fatalf("%q %v",got,e)}
 if _,e=splitArgs(`"bad`);e==nil{t.Fatal("missing quote error")}
}
func TestStepCode(t *testing.T){
 c:="#include <stdio.h>\nint main(){\n  puts(\"}\"); /* { */\n  puts(\"later\");\n}\n"
 got,e:=stepCode("c",c,3)
 if e!=nil||strings.Contains(got,"later")||!strings.Contains(got,"return 0;"){t.Fatalf("%s %v",got,e)}
 if _,e=stepCode("c","int main(){\nif(1){\nputs(\"a\");\n}\n}",3);e!=nil{t.Fatal("incomplete block",e)}
}
func TestDetect(t *testing.T){
 if detect("int main(){}","","py")!="c"{t.Fatal("C detection")}
 if detect("","a.java","py")!="java"{t.Fatal("extension")}
 if javaName("/* public class Wrong {} */ public final class 正解 {}")!="正解"{t.Fatal("Java name")}
}
func TestOutputLimit(t *testing.T){
 j:=&job{};j.Write([]byte(strings.Repeat("a",outputLimit+100)));j.Write([]byte("END"))
 s,_:=j.snapshot();if len(s)!=outputLimit||!strings.HasSuffix(s,"END"){t.Fatal("output limit")}
}
