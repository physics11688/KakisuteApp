"use strict";
(function(root){
 function lineStart(text,index){return index===0?0:text.lastIndexOf("\n",index-1)+1}
 function lineEnd(text,index){const n=text.indexOf("\n",index);return n===-1?text.length:n}
 function cutLine(text,caret){
  const start=lineStart(text,caret),end=lineEnd(text,caret);
  if(end<text.length)return {start,end:end+1,clipboard:text.slice(start,end+1),caret:start};
  // Last line has no trailing newline: remove the preceding separator instead.
  return {start:start>0?start-1:start,end,clipboard:text.slice(start,end)+"\n",caret:start>0?start-1:start};
 }
 function toggleComment(text,start,end,lang,direction="none"){
  const marker=lang==="py"||lang==="uno"?"#":"//";
  const first=lineStart(text,start);
  // A selection ending exactly at the next line's beginning excludes that line.
  const last=lineEnd(text,end>start&&end===lineStart(text,end)?end-1:end);
  const lines=text.slice(first,last).split("\n");
  const nonblank=lines.filter(line=>/\S/.test(line));
  if(!nonblank.length&&lines.length>1)return null;
  const uncomment=nonblank.length>0&&nonblank.every(line=>line.trimStart().startsWith(marker));
  const common=nonblank.length?Math.min(...nonblank.map(line=>line.match(/^[ \t]*/)[0].length)):lines[0].length;
  let pos=first;
  const edits=[];
  for(const line of lines){
   if(/\S/.test(line)||lines.length===1){
    if(uncomment){
     const offset=line.match(/^[ \t]*/)[0].length;
     const length=marker.length+(line[offset+marker.length]===" "?1:0);
     edits.push({pos:pos+offset,length,insert:""});
    }else{
     const offset=Math.min(common,line.length);
     edits.push({pos:pos+offset,length:0,insert:marker+" "});
    }
   }
   pos+=line.length+1;
  }
  if(!edits.length)return null;
  let changed="",at=first;
  for(const e of edits){changed+=text.slice(at,e.pos)+e.insert;at=e.pos+e.length}
  changed+=text.slice(at,last);
  function map(index){
   let delta=0;
   for(const e of edits){
    if(index<e.pos)break;
    if(index<e.pos+e.length)return e.pos+delta+e.insert.length;
    delta+=e.insert.length-e.length;
   }
   return index+delta;
  }
  return {start:first,end:last,text:changed,selectionStart:map(start),selectionEnd:map(end),direction};
 }
 const api={cutLine,toggleComment};
 if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.KakisuteLineCommands=api;
})(globalThis);
