"use strict";
// The short guide behind the app's icon, and the links to the manuals.
(function(){
const docs="https://github.com/physics11688/",dialog=$("guideDialog"),manual=$("manual");
$("guideOpen").onclick=()=>dialog.showModal();$("guideClose").onclick=()=>dialog.close();
dialog.onclick=e=>{if(e.target===dialog)dialog.close()};
// The board's own manual, next to the samples.
function follow(){
 manual.hidden=lang!=="uno";
 manual.href=docs+(board==="uno"?"UnoPython/blob/main/docs/api.md":"UnoOS/blob/main/docs/boards.md");
 manual.title=board==="uno"?"Arduino UNO R4 WiFi で使える命令の一覧":"Pico と ESP32 の使い方";
}
globalThis.KakisuteGuideLinks={follow};follow();
})();
