"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const samples=require("../web/samples.js"),engine=require("../web/completion.js");
test("samples fit on the board and import what they use",()=>{
 assert.ok(samples.length>=29);assert.equal(new Set(samples.map(x=>x.name)).size,samples.length);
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
test("every sample has a place in the menu",()=>{
 const boards=require("../web/boards.js");
 for(const list of [samples,...Object.keys(boards.boards).filter(x=>x!=="uno").map(boards.samples)]){
  assert.ok(list.length>=25);
  for(const {name} of list){const g=globalThis.KakisuteSampleGroup(name);assert.ok(globalThis.KakisuteSampleGroups.includes(g)&&g!=="その他",name)}
 }
 assert.equal(globalThis.KakisuteSampleGroup("スマホでLED（Wi-Fi）"),"Wi-Fi");assert.equal(globalThis.KakisuteSampleGroup("カウントダウンタイマー"),"作品・ゲーム");
});
