"use strict";
const $=id=>document.getElementById(id),src=$("source"),out=$("output");
const token=new URLSearchParams(location.search).get("token");
const words={go:"break default func interface select case defer go map struct chan else goto package switch const fallthrough if range type continue for import return var bool byte complex64 complex128 error float32 float64 int int8 int16 int32 int64 rune string uint uint8 uint16 uint32 uint64 uintptr any comparable true false iota nil len cap append make new copy delete clear close panic recover min max print println".split(" "),py:"and as assert async await break class continue def del elif else except False finally for from global if import in is lambda None nonlocal not or pass raise return True try while with yield print input range len list dict set tuple int float str enumerate zip sorted open sum min max".split(" "),c:"auto break case char const continue default do double else enum extern float for goto if int long register return short signed sizeof static struct switch typedef union unsigned void volatile while printf scanf puts fgets malloc calloc realloc free strlen strcmp strcpy NULL FILE include define".split(" "),java:"abstract assert boolean break byte case catch char class const continue default do double else enum extends final finally float for if implements import instanceof int interface long native new null package private protected public return short static super switch synchronized this throw throws transient try void volatile while true false String System println Scanner ArrayList Math".split(" ")};
const unoWords=words.uno="and as break class continue def elif else except False finally for from if import in None not or pass raise return True try while".split(" ");
const isPython=l=>l==="py"||l==="uno";
let lang="py",drafts={},templates={},busy=false,composing=false,saving,muted=false,lastOutput="",polling=false,settingsQueue=Promise.resolve();
async function api(path,body,signal){const options={signal,headers:{"X-Kakisute-Token":token}};if(body!==undefined){options.method="POST";options.headers["Content-Type"]="application/json";options.body=JSON.stringify(body)}const r=await fetch("/api/"+path,options);if(!r.ok){let msg;try{msg=(await r.json()).error}catch{}throw Error(msg||r.statusText)}return r.json()}
function message(s){$("message").textContent=s}
const esc=s=>s.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;");
let renderedCode=null,renderedLang=null,renderedLines=0;
function highlight(force=false){
 const text=src.value;
 if(!force&&renderedCode===text&&renderedLang===lang){position();return}
 renderedCode=text;renderedLang=lang;
 const re=lang==="go"?/(\/\*[\s\S]*?(?:\*\/|$)|\/\/[^\n]*|\x60[\s\S]*?(?:\x60|$)|"(?:\\.|[^"\\\n])*"?|'(?:\\.|[^'\\\n])*'?|\b\d+(?:\.\d+)?\b|\b[A-Za-z_]\w*\b)/g:isPython(lang)?/(#[^\n]*|"""[\s\S]*?(?:"""|$)|'''[\s\S]*?(?:'''|$)|"(?:\\.|[^"\\\n])*"?|'(?:\\.|[^'\\\n])*'?|\b\d+(?:\.\d+)?\b|\b[A-Za-z_]\w*\b)/g:/(\/\*[\s\S]*?(?:\*\/|$)|\/\/[^\n]*|"(?:\\.|[^"\\\n])*"?|'(?:\\.|[^'\\\n])*'?|#[^\n]*|\b\d+(?:\.\d+)?\b|\b[A-Za-z_]\w*\b)/g;
 let last=0,html="";
 for(const m of text.matchAll(re)){const t=m[0];html+=esc(text.slice(last,m.index));let kind=t.startsWith("//")||t.startsWith("/*")||(isPython(lang)&&t.startsWith("#"))?"comment":t.startsWith("#")?"directive":/^[\x60"']/.test(t)?"string":/^\d/.test(t)?"number":words[lang].includes(t)?"keyword":"";
 html+=kind?'<span class="'+kind+'">'+esc(t)+'</span>':esc(t);last=m.index+t.length}
 $("highlight").innerHTML=html+esc(text.slice(last))+"\n";
 const lineCount=text.split("\n").length;
 if(lineCount!==renderedLines){renderedLines=lineCount;$("numbers").textContent=Array.from({length:lineCount},(_,i)=>i+1).join("\n")+"\n"}
 globalThis.KakisuteTools?.paint();syncScroll();position();
}
function syncScroll(){$("highlight").scrollTop=src.scrollTop;$("highlight").scrollLeft=src.scrollLeft;$("numbers").scrollTop=src.scrollTop}
function position(){const lines=src.value.slice(0,src.selectionStart).split("\n");$("position").textContent=(lang==="uno"?board:lang).toUpperCase()+"  |  "+lines.length+":"+([...lines.at(-1)].length+1)}
// The tabs of a language, made when they are first needed.
const Tabs=globalThis.KakisuteTabs;let tabs={},storedTabs={};
function tabsOf(l){return tabs[l]??=Tabs.unpack(l,storedTabs[l],drafts[l]??templates[l]??"")}
function currentTab(){const row=tabsOf(lang);return row.list[row.at]}
function keepText(){currentTab().text=src.value}
function settingsNow(){
 keepText();
 // drafts: what versions without tabs read.
 for(const [l,row] of Object.entries(tabs)){drafts[l]=row.list[row.at].text;storedTabs[l]=Tabs.pack(row)}
 return {lang,board,engine:cEngine,drafts:{...drafts},tabs:{...storedTabs},font:Number($("font").value),theme:$("theme").value,live:$("live").checked};
}
let edits=0,savedEdits=0;
function remember(){edits++;keepText();clearTimeout(saving);saving=setTimeout(save,400);globalThis.KakisuteLive?.schedule()}
function save(){const snapshot=settingsNow(),upTo=edits;settingsQueue=settingsQueue.catch(()=>{}).then(()=>api("settings",snapshot)).then(()=>{savedEdits=upTo}).catch(e=>message(e.message));return settingsQueue}
function switchLang(next,text,kind="command",at=undefined){
 hideCompletion();hint.hidden=true;nativeBefore=null;
 if(historyReady){
  const old=activeHistory();old?.sync(editorState());old?.breakGroup();
 }
 keepText();currentTab().scroll=src.scrollTop;const left=currentTab();lang=next;
 if(at!==undefined)tabsOf(next).at=at;
 const now=currentTab(),h=now.history??=newHistory(now.text);
 if(text!==undefined&&text!==h.current.text){
  h.record({text,start:text.length,end:text.length,direction:"none"},h.current,kind);
 }
 restoreEditorState(h.current);if(now!==left)src.scrollTop=now.scroll||0;
 for(const b of document.querySelectorAll("[data-lang]"))b.classList.toggle("active",b.dataset.lang===lang);
 boardControls();highlight();remember();globalThis.KakisuteTools?.schedule();historyButtons();
}
// The Arduino tab has its own port field and starts without the interactive mode,
// so that a program can simply be run again.
let controls="pc";const controlValues={pc:{args:"",interactive:true},uno:{args:"",interactive:false}};
let board="uno";const Boards=globalThis.KakisuteBoards;
for(const [id,b] of Object.entries(Boards.boards)){const o=document.createElement("option");o.value=id;o.textContent=b.name;$("board").append(o)}
let samples=globalThis.KakisuteSamples;
function showSamples(){
 const groups=new Map(globalThis.KakisuteSampleGroups.map(name=>{const g=document.createElement("optgroup");g.label=name;return [name,g]}));
 samples.forEach((s,i)=>{const o=document.createElement("option");o.value=i;o.textContent=s.name;groups.get(globalThis.KakisuteSampleGroup(s.name)).append(o)});
 $("samples").replaceChildren($("samples").options[0],...[...groups.values()].filter(g=>g.children.length));
}
const unoTemplate=()=>templates["uno-first"]??(templates["uno-first"]=templates.uno);
// Names, samples and limits follow the board. An untouched first program does too.
function useBoard(id,quiet){
 if(!Boards.boards[id])id="uno";
 const first=unoTemplate(),old=templates.uno,micro=id!=="uno";
 board=id;$("board").value=id;samples=Boards.samples(id)??globalThis.KakisuteSamples;showSamples();
 templates.uno=micro?samples[0].code:first;words.uno=micro?Boards.keywords:unoWords;
 engine.setBoard(Boards.dataset(id));globalThis.KakisuteErrorDetails.setMicropython(micro);
 // Tabs in the background that still hold the first program.
 for(const t of tabs.uno?.list??[])if(t.text===old&&!t.file&&!(lang==="uno"&&t===currentTab())){t.text=templates.uno;t.history=null}
 if(quiet)return;
 if(lang==="uno"&&src.value===old)switchLang("uno",templates.uno);else if(lang==="uno")highlight(true);
 boardControls();globalThis.KakisuteTools?.schedule();save();
}
$("board").onchange=()=>useBoard($("board").value);
// How C runs. "auto" lasts until a button is clicked; the button in use is always lit.
let cEngine="auto",autoEngine="pycc";
function showEngine(){const used=cEngine==="auto"?autoEngine:cEngine;for(const b of document.querySelectorAll("[data-engine]")){b.classList.toggle("active",b.dataset.engine===used);b.setAttribute("aria-pressed",b.dataset.engine===used)}}
for(const b of document.querySelectorAll("[data-engine]"))b.onclick=()=>{cEngine=b.dataset.engine;showEngine();save();globalThis.KakisuteTools?.recheck();message(cEngine==="pycc"?"内蔵の pycc で動かします":"パソコンの gcc / clang で動かします")};
const unoosEdition=document.documentElement.dataset.edition==="unoos";
showSamples();
$("samples").onchange=()=>{
 const s=samples[$("samples").value];$("samples").value="";if(!s||lang!=="uno")return;
 replace(s.code,0,src.value.length,0);src.scrollTop=0;globalThis.KakisuteFiles.forget();globalThis.KakisuteTools?.schedule();message("「"+s.name+"」を開きました（戻すで元のコードに戻ります）");
};
// Show whether a board is plugged in. This only lists ports and opens none.
let boardTimer,boardLook=0;
async function watchBoards(){
 clearTimeout(boardTimer);const look=++boardLook,status=$("boardStatus");
 status.hidden=lang!=="uno";if(lang!=="uno")return;
 if(!document.hidden&&!busy)try{
  const found=await api("boards");if(look!==boardLook)return;
  const names=found.map(x=>x.name),fitting=found.filter(x=>Boards.fits(board,x.kind)),list=$("ports");
  if(list.dataset.names!==names.join("\n")){
   list.dataset.names=names.join("\n");list.replaceChildren(...names.map(name=>{const o=document.createElement("option");o.value=name;return o}));
   // One board that can only be another kind: change to it. "usb" may be anything.
   if(found.length===1&&!fitting.length){const other=Object.keys(Boards.boards).find(id=>Boards.fits(id,found[0].kind));if(other){message("つないだボードに合わせて「"+Boards.boards[other].name+"」にしました");useBoard(other);return}}
  }
  const text=!found.length?"○ ボードをUSBでつないでください":!fitting.length?"○ 別のボードがつながっています":fitting.length===1?(fitting[0].kind==="wifi"?"📶 無線: "+fitting[0].name:"● 接続中"):"● "+fitting.length+"台を接続中";
  if(status.textContent!==text)status.textContent=text;
  status.classList.toggle("connected",fitting.length>0);status.title=fitting.map(x=>x.name).join(", ");
 }catch{if(look!==boardLook)return}
 boardTimer=setTimeout(watchBoards,3000);
}
function openSetup(){
 if(busy){message("実行中です。先に停止してください");return}
 const port=$("args").value||$("boardStatus").title;
 $("setupBoard").textContent=$("boardStatus").classList.contains("connected")&&!/^[\d.]+$/.test(port)?"書き込む先: "+Boards.boards[board].name+"（"+port+"）":(board.startsWith("pico")?"書き込む先: "+Boards.boards[board].name+"（BOOTSEL ボタンを押したままUSBケーブルでつなぎます）":"⚠ "+Boards.boards[board].name+" が見つかりません。USBケーブルでつないでください。");
 for(const e of document.querySelectorAll("#setupForm fieldset"))e.hidden=!Boards.boards[board].radio;
 $("setupWifi").hidden=!Boards.boards[board].radio;$("setupTime").textContent=board==="uno"?"約30秒":board.startsWith("pico")?"約20秒":"1〜3分";
 $("setupError").textContent="";$("setupFormat").checked=false;$("setupDialog").showModal();
}
async function setup(write){
 const body={write,board,format:$("setupFormat").checked,port:$("args").value.trim(),...(Boards.boards[board].radio?{wifiName:$("wifiName").value,wifiPass:$("wifiPass").value,linkPass:$("linkPass").value}:{})};
 if(busy)return;
 if(body.format&&!confirm("ボードに保存したファイルがすべて消えます。初期化しますか？"))return;
 ran={lang:"uno",code:""};runEpoch++;runRequest=true;setBusy(true);$("stop").disabled=true;
 try{
  await api("setup",{setup:body});
  $("wifiPass").value=$("linkPass").value="";$("setupDialog").close();muted=false;lastOutput="";out.textContent="";$("vmMemory").hidden=true;renderRunHelp();runRequest=false;await poll();
 }catch(e){runRequest=false;setBusy(false);$("setupError").textContent=e.message}
}
if(unoosEdition){
 $("flash").hidden=false;$("flash").onclick=openSetup;$("file").accept=".py,.txt";
 $("setupClose").onclick=()=>$("setupDialog").close();$("setupWrite").onclick=()=>setup(true);$("setupWifi").onclick=()=>setup(false);
 $("setupForm").onsubmit=e=>e.preventDefault();
 $("wifiShow").onchange=()=>{$("wifiPass").type=$("linkPass").type=$("wifiShow").checked?"text":"password"};
}
function boardControls(){
 const next=lang==="uno"?"uno":"pc",args=$("args"),interactive=$("interactive");
 if(next!==controls){controlValues[controls]={args:args.value,interactive:interactive.checked};controls=next;args.value=controlValues[next].args;interactive.checked=controlValues[next].interactive}
 args.placeholder=next==="uno"?"ポート（空欄なら自動で探します）":"コマンドライン引数";args.setAttribute("aria-label",next==="uno"?"ボードのポート":"コマンドライン引数");
 interactive.disabled=!isPython(lang);$("boardSave").hidden=$("samples").hidden=$("boardChoice").hidden=next!=="uno";$("draw").hidden=next!=="uno"||board!=="uno";$("engineChoice").hidden=lang!=="c";$("interactiveChoice").hidden=!isPython(lang);$("liveChoice").hidden=lang==="uno";globalThis.KakisuteGuideLinks?.follow();globalThis.KakisuteTabBar?.paint();globalThis.KakisuteVariables?.refresh();if(next==="uno")args.setAttribute("list","ports");else args.removeAttribute("list");watchBoards();
}
function replace(text,start=src.selectionStart,end=src.selectionEnd,caret=text.length){
 return trackEdit(()=>{
  src.focus();src.setRangeText(text,start,end,"end");
  src.setSelectionRange(start+caret,start+caret);
  src.dispatchEvent(new Event("input",{bubbles:true}));
  highlight();remember();
 });
}
function applyTheme(value){
 const theme=[...$("theme").options].some(x=>x.value===value)?value:"dark";
 document.documentElement.dataset.theme=theme;$("theme").value=theme;
}
function font(){for(const e of [src,$("highlight"),$("numbers")])e.style.fontSize=$("font").value+"px";highlight()}
function setBusy(v){if(busy===v)return;busy=v;$("run").disabled=v;$("step").disabled=v;$("trace").disabled=v;$("stop").disabled=!v}
// The body of an explanation: the line, causes, steps, an example and a fix.
function errorBody(original,line,language,code,found){
 const d=found?.source==="pycc"?globalThis.KakisuteErrorDetails.fromPycc(found,code):globalThis.KakisuteErrorDetails.detail({message:original,line,lang:language,code},engine),box=document.createElement("div");
 const add=(tag,text,name="",parent=box)=>{const e=document.createElement(tag);e.textContent=text;if(name)e.className=name;parent.append(e);return e};
 box.className="error-body";
 if(d.source.trim())add("code",line+" | "+d.source,"error-line");
 if(d.values){add("b","止まったときの変数の値");add("pre",d.values)}
 if(d.flow){add("b","呼び出しの流れ");add("pre",d.flow)}
 if(d.causes.length){add("b","見つかった原因");const ul=add("ul","");for(const x of d.causes)add("li",x,"",ul)}
 if(d.fix){
  const b=add("button","✎ "+d.fix.label,"error-fix");b.type="button";
  b.onclick=e=>{e.stopPropagation();if(lang!==language||src.value!==code){message("コードが変わったため、自動では直せません");return}
   const at=code.split("\n").slice(0,line).join("\n").length+(d.fix.code.length-code.length);replace(d.fix.code,0,code.length,Math.max(0,at));globalThis.KakisuteTools?.schedule();message("直しました（戻す / Ctrl・Cmd + Z で元に戻せます）")};
 }
 if(d.steps.length){add("b","直し方");const ol=add("ol","");for(const x of d.steps)add("li",x,"",ol)}
 if(d.words?.length){add("b","ことば");const dl=add("ul","");for(const w of d.words)add("li",w.word+" … "+w.meaning,"",dl)}
 if(d.good){add("b","正しい例");add("pre",d.good)}
  if(unoosEdition&&language==="uno"&&/書き込|書き込まれて|単体版/.test(original)){const b=add("button","⚡ ボードに書き込む","error-fix");b.type="button";b.onclick=openSetup}
 return box;
}
let ran={lang:"",code:""};
let lastHelpKey="";
function renderRunHelp(stderr="",failure="",found=null){
 const key=stderr+"\u0000"+failure+"\u0000"+JSON.stringify(found);if(key===lastHelpKey)return;lastHelpKey=key;
 const panel=$("runHelp"),body=$("runHelpBody"),hints=found?.length?found.map(d=>({original:d.message,jp:d.message,line:d.line,severity:d.severity,found:d})):globalThis.KakisuteErrorHelp.runtimeHints(stderr,failure,ran.lang,Object.keys(ran.files||{}));
 panel.hidden=!hints.length;body.replaceChildren();
 for(const h of hints){
  const item=document.createElement("article"),jp=document.createElement("div"),en=document.createElement("small");
  jp.className=h.severity;jp.textContent=(h.severity==="warning"?"警告":"エラー")+(h.line?"（"+(h.file?h.file+" の":"")+h.line+"行目）":"")+"： "+h.jp;
  en.textContent="原文: "+h.original;item.append(jp,errorBody(h.original,h.line,ran.lang,h.file?ran.files[h.file]:ran.code,h.found));if(!h.found)item.append(en);body.append(item)
 }
}
// Short programs end at once: look often at first, then less.
let runStart=0;
const pollDelay=()=>{const t=performance.now()-runStart;return t<1000?25:t<3000?100:250};
let pollTimer=null,runRequest=false,runEpoch=0,pollAgain=false;
// Format only complete, bounded VM reports. Leave partial serial chunks intact.
function memoryReport(output){
 return output.replace(/VM pools \(last run; not total RAM\)\r?\nStrings B: (\d+)\/(\d+) \(peak (\d+)\)\r?\nBytes arena B: (\d+)\/(\d+) \(peak (\d+)\)\r?\nCollection cells: (\d+)\/(\d+) \(peak (\d+)\)/g,
 (raw,...args)=>{
  const rows=["文字列","バイトデータ","リスト・辞書"].map((label,i)=>{
   const [used,cap,peak]=args.slice(i*3,i*3+3).map(Number);
   if(!cap||cap>65535||used>peak||peak>cap)return null;
   const n=Math.round(10*used/cap);
   return label+"  "+"■".repeat(n)+"□".repeat(10-n)+"  "+used+"/"+cap+(i===2?" セル":" B")+"（最大 "+peak+"）";
  });
  return rows.includes(null)?raw:"直前の実行で使ったメモリ（UNO全体の空き容量とは別です）\n"+rows.join("\n");
 }).replace(/^Minimum sampled stack\/heap gap B: (\d+)$/gm,"スタックとヒープの間隔（観測した最小値） $1 B");
}
$("vmMemory").onclick=async()=>{
 try{await api("input",{input:":mem"})}catch(e){message(e.message)}
};
async function poll(){
 if(pageLeaving||runRequest)return;
 if(polling){pollAgain=true;return}
 polling=true;clearTimeout(pollTimer);
 const epoch=runEpoch;
 try{
  const s=await api("status");
  if(epoch!==runEpoch||runRequest)return;
  const output=s.output??"";
  if(output!==lastOutput){
   const atBottom=out.scrollHeight-out.scrollTop-out.clientHeight<40;
   out.textContent=ran.lang==="uno"&&output.includes("VM pools (")?memoryReport(output):output;if(atBottom)out.scrollTop=out.scrollHeight;
   muted=false;lastOutput=output;
  }
  if(!muted)renderRunHelp(s.stderr,s.failure,s.diagnostics);
  if(s.done&&ran.trace){ran.trace=false;if($("message").textContent===stopHint)message("");if(!globalThis.KakisuteVariables.show(s.steps,ran)&&!s.stderr&&!s.failure)message("変数の記録がありません")}
  $("vmMemory").hidden=s.done||ran.lang!=="uno"||!output.endsWith(">>> ")||!output.includes("メモリ確認は :mem");
  setBusy(!s.done);
 }catch(e){message(e.message)}
 finally{
  polling=false;
  if(pollAgain&&!pageLeaving&&!runRequest){pollAgain=false;pollTimer=setTimeout(poll,0)}
  else if(busy&&!pageLeaving&&!runRequest)pollTimer=setTimeout(poll,pollDelay());
 }
}
// Programs for a board mostly never end.
const stopHint="見たいところまで動いたら ■ 停止 を押してください。そこまでの変数の動きが見られます";
async function run(step=false,save=false,trace=false){hideCompletion();hint.hidden=true;if(busy)return;keepText();ran={lang,code:src.value,trace,tab:currentTab(),files:lang==="py"?Tabs.imported(tabsOf(lang)):{}};globalThis.KakisuteLive?.cancel();globalThis.KakisuteVariables?.hide();runEpoch++;runRequest=true;runStart=performance.now();setBusy(true);muted=false;lastOutput="";out.textContent="";$("vmMemory").hidden=true;renderRunHelp();try{const line=src.value.slice(0,src.selectionEnd).split("\n").length;await api("run",{lang,files:ran.files,board,engine:cEngine,code:src.value,args:$("args").value,line:step?line:0,interactive:isPython(lang)&&$("interactive").checked&&!trace,save,trace});if(step){const i=src.value.indexOf("\n",src.selectionEnd);if(i!==-1)src.setSelectionRange(i+1,i+1);position()}message(trace&&ran.lang==="uno"?stopHint:"");runRequest=false;await poll()}catch(e){runRequest=false;setBusy(false);message(e.message)}}
async function readSource(file){
 const data=new Uint8Array(await file.arrayBuffer());
 if(data[0]===0xff&&data[1]===0xfe)return new TextDecoder("utf-16le").decode(data);
 if(data[0]===0xfe&&data[1]===0xff)return new TextDecoder("utf-16be").decode(data);
 try{return new TextDecoder("utf-8",{fatal:true}).decode(data)}
 catch{return new TextDecoder("shift_jis",{fatal:true}).decode(data)}
}
async function loadFile(file,handle=null){try{const text=await readSource(file),next=await api("detect",{code:text,name:file.name,lang});if(next!==lang)switchLang(next);
 // An untouched first program makes room for the file.
 if(!globalThis.KakisuteTabBar.pristine(currentTab())){if(!globalThis.KakisuteTabBar.add(file.name,text))return}else switchLang(lang,text);
 globalThis.KakisuteFiles.opened(file.name,handle)}catch(e){message("ファイルの文字コードを判定できません: "+e.message)}}
async function load(text,name=""){try{const next=await api("detect",{code:text,name,lang});switchLang(next,text);globalThis.KakisuteFiles?.forget();return true}catch(e){message(e.message);return false}}
function printSnippet(){return trackEdit(()=>{const t={py:"print()",uno:"print()",c:'printf("\\n");',java:"System.out.println();",go:"fmt.Println()"}[lang];replace(t,src.selectionStart,src.selectionEnd,t.indexOf("(")+1);if(lang==="go")addGoImport("fmt")})}
const engine=globalThis.KakisuteCompletion;
const popup=$("suggest"),hint=$("signature");
let completion=null,selected=0,suggestionTimer,accepting=false,signatureCache=null,completionSnapshot=null;
function hideCompletion(){clearTimeout(suggestionTimer);popup.hidden=true;completion=null;completionSnapshot=null}
function caretPoint(){
 const cs=getComputedStyle(src),m=$("caretMeasure"),pre=src.value.slice(0,src.selectionStart),mark=document.createElement("span");
 m.style.fontFamily=cs.fontFamily;m.style.fontSize=cs.fontSize;m.style.lineHeight=cs.lineHeight;m.style.letterSpacing=cs.letterSpacing;
 mark.textContent="\u200b";m.replaceChildren(document.createTextNode(pre),mark);
 const r=mark.getBoundingClientRect(),base=m.getBoundingClientRect();
 return {x:r.left-base.left+parseFloat(cs.paddingLeft)-src.scrollLeft,y:r.top-base.top+parseFloat(cs.paddingTop)-src.scrollTop,h:parseFloat(cs.lineHeight)};
}
function placePopups(){
 if(popup.hidden&&hint.hidden)return;
 const p=caretPoint(),box=src.parentElement,w=box.clientWidth,h=box.clientHeight;
 function place(el,y){el.style.left=Math.max(0,Math.min(p.x,w-el.offsetWidth-4))+"px";el.style.top=Math.max(0,Math.min(y,h-el.offsetHeight-4))+"px"}
 if(!popup.hidden){
  // Never cover the line being written: shrink on the roomier side instead.
  popup.style.maxHeight="";
  const below=p.y+p.h+3,up=p.y-3,down=h-below-4,under=popup.offsetHeight<=down||down>=up;
  if(popup.offsetHeight>(under?down:up))popup.style.maxHeight=Math.max(56,under?down:up)+"px";
  place(popup,under?below:up-popup.offsetHeight);
 }
 if(!hint.hidden){const above=p.y-hint.offsetHeight-4;place(hint,above>=0?above:(!popup.hidden?parseFloat(popup.style.top)+popup.offsetHeight+4:p.y+p.h+3))}
}
function updateSignature(){
 if(composing||document.activeElement!==src){hint.hidden=true;return}
 const codeText=src.value,caret=src.selectionStart;
 if(signatureCache?.code===codeText&&signatureCache.lang===lang&&signatureCache.caret===caret){
  hint.hidden=!signatureCache.row;
  return;
 }
 const row=engine.signature(lang,codeText,caret,words[lang]);
 signatureCache={code:codeText,lang,caret,row};
 hint.hidden=!row;
 if(!row)return;
 const code=document.createElement("code"),desc=document.createElement("small");
 code.textContent=row.signature;
 desc.textContent="引数 "+(row.arg+1)+(row.description?" · "+row.description:"")+(row.detail?" · "+row.detail:"");
 hint.replaceChildren(code,desc);placePopups();
}
function choose(i){
 if(!completion||!completion.rows.length)return;
 selected=(i+completion.rows.length)%completion.rows.length;
 for(const [index,el] of Array.from(popup.children).entries())el.setAttribute("aria-selected",String(index===selected));
 popup.children[selected]?.scrollIntoView({block:"nearest"});
}
function addGoImport(path){
 const addition=engine.missingGoImport(src.value,path);
 if(!addition)return;
 const cursor=src.selectionStart,code=src.value;
 accepting=true;
 try{replace(code.slice(0,addition.offset)+addition.text+code.slice(addition.offset),0,code.length,cursor+(addition.offset<=cursor?addition.text.length:0))}
 finally{accepting=false}
 message("追加: import "+path);
}
function acceptCompletion(index=selected){
 if(!completion||composing)return;
 if(!completionSnapshot||completionSnapshot.code!==src.value||completionSnapshot.lang!==lang||completionSnapshot.caret!==src.selectionStart||src.selectionStart!==src.selectionEnd){hideCompletion();return;}
 return trackEdit(()=>{
 const {start,end,rows}=completion,row=rows[index];
 if(!row)return;
 if(lang!=="c"||row.insert!==undefined){
  const edit=engine.acceptEdit(lang,src.value,start,end,row);
  hideCompletion();accepting=true;
  try{replace(edit.text,0,src.value.length,edit.start);src.setSelectionRange(edit.start,edit.end)}finally{accepting=false}
  if(edit.added.length)message("追加: "+(lang==="c"?"#include ":"import ")+edit.added.join(", "));
  position();updateSignature();
  // Continue with the module's names or the argument's values.
  if(edit.start===edit.end)complete(false);
  return;
 }
 const existing=src.value.slice(end).match(/^\s*\(/);
 let text=row.name,caret=text.length;
 if(row.call&&!existing){text+="()";caret++}
 hideCompletion();accepting=true;
 try{replace(text,start,end,caret);if(row.call&&existing)src.setSelectionRange(start+row.name.length+existing[0].length,start+row.name.length+existing[0].length)}
 finally{accepting=false}
 if(lang==="c"&&row.detail){
  const addition=engine.missingHeader(src.value,row.detail);
  if(addition){
   const cursor=src.selectionStart;
   const next=src.value.slice(0,addition.offset)+addition.text+src.value.slice(addition.offset);
   accepting=true;
   try{replace(next,0,src.value.length,cursor+(addition.offset<=cursor?addition.text.length:0))}
   finally{accepting=false}
   message("追加: "+addition.text.trim());
  }
 }
 position();updateSignature();
 });
}
function complete(force=true){
 clearTimeout(suggestionTimer);
 if(composing||src.selectionStart!==src.selectionEnd||document.activeElement!==src){hideCompletion();return}
 completion=engine.complete(lang,src.value,src.selectionStart,words[lang],force);
 popup.replaceChildren();
 if(!completion){hideCompletion();updateSignature();return}
 completionSnapshot={code:src.value,lang,caret:src.selectionStart};
 for(const [i,row] of completion.rows.entries()){
  const button=document.createElement("button"),name=document.createElement("span"),meta=document.createElement("span");
  button.type="button";button.setAttribute("role","option");button.tabIndex=-1;name.textContent=row.label||row.name+(row.call?"()":"");
  meta.className="detail";meta.textContent=row.detail||row.kind;button.append(name,meta);
  if(row.description){const desc=document.createElement("span");desc.className="desc";desc.textContent=row.description;button.append(desc)}
  button.addEventListener("mousedown",e=>e.preventDefault());button.addEventListener("click",()=>acceptCompletion(i));button.addEventListener("mousemove",e=>{/* A list that opens under a still pointer chooses nothing. */if(!e.movementX&&!e.movementY||selected===i)return;selected=i;for(const [n,el] of Array.from(popup.children).entries())el.setAttribute("aria-selected",String(n===i))});popup.append(button);
 }
 popup.hidden=false;popup.scrollTop=0;choose(0);placePopups();updateSignature();
}
// Full-width letters and signs outside text and comments are slips of the Japanese input.
function narrow(typed){
 const plain=typed&&engine.halfWidth(typed);if(!plain)return;
 // After the history has recorded what was typed, so that undo can bring it back.
 setTimeout(()=>{
  const at=src.selectionStart,from=at-typed.length;
  if(composing||at!==src.selectionEnd||src.value.slice(from,at)!==typed||engine.inText(lang,src.value.slice(0,from)))return;
  replace(plain,from,at);position();updateSignature();scheduleCompletion();
 },0);
}
function scheduleCompletion(){clearTimeout(suggestionTimer);if(!composing&&!accepting&&!restoringHistory){complete(false)}}
src.addEventListener("input",e=>{remember();if(!composing){highlight();hideCompletion();updateSignature();if(!e.isComposing&&e.inputType==="insertText")narrow(e.data);if(!e.isComposing&&/^(insertText|deleteContentBackward|deleteContentForward)$/.test(e.inputType||""))scheduleCompletion()}});src.addEventListener("scroll",()=>{syncScroll();placePopups()});src.addEventListener("click",()=>{position();hideCompletion();updateSignature()});src.addEventListener("keyup",e=>{position();if(!composing&&["ArrowLeft","ArrowRight","Home","End"].includes(e.key)){hideCompletion();updateSignature()}else if(!composing)updateSignature()});src.addEventListener("blur",()=>{hideCompletion();hint.hidden=true});src.addEventListener("compositionstart",()=>{composing=true;hideCompletion();hint.hidden=true;src.classList.add("composing")});src.addEventListener("compositionend",e=>{composing=false;src.classList.remove("composing");narrow(e.data);highlight();remember();updateSignature();scheduleCompletion()});window.addEventListener("resize",placePopups);
src.addEventListener("keydown",e=>{if(e.isComposing||composing||e.keyCode===229||e.ctrlKey||e.metaKey||e.altKey)return;const a=src.selectionStart,b=src.selectionEnd,s=src.value;const line=s.slice(0,a).split("\n").at(-1),indent=line.match(/^\s*/)[0];
 if(!popup.hidden&&completion){
  // Nobody asked for this list: the way up stays free.
  if(completion.passive&&e.key==="ArrowUp"&&selected===0){hideCompletion();return}
  if(e.key==="ArrowDown"||e.key==="ArrowUp"){e.preventDefault();choose(selected+(e.key==="ArrowDown"?1:-1));return}
  if(e.key==="Tab"&&!e.shiftKey){e.preventDefault();acceptCompletion();return}
  if(["Enter","ArrowLeft","ArrowRight","Home","End","PageUp","PageDown"].includes(e.key))hideCompletion();
 }
 if(e.key==="Escape"){hideCompletion();hint.hidden=true;return}
 if(e.key==="Tab"){e.preventDefault();replace(" ".repeat(4-(line.length%4)));return}
 if(e.key==="Enter"){e.preventDefault();hideCompletion();const edit=engine.newlineEdit(lang,s,a,b);replace(edit.text,edit.start,edit.end,edit.caret);if(isPython(lang))scheduleCompletion();return}
 const pair=engine.pairEdit(lang,s,a,b,e.key);
 if(pair){
  e.preventDefault();hideCompletion();
  if(pair.move!==undefined){src.setSelectionRange(pair.move,pair.move);position();updateSignature();return}
  setTimeout(()=>{if((isPython(lang)||lang==="c")&&e.key==="("&&document.activeElement===src)scheduleCompletion()},0);
  trackEdit(()=>{replace(pair.text,pair.start,pair.end,pair.caret);if(pair.selection)src.setSelectionRange(pair.start+pair.selection[0],pair.start+pair.selection[1],src.selectionDirection)});
  position();updateSignature();return
 }
 if(e.key==="Backspace"&&a===b&&a>0&&/^ +$/.test(line)){e.preventDefault();replace("",a-(line.length%4||4),a);if(isPython(lang))scheduleCompletion();}
});
$("run").onclick=()=>run();$("boardSave").onclick=()=>run(false,true);$("step").onclick=()=>run(true);$("stop").onclick=()=>api("stop",{}).catch(e=>message(e.message));$("paste").onclick=async()=>{try{await load(await navigator.clipboard.readText())}catch(e){message("クリップボードを読み込めません: "+e.message)}};$("file").onchange=async()=>{for(const f of [...$("file").files])await loadFile(f);$("file").value=""};
document.addEventListener("dragover",e=>e.preventDefault());document.addEventListener("drop",async e=>{e.preventDefault();// The list is empty after the first wait.
 const dropped=[...e.dataTransfer.items].filter(x=>x.kind==="file").map(x=>[x.getAsFile(),x.getAsFileSystemHandle?.().catch(()=>null)]);for(const [f,asked] of dropped){const handle=await asked||null;if(f)await globalThis.KakisuteFiles.openOne(f,handle)}});
$("clear").onclick=()=>{if(!historyReady||composing||src.value===templates[lang])return;switchLang(lang,templates[lang],"clear");globalThis.KakisuteFiles.forget();message("クリアしました（戻す / Ctrl・Cmd + Z で復元）")};
$("vscode").onclick=()=>api("vscode",{lang,code:src.value}).then(p=>message("保存: "+p)).catch(e=>message(e.message));$("font").onchange=()=>{font();remember()};$("theme").onchange=()=>{applyTheme($("theme").value);if(initialized)save()};$("clearOutput").onclick=()=>{out.textContent="";$("vmMemory").hidden=true;muted=true;renderRunHelp()};$("stdin").onsubmit=async e=>{e.preventDefault();if(globalThis.KakisuteLive.answer($("input").value)){$("input").value="";return}try{await api("input",{input:$("input").value});$("input").value=""}catch(e){message(e.message)}};
for(const b of document.querySelectorAll("[data-lang]"))b.onclick=()=>switchLang(b.dataset.lang);
document.addEventListener("keydown",e=>{if(document.querySelector("dialog[open]")||e.isComposing||composing||e.keyCode===229||!(e.ctrlKey||e.metaKey))return;const k=e.key.toLowerCase();let action;if(e.shiftKey){action={enter:()=>run()," ":()=>run(true),v:()=>$("vscode").click(),p:()=>$("paste").click(),c:()=>$("clear").click()}[k]}else{action={p:printSnippet," ":()=>{src.focus();complete(true)}}[k]}if(action){e.preventDefault();action()}});

// The browser's native undo stack cannot reliably include our programmatic
// edits. Track ordinary input and editor commands in one history per tab.
const {History}=globalThis.KakisuteHistory;
let historyReady=false,historyDepth=0,historyBefore=null,nativeBefore=null,compositionBefore=null,restoringHistory=false;
function editorState(){return {text:src.value,start:src.selectionStart,end:src.selectionEnd,direction:src.selectionDirection}}
function newHistory(text){return new History({text,start:text.length,end:text.length,direction:"none"})}
function activeHistory(){return currentTab().history}
function historyButtons(){
 const h=activeHistory();
 $("undo").disabled=!historyReady||composing||!h?.canUndo;
 $("redo").disabled=!historyReady||composing||!h?.canRedo;
}
function breakHistoryGroup(){activeHistory()?.breakGroup()}
function trackEdit(fn){
 if(!historyReady||restoringHistory)return fn();
 const outer=historyDepth===0;
 if(outer){historyBefore=editorState();breakHistoryGroup();nativeBefore=null}
 historyDepth++;
 try{return fn()}finally{
  historyDepth--;
  if(outer){activeHistory()?.record(editorState(),historyBefore,"command");historyBefore=null;historyButtons()}
 }
}
function restoreEditorState(s){
 src.value=s.text;src.focus();src.setSelectionRange(s.start,s.end,s.direction||"none");
}
function undoRedo(redo=false){
 if(!historyReady||composing||historyDepth)return;
 const h=activeHistory(),s=redo?h?.redo(editorState()):h?.undo(editorState());
 if(!s)return;
 nativeBefore=null;hideCompletion();hint.hidden=true;
 restoringHistory=true;
 try{restoreEditorState(s);src.dispatchEvent(new Event("input",{bubbles:true}))}
 finally{restoringHistory=false}
 historyButtons();updateSignature();
}
src.addEventListener("beforeinput",e=>{
 if(!historyReady||restoringHistory||historyDepth||composing||e.isComposing)return;
 if(e.inputType==="historyUndo"||e.inputType==="historyRedo"){
  if(e.cancelable){e.preventDefault();undoRedo(e.inputType==="historyRedo")}
  else nativeBefore={state:editorState(),kind:e.inputType};
  return;
 }
 nativeBefore={state:editorState(),kind:e.inputType||""};
});
src.addEventListener("input",e=>{
 if(!historyReady||restoringHistory||historyDepth||composing||e.isComposing)return;
 const pending=nativeBefore;nativeBefore=null;
 if(pending?.kind==="historyUndo"||pending?.kind==="historyRedo"){
  restoringHistory=true;
  try{restoreEditorState(pending.state)}finally{restoringHistory=false}
  undoRedo(pending.kind==="historyRedo");return;
 }
 activeHistory()?.record(editorState(),pending?.state,pending?.kind||e.inputType||"");
 historyButtons();
});
src.addEventListener("compositionstart",()=>{
 if(!historyReady)return;
 breakHistoryGroup();nativeBefore=null;compositionBefore=editorState();historyButtons();
});
src.addEventListener("compositionend",()=>{
 if(!historyReady)return;
 const before=compositionBefore;compositionBefore=null;nativeBefore=null;
 activeHistory()?.record(editorState(),before||undefined,"composition");
 historyButtons();
});
src.addEventListener("pointerdown",()=>{breakHistoryGroup();hideCompletion()});
src.addEventListener("keydown",e=>{
 if(["ArrowLeft","ArrowRight","ArrowUp","ArrowDown","Home","End","PageUp","PageDown"].includes(e.key))breakHistoryGroup();
 if(e.isComposing||composing||e.keyCode===229||e.altKey||!(e.ctrlKey||e.metaKey))return;
 const k=e.key.toLowerCase();
 if(k==="z"||k==="y"&&!e.shiftKey){e.preventDefault();e.stopPropagation();undoRedo(k==="y"||e.shiftKey)}
});
$("undo").onclick=()=>undoRedo();
$("redo").onclick=()=>undoRedo(true);
for(const id of ["undo","redo"]){$(id).addEventListener("mousedown",e=>e.preventDefault())}


// Native clipboard events keep clipboard access within the user's action.
// When a range is selected, leave the ordinary browser cut behavior intact.
src.addEventListener("cut",e=>{
 if(!historyReady||composing||src.selectionStart!==src.selectionEnd||!e.clipboardData)return;
 const edit=globalThis.KakisuteLineCommands.cutLine(src.value,src.selectionStart);
 if(edit.start===edit.end&&src.value==="")return;
 try{e.clipboardData.setData("text/plain",edit.clipboard)}catch{return}
 e.preventDefault();hideCompletion();hint.hidden=true;
 replace("",edit.start,edit.end,edit.caret-edit.start);
});
async function cutFromToolbar(){
 if(!historyReady||composing)return;
 const before=editorState(),language=lang;
 const edit=before.start!==before.end
  ?{start:before.start,end:before.end,caret:before.start,clipboard:before.text.slice(before.start,before.end)}
  :globalThis.KakisuteLineCommands.cutLine(before.text,before.start);
 if(before.text==="")return;
 try{
  await navigator.clipboard.writeText(edit.clipboard);
 }catch(e){
  message("クリップボードに書き込めません。Ctrl / Cmd + X を試してください。");return;
 }
 // A permission prompt or asynchronous clipboard write must not delete
 // different text if the user edits or changes languages meanwhile.
 if(lang!==language||src.value!==before.text||src.selectionStart!==before.start||src.selectionEnd!==before.end){
  message("クリップボードにコピーしました。編集中の内容が変わったためカットは中止しました。");return;
 }
 hideCompletion();hint.hidden=true;
 replace("",edit.start,edit.end,edit.caret-edit.start);
}
for(const id of ["cut","comment"]){
 $(id).addEventListener("mousedown",e=>e.preventDefault());
}
$("cut").onclick=cutFromToolbar;
$("comment").onclick=()=>toggleLineComment();
function toggleLineComment(){
 if(!historyReady||composing)return;
 const edit=globalThis.KakisuteLineCommands.toggleComment(src.value,src.selectionStart,src.selectionEnd,lang,src.selectionDirection);
 if(!edit)return;
 hideCompletion();hint.hidden=true;
 trackEdit(()=>{
  replace(edit.text,edit.start,edit.end);
  src.setSelectionRange(edit.selectionStart,edit.selectionEnd,edit.direction);
 });
 position();updateSignature();
}
src.addEventListener("keydown",e=>{
 if(e.isComposing||composing||e.keyCode===229||e.altKey||e.shiftKey||!(e.ctrlKey||e.metaKey))return;
 if(e.key==="/"||e.code==="Slash"){
  e.preventDefault();e.stopPropagation();toggleLineComment();
 }
});

// Keep a live stream to the local app. It survives ordinary background-tab
// timer throttling; the server exits after the last stream disconnects.
let liveController=null,liveRetry=null,pageLeaving=false,initialized=false;
async function openLive(){
 if(pageLeaving||liveController)return;
 const controller=new AbortController();liveController=controller;
 try{
  const r=await fetch("/api/live",{headers:{"X-Kakisute-Token":token},signal:controller.signal,cache:"no-store"});
  if(!r.ok||!r.body)throw Error("Kakisuteとの接続が切れました");
  if(initialized)poll();
  const reader=r.body.getReader();
  try{
   const decoder=new TextDecoder();let buffer="";
   while(true){
    const chunk=await reader.read();if(chunk.done)break;
    buffer+=decoder.decode(chunk.value,{stream:true});
    let boundary;
    while((boundary=buffer.indexOf("\n\n"))>=0){
     const event=buffer.slice(0,boundary);buffer=buffer.slice(boundary+2);
     if(event.includes("event: job"))poll();
    }
   }
  }finally{reader.releaseLock()}
 }catch(e){
  if(!pageLeaving&&e.name!=="AbortError"&&initialized)message("Kakisuteとの接続を再試行しています");
 }finally{
  if(liveController===controller)liveController=null;
  if(!pageLeaving){clearTimeout(liveRetry);liveRetry=setTimeout(openLive,750)}
 }
}
// Browsers let a closing page send 64 KB. With more to save, ask to wait instead.
window.addEventListener("beforeunload",e=>{
 if(!initialized||savedEdits===edits||new Blob([JSON.stringify(settingsNow())]).size<60000)return;
 save();e.preventDefault();
});
window.addEventListener("pagehide",()=>{
 pageLeaving=true;clearTimeout(liveRetry);clearTimeout(saving);clearTimeout(pollTimer);
 if(initialized){
  fetch("/api/settings",{method:"POST",headers:{"X-Kakisute-Token":token,"Content-Type":"application/json"},body:JSON.stringify(settingsNow()),keepalive:true}).catch(()=>{});
 }
 liveController?.abort();liveController=null;
});
window.addEventListener("pageshow",e=>{if(e.persisted){pageLeaving=false;openLive();poll()}});
document.addEventListener("visibilitychange",()=>{if(document.hidden&&initialized)save()});
openLive();
(async()=>{try{const x=await api("settings");templates=x.templates;if(unoosEdition)$("format").hidden=!x.python;drafts=x.settings.drafts;storedTabs=x.settings.tabs||{};$("font").value=String(x.settings.font);applyTheme(x.settings.theme);$("live").checked=!!x.settings.live;lang=x.settings.lang;useBoard(x.settings.board,true);cEngine=x.settings.engine||"auto";autoEngine=x.autoEngine;showEngine();src.value=currentTab().text;currentTab().history=newHistory(src.value);historyReady=true;switchLang(lang);font();initialized=true;poll()}catch(e){message(e.message)}})();
const shortcutsDialog=$("shortcutsDialog");
let shortcutPreviousFocus=null;
$("shortcutsOpen").onclick=()=>{
 if(shortcutsDialog.open)return;
 shortcutPreviousFocus=document.activeElement;
 hideCompletion();hint.hidden=true;
 const mac=/Mac|iPhone|iPad/.test(navigator.userAgentData?.platform||navigator.platform||"");
 for(const key of shortcutsDialog.querySelectorAll("kbd[data-win]"))key.textContent=mac?key.dataset.mac:key.dataset.win;
 shortcutsDialog.showModal();
};
$("shortcutsClose").onclick=()=>shortcutsDialog.close();
shortcutsDialog.addEventListener("close",()=>{if(shortcutPreviousFocus?.isConnected)shortcutPreviousFocus.focus({preventScroll:true});shortcutPreviousFocus=null;});
