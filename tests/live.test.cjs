const test=require("node:test"),assert=require("node:assert/strict");const {plan,clean}=require("../web/live.js");
test("the line being written does not decide anything",()=>{
 const a=plan("py","x = 1\ny = ",10),b=plan("py","x = 1\ny = 23",12);
 assert.equal(a.line,1);assert.equal(a.above,"x = 1\n");assert.equal(a.key,b.key);
 assert.notEqual(a.key,plan("py","x = 2\ny = ",10).key);
 assert.equal(plan("py","x = 1",5),null);assert.equal(plan("py","\n\n",2),null);
 const c="int main(void) {\n  int a;\n  a\n}\n";
 assert.equal(plan("c",c,c.indexOf("a\n}")).key,plan("c",c.replace("  a\n","  a = 3;\n"),c.indexOf("a\n}")).key);
});
test("the output shows only what the program said",()=>{
 assert.equal(clean("▶ 変数を見る a.py\n▶ はい\nこんにちは\n✓ 完了\n"),"こんにちは\n");
 assert.equal(clean("▶ java x\nabc■ 停止しました\n"),"abc");
});
