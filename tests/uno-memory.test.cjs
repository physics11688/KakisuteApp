const test=require("node:test"),assert=require("node:assert/strict"),vm=require("node:vm");
const code=require("node:fs").readFileSync(require("node:path").join(__dirname,"../web/app.js"),"utf8");
const format=vm.runInNewContext("("+code.slice(code.indexOf("function memoryReport("),code.indexOf('$("vmMemory").onclick')).trim()+")");
const report="VM pools (last run; not total RAM)\nStrings B: 24/2048 (peak 42)\nBytes arena B: 0/1152 (peak 0)\nCollection cells: 32/64 (peak 40)";
test("Japanese UNO report, LF/CRLF and sampled gap",()=>{
 for(const sep of ["\n","\r\n"]){
  const s=format(report.replaceAll("\n",sep)+"\nMinimum sampled stack/heap gap B: 6184\n>>> ");
  assert.match(s,/文字列.*24\/2048 B/);assert.match(s,/■■■■■□□□□□.*32\/64/);
  assert.match(s,/最小値.*6184 B/);assert.ok(s.endsWith(">>> "));
 }
});
test("incomplete or invalid reports stay readable",()=>{
 for(const s of [report.slice(0,-2),report.replace("32/64","32/0"),report.replace("24/2048","45/2048"),"hello"])assert.equal(format(s),s);
});
