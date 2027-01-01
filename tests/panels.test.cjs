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
const T=require("../web/tabs.js");
test("tabs keep their names apart and survive a restart",()=>{
 assert.equal(T.fresh("py",["Program.py","program2.py"]),"program3.py");assert.equal(T.unique("a.b.c",["a.b.c"]),"a.b2.c");
 // Settings from before there were tabs.
 assert.deepEqual(T.unpack("c",undefined,"old"),{at:0,list:[{name:"program.c",text:"old",file:null}]});
 const row={at:1,list:[{name:"a.py",text:"1",file:{handle:{},text:"1"}},{name:"b.py",text:"2",file:{handle:null,text:"1"}},{name:"c.py",text:"3",file:null}]};
 const back=T.unpack("py",JSON.parse(JSON.stringify(T.pack(row))),"");
 assert.equal(back.at,1);assert.deepEqual(back.list.map(t=>t.file&&t.file.text===t.text),[true,false,null]);
});
test("a program brings the tabs it imports",()=>{
 const row=(...texts)=>({at:0,list:texts.map(([name,text])=>({name,text}))});
 const all=row(["program.py","import random, util as u\nfrom shape import area\n"],["util.py","import deep.x"],["shape.py","import program"],["deep.py","import util"],["random.py","x"],["other.py","y"]);
 assert.deepEqual(Object.keys(T.imported(all)).sort(),["deep.py","shape.py","util.py"]);
 assert.deepEqual(T.imported(row(["program.py","# import util\nprint('import util')"],["util.py","x"])),{});
});
