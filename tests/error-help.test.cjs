"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const {explain,runtimeHints}=require("../web/error-help.js");
test("beginner Japanese explanations preserve the relevant name",()=>{
 assert.match(explain("NameError: name 'total' is not defined"),/total.*代入/);
 assert.match(explain("'x' undeclared (first use in this function)"),/x.*宣言/);
 assert.match(explain("expected ';' before 'return'"),/セミコロン/);
 assert.match(explain("expected an indented block"),/字下げ/);
 assert.match(explain("cannot find symbol"),/名前/);
 assert.match(explain("ZeroDivisionError: division by zero"),/0で割る/);
 assert.equal(explain("unknown diagnostic"),"");
});
test("runtime hints keep original text, severity and line number",()=>{
 const err="C:\\tmp\\Kakisute_code.c:5:3: error: expected ';' before 'return'\nC:\\tmp\\Kakisute_code.c:2:3: warning: unused variable 'x'";
 const hints=runtimeHints(err,"exit status 1");
 assert.equal(hints.length,2);
 assert.equal(hints[0].line,5);
 assert.equal(hints[0].original,"expected ';' before 'return'");
 assert.equal(hints[1].severity,"warning");
});
test("Python interactive errors and generic fallback",()=>{
 const hints=runtimeHints('Traceback (most recent call last):\n  File "scratch.py", line 4, in <module>\nNameError: name \'x\' is not defined');
 assert.equal(hints[0].line,4);
 assert.match(hints[0].jp,/x/);
 assert.equal(runtimeHints("","exit status 2").length,1);
 assert.deepEqual(runtimeHints("ordinary output",""),[]);
});

test("warnings are not errors and unknown warnings remain visible",()=>{
 const warnings=runtimeHints("scratch.py:2: SyntaxWarning: \"is\" with a literal. Did you mean \"==\"?\nscratch.c:3:2: warning: suggest parentheses around assignment used as truth value\nwarning: new unknown warning\nNote: Some input files use unchecked or unsafe operations.");
 assert.equal(warnings.length,4);
 assert.ok(warnings.every(x=>x.severity==="warning"));
 assert.match(warnings[0].jp,/==/);
 assert.match(warnings[1].jp,/==/);
 assert.match(warnings[2].jp,/注意/);
 assert.equal(warnings[2].original,"new unknown warning");
 assert.match(explain("conversion from 'double' to 'int' may change value"),/小数部分/);
});

test("Go errors and vet explanations retain English original",()=>{
 assert.match(explain("declared and not used: x"),/コンパイルエラー/);
 assert.match(explain('"fmt" imported and not used'),/import/);
 assert.match(explain("no new variables on left side of :="),/代入/);
 assert.match(explain("fmt.Printf format %d has arg \"x\" of wrong type string"),/書式/);
 const hints=runtimeHints("./Kakisute_code.go:5:2: undefined: x","exit status 1");
 assert.equal(hints[0].line,5);
 assert.equal(hints[0].original,"undefined: x");
 assert.match(hints[0].jp,/x/);
});
