"use strict";
(function(){
const status=$("checkStatus"),panel=$("problems"),hover=$("hoverHelp");
let diagnostics=[],snapshot=null,timer,controller,revision=0,hoverTimer,hoverPoint=null,scheduled=null;
const encoder=new TextEncoder();
function ranges(code,items){
 const lines=code.split("\n"),starts=[];let offset=0;
 for(const line of lines){starts.push(offset);offset+=line.length+1}
 const results=[];
 for(const d of items){
  const line=lines[d.line-1];if(line===undefined||!line.length)continue;
  let i=0,n=0,target=Math.max(0,d.column-1);
  for(const char of line){const width=d.unit==="byte"?encoder.encode(char).length:1;if(n+width>target)break;n+=width;i+=char.length}
  if(i>=line.length)i=Math.max(0,line.length-1);
  let size=0;
  if(d.length){for(const c of [...line.slice(i)].slice(0,d.length))size+=c.length}
  else size=line.slice(i).match(/^[\p{L}\p{N}_$]+/u)?.[0].length||([...line.slice(i)][0]?.length??1);
  results.push({...d,start:starts[d.line-1]+i,end:starts[d.line-1]+Math.min(line.length,i+Math.max(1,size))});
 }
 return results;
}
function paint(){
 if(!snapshot||snapshot.lang!==lang||snapshot.code!==src.value)return;
 const marks=ranges(src.value,diagnostics);
 if(!marks.length)return;
 const tree=document.createTreeWalker($("highlight"),NodeFilter.SHOW_TEXT);
 let pos=0,node,nodes=[];
 while(node=tree.nextNode()){nodes.push({node,start:pos,end:pos+node.length});pos+=node.length}
 for(const entry of nodes){
  const hits=marks.filter(d=>d.start<entry.end&&d.end>entry.start);
  if(!hits.length)continue;
  const cuts=[0,entry.node.length];
  for(const d of hits)cuts.push(Math.max(0,d.start-entry.start),Math.min(entry.node.length,d.end-entry.start));
  const points=[...new Set(cuts)].sort((a,b)=>a-b),frag=document.createDocumentFragment();
  for(let i=1;i<points.length;i++){
   const a=points[i-1],b=points[i],text=entry.node.data.slice(a,b),overlap=hits.filter(d=>d.start<entry.start+b&&d.end>entry.start+a);
   if(!overlap.length){frag.append(document.createTextNode(text));continue}
   const span=document.createElement("span");
   span.className=overlap.some(d=>d.severity==="error")?"diag-error":"diag-warning";
   span.textContent=text;frag.append(span);
  }
  entry.node.replaceWith(frag);
 }
}
function renderPanel(){
 panel.replaceChildren();
 for(const d of diagnostics){
  const b=document.createElement("button");b.type="button";b.className=d.severity;
  const own=d.source==="pycc",jp=own?d.message:globalThis.KakisuteErrorHelp.explain(d.message,lang);
  const title=document.createElement("div"),original=document.createElement("small");
  title.textContent=(d.severity==="error"?"エラー":"警告")+" "+d.line+"行目・"+d.column+"列目 — "+(jp||(d.severity==="warning"?"実行できる場合でも、意図した処理になるか確認しましょう。個別の日本語解説は未登録です。":"この場所と直前の行を確認しましょう。"));
  original.textContent="原文: "+d.message;b.append(title);if(!own)b.append(original);const body=errorBody(d.message,d.line,snapshot.lang,snapshot.code,d);
  b.onclick=()=>{if(!snapshot||snapshot.code!==src.value)return;const r=ranges(src.value,[d])[0];if(!r)return;src.focus();src.setSelectionRange(r.start,r.end);src.scrollTop=Math.max(0,(d.line-3)*parseFloat(getComputedStyle(src).lineHeight));syncScroll();position()};
  panel.append(b,body);
 }
 if(!diagnostics.length){const p=document.createElement("span");p.textContent="診断結果なし";panel.append(p)}
}
function clear(){
 const had=diagnostics.length>0||snapshot!==null;
 diagnostics=[];snapshot=null;status.textContent="検査待ち";status.className="";if(had)renderPanel();hover.hidden=true;
}
function schedule(detail=false){
 const code=src.value,language=lang;
 if(!detail&&scheduled?.code===code&&scheduled.lang===language)return;
 clearTimeout(timer);controller?.abort();revision++;const hadMarks=!!snapshot&&snapshot.code===code&&snapshot.lang===language&&diagnostics.length>0;clear();if(hadMarks)highlight(true);
 if(composing){scheduled=null;return}
 scheduled={code,lang:language};
 const id=revision;
 timer=setTimeout(async()=>{
  const own=new AbortController();controller=own;status.textContent="検査中…";
  try{
   const r=await fetch("/api/check",{method:"POST",headers:{"X-Kakisute-Token":token,"Content-Type":"application/json"},body:JSON.stringify({lang:language,board,engine:$("engine").value,code,quick:language==="go"&&!detail}),signal:own.signal});
   const d=await r.json();if(!r.ok)throw Error(d.error||r.statusText);
   if(id!==revision||lang!==language||src.value!==code)return;
   diagnostics=d;snapshot={lang:language,code};
   const errors=d.filter(x=>x.severity==="error").length,warnings=d.length-errors;
   status.textContent=(language==="go"&&!detail?"簡易検査: ":"")+"エラー "+errors+" / 警告 "+warnings;status.className=errors?"error":warnings?"warning":"";
   renderPanel();highlight(true);
  }catch(e){if(id===revision&&e.name!=="AbortError"){status.textContent="検査不可";status.title=e.message}}
 },detail?0:800);
}
function pointOffset(x,y){
 const r=src.getBoundingClientRect(),cs=getComputedStyle(src),lineHeight=parseFloat(cs.lineHeight);
 const line=Math.floor((y-r.top+src.scrollTop-parseFloat(cs.paddingTop))/lineHeight);
 const lines=src.value.split("\n");if(line<0||line>=lines.length)return null;
 const text=lines[line],target=x-r.left+src.scrollLeft-parseFloat(cs.paddingLeft);
 if(target<0)return null;
 const m=$("caretMeasure");m.style.fontFamily=cs.fontFamily;m.style.fontSize=cs.fontSize;m.style.lineHeight=cs.lineHeight;m.style.letterSpacing=cs.letterSpacing;
 let lo=0,hi=text.length;
 function width(n){m.textContent=text.slice(0,n);return m.getBoundingClientRect().width}
 if(target>width(hi)+2)return null;
 while(lo<hi){const mid=Math.floor((lo+hi+1)/2);if(width(mid)<=target)lo=mid;else hi=mid-1}
 return lines.slice(0,line).reduce((a,b)=>a+b.length+1,0)+lo;
}
function showHover(x,y){
 if(composing||!popup.hidden)return;
 const index=pointOffset(x,y);if(index===null){hover.hidden=true;return}
 const d=snapshot&&snapshot.code===src.value?ranges(src.value,diagnostics).find(r=>index>=r.start&&index<r.end):null;
 const row=engine.lookup(lang,src.value,index,words[lang]);
 if(!d&&!row){hover.hidden=true;return}
 hover.replaceChildren();
 if(d){const own=d.source==="pycc",p=document.createElement("div");p.className=d.severity;p.textContent=own?d.message:globalThis.KakisuteErrorHelp.explain(d.message,lang)||(d.severity==="warning"?"実行できる場合でも、意図した処理になるか確認しましょう。":"この場所と直前の行を確認しましょう。");const original=document.createElement("small");original.textContent=own?d.advice:"原文: "+d.message;hover.append(p,original)}
 if(row){const c=document.createElement("code"),p=document.createElement("small");c.textContent=row.signature;p.textContent=[row.description,row.detail].filter(Boolean).join(" · ");hover.append(c,p)}
 hover.hidden=false;
 const rect=src.parentElement.getBoundingClientRect();
 hover.style.left=Math.max(0,Math.min(x-rect.left,rect.width-hover.offsetWidth-4))+"px";
 const below=y-rect.top+18;
 hover.style.top=Math.max(0,Math.min(below+hover.offsetHeight<rect.height?below:y-rect.top-hover.offsetHeight-10,rect.height-hover.offsetHeight))+"px";
}
async function format(){
 if(composing)return;
 const code=src.value,language=lang,button=$("format");
 button.disabled=true;hideCompletion();
 try{
  const result=await api("format",{lang:language,code});
  if(src.value!==code||lang!==language){message("編集中のコードが変わったため整形を中止しました");return}
  if(result.code!==code){
   const old=src.selectionStart,lines=code.slice(0,old).split("\n"),newLines=result.code.split("\n");
   const line=Math.min(lines.length-1,newLines.length-1);
   const offset=newLines.slice(0,line).reduce((a,b)=>a+b.length+1,0)+Math.min(lines.at(-1).length,newLines[line].length);
   replace(result.code,0,code.length,offset);schedule();
  }
  message("整形: "+result.tool);
 }catch(e){message(e.message)}finally{button.disabled=false}
}
status.onclick=()=>{panel.hidden=!panel.hidden;if(!panel.hidden&&lang==="go")schedule(true)};
$("format").onclick=format;
src.addEventListener("input",()=>{if(!composing)schedule();else{controller?.abort();clearTimeout(timer);revision++;scheduled=null;clear()}});
src.addEventListener("compositionend",()=>schedule());
src.addEventListener("mousemove",e=>{
 if(hoverPoint&&Math.abs(hoverPoint.x-e.clientX)<2&&Math.abs(hoverPoint.y-e.clientY)<2)return;
 hoverPoint={x:e.clientX,y:e.clientY};clearTimeout(hoverTimer);hover.hidden=true;
 hoverTimer=setTimeout(()=>showHover(e.clientX,e.clientY),550);
});
function hideHover(){clearTimeout(hoverTimer);hover.hidden=true;hoverPoint=null}
src.addEventListener("mouseleave",hideHover);src.addEventListener("scroll",hideHover);src.addEventListener("keydown",hideHover);
document.addEventListener("keydown",e=>{if(!$("shortcutsDialog").open&&!e.isComposing&&!composing&&e.shiftKey&&e.altKey&&e.key.toLowerCase()==="f"){e.preventDefault();format()}});
globalThis.KakisuteTools={paint,schedule,recheck:()=>{scheduled=null;schedule()}};
})();
