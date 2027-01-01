"use strict";
// ⚡ 自動実行: whenever the writing pauses, the lines above the cursor run.
(function(root){
const pause=600;
// What decides the result: {line, key}, or null when there is nothing above the cursor.
function plan(lang,text,caret,args="",files={}){
 const lines=text.split("\n"),line=text.slice(0,caret).split("\n").length-1;
 const above=lines.slice(0,line);if(!above.some(x=>x.trim()))return null;
 // The line being written does not count; C, Java and Go also need what follows.
 const used=lang==="py"?above:[...above,"",...lines.slice(line+1)];
 return {line,above:above.join("\n")+"\n",key:JSON.stringify([lang,args,files,line,used])};
}
// The program's own words, without ours.
const clean=output=>output.replace(/^(?:▶ [^\n]*\n)+/,"").replace(/(?:✓ 完了|■ 停止しました)\n?$/,"");
const api_={plan,clean};
if(typeof module!=="undefined"&&module.exports){module.exports=api_;return}
const box=$("live"),status=$("liveStatus");
let timer=0,request=null,last="",seen="",seenTab=null;
const say=text=>{status.textContent=text};
function cancel(){clearTimeout(timer);request?.abort();request=null;say("");last=""}
function schedule(){
 const tab=currentTab(),same=tab===seenTab&&src.value===seen,moved=tab!==seenTab;seenTab=tab;seen=src.value;
 if(moved)cancel();// Going to another tab is not writing.
 if(!box.checked||same||moved)return;
 clearTimeout(timer);timer=setTimeout(start,pause);
}
async function start(){
 clearTimeout(timer);
 if(!box.checked||lang==="uno"||busy)return;
 if(composing){timer=setTimeout(start,pause);return}
 const files=lang==="py"?Tabs.imported(tabsOf(lang)):{},args=$("args").value,p=plan(lang,src.value,src.selectionStart,args,files);
 if(!p||p.key===last)return;
 last=p.key;request?.abort();const mine=request=new AbortController(),tab=currentTab(),language=lang,code=src.value;
 say("⚡ 動かしています…");
 try{
  const r=await api("auto",{lang,code,line:p.line,args,files},mine.signal);
  if(mine!==request||busy||currentTab()!==tab)return;
  if(r.state==="unfinished"){say("⚡ 書き終わると動きます");return}
  if(r.state==="skipped"){say(r.reason);return}
  say(r.state==="timeout"?"⚡ 時間がかかるので途中で止めました":"⚡ "+p.line+"行目まで");
  ran={lang:language,code,tab,files};lastOutput="";muted=false;out.textContent=clean(r.output);out.scrollTop=out.scrollHeight;
  renderRunHelp(r.stderr,r.state==="timeout"?"":r.failure,r.diagnostics);
  root.KakisuteVariables.show(r.steps,{lang:language,tab,code:p.above},p.line);
 }catch(e){if(mine===request&&e.name!=="AbortError"){say("");message(e.message)}}
}
box.onchange=()=>{cancel();save();seen=src.value;seenTab=currentTab();if(box.checked)start()};
root.KakisuteLive={schedule,cancel};
})(globalThis);
