"use strict";
// Messages recorded from python3, javac, java and go for typical beginner
// mistakes. "fixed" was checked with the same tools.
const test=require("node:test"),assert=require("node:assert/strict");
const engine=require("../web/completion.js"),{detail}=require("../web/error-details.js"),school=require("../web/error-school.js"),{runtimeHints}=require("../web/error-help.js");
const cases=require("./beginner-errors.json");
test("every recorded beginner mistake is explained, and fixed where one line decides",()=>{
 assert.ok(cases.length>200&&cases.filter(x=>x.fixed).length>130);
 for(const c of cases){
  const d=detail({message:c.message,line:c.line,code:c.code,lang:c.lang},engine);
  assert.ok(d.what&&d.steps.length,c.message);assert.equal(d.what,c.what,c.message);assert.equal(d.fix?.code??null,c.fixed,c.message+"\n"+c.code);
  if(d.fix)assert.ok(d.fix.label&&!/undefined|null →/.test(d.fix.label),d.fix.label);
 }
});
test("wording stays simple",()=>{
 for(const list of Object.values(school.lists))for(const row of list){
  const text=typeof row[1]==="function"?"":row[1];
  assert.ok(text.length<60,text);assert.doesNotMatch(text,/シグネチャ|イテラブル|インスタンス|オペランド|構文エラー|スコープ|トークン/);
 }
});
test("run-time errors point at the learner's own line",()=>{
 const py=runtimeHints('Traceback (most recent call last):\n  File "/tmp/kakisute-1/Kakisute_code.py", line 2, in <module>\n    print(random.randint(5, 1))\n  File "/usr/lib/python3.11/random.py", line 362, in randint\n    return 1\nValueError: empty range in randrange(5, 2)',"exit status 1","py");
 assert.equal(py[0].line,2);assert.match(py[0].jp,/範囲が逆/);
 const win=runtimeHints('  File "C:\\Users\\a\\AppData\\Local\\Temp\\kakisute-1\\Kakisute_code.py", line 3, in <module>\n  File "C:\\Python312\\Lib\\random.py", line 362, in randint\nValueError: empty range for randrange() (5, 2, -3)',"","py");assert.equal(win[0].line,3);
 assert.equal(runtimeHints('Exception in thread "main" java.lang.NumberFormatException: For input string: "abc"\n\tat java.base/java.lang.Integer.parseInt(Integer.java:652)\n\tat Main.f(Main.java:7)\n\tat Main.main(Main.java:3)',"","java")[0].line,7);
 assert.equal(runtimeHints("panic: runtime error: integer divide by zero\n\ngoroutine 1 [running]:\nmain.main()\n\t/tmp/kakisute-1/Kakisute_code.go:8 +0x9\nexit status 2","exit status 2","go")[0].line,8);
 const order=runtimeHints('./Kakisute_code.go:3:8: "fmt" imported and not used\n./Kakisute_code.go:6:2: declared and not used: x',"exit status 1","go");assert.match(order[0].original,/declared/);
});
test("fixes leave strings and comments alone",()=>{
 const fix=(lang,message,code,line=1)=>detail({message,code,line,lang},engine).fix?.code;
 assert.equal(fix("py","invalid character '（' (U+FF08)","print（“すごい！”）  # メモ（）"),"print(\"すごい！\")  # メモ（）");
 assert.equal(fix("java","';' expected","int x = 1 // 1つ目"),"int x = 1; // 1つ目");
 assert.equal(fix("py","TypeError: can only concatenate str (not \"int\") to str","n = input()\nprint(n + 1)",2),"n = int(input())\nprint(n + 1)");
 assert.equal(fix("go","undefined: strings","package main\n\nimport \"fmt\"\n\nfunc main() {\n\tfmt.Println(strings.ToUpper(\"a\"))\n}",6).includes('import "strings"'),true);
});
test("the board tab shares the explanations of the PC's Python",()=>{
 const d=detail({message:"unterminated string literal (detected at line 1)",line:1,code:"print(\"a)",lang:"uno"},engine);assert.match(d.what,/文字列/);assert.equal(d.fix.code,"print(\"a\")");
});
test("hard words are explained, at most two at a time",()=>{
 const d=detail({message:"'return' outside function",line:1,code:"return 1",lang:"py"},engine);assert.ok(d.words.length&&d.words.length<=2);assert.ok(d.words.some(x=>x.word==="return"));
});
