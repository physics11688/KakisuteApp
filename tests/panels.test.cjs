"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const V=require("../web/variables.js"),F=require("../web/files.js");
const steps=V.parse(['{"kind":"start","line":0,"next":1,"frames":[["",[]]]}','{"kind":"line","line":1,"next":2,"frames":[["",[["a","1","int"]]]]}','{"kind":"call","line":2,"next":5,"frames":[["",[["a","1","int"]]],["f",[["a","9","int"]]]]}','{"kind":"return","line":6,"next":0,"value":"10","frames":[["",[["a","1","int"]]],["f",[["a","10","int"]]]]}','{"kind":"limit"}','{"kind":"li'].join("\n"));
test("the record becomes sentences and changes",()=>{
 assert.equal(steps.length,5);assert.deepEqual(steps[4].frames,steps[3].frames);
 assert.equal(V.sentence(steps[1]),"1行目を実行しました。　次は2行目です。");assert.equal(V.sentence(steps[2]),"2行目で f を呼びました。　次は5行目です。");assert.equal(V.sentence(steps[3]),"f が終わり、10 を返しました。（6行目）");assert.match(V.sentence(steps[4]),/記録していません/);
 assert.deepEqual(V.compare(steps[1],steps[0])[0].rows,[{name:"a",value:"1",type:"int",before:undefined,state:"new"}]);
 const inside=V.compare(steps[3],steps[2]);assert.equal(inside[0].name,"プログラム全体");assert.equal(inside[0].rows[0].state,"");assert.equal(inside[1].rows[0].state,"changed");assert.equal(inside[1].rows[0].before,"9");
});
test("file names",()=>{
 assert.equal(F.suggest("java","public class Hello {}"),"Hello.java");assert.equal(F.suggest("py",""),"program.py");assert.equal(F.suggest("uno",""),"main.py");assert.equal(F.suggest("c","","kadai.c"),"kadai.c");
 assert.equal(F.clean(" 課題1 ","py"),"課題1.py");assert.equal(F.clean("a/b:c.c","c"),"a_b_c.c");assert.equal(F.clean("  ","c"),"");
});
