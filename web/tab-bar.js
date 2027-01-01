"use strict";
// The row of tabs above the editor.
(function(root){
const {LIMIT,unique,fresh}=root.KakisuteTabs,bar=$("tabs"),list=$("tabList");
const pristine=t=>!t.file&&(!t.text.trim()||t.text===templates[lang]);
const changed=t=>t.file?t.file.text!==t.text:!pristine(t);
function go(at){if(at!==tabsOf(lang).at)switchLang(lang,undefined,"command",at)}
function add(name,text=""){
 const row=tabsOf(lang);if(row.list.length>=LIMIT){message("タブは"+LIMIT+"個までです。使わないタブを閉じてください");return false}
 keepText();row.list.push({name:name||fresh(lang,row.list.map(t=>t.name)),text,file:null});go(row.list.length-1);return true;
}
function close(at){
 const row=tabsOf(lang),t=row.list[at];keepText();
 if(changed(t)&&!confirm("「"+t.name+"」を閉じますか？\n"+(t.file?"保存していない変更は":"ファイルに保存していないので、中身は")+"消えます。"))return;
 if(row.list.length===1)row.list.push({name:fresh(lang),text:templates[lang]??"",file:null});
 // Leave the tab first: leaving writes the editor's text into it.
 if(at===row.at)go(at===row.list.length-1?at-1:at+1);
 row.list.splice(at,1);if(row.at>at)row.at--;
 paint(true);remember();
}
function rename(at){
 const row=tabsOf(lang),t=row.list[at],asked=prompt("ファイルの名前",t.name);if(asked===null)return;
 const name=root.KakisuteFiles.clean(asked,lang);if(!name||name===t.name)return;
 t.name=unique(name,row.list.filter(x=>x!==t).map(x=>x.name));
 // The file on the disk keeps its name, so the next save asks for a place.
 if(t.file){t.file=null;message("名前を変えました。次に保存するとき、新しいファイルになります")}
 paint(true);remember();
}
let drawn="";
function paint(force=false){
 const row=tabsOf(lang);row.list[row.at].text=src.value;
 const key=JSON.stringify([lang,row.at,row.list.map(t=>[t.name,!!t.file,!!t.file&&changed(t)])]);if(!force&&key===drawn)return;drawn=key;
 const focused=list.contains(document.activeElement);
 list.replaceChildren(...row.list.map((t,i)=>{
  const box=document.createElement("div"),open=document.createElement("button"),shut=document.createElement("button"),dirty=!!t.file&&changed(t),on=i===row.at;
  box.className="tab"+(on?" on":"");box.setAttribute("role","presentation");
  open.type=shut.type="button";open.className="tab-name";open.setAttribute("role","tab");open.setAttribute("aria-selected",on);open.tabIndex=on?0:-1;
  open.textContent=t.name+(dirty?" ●":"");if(dirty)open.setAttribute("aria-label",t.name+"（未保存）");
  open.title=(t.file?dirty?"保存していない変更があります":"ファイルに保存してあります":"まだファイルに保存していません")+"。ダブルクリックか F2 で名前を変えられます";
  open.onclick=()=>go(i);open.ondblclick=()=>rename(i);
  shut.className="tab-close";shut.textContent="×";shut.title="閉じる";shut.setAttribute("aria-label",t.name+" を閉じる");shut.tabIndex=on?0:-1;shut.onclick=()=>close(i);
  box.onauxclick=e=>{if(e.button===1){e.preventDefault();close(i)}};
  box.append(open,shut);return box;
 }));
 const now=list.children[row.at];now.scrollIntoView({block:"nearest",inline:"nearest"});if(focused)now.firstChild.focus();
}
list.onkeydown=e=>{
 const row=tabsOf(lang),n=row.list.length,to={ArrowLeft:row.at-1,ArrowRight:row.at+1,Home:0,End:n-1}[e.key];
 if(to!==undefined){e.preventDefault();go((to+n)%n);list.children[tabsOf(lang).at].firstChild.focus()}
 else if(e.key==="F2"){e.preventDefault();rename(row.at)}
};
$("tabNew").onclick=()=>add();
src.addEventListener("input",()=>paint());
root.KakisuteTabBar={add,go,close,rename,paint,pristine};
})(globalThis);
