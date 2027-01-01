"use strict";
// 変数を見る: walk through a finished run, line by line, and see what each line changed.
(function(root){
// One JSON object a line; see pycc --trace and pycc/pytrace.py.
function parse(text){
 const steps=[];
 for(const line of (text||"").split("\n")){if(!line)continue;let s;try{s=JSON.parse(line)}catch{continue}if(!s.frames)s.frames=steps.at(-1)?.frames||[];steps.push(s)}
 return steps;
}
const nameOf=name=>name||"プログラム全体";
// What happened at this step, in one sentence.
function sentence(step){
 const line=step.line+"行目",called=step.frames.at(-1)?.[0]||"",next=step.next?"　次は"+step.next+"行目です。":"";
 switch(step.kind){
  case "start":return "これから始めます。最初は"+step.next+"行目です。";
  case "call":return (step.line?line+"で ":"")+called+" を呼びました。"+next;
  case "return":return called+" が終わり"+(step.value===undefined?"ました。":"、"+step.value+" を返しました。")+"（"+line+"）";
  case "error":return line+"でエラーが起きました。下の変数は、そのときの中身です。";
  case "end":return line+"を実行して、最後まで終わりました。";
  case "exit":return "プログラムが自分で終わりました（exit）。";
  case "limit":return "ここから先は長いので記録していません。くり返しの回数を減らすと、最後まで見られます。";
  default:return line+"を実行しました。"+next;
 }
}
// The rows to show: [{name, rows:[{name,value,type,before,state}]}]. state: "changed", "new" or "".
function compare(step,previous){
 return step.frames.map(([name,rows],depth)=>{
  const old=previous?.frames[depth],same=old&&old[0]===name&&!(step.kind==="call"&&depth===step.frames.length-1),before=new Map(same?old[1].map(x=>[x[0],x[1]]):[]);
  return {name:nameOf(name),rows:rows.map(([n,value,type])=>({name:n,value,type,before:before.get(n),state:!previous?"":!before.has(n)?"new":before.get(n)!==value?"changed":""}))};
 });
}
const api={parse,sentence,compare};
if(typeof module!=="undefined"&&module.exports){module.exports=api;return}
const panel=$("variables"),mark=$("stepLine"),slider=$("stepAt");
// live: the line up to which an automatic run went, 0 after "変数を見る". quiet: nobody has moved yet,
// so the editor, where someone is writing, stays as it is.
let steps=[],at=0,code="",language="",owner=null,live=0,quiet=false,waiting=false,timer=0;
const fresh=()=>lang===language&&(live?src.value.startsWith(code):src.value===code);
function placeMark(){
 const line=steps[at]?.line;mark.hidden=panel.hidden||!line||!fresh()||quiet&&steps[at].kind!=="error";if(mark.hidden)return;
 const style=getComputedStyle(src),h=parseFloat(style.lineHeight);
 mark.style.top=parseFloat(style.paddingTop)+(line-1)*h-src.scrollTop+"px";mark.style.height=h+"px";mark.classList.toggle("failed",steps[at].kind==="error");
}
function reveal(line){
 const h=parseFloat(getComputedStyle(src).lineHeight),top=(line-1)*h;
 if(top<src.scrollTop+h||top>src.scrollTop+src.clientHeight-3*h)src.scrollTop=Math.max(0,top-src.clientHeight/3);
}
function go(to){
 if(!steps.length)return;
 at=Math.max(0,Math.min(steps.length-1,to));const step=steps[at];
 slider.value=at;slider.setAttribute("aria-valuetext",(at+1)+" / "+steps.length);$("stepCount").textContent=(at+1)+" / "+steps.length;
 $("stepFirst").disabled=$("stepBack").disabled=at===0;$("stepNext").disabled=$("stepLast").disabled=at===steps.length-1;
 const say=$("stepText");say.textContent=quiet&&step.kind!=="error"?(waiting?"⚡ 入力を待っているところの変数です。":"⚡ "+live+"行目まで動かしたあとの変数です。"):fresh()?sentence(step):live?"書いているあいだは、前の結果を出しています。":"コードが変わりました。もう一度「変数を見る」を押すと、新しいコードの動きが見られます。";say.className=step.kind==="error"?"error":"";
 const shown=$("stepOutput");shown.hidden=!step.out;shown.textContent=step.out?"表示された文字： "+step.out.replace(/\n$/,""):"";
 const body=$("stepTables");body.replaceChildren();
 // The function that is running comes first.
 const groups=compare(step,steps[at-1]).filter(x=>x.rows.length).reverse();
 for(const g of groups){
  const table=document.createElement("table"),title=document.createElement("caption");title.textContent=g.name;table.append(title);
  for(const r of g.rows){
   const tr=document.createElement("tr");if(r.state)tr.className=r.state;
   const name=document.createElement("th"),value=document.createElement("td"),type=document.createElement("td");
   name.scope="row";name.textContent=r.name;value.textContent=r.value;type.textContent=r.type;type.className="kind";
   if(r.state==="changed"){const old=document.createElement("small");old.textContent="前は "+r.before;value.append(old)}
   tr.append(name,value,type);table.append(tr);
  }
  body.append(table);
 }
 if(!groups.length){const p=document.createElement("p");p.textContent="まだ変数はありません。";body.append(p)}
 if(step.line&&fresh()&&!quiet)reveal(step.line);
 placeMark();
}
function pause(){clearInterval(timer);timer=0;$("stepPlay").textContent="▶ 再生"}
// By hand: the playing stops.
function move(to){pause();quiet=false;go(to)}
function play(){
 if(timer){pause();return}
 quiet=false;go(at>=steps.length-1?0:at);if(steps.length<2)return;
 $("stepPlay").textContent="⏸ 一時停止";
 timer=setInterval(()=>{go(at+1);if(at>=steps.length-1)pause()},Number($("stepSpeed").value));
}
function hide(){pause();panel.hidden=true;steps=[];mark.hidden=true}
function show(text,ran,upTo=0){
 pause(); const next=parse(text);if(!next.length){hide();return false}
 // The line that only closes the cut program is not the writer's.
 if(upTo)while(next.length>1&&next.at(-1).line===upTo+1&&next.at(-1).kind!=="error")next.pop();
 steps=next;live=upTo;waiting=!!ran.waiting;quiet=upTo>0;code=ran.code;language=ran.lang;owner=ran.tab;panel.hidden=currentTab()!==owner;if(panel.hidden)return true;slider.max=steps.length-1;
 // After a mistake, the place where it happened is what matters.
 const wrong=steps.findIndex(x=>x.kind==="error"),last=steps.at(-1).kind;
 go(wrong>=0&&(last==="error"||wrong===steps.length-1)?wrong:upTo?steps.length-1:0);return true;
}
$("stepFirst").onclick=()=>move(0);$("stepBack").onclick=()=>move(at-1);$("stepNext").onclick=()=>move(at+1);$("stepLast").onclick=()=>move(steps.length-1);
$("stepPlay").onclick=play;$("stepSpeed").onchange=()=>{if(timer){pause();play()}};
$("stepClose").onclick=hide;slider.oninput=()=>move(Number(slider.value));
$("trace").onclick=()=>run(false,false,true);
src.addEventListener("scroll",placeMark);src.addEventListener("input",()=>{if(!panel.hidden){pause();go(at)}});window.addEventListener("resize",placeMark);
root.KakisuteVariables={...api,show,hide,// Another tab has its own program.
 refresh:()=>{pause();panel.hidden=!steps.length||currentTab()!==owner;mark.hidden=true;if(!panel.hidden)go(at)}};
})(globalThis);
