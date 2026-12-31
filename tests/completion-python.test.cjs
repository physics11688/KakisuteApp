"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const engine=require("../web/completion.js"),data=require("../web/completion-python.js");
// "|" marks the caret.
function at(code,lang="uno",force=false){const caret=code.indexOf("|");code=code.replace("|","");return {code,caret,result:engine.complete(lang,code,caret,[],force)}}
const names=(...a)=>(at(...a).result?.rows??[]).map(x=>x.name);
function accept(text,pick,lang="uno"){
 const {code,result}=at(text,lang),row=result.rows.find(x=>x.label===pick)||result.rows.find(x=>x.name===pick);
 assert.ok(row,pick+" in "+result.rows.map(x=>x.label||x.name));
 const e=engine.acceptEdit(lang,code,result.start,result.end,row);
 return e.start===e.end?e.text.slice(0,e.start)+"|"+e.text.slice(e.start):e.text.slice(0,e.start)+"«"+e.text.slice(e.start,e.end)+"»"+e.text.slice(e.end);
}
test("a variable offers only what its part can do",()=>{
 const head="from machine import Pin, ADC as Analog\nimport machine\nled = Pin(13, Pin.OUT)\n";
 assert.deepEqual(names(head+"led.|"),["on","off","toggle","value","irq"]);
 assert.deepEqual(names(head+"s = Analog(14)\ns.|"),["read_u16"]);
 assert.deepEqual(names(head+"m = machine.Servo(9)\nx = m\nx.|")[0],"write");
 assert.deepEqual(names(head+"Pin.O|"),["OUT"]);
 assert.ok(names("import requests\nr = requests.get('x')\nr.|").includes("status_code"));
 assert.deepEqual(names("d = {}\nv = d.get('a')\nv.|"),[]);
 assert.ok(names("def blink(led):\n    led.|").includes("toggle"));
});
test("classes in the edited code",()=>{
 const code="class Car:\n    def __init__(self, pin):\n        self.motor = PWM(pin)\n    def go(self, speed):\n        self.|\n";
 assert.deepEqual(names(code),["motor","go"]);
 assert.deepEqual(names(code.replace("self.|","self.motor.|")),["duty_u16"]);
 assert.deepEqual(names(code.replace("|","")+"car = Car(9)\ncar.g|"),["go"]);
});
test("values for arguments",()=>{
 const r=at("led = Pin(|)").result.rows[0];assert.equal(r.name,"13");assert.match(r.description,/LED/);
 assert.deepEqual(names("led = Pin(13, |)"),["Pin.OUT","Pin.IN"]);
 assert.deepEqual(names("led = machine.Pin(13, |)"),["machine.Pin.OUT","machine.Pin.IN"]);
 assert.equal(names("led = Pin(13, O|)")[0],"Pin.OUT");
 assert.deepEqual(names("p = PWM(|)"),["3","5","6","9","10","11"]);
 assert.deepEqual(names("p = PWM(1|)"),["10","11"]);
 assert.deepEqual(names("s = Servo(9)\ns.write(|)").slice(0,2),["90","0"]);
 assert.deepEqual(names("sleep_ms(foo(|))"),[]);
 assert.equal(accept("led = Pin(13, O|)","Pin.OUT"),"from machine import Pin\n\nled = Pin(13, Pin.OUT|)");
});
test("imports: guided and automatic",()=>{
 assert.ok(names("from |").includes("machine"));
 assert.equal(accept("from ma|","machine"),"from machine import |");
 assert.ok(!names("from machine import Pin, |").includes("Pin"));
 assert.equal(accept("from machine import Pin, A|","ADC"),"from machine import Pin, ADC|");
 assert.equal(accept("Pi|","Pin"),"from machine import Pin\nPin(|)".replace("Pin\nPin","Pin\n\nPin"));
 assert.equal(accept("from machine import Pin\nx = AD|","ADC"),"from machine import Pin, ADC\nx = ADC(|)");
 assert.equal(accept("from time import sleep\nsleep_m|","sleep_ms"),"from time import sleep, sleep_ms\nsleep_ms(|)");
 assert.equal(accept("# メモ\nx = 1\nslee|","sleep_ms"),"# メモ\nfrom time import sleep_ms\n\nx = 1\nsleep_ms(|)");
 assert.equal(accept("import math\nx = ma|","math"),"import math\nx = math|");
 assert.equal(accept("x = randi|","randint","py"),"from random import randint\n\nx = randint(|)");
});
test("ready-made code, indentation and Japanese search",()=>{
 assert.equal(accept("fo|","for くり返し"),"for i in range(«10»):\n    ");
 assert.equal(accept("def f():\n    whi|","while ずっと"),"def f():\n    while True:\n        |");
 for(const text of ["点滅|","bl|"])assert.match(accept(text,"LEDを点滅"),/^from machine import Pin\nfrom time import sleep_ms\n\nled = Pin\(13, Pin\.OUT\)\nwhile True:\n    led\.toggle\(\)\n    sleep_ms\(«500»\)$/);
 assert.ok(names("サーボ|").includes("Servo"));
 assert.ok(!at("x = fo|").result?.rows.some(x=>x.insert));
 assert.equal(accept("    fo|","for くり返し","c"),"    for (int i = 0; i < «10»; i++) {\n        \n    }");
});
test("forgiving: case, initials and slips",()=>{
 assert.equal(names("pin|")[0],"Pin");assert.equal(names("SLEEP|")[0],"sleep");assert.ok(names("slm|").includes("sleep_ms"));
 for(const slip of ["pritn","prnit","prinr","prit"])assert.ok(names(slip+"|").includes("print"),slip);
 assert.ok(names("led = Pin(13)\nled.togle|").includes("toggle"));
 assert.deepEqual(names("zzzz|"),[]);
});
test("stays quiet where suggestions would disturb",()=>{
 for(const text of ["def bl|","class Pi|","for i|","# pri|","x = 'pri|'","x = 5|","def f(|):\n    pass"])assert.equal(at(text).result,null,text);
});
test("fast enough for every keystroke",()=>{
 const code="from machine import Pin\nled = Pin(13, Pin.OUT)\n"+Array.from({length:90},(_,i)=>"value"+i+" = led.value()").join("\n")+"\nle";
 const start=performance.now();for(let i=0;i<50;i++)engine.complete("uno",code+i%2,code.length+1);
 const ms=(performance.now()-start)/50;assert.ok(ms<16,"average "+ms+" ms");
});

