"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const {boards,fits,dataset,samples}=require("../web/boards.js"),engine=require("../web/completion.js"),details=require("../web/error-details.js");
const uno=dataset("uno"),micro=Object.keys(boards).filter(id=>id!=="uno");
test.afterEach(()=>{engine.setBoard(uno);details.setMicropython(false)});
const names=(code)=>{const at=code.indexOf("|");return (engine.complete("uno",code.replace("|",""),at,[],false)?.rows??[]).map(x=>x.name)};
test("the same boards as the program that talks to them",()=>{
 const go=fs.readFileSync(path.join(__dirname,"../boards.go"),"utf8");
 for(const [id,b] of Object.entries(boards)){
  const line=go.split(/\r?\n/).find(x=>x.includes('{id: "'+id+'"'));
  assert.ok(line?.includes('"'+b.name+'"'),id);assert.equal(line.includes("radio: true"),b.radio,id);
  assert.ok(line.includes("{"+b.ports.map(x=>'"'+x+'"').join(", ")+"}"),id);
 }
 assert.ok(fits("esp32-s3","uart")&&fits("esp32-s3","usb")&&!fits("esp32","usb")&&!fits("pico","wifi")&&fits("uno","usb"));
});
test("samples use what the board has and import what they use",()=>{
 for(const id of micro){
  engine.setBoard(dataset(id));
  const list=samples(id),b=boards[id];
  assert.ok(list.length>=12);assert.ok(list.some(x=>x.name.includes("asyncio"))&&list.some(x=>x.name.includes("スレッド")));
  assert.equal(list.some(x=>x.name.includes("Wi-Fi")),b.radio);
  for(const {name,code} of list){
   for(const m of code.matchAll(/\b(?:Pin|Servo|dht11|play|distance)\((\d+)/g))assert.ok(b.pins.includes(Number(m[1]))||m[1]===b.ledPin,id+" "+name+" "+m[0]);
   for(const [i,l] of code.split("\n").entries()){assert.ok(Buffer.byteLength(l)<=500);assert.equal(engine.findMistake("uno",code,i+1,"name isn't defined")?.imports,undefined,id+" "+name+" "+l)}
  }
  const used=Object.values(b.use);assert.equal(new Set(used).size,used.length);assert.ok(used.every(x=>b.pins.includes(x)&&!b.inputOnly?.includes(x)),id);
 }
 assert.equal(samples("uno"),null);
});
test("completion follows the board",()=>{
 assert.ok(!names("import a|").includes("asyncio"));
 engine.setBoard(dataset("pico-w"));
 assert.ok(names("import a|").includes("asyncio"));
 assert.ok(names("import asyncio\nasyncio.ga|").includes("gather"));
 assert.deepEqual(names("led = Pin(|)").slice(0,2),['"LED"',"0"]);
 assert.equal(names("from machine import Pin, PWM\np = PWM(|)")[0],"Pin(15)");
 assert.ok(names("from machine import Timer\nt = Timer(-1)\nt.|").includes("init"));
 assert.ok(names("f = open('x')\nf.|").includes("readline"));
 assert.ok(names("同時|").includes("asyncio")||names("parallel|").includes("parallel"));
 engine.setBoard(dataset("pico"));
 assert.ok(!names("import w|").includes("wifi"));
 engine.setBoard(uno);
 assert.equal(names("led = Pin(|)")[0],"13");
});
test("every message MicroPython gave has an explanation",()=>{
 details.setMicropython(true);
 for(const line of fs.readFileSync(path.join(__dirname,"micropython-errors.txt"),"utf8").trim().split(/\r?\n/)){
  const d=details.detail({message:line,lang:"uno"});
  assert.ok(d.steps.length,line);assert.ok(!/pip install|scanf/.test(d.steps.join()),line);
 }
 for(const m of ["つながっているのはESP32-S3です。上の「ボード」を選び直してください","書き込みモードのPicoが見つかりません。BOOTSELボタンを","Raspberry Pi Pico が見つかりません。USBケーブル"])assert.ok(details.detail({message:m,lang:"uno"}).steps.length,m);
 // Good Python there, though not on an UNO.
 assert.deepEqual(details.detail({message:"x",line:1,lang:"uno",code:'print(f"{x}", end="")'}).causes,[]);
 details.setMicropython(false);
 assert.ok(details.detail({message:"x",line:1,lang:"uno",code:'print(f"{x}", end="")'}).causes.length);
});
test("an undefined name can be imported with one press",()=>{
 engine.setBoard(dataset("esp32"));details.setMicropython(true);
 const d=details.detail({message:"NameError: name 'asyncio' isn't defined",line:1,lang:"uno",code:"asyncio.run(main())"},engine);
 assert.match(d.fix.code,/^import asyncio\n/);
});
