"use strict";
// The drawing board for the board's 12 x 8 LEDs. A picture is written into the
// program as matrix.image("..."): eight rows of three hexadecimal digits.
(function(root){
const WIDTH=12,HEIGHT=8,empty=()=>Array(WIDTH*HEIGHT).fill(false);
function encode(dots){
 const rows=[];
 for(let y=0;y<HEIGHT;y++){let n=0;for(let x=0;x<WIDTH;x++)n=n*2+(dots[y*WIDTH+x]?1:0);rows.push(n.toString(16).padStart(3,"0"))}
 return rows.join(" ");
}
function decode(text){
 const hex=text.replaceAll(" ","");
 return /^[0-9a-fA-F]{24}$/.test(hex)?[...hex].flatMap(c=>[8,4,2,1].map(bit=>(parseInt(c,16)&bit)>0)):null;
}
// The picture on the caret's line, so that it can be changed in place.
function find(code,caret){
 const start=code.lastIndexOf("\n",caret-1)+1,stop=code.indexOf("\n",caret),line=code.slice(start,stop<0?code.length:stop);
 for(const m of line.matchAll(/(["'])([0-9a-fA-F ]{24,})\1/g)){const dots=decode(m[2]);if(dots)return {start:start+m.index+1,end:start+m.index+1+m[2].length,dots}}
 return null;
}
const api={WIDTH,HEIGHT,empty,encode,decode,find};
if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.KakisuteDrawing=api;
if(typeof document==="undefined")return;

const $=id=>document.getElementById(id),grid=$("drawGrid"),cells=[];
let dots=empty(),target=null,brush=null;
const paint=(i,on)=>{dots[i]=on;cells[i].setAttribute("aria-pressed",on)};
const show=next=>next.forEach((on,i)=>paint(i,on));
for(let i=0;i<WIDTH*HEIGHT;i++){
 const cell=document.createElement("button");cell.type="button";cell.tabIndex=i?-1:0;
 cell.setAttribute("aria-label",`x ${i%WIDTH}、y ${Math.floor(i/WIDTH)}`);
 cell.onfocus=()=>{for(const c of cells)c.tabIndex=c===cell?0:-1};
 cells.push(cell);grid.append(cell);
}
const at=e=>cells.indexOf(document.elementFromPoint(e.clientX,e.clientY));
grid.onpointerdown=e=>{const i=at(e);if(i<0||e.button)return;brush=!dots[i];paint(i,brush);grid.setPointerCapture(e.pointerId)};
grid.onpointermove=e=>{if(brush===null)return;const i=at(e);if(i>=0)paint(i,brush)};
grid.onpointerup=grid.onpointercancel=()=>{brush=null};
grid.onkeydown=e=>{
 const i=cells.indexOf(document.activeElement);if(i<0)return;
 if(e.key===" "||e.key==="Enter"){e.preventDefault();if(!e.repeat)paint(i,!dots[i]);return}
 const x=i%WIDTH,next={ArrowLeft:x?i-1:i,ArrowRight:x<WIDTH-1?i+1:i,ArrowUp:i-WIDTH,ArrowDown:i+WIDTH}[e.key];
 if(next!==undefined){e.preventDefault();cells[next]?.focus()}
};
$("drawClear").onclick=()=>show(empty());
$("drawInvert").onclick=()=>show(dots.map(on=>!on));
$("drawClose").onclick=()=>$("drawDialog").close();
$("draw").onclick=()=>{
 const src=$("source");target=find(src.value,src.selectionStart);
 show(target?.dots??dots);
 $("drawInsert").textContent=target?"この絵に変える":"コードに入れる";$("drawDialog").showModal();
};
$("drawInsert").onclick=()=>{
 const src=$("source"),text=encode(dots);$("drawDialog").close();
 if(target){replace(text,target.start,target.end);message("絵を変えました");return}
 const at=src.selectionEnd,line=src.value.slice(src.value.lastIndexOf("\n",at-1)+1,at);
 // On a line that already has code, the picture goes below it.
 const row={name:"image",insert:(line.trim()?"\n":"")+'matrix.image("'+text+'")',imports:[["matrix"]]};
 const edit=globalThis.KakisuteCompletion.acceptEdit(lang,src.value,at,at,row);
 replace(edit.text,0,src.value.length,edit.end);message("絵をコードに入れました（この行で「絵を描く」を押すと直せます）");
};
})(globalThis);
