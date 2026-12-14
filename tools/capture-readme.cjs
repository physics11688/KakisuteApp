const {chromium}=require("playwright");
const {spawn,execFileSync}=require("node:child_process");
const fs=require("node:fs"),os=require("node:os"),path=require("node:path");
(async()=>{
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),"kakisute-demo-"));
 const child=spawn(path.resolve("kakisute-ui-test"),["--foreground"],{env:{...process.env,XDG_CONFIG_HOME:temp,KAKISUTE_NO_BROWSER:"1"},stdio:["ignore","pipe","pipe"]});
 let browser;
 try{
 const url=await new Promise((resolve,reject)=>{let s="";const timer=setTimeout(()=>reject(Error("startup timeout")),15000);child.stdout.on("data",b=>{s+=b;const m=s.match(/http:\/\/127\.0\.0\.1:\d+\/\?token=[a-f0-9]+/);if(m){clearTimeout(timer);resolve(m[0])}});child.on("error",reject);child.on("exit",reject)});
 browser=await chromium.launch();const page=await browser.newPage({viewport:{width:1440,height:900}});
 await page.goto(url);
 const source=page.locator("#source");await page.waitForFunction(()=>document.querySelector("#source").value.length>0);
 fs.mkdirSync("docs/media",{recursive:true});
 const frame=async n=>{await page.waitForTimeout(350);await page.screenshot({path:path.join(temp,n+".png")})};
 await source.fill("");await source.focus();await frame("01");
 await page.keyboard.type("pri",{delay:100});await page.locator("#suggest").waitFor({state:"visible"});await frame("02");
 await source.press("Tab");await frame("03");
 await page.keyboard.type('"Hello, Kakisute!"');await source.press(")");await frame("04");
 await page.locator("#run").click();await page.waitForFunction(()=>document.querySelector("#output").textContent.includes("Hello, Kakisute!"));await frame("05");
 fs.copyFileSync(path.join(temp,"05.png"),"docs/media/editor.png");
 execFileSync("convert",["-delay","90",path.join(temp,"01.png"),"-delay","180",path.join(temp,"02.png"),"-delay","100",path.join(temp,"03.png"),"-delay","100",path.join(temp,"04.png"),"-delay","250",path.join(temp,"05.png"),"-resize","1100x","-layers","Optimize","-loop","0","docs/media/demo.gif"]);
 }finally{if(browser)await browser.close();child.kill();fs.rmSync(temp,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1});
