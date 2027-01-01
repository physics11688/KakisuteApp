"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const {spawn}=require("node:child_process");
const fs=require("node:fs");
const os=require("node:os");
const path=require("node:path");
const {chromium}=require("playwright");

test("editor undo and redo in Chromium", {timeout:60000},async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),"kakisute-ui-"));
 const child=spawn(path.resolve("kakisute-ui-test"),["--foreground"],{
  env:{...process.env,XDG_CONFIG_HOME:dir,KAKISUTE_NO_BROWSER:"1"},
  stdio:["ignore","pipe","pipe"]
 });
 let browser;
 try{
  const url=await new Promise((resolve,reject)=>{
   let buffer="";
   const timer=setTimeout(()=>reject(Error("server startup timeout")),10000);
   child.stdout.on("data",chunk=>{
    buffer+=chunk.toString();const m=buffer.match(/http:\/\/127\.0\.0\.1:\d+\/\?token=[a-f0-9]+/);
    if(m){clearTimeout(timer);resolve(m[0])}
   });
   child.on("error",e=>{clearTimeout(timer);reject(e)});
   child.on("exit",code=>{clearTimeout(timer);reject(Error("server exited: "+code))});
  });
  browser=await chromium.launch({headless:true,...(process.platform==="linux"&&{env:{...process.env,LC_ALL:"C.UTF-8"}})}) /* Japanese file names */;
  const page=await browser.newPage();
  const errors=[];page.on("pageerror",e=>errors.push(e.message));
  await page.goto(url);
  const source=page.locator("#source");
  await page.waitForFunction(()=>document.querySelector("#source").value.length>0);
  const original=await source.inputValue();
  await source.focus();await source.press("Control+a");await page.keyboard.insertText("abc");
  assert.equal(await source.inputValue(),"abc");
  await source.press("Control+z");assert.equal(await source.inputValue(),original);
  await source.press("Control+y");assert.equal(await source.inputValue(),"abc");
  await source.press("End");await source.press("(");
  assert.equal(await source.inputValue(),"abc()");
  await source.press("Control+z");assert.equal(await source.inputValue(),"abc");
  await source.press("Control+Shift+z");assert.equal(await source.inputValue(),"abc()");
  await source.press("Control+z");
  await page.locator('[data-lang="c"]').click();
  await page.locator('[data-lang="py"]').click();
  assert.equal(await source.inputValue(),"abc");
  await source.press("Control+Shift+z");assert.equal(await source.inputValue(),"abc()");
  await page.locator("#undo").click();assert.equal(await source.inputValue(),"abc");
  await page.locator("#redo").click();assert.equal(await source.inputValue(),"abc()");
  await source.press("Control+z");
  await page.keyboard.insertText("X");
  assert.equal(await page.locator("#redo").isDisabled(),true);
  // A single accepted C completion may also add a header.
  await page.locator('[data-lang="c"]').click();
  await source.focus();await source.press("Control+a");await page.keyboard.insertText("int main(){\n    prin");
  const before=await source.inputValue();
  await source.press("Control+Space");
  const printf=page.locator('#suggest button').filter({hasText:"printf()"}).first();
  await printf.click();
  const after=await source.inputValue();
  assert.match(after,/printf\(/);assert.match(after,/#include\s*<stdio.h>/);
  await source.press("Control+z");assert.equal(await source.inputValue(),before);
  await source.press("Control+y");assert.equal(await source.inputValue(),after);
  // Line cut uses the native clipboard event; grant clipboard access for the test.
  await page.context().grantPermissions(["clipboard-read","clipboard-write"],{origin:new URL(url).origin});
  await source.focus();await source.press("Control+a");await page.keyboard.insertText("aaa\nbbb\nccc");
  await source.evaluate(el=>el.setSelectionRange(5,5));
  await source.press("Control+x");
  assert.equal(await source.inputValue(),"aaa\nccc");
  assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),"bbb\n");
  await source.press("Control+z");assert.equal(await source.inputValue(),"aaa\nbbb\nccc");
  await source.press("Control+a");await page.keyboard.insertText("    a\n      b\n    c");
  await source.press("Control+a");await source.press("Control+/");
  assert.equal(await source.inputValue(),"    // a\n    //   b\n    // c");
  await source.press("Control+/");assert.equal(await source.inputValue(),"    a\n      b\n    c");
  await source.press("Control+z");assert.equal(await source.inputValue(),"    // a\n    //   b\n    // c");
  await page.locator('[data-lang="py"]').click();
  await source.press("Control+a");await page.keyboard.insertText("print(1)\nprint(2)");
  await source.press("Control+Home");await source.press("Control+/");
  assert.equal(await source.inputValue(),"# print(1)\nprint(2)");
  await source.press("Control+z");assert.equal(await source.inputValue(),"print(1)\nprint(2)");
  // Toolbar controls must act on the editor selection without requiring shortcuts.
  await source.evaluate(el=>el.setSelectionRange(0,0));
  await page.locator("#cut").click();
  await page.waitForFunction(()=>document.querySelector("#source").value==="print(2)");
  assert.equal(await source.inputValue(),"print(2)");
  assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),"print(1)\n");
  await page.locator("#undo").click();
  assert.equal(await source.inputValue(),"print(1)\nprint(2)");
  await source.evaluate(el=>el.setSelectionRange(0,5));
  await page.locator("#cut").click();
  await page.waitForFunction(()=>document.querySelector("#source").value==="(1)\nprint(2)");
  assert.equal(await source.inputValue(),"(1)\nprint(2)");
  assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),"print");
  await page.locator("#undo").click();
  await source.press("Control+a");
  await page.locator("#comment").click();
  assert.equal(await source.inputValue(),"# print(1)\n# print(2)");
  await page.locator("#comment").click();
  assert.equal(await source.inputValue(),"print(1)\nprint(2)");
  await page.locator("#undo").click();
  assert.equal(await source.inputValue(),"# print(1)\n# print(2)");
  // Clearing must not open a dialog and must be undoable in one action.
  let dialogs=0;
  page.on("dialog",async d=>{dialogs++;await d.dismiss()});
  const preClear="# print(1)\n# print(2)";
  await source.evaluate(el=>el.setSelectionRange(2,8,"backward"));
  await page.locator("#clear").click();
  assert.equal(dialogs,0);
  assert.equal(await source.inputValue(),original);
  assert.equal(await page.locator("#undo").isEnabled(),true);
  await source.press("Control+z");
  assert.equal(await source.inputValue(),preClear);
  assert.deepEqual(await source.evaluate(el=>[el.selectionStart,el.selectionEnd,el.selectionDirection]),[2,8,"backward"]);
  await page.locator("#redo").click();
  assert.equal(await source.inputValue(),original);
  await page.locator("#clear").click();
  await page.locator("#undo").click();
  assert.equal(await source.inputValue(),preClear);
  assert.equal(dialogs,0);
  // Actual keyboard input, without Ctrl+Space or a completion button.
  await source.focus();await source.press("Control+a");await page.keyboard.type("pri");
  await page.locator('#suggest button').filter({hasText:"print()"}).first().waitFor({state:"visible"});
  await source.press("Tab");assert.equal(await source.inputValue(),"print()");
  await source.press("Control+a");await page.keyboard.type("pri");
  await page.locator("#suggest").waitFor({state:"visible"});
  await source.press("Enter");assert.equal(await source.inputValue(),"pri\n");
  assert.equal(await page.locator("#suggest").isHidden(),true);
  await source.press("Control+a");await page.keyboard.type("math.");
  await page.locator('#suggest button').filter({hasText:"sqrt()"}).first().waitFor({state:"visible"});
  await page.keyboard.type("sq");await source.press("Tab");assert.equal(await source.inputValue(),"math.sqrt()");
  // The list stays clear of the line being written, and Java adds its import.
  await page.locator('button[data-lang="java"]').click();
  await source.press("Control+a");await page.keyboard.insertText("public class Main {\n  public static void main(String[] args) {\n    String s = \"a\";\n\n\n\n    s");await page.keyboard.type(".");
  await page.locator('#suggest button').filter({hasText:"length()"}).first().waitFor({state:"visible"});
  assert.ok(await page.evaluate(()=>{const list=document.querySelector("#suggest").getBoundingClientRect(),area=document.querySelector("textarea"),style=getComputedStyle(area),line=area.getBoundingClientRect().top+parseFloat(style.paddingTop)+6*parseFloat(style.lineHeight)-area.scrollTop;return list.bottom<=line+1||list.top>=line+parseFloat(style.lineHeight)-1}));
  await source.press("Control+a");await page.keyboard.type("ArrayLis");await page.locator("#suggest").waitFor({state:"visible"});await source.press("Tab");
  assert.equal(await source.inputValue(),"import java.util.ArrayList;\n\nArrayList");
  await page.locator('button[data-lang="py"]').click();
  await source.press("Control+a");await page.keyboard.type("# pri");assert.equal(await page.locator("#suggest").isHidden(),true);
  await source.press("Control+a");await page.keyboard.type("pri");await source.press("Escape");assert.equal(await page.locator("#suggest").isHidden(),true);
  assert.equal(await source.inputValue(),"pri");
  // Real Enter key, auto-indentation, paired braces, and atomic undo.
  await source.focus();await source.press("Control+a");await page.keyboard.insertText("if True: # comment");
  await source.press("Enter");assert.equal(await source.inputValue(),"if True: # comment\n    ");
  await page.keyboard.type("x = 1");await source.press("Enter");assert.equal(await source.inputValue(),"if True: # comment\n    x = 1\n    ");
  await source.press("Control+z");assert.equal(await source.inputValue(),"if True: # comment\n    x = 1");
  for(const lang of ["c","java","go"]){
    await page.locator('[data-lang="'+lang+'"]').click();
    await source.focus();await source.press("Control+a");await page.keyboard.insertText("    if (x) {}");
    await source.press("ArrowLeft");await source.press("Enter");
    assert.equal(await source.inputValue(),"    if (x) {\n        \n    }");
    await source.press("Control+z");assert.equal(await source.inputValue(),"    if (x) {}");
  }
  await page.locator('[data-lang="py"]').click();
  await source.focus();await source.press("Control+a");await page.keyboard.type("print");
  await source.press("(");assert.equal(await source.inputValue(),"print()");
  await source.press('"');assert.equal(await source.inputValue(),'print("")');
  await page.keyboard.type("a(b");assert.equal(await source.inputValue(),'print("a(b")');
  await source.press('"');await source.press(")");assert.equal(await source.inputValue(),'print("a(b")');
  await source.press("Control+a");await page.keyboard.type("# test");await source.press("(");
  assert.equal(await source.inputValue(),"# test(");
  await source.press("Control+a");await source.press("[");assert.equal(await source.inputValue(),"[# test(]");
  await source.press("Control+z");assert.equal(await source.inputValue(),"# test(");
  await source.press("Control+a");await source.press("Backspace");
  await source.press("(");assert.equal(await source.inputValue(),"()");
  await source.press("Backspace");assert.equal(await source.inputValue(),"");
  // Live checks must flag the screenshot's syntax errors without running the code.
  const check=page.locator("#checkStatus");
  await source.fill('print("Hello, World!")\nvar =\n\nif var=1:\n    print("Hello")');
  await page.waitForFunction(()=>/エラー [1-9]/.test(document.querySelector("#checkStatus").textContent));
  await check.click();
  assert.match(await page.locator("#problems").innerText(),/2行目/);
  await source.fill('print("Hello, World!")\nvar = 1\n\nif var=1:\n    print("Hello")');
  await page.waitForFunction(()=>/4行目/.test(document.querySelector("#problems").textContent));
  await source.fill('print("Hello, World!")\nvar = 1\n\nif var==1:\n    print("Hello")');
  await page.waitForFunction(()=>/エラー 0 \/ 警告 0/.test(document.querySelector("#checkStatus").textContent));
  await source.fill("print(unknown_variable)");
  await page.waitForFunction(()=>/警告 [1-9]/.test(document.querySelector("#checkStatus").textContent));
  assert.match(await page.locator("#problems").innerText(),/unknown_variable/);
  // Arduino: guided completion, and an error that can be fixed with one click.
  await page.locator('#languages button[data-lang="uno"]').click();
  assert.equal(await page.locator("#boardSave").isVisible(),true);
  await source.fill("from machine import Pin\nled = Pin(13, Pin.OUT)\nprnit(1)");
  await page.waitForFunction(()=>/警告 [1-9]/.test(document.querySelector("#checkStatus").textContent));
  await page.locator("#problems .error-fix").first().click();
  assert.match(await source.inputValue(),/^print\(1\)$/m);
  await source.fill("from machine import Pin\nled = Pin(13, Pin.OUT)\n");await source.press("End");
  await source.pressSequentially("led.");
  await page.waitForFunction(()=>/toggle/.test(document.querySelector("#suggest").textContent));
  await page.keyboard.press("Escape");
  // A whole program from a few letters, Tab and Enter.
  const offers=async text=>{await page.waitForFunction(t=>!document.querySelector("#suggest").hidden&&document.querySelector("#suggest").textContent.includes(t),text)};
  const shot=async name=>{if(process.env.KAKISUTE_SHOTS)await page.screenshot({path:process.env.KAKISUTE_SHOTS+"/"+name+".png"})};
  await source.press("Control+a");await page.keyboard.type("led");await offers("led = Pin(13, Pin.OUT)");await shot("led");
  await source.press("Tab");await source.press("Enter");await offers("while True:");await shot("next");
  await source.press("Tab");await offers("led.on()");await source.press("Tab");await source.press("Enter");await offers("sleep_ms(500)");
  await source.press("Tab");await source.press("Enter");await offers("led.off()");await source.press("Tab");
  assert.equal(await source.inputValue(),"from machine import Pin\nfrom time import sleep_ms\n\nled = Pin(13, Pin.OUT)\nwhile True:\n    led.on()\n    sleep_ms(500)\n    led.off()");
  // A condition, and the way up past a list nobody asked for.
  await source.fill("from machine import Pin\nbtn = Pin(2, Pin.IN, Pin.PULL_UP)\n");await source.press("Control+End");
  await page.keyboard.type("if ");await offers("btn.value() == 0");await shot("if");
  await source.press("ArrowUp");assert.equal(await page.locator("#suggest").isHidden(),true);
  assert.ok(await source.evaluate(el=>el.selectionStart<el.value.lastIndexOf("\n")+1));
  await source.press("Control+End");await page.keyboard.type("btn.value() == 0");await source.press("Enter");
  assert.match(await source.inputValue(),/if btn\.value\(\) == 0:\n    $/);
  await page.keyboard.type("print(1)");await source.press("Enter");await offers("else:");await page.keyboard.type("else:");
  assert.match(await source.inputValue(),/    print\(1\)\nelse:$/);
  // Full-width signs typed by the Japanese input; undo brings them back.
  const session=await page.context().newCDPSession(page);
  const ime=async text=>{await session.send("Input.imeSetComposition",{text,selectionStart:text.length,selectionEnd:text.length});await session.send("Input.insertText",{text})};
  await source.press("Control+a");await source.press("Backspace");await ime("ｐｒｉｎ");
  await page.waitForFunction(()=>document.querySelector("#source").value==="prin");await offers("print()");
  await source.press("Control+z");assert.equal(await source.inputValue(),"ｐｒｉｎ");
  await source.press("Control+a");await source.press("Backspace");await ime("ひか");await offers("LEDを点滅");await shot("hika");
  assert.equal(await source.inputValue(),"ひか");
  await source.press("Control+a");await page.keyboard.type('x = "');await ime("！");await page.waitForTimeout(50);
  assert.equal(await source.inputValue(),'x = "！"');
  await page.keyboard.press("Escape");
  await page.locator('#languages button[data-lang="py"]').click();
  assert.equal(await page.locator("#boardSave").isHidden(),true);
  // C with the built-in interpreter: completion that knows types, and errors with a fix.
  await page.locator('[data-lang="c"]').click();
  assert.equal(await page.locator("#engineChoice").isVisible(),true);
  const lit=page.locator("#engineChoice .active");
  assert.equal(await lit.innerText(),"pycc");
  await page.locator('[data-engine="gcc"]').click();assert.equal(await lit.innerText(),"gcc");
  await page.locator('[data-engine="pycc"]').click();assert.equal(await lit.innerText(),"pycc");
  const typed=async(before,after="")=>{await source.fill(before+after);await source.evaluate((el,n)=>el.setSelectionRange(n,n),before.length)};
  const pick=text=>page.locator("#suggest button").filter({hasText:text}).first();
  await typed("#include <stdio.h>\nstruct Hero { int hp; char name[20]; };\nint main(void) {\n    struct Hero h = {10, \"A\"}, *p = &h;\n    ","\n    return 0;\n}");
  await page.keyboard.type("p.");await pick("->hp").click();
  assert.match(await source.inputValue(),/^    p->hp$/m);
  await page.keyboard.type(" = 5;\n");
  await page.keyboard.type("pri");await pick("printf(").waitFor();await page.keyboard.press("Tab");
  await page.keyboard.press("ArrowLeft");await page.keyboard.press("ArrowRight");await page.keyboard.type("%");await pick("整数 int").click();
  assert.match(await source.inputValue(),/printf\("%d\\n"\);/);
  await page.keyboard.press("ArrowRight");await page.keyboard.press("ArrowRight");await page.keyboard.press("ArrowRight");
  await page.keyboard.type(", h.");await pick("hp").click();
  assert.match(await source.inputValue(),/printf\("%d\\n", h\.hp\);/);
  await page.keyboard.press("Escape");
  await page.waitForFunction(()=>/エラー 0 \/ 警告 0/.test(document.querySelector("#checkStatus").textContent));
  await page.locator("#run").click();
  await page.waitForFunction(()=>/\n5\n[^]*完了/.test(document.querySelector("#output").textContent));
  await source.fill("#include <stdio.h>\nint main(void) {\n    int x = 5\n    printf(\"%d\\n\", x);\n    return 0;\n}\n");
  await page.waitForFunction(()=>/エラー 1/.test(document.querySelector("#checkStatus").textContent));
  assert.match(await page.locator("#problems").innerText(),/セミコロン/);
  await page.locator("#problems .error-fix").first().click();
  assert.match(await source.inputValue(),/^    int x = 5;$/m);
  await source.fill("#include <stdio.h>\nint main(void) {\n    int a[3] = {1, 2, 3}, s = 0;\n    for (int i = 0; i <= 3; i++) s += a[i];\n    printf(\"%d\\n\", s);\n    return 0;\n}\n");
  await page.locator("#run").click();
  await page.locator("#runHelp").waitFor({state:"visible"});
  assert.match(await page.locator("#runHelpBody").innerText(),/i = 3[^]*ことば[^]*要素数/);
  await page.locator('#languages button[data-lang="py"]').click();
  assert.equal(await page.locator("#engineChoice").isHidden(),true);
  for(const [name,shown] of [["c",false],["java",false],["go",false],["uno",true],["py",true]]){
   await page.locator('#languages button[data-lang="'+name+'"]').click();
   assert.equal(await page.locator("#interactiveChoice").isVisible(),shown,name);
  }
  const help=page.locator("#shortcutsDialog");
  const beforeHelp=await source.inputValue();
  await page.locator("#shortcutsOpen").click();
  assert.equal(await help.isVisible(),true);
  assert.match(await help.innerText(),/キーボードショートカット/);
  assert.match(await help.innerText(),/Ctrl \+ Shift \+ Enter/);
  await page.keyboard.press("Control+Shift+c");
  assert.equal(await source.inputValue(),beforeHelp);
  await page.keyboard.press("Escape");await help.waitFor({state:"hidden"});
  await page.locator("#shortcutsOpen").click();await page.locator("#shortcutsClose").click();
  assert.equal(await help.isHidden(),true);
  // The short guide behind the icon.
  const guide=page.locator("#guideDialog");
  await page.locator("#guideOpen").click();assert.match(await guide.innerText(),/実行 を押す/);assert.ok(await guide.locator("a").count()>=6);
  await page.keyboard.press("Escape");await guide.waitFor({state:"hidden"});
  // Themes change at once.
  for(const theme of ["blackboard","paper"]){await page.locator("#theme").selectOption(theme);assert.equal(await page.evaluate(()=>document.documentElement.dataset.theme),theme)}
  const write=async code=>{await source.focus();await source.press("Control+a");await page.keyboard.insertText(code);await source.press("Escape")};
  // Variables, step by step.
  for(const lang of ["java","uno"]){await page.locator('[data-lang="'+lang+'"]').click();assert.equal(await page.locator("#trace").isVisible(),true)}
  for(const [lang,code] of [["go","package main\n\nimport \"fmt\"\n\nfunc main() {\n\ta := 1\n\ta = a + 4\n\tfmt.Println(a)\n}\n"],["py","a = 1\na = a + 4\nprint(a)\n"],["c","#include <stdio.h>\nint main(void){\nint a = 1;\na = a + 4;\nprintf(\"%d\\n\", a);\nreturn 0;\n}\n"]]){
   await page.locator('[data-lang="'+lang+'"]').click();await write(code);
   await page.locator("#trace").click();const panel=page.locator("#variables");await panel.waitFor();
   while(!await panel.locator("tr.changed").count())await page.locator("#stepNext").click();
   assert.match(await panel.locator("tr.changed").innerText(),/^a\s+5\s+前は 1\s+int$/);assert.equal(await page.locator("#stepLine").isVisible(),true);
   await page.locator("#stepLast").click();assert.match(await page.locator("#stepText").innerText(),/最後まで終わりました/);
   await source.press("Control+End");await page.keyboard.insertText(" ");assert.match(await page.locator("#stepText").innerText(),/コードが変わりました/);assert.equal(await page.locator("#stepLine").isHidden(),true);
  }
  // Playing walks to the end by itself.
  await page.locator('[data-lang="py"]').click();await write("a = 1\na = 2\na = 3\n");await page.locator("#trace").click();await page.waitForFunction(()=>document.querySelector("#stepCount").textContent==="1 / 4");
  await page.locator("#stepSpeed").selectOption("200");await page.locator("#stepPlay").click();assert.match(await page.locator("#stepPlay").innerText(),/一時停止/);
  await page.waitForFunction(()=>document.querySelector("#stepCount").textContent==="4 / 4");assert.match(await page.locator("#stepPlay").innerText(),/再生/);
  // The lines above the cursor run while the next one is written.
  await page.locator("#live").check();await write("total = 0\nfor i in range(4):\n    total += i\nprint('合計', total)\n");await page.keyboard.type("prin");
  await page.waitForFunction(()=>document.querySelector("#output").textContent==="合計 6\n");assert.match(await page.locator("#liveStatus").innerText(),/4行目まで/);
  assert.match(await page.locator("#variables").innerText(),/total\s+6/);assert.equal(await page.locator("#stepLine").isHidden(),true);assert.equal(await page.evaluate(()=>document.activeElement.id),"source");
  // An answer is asked for once, in the usual field, and used from then on.
  await write("n = int(input('n? '))\nprint(n * 2)\n");await page.waitForFunction(()=>document.querySelector("#liveStatus").textContent.includes("入力待ち"));
  await page.locator("#input").fill("21");await page.keyboard.press("Enter");await page.waitForFunction(()=>document.querySelector("#output").textContent==="n? 21\n42\n");assert.equal(await page.evaluate(()=>document.activeElement.id),"source");
  await page.keyboard.type("print(n + 1)\n");await page.waitForFunction(()=>document.querySelector("#output").textContent==="n? 21\n42\n22\n");
  await page.locator("#liveReset").click();await page.waitForFunction(()=>document.querySelector("#liveStatus").textContent.includes("入力待ち"));assert.equal(await page.locator("#liveReset").isHidden(),true);
  await page.locator('[data-lang="go"]').click();await write("package main\n\nimport \"fmt\"\n\nfunc main() {\n\tvar n int\n\tfmt.Scan(&n)\n\tfmt.Println(n * 2)\n\t\n}\n");
  await source.evaluate(e=>{const i=e.value.indexOf("\t\n}")+1;e.setSelectionRange(i,i)});await page.keyboard.type("x");await page.waitForFunction(()=>document.querySelector("#liveStatus").textContent.includes("入力待ち"));
  await page.locator("#input").fill("8");await page.keyboard.press("Enter");await page.waitForFunction(()=>document.querySelector("#output").textContent==="8\n16\n");assert.match(await page.locator("#variables").innerText(),/n\s+8/);
  await page.locator('[data-lang="py"]').click();
  await write("print('ok')\n");await page.locator("#run").click();await page.waitForFunction(()=>/ok[\s\S]*(完了|>>>)/.test(document.querySelector("#output").textContent));
  if(await page.locator("#stop").isEnabled())await page.locator("#stop").click();await page.waitForFunction(()=>!document.querySelector("#run").disabled);
  await page.locator("#live").uncheck();
  await page.locator('[data-lang="java"]').click();assert.equal(await page.locator("#variables").isHidden(),true);
  // Save and open: first as another browser does, then with the file picker.
  await page.locator('[data-lang="py"]').click();await write("print('ほぞん')\n");
  await page.evaluate(()=>{delete window.showSaveFilePicker;delete window.showOpenFilePicker;delete Window.prototype.showSaveFilePicker;delete Window.prototype.showOpenFilePicker;window.showSaveFilePicker=window.showOpenFilePicker=undefined});
  page.removeAllListeners("dialog");page.once("dialog",d=>d.accept("課題1"));
  const [download]=await Promise.all([page.waitForEvent("download"),page.keyboard.press("Control+s")]);
  assert.equal(download.suggestedFilename(),"課題1.py");assert.equal(fs.readFileSync(await download.path(),"utf8"),"print('ほぞん')\n");
  assert.equal(await page.locator(".tab.on .tab-name").innerText(),"課題1.py");
  await source.press("Control+End");await page.keyboard.insertText("#");assert.match(await page.locator(".tab.on .tab-name").innerText(),/●/);
  await page.evaluate(()=>{window.disk={text:"x = 3\n",writes:0};const handle={name:"kadai.py",isSameEntry:async o=>o===handle,getFile:async()=>new File([disk.text],"kadai.py"),createWritable:async()=>({write:async t=>{disk.text=t},close:async()=>{disk.writes++}})};
   window.showOpenFilePicker=async()=>[handle];window.showSaveFilePicker=async()=>{throw new DOMException("","AbortError")}});
  await page.keyboard.press("Control+o");await page.waitForFunction(()=>document.querySelector("#source").value==="x = 3\n");
  await source.press("Control+End");await page.keyboard.insertText("y = 4\n");await page.locator("#saveFile").click();
  await page.waitForFunction(()=>disk.writes===1);assert.equal(await page.evaluate(()=>disk.text),"x = 3\ny = 4\n");assert.equal(await page.locator(".tab.on .tab-name").innerText(),"kadai.py");
  // Tabs: the opened file came beside the other one, and is not opened twice.
  const names=()=>page.locator(".tab-name").allInnerTexts();
  const before2=(await names()).length;assert.ok(before2>=2);
  await page.keyboard.press("Control+o");await page.waitForFunction(()=>document.querySelector("#message").textContent.includes("開いています"));assert.equal((await names()).length,before2);
  await page.locator("#tabNew").click();assert.equal(await source.inputValue(),"");
  page.once("dialog",d=>d.accept("util"));await page.locator(".tab.on .tab-name").dblclick();assert.equal(await page.locator(".tab.on .tab-name").innerText(),"util.py");
  await source.focus();await page.keyboard.insertText("def twice(x):\n    return x * 2\n");
  await page.locator(".tab-name",{hasText:"kadai.py"}).click();assert.equal(await source.inputValue(),"x = 3\ny = 4\n");
  // Undo belongs to the tab.
  await source.press("Control+z");assert.equal(await source.inputValue(),"x = 3\n");await source.press("Control+y");
  await page.locator("#interactive").uncheck();
  await write("from util import twice\nprint('ANS', twice(21))\n");await page.locator("#run").click();await page.waitForFunction(()=>document.querySelector("#output").textContent.includes("ANS 42"));
  await page.waitForFunction(()=>!document.querySelector("#run").disabled);
  await write("from util import twice\nprint(twice(None))\n");await page.locator("#run").click();await page.waitForFunction(()=>/util\.py の2行目/.test(document.querySelector("#runHelpBody").textContent));
  await page.waitForFunction(()=>!document.querySelector("#run").disabled);
  // Everything is there after a restart of the page.
  const open=await names();await page.waitForTimeout(700);await page.reload();await page.waitForFunction(()=>document.querySelector("#source").value.includes("twice(None)"));
  assert.deepEqual(await names(),open);
  page.once("dialog",d=>d.dismiss());await page.locator('[aria-label="util.py を閉じる"]').click();assert.deepEqual(await names(),open);
  page.once("dialog",d=>d.accept());await page.locator('[aria-label="util.py を閉じる"]').click();assert.deepEqual(await names(),open.filter(x=>x!=="util.py"));assert.match(await source.inputValue(),/twice\(None\)/);
  page.on("dialog",d=>d.accept());while((await names()).length>1)await page.locator(".tab.on .tab-close").click();
  await page.locator(".tab.on .tab-close").click();assert.deepEqual(await names(),["program.py"]);
  // A new version: offered, built and opened (GitHub and the build are made up).
  const wanted=[];
  await page.route("**/api/update*",r=>{wanted.push(r.request().method());return r.fulfill({json:r.request().method()==="POST"?"9.9.9":{current:"1.1.0",latest:"9.9.9",notes:"- よくなりました\n- <b>はやい</b>",available:true}})});
  await page.route("**/api/restart",r=>{wanted.push("restart");return r.fulfill({json:true})});
  await page.reload();await page.locator("#update").click();
  assert.match(await page.locator("#updateText").innerText(),/9\.9\.9/);assert.deepEqual(await page.locator("#updateNotes li").allInnerTexts(),["よくなりました","<b>はやい</b>"]);
  await page.locator("#updateGo").click();await page.waitForFunction(()=>document.querySelector("#updateGo").textContent==="開き直す");
  await page.locator("#updateGo").click();await page.waitForFunction(()=>document.querySelector("#updateText").textContent.includes("このタブは閉じて"));
  assert.deepEqual(wanted,["GET","POST","restart"]);
  assert.deepEqual(errors,[]);
 }finally{
  if(browser)await browser.close();
  child.kill("SIGTERM");
  await new Promise(resolve=>{if(child.exitCode!==null||child.signalCode!==null)resolve();else{child.once("exit",resolve);setTimeout(resolve,3000).unref()}});
  fs.rmSync(dir,{recursive:true,force:true});
 }
});
