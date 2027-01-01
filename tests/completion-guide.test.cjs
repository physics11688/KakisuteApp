"use strict";
// What a beginner does: does not know the English word, stops after "if", forgets a colon.
const test=require("node:test"),assert=require("node:assert/strict");
const engine=require("../web/completion.js"),{dataset,keywords}=require("../web/boards.js"),guide=require("../web/completion-guide.js");
test.afterEach(()=>engine.setBoard(dataset("uno")));
const at=(text,lang="uno")=>{const caret=text.indexOf("|"),code=text.replace("|","");return {code,caret,result:engine.complete(lang,code,caret,keywords,false)}};
const names=(text,lang)=>(at(text,lang).result?.rows??[]).map(x=>x.label||x.name);
const accept=(text,name,lang="uno")=>{
 const {code,result}=at(text,lang),row=result.rows.find(x=>(x.label||x.name)===name);assert.ok(row,text+" has no "+name);
 const e=engine.acceptEdit(lang,code,result.start,result.end,row);
 return e.text.slice(0,e.start)+(e.start===e.end?"|":"«"+e.text.slice(e.start,e.end)+"»")+e.text.slice(e.end);
};
const enter=text=>{const {code,caret}=at(text),e=engine.newlineEdit("uno",code,caret);return code.slice(0,e.start)+e.text.slice(0,e.caret)+"|"+e.text.slice(e.caret)+code.slice(e.end)};
const key=(text,k)=>{const {code,caret}=at(text),e=engine.pairEdit("uno",code,caret,caret,k);return e&&e.text!==undefined?code.slice(0,e.start)+e.text+code.slice(e.end):null};
const parts="from machine import Pin\nfrom time import sleep_ms\nled = Pin(13, Pin.OUT)\nbtn = Pin(2, Pin.IN, Pin.PULL_UP)\n";
test("found in kana, kanji, katakana and romaji",()=>{
 for(const [words,name] of [["ひか 光 ぴか チカ 点滅 tenmetu tenmetsu hikaru led LED","LEDを点滅"],["くりかえ 繰り返 kurikaesi ループ くりかe","for くり返し"],["もし もs mosi","if もし"],["まつ 待 matu ねる 秒","sleep"],["おと 音 oto 音楽","music"],["温度 おんど ondo","温度と湿度"],["ボタン button スイッチ","ボタンでLED"],["表示 ひょうじ hyouji","print"],["ランダム 乱数 random","サイコロ"]])
  for(const word of words.split(" "))assert.ok(names(word+"|").includes(name),word+" → "+names(word+"|"));
 for(const word of ["xqz|","んんん|","vwx|"])assert.deepEqual(names(word),[]);
 assert.deepEqual(guide.hiragana("shashinn"),["しゃしん",""]);assert.deepEqual(guide.hiragana("kitte"),["きって",""]);assert.equal(guide.hiragana("xyz"),null);
});
test("conditions from the program's own variables",()=>{
 assert.deepEqual(names(parts+"if |"),["btn.value() == 0","btn.value() == 1"]);
 assert.equal(names(parts+"while |")[0],"True");
 assert.equal(accept(parts+"if |","btn.value() == 0"),parts+"if btn.value() == 0:\n    |");
 assert.equal(names(parts+"if btn|")[0],"btn.value() == 0");
 assert.equal(names(parts+"if btn.|")[0],"value() == 0");
 assert.deepEqual(names(parts+"btn.|"),["value","irq"]);
 assert.ok(!names(parts+"led.|").slice(0,3).includes("irq"));
 assert.equal(names(parts+"if btn.value() |")[0],"==");
 assert.deepEqual(names(parts+"if btn.value() == |"),["0","1"]);
 assert.equal(names("n = 5\nif |")[0],"n > 数");assert.equal(names('a = "x"\nif |')[0],'a == "文字"');
});
test("the value after = follows the variable's name",()=>{
 assert.equal(names("led = |")[0],"Pin(13, Pin.OUT)");assert.equal(names("button = |")[0],"Pin(2, Pin.IN, Pin.PULL_UP)");assert.equal(names("servo = |")[0],"Servo(9)");
 assert.equal(accept("led = |","Pin(13, Pin.OUT)"),"from machine import Pin\n\nled = Pin(13, Pin.OUT)|");
 assert.equal(accept("import machine\nled = |","machine.Pin(13, machine.Pin.OUT)"),"import machine\nled = machine.Pin(13, machine.Pin.OUT)|");
 assert.equal(accept("x = rand|","ticks_ms() % 6 + 1"),"from time import ticks_ms\n\nx = ticks_ms() % «6» + 1");
 assert.ok(names("n = |","py").includes("int(input())"));
 engine.setBoard(dataset("pico-w"));assert.equal(names("led = |")[0],'Pin("LED", Pin.OUT)');assert.ok(names("x = rand|").includes("randint"));
});
test("the next line",()=>{
 assert.equal(names("|")[0],"LEDを点滅");
 assert.equal(names(parts+"|")[0],"while True:");
 assert.equal(names(parts+"while True:\n    |")[0],"if btn.value() == 0:");
 assert.deepEqual(names(parts+"while True:\n    led.on()\n    |").slice(0,2),["sleep_ms(500)","led.off()"]);
 assert.equal(names(parts+"while True:\n    led.on()\n    sleep_ms(500)\n    |")[0],"led.off()");
 assert.equal(names(parts+"if btn.value() == 0:\n    led.on()\nelse:\n    |")[0],"led.off()");
 assert.equal(names("for i in range(3):\n    |")[0],"print(i)");
 assert.equal(names("def hello():\n    print(1)\n|")[0],"hello()");
 // A name that is only made further down is not there yet.
 assert.ok(!names("while True:\n    |\nled = Pin(13, Pin.OUT)\n").some(x=>x.startsWith("led.")));
 // Nothing to say after an ordinary line.
 for(const text of ["print(1)\n|","x = foo()\nprint(x)\n|","# メモ\nprint(1)\n\n|"])assert.equal(at(text).result,null,text);
});
test("else goes where it belongs",()=>{
 const block="if x == 1:\n    print(1)\n";
 assert.ok(names(block+"|").includes("else:"));
 assert.equal(accept(block+"|","else:"),block+"else:\n    |");
 assert.equal(accept(block+"    el|","else:"),block+"else:\n    |");
 assert.equal(accept("def f():\n    if x:\n        print(1)\n        |","else:"),"def f():\n    if x:\n        print(1)\n    else:\n        |");
 assert.equal(key(block+"    else|",":"),block+"else:");
 assert.equal(key("if a:\n    if b:\n        x()\n    else|",":"),null);
 assert.equal(key("try:\n    x()\n    except|",":"),"try:\n    x()\nexcept:");
 assert.equal(key("while True:\n    x()\n    s = {else|",":"),null);
});
test("Enter adds a forgotten colon",()=>{
 for(const line of ["if x == 1","while True","for i in range(3)","def f()","else","elif x","class A","if (a and b)",'if a == "はい"'])assert.equal(enter(line+"|"),line+":\n    |",line);
 assert.equal(enter("if x == 1  # メモ|"),"if x == 1:  # メモ\n    |");
 for(const line of ["if x =","if","if x and","for i in","for i","x = 1","print(1)","if x == (1","def f","if x = 1","x = [1, 2","import time","if x: y()","else: y()","# if x"])assert.ok(!enter(line+"|").startsWith(line+":"),line);
 assert.equal(engine.newlineEdit("c","if (x)",6).text,"\n");
});
test("lists, loops, text and f-strings",()=>{
 assert.deepEqual(names("s = [1, 2]\nfor n in |"),["range(10)","range(1, 11)","s"]);
 assert.equal(accept("for i in |","range(10)"),"for i in range(«10»):\n    ");
 assert.equal(names("range(|")[0],"10");assert.ok(names("s = [1]\nlen(|").includes("s"));
 assert.ok(names("n = input()\nn.|","py").includes("split"));assert.ok(names("f = open('a')\nf.|","py").includes("readlines"));
 assert.ok(names("import turtle\nturtle.|","py").includes("forward"));assert.ok(names("じゃんけん|","py").includes("じゃんけん"));
 assert.deepEqual(names('age = 3\nprint(f"{|',"py"),["age"]);assert.equal(at('age = 3\nprint(f"|',"py").result,null);assert.equal(at('age = 3\nprint(f"{age} |',"py").result,null);
 assert.equal(at('age = 3\nprint(f"{|').result,null); // not on an UNO
 // A variable hides a module that is not imported.
 assert.deepEqual(names("sensor = ADC(14)\nsensor.|"),["read_u16"]);assert.ok(names("import sensor\nsensor.|").includes("dht11"));
});
test("C, Java and Go for beginners",()=>{
 assert.equal(accept("#inc|","#include <stdio.h>","c"),"#include <stdio.h>\n|");assert.ok(names("#include <ma|","c").includes("#include <math.h>"));
 assert.ok(names('printf("%|',"c").some(x=>x.startsWith("%d")));assert.equal(at('printf("100%%|',"c").result,null);assert.ok(!names('printf("%|',"c").some(x=>x.startsWith("%lf")));
 assert.equal(accept("int main(void)\n{\n    表示|\n}","画面に表示","c"),'#include <stdio.h>\nint main(void)\n{\n    printf("«こんにちは»\\n");\n}');
 assert.ok(names("入力|","java").includes("キーボードから入力"));
 assert.equal(accept("package main\n\nfunc main() {\n\t表示|\n}","画面に表示","go"),'package main\n\nimport "fmt"\n\nfunc main() {\n\tfmt.Println("«こんにちは»")\n}');
});
test("full-width slips of the Japanese input",()=>{
 assert.equal(engine.halfWidth("ｐｒｉｎｔ（"),"print(");assert.equal(engine.halfWidth("　")," ");assert.equal(engine.halfWidth("”"),'"');
 for(const x of ["ひかり","print","！あ",""])assert.equal(engine.halfWidth(x),null,x);
 assert.ok(engine.inText("uno",'print("'));assert.ok(engine.inText("uno","# a"));assert.ok(!engine.inText("uno",'print("a"'));
});
test("fast in a long program",()=>{
 const code=parts+Array.from({length:500},(_,i)=>i%3?"led.toggle()":"v"+i+" = btn.value()").join("\n")+"\n";
 for(const typed of ["","l","hik","if ","x = "]){
  const start=performance.now();for(let i=0;i<20;i++)engine.complete("uno",code+" \n".repeat(i%2)+typed,code.length+i%2*2+typed.length,keywords);
  const ms=(performance.now()-start)/20;assert.ok(ms<40,typed+" average "+ms+" ms");
 }
});
