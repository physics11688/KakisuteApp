"use strict";
// Offer a new version, install it on a click and open it.
(function(){
if(unoosEdition)return;
const dialog=$("updateDialog"),badge=$("update"),text=$("updateText"),notes=$("updateNotes"),go=$("updateGo"),shut=$("updateClose");
let working=false,ready=false;
function offer(info){
 $("version").textContent="版 "+info.current;badge.hidden=!info.available;
 if(!info.available)return;
 text.className="";text.textContent="新しい版 "+info.latest+" があります（今は "+info.current+"）。書きかけのコードと設定は残ります。";
 notes.replaceChildren(...info.notes.split("\n").filter(x=>x.trim()).map(x=>{const li=document.createElement("li");li.textContent=x.replace(/^[-*]\s*/,"");return li}));
}
async function check(again=false){offer(await api("update"+(again?"?again=1":"")))}
$("updateCheck").onclick=async()=>{
 const say=$("updateSay");say.textContent="確認しています…";
 try{await check(true);say.textContent=badge.hidden?"最新の版です。":"";if(!badge.hidden){$("guideDialog").close();dialog.showModal()}}catch(e){say.textContent=e.message}
};
badge.onclick=()=>dialog.showModal();shut.onclick=()=>dialog.close();
// Closing the dialog while it works would only hide what is going on.
dialog.oncancel=e=>{if(working)e.preventDefault()};
go.onclick=async()=>{
 if(working)return;working=true;go.disabled=shut.disabled=true;text.className="";
 try{
  if(!ready){text.textContent="新しい版を作っています。1〜3分かかります。このまま待ってください…";const version=await api("update",{});ready=true;text.textContent="版 "+version+" になりました。開き直すと使えます。";go.textContent="開き直す";shut.textContent="あとで";badge.textContent="⬆ 開き直して更新"}
  else{
   if(busy)throw Error("プログラムが動いています。先に ■ 停止 を押してください");
   await save();await api("restart",{});
   // From here the new window owns the drafts: this one must not save any more.
   src.readOnly=true;initialized=false;pageLeaving=true;clearTimeout(saving);clearTimeout(liveRetry);liveController?.abort();
   text.textContent="新しいタブで開きました。このタブは閉じてください。";go.hidden=shut.hidden=true;return;
  }
 }catch(e){text.className="error";text.textContent=e.message}
 working=false;go.disabled=shut.disabled=false;
};
check().catch(()=>{}); // without the internet there is nothing to offer
})();
