"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const {encode,decode,find,empty}=require("../web/drawing.js");
test("a picture survives the way into the program and back",()=>{
 const dots=empty();dots[0]=dots[11]=dots[12+3]=dots[95]=true;
 assert.equal(encode(dots),"801 100 000 000 000 000 000 001");assert.deepEqual(decode(encode(dots)),dots);
 assert.equal(decode("80"),null);assert.equal(decode("g".repeat(24)),null);
});
test("the picture on the caret's line is found",()=>{
 const text="801 100 000 000 000 000 000 001",code=`a = 1\nmatrix.image("${text}")\nb = "000"`;
 const hit=find(code,8);assert.equal(code.slice(hit.start,hit.end),text);assert.ok(hit.dots[0]);
 assert.equal(find(code,0),null);assert.equal(find(code,code.length),null);
});
