"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const {History,state,diff,apply}=require("../web/history.js");
test("ordinary typing is grouped; undo and redo restore caret",()=>{
 const h=new History(state(""));
 h.record(state("a"),state(""),"insertText",100);
 h.record(state("ab"),state("a"),"insertText",200);
 h.record(state("abc"),state("ab"),"insertText",300);
 assert.equal(h.past.length,1);
 assert.deepEqual(h.undo(),state(""));
 assert.deepEqual(h.redo(),state("abc"));
});
test("separate commands and new edits after undo discard redo",()=>{
 const h=new History(state("x"));
 h.record(state("x()",2),state("x"),"command");
 h.record(state("x(1)",3),state("x()",2),"insertText",100);
 assert.deepEqual(h.undo(),state("x()",2));
 assert.deepEqual(h.undo(),state("x"));
 assert.deepEqual(h.redo(),state("x()",2));
 h.record(state("x(2)",3),state("x()",2),"insertText",200);
 assert.equal(h.canRedo,false);
});
test("selection replacement and Japanese IME",()=>{
 const before=state("hello",1,4,"backward"),after=state("h日本語o",4);
 const h=new History(before);
 h.record(after,before,"composition");
 assert.deepEqual(h.undo(),before);
 assert.deepEqual(h.redo(),after);
});
test("completion and include can be represented by a single command",()=>{
 const before=state("int main(){ prin }",16);
 const after=state("#include <stdio.h>\nint main(){ printf() }",39);
 const h=new History(before);
 h.record(after,before,"command");
 assert.deepEqual(h.undo(),before);
 assert.deepEqual(h.redo(),after);
});
test("deletion grouping, movement breaks grouping",()=>{
 const h=new History(state("abc"));
 h.record(state("ab"),state("abc"),"deleteContentBackward",100);
 h.record(state("a"),state("ab"),"deleteContentBackward",200);
 assert.equal(h.undo().text,"abc");
 h.redo();h.breakGroup();
 h.record(state(""),state("a"),"deleteContentBackward",300);
 assert.equal(h.undo().text,"a");
});
test("bounded history stores changes rather than entire document",()=>{
 const text="a".repeat(50000);
 const h=new History(state(text),3,200);
 for(let i=0;i<10;i++)h.record(state(text+"x".repeat(i+1)),h.current,"command");
 assert.equal(h.past.length,3);
 assert.ok(h.units<=200);
 assert.equal(h.undo().text.length,50009);
 const large=new History(state(""),150,40);
 large.record(state("x".repeat(100)),large.current,"command");
 assert.equal(large.canUndo,false);
 assert.equal(large.current.text.length,100);
});
test("unicode and multi-region diff round trips",()=>{
 const before=state("α😀\n旧"),after=state("新α😺\n旧\n");
 const e=diff(before,after);
 assert.deepEqual(apply(before.text,e,false),after);
 assert.deepEqual(apply(after.text,e,true),before);
});

test("clear is an atomic reversible edit, even when larger than the history budget",()=>{
 const before=state("日本語😀\n"+"a".repeat(1000),1,4,"backward"),after=state("print(1)\n");
 const h=new History(before,150,40);
 h.record(after,before,"clear");
 assert.equal(h.canUndo,true);
 assert.deepEqual(h.undo(),before);
 assert.deepEqual(h.redo(),after);
 h.record(after,after,"clear");
 assert.deepEqual(h.undo(),before);
});
