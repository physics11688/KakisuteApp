"use strict";
// Help for people who do not know the words yet: readings (ひかる, hikaru) for the
// English names, and what usually comes next at this place. Offline only.
(function(root){
// Katakana to hiragana, full-width letters to ordinary ones.
const plain=text=>text.normalize("NFKC").toLowerCase().replace(/[\u30a1-\u30f6]/g,c=>String.fromCharCode(c.charCodeAt(0)-96));
const kana={};
for(const [head,row] of Object.entries({"":"あいうえお",k:"かきくけこ",s:"さしすせそ",t:"たちつてと",n:"なにぬねの",h:"はひふへほ",m:"まみむめも",r:"らりるれろ",g:"がぎぐげご",z:"ざじずぜぞ",d:"だぢづでど",b:"ばびぶべぼ",p:"ぱぴぷぺぽ"}))for(let i=0;i<5;i++)kana[head+"aiueo"[i]]=row[i];
for(const [head,k] of Object.entries({ky:"き",sy:"し",sh:"し",ty:"ち",ch:"ち",ny:"に",hy:"ひ",my:"み",ry:"り",gy:"ぎ",zy:"じ",jy:"じ",j:"じ",by:"び",py:"ぴ"}))for(const [v,small] of Object.entries({a:"ゃ",u:"ゅ",o:"ょ"}))kana[head+v]=k+small;
Object.assign(kana,{ya:"や",yu:"ゆ",yo:"よ",wa:"わ",wo:"を",shi:"し",chi:"ち",tsu:"つ",fu:"ふ",ji:"じ",je:"じぇ",she:"しぇ",che:"ちぇ",fa:"ふぁ",fi:"ふぃ",fe:"ふぇ",fo:"ふぉ",thi:"てぃ",dhi:"でぃ",vu:"ゔ",nn:"ん","-":"ー"});
// Romaji to hiragana: [kana, consonants still being typed]. Null if it is no romaji.
function hiragana(typed){
 const t=typed.toLowerCase();let out="",i=0;
 while(i<t.length){
  const part=[3,2,1].map(n=>t.slice(i,i+n)).find(x=>kana[x]&&!(x==="nn"&&/[aiueoy]/.test(t[i+2]||"")));
  if(part){out+=kana[part];i+=part.length;continue}
  if(t[i]==="n"&&t[i+1]&&!/[aiueoy]/.test(t[i+1])){out+="ん";i++;continue}
  if(t[i]===t[i+1]&&/[a-z]/.test(t[i])){out+="っ";i++;continue}
  return /^[a-z]{1,2}$/.test(t.slice(i))&&out?[out,t.slice(i)]:null;
 }
 return [out,""];
}
// Words people look for. The key is a candidate's name, or its label.
const readings=Object.create(null);
for(const line of `print|ひょうじ しゅつりょく だす かく みせる プリント 表示 出力
input|にゅうりょく きく しつもん インプット 入力
if|もし もしも ばあい じょうけん イフ 条件
if もし|もし もしも ばあい じょうけん
if / else|もし もしも ちがえば そうでなければ
else|ちがえば それいがい そうでなければ エルス
elif|ちがってもし または もしも
for|くりかえす くりかえし かいすう フォー 繰り返し
for くり返し|くりかえす くりかえし かいすう ループ 繰り返し
while|くりかえす くりかえし あいだ ホワイル 繰り返し
while くり返し|くりかえす くりかえし あいだ ループ 繰り返し
while ずっと|ずっと くりかえす くりかえし えいえん むげん ループ 繰り返し 無限
break|ぬける とめる やめる おわる ブレーク
continue|つぎへ とばす
return|かえす もどす リターン
def|かんすう めいれい つくる 関数
def 関数|かんすう めいれい つくる 自分で作る
class クラス|せっけいず クラス
try エラー対策|えらー しっぱい れいがい
and|かつ りょうほう
or|または どちらか
not|ではない はんたい
in|なかにある ふくむ
True|ただしい ほんとう はい オン 正しい
False|まちがい うそ いいえ オフ 間違い
None|なし から なにもない
global|ぜんたい そとのへんすう
range|はんい かいすう
len|ながさ こすう かず 個数
int|せいすう すうじ かず へんかん
float|しょうすう へんかん
str|もじ もじれつ へんかん
abs|ぜったいち
sum|ごうけい たす 合計
min|さいしょう ちいさい 最小
max|さいだい おおきい 最大
list|リスト ならび はいれつ 配列
dict|じしょ 辞書
round|ししゃごにゅう まるめる 四捨五入
sorted|ならべかえ じゅんばん
sort|ならべかえ じゅんばん
Pin|ピン ボタン エルイーディー スイッチ
ADC|センサー アナログ でんあつ あたい 電圧
PWM|あかるさ はやさ ちょうこう モーター 明るさ
Servo|サーボ モーター うごかす かくど 角度
NeoPixel|ネオピクセル カラー いろ テープ 色
sleep|まつ とめる じかん びょう やすむ ねる スリープ 秒 時間
sleep_ms|まつ とめる じかん びょう やすむ ねる スリープ 秒 時間
ticks_ms|じかん けいか タイマー ストップウォッチ 時間
time|じかん じこく とけい 時刻
localtime|じこく とけい にちじ いま 日時
sync|とけい あわせる
on|つける てんとう ひかる ひからせる オン 点灯 光
off|けす しょうとう きえる オフ 消灯
toggle|きりかえる てんめつ ちかちか ぴかぴか 切替 点滅
value|あたい よむ ボタン
irq|わりこみ 割り込み
read_u16|よむ あたい センサー
duty_u16|あかるさ はやさ 明るさ
write|うごかす かく かくど 書く 角度
detach|とめる やめる
fill|ぬる ぜんぶ いろ 全部
show|ひょうじ もじ みせる だす 表示
pixel|てん ひとつ つける 点
image|え えがく ハート かお 絵 顔
clear|けす ぜんぶけす 消す
matrix|ひょうじ もじ え 基板 マトリクス 表示 文字
music|おと おんがく きょく メロディー ブザー 音楽 曲
tone|おと ならす ブザー 音 鳴らす
play|おんがく きょく ならす メロディー 音楽 曲
stop|とめる やめる 止める
sensor|センサー おんど しつど きょり 温度 湿度 距離
dht11|おんど しつど きおん 温度 湿度 気温
dht22|おんど しつど きおん 温度 湿度 気温
distance|きょり ちょうおんぱ はかる 距離 超音波
random|らんすう ランダム さいころ くじ 乱数
randint|らんすう ランダム さいころ くじ 乱数
choice|えらぶ ランダム くじびき じゃんけん らんすう 選ぶ 乱数
shuffle|まぜる シャッフル
uniform|らんすう しょうすう 乱数
math|すうがく けいさん 数学 計算
sqrt|ルート へいほうこん
pi|えんしゅうりつ
append|ついか たす ふやす 追加
pop|とりだす けす
insert|いれる ついか
split|わける ぶんかつ 分ける
join|つなげる つなぐ
replace|おきかえる かえる
upper|おおもじ
lower|こもじ
connect|つなぐ せつぞく ワイファイ 接続
network|ワイファイ つなぐ むせん 無線
wifi|ワイファイ つなぐ むせん 無線
asyncio|どうじ へいこう 同時 並行
turtle|かめ タートル え ずけい 亀 図形
forward|すすむ まえ 前
backward|もどる さがる うしろ
left|ひだり まわる
right|みぎ まわる
circle|えん まる
color|いろ
datetime|ひづけ にちじ とけい 日付 日時
open|ファイル ひらく
LEDを点滅|led blink てんめつ ひかる ひからせる ちかちか ぴかぴか エルチカ ランプ らいと でんき 光る
ボタンでLED|button led switch ボタン スイッチ おす おしたら ひかる ひからせる 押す 光る
センサーの値|sensor analog センサー あたい あかるさ はかる
明るさを変える|led fade あかるさ だんだん ふわっと ほたる 蛍
サーボを動かす|servo motor サーボ モーター うごかす かくど まわす 回す
文字を流す|もじ ひょうじ ながす メッセージ でんこうけいじばん 電光掲示板
メロディーを鳴らす|music sound おと おんがく きょく ならす メロディー ブザー ドレミ うた 歌
カラーLEDを光らせる|led neopixel rainbow カラー いろ にじ テープ ひかる ひからせる 虹 光る
温度と湿度|temperature おんど しつど きおん あつい さむい 気温
距離を測る|きょり はかる ちょうおんぱ ぶつかる
時計|clock time とけい じこく じかん いま
Wi-Fiにつなぐ|ワイファイ つなぐ むせん インターネット
登録したWi-Fiにつなぐ|ワイファイ つなぐ むせん インターネット
Webページを公開|ウェブ ページ ホームページ スマホ 
サイコロ|random dice さいころ らんすう ランダム くじ 乱数
同時に動かす（asyncio）|どうじ へいこう いっしょ
数当てゲーム|かずあて ゲーム あそぶ らんすう ランダム クイズ
じゃんけん|じゃんけん ゲーム あそぶ
九九の表|くく かけざん ひょう
合計と平均|ごうけい へいきん てんすう
入力して答える|にゅうりょく きく しつもん なまえ あいさつ
printf|ひょうじ しゅつりょく だす 表示
scanf|にゅうりょく きく 入力
System|ひょうじ しゅつりょく にゅうりょく
画面に表示|ひょうじ しゅつりょく だす
Scanner|にゅうりょく きく 入力
キーボードから入力|にゅうりょく きく input
数を入力|にゅうりょく きく input
main|はじめ メイン`.split("\n")){const [name,words]=line.split("|");readings[name]=words.split(" ").filter(Boolean).map(plain)}
// 0 begins with the word, 1 contains it, null neither. Typed in kana, kanji or romaji.
function reads(row,word,isJapanese){
 const words=readings[row.label]||readings[row.name]||readings[/\.(\w+)\(/.exec(row.name)?.[1]];
 if(!words)return null;
 // English words too ("led", "dice"); and half-converted ones such as もs.
 if(!isJapanese&&word.length>1&&words.some(x=>x.startsWith(word.toLowerCase())))return 0;
 const text=isJapanese&&plain(word),tail=isJapanese?text.match(/[a-z]{0,2}$/)[0]:"";
 const [typed,rest]=(isJapanese?[text.slice(0,text.length-tail.length),tail]:hiragana(word))||["",""];
 if(!typed||!isJapanese&&(word.length<3||typed.length<2))return null;
 const ends=rest?Object.keys(kana).filter(k=>k.startsWith(rest)).map(k=>typed+kana[k]):[typed];
 if(words.some(x=>ends.some(y=>x.startsWith(y))))return 0;
 if(rest)return null;
 return isJapanese&&typed.length>1&&words.some(x=>x.includes(typed)||typed.startsWith(x)&&x.length>2)?1:null;
}
const row=(name,description,insert=name,more={})=>({name,label:name,description,detail:"",signature:"",kind:"つぎの候補",call:false,insert,first:true,...more});
const blockWords=/^(?:if|elif|else|for|while|def|class|try|except|finally|with|async)\b/;
// What the variables of the edited program hold.
function variables(masked,code,typeOfName,caret){
 const found=new Map(),current=code.lastIndexOf("\n",caret-1)+1;
 // Below the caret nothing exists yet, except for code inside a function.
 const head=masked.slice(0,current).split("\n").reverse().find(x=>/^\S/.test(x)),inFunction=/^[ \t]/.test(code.slice(current,caret))&&/^(?:async|def|class)\b/.test(head||"");
 const later=m=>m.index===current||m.index>caret&&!inFunction;
 for(const m of masked.matchAll(/^[ \t]*([\p{L}_][\p{L}\p{N}_]*)[ \t]*=(?!=)[ \t]*/gmu)){
  if(later(m))continue;
  const at=m.index+m[0].length,end=code.indexOf("\n",at),text=code.slice(at,end<0?code.length:end).trim();
  let type=typeOfName(m[1]);
  if(type==="Pin")type=/\bIN\b/.test(text)?"入力":"出力";
  else if(!type)type=/^(?:input\s*\()/.test(text)?"str":/^(?:True|False)\b/.test(text)?"bool":/^-?[\d.]+\s*(?:#|$)|^(?:int|float|len|sum|abs|round|randint|random\.randint|ticks_ms|ticks_diff)\s*\(|\.(?:read_u16|value|read)\s*\(\)|sensor\.distance/.test(text)?"数":"";
  found.delete(m[1]);found.set(m[1],{name:m[1],type});
 }
 for(const m of masked.matchAll(/^[ \t]*for[ \t]+([\p{L}_][\p{L}\p{N}_]*)[ \t]+in\b/gmu))if(!later(m))found.set(m[1],{name:m[1],type:/^\s*range/.test(masked.slice(m.index+m[0].length))?"数":""});
 return [...found.values()];
}
// Candidates for the place before the caret: {rows, word, specific}, or null.
// specific: they follow from the program, so they may appear without being asked for.
function next({lang,code,caret,masked,smart,typeOfName,force}){
 const from=code.lastIndexOf("\n",caret-1)+1,to=code.indexOf("\n",caret),line=masked.slice(from,caret),rest=code.slice(caret,to<0?code.length:to).trim();
 const board=lang==="uno",parts=board?smart.parts:{};
 const vars=variables(masked,code,typeOfName,caret),of=(...types)=>vars.filter(x=>types.includes(x.type)).map(x=>x.name);
 // The way this program refers to the modules decides how a name is written.
 const whole=name=>new RegExp("^[ \\t]*import[ \\t]+"+name+"\\b","m").test(masked)&&!new RegExp("^[ \\t]*from[ \\t]+"+name+"\\b","m").test(masked);
 const needs=text=>{
  const list=[];let out=text;
  for(const [module,names] of Object.entries({time:["sleep_ms","sleep","ticks_ms"],...(board?smart.partModules:{random:["randint","choice"]})}))for(const name of names){
   const use=new RegExp("(?<![\\w.])"+name+"(?=[(.])","g");if(!use.test(out))continue;
   if(whole(module))out=out.replace(use,module+"."+name);else list.push([module,name]);
  }
  return [out,list];
 };
 const make=(name,description,insert=name,more)=>{const [text,imports]=needs(insert);return row(insert===name?text:name,description,text,{imports,...more})};
 const wait=board?make("sleep_ms(500)","0.5秒待つ"):make("sleep(1)","1秒待つ");
 const has=word=>new RegExp("\\b"+word+"\\b").test(masked);
 const indentOf=x=>x.match(/^[ \t]*/)[0].length;
 let m;
 const done=(rows,word="",specific=true)=>{const seen=new Set();rows=rows.filter(x=>!seen.has(x.name)&&seen.add(x.name));return rows.length?{rows:rows.slice(0,9),word,specific}:null};

 // A condition: after if, while, and, or, not.
 const colon=rest?"":":\n    |";
 if(m=line.match(/^[ \t]*(if|elif|while)\b(.*?)([\p{L}\p{N}_]*)$/u)){
  const body=m[2],word=m[3],before=body.trimEnd();
  if(!/\s$/.test(body)&&body!==""||body==="")return null;
  const more=/^(?:and|or|not)$/.test(before.trim().split(/\s+/).at(-1)||"");
  if(!before||more){
   const end=colon,rows=[];
   if(m[1]==="while"&&!before)rows.push(make("True","止めるまでずっとくり返す","True"+end));
   for(const x of of("入力"))rows.push(make(x+".value() == 0",x+" が押されている（PULL_UPのとき）",x+".value() == 0"+end),make(x+".value() == 1",x+" が押されていない",x+".value() == 1"+end));
   for(const x of of("WLAN"))rows.push(make(x+".isconnected()","Wi-Fiにつながっている",x+".isconnected()"+end));
   for(const x of of("数").reverse().slice(0,3))rows.push(make(x+" > 数",x+" が、ある数より大きい",x+" > «10»"+(rest?"":":\n    ")),make(x+" == 数",x+" が、ある数と同じ",x+" == «1»"+(rest?"":":\n    ")));
   for(const x of of("str").reverse().slice(0,3))rows.push(make(x+' == "文字"',x+" が、この文字と同じ",x+' == "«はい»"'+(rest?"":":\n    ")));
   for(const x of of("bool"))rows.push(make(x,x+" が True",x+end),make("not "+x,x+" が False","not "+x+end));
   for(const x of of("list"))rows.push(make("値 in "+x,x+" の中に、その値がある","«1» in "+x+(rest?"":":\n    ")));
   return done(rows,word);
  }
  const compared=before.match(/([\p{L}_][\p{L}\p{N}_.]*(?:\(\))?)\s*(==|!=|<=|>=|<|>)$/u);
  if(compared){
   if(compared[1].endsWith(".value()")){const input=of("入力").includes(compared[1].slice(0,-8));return done([make("0",input?"押されている（PULL_UPのとき）":"消えている","0"+colon),make("1",input?"押されていない":"ついている","1"+colon)],word)}
   const type=vars.find(x=>x.name===compared[1])?.type;
   return done(type==="str"?[make('"文字"',"比べる文字",'"«はい»"'+(rest?"":":\n    "))]:[...vars.filter(x=>x.type===type&&x.name!==compared[1]).map(x=>make(x.name,"変数",x.name+colon)),...(type==="数"?[make("0","ゼロ","0"+colon)]:[])],word);
  }
  if(/[\p{L}\p{N}_)\]"']$|["']\s*$/u.test(code.slice(from,from+line.length-word.length).trimEnd())){
   if(/(?:==|!=|<=|>=|<|>)[^<>=!]*$/.test(before)||/\.isconnected\(\)$|\bTrue$|\bin\s+[\w.]+$/.test(before))return done([...(rest?[]:[make(":","ここまでが条件。中身を書く",":\n    |")]),make("and","かつ（両方とも成り立つ）","and "),make("or","または（どちらかが成り立つ）","or ")],word);
   return done([make("==","同じ（= は2つ）","== "),make("!=","ちがう","!= "),make(">","より大きい","> "),make("<","より小さい","< "),make(">=","以上",">= "),make("<=","以下","<= "),make("and","かつ（両方とも成り立つ）","and "),make("or","または（どちらかが成り立つ）","or ")],word);
  }
  return null;
 }
 // for
 if(m=line.match(/^[ \t]*for[ \t]+([\p{L}\p{N}_]*)$/u)){
  if(m[1]&&!force)return null;
  return done([make("i in range(10)","0から9まで、10回くり返す","i in range(«10»)"+(rest?"":":\n    ")),...of("list").map(x=>make("x in "+x,x+" の中身を1つずつ","x in "+x+colon))],m[1]);
 }
 if(m=line.match(/^[ \t]*for[ \t]+[\p{L}_][\p{L}\p{N}_]*[ \t]+(in[ \t]+)?([\p{L}\p{N}_]*)$/u)){
  const head=m[1]?"":"in ",word=m[2];
  return done([make(head+"range(10)","0から9まで、10回くり返す",head+"range(«10»)"+(rest?"":":\n    ")),make(head+"range(1, 11)","1から10まで",head+"range(1, «11»)"+(rest?"":":\n    ")),...of("list").map(x=>make(head+x,x+" の中身を1つずつ",head+x+colon)),...of("str").map(x=>make(head+x,x+" の文字を1つずつ",head+x+colon))],word);
 }
 // A value: after = or return.
 if(!rest&&(m=line.match(/^[ \t]*([\p{L}_][\p{L}\p{N}_]*)[ \t]*([-+*/]?)=[ \t]*([\p{L}\p{N}_]*)$/u))){
  const name=plain(m[1]),op=m[2],word=m[3],rows=[];
  if(/^\d/.test(word)||/\s[-+*/]?=$/.test(line))return null;
  const numbers=of("数").reverse().filter(x=>x!==m[1]).slice(0,3);
  if(op)return done([make("1","1つ分"),...numbers.map(x=>make(x,"変数"))],word);
  const guess=(re,...list)=>{if(re.test(name))rows.push(...list)};
  if(board){
   const p={led:make(parts.led,"LEDなど、つける・消すもの"),button:make(parts.button,"ボタン。押すと0になる"),servo:make(parts.servo,"サーボモーター"),sensor:make(parts.sensor,"センサーなど、0〜65535の値を読むもの"),pwm:make(parts.pwm,"LEDの明るさやモーターの速さを変えるもの"),strip:make(parts.strip,"カラーLEDテープ（8個）")};
   guess(/led|lamp|light|らんぷ|らいと|^赤|^青|^緑/,p.led,p.pwm);guess(/btn|button|^sw|switch|ぼたん|すいっち/,p.button);guess(/servo|さーぼ|arm/,p.servo);
   guess(/sensor|volume|adc|せんさ|明る/,p.sensor);guess(/motor|fan|もーた/,p.pwm,p.servo);guess(/strip|neo|tape|pixel|てーぷ/,p.strip);
   if(!parts.formats&&(/^ran/.test(word)||/dice|rand|さいころ|^目$/.test(name)))rows.push(make("ticks_ms() % 6 + 1","でたらめな数（1〜6）のかわり。UNOには random がない","ticks_ms() % «6» + 1",{alias:"random"}));
   for(const x of of("ADC"))rows.push(make(x+".read_u16()",x+" の値を読む（0〜65535）"));
   for(const x of of("入力"))rows.push(make(x+".value()",x+" の状態。押すと0"));
   if(!rows.length||/^(?:led|btn|button|sw|servo|sensor)$/.test(name))rows.push(...Object.values(p));
  }else{
   guess(/name|str|text|word|なまえ|名前|ことば|答|こたえ/,make('input("名前は？")',"キーボードから文字を受け取る",'input("«名前は？»")'));
   rows.push(make("int(input())","キーボードから整数を受け取る",'int(input("«数は？»"))'),make("input()","キーボードから文字を受け取る",'input("«名前は？»")'),make("randint(1, 6)","1から6までの、でたらめな数","randint(1, «6»)"));
  }
  rows.push(make("0","数"),make('"文字"',"文字（\" \" で囲む）",'"«こんにちは»"'),make("[1, 2, 3]","リスト。値をいくつも入れる","[«1, 2, 3»]"),make("True","はい（オン）"),make("False","いいえ（オフ）"),...numbers.map(x=>make(x,"変数")));
  return done(rows,word);
 }
 if(m=line.match(/^[ \t]+return[ \t]+([\p{L}\p{N}_]*)$/u))return done([...vars.slice(-4).reverse().map(x=>make(x.name,"変数")),make("True","はい"),make("False","いいえ")],m[1]);
 // The first value of some functions.
 if(m=line.match(/(?:^|[^\p{L}\p{N}_.])(print|range|len|int|str|sum|max|min)\(([\p{L}\p{N}_]*)$/u)){
  const word=m[2],all=vars.slice(-5).reverse();
  if(/^\d/.test(word)||word&&!all.some(x=>x.name.startsWith(word)))return null;
  const list={
   print:[...(word?[]:[make('"文字"',"文字を表示する",'"«こんにちは»"')]),...all.map(x=>make(x.name,"変数の中身を表示する")),...all.slice(0,1).map(x=>make('"名前", '+x.name,"説明をつけて表示する",'"«'+x.name+'»", '+x.name))],
   range:[make("10","0から9まで、10回"),make("1, 11","1から10まで"),...of("数").map(x=>make(x,"変数の回数だけ")),...of("list").map(x=>make("len("+x+")",x+" の個数だけ"))],
   len:of("list","str","dict").map(x=>make(x,"変数")),sum:of("list").map(x=>make(x,"リストの合計")),max:of("list").map(x=>make(x,"一番大きい値")),min:of("list").map(x=>make(x,"一番小さい値")),
   int:[...(board?[]:[make("input()","入力された文字を整数にする",'input("«数は？»")')]),...of("str").map(x=>make(x,"文字を整数にする"))],str:of("数").map(x=>make(x,"数を文字にする"))
  };
  return done(list[m[1]],word);
 }
 // The start of a line.
 if(rest||!(m=line.match(/^([ \t]*)([\p{L}\p{N}_]*)$/u)))return null;
 const indent=m[1].length,word=m[2],earlier=[];
 for(const [i,x] of masked.slice(0,from).split("\n").entries())if(x.trim())earlier.push({text:x.trim(),indent:indentOf(x),line:i});
 const last=earlier.at(-1),rows=[];
 const outputs=of("出力"),inputs=of("入力"),inLoop=earlier.some((x,i)=>/^while\b/.test(x.text)&&x.indent<indent&&!earlier.slice(i+1).some(y=>y.indent<=x.indent));
 const actions=()=>[
  ...outputs.flatMap(x=>[make(x+".on()",x+" をつける"),make(x+".off()",x+" を消す"),make(x+".toggle()",x+" のつける・消すを切り替える")]),
  ...inputs.map(x=>make("if "+x+".value() == 0:",x+" が押されたら","if "+x+".value() == 0:\n    |")),
  ...of("Servo").map(x=>make(x+".write(90)",x+" を90度へ動かす",x+".write(«90»)")),
  ...of("ADC").filter(x=>!has(x+"\\.read_u16")).map(x=>make("value = "+x+".read_u16()",x+" の値を読む")),
  ...of("PWM").map(x=>make(x+".duty_u16(32768)",x+" を半分の強さにする",x+".duty_u16(«32768»)")),
  ...of("NeoPixel").map(x=>make(x+".fill(...)",x+" を全部赤くする",(board&&smart.parts.tuple?x+".fill((50, 0, 0))":x+".fill(50, 0, 0)")+"\n"+x+".write()"))];
 // The parts, under the names people give them.
 const named=!board||indent?[]:[["led",parts.led,"LEDを使う準備"],["button",parts.button,"ボタンを使う準備"],["servo",parts.servo,"サーボモーターを使う準備"],["sensor",parts.sensor,"センサーを使う準備"],["strip",parts.strip,"カラーLEDテープを使う準備"]].filter(x=>!vars.some(v=>v.name===x[0])).map(x=>make(x[0]+" = "+x[1],x[2]));
 if(!last){
  if(word)return done(named,word);
  const starters=(smart.snippets[lang]||[]).filter(x=>!["for","while","if","def","class","try"].includes(x.name)).slice(0,8);
  return done(starters.map(x=>({...x,first:true})),word);
 }
 // Back from a block: what may follow it.
 if(last.indent>indent){
  const head=earlier.filter(x=>x.indent<=indent).at(-1);
  if(head&&head.indent===indent){
   if(/^(?:if|elif)\b/.test(head.text))rows.push(make("else:","ちがうとき","else:\n    |"),make("elif 条件:","ちがって、もし〜なら","elif |"));
   if(/^try\b/.test(head.text))rows.push(make("except:","エラーが起きたとき",'except:\n    print("«エラー»")'));
  }
  if(inLoop)rows.push(wait);
  if(last.indent>indent&&/^(?:def|class|async def)\b/.test(head?.text||"")&&head.indent===indent){const f=head.text.match(/def\s+([\p{L}_][\p{L}\p{N}_]*)\(\s*\)/u);if(f&&!/^async/.test(head.text))rows.push(make(f[1]+"()","作った関数を使う"))}
 }else if(blockWords.test(last.text)&&last.text.endsWith(":")&&indent>last.indent){
  const t=last.text;let c;
  if(c=t.match(/^if\s+([\p{L}_][\p{L}\p{N}_]*)\.value\(\)/u))rows.push(...outputs.map(x=>make(x+".on()",x+" をつける")));
  else if(/^else\b/.test(t)){
   const body=earlier.slice(0,-1).reverse();let on=[];for(const x of body){if(x.indent<=last.indent)break;const k=x.text.match(/^(.+)\.(on|off)\(\)$/);if(k)on.push(make(k[1]+(k[2]==="on"?".off()":".on()"),k[1]+(k[2]==="on"?" を消す":" をつける")))}
   rows.push(...on);
  }else if(/^(?:while True|def)\b/.test(t))rows.push(...(inputs.length?actions().sort((a,b)=>Number(b.name.startsWith("if "))-Number(a.name.startsWith("if "))):actions()));
  else if(c=t.match(/^for\s+([\p{L}_][\p{L}\p{N}_]*)/u))rows.push(make("print("+c[1]+")",c[1]+" を表示する"),...outputs.map(x=>make(x+".toggle()",x+" のつける・消すを切り替える")),...of("Servo").map(x=>make(x+".write("+c[1]+")",x+" を "+c[1]+" 度へ動かす")));
  if(/^(?:while|if|elif|else|try|def)\b/.test(t)&&!rows.length||/^(?:if|elif)\b/.test(t))rows.push(make('print("文字")',"文字を表示する",'print("«こんにちは»")'));
  if(!board&&/^(?:while|if|elif)\b/.test(t)&&earlier.some(x=>/^(?:while|for)\b/.test(x.text)&&x.indent<indent)&&!/^while/.test(t))rows.push(make("break","くり返しをやめる"));
 }else{
  const t=last.text,second=earlier.at(-2)?.text||"";let c;
  const sleeps=/(?:^|\.)sleep(?:_ms)?\(/;
  if(c=t.match(/^(.+)\.(on|off)\(\)$/))rows.push(wait,make(c[1]+(c[2]==="on"?".off()":".on()"),c[1]+(c[2]==="on"?" を消す":" をつける")));
  else if(/\.(?:toggle|write|duty_u16|fill|show|image)\(|^music\./.test(t)&&board)rows.push(wait);
  else if(sleeps.test(t)&&(c=second.match(/^(.+)\.(on|off)\(\)$/))&&!(c[2]==="off"&&inLoop))rows.push(make(c[1]+(c[2]==="on"?".off()":".on()"),c[1]+(c[2]==="on"?" を消す":" をつける")));
  else if(c=t.match(/^([\p{L}_][\p{L}\p{N}_]*)\s*=(?!=)/u)){
   const v=vars.find(x=>x.name===c[1]);
   if(["出力","入力","ADC","PWM","Servo","NeoPixel"].includes(v?.type)&&!indent){rows.push(make("while True:","ずっとくり返す（マイコンではよく使う）","while True:\n    |"));rows.push(...actions().filter(x=>x.name.startsWith(c[1]+".")).slice(0,2));if(v.type==="出力"&&!inputs.length)rows.push(make("button = "+parts.button,"ボタンを使う"))}
   else if(v?.type==="数")rows.push(make("print("+c[1]+")",c[1]+" を表示する"),make("if "+c[1]+" > 数:",c[1]+" が大きければ","if "+c[1]+" > «10»:\n    "));
   else if(v?.type==="str"||v?.type==="list")rows.push(make("print("+c[1]+")",c[1]+" を表示する"),make("for x in "+c[1]+":","1つずつ取り出す","for x in "+c[1]+":\n    |"));
  }else if(board&&/^(?:from|import)\b/.test(t)&&earlier.every(x=>/^(?:from|import)\b/.test(x.text))){
   rows.push(make("led = "+parts.led,"LEDを使う"),make("button = "+parts.button,"ボタンを使う"),make("sensor = "+parts.sensor,"センサーを使う"),make("servo = "+parts.servo,"サーボモーターを使う"));
  }
 }
 // Else belongs one step to the left; the candidate moves itself there.
 if(indent&&last.indent===indent){
  const head=earlier.filter(x=>x.indent<indent).at(-1),back=head&&masked.split("\n")[head.line].match(/^[ \t]*/)[0];
  if(head&&/^(?:if|elif)\b/.test(head.text))rows.push(make("else:","ちがうとき（1つ左へ戻して書く）","else:\n    |",{dedent:back}),make("elif 条件:","ちがって、もし〜なら（1つ左へ戻して書く）","elif |",{dedent:back}));
  else if(head&&/^try\b/.test(head.text))rows.push(make("except:","エラーが起きたとき（1つ左へ戻して書く）",'except:\n    print("«エラー»")',{dedent:back}));
 }
 const specific=rows.length>0;
 if(force||word)rows.push(...named,...actions(),make('print("文字")',"文字を表示する",'print("«こんにちは»")'),wait,...(force&&!word?(smart.snippets[lang]||[]).filter(x=>["for","while","if"].includes(x.name)):[]));
 return done(rows,word,specific);
}
// Inside { } of an f-string? Then the names before the caret count as code.
function inFormat(text){
 const line=text.slice(text.lastIndexOf("\n")+1);let quote="",format=false,depth=0;
 for(let i=0;i<line.length;i++){
  const ch=line[i];
  if(!quote){if(ch==="#")return false;if(ch==='"'||ch==="'"){quote=ch;format=/(?:^|[^\w])r?f$/i.test(line.slice(0,i));depth=0}continue}
  if(ch==="\\"){i++;continue}
  if(ch===quote&&!depth){quote="";continue}
  if(format&&ch==="{"){if(line[i+1]==="{"&&!depth)i++;else depth++}
  else if(format&&ch==="}"&&depth)depth--;
 }
 return !!quote&&depth>0;
}
// Full-width signs and letters typed by accident, as ordinary ones. Null if there are none.
function halfWidth(text){
 const out=text.replace(/[\uff01-\uff5e]/g,c=>String.fromCharCode(c.charCodeAt(0)-0xfee0)).replace(/\u3000/g," ").replace(/[“”]/g,'"').replace(/[‘’]/g,"'");
 return out!==text&&/^[\x20-\x7e]+$/.test(out)?out:null;
}
const api={next,reads,variables,hiragana,inFormat,halfWidth};
if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.KakisuteGuide=api;
})(globalThis);
