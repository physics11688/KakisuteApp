"use strict";
// Open and save files. Chrome and Edge can write back to the same file; other
// browsers save a copy to the download folder.
(function(root){
const extensions={py:".py",uno:".py",c:".c",java:".java",go:".go"};
// A name to start from: Java wants the name of its public class.
function suggest(lang,code,name=""){
 const end=extensions[lang];
 if(lang==="java"){const m=code.match(/\bpublic\s+(?:(?:final|abstract)\s+)*class\s+([\p{L}_$][\p{L}\p{N}_$]*)/u)||code.match(/\bclass\s+([\p{L}_$][\p{L}\p{N}_$]*)/u);if(m)return m[1]+end}
 return name||(lang==="uno"?"main":"program")+end;
}
// What was typed, made into a name that Windows and macOS accept.
function clean(name,lang){
 name=name.trim().replace(/[\\/:*?"<>|\u0000-\u001f]/g,"_").replace(/[. ]+$/,"");
 return !name?"":/\.\w+$/.test(name)?name:name+extensions[lang];
}
const api={suggest,clean};
if(typeof module!=="undefined"&&module.exports){module.exports=api;return}
// Per language: {handle, name, text as it is in the file}.
const files={},types=lang=>[{description:"プログラム",accept:{"text/plain":[extensions[lang]]}}];
function paint(){
 const f=files[lang],label=$("fileName");label.hidden=!f;
 if(f){const changed=f.text!==src.value;label.textContent="📄 "+f.name+(changed?"（未保存）":"");label.title=changed?"保存していない変更があります":"保存してあります"}
}
function opened(name,handle=null){files[lang]={name,handle,text:src.value};paint()}
function forget(){delete files[lang];paint()}
async function open(){
 if(!root.showOpenFilePicker){$("file").click();return}
 let handle;
 try{[handle]=await root.showOpenFilePicker({multiple:false})}catch(e){if(e.name!=="AbortError")$("file").click();return}
 await loadFile(await handle.getFile(),handle);
}
let working=false;
async function save(ask=false){
 if(working||composing)return;working=true;
 const at=lang,text=src.value,old=files[at];
 try{
  let handle=ask?null:old?.handle,name=old?.name;
  if(root.showSaveFilePicker){
   if(!handle)handle=await root.showSaveFilePicker({suggestedName:suggest(at,text,old?.name),types:types(at)});
   const out=await handle.createWritable();await out.write(text);await out.close();name=handle.name;
   files[at]={handle,name,text};message("保存しました： "+name);
  }else{
   if(!name||ask){name=clean(prompt("ファイルの名前",suggest(at,text,name))||"",at);if(!name)return}
   const link=document.createElement("a"),url=URL.createObjectURL(new Blob([text],{type:"text/plain;charset=utf-8"}));
   link.href=url;link.download=name;document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),10000);
   files[at]={handle:null,name,text};message("「ダウンロード」フォルダに保存しました： "+name);
  }
 }catch(e){if(e.name!=="AbortError")message("保存できませんでした: "+e.message)}
 finally{working=false;paint()}
}
$("open").onclick=open;$("saveFile").onclick=()=>save();
document.addEventListener("keydown",e=>{
 if(document.querySelector("dialog[open]")||e.isComposing||composing||e.altKey||!(e.ctrlKey||e.metaKey))return;
 const key=e.key.toLowerCase();
 if(key==="s"){e.preventDefault();save(e.shiftKey)}else if(key==="o"&&!e.shiftKey){e.preventDefault();open()}
});
src.addEventListener("input",paint);
root.KakisuteFiles={...api,opened,forget,paint,save};
})(globalThis);
