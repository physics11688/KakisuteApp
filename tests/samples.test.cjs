"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const samples=require("../web/samples.js"),engine=require("../web/completion.js");
test("samples fit on the board and import what they use",()=>{
 assert.ok(samples.length>=7);
 for(const {name,code} of samples){
  assert.ok(Buffer.byteLength(code)<=2047,name);
  const lines=code.split("\n");
  assert.ok(lines.filter(l=>l.trim()&&!l.trim().startsWith("#")).length<=96,name);
  for(const [i,l] of lines.entries()){
   assert.ok(Buffer.byteLength(l)<=191,name);
   assert.equal(engine.findMistake("uno",code,i+1,"unknown name")?.imports,undefined,name+" "+l);
  }
 }
});
