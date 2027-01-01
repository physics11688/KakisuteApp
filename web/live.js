"use strict";
// ⚡ 自動実行: whenever the writing pauses, the lines above the cursor run.
(function(root){
const pause=600;
// What decides the result: {line, key}, or null when there is nothing above the cursor.
function plan(lang,text,caret,args="",files={},answers=[]){
 const lines=text.split("\n"),line=text.slice(0,caret).split("\n").length-1;
 const above=lines.slice(0,line);if(!above.some(x=>x.trim()))return null;
 // The line being written does not count; C, Java and Go also need what follows.
 const used=lang==="py"?above:[...above,"",...lines.slice(line+1)];
 return {line,above:above.join("\n")+"\n",key:JSON.stringify([lang,args,files,answers,line,used])};
}
// The program's own words, without ours.
const clean=output=>output.replace(/^(?:▶ [^\n]*\n)+/,"").replace(/(?:✓ 完了|■ 停止しました)\n?$/,"");
const api_={plan,clean};
if(typeof module!=="undefined"&&module.exports){module.exports=api_;return}
const box=$("live"),status=$("liveStatus"),reset=$("liveReset"),field=$("input"),usual=field.placeholder;
let timer=0,request=null,last="",seen="",seenTab=null,waiting=false,answered=false;
const answersOf=tab=>tab.answers||[];
// The program waits for an answer: it goes into the usual field, once.
function wait(on,n=0){waiting=on;field.placeholder=on?n+"つ目の入力を書いて Enter（次からは自動で使います）":usual;field.classList.toggle("asked",on)}
const say=text=>{status.textContent=text};
function cancel(){clearTimeout(timer);request?.abort();request=null;say("");last="";wait(false);reset.hidden=true}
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
 const files=lang==="py"?Tabs.imported(tabsOf(lang)):{},args=$("args").value,answers=answersOf(currentTab()),p=plan(lang,src.value,src.selectionStart,args,files,answers);
 if(!p||p.key===last)return;
 last=p.key;request?.abort();const mine=request=new AbortController(),tab=currentTab(),language=lang,code=src.value;
 say("⚡ 動かしています…");
 try{
  const r=await api("auto",{lang,code,line:p.line,args,files,answers},mine.signal);
  if(mine!==request||busy||currentTab()!==tab)return;
  reset.hidden=!answers.length;
  if(r.state==="unfinished"){say("⚡ 書き終わると動きます");return}
  if(r.state==="skipped"){wait(false);say(r.reason);return}
  const asked=document.activeElement===field;wait(r.state==="ask",answers.length+1);
  // After the last answer, back to writing.
  if(asked&&!waiting&&answers.length&&answered)src.focus();answered=false;
  say(waiting?"⚡ 入力待ちです。下の欄に書いてください":r.state==="timeout"?"⚡ 時間がかかるので途中で止めました":"⚡ "+p.line+"行目まで"+(answers.length?"（入力: "+answers.join("、").slice(0,40)+"）":""));
  ran={lang:language,code,tab,files};lastOutput="";muted=false;out.textContent=clean(r.output);out.scrollTop=out.scrollHeight;
  renderRunHelp(r.stderr,r.state==="timeout"?"":r.failure,r.diagnostics);
  const shown={lang:language,tab,code:p.above,waiting};
  if(language!=="java"){root.KakisuteVariables.show(r.steps,shown,p.line);return}
  // Java needs a moment for its variables: the result comes first.
  const text=status.textContent;say(text+"　変数を調べています…");
  const v=await api("auto",{lang,code,line:p.line,args,files,answers,trace:true},mine.signal);
  if(mine!==request||busy||currentTab()!==tab)return;
  say(text);root.KakisuteVariables.show(v.steps,shown,p.line);
 }catch(e){if(mine===request&&!mine.signal.aborted&&e.name!=="AbortError"){say("");message(e.message)}}
}
box.onchange=()=>{cancel();save();seen=src.value;seenTab=currentTab();if(box.checked)start()};
function answer(text){
 if(!waiting||busy||!box.checked)return false;
 const tab=currentTab();tab.answers=[...answersOf(tab),text].slice(-50);answered=true;remember();start();return true;
}
reset.onclick=()=>{currentTab().answers=[];remember();cancel();start();field.focus()};
root.KakisuteLive={schedule,cancel,answer};
})(globalThis);
