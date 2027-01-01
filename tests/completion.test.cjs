"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const {complete,signature}=require("../web/completion.js");
const choices=(lang,code,force=false)=>complete(lang,code,code.length,[],force)?.rows??[];
test("C standard functions, header and signature",()=>{
 const r=choices("c","int main(){\n    pri").find(x=>x.name==="printf"&&x.call);
 assert.equal(r.detail,"stdio.h");assert.equal(r.call,true);
 const s='printf("%d, %d", foo(1, 2), ';
 assert.equal(signature("c",s,s.length).arg,2);
});
test("Python module and alias members",()=>{
 assert.ok(choices("py","import math\nmath.").some(x=>x.name==="sqrt"));
 assert.ok(choices("py","import math as m\nm.sq").some(x=>x.name==="sqrt"));
 assert.ok(choices("py","from math import sqrt as root\nro").some(x=>x.name==="root"));
 assert.ok(choices("py","values = []\nvalues.ap").some(x=>x.name==="append"));
});
test("Java members and variable types",()=>{
 assert.ok(choices("java","System.out.pr").some(x=>x.name==="println"));
 assert.ok(choices("java","Scanner sc = new Scanner(System.in);\nsc.next").some(x=>x.name==="nextInt"));
 assert.ok(choices("java","String s = \"abc\";\ns.len").some(x=>x.name==="length"));
});
test("local identifiers and function signatures",()=>{
 assert.ok(choices("py","def greet(name):\n    pass\ngre").some(x=>x.signature==="greet(name)"));
 assert.ok(choices("c","int counter = 0;\ncou").some(x=>x.name==="counter"));
 const s="def f(a,b):\n    pass\nf(1, ";
 assert.equal(signature("py",s,s.length).signature,"f(a,b)");
 assert.equal(signature("py",s,s.length).arg,1);
});
test("no suggestions in comments and strings",()=>{
 for(const [lang,s] of [["py","# pri"],["py",'print("pri'],["py","'''pri"],["c","// pri"],["c","/* pri"],["java",'String s = "pri']]){
  assert.equal(complete(lang,s,s.length,[],true),null);
 }
});
test("replace whole identifier and preserve UTF-16 indices",()=>{
 const s="日本語 = 1\nprint";const r=complete("py",s,s.length-2);
 assert.equal(r.start,s.indexOf("print"));assert.equal(r.end,s.length);
 assert.ok(r.rows.some(x=>x.name==="print"));
});
test("unknown module never crashes",()=>{
 assert.doesNotThrow(()=>choices("py","from constructor import foo\nfo",true));
 assert.deepEqual(choices("py","unknown."),[]);
});

test("hover documentation and safe C header insertion",()=>{
 const {lookup,missingHeader}=require("../web/completion.js");
 const s="printf(\"hello\");";
 assert.equal(lookup("c",s,2).detail,"stdio.h");
 assert.equal(lookup("c",'puts("printf");',8),null);
 assert.deepEqual(missingHeader(s,"stdio.h"),{offset:0,text:"#include <stdio.h>\n"});
 assert.equal(missingHeader("#include <stdio.h>\n"+s,"stdio.h"),null);
 assert.equal(missingHeader("/*\n#include <stdio.h>\n*/\n"+s,"stdio.h").offset,0);
 assert.equal(missingHeader("#if 0\n#include <stdio.h>\n#endif\n"+s,"stdio.h").offset,0);
 const h="#include <stdlib.h>\n";
 assert.equal(missingHeader(h+s,"stdio.h").offset,h.length);
});

test("Go completion, import aliases and local function results",()=>{
 const {lookup,missingGoImport}=require("../web/completion.js");
 assert.ok(choices("go","package main\nfunc main(){fmt.Pr").some(x=>x.name==="Println"));
 assert.ok(choices("go","import m \"math\"\nm.Sq").some(x=>x.name==="Sqrt"));
 assert.ok(choices("go","import (\n m \"math\"\n)\nm.Sq").some(x=>x.name==="Sqrt"));
 assert.ok(choices("go","func add(a,b int) int {return a+b}\nad").some(x=>x.signature==="add(a,b int) int"));
 assert.ok(choices("go","func main(){app").some(x=>x.name==="append"));
 const call="fmt.Printf(";
 assert.equal(signature("go",call,call.length).arg,0);
 assert.match(lookup("go","fmt.Println()",6).description,/表示/);
 const raw="s := "+String.fromCharCode(96)+"hello\nfmt.Pr";
 assert.equal(complete("go",raw,raw.length,[],true),null);
 const code="package main\n\nfunc main(){}";
 const addition=missingGoImport(code,"fmt");
 assert.equal(addition.offset,"package main".length);
 assert.equal(addition.text,'\n\nimport "fmt"');
 assert.equal(missingGoImport('package main\nimport "fmt"\n',"fmt"),null);
 assert.equal(missingGoImport('package main\nimport (\n f "fmt"\n)\n',"fmt"),null);
});

test("newline preserves indentation and ignores strings/comments",()=>{
 const {newlineEdit}=require("../web/completion.js");
 for(const [lang,before,after,insert,tail] of [
  ["py","if x: # comment","","\n    ",""],
  ["py","    print('日本語')","","\n    ",""],
  ["py","    # if x:","","\n    ",""],
  ["py","x = ':'","","\n",""],
  ["py","if x: print('a')","","\n",""],
  ["c","    if (x) {","}","\n        ","\n    }"],
  ["java","    if (x) { // note","","\n        ",""],
  ["go","\tif x {","}","\n\t\t","\n\t}"],
 ]){
  const code=before+after,e=newlineEdit(lang,code,before.length);
  assert.equal(code.slice(0,e.start)+e.text+code.slice(e.end),before+insert+tail,code);
  assert.equal(e.start+e.caret,before.length+insert.length,code);
 }
});

test("context-aware delimiter pairing",()=>{
 const {pairEdit}=require("../web/completion.js");
 const apply=(lang,s,a,b,key)=>{
  const e=pairEdit(lang,s,a,b,key);
  if(!e)return null;
  if(e.move!==undefined)return [s,e.move];
  return [s.slice(0,e.start)+e.text+s.slice(e.end),e.start+e.caret];
 };
 assert.deepEqual(apply("py","print",5,5,"("),["print()",6]);
 assert.deepEqual(apply("py","print()",5,5,"("),["print()",6]);
 assert.deepEqual(apply("py","print()",6,6,")"),["print()",7]);
 assert.deepEqual(apply("py","print()",6,6,"("),["print(())",7]);
 assert.equal(apply("py",'print("abc',10,10,"'"),null);
 assert.equal(apply("py","# comment",9,9,"("),null);
 assert.equal(apply("py",'x = "a\\',7,7,'"'),null);
 assert.deepEqual(apply("py",'x = ""',5,5,'"'),['x = ""',6]);
 assert.deepEqual(apply("py",'x = ""',5,5,"Backspace"),["x = ",4]);
 assert.equal(apply("py",'x = "()"',6,6,"Backspace"),null);
 assert.deepEqual(apply("java","日本語",0,3,'"'),['"日本語"',5]);
 assert.deepEqual(pairEdit("java","日本語",0,3,'"').selection,[1,4]);
 assert.equal(apply("c","// comment",10,10,"{"),null);
 assert.equal(apply("go","x",0,0,"("),null);
});
