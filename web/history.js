"use strict";
(function(root){
 // Only changed text and caret positions are stored per edit. Both undo and
 // redo share one bounded budget; there is no persistent history or polling.
 function state(text,start=text.length,end=start,direction="none"){
  return {text,start,end,direction};
 }
 function selection(s){return {start:s.start,end:s.end,direction:s.direction}}
 function diff(before,after){
  const a=before.text,b=after.text;
  let start=0,endA=a.length,endB=b.length;
  while(start<endA&&start<endB&&a.charCodeAt(start)===b.charCodeAt(start))start++;
  while(endA>start&&endB>start&&a.charCodeAt(endA-1)===b.charCodeAt(endB-1)){endA--;endB--}
  return {start,removed:a.slice(start,endA),inserted:b.slice(start,endB),before:selection(before),after:selection(after)};
 }
 function apply(text,entry,reverse){
  const from=reverse?entry.inserted:entry.removed,to=reverse?entry.removed:entry.inserted;
  return {...(reverse?entry.before:entry.after),text:text.slice(0,entry.start)+to+text.slice(entry.start+from.length)};
 }
 const size=e=>e.removed.length+e.inserted.length+32;
 class History{
  constructor(initial,maxEntries=150,maxUnits=1024*1024){
   this.current={...initial};this.past=[];this.future=[];
   this.maxEntries=maxEntries;this.maxUnits=maxUnits;this.units=0;this.group=false;
  }
  sync(s){if(s.text===this.current.text)this.current={...s}}
  breakGroup(){this.group=false}
  record(after,before=this.current,kind="",now=Date.now()){
   if(before.text!==this.current.text)before=this.current;
   if(after.text===before.text){this.current={...after};return false}
   for(const e of this.future)this.units-=size(e);
   this.future=[];
   let e=diff(before,after);
   const last=this.past.at(-1);
   const simple=(kind==="insertText"&&e.removed===""&&e.inserted.length>0&&!/[\r\n]/.test(e.inserted))
    ||(kind==="deleteContentBackward"&&e.inserted===""&&e.removed.length>0)
    ||(kind==="deleteContentForward"&&e.inserted===""&&e.removed.length>0);
   if(simple&&this.group&&last&&last.kind===kind&&now-last.time<=650&&now>=last.time
      &&before.start===before.end&&last.after.start===before.start&&last.after.end===before.end){
    const original=apply(before.text,last,true);
    this.units-=size(this.past.pop());
    e=diff(original,after);
   }
   e.kind=kind;e.time=now;
   this.current={...after};this.past.push(e);this.units+=size(e);
   this.group=simple&&after.start===after.end;
   // Never discard the most recent clear itself, even for a very large draft.
   // The normal history budget applies again on the next edit.
   while(this.past.length>this.maxEntries||(this.units>this.maxUnits&&(kind!=="clear"||this.past.length>1))){
    this.units-=size(this.past.shift());
   }
   if(!this.past.length)this.group=false;
   return true;
  }
  undo(s=this.current){
   this.sync(s);this.breakGroup();
   const e=this.past.pop();if(!e)return null;
   this.future.push(e);this.current=apply(this.current.text,e,true);
   return {...this.current};
  }
  redo(s=this.current){
   this.sync(s);this.breakGroup();
   const e=this.future.pop();if(!e)return null;
   this.past.push(e);this.current=apply(this.current.text,e,false);
   return {...this.current};
  }
  get canUndo(){return this.past.length>0}
  get canRedo(){return this.future.length>0}
 }
 const api={History,state,diff,apply};
 if(typeof module!=="undefined"&&module.exports)module.exports=api;
 else root.KakisuteHistory=api;
})(globalThis);
