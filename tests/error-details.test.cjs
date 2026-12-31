"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const engine=require("../web/completion.js"),{detail,find}=require("../web/error-details.js"),{explain,runtimeHints}=require("../web/error-help.js");
const on=(message,code,line=1,lang="uno")=>detail({message,code,line,lang},engine);
test("every UnoPython message has an explanation and steps",()=>{
 const list=fs.readFileSync(path.join(__dirname,"unopython-errors.txt"),"utf8").trim().split(/\r?\n/);
 assert.ok(list.length>150);
 for(const message of list){const d=find(message,"uno");assert.ok(d?.what&&d.steps.length,message);assert.equal(explain(message,"uno"),d.what)}
});
test("typing slips are named and can be fixed",()=>{
 let d=on("unknown name","x = 1\nprnit(x)",2);
 assert.equal(d.source,"prnit(x)");assert.match(d.causes[0],/print/);assert.equal(d.fix.code,"x = 1\nprint(x)");
 d=on("unknown attribute","from machine import Pin\nled = Pin(13, Pin.OUT)\nled.togle()",3);
 assert.equal(d.fix.code.split(/\r?\n/)[2],"led.toggle()");
 d=on("unknown attribute","led = Pin(13)\nled.blink()",2);assert.match(d.causes[0],/on、off、toggle/);assert.equal(d.fix,null);
 d=on("unknown name","counter = 0\nprint(countr)",2);assert.match(d.fix.code,/print\(counter\)/);
 d=on("name 'pritn' is not defined","pritn(1)",1,"py");assert.equal(d.fix.code,"print(1)");
 d=on("unknown module","import tiem");assert.equal(d.fix.code,"import time");
});
test("a missing import is recognised",()=>{
 const d=on("unknown name","from machine import Pin\nled = Pin(13)\nsleep_ms(10)",3);
 assert.match(d.causes[0],/import/);assert.equal(d.fix.code,"from machine import Pin\nfrom time import sleep_ms\nled = Pin(13)\nsleep_ms(10)");
});
test("mistakes visible in the line",()=>{
 for(const [code,cause,fixed] of [
  ["if x > 0",/コロン/,"if x > 0:"],["else if x:",/elif/,"elif x:"],["if x = 1:",/==/],["x++",/\+=/],["if a && b:",/and/,"if a and b:"],
  ["x = true",/True/,"x = True"],["print(1",/足りません/],["print(f\"{x}\")",/f文字列/],["print(1, end=\"\")",/名前=値/],["x = lambda a: a",/lambda/],
  ["print（1)",/全角/,"print(1)"],["if x > 0  # メモ",/コロン/,"if x > 0:  # メモ"],["x = input()",/input/]]){
  const d=on("unexpected text after expression",code);
  assert.ok(d.causes.some(c=>cause.test(c)),code+" "+d.causes);if(fixed)assert.equal(d.fix?.code,fixed,code);
 }
});
test("correct lines raise no false suspicion",()=>{
 for(const code of ["if x == 1:","for i in range(3):","d = {\"a\": 1}","print(\"全角（かっこ）と true\")","while a >= b: pass","x -= -1","def f(a):","led.value(1)","s = \"a = b\"","# if x = 1"])
  assert.deepEqual(on("division by zero",code).causes,[],code);
});
test("connection problems, and unknown messages stay harmless",()=>{
 const hints=runtimeHints("","Arduino UNO R4 WiFi が見つかりません。USBケーブル（データ通信対応）を確認してください","uno");
 assert.equal(hints.length,1);assert.match(hints[0].jp,/見つけられません/);assert.ok(detail({message:hints[0].original,lang:"uno"},engine).steps.length>=3);
 assert.deepEqual(detail({message:"something new",line:9,code:"x",lang:"c"},engine),{what:"",steps:[],good:"",source:"",causes:[],fix:null});
});
test("PC messages keep their own explanations",()=>{
 assert.match(explain("IndexError: list index out of range"),/範囲/);
 assert.match(explain("class Foo is public, should be declared in a file named Foo.java"),/ファイル名/);
 for(const m of ["IndexError: list index out of range","error: class, interface, enum, or record expected","SyntaxError: expected 'except' or 'finally' block"]){const d=on(m,"x",1,"py");assert.ok(!/Arduino/.test(d.what+d.steps),m)}
});
