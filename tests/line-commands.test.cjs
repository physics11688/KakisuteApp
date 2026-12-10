"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const {cutLine,toggleComment}=require("../web/line-commands.js");
const apply=(s,e)=>s.slice(0,e.start)+(e.text||"")+s.slice(e.end);
test("cut entire line, including separator",()=>{
 const s="aaa\nbbb\nccc",e=cutLine(s,5);
 assert.equal(e.clipboard,"bbb\n");assert.equal(apply(s,e),"aaa\nccc");assert.equal(e.caret,4);
 const last=cutLine(s,s.length);assert.equal(last.clipboard,"ccc\n");assert.equal(apply(s,last),"aaa\nbbb");
 assert.equal(apply("one",cutLine("one",0)),"");
 assert.equal(apply("one\n",cutLine("one\n",4)),"one");
 assert.equal(apply("\nnext",cutLine("\nnext",0)),"next");
});
test("comment all four languages and roundtrip indentation",()=>{
 for(const lang of ["py","c","java","go"]){
  const s="    a\n      b\n\n    c";
  const e=toggleComment(s,0,s.length,lang),p=lang==="py"?"#":"//";
  const changed=apply(s,e);
  assert.equal(changed,"    "+p+" a\n    "+p+"   b\n\n    "+p+" c");
  assert.equal(apply(changed,toggleComment(changed,0,changed.length,lang)),s);
 }
});
test("selection ending at next line start excludes that line",()=>{
 const s="a\nb\nc",e=toggleComment(s,0,4,"py","backward");
 assert.equal(apply(s,e),"# a\n# b\nc");
 assert.equal(e.selectionEnd,8);assert.equal(e.direction,"backward");
});
test("single caret stays at corresponding character",()=>{
 const s="    print(1)",e=toggleComment(s,7,7,"py"),changed=apply(s,e);
 assert.equal(changed,"    # print(1)");assert.equal(e.selectionStart,9);
 const undo=toggleComment(changed,9,9,"py");
 assert.equal(apply(changed,undo),s);assert.equal(undo.selectionStart,7);
});
test("mixed comments, empty lines, optional separator",()=>{
 const s="# x\ny",e=toggleComment(s,0,s.length,"py");
 assert.equal(apply(s,e),"# # x\n# y");
 assert.equal(apply("#x",toggleComment("#x",1,1,"py")),"x");
 assert.equal(apply("    ",toggleComment("    ",4,4,"c")),"    // ");
 assert.equal(toggleComment("\n \n",0,3,"go"),null);
});
