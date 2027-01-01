"use strict";
// The open files of every language. Each language has its own row of tabs, and
// every tab keeps its own text, undo history and file.
(function(root){
const names={py:["program",".py"],uno:["main",".py"],c:["program",".c"],java:["Main",".java"],go:["program",".go"]};
const LIMIT=20;
// "a.py" stays if it is free, otherwise "a2.py", "a3.py", ...
function unique(name,taken){
 const used=new Set(taken.map(x=>x.toLowerCase()));if(!used.has(name.toLowerCase()))return name;
 const dot=name.lastIndexOf("."),base=dot>0?name.slice(0,dot):name,end=dot>0?name.slice(dot):"";
 for(let n=2;;n++)if(!used.has((base+n+end).toLowerCase()))return base+n+end;
}
const fresh=(lang,taken=[])=>unique(names[lang].join(""),taken);
// What the settings hold: {at, list:[{name,text,file,saved}]}. The text that is
// in the file is only known while it is unchanged.
function pack(row){return {at:row.at,list:row.list.map(t=>({name:t.name,text:t.text,file:!!t.file,saved:!!t.file&&t.file.text===t.text,...(t.answers?.length?{answers:t.answers}:{})}))}}
function unpack(lang,stored,draft){
 const list=(stored?.list||[]).slice(0,LIMIT).map(t=>({name:t.name||fresh(lang),text:t.text||"",file:t.file?{handle:null,text:t.saved?t.text:null}:null,...(t.answers?.length?{answers:t.answers}:{})}));
 if(!list.length)list.push({name:fresh(lang),text:draft,file:null});
 return {at:Math.max(0,Math.min(list.length-1,stored?.at||0)),list};
}
// The other tabs that a Python program imports, directly or through each other.
// Python's own modules win: a tab named random.py must not break random.
const known="abc array ast asyncio base64 bisect calendar cmath collections colorsys copy csv ctypes dataclasses datetime decimal difflib enum fractions functools glob gzip hashlib heapq html http importlib inspect io itertools json keyword logging math multiprocessing operator os pathlib pickle platform pprint queue random re secrets select shutil signal socket sqlite3 statistics string struct subprocess sys tempfile textwrap threading time timeit tkinter token traceback turtle types typing unicodedata unittest urllib uuid warnings wave weakref webbrowser xml zipfile zlib".split(" ");
function imported(row){
 const files={},look=text=>{
  for(const m of text.matchAll(/^[ \t]*(?:from[ \t]+([\p{L}_][\p{L}\p{N}_]*)[ \t]+import\b|import[ \t]+([^#\n;]+))/gmu))
   for(const part of (m[1]||m[2]).split(",")){
    const name=part.trim().split(/[\s.]/)[0],tab=row.list.find((t,i)=>i!==row.at&&t.name===name+".py");
    if(tab&&!known.includes(name)&&!(tab.name in files)){files[tab.name]=tab.text;look(tab.text)}
   }
 };
 look(row.list[row.at].text);return files;
}
const api={LIMIT,unique,fresh,pack,unpack,imported};
if(typeof module!=="undefined"&&module.exports){module.exports=api;return}
root.KakisuteTabs=api;
})(globalThis);
