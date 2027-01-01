"use strict";
// Small, offline completion engine. No execution of user code.
(function(root){
let smart=typeof module!=="undefined"&&module.exports?require("./completion-python.js"):root.KakisutePython;
const guide=typeof module!=="undefined"&&module.exports?require("./completion-guide.js"):root.KakisuteGuide;
const isPython=lang=>lang==="py"||lang==="uno";
const table=(rows,kind="関数")=>rows.trim().split("\n").filter(Boolean).map(row=>{
 const [name,signature="",description="",detail=""]=row.trim().split("|");
 return {name,signature,description,detail,kind,call:!!signature&&signature.includes("(")};
});
const data=typeof module!=="undefined"&&module.exports?require("./completion-data.js"):root.KakisuteData;
const T=typeof module!=="undefined"&&module.exports?require("./completion-types.js"):root.KakisuteTypes;
const typed=lang=>lang==="py"||lang==="java"||lang==="go";
const C=typeof module!=="undefined"&&module.exports?require("./completion-c.js"):root.KakisuteC;
const members={py:data.py.members,java:data.java.statics};
const goMembers={"fmt":[{"name":"Println","signature":"Println(a ...any) (n int, err error)","description":"値を表示し改行する","detail":"fmt","kind":"関数","call":true},{"name":"Print","signature":"Print(a ...any) (n int, err error)","description":"値を表示する","detail":"fmt","kind":"関数","call":true},{"name":"Printf","signature":"Printf(format string, a ...any) (n int, err error)","description":"書式付き出力","detail":"fmt","kind":"関数","call":true},{"name":"Sprintf","signature":"Sprintf(format string, a ...any) string","description":"書式付き文字列を作る","detail":"fmt","kind":"関数","call":true},{"name":"Scan","signature":"Scan(a ...any) (n int, err error)","description":"標準入力から値を読み取る","detail":"fmt","kind":"関数","call":true},{"name":"Scanln","signature":"Scanln(a ...any) (n int, err error)","description":"標準入力から値を読み取る","detail":"fmt","kind":"関数","call":true},{"name":"Scanf","signature":"Scanf(format string, a ...any) (n int, err error)","description":"書式に従って入力する","detail":"fmt","kind":"関数","call":true},{"name":"Errorf","signature":"Errorf(format string, a ...any) error","description":"エラー値を作る","detail":"fmt","kind":"関数","call":true}],"math":[{"name":"Sqrt","signature":"Sqrt(x float64) float64","description":"平方根","detail":"math","kind":"関数","call":true},{"name":"Pow","signature":"Pow(x, y float64) float64","description":"累乗","detail":"math","kind":"関数","call":true},{"name":"Sin","signature":"Sin(x float64) float64","description":"正弦（ラジアン）","detail":"math","kind":"関数","call":true},{"name":"Cos","signature":"Cos(x float64) float64","description":"余弦（ラジアン）","detail":"math","kind":"関数","call":true},{"name":"Tan","signature":"Tan(x float64) float64","description":"正接","detail":"math","kind":"関数","call":true},{"name":"Abs","signature":"Abs(x float64) float64","description":"絶対値","detail":"math","kind":"関数","call":true},{"name":"Floor","signature":"Floor(x float64) float64","description":"切り下げ","detail":"math","kind":"関数","call":true},{"name":"Ceil","signature":"Ceil(x float64) float64","description":"切り上げ","detail":"math","kind":"関数","call":true},{"name":"Round","signature":"Round(x float64) float64","description":"丸める","detail":"math","kind":"関数","call":true},{"name":"Log","signature":"Log(x float64) float64","description":"自然対数","detail":"math","kind":"関数","call":true},{"name":"Exp","signature":"Exp(x float64) float64","description":"指数関数","detail":"math","kind":"関数","call":true},{"name":"Pi","signature":"","description":"円周率","detail":"math","kind":"定数","call":false},{"name":"E","signature":"","description":"自然対数の底","detail":"math","kind":"定数","call":false}],"strings":[{"name":"Split","signature":"Split(s, sep string) []string","description":"文字列を分割","detail":"strings","kind":"関数","call":true},{"name":"Join","signature":"Join(elems []string, sep string) string","description":"文字列を連結","detail":"strings","kind":"関数","call":true},{"name":"Contains","signature":"Contains(s, substr string) bool","description":"部分文字列を含むか","detail":"strings","kind":"関数","call":true},{"name":"ReplaceAll","signature":"ReplaceAll(s, old, new string) string","description":"すべて置換","detail":"strings","kind":"関数","call":true},{"name":"TrimSpace","signature":"TrimSpace(s string) string","description":"前後の空白を除く","detail":"strings","kind":"関数","call":true},{"name":"ToUpper","signature":"ToUpper(s string) string","description":"大文字に変換","detail":"strings","kind":"関数","call":true},{"name":"ToLower","signature":"ToLower(s string) string","description":"小文字に変換","detail":"strings","kind":"関数","call":true},{"name":"HasPrefix","signature":"HasPrefix(s, prefix string) bool","description":"先頭一致","detail":"strings","kind":"関数","call":true},{"name":"Repeat","signature":"Repeat(s string, count int) string","description":"文字列を繰り返す","detail":"strings","kind":"関数","call":true},{"name":"Fields","signature":"Fields(s string) []string","description":"空白で分割","detail":"strings","kind":"関数","call":true}],"strconv":[{"name":"Atoi","signature":"Atoi(s string) (int, error)","description":"文字列を整数へ変換","detail":"strconv","kind":"関数","call":true},{"name":"Itoa","signature":"Itoa(i int) string","description":"整数を文字列へ変換","detail":"strconv","kind":"関数","call":true},{"name":"ParseFloat","signature":"ParseFloat(s string, bitSize int) (float64, error)","description":"文字列を実数へ変換","detail":"strconv","kind":"関数","call":true},{"name":"ParseInt","signature":"ParseInt(s string, base, bitSize int) (int64, error)","description":"文字列を整数へ変換","detail":"strconv","kind":"関数","call":true},{"name":"FormatFloat","signature":"FormatFloat(f float64, fmt byte, prec, bitSize int) string","description":"実数を文字列へ変換","detail":"strconv","kind":"関数","call":true}],"os":[{"name":"Args","signature":"","description":"コマンドライン引数","detail":"os","kind":"定数","call":false},{"name":"Stdin","signature":"","description":"標準入力","detail":"os","kind":"定数","call":false},{"name":"Stdout","signature":"","description":"標準出力","detail":"os","kind":"定数","call":false},{"name":"ReadFile","signature":"ReadFile(name string) ([]byte, error)","description":"ファイルを読む","detail":"os","kind":"関数","call":true},{"name":"WriteFile","signature":"WriteFile(name string, data []byte, perm FileMode) error","description":"ファイルへ書く","detail":"os","kind":"関数","call":true},{"name":"Open","signature":"Open(name string) (*File, error)","description":"ファイルを開く","detail":"os","kind":"関数","call":true},{"name":"Exit","signature":"Exit(code int)","description":"終了する","detail":"os","kind":"関数","call":true},{"name":"Getenv","signature":"Getenv(key string) string","description":"環境変数を読む","detail":"os","kind":"関数","call":true}],"time":[{"name":"Now","signature":"Now() Time","description":"現在時刻","detail":"time","kind":"関数","call":true},{"name":"Sleep","signature":"Sleep(d Duration)","description":"指定時間待つ","detail":"time","kind":"関数","call":true},{"name":"Since","signature":"Since(t Time) Duration","description":"経過時間","detail":"time","kind":"関数","call":true},{"name":"Second","signature":"","description":"1秒","detail":"time","kind":"定数","call":false},{"name":"Millisecond","signature":"","description":"1ミリ秒","detail":"time","kind":"定数","call":false},{"name":"Minute","signature":"","description":"1分","detail":"time","kind":"定数","call":false}],"rand":[{"name":"Intn","signature":"Intn(n int) int","description":"0以上n未満の整数乱数","detail":"math/rand","kind":"関数","call":true},{"name":"Float64","signature":"Float64() float64","description":"0以上1未満の実数乱数","detail":"math/rand","kind":"関数","call":true},{"name":"Shuffle","signature":"Shuffle(n int, swap func(i, j int))","description":"順序をランダム化","detail":"math/rand","kind":"関数","call":true}],"sort":[{"name":"Ints","signature":"Ints(x []int)","description":"整数スライスを昇順に並べ替える","detail":"sort","kind":"関数","call":true},{"name":"Strings","signature":"Strings(x []string)","description":"文字列を並べ替える","detail":"sort","kind":"関数","call":true},{"name":"Slice","signature":"Slice(x any, less func(i, j int) bool)","description":"指定条件で並べ替える","detail":"sort","kind":"関数","call":true}],"bufio":[{"name":"NewScanner","signature":"NewScanner(r io.Reader) *Scanner","description":"入力を行などに分けて読む","detail":"bufio","kind":"関数","call":true},{"name":"NewReader","signature":"NewReader(rd io.Reader) *Reader","description":"バッファ付き入力を作る","detail":"bufio","kind":"関数","call":true},{"name":"NewWriter","signature":"NewWriter(w io.Writer) *Writer","description":"バッファ付き出力を作る","detail":"bufio","kind":"関数","call":true}],"errors":[{"name":"New","signature":"New(text string) error","description":"エラーを作る","detail":"errors","kind":"関数","call":true},{"name":"Is","signature":"Is(err, target error) bool","description":"エラーが一致するか","detail":"errors","kind":"関数","call":true}],"json":[{"name":"Marshal","signature":"Marshal(v any) ([]byte, error)","description":"JSONへ変換","detail":"encoding/json","kind":"関数","call":true},{"name":"Unmarshal","signature":"Unmarshal(data []byte, v any) error","description":"JSONを読み取る","detail":"encoding/json","kind":"関数","call":true}],"utf8":[{"name":"RuneCountInString","signature":"RuneCountInString(s string) int","description":"文字（ルーン）の数を数える","detail":"unicode/utf8","kind":"関数","call":true},{"name":"ValidString","signature":"ValidString(s string) bool","description":"UTF-8として正しいか","detail":"unicode/utf8","kind":"関数","call":true}]};
const goBuiltins=data.go.builtins;
members.go=goMembers;
members.uno={...smart.modules,...smart.constants};
const goPaths={"fmt":"fmt","math":"math","strings":"strings","strconv":"strconv","os":"os","time":"time","rand":"math/rand","sort":"sort","bufio":"bufio","errors":"errors","json":"encoding/json","utf8":"unicode/utf8"};
// The plain-worded rows first, then the rest of the packages' functions.
for(const pkg of Object.keys(goPaths)){const rows=data.go.members[pkg]||[];data.go.members[pkg]=goMembers[pkg]=[...rows,...(goMembers[pkg]||[]).filter(x=>!rows.some(r=>r.name===x.name))].map(x=>({...x,path:goPaths[pkg]}))}
const idStart=/[\p{L}_$]/u,idPart=/[\p{L}\p{N}_$]/u;
// Preserve indices, mask strings/comments, and flag a caret inside them.
function lex(text,lang,preserveLiterals=false){
 let masked=text.split(""),i=0,inside=false,context="code";
 while(i<text.length){
  const start=i, ch=text[i];
  let close="",line=false,closed=false;
  if((isPython(lang)&&ch==="#")||(!isPython(lang)&&text.startsWith("//",i))){line=true;i+=isPython(lang)?1:2}
  else if(!isPython(lang)&&text.startsWith("/*",i)){close="*/";i+=2}
  else if(lang==="go"&&ch==="\x60"){close=ch;i++}
  else if(ch==="'"||ch==='"'){close=isPython(lang)&&text.startsWith(ch.repeat(3),i)?ch.repeat(3):ch;i+=close.length}
  else {i++;continue}
  if(line){while(i<text.length&&text[i]!=="\n")i++;closed=i<text.length}
  else {while(i<text.length){if(close!=="*/"&&close!=="\x60"&&text[i]==="\\"){i=Math.min(i+2,text.length);continue}if(text.startsWith(close,i)){i+=close.length;closed=true;break}if(close.length===1&&close!=="\x60"&&text[i]==="\n"){closed=true;break}i++}}
  for(let j=start;j<i;j++)if(text[j]!=="\n")masked[j]=preserveLiterals&&close&&close!=="*/"?"x":" ";
  inside=i===text.length&&!closed;
  context=inside?(line||close==="*/"?"comment":close):"code";
 }
 return {masked:masked.join(""),inside,context};
}
const escapeRE=text=>text.replace(/[.*+?^${}()|[\]\\]/g,"\\$&");
// Classes written in the edited code: their methods and self attributes.
function classRows(lang,code,name){
 const lines=code.split("\n"),at=lines.findIndex(x=>new RegExp("^class\\s+"+escapeRE(name)+"\\b").test(x));
 if(at<0)return null;
 const rows=new Map();
 for(const line of lines.slice(at+1)){
  if(/^\S/.test(line)&&!line.startsWith("#"))break;
  const def=line.match(/^\s+def\s+([\p{L}_][\p{L}\p{N}_]*)\s*\(\s*self\s*,?\s*([^)]*)\)/u);
  if(def&&!def[1].startsWith("__"))rows.set(def[1],{name:def[1],signature:def[1]+"("+def[2]+")",description:name+" の命令",kind:"関数",call:true});
  for(const m of line.matchAll(/\bself\.([\p{L}_][\p{L}\p{N}_]*)\s*=(?!=)/gu))if(!rows.has(m[1]))rows.set(m[1],{name:m[1],signature:"",description:name+" の値",kind:"変数",call:false});
 }
 return [...rows.values()];
}
// What the value written before a dot offers. text is that expression.
function typedMembers(lang,text,code,at){
 const rows=T.members(lang,code,text,at,lex);
 return lang==="go"&&!rows.length&&Object.hasOwn(goMembers,text)?goMembers[text]:rows;
}
function typeMembers(lang,code,type){return classRows(lang,code,type)??(lang==="uno"?smart.types:members[lang])[type]??[]}
// The kind of value a name holds, from its last assignment. Never runs code.
function typeOfName(lang,code,name,depth=0){
 if(depth>4)return "";
 if(name==="self")return [...code.matchAll(/^class\s+([\p{L}_][\p{L}\p{N}_]*)/gmu)].at(-1)?.[1]??"";
 let found="";
 for(const m of code.matchAll(new RegExp("(?:^|[\\n:;])[ \\t]*"+escapeRE(name)+"[ \\t]*=(?!=)[ \\t]*([^\\n]*)","gu")))found=typeOf(lang,code,m[1].trim(),depth+1)||found;
 return found;
}
// The same in the words of completion-guide.js.
function kindOfName(lang,code,name,at){
 if(lang!=="py")return typeOfName(lang,code,name);
 const type=T.show(lang,T.reader(lang,code,lex).typeOfName(name,at))||"",base=type.match(/^\w*/)[0];
 return base==="int"||base==="float"?"数":base;
}
function typeOf(lang,code,expr,depth=0){
 const method=expr.match(/["'\])]\.(\w+)\([^()]*\)\s*(?:#.*)?$/)?.[1],made=smart.results;
 if(method)return method!=="get"&&Object.hasOwn(made,method)?made[method]:"";
 if(/^(?:\[|list\s*\()/.test(expr))return "list";
 if(/^(?:\{|dict\s*\()/.test(expr))return "dict";
 if(/^(?:["']|str\s*\()/.test(expr))return "str";
 if(/^b["']/.test(expr))return lang==="uno"?"bytes":"";
 const call=expr.match(/^((?:[\p{L}_][\p{L}\p{N}_]*\.)*)([\p{L}_][\p{L}\p{N}_]*)\s*\(.*\)\s*(?:#.*)?$/u);
 if(call){
  if(!call[1]&&new RegExp("^class\\s+"+escapeRE(call[2])+"\\b","m").test(code))return call[2];
  const original=call[1]?call[2]:code.match(new RegExp("\\b(\\w+)\\s+as\\s+"+escapeRE(call[2])+"\\b"))?.[1]??call[2];
  // d.get() is not requests.get().
  if(original==="get"&&call[1]&&!/requests\.$/.test(call[1]))return "";
  return Object.hasOwn(made,original)?made[original]:"";
 }
 const name=expr.match(/^[\p{L}_][\p{L}\p{N}_.]*(?=\s*(?:#|$))/u)?.[0];
 return name?typeOfName(lang,code,name,depth+1):"";
}
function resolve(lang,chain,code,at=code.length){
 if(typed(lang)){const rows=typedMembers(lang,chain,code,at);if(rows.length||lang!=="go")return rows}
 const all=members[lang]||{};
 // A variable of the same name hides a module that is not imported: sensor = ADC(14).
 const hidden=isPython(lang)&&!new RegExp("^[ \\t]*import[ \\t][^\\n]*\\b"+escapeRE(chain)+"\\b","m").test(code)&&typeOfName(lang,code,chain);
 if(!hidden&&Object.hasOwn(all,chain))return all[chain];
 const first=chain.split(".")[0],tail=chain.slice(first.length);
 if(isPython(lang)){
  for(const m of code.matchAll(/^\s*import\s+([\w.]+)\s+as\s+(\w+)/gm))if(m[2]===first&&Object.hasOwn(all,m[1]+tail))return all[m[1]+tail];
  const type=typeOfName(lang,code,chain);
  if(type==="Pin"&&/\bIN\b/.test([...code.matchAll(new RegExp("^[ \\t]*"+escapeRE(chain)+"[ \\t]*=(?!=)([^\\n#]*)","gmu"))].at(-1)?.[1]||""))return smart.types.Pin.filter(x=>x.name==="value"||x.name==="irq");
  if(type)return typeMembers(lang,code,type);
  // A function's parameter, for example: offer what any part can do.
  if(lang==="uno"&&!tail&&!Object.hasOwn(smart.modules,first)&&new RegExp("[(,]\\s*"+escapeRE(first)+"\\s*[,)=]").test(code)){
   const seen=new Map();
   for(const name of ["Pin","ADC","PWM","Servo","WLAN"])for(const row of smart.types[name])if(!seen.has(row.name))seen.set(row.name,{...row,detail:name});
   return [...seen.values()];
  }
 }else if(lang==="go"){
  for(const m of goImports(code)){
   if(m.alias===first&&!tail){
    const pkg=Object.keys(goPaths).find(k=>goPaths[k]===m.path);
    if(pkg)return goMembers[pkg];
   }
  }
 }
 return [];
}
const moduleNames=lang=>Object.keys(lang==="uno"?smart.modules:data.py.moduleHelp);
const moduleHelp=lang=>lang==="uno"?smart.moduleHelp:data.py.moduleHelp;
const autoImports=lang=>lang==="py"?data.py.autoImports:smart.autoImports[lang];
const snippets=lang=>Object.hasOwn(data.snippets,lang)?data.snippets[lang]:smart.snippets[lang]||[];
let globalCache=null;
function globals(lang,code,keywords,caret){
 if(lang==="c")return C.globals(code,keywords,lex,caret);
 const key=(keywords||[]).join(" ")+(typed(lang)?" "+(caret??code.length):"");
 if(globalCache?.lang===lang&&globalCache.code===code&&globalCache.key===key)return globalCache.rows;
 const result=new Map();
 for(const name of keywords||[])result.set(name,{name,kind:"キーワード",signature:""});
 for(const row of (lang==="uno"?smart.builtins:isPython(lang)?data.py.builtins:lang==="go"?goBuiltins:data.java.types))result.set(row.name,row);
 if(isPython(lang)){
  for(const name of moduleNames(lang))if(!result.has(name))result.set(name,{name,kind:"モジュール",description:moduleHelp(lang)[name]||""});
  for(const m of code.matchAll(/^\s*from\s+([\w.]+)\s+import\s+([^\n#]+)/gm))for(const part of m[2].split(",")){
   const p=part.trim().replace(/[()]/g,"").split(/\s+as\s+/),item=(Object.hasOwn(members[lang],m[1])?members[lang][m[1]]:[]).find(x=>x.name===p[0]);if(item)result.set(p[1]||p[0],{...item,name:p[1]||p[0]});
  }
 }
 if(lang==="go"){
  for(const [name,path] of Object.entries(goPaths))result.set(name,{name,kind:"パッケージ",detail:path,description:data.go.packageHelp[name]||"",path,insert:name+"."});
  for(const m of goImports(code))if(m.alias&&!result.has(m.alias))result.set(m.alias,{name:m.alias,kind:"パッケージ",detail:m.path});
 }
 const masked=lex(code,lang).masked,outside=new Set();
 if(typed(lang)){
  const reader=T.reader(lang,code,lex),at=caret??code.length;
  for(const x of reader.names)outside.add(x.name);
  for(const t of reader.types.values())for(const x of t.rows)outside.add(x.name);
  for(const [name,item] of reader.types)result.set(name,{name,signature:lang==="py"?name+"("+item.signature+")":lang==="java"&&item.constructors.length?name+item.constructors.at(-1):"",description:"自分で作った"+(lang==="go"?"型":"クラス"),kind:"クラス",call:lang==="py"});
  const cls=lang==="java"&&reader.classAt(at);
  if(cls)for(const row of reader.pretty(cls.rows,cls.name))if(!result.has(row.name)||result.get(row.name).kind!=="変数")result.set(row.name,row);
  // The nearest one wins when a name is used twice.
  for(const x of lang==="py"?reader.names.filter(x=>x.from<=at&&at<=x.to):reader.names.filter(x=>x.from<=at&&at<=x.to&&x.pos<at))if(!/^__/.test(x.name)&&(lang!=="py"||!result.get(x.name)?.call)&&result.get(x.name)?.kind!=="変数")
   result.set(x.name,{name:x.name,signature:"",description:x.param?"受け取った値":x.fixed?"変えられない値":"",detail:T.show(lang,reader.typeOfName(x.name,at)),kind:"変数",call:false});
 }
 if(lang==="go")for(const m of masked.matchAll(/\bfunc\s+([\p{L}_][\p{L}\p{N}_]*)\s*(\([^)\n]*\))\s*([^{\n]*)\{/gu)){
  if(m[1]!=="main")result.set(m[1],{name:m[1],signature:m[1]+m[2]+(m[3].trim()?" "+m[3].trim():""),description:"編集中の関数",kind:"関数",call:true});
 }
 if(lang!=="java")for(const m of masked.matchAll(isPython(lang)?/\bdef\s+([\p{L}_][\p{L}\p{N}_]*)\s*(\([^)\n]*\))/gu:/\b([\p{L}_$][\p{L}\p{N}_$]*)\s*(\([^)\n]*\))\s*\{/gu)){
  if(!["if","for","while","switch","catch","with","main"].includes(m[1])&&!(lang==="go"&&result.get(m[1])?.call))result.set(m[1],{name:m[1],signature:m[1]+m[2],description:"編集中の関数",kind:"関数",call:true});
 }
 if(isPython(lang)){
  for(const m of masked.matchAll(/(?:^|[\n:;])[ \t]*([\p{L}_][\p{L}\p{N}_]*)[ \t]*=(?!=)|\bfor[ \t]+([\p{L}_][\p{L}\p{N}_]*)[ \t]+in\b|^class[ \t]+([\p{L}_][\p{L}\p{N}_]*)/gmu)){
   const name=m[1]||m[2]||m[3];
   if(lang==="py")continue;
   if(m[3])result.set(name,{name,signature:name+"()",description:"編集中のクラス",kind:"クラス",call:true});
   else if(!result.get(name)?.call)result.set(name,{name,signature:"",description:"",detail:typeOfName(lang,code,name),kind:"変数",call:false});
  }
  // Not imported yet: choosing one adds the import line.
  for(const [module,name] of autoImports(lang)){
   if(!name){if(!pythonImports(masked).some(x=>!x.name&&x.module===module)){const row=result.get(module);if(row?.kind==="モジュール")result.set(module,{...row,detail:"import "+module,imports:[[module]]})}continue}
   if(result.has(name))continue;
   const item=members[lang][module].find(x=>x.name===name);if(!item)continue;
   result.set(name,{...item,detail:"from "+module,imports:[[module,name]]});
  }
 }
 for(const m of masked.matchAll(/(?<![\p{L}\p{N}_$]|\.\s*)[\p{L}_$][\p{L}\p{N}_$]*/gu))if(!result.has(m[0])&&!outside.has(m[0]))result.set(m[0],{name:m[0],kind:"識別子"});
 const rows=[...result.values()];globalCache={lang,code,key,rows};return rows;
}
// How well a candidate fits what was typed: smaller is better, null is no match.
const japanese=/[\u3040-\u30ff\u3400-\u9fff]/;
function match(row,word){
 const name=row.name;
 if(!word||name.startsWith(word)||row.alias?.startsWith(word)||word.length>3&&row.alias&&word.startsWith("rand"))return 0;
 const low=name.toLowerCase(),typed=word.toLowerCase();
 if(low.startsWith(typed))return 1;
 if(low.includes("."+typed))return 1;
 if(japanese.test(word)){const read=guide.reads(row,word,true);return read!==null?1+read:(row.label||"").includes(word)?1:(row.description||"").includes(word)?2:null}
 return letters(low,typed)??(guide.reads(row,word,false)===null?null:5);
}
function letters(low,typed){
 if(typed.length<2)return null;
 if(low.split("_").slice(1).some(part=>part.startsWith(typed)))return 2;
 if(low[0]!==typed[0])return null;
 let i=0;for(const ch of low)if(ch===typed[i])i++;
 return i===typed.length&&typed.length*3>=low.length?3:null;
}
// One slip of the finger: a wrong, missing, extra or swapped letter.
function nearly(name,typed){
 const a=name.toLowerCase(),b=typed.toLowerCase();
 if(a===b||Math.abs(a.length-b.length)>1)return false;
 let i=0,x=a.length,y=b.length;
 while(i<Math.min(x,y)&&a[i]===b[i])i++;
 while(x>i&&y>i&&a[x-1]===b[y-1]){x--;y--}
 return x-i<=1&&y-i<=1||x-i===2&&y-i===2&&a[i]===b[i+1]&&a[i+1]===b[i];
}
function pythonImports(masked){
 const rows=[];
 for(const m of masked.matchAll(/^[ \t]*from[ \t]+([\w.]+)[ \t]+import[ \t]+([^\n]+)/gm))for(const part of m[2].split(","))rows.push({module:m[1],name:part.replace(/[()]/g,"").trim().split(/\s+as\s+/)[0],offset:m.index,end:m.index+m[0].trimEnd().length,simple:!/[()\\*]|\bas\b/.test(m[2])});
 for(const m of masked.matchAll(/^[ \t]*import[ \t]+([^\n]+)/gm))for(const part of m[1].split(","))rows.push({module:part.trim().split(/\s+as\s+/)[0],offset:m.index,end:m.index+m[0].trimEnd().length});
 return rows;
}
// Where and what to insert so that a name is available. Null if it already is.
function missingPythonImport(lang,code,[module,name]){
 const masked=lex(code,lang).masked,all=pythonImports(masked).filter(x=>!/^[ \t]/.test(code.slice(x.offset)));
 if(all.some(x=>x.module===module&&(name?x.name===name||x.name==="*":!x.name)))return null;
 const same=name&&all.find(x=>x.module===module&&x.name&&x.simple);
 if(same)return {offset:same.end,text:", "+name};
 const line=name?"from "+module+" import "+name:"import "+module;
 const last=all.reduce((a,b)=>b.end>(a?.end??-1)?b:a,null);
 if(last)return {offset:last.end,text:"\n"+line};
 const comments=code.match(/^(?:[ \t]*#[^\n]*\n)*/)[0].length;
 return {offset:comments,text:line+"\n"+(code.slice(comments).trim()?"\n":"")};
}
// Suggestions that depend on the place rather than the typed letters.
function pythonContext(lang,code,caret){
 const line=code.slice(code.lastIndexOf("\n",caret-1)+1,caret);
 let m;
 if(m=line.match(/^\s*(from|import)\s+(\w*)$/))return {word:m[2],rows:moduleNames(lang).map(name=>({name,signature:"",description:moduleHelp(lang)[name]||"",kind:"モジュール",insert:name+(m[1]==="from"?" import ":"")}))};
 if(m=line.match(/^\s*from\s+(\w+)\s+(\w*)$/))return Object.hasOwn(members[lang],m[1])&&"import".startsWith(m[2])?{word:m[2],rows:[{name:"import",signature:"",description:"使うものを選ぶ",kind:"キーワード",insert:"import "}]}:null;
 if(m=line.match(/^\s*from\s+([\w.]+)\s+import\s+((?:\w+\s*,\s*)*)(\w*)$/)){
  const used=m[2].split(",").map(x=>x.trim());
  return {word:m[3],rows:(Object.hasOwn(members[lang],m[1])?members[lang][m[1]]:[]).filter(x=>!used.includes(x.name)).map(x=>({...x,insert:x.name}))};
 }
 return null;
}
// Places in Python, Java and Go where only some things make sense. null: nothing
// to offer, undefined: the usual candidates.
function typedContext(lang,code,caret,state){
 const line=code.slice(code.lastIndexOf("\n",caret-1)+1,caret),at=caret-line.length;let m;
 if(state.inside){
  if(state.context!=='"'&&state.context!=="'")return null;
  if(lang==="py"){
   m=line.match(/(?:^|[^\w])[fF]("|')((?:(?!\1).)*)$/);if(!m)return null;
   const text=m[2].replaceAll("{{","  "),open=text.lastIndexOf("{");if(open<0||text.indexOf("}",open)>=0)return null;
   const inner=text.slice(open+1),from=caret-inner.length,colon=T.pieces(inner,":");
   if(colon.length>1)return {word:inner.slice(colon[1][0]),start:from+colon[1][0],rows:data.py.specs.map(([name,description])=>({name,description,signature:"",detail:"",kind:"変換指定",insert:name}))};
   return {code:code.slice(0,at)+" ".repeat(from-at)+inner+"\n"+code.slice(caret).replace(/^[^\n]*\n?/,"")};
  }
  if(m=line.match(/\b(?:printf|format|formatted|Printf|Sprintf|Errorf)\s*\(\s*"((?:[^"\\]|\\.)*)$/)){
   const verb=m[1].match(/%[-+0-9.]*[a-zA-Z]?$/);if(!verb||/%%$/.test(m[1]))return null;
   return {word:verb[0],start:caret-verb[0].length,rows:data.verbs[lang]};
  }
  if(lang==="go"&&(m=line.match(/^\s*(import\s+)?(?:\w+\s+)?"([\w\/]*)$/))&&(m[1]||/\bimport\s*\([^)]*$/.test(code.slice(0,at))))return {word:m[2],start:caret-m[2].length,rows:Object.entries(goPaths).map(([name,path])=>({name:path,signature:"",description:data.go.packageHelp[name]||"",kind:"パッケージ",insert:path}))};
  return null;
 }
 if(lang==="java"){
  if(m=line.match(/^\s*import\s+([\w.]*)$/))return {word:m[1],start:caret-m[1].length,rows:data.java.packages.map(([name,description])=>({name,description,signature:"",kind:"パッケージ",insert:name+(/^\s*;/.test(code.slice(caret))?"":";")}))};
  if(m=line.match(/(?:([A-Z]\w*)\s*(?:<[^=]*>)?\s+\w+\s*=\s*|[^\w])new\s+(\w*)$/)){
   const want={List:"ArrayList",Map:"HashMap",Set:"HashSet"}[m[1]]||m[1],makers=data.java.makers;
   const rows=[...data.java.types.filter(x=>makers[x.name]).map(x=>({...x,insert:makers[x.name],label:makers[x.name].replace("|","")})),...[...T.reader(lang,code,lex).types.values()].map(x=>({name:x.name,signature:x.name+(x.constructors.at(-1)||"()"),description:"自分で作ったクラス",kind:"クラス",insert:x.name+(x.constructors.length&&!/^\(\s*\)$/.test(x.constructors.at(-1))?"(|)":"()|")}))];
   return {word:m[2],start:caret-m[2].length,rows:rows.map(x=>x.name===want?{...x,first:true}:x),eager:!!m[1]&&rows.some(x=>x.name===want)};
  }
  if(/(?:^|[\s(,])(?:int|double|long|float|boolean|char|var|class|[A-Z]\w*(?:<[\w\s,.<>\[\]?]*>)?)(?:\[\])*\s+[\p{L}_]\w*$/u.test(line))return null;
 }
 if(lang==="go"){
  if(/(?:^|[^\w])(?:var|const|func|type|package)\s+\w+$/.test(line))return null;
  // Person{ : its fields by name.
  const before=lex(code.slice(0,caret),lang).masked;let depth=0,open=-1;
  for(let i=before.length-1;i>=0;i--){if(")]}".includes(before[i]))depth++;else if("([{".includes(before[i])){if(depth)depth--;else{open=i;break}}}
  const name=before[open]==="{"&&before.slice(0,open).match(/(?<!\b(?:func.*|type|struct|if|for|switch|range)\s)([\p{L}_]\w*)$/u)?.[1],type=name&&T.reader(lang,code,lex).types.get(name);
  if(type?.rows?.length&&(m=before.slice(open+1).match(/(?:^|,)\s*(\w*)$/))){const inside=before.slice(open);return {word:m[1],start:caret-m[1].length,more:type.rows.filter(x=>!x.call&&!new RegExp("\\b"+escapeRE(x.name)+"\\s*:").test(inside)).map(x=>({...x,detail:T.show(lang,x.returns),insert:x.name+": ",first:true}))}}
 }
 if(lang==="py"&&(m=line.match(/[(,]\s*([a-z_]\w*)$/))){
  const row=signature(lang,code,caret),sig=row?.signature.match(/\((.*)\)/)?.[1];
  if(sig&&row.arg>0)return {word:m[1],start:caret-m[1].length,more:sig.split(/,\s*/).map(x=>x.match(/^(\w+)=(.*)$/)).filter(Boolean).map(x=>({name:x[1]+"=",signature:"",description:{end:"最後に付ける文字（はじめは改行）",sep:"間に入れる文字（はじめは空白）",reverse:"True なら大きい順",key:"並べ方・比べ方を決める関数",encoding:"文字の種類。\"utf-8\" と書く",start:"最初の番号"}[x[1]]||"書かないと "+x[2],detail:"",kind:"設定",insert:x[1]+"="}))};
 }
 return undefined;
}
function argumentValues(lang,code,caret){
 if(lang!=="uno")return null;
 const pre=code.slice(0,caret),masked=lex(pre,lang).masked;
 let depth=0,arg=0,open=-1;
 for(let i=masked.length-1;i>=0&&open<0;i--){
  const ch=masked[i];
  if(")]}".includes(ch))depth++;
  else if("([{".includes(ch)){if(depth)depth--;else if(ch==="(")open=i;else return null}
  else if(ch===","&&!depth)arg++;
  else if(ch==="\n"&&!depth)return null;
 }
 if(open<0)return null;
 const start=Math.max(masked.lastIndexOf(",",caret-1),open)+1,word=pre.slice(start).trimStart();
 if(!/^[\w.]*$/.test(word)||/^[A-Za-z_]\w*\.$/.test(word)&&word!=="Pin.")return null;
 const call=masked.slice(0,open).match(/([\p{L}_][\p{L}\p{N}_.]*)\s*$/u)?.[1];
 if(!call||/\bdef\s+$/.test(masked.slice(0,open-call.length)))return null;
 const dot=call.lastIndexOf("."),name=call.slice(dot+1),owner=dot<0?"":typeOfName(lang,code,call.slice(0,dot));
 const rows=smart.values[owner?owner+"."+name:name]?.[arg];
 if(!rows)return null;
 // Follow the way the code refers to the module: machine.Pin(13, machine.Pin.OUT).
 const prefix=dot>0&&!owner?call.slice(0,dot+1):"";
 return {word,start:caret-word.length,rows:rows.map(x=>{
  if(x.name.startsWith("Pin.")&&prefix)return {...x,name:prefix+x.name};
  if(x.name.startsWith("network."))return {...x,name:prefix?prefix+x.name.slice(8):x.name,imports:prefix?[]:[["network"]]};
  return x.name.startsWith("Pin.")?{...x,imports:[["machine","Pin"]]}:x;
 })};
}
function complete(lang,code,caret,keywords=[],force=false){
 const prefix=code.slice(0,caret),state=lex(prefix,lang);
 const spot=typed(lang)?typedContext(lang,code,caret,state):undefined;
 // In an f-string the names between { } are code.
 const format=state.inside&&(lang==="py"?!!spot&&!spot.rows:lang==="uno"&&smart.parts.formats&&guide.inFormat(prefix));
 if(spot===null||state.inside&&lang!=="c"&&!spot&&!format)return null;
 const source=spot?.code||code;
 let start=caret,end=caret;
 while(start>0&&idPart.test(code[start-1]))start--;
 while(end<code.length&&idPart.test(code[end]))end++;
 let word=code.slice(start,caret),pool=null,extra=[],skip=null;
 let chain=typed(lang)?code[start-1]==="."&&T.receiver(lang,source,start-1,lex)?.text:prefix.slice(0,start).match(/([\p{L}_$][\p{L}\p{N}_$]*(?:\.[\p{L}_$][\p{L}\p{N}_$]*)*)\.$/u)?.[1];
 if(typed(lang)&&!chain&&code[start-1]===".")return null;
 if(spot?.rows){
  word=spot.word;start=spot.start;if(!state.inside)end=Math.max(end,caret);else end=caret;pool=spot.rows;chain="";
  if(!word&&!force&&!state.inside&&!spot.eager&&!/^\s*import\s/.test(prefix.slice(prefix.lastIndexOf("\n")+1)))return null;
 }else if(spot?.more&&!chain)extra=spot.more.filter(x=>match(x,word)!==null);
 if(format&&!chain&&!word){
  const vars=guide.variables(lex(code,lang).masked,code,x=>kindOfName(lang,code,x,caret),caret);
  return vars.length?{start,end,passive:true,rows:vars.reverse().slice(0,9).map(x=>({name:x.name,signature:"",description:"変数の中身を入れる",detail:"",kind:"変数",call:false}))}:null;
 }
 if(!pool&&isPython(lang)&&!format){
  const place=pythonContext(lang,code,caret);
  if(place){word=place.word;pool=place.rows}
  else{
   const value=argumentValues(lang,code,caret);
   if(value){
    extra=value.rows.filter(x=>match(x,value.word)!==null&&x.name!==value.word).map(x=>({...x,first:true}));
    if(extra.length&&(!value.word||/^\d|\./.test(value.word))){start=value.start;word=value.word;pool=[]}
   }
  }
  if(!pool&&!chain&&!extra.length){
   const next=guide.next({lang,code,caret,masked:lex(code,lang).masked,smart,typeOfName:x=>kindOfName(lang,code,x,caret),force});
   if(next&&next.word===word){
    if(!word&&(next.specific||force)){
     const more=force?globals(lang,code,keywords,start).filter(x=>x.name!==word).sort((a,b)=>Number(a.kind==="識別子")-Number(b.kind==="識別子")).slice(0,30):[];
     return {start,end,rows:[...next.rows,...more],passive:true};
    }
    extra=next.rows;
   }
  }
  if(!pool&&/^\s*(?:def|class|for)\s+[\p{L}\p{N}_]*$/u.test(prefix.slice(prefix.lastIndexOf("\n")+1)))return null; // naming something new
 }
 if(lang==="c"){
  const place=C.context(code,caret,start,end,state,lex,force);
  if(place===null||state.inside&&!place)return null;
  if(place){
   start=place.start??start;end=place.end??end;word=place.word;
   if(place.rows)pool=place.rows;
   else{extra=place.extra.filter(x=>match(x,word)!==null);skip=place.skip;if(place.only)pool=[]}
  }
 }
 if(!pool){
  if(!chain&&(!word||!idStart.test(word[0]))&&!force)return null;
  pool=chain&&lang!=="c"?resolve(lang,chain,source,start-1):globals(lang,source,keywords,start);
  if(skip)pool=pool.filter(x=>!skip.has(x.name));
  if(lang!=="c"&&!chain&&word&&/^[ \t]*$/.test(prefix.slice(prefix.lastIndexOf("\n")+1,start)))extra=[...extra,...snippets(lang)];
 }
 // An input in a condition: the whole comparison.
 if(chain&&pool.some(x=>x.name==="value")&&!pool.some(x=>x.name==="on")&&/^[ \t]*(?:if|elif|while)\b/.test(prefix.slice(prefix.lastIndexOf("\n")+1))&&!code.slice(end).split("\n",1)[0].trim())
  extra=[["0","押されている（PULL_UPのとき）"],["1","押されていない"]].map(([x,text])=>({name:"value() == "+x,signature:"",description:text,detail:"",kind:"つぎの候補",call:false,insert:"value() == "+x+":\n    |",first:true}));
 const next=code.slice(end),usable=x=>force&&!(x.kind==="識別子"&&x.name===word)||x.name!==word||x.insert||x.call&&!/^\s*\(/.test(next);
 const ranked=[],seen=new Set();
 for(const row of [...extra,...pool]){
  const key=(row.label||row.name)+(row.kind==="ひな形"?" ":"");if(seen.has(key))continue;const rank=match(row,word);if(rank!==null&&usable(row)){seen.add(key);ranked.push({row,rank})}
 }
 if(!ranked.length&&word.length>=3&&/^[\p{L}_]/u.test(word))for(const row of pool)if(row.kind!=="識別子"&&nearly(row.name,word))ranked.push({row,rank:4});
 const given=new Set(["メンバー","ヘッダ","前処理","変換指定","特殊文字"]);
 const order=x=>x.first||given.has(x.kind)?0:x.kind==="ひな形"?(x.after?3.5:1):x.kind==="変数"||x.kind==="設定"?2:x.signature?3:4;
 ranked.sort((a,b)=>a.rank-b.rank||Number(a.row.name!==word)-Number(b.row.name!==word)||(chain&&typed(lang)?0:order(a.row)-order(b.row))||(a.row.weight||0)-(b.row.weight||0)||(a.row.first&&b.row.first||given.has(a.row.kind)||chain&&lang!=="c"||a.row.kind==="ひな形"&&b.row.kind==="ひな形"?0:a.row.name.localeCompare(b.row.name)));
 const rows=ranked.slice(0,30).map(x=>x.row);
 return rows.length?{start,end,rows}:null;
}
// The whole edit for a chosen Python candidate or ready-made block.
function acceptEdit(lang,code,start,end,row){
 const line=code.slice(code.lastIndexOf("\n",start-1)+1,start),indent=row.dedent??line.match(/^[ \t]*/)[0];
 const called=/^\s*\(/.test(code.slice(end));
 let text=row.insert??row.name;
 if(row.insert===undefined&&row.call&&!called)text+=/\(\)$/.test(row.signature)?"()|":"(|)";
 text=text.replaceAll("\n","\n"+indent);
 let from=text.search(/[«|]/),to;
 if(from<0)from=to=text.length;
 else if(text[from]==="|"){text=text.slice(0,from)+text.slice(from+1);to=from}
 else{to=text.indexOf("»")-1;text=text.replace("«","").replace("»","")}
 if(row.dedent!==undefined)start-=line.length-indent.length;
 let next=code.slice(0,start)+text+code.slice(end),a=start+from,b=start+to;
 const added=[];
 for(const item of row.imports||[]){
  const edit=missingPythonImport(lang,next,item);if(!edit)continue;
  next=next.slice(0,edit.offset)+edit.text+next.slice(edit.offset);
  if(edit.offset<=a){a+=edit.text.length;b+=edit.text.length}
  added.push(item.at(-1));
 }
 if(row.java||row.path){
  const edit=row.java?missingJavaImport(next,row.java):missingGoImport(next,row.path);
  if(edit){next=next.slice(0,edit.offset)+edit.text+next.slice(edit.offset);if(edit.offset<=a){a+=edit.text.length;b+=edit.text.length}added.push(row.java||row.path)}
 }
 if(row.header){
  const edit=missingHeader(next,row.header);
  if(edit){next=next.slice(0,edit.offset)+edit.text+next.slice(edit.offset);if(edit.offset<=a){a+=edit.text.length;b+=edit.text.length}added.push("<"+row.header+">")}
 }
 return {text:next,start:a,end:b,added};
}
function signature(lang,code,caret,keywords=[]){
 const pre=lex(code.slice(0,caret),lang).masked,stack=[];
 for(let i=0;i<pre.length;i++){
  const ch=pre[i];
  if("([{".includes(ch))stack.push({ch,i,arg:0});
  else if(")]}".includes(ch)){if(stack.length&&"([{".indexOf(stack.at(-1).ch)===")]}".indexOf(ch))stack.pop()}
  else if(ch===","&&stack.at(-1)?.ch==="(")stack.at(-1).arg++;
 }
 for(let i=stack.length-1;i>=0;i--){
  const x=stack[i];if(x.ch!=="(")continue;
  const m=pre.slice(0,x.i).match(typed(lang)?/(\.?[\p{L}_$][\p{L}\p{N}_$]*)\s*$/u:/([\p{L}_$][\p{L}\p{N}_$]*(?:\.[\p{L}_$][\p{L}\p{N}_$]*)*)\s*$/u);
  if(!m)continue;
  const parts=m[1].split("."),name=parts.pop(),owner=typed(lang)?parts.length&&T.receiver(lang,code,m.index,lex)?.text:parts.join(".");
  if(typed(lang)&&parts.length&&!owner)continue;
  const pool=owner?resolve(lang,owner,code,x.i):globals(lang,code,keywords,lang==="c"?x.i:undefined);
  const row=pool.find(r=>r.name===name&&r.signature&&(lang!=="c"||r.call));
  if(row)return {...row,arg:x.arg};
 }
 return null;
}
function lookup(lang,code,caret,keywords=[]){
 const masked=lex(code,lang).masked;
 let a=caret,b=caret;
 while(a>0&&idPart.test(masked[a-1]))a--;
 while(b<masked.length&&idPart.test(masked[b]))b++;
 if(a===b)return null;
 const name=masked.slice(a,b),chain=typed(lang)?masked[a-1]==="."&&T.receiver(lang,code,a-1,lex)?.text:masked.slice(0,a).match(/([\p{L}_$][\p{L}\p{N}_$]*(?:\.[\p{L}_$][\p{L}\p{N}_$]*)*)\.$/u)?.[1];
 const pool=chain?resolve(lang,chain,code,a):globals(lang,code,keywords,lang==="c"?b+1:undefined);
 const row=pool.find(x=>x.name===name&&x.signature);
 return row?{...row,start:a,end:b}:null;
}
function missingHeader(code,header){
 if(!header||!C.allHeaders.has(header))return null;
 const re=/^[ \t]*#[ \t]*include[ \t]*[<"]([^>"]+)[>"].*$/gm;
 const masked=lex(code,"c").masked;
 let last=0,depth=0;
 for(const line of code.matchAll(/^.*$/gm)){
  const m=masked.slice(line.index,line.index+line[0].length).trim();
  if(/^#\s*(if|ifdef|ifndef)\b/.test(m))depth++;
  else if(/^#\s*endif\b/.test(m))depth=Math.max(0,depth-1);
  if(depth===0&&/^#\s*include\b/.test(m)){
   re.lastIndex=0;const inc=re.exec(line[0]);
   if(inc){if(inc[1]===header)return null;last=line.index+line[0].length;if(code[last]==="\n")last++}
  }
 }
 return {offset:last,text:(last&&code[last-1]!=="\n"?"\n":"")+"#include <"+header+">\n"};
}
function missingJavaImport(code,name){
 const masked=lex(code,"java").masked,all=[...masked.matchAll(/^[ \t]*import\s+([\w.*]+)\s*;/gm)];
 if(all.some(m=>m[1]===name||m[1]===name.replace(/\w+$/,"*")))return null;
 const last=all.at(-1)||masked.match(/^[ \t]*package\s+[\w.]+\s*;/m);
 if(last)return {offset:last.index+last[0].length,text:"\nimport "+name+";"};
 return {offset:0,text:"import "+name+";\n\n"};
}
function goImports(code){
 const masked=lex(code,"go").masked,rows=[];
 const add=(line,offset)=>{
  const m=line.match(/^\s*(?:import\s+)?(?:(\w+|[._])\s+)?"([^"\r\n]+)"/);
  if(m)rows.push({alias:m[1]||m[2].split("/").at(-1),path:m[2],offset});
 };
 for(const m of masked.matchAll(/^[ \t]*import\b[ \t]*(\()?([^\n]*)/gm)){
  if(m[1]){
   const open=m.index+m[0].indexOf("("),end=masked.indexOf(")",open+1);
   if(end<0)continue;
   let at=open+1;
   for(const line of code.slice(at,end).split("\n")){add(line,at);at+=line.length+1}
  }else add(code.slice(m.index,m.index+m[0].length),m.index);
 }
 return rows;
}
function missingGoImport(code,path){
 if(!Object.values(goPaths).includes(path)||goImports(code).some(m=>m.path===path))return null;
 const pkg=lex(code,"go").masked.match(/^[ \t]*package[ \t]+main\b[^\n]*/m);
 if(!pkg)return null;
 const offset=pkg.index+pkg[0].length;
 return {offset,text:'\n\nimport "'+path+'"'};
}
// Enter is a single reversible edit. Ignore delimiters inside comments and
// string literals; keep the existing whitespace style of the current line.
// A complete first line of a block, but for its colon.
function lacksColon(line){
 const text=line.trim();let depth=0;
 for(const ch of text){if("([{".includes(ch))depth++;else if(")]}".includes(ch))depth--;if(depth<0||ch===":"&&!depth)return false}
 if(depth||!/[\p{L}\p{N}_)\]}"']$/u.test(text))return false;
 if(/^(?:else|try|finally|except(?:\s+[\w.]+(?:\s+as\s+\w+)?)?)$/.test(text))return true;
 if(/^(?:if|elif|while)[\s(]\s*\S/.test(text))return !/\b(?:and|or|not|in|is|if|lambda)$/.test(text)&&!/(?<![=!<>])=(?!=)/.test(text.replace(/\([^()]*\)/g,""));
 return /^(?:async\s+)?for\s+.+\s+in\s+\S/.test(text)||/^(?:async\s+)?def\s+[\p{L}_][\p{L}\p{N}_]*\s*\(.*\)$/u.test(text)||/^class\s+[\p{L}_][\p{L}\p{N}_]*(?:\s*\(.*\))?$/u.test(text);
}
function newlineEdit(lang,code,start,end=start){
 const pre=code.slice(0,start),line=pre.slice(pre.lastIndexOf("\n")+1);
 const indent=line.match(/^[ \t]*/)[0],unit=indent.includes("\t")?"\t":"    ";
 const masked=lex(pre,lang,true).masked;let syntax=masked.slice(masked.lastIndexOf("\n")+1).trimEnd();
 // The colon that is so easy to forget.
 const forgot=isPython(lang)&&start===end&&!code.slice(end).split("\n",1)[0].trim()&&lacksColon(syntax)?":":"";
 const comment=forgot?line.slice(syntax.length):"";
 if(forgot)syntax+=":";
 const opener=syntax.slice(-1),closer={"(":")","[":"]","{":"}"}[opener];
 const colon=opener===":"&&(isPython(lang)?/^[ \t]*(?:(?:async\s+)?(?:if|elif|else|for|while|def|class|try|except|finally|with|match|case)\b|[)\]}])/.test(syntax):/^[ \t]*(?:case\b|default\b)/.test(syntax));
 const more=closer||colon?unit:"";
 const after=code.slice(end),spaces=after.match(/^[ \t]*/)[0];
 const paired=!!closer&&line.trimEnd().endsWith(opener)&&after[spaces.length]===closer;
 const first=forgot+comment+"\n"+indent+more;
 if(forgot)return {start:start-comment.length,end:end+spaces.length,text:first,caret:first.length};
 return {start,end:end+(paired?spaces.length:0),text:first+(paired?"\n"+indent:""),caret:first.length};
}
// A context-aware pair command. Null means leave the ordinary keystroke alone.
function pairEdit(lang,code,start,end,key){
 // else: typed inside the block it follows goes one step to the left.
 if(key===":"&&start===end&&isPython(lang)){
  const from=code.lastIndexOf("\n",start-1)+1,line=code.slice(from,start),word=line.match(/^([ \t]+)(else|elif|except|finally)\b/);
  if(!word||code.slice(end).split("\n",1)[0].trim()||lex(code.slice(0,start),lang).inside||!lacksColon(lex(code.slice(0,start),lang,true).masked.slice(from)))return null;
  const own=/^el/.test(word[2])?/^(?:if|elif|for|while)\b/:/^(?:try|except)\b/;
  for(const above of lex(code.slice(0,from),lang).masked.split("\n").reverse()){
   if(!above.trim())continue;
   const space=above.match(/^[ \t]*/)[0];
   if(space.length>word[1].length)continue;
   if(space.length===word[1].length){if(own.test(above.trim()))return null;continue}
   if(!own.test(above.trim()))return null;
   const text=space+line.trimStart()+":";return {start:from,end:start,text,caret:text.length};
  }
  return null;
 }
 const pairs={"(":")","[":"]","{":"}",'"':'"',"'":"'"};if(lang==="go")pairs["\x60"]="\x60";
 const close=pairs[key],quoted=!!close&&close===key;
 const pre=code.slice(0,start),state=lex(pre,lang),next=code[end]||"";
 const escaped=(pre.match(/\\+$/)?.[0].length||0)%2===1;
 const edit=(text,caret=text.length,a=start,b=end)=>({start:a,end:b,text,caret});
 if(key==="Backspace"){
  if(start!==end||!start)return null;
  const prev=code[start-1],matching=pairs[prev];
  if(matching===next){
   const prior=lex(pre.slice(0,-1),lang);
   if(!prior.inside&&(prev!==matching||!((pre.slice(0,-1).match(/\\+$/)?.[0].length||0)%2)))return edit("",0,start-1,end+1);
  }
  return null;
 }
 if(!close&&!Object.values(pairs).includes(key))return null;
 if(start!==end){
  if(!close||state.inside)return null;
  return {...edit(key+code.slice(start,end)+close),selection:[1,1+end-start]};
 }
 if(state.inside){
  // Only skip a genuine closing quote, not an apostrophe in text or an escaped quote.
  if(quoted&&!escaped&&state.context===key&&next===key)return {move:start+1};
  return null;
 }
 if(!quoted&&Object.values(pairs).includes(key)&&next===key){
  // Skip only when an unmatched opening delimiter of this kind exists.
  const stack=[];
  for(const c of state.masked){
   if("([{".includes(c))stack.push(c);
   else if(")]}".includes(c)&&pairs[stack.at(-1)]===c)stack.pop();
  }
  if(pairs[stack.at(-1)]===key)return {move:start+1};
 }
 if(!close||quoted&&escaped)return null;
 // Opening parentheses after function completion must not duplicate its pair.
 // Only skip an existing opener if it belongs to the word just before it;
 // ordinary nesting elsewhere is still permitted.
 if(key==="("&&next==="("&&/[\p{L}\p{N}_$]$/u.test(pre))return {move:start+1};
 if(next&&!/[\s)\]};,:]/.test(next))return null;
 if(quoted&&/[\p{L}\p{N}_$]$/u.test(pre)&&!(isPython(lang)&&/(?:^|[^\p{L}\p{N}_])(?:r|u|b|f|br|rb|fr|rf)$/iu.test(pre)))return null;
 return edit(key+close,1);
}
function maskLine(lang,code,line){return lex(code,lang).masked.split("\n")[line-1]??""}
// Find the name an "unknown name" or "unknown attribute" message is about, and
// what was probably meant. Messages without a name are matched to the line.
// The compiler names the word; say what was probably meant.
function typedMistake(lang,code,line,message){
 const text=code.split("\n")[line-1]??"",start=code.split("\n").slice(0,line-1).join("\n").length+(line>1?1:0);let m;
 const near=(rows,name)=>({name,guess:closest(rows,name),choices:[]});
 const member=(owner,name)=>{const at=lex(code,lang).masked.slice(start,start+text.length).search(new RegExp("\\.\\s*"+escapeRE(name)+"(?!\\w)")),from=at<0?null:T.receiver(lang,code,start+at,lex),rows=from?resolve(lang,from.text,code,start+at):[];return rows.length?{name,guess:closest(rows,name),choices:rows.filter(x=>!/^MIN_|^MAX_/.test(x.name)).map(x=>x.name)}:null};
 const scope=()=>globals(lang,code,[],start+text.length);
 if(lang==="java"){
  m=message.match(/^cannot find symbol: (\w+) ([\w$]+)/);if(!m)return null;
  const add=row=>{const edit=missingJavaImport(code,row.java);return edit?{name:m[2],imports:[row.java],code:code.slice(0,edit.offset)+edit.text+code.slice(edit.offset)}:null};
  const type=data.java.types.find(x=>x.name===m[2]&&x.java);if(type&&m[1]!=="method")return add(type);
  if(m[1]==="class")return near([...data.java.types,..."int double boolean char long void".split(" ").map(name=>({name})),...[...T.reader(lang,code,lex).types.keys()].map(name=>({name}))],m[2]);
  return member("",m[2])||near(scope().filter(x=>m[1]==="method"?x.call:x.kind==="変数"||x.kind==="型"||x.kind==="クラス"),m[2]);
 }
 if(m=message.match(/^undefined: (\w+)\.(\w+)/))return member(m[1],m[2]);
 if(m=message.match(/^(\S+)\.(\w+) undefined/))return member(m[1],m[2]);
 if(m=message.match(/^undefined: (\w+)/)){
  const edit=Object.hasOwn(goPaths,m[1])&&missingGoImport(code,goPaths[m[1]]);
  if(edit)return {name:m[1],imports:[goPaths[m[1]]],code:code.slice(0,edit.offset)+edit.text+code.slice(edit.offset)};
  return near([...scope().filter(x=>x.kind!=="識別子"),..."string int float64 bool true false nil".split(" ").map(name=>({name}))],m[1]);
 }
 return null;
}
function findMistake(lang,code,line,message){
 if(lang==="java"||lang==="go")return typedMistake(lang,code,line,message);
 const attribute=/unknown (?:object |collection )?attribute|has no attribute/.test(message);
 if(!attribute&&!/unknown name|未定義の名前|not defined|isn't defined|[Nn]o module named|can't import name|undeclared|^undefined: |cannot find symbol|unknown module/.test(message))return null;
 const text=maskLine(lang,code,line);
 if(attribute){
  for(const m of text.matchAll(/([\p{L}_][\p{L}\p{N}_]*(?:\.[\p{L}_][\p{L}\p{N}_]*)*)\.([\p{L}_][\p{L}\p{N}_]*)/gu)){
   const named=message.match(/attribute ['‘’"](\w+)/)?.[1];if(named&&named!==m[2])continue;
   const at=code.split("\n").slice(0,line-1).join("\n").length+1,rows=resolve(lang,m[1],code,at);
   if(rows.length&&!rows.some(x=>x.name===m[2]))return {name:m[2],guess:closest(rows,m[2]),choices:rows.map(x=>x.name)};
  }
  return null;
 }
 const module=text.match(/^\s*(?:from|import)\s+(\w+)/);
 if(module&&isPython(lang)){const all=moduleNames(lang).map(name=>({name}));return all.some(x=>x.name===module[1])?null:{name:module[1],guess:closest(all,module[1]),choices:all.map(x=>x.name)}}
 const known=globals(lang,code,[],lang==="py"?code.split("\n").slice(0,line).join("\n").length:undefined).filter(x=>x.kind!=="識別子"),words=isPython(lang)?new Set("and as break class continue def elif else except False finally for from if import in is None not or pass raise return True try while self lambda global with print range async await assert del nonlocal yield".split(" ")):new Set();
 const parameters=new Set([...lex(code,lang).masked.matchAll(/\bdef\s+\w+\s*\(([^)]*)\)/g)].flatMap(m=>m[1].split(",").map(x=>x.split("=")[0].trim())));
 const quoted=message.match(/(?:No module named|cannot import name) /)?null:message.match(/['‘’"]([\p{L}_][\p{L}\p{N}_]*)['‘’"]|(?:可能性|undefined): ([\p{L}_][\p{L}\p{N}_]*)/u);
 const names=quoted?[quoted[1]||quoted[2]]:[...text.matchAll(/(?<![\p{L}\p{N}_.])[\p{L}_][\p{L}\p{N}_]*/gu)].map(m=>m[0]);
 for(const name of names){
  if(words.has(name)||!quoted&&parameters.has(name))continue;
  const row=known.find(x=>x.name===name);
  if(row&&!row.imports)continue;
  if(row?.imports){
   const edit=missingPythonImport(lang,code,row.imports[0]);
   if(edit)return {name,imports:row.imports,code:code.slice(0,edit.offset)+edit.text+code.slice(edit.offset)};
   continue;
  }
  return {name,guess:closest([...known.filter(x=>!x.imports),...known.filter(x=>x.imports),...[...words].map(x=>({name:x}))],name)};
 }
 return null;
}
function closest(rows,name){
 return (rows.find(x=>x.name!==name&&x.name.toLowerCase()===name.toLowerCase())||name.length>=3&&rows.find(x=>x.name!==name&&nearly(x.name,name)))?.name||"";
}
// The board tab's names differ between boards: see boards.js.
function setBoard(data){smart=data;members.uno={...smart.modules,...smart.constants};globalCache=null}
const inText=(lang,code)=>!!lex(code,lang).inside;
const engine={halfWidth:guide.halfWidth,inText,setBoard,missingJavaImport,maskLine,findMistake,complete,signature,lookup,missingHeader,missingGoImport,missingPythonImport,acceptEdit,newlineEdit,pairEdit};
if(typeof module!=="undefined"&&module.exports)module.exports=engine;else root.KakisuteCompletion=engine;
})(globalThis);
