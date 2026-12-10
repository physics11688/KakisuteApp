package main

import (
 "strings"
 "testing"
)

func TestQuickGoDiagnostics(t *testing.T){
 cases:=[]struct{code,want string}{
 {"package main\nfunc main(){ x:=1 }","declared and not used"},
 {"package main\nfunc main(){ println(missing) }","undefined"},
 {"package main\nfunc main(){ var x int = \"str\"; println(x) }","cannot use"},
 {"package main\nfunc main(){","expected"},
 {"package demo\n","package main"},
 {"package main\nimport \"C\"\n","cgo"},
 }
 for _,c:=range cases{
  d:=quickGoCheck(c.code);found:=false
  for _,v:=range d{if strings.Contains(v.Message,c.want){found=true}}
  if !found{t.Fatalf("%q: %+v",c.code,d)}
 }
 if d:=quickGoCheck(goTemplate);len(d)!=0{t.Fatal(d)}
 if d:=quickGoCheck("package main\nfunc main(){println(1)}");len(d)!=0{t.Fatal(d)}
}
func BenchmarkQuickGoCheck(b *testing.B){
 code:="package main\nfunc main(){\n"+strings.Repeat("println(123)\n",100)+"}\n"
 b.ReportAllocs()
 for i:=0;i<b.N;i++{quickGoCheck(code)}
}
