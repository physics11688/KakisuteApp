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
const types=lang=>[{description:"プログラム",accept:{"text/plain":[extensions[lang]]}}];
// A tab's file is {handle, text as it is in the file}.
function opened(name,handle=null){const t=currentTab();t.name=name;t.file={handle,text:src.value};root.KakisuteTabBar.paint(true);remember()}
function forget(){const t=currentTab();if(t.file){t.file=null;t.name=root.KakisuteTabs.fresh(lang,tabsOf(lang).list.filter(x=>x!==t).map(x=>x.name))}root.KakisuteTabBar.paint(true);remember()}
// A file that is open already is shown, not opened twice.
async function openOne(file,handle){
 if(handle)for(const [l,row] of Object.entries(tabs))for(const [i,t] of row.list.entries())if(t.file?.handle&&await handle.isSameEntry?.(t.file.handle)){
  switchLang(l,undefined,"command",i);if(t.file.text===t.text&&file){const text=await readSource(file);if(text!==t.text){switchLang(l,text);t.file.text=text;root.KakisuteTabBar.paint(true)}}
  message("「"+t.name+"」は開いています");return;
 }
 await loadFile(file,handle);
}
async function open(){
 if(!root.showOpenFilePicker){$("file").click();return}
 let handles;
 try{handles=await root.showOpenFilePicker({multiple:true})}catch(e){if(e.name!=="AbortError")$("file").click();return}
 for(const handle of handles)await openOne(await handle.getFile(),handle);
}
let working=false;
async function save(ask=false){
 if(working||composing)return;working=true;
 keepText();const at=lang,text=src.value,tab=currentTab(),old=tab.file;
 try{
  let handle=ask?null:old?.handle,name=old?tab.name:undefined;const first=suggest(at,text,tab.name);
  if(root.showSaveFilePicker){
   if(!handle)handle=await root.showSaveFilePicker({suggestedName:first,types:types(at)});
   const out=await handle.createWritable();await out.write(text);await out.close();name=handle.name;
   tab.name=name;tab.file={handle,text};message("保存しました： "+name);
  }else{
   if(!name||ask){name=clean(prompt("ファイルの名前",first)||"",at);if(!name)return}
   const link=document.createElement("a"),url=URL.createObjectURL(new Blob([text],{type:"text/plain;charset=utf-8"}));
   link.href=url;link.download=name;document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),10000);
   tab.name=name;tab.file={handle:null,text};message("「ダウンロード」フォルダに保存しました： "+name);
  }
 }catch(e){if(e.name!=="AbortError")message("保存できませんでした: "+e.message)}
 finally{working=false;root.KakisuteTabBar.paint(true);remember()}
}
$("open").onclick=open;$("saveFile").onclick=()=>save();
document.addEventListener("keydown",e=>{
 if(document.querySelector("dialog[open]")||e.isComposing||composing||e.altKey||!(e.ctrlKey||e.metaKey))return;
 const key=e.key.toLowerCase();
 if(key==="s"){e.preventDefault();save(e.shiftKey)}else if(key==="o"&&!e.shiftKey){e.preventDefault();open()}
});
root.KakisuteFiles={...api,opened,openOne,forget,save};
})(globalThis);
