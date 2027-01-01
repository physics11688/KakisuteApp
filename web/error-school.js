"use strict";
// Python, Java and Go messages for beginners: what happened, how to fix it, an
// example and, when one line decides it, the corrected line. Checked against
// messages of the real tools in tests/beginner-errors.json.
(function(root){
/* [pattern, what, steps, example, fix]. what and steps may be functions of the
   match. fix gets (match, {s: line, m: line without strings and comments, lines,
   n: line number}) and returns the new line, [new line, label] or {code, label}. */
const same=(a,b)=>new RegExp("(?<![\\w.])"+a.replace(/[$]/g,"\\$&")+"(?!\\w)","g");
const word=(s,m,a,b)=>{const at=m.search(same(a));return at<0?null:s.slice(0,at)+b+s.slice(at+a.length)};
const end=(s,m,text)=>{const n=m.trimEnd().length;return s.slice(0,n)+text+s.slice(n)};
const before=(s,m,re,text)=>{const k=m.search(re);return k<0?null:s.slice(0,k).trimEnd()+text+s.slice(k)};
const count=(m,ch)=>m.split(ch).length-1;
const insert=(x,at,line)=>({code:[...x.lines.slice(0,at),line,...x.lines.slice(at)].join("\n")});
// Literals become ", comments are dropped, positions stay.
function plain(s,lang){
 let out="",i=0;
 while(i<s.length){
  const c=s[i];
  if(lang==="py"?c==="#":s.startsWith("//",i))break;
  if(c==='"'||c==="'"||c==="`"&&lang==="go"){let k=i+1;while(k<s.length&&s[k]!==c)k+=s[k]==="\\"?2:1;k=Math.min(k+1,s.length);out+='"'.repeat(k-i);i=k;continue}
  out+=c;i++;
 }
 return out.padEnd(s.length);
}
// The variable on this line that came from input() and is still text.
function inputFix(x){
 const used=new Set(x.m.match(/[A-Za-z_]\w*/g)||[]);
 for(let i=x.n-1;i>=0;i--){const k=x.lines[i].match(/^(\s*([A-Za-z_]\w*)\s*=\s*)(input\(.*\))\s*$/);if(k&&used.has(k[2])){const l=[...x.lines];l[i]=k[1]+"int("+k[3]+")";return {code:l.join("\n"),label:(i+1)+"行目の input を int( ) で囲む（数として読む）"}}}
 return null;
}
// "3" used as a number.
const numberFix=x=>/(["'])-?\d+\1/.test(x.s)?x.s.replace(/(["'])(-?\d+)\1/,"$2"):null;
const close1=(list,name)=>list.find(w=>{if(w===name||Math.abs(w.length-name.length)>1)return false;let i=0,a=w.length,b=name.length;while(i<Math.min(a,b)&&w[i]===name[i])i++;while(a>i&&b>i&&w[a-1]===name[b-1]){a--;b--}return a-i<=1&&b-i<=1});
const py=[
 [/['‘’"]([(\[{])['‘’"] was never closed/,m=>"「"+m[1]+"」が閉じられていません。",["開いたカッコと同じ種類のカッコで閉じる","カッコの数を数えて、同じにする"],"print(\"こんにちは\")",(m,x)=>{const close={"(":")","[":"]","{":"}"}[m[1]];if(!close||count(x.m,m[1])!==count(x.m,close)+1)return null;return /^\s*(if|for|while|def|elif)\b/.test(x.m)&&/:\s*$/.test(x.m)?before(x.s,x.m,/:\s*$/,close):end(x.s,x.m,close)}],
 [/unexpected EOF while parsing/,"カッコが閉じられていないまま、プログラムが終わっています。",["( [ { と ) ] } の数を同じにする","最後の行が : で終わっているなら、続きを書く"],"print(\"こんにちは\")",(m,x)=>{for(let i=x.n-1;i>=0;i--){const t=plain(x.lines[i],"py");if(count(t,"(")===count(t,")")+1){const l=[...x.lines];l[i]=end(l[i],t,")");return {code:l.join("\n"),label:(i+1)+"行目の最後に ) を足す"}}}return null}],
 [/unterminated (?:triple-quoted )?(?:f-)?string literal|EOL while scanning/,"文字列の終わりの \" がありません。",["文字列は、始まりと同じ記号（\" か '）で閉じる","文の中に ' を使うときは、全体を \" \" で囲む"],"print(\"it's ok\")",(m,x)=>{const t=x.s.match(/^(.*?\(\s*)(["'])([^"']*)\)\s*$/);return t?t[1]+t[2]+t[3]+t[2]+")":/^[^"']*=\s*["'][^"']*$/.test(x.s)?x.s.trimEnd()+x.s.match(/["']/)[0]:null}],
 [/^expected ['‘’"]:['‘’"]/,"行の最後にコロン : がありません。",["if、elif、else、for、while、def の行は、最後に : を付ける"],"if x > 0:\n    print(x)"],
 [/expected an indented block(?: after (.+?) on line (\d+))?/,m=>"字下げ（行の先頭の空白）がありません。"+(m[2]?m[2]+"行目の : の中身は、右にずらして書きます。":""),["この行の先頭に、半角スペースを4個入れる"],"for i in range(3):\n    print(i)",(m,x)=>x.s.trim()?["    "+x.s,"この行を字下げする"]:null],
 [/unexpected indent/,"いらない字下げ（行の先頭の空白）があります。",["if や for の中でなければ、行の先頭の空白を消す","前の行と左はしをそろえる"],"x = 1\ny = 2",(m,x)=>{const prev=[...x.lines.slice(0,x.n-1)].reverse().find(l=>l.trim());return [(prev?.match(/^\s*/)[0]??"")+x.s.trim(),"前の行とそろえる"]}],
 [/unindent does not match/,"行の左はしが、どの行ともそろっていません。",["同じまとまりの行は、先頭の空白を同じ数にする","半角スペース4個ずつにそろえる。「整形」ボタンも使える"],"if True:\n    x = 1\n    y = 2",(m,x)=>{const prev=[...x.lines.slice(0,x.n-1)].reverse().find(l=>l.trim());return [(prev?.match(/^\s*/)[0]??"")+x.s.trim(),"前の行とそろえる"]}],
 [/inconsistent use of tabs|TabError/,"字下げに、タブと半角スペースが混ざっています。",["全部の字下げを半角スペース4個にする"],"if True:\n    x = 1",(m,x)=>({code:x.lines.map(l=>l.replace(/^[\t ]+/,w=>w.replace(/ {8}/g,"\t").replace(/\t/g,"    "))).join("\n"),label:"字下げを半角スペースにそろえる"})],
 [/Maybe you meant ['‘’"]==['‘’"] or|cannot assign to (?:attribute|subscript|comparison|name) here/,"比べるときは = ではなく == を使います。",["= は「値を入れる」、== は「同じか調べる」"],"if x == 5:\n    print(x)",(m,x)=>{const k=x.m.match(/^(\s*(?:if|elif|while)\b[^=<>!]*[^=<>!])=(?!=)/);return k?x.s.slice(0,k[0].length-1)+"=="+x.s.slice(k[0].length):null}],
 [/cannot assign to (?:expression|function call|literal|operator)/,"= の左側に、値を入れられないものが書かれています。",["左側には変数の名前だけを書く","名前に - は使えない。my_name のように _ を使う","同じか比べたいなら == と書く"],"my_name = 3",(m,x)=>{if(/^\s*[A-Za-z_]\w*-\w+\s*=/.test(x.m))return [x.s.replace(/^(\s*\w+)-(\w+)/,"$1_$2"),"- を _ に変える"];const k=x.m.match(/^(\s*(?:if|elif|while)\b[^=<>!]*[^=<>!])=(?!=)/);return k?x.s.slice(0,k[0].length-1)+"=="+x.s.slice(k[0].length):null}],
 [/cannot assign to (True|False|None)/,m=>m[1]+" は特別な名前なので、値を入れられません。",["別の名前の変数を使う"],"ok = True"],
 [/Missing parentheses in call to ['‘’"](\w+)/,m=>m[1]+" のあとに ( ) がありません。",["表示するものを ( ) で囲む"],"print(\"こんにちは\")",(m,x)=>{const k=x.s.match(/^(\s*print)\s+(.+?)\s*$/);return k?k[1]+"("+k[2]+")":null}],
 [/Perhaps you forgot a comma/,"値と値の間に , （カンマ）がないようです。",["並べた値は , で区切る","辞書は {\"名前\": 値} のように : を使う"],"a = [1, 2, 3]",(m,x)=>{if(/\{\s*(["'])[^"']*\1\s+[^:,]/.test(x.s))return x.s.replace(/(\{\s*(["'])[^"']*\2)\s+/,"$1: ");const k=x.s.match(/^(.*[\w"')\]])\s+([\w"'(\[].*)$/);return k&&/[\[(][^\])]*$/.test(k[1])?k[1]+", "+k[2]:null}],
 [/invalid decimal literal/,"数字の書き方か、名前の付け方が正しくありません。",["変数の名前は数字から始められない。a1 のようにする","数のあとに文字を付けない"],"a1 = 3",(m,x)=>{const k=x.s.match(/^(\s*)(\d+)([A-Za-z_]\w*)(\s*=)/);return k?[k[1]+k[3]+k[2]+x.s.slice(k[1].length+k[2].length+k[3].length),"名前を "+k[3]+k[2]+" にする"]:null}],
 [/leading zeros in decimal/,"数を 0 から書き始めることはできません。",["先頭の 0 を消す"],"x = 8",(m,x)=>x.s.replace(/(^|[^\w.])0+(\d)/,"$1$2")],
 [/f-string: expecting|f-string:/,"f\"...\" の中の { } が正しくありません。",["{ と } を1つずつ書く","{ } の中には変数や計算を書く"],"print(f\"点数は{x}点\")",(m,x)=>count(x.s,"{")===count(x.s,"}")+1?x.s.replace(/(\{\w+)(["'])/,"$1}$2"):null],
 [/expected ['‘’"]except['‘’"] or ['‘’"]finally['‘’"]/,"try: だけで終わっています。",["try: のあとに except: を書く"],"try:\n    x = int(input())\nexcept ValueError:\n    print(\"数字を入れてね\")"],
 [/unmatched ['‘’"](.)['‘’"]/,m=>"「"+m[1]+"」が1つ多いです。",["いらないカッコを消す","開くほうのカッコを忘れていないか確認する"],"print(\"a\")",(m,x)=>{const k=x.m.lastIndexOf(m[1]);return k<0?null:(x.s.slice(0,k)+x.s.slice(k+1)).replace(/;\s*$/,"")}],
 [/closing parenthesis ['‘’"](.)['‘’"] does not match opening parenthesis ['‘’"](.)['‘’"]/,m=>"「"+m[2]+"」で開いたのに「"+m[1]+"」で閉じています。",["同じ種類のカッコで閉じる"],"a = [1, 2, 3]",(m,x)=>{const k=x.m.indexOf(m[1]),c={"(":")","[":"]","{":"}"}[m[2]];return k<0||!x.m.includes(m[2])?null:x.s.slice(0,k)+c+x.s.slice(k+1)}],
 [/['‘’"]return['‘’"] outside function/,"return は def の中だけで使えます。",["関数の中に、字下げして書く","プログラムを終わりたいだけなら消す"],"def add(a, b):\n    return a + b"],
 [/['‘’"](break|continue)['‘’"].*(?:outside|not properly in) loop/,m=>m[1]+" は、くり返し（for や while）の中だけで使えます。",["for や while の中に、字下げして書く"],"while True:\n    break"],
 [/invalid character ['‘’"]?(.)/,m=>"全角の「"+m[1]+"」など、プログラムに使えない文字があります。",["日本語入力をオフにして、半角で打ち直す"],"print(\"こんにちは\")"],
 [/invalid syntax/,"この行の書き方が、Pythonの決まりに合っていません。",["カッコ、: 、, 、\" の打ち忘れがないか見る","1つ前の行もいっしょに確認する","class や for など、決まった意味の言葉を変数の名前にしていないか見る"],"x = 5\nif x > 3:\n    print(x)",(m,x)=>{
  let k;if(k=x.m.match(/=([<>])/))return x.s.slice(0,k.index)+k[1]+"="+x.s.slice(k.index+2);
  if(k=x.s.match(/^(\s*)(\w+)\+\+\s*$/))return k[1]+k[2]+" += 1";if(k=x.s.match(/^(\s*)(\w+)--\s*$/))return k[1]+k[2]+" -= 1";
  if(k=x.m.match(/^(\s*)(class|for|if|while|def|import|from|in|is|not|and|or|pass|lambda|with|try)(\s*=(?!=))/))return [x.s.slice(0,k[1].length+k[2].length)+"_"+x.s.slice(k[1].length+k[2].length),"名前を "+k[2]+"_ にする"];
  if(/^\s*(if|elif|else|for|while|def)\b.*\{\s*$/.test(x.m)){const l=[...x.lines],pad=x.s.match(/^\s*/)[0];l[x.n-1]=x.s.replace(/\s*\{\s*$/,":");const e=l.findIndex((t,i)=>i>=x.n&&t===pad+"}");if(e>0)l.splice(e,1);return {code:l.join("\n"),label:"{ } をやめて : にする"}}
  if(k=x.s.match(/^(\s*)(?!(?:if|elif|for|while|def|class|return|import|from|print|not|in|is|and|or|else|with|del|global|raise|assert)\b)([A-Za-z_]\w*) ([\w"'][^=:]*)$/))return k[1]+k[2]+"("+k[3].trimEnd()+")";
  return null}],
 [/未定義の名前の可能性: (\w+)|name ['‘’"](\w+)['‘’"] is not defined/,m=>"「"+(m[1]||m[2])+"」という名前は、まだ作られていません。",["つづりを確認する。大文字と小文字は別の名前になる","使う前の行で、値を入れておく","文字として使うなら \" \" で囲む"],"score = 0\nprint(score)"],
 [/cannot access local variable ['‘’"](\w+)|local variable ['‘’"](\w+)['‘’"] referenced before/,m=>"関数の中で「"+(m[1]||m[2])+"」に値を入れる前に使っています。",["関数の外の変数を変えたいときは、関数の最初に global "+"名前 と書く","関数の中だけで使うなら、先に値を入れる"],"total = 0\ndef add():\n    global total\n    total += 1",(m,x)=>{
  const name=m[1]||m[2];for(let i=x.n-1;i>=0;i--){const d=x.lines[i].match(/^(\s*)def\b.*:\s*$/);if(d)return new RegExp("^"+name+"\\s*=","m").test(x.lines.join("\n"))?{...insert(x,i+1,d[1]+"    global "+name),label:"関数の最初に global "+name+" を足す"}:null}return null}],
 [/can only concatenate str \(not ["'](\w+)["']\) to str/,"文字と数を + でつなげようとしています。",["数を文字とつなげるときは str( ) で囲む","f\"...{変数}\" を使うともっと簡単","input() の結果は文字。計算するなら int(input()) にする"],"age = 14\nprint(f\"年れいは{age}\")",(m,x)=>{const k=x.s.match(/^(.*["']\s*\+\s*)([A-Za-z_]\w*)(\s*\)?.*)$/);return k&&!/^[\w(.\[]/.test(k[3])?k[1]+"str("+k[2]+")"+k[3]:inputFix(x)}],
 [/unsupported operand type\(s\) for (\S+): ['‘’"](\w+)['‘’"] and ['‘’"](\w+)['‘’"]/,m=>m[2]==="NoneType"||m[3]==="NoneType"?"何も入っていない値（None）を計算に使っています。":"種類のちがう値（"+kind(m[2])+"と"+kind(m[3])+"）を、"+m[1]+" で計算しようとしています。",m=>m[2]==="NoneType"||m[3]==="NoneType"?["変数に値が入っているか print で確かめる","関数なら return を書き忘れていないか見る"]:["文字を数にするなら int( ) か float( )、数を文字にするなら str( )"],"print(1 + int(\"2\"))",(m,x)=>m[2]==="str"||m[3]==="str"?inputFix(x)||numberFix(x):null],
 [/can't multiply sequence by non-int/,"文字やリストに、数ではないものをかけています。",["文字を数にするなら int( ) を使う"],"print(\"=\" * 10)"],
 [/['‘’"]([<>]=?)['‘’"] not supported between instances of ['‘’"](\w+)['‘’"] and ['‘’"](\w+)/,m=>kind(m[2])+"と"+kind(m[3])+"は、大きさを比べられません。",["両方を数にそろえる。input() の結果は int( ) で数にする"],"n = int(input())\nif n > 3:\n    print(\"大きい\")",(m,x)=>inputFix(x)||numberFix(x)],
 [/invalid literal for int\(\) with base \d+: (.+)/,m=>m[1]+" は整数に変えられません。",m=>/^['"]-?\d+\.\d+['"]$/.test(m[1])?["小数のときは float( ) を使う"]:m[1]==="''"?["入力欄が空のまま送られていないか確認する"]:["int( ) に渡せるのは \"12\" のような数字だけ","文字や空白が混ざっていないか print で確かめる"],"x = int(\"12\")",(m,x)=>/^['"]-?\d+\.\d+['"]$/.test(m[1])?word(x.s,x.m,"int","float"):null],
 [/could not convert string to float: (.+)/,m=>m[1]+" は小数に変えられません。",["float( ) に渡せるのは \"1.5\" のような数字だけ"],"x = float(\"1.5\")"],
 [/list index out of range|tuple index out of range|string index out of range/,"リストなどにない番号を使っています。",["番号は 0 から始まる。3個なら 0、1、2 まで","最後の要素は a[-1] で取り出せる","くり返しは for x in a: と書くと安全"],"a = [10, 20]\nprint(a[1])"],
 [/pop from empty list/,"空のリストから取り出そうとしています。",["取り出す前に if a: で中身があるか確かめる"],"if a:\n    a.pop()"],
 [/indices must be integers/,"[ ] の中の番号が整数ではありません。",["リストの番号には整数を使う","名前で取り出したいときは辞書 {\"名前\": 値} を使う"],"a = [1, 2]\nprint(a[0])"],
 [/^KeyError: (.+)|KeyError/,m=>"辞書に "+(m[1]||"その")+" というキーがありません。",["キーのつづりを確認する","ないかもしれないときは d.get(キー, 0) を使う"],"d = {\"a\": 1}\nprint(d.get(\"b\", 0))"],
 [/['‘’"](tuple|str)['‘’"] object does not support item assignment/,m=>m[1]==="str"?"文字列の中の1文字だけを、あとから変えることはできません。":"( ) で作ったタプルは、あとから変えられません。",m=>m[1]==="str"?["replace を使って、新しい文字列を作る"]:["変えたいときは [ ] のリストにする"],"s = \"abc\"\ns = s.replace(\"a\", \"x\")"],
 [/['‘’"](\w+)['‘’"] object has no attribute ['‘’"](\w+)['‘’"]/,m=>m[1]==="NoneType"?"何も入っていない値（None）に .「"+m[2]+"」を使おうとしています。":kind(m[1])+"に「"+m[2]+"」という命令はありません。",m=>m[1]==="NoneType"?["変数に値が入っているか print で確かめる","a = a.sort() のように、結果のない命令を代入していないか見る"]:["つづりを確認する。. を打つと使える命令が出る","長さや個数は len(a) で調べる"],"a = [3, 1]\na.append(2)\nprint(len(a))",(m,x)=>{
  const alt={push:"append",add:"append",toUpperCase:"upper",toLowerCase:"lower",trim:"strip",indexOf:"index"}[m[2]];if(alt&&(m[2]!=="add"||m[1]==="list"))return x.s.replace("."+m[2],"."+alt);
  if(/^(length|len|size)$/.test(m[2])){const r=new RegExp("([A-Za-z_]\\w*)\\."+m[2]+"(?:\\(\\))?(?!\\w)");return r.test(x.s)?x.s.replace(r,"len($1)"):null}return null}],
 [/No module named ['‘’"]([\w.]+)/,m=>"「"+m[1]+"」という部品（モジュール）が見つかりません。",["つづりを確認する（math、random、time など）","Pythonに最初から入っていない部品は、別にインストールが必要"],"import math",(m,x)=>{const near=close1("math random time datetime turtle tkinter os sys json csv string statistics collections numpy pandas matplotlib requests pygame".split(" "),m[1]);return near?word(x.s,x.m,m[1],near):null}],
 [/cannot import name ['‘’"](\w+)['‘’"] from ['‘’"]([\w.]+)/,m=>m[2]+" の中に「"+m[1]+"」はありません。",["つづりを確認する","import したファイルと同じ名前を、自分のファイルに付けていないか見る"],"from math import sqrt",(m,x)=>x.hint?word(x.s,x.m,m[1],x.hint):null],
 [/missing \d+ required positional argument/,"関数に渡す値が足りません。",["def の ( ) にある名前と同じ数の値を渡す"],"def add(a, b):\n    return a + b\nprint(add(1, 2))"],
 [/takes (?:from \d+ to )?(\d+) positional arguments? but (\d+)/,m=>"関数に渡す値が多すぎます（使えるのは"+m[1]+"個、渡したのは"+m[2]+"個）。",["def の ( ) にある名前と同じ数の値を渡す"],"def add(a, b):\n    return a + b\nprint(add(1, 2))"],
 [/['‘’"](\w+)['‘’"] object is not callable/,m=>kind(m[1])+"のあとに ( ) は付けられません。",["リストの要素は a[0] のように [ ] で取り出す","print や list など、命令と同じ名前の変数を作っていないか見る","かけ算の * を忘れていないか見る"],"a = [1, 2, 3]\nprint(a[0])",(m,x)=>{const k=/^(list|dict|tuple|str)$/.test(m[1])&&x.s.match(/^(.*?\()?(\s*[A-Za-z_]\w*)\(([\w"']+)\)(.*)$/);return k&&!/^\s*print$/.test(k[2])?(k[1]||"")+k[2]+"["+k[3]+"]"+k[4]:null}],
 [/['‘’"](\w+)['‘’"] object is not iterable/,m=>"for でくり返せるのは、リストや range( ) です。これは"+kind(m[1])+"です。",["回数を決めてくり返すなら range(回数) を使う"],"for i in range(3):\n    print(i)",(m,x)=>m[1]==="int"?x.s.replace(/\bin\s+(\w+)\s*:/,"in range($1):"):null],
 [/object of type ['‘’"](\w+)['‘’"] has no len/,m=>kind(m[1])+"の長さは調べられません。",["len( ) は文字列、リスト、辞書に使う","数のけた数なら len(str(数))"],"print(len(\"abc\"))"],
 [/too many values to unpack/,"受け取る変数の数より、値のほうが多いです。",["= の左と右の数をそろえる"],"a, b = 1, 2"],
 [/not enough values to unpack/,"受け取る変数の数に、値が足りません。",["= の左と右の数をそろえる","input().split() なら、入力する個数を確かめる"],"a, b = 1, 2"],
 [/x not in list|is not in list/,"リストの中に、その値がありません。",["if x in a: で、あるか確かめてから使う"],"if 5 in a:\n    a.remove(5)"],
 [/empty range (?:for|in) rand/,"ランダムな数の範囲が逆です。",["randint(小さい数, 大きい数) の順に書く"],"random.randint(1, 5)",(m,x)=>x.s.replace(/randint\(\s*(\d+)\s*,\s*(\d+)\s*\)/,"randint($2, $1)")],
 [/object cannot be interpreted as an integer/,"数を書く場所に、数ではないものがあります。",["\" \" を取るか、int( ) で数にする","小数なら int( ) で整数にする"],"for i in range(3):\n    print(i)",(m,x)=>{const k=x.s.match(/^(.*(?:sleep|range)\()["'](\d+)["'](\).*)$/);return k?k[1]+k[2]+k[3]:inputFix(x)}],
 [/maximum recursion depth/,"関数が自分を呼び続けて、止まらなくなりました。",["呼ぶのをやめる条件を if で書く","その条件にいつか当てはまるように、渡す値を変えていく"],"def count(n):\n    if n == 0:\n        return\n    print(n)\n    count(n - 1)"],
 [/division by zero|modulo by zero/,"0 で割ろうとしています。",["割る数が 0 でないか、先に if で確かめる"],"if n != 0:\n    print(10 / n)"],
 [/No such file or directory: (.+)/,m=>m[1]+" というファイルが見つかりません。",["ファイル名のつづりを確認する","書き捨て.app は毎回別のフォルダで動くので、ファイルの場所を最初から全部書く"],"with open(\"C:/data/memo.txt\", encoding=\"utf-8\") as f:\n    print(f.read())"],
 [/^AssertionError/,"assert で「こうなるはず」と書いた条件が、成り立ちませんでした。",["条件に使った変数を print で確かめる"]],
 [/EOF when reading a line|EOFError/,"input() が読む入力がありません。",["実行してから、下の入力欄に書いて「送信」を押す"]],
 [/is not subscriptable/,"[ ] で取り出せないものに [ ] を使っています。",["リスト、文字列、辞書かどうか確かめる"],"a = [1, 2]\nprint(a[0])"],
 [/^KeyboardInterrupt/,"停止の操作でプログラムを止めました。",["まちがいではないので、直さなくてよい"]]
];
function kind(name){return {int:"整数",float:"小数",str:"文字列",list:"リスト",dict:"辞書",tuple:"タプル",set:"集合",bool:"True / False",NoneType:"None（何もない）",function:"関数",module:"モジュール",builtin_function_or_method:"命令",range:"range"}[name]||name}

const jtype=t=>({int:"int（整数）",double:"double（小数）",float:"float（小数）",long:"long（大きな整数）",String:"String（文字列）",char:"char（1文字）",boolean:"boolean（true / false）",void:"何も返さない（void）"}[t]||t);
const strings="System.out.println(\"こんにちは\");";
const java=[
 [/package system does not exist/,"system の最初の S は大文字です。",["System.out.println と書く。Java は大文字と小文字を区別する"],strings,(m,x)=>word(x.s,x.m,"system","System")],
 [/cannot find symbol(?:: (\w+) ([\w$]+)(?:\(([^)]*)\))?)?(?: \[(.+)\])?/,m=>!m[2]?"名前が見つかりません。":m[1]==="class"?"「"+m[2]+"」という型（クラス）が見つかりません。":m[1]==="method"?"「"+m[2]+"」という命令（メソッド）が見つかりません。":"「"+m[2]+"」という名前が見つかりません。",m=>jsymbol(m)?.steps||["つづりを確認する。大文字と小文字は別の名前になる",m[1]==="variable"?"使う前に int x = 0; のように型を付けて作る":"使う前に import や宣言があるか確認する","作った { } の外では使えない"],"int count = 0;\nSystem.out.println(count);",(m,x)=>{
  const known=jsymbol(m);if(known?.to)return word(x.s,x.m,m[2],known.to)||x.s.replace("."+m[2],"."+known.to);
  if(m[1]==="method"&&m[2]==="print"&&/^\s*print\(/.test(x.m))return x.s.replace("print(","System.out.println(");
  if(m[2]==="length"&&m[1]==="method"&&/\[\]/.test(m[4]||""))return x.s.replace(/\.length\(\)/,".length");
  if(m[2]==="length"&&m[1]==="variable")return x.s.replace(/\.length\b(?!\()/,".length()");
  if(m[1]==="method"&&m[2]==="elif")return word(x.s,x.m,"elif","else if");
  if(m[1]==="variable"){const k=x.s.match(/^(\s*)(\w+)\s*=\s*(.+);\s*$/);if(k&&k[2]===m[2]&&!x.lines.slice(0,x.n-1).some(l=>new RegExp("\\b"+k[2]+"\\b").test(l))){const v=k[3],t=/^-?\d+$/.test(v)?"int":/^-?\d*\.\d+$/.test(v)?"double":/^"/.test(v)?"String":/^(true|false)$/.test(v)?"boolean":/^'/.test(v)?"char":"";return t?k[1]+t+" "+x.s.trim():null}}
  return null}],
 [/['‘’"]?;['‘’"]? expected/,"文の終わりの ; （セミコロン）がないか、記号がちがいます。",["行の最後に ; を付ける","for の ( ) の中は , ではなく ; で区切る"],"int x = 5;",(m,x)=>{
  if(/^\s*for\s*\([^;]*,/.test(x.m)){const k=x.s.match(/^(\s*for\s*\()([^,]*),([^,]*),(.*)$/);return k?k[1]+k[2]+";"+k[3]+";"+k[4]:null}
  if(/^\s*const\s+/.test(x.m))return x.s.replace(/const/,"final");if(/\belif\b/.test(x.m))return word(x.s,x.m,"elif","else if");
  if(/^\s*(if|for|while|else|do|switch)\b/.test(x.m)||/[{;]\s*$/.test(x.m)||!x.m.trim())return null;
  return end(x.s,x.m,";")}],
 [/['‘’"]?\)['‘’"]? (?:or ['‘’"]?,['‘’"]? )?expected/,"「)」がないか、「,」や「+」を書き忘れています。",["( と ) の数を同じにする","文字列と値をつなげるときは + を使う"],"if (x == 5) {\n    System.out.println(\"x=\" + x);\n}",(m,x)=>{
  const k=x.s.match(/^(.*"[^"]*")\s+("[^"]*".*)$/);if(k)return k[1]+" + "+k[2];
  if(count(x.m,"(")!==count(x.m,")")+1)return null;return /\{[^{}]*\}?\s*$/.test(x.m)?before(x.s,x.m,/\s*\{[^{}]*\}?\s*$/,")"):before(x.s,x.m,/;\s*$/,")")}],
 [/['‘’"]?\(['‘’"]? expected/,"条件を囲む ( ) がありません。",["if、while、for のあとは、条件を ( ) で囲む"],"if (x == 5) {\n}",(m,x)=>{const k=x.s.match(/^(\s*(?:\}\s*)?(?:else\s+)?(?:if|while|switch)\b)\s*([^{]*?)\s*(\{.*)?$/);return k&&!k[2].startsWith("(")?k[1]+" ("+k[2]+") "+(k[3]||""):null}],
 [/['‘’"]?\]['‘’"]? expected/,"配列の書き方がちがいます。Javaでは、大きさを [ ] に書いて作りません。",["値が決まっているなら int[] a = {1, 2};","大きさだけ決めるなら int[] a = new int[2];"],"int[] a = {1, 2};",(m,x)=>{const k=x.s.match(/^(\s*)(\w+)\s+(\w+)\[(\d*)\]\s*(=.*|;\s*)$/);return k?k[1]+k[2]+"[] "+k[3]+(k[5].startsWith("=")?" "+k[5]:" = new "+k[2]+"["+k[4]+"];"):null}],
 [/unclosed string literal/,"文字列の終わりの \" がありません。",["文字列は \" で始めて \" で終わる"],strings,(m,x)=>{const k=x.s.match(/^(.*\(\s*"[^"]*?)\);?\s*$/);return k?k[1]+"\");":null}],
 [/unclosed character literal/,"' ' で囲めるのは1文字だけです。",["2文字以上の文字列は \" \" で囲む"],"String s = \"abc\";",(m,x)=>/'[^']{2,}'/.test(x.s)?x.s.replace(/'([^']{2,})'/g,'"$1"'):null],
 [/empty character literal/,"' ' の中に文字がありません。",["空の文字列なら \"\" と書く"],"String s = \"\";",(m,x)=>x.s.replace("''",'""')],
 [/lossy conversion from (\w+) to (\w+)/,m=>jtype(m[1])+"を"+jtype(m[2])+"に入れると、値がけずれるかもしれません。",m=>m[2]==="float"?["数の最後に f を付けるか、double を使う"]:["小数を入れるなら、変数の型を "+m[1]+" にする","小数点より下を捨ててよいなら ("+m[2]+") を付ける"],"double x = 3.5;\nint y = (int) 3.5;",(m,x)=>word(x.s,x.m,m[2],m[2]==="float"?"double":m[1])],
 [/char cannot be converted to String/,"文字列 String には \" \" を使います。' ' は1文字（char）用です。",["' を \" に変える"],"String s = \"a\";",(m,x)=>x.s.replace(/'([^']*)'/,'"$1"')],
 [/String cannot be converted to char/,"1文字の char には ' ' を使います。\" \" は文字列用です。",["1文字なら ' ' で囲む","2文字以上なら String にする"],"char c = 'a';",(m,x)=>/"[^"]"/.test(x.s)?x.s.replace(/"([^"])"/,"'$1'"):word(x.s,x.m,"char","String")],
 [/int cannot be converted to boolean/,"条件のところが、true / false になっていません。",["比べるときは = ではなく == を使う","0 でないか調べるなら x != 0 と書く"],"if (x == 5) {\n}",(m,x)=>{const k=x.m.match(/^(.*\([^=<>!]*[^=<>!])=(?!=)/);if(k)return x.s.slice(0,k[0].length-1)+"=="+x.s.slice(k[0].length);return /\((\w+)\)\s*\{/.test(x.m)?x.s.replace(/\((\w+)\)(\s*\{)/,"($1 != 0)$2"):null}],
 [/String cannot be converted to (int|double|long)/,m=>"文字列を、数の "+m[1]+" に入れようとしています。",m=>["\" \" を取って数にする","文字列を数に変えるなら "+(m[1]==="int"?"Integer.parseInt(s)":m[1]==="double"?"Double.parseDouble(s)":"Long.parseLong(s)")],"int x = Integer.parseInt(\"3\");",(m,x)=>/"-?\d+(\.\d+)?"/.test(x.s)?x.s.replace(/"(-?\d+(?:\.\d+)?)"/,"$1"):null],
 [/(int|double|long|boolean) cannot be converted to String/,m=>jtype(m[1])+"を、文字列 String に入れようとしています。",["String.valueOf(x) か \"\" + x で文字列にする"],"String s = \"\" + 3;",(m,x)=>{const k=x.s.match(/^(\s*String\s+\w+\s*=\s*)(.+);\s*$/);return k?k[1]+"\"\" + "+k[2]+";":null}],
 [/unexpected return value/,"値を返さない関数（void）で、値を return しています。",["値を返すなら void を int などに変える","main では return に値を付けない"],"static int f() {\n    return 1;\n}"],
 [/void cannot be converted to (\w+)|['‘’"]void['‘’"] type not allowed/,"値を返さない関数（void）の結果を使おうとしています。",["関数の void を、返す値の型に変えて return を書く","結果がいらないなら、代入しないで呼ぶだけにする"],"static int f() {\n    return 1;\n}"],
 [/incompatible types: (.+?) cannot be converted to (.+)/,m=>jtype(m[1])+"を"+jtype(m[2])+"として使おうとしています。",["左と右の型をそろえる"],"int x = 3;"],
 [/variable (\w+) is already defined/,m=>"「"+m[1]+"」という変数は、もう作ってあります。",["2回目からは型を書かずに x = 2; とする","別の変数なら、ちがう名前にする"],"int x = 1;\nx = 2;",(m,x)=>{const k=x.s.match(/^(\s*)[\w<>\[\]]+\s+(\w+)(\s*=.*)$/);return k&&k[2]===m[1]?k[1]+k[2]+k[3]:null}],
 [/variable (\w+) might not have been initialized/,m=>"「"+m[1]+"」に、まだ値が入っていないかもしれません。",["作るときに最初の値を入れる","if の中だけで値を入れているなら、else でも入れる"],"int x = 0;",(m,x)=>{for(let i=x.n-1;i>=0;i--){const k=x.lines[i].match(new RegExp("^(\\s*(int|double|long|String|boolean)\\s+"+m[1]+")\\s*;\\s*$"));if(k){const l=[...x.lines];l[i]=k[1]+" = "+({String:'""',boolean:"false",double:"0.0"}[k[2]]||"0")+";";return {code:l.join("\n"),label:(i+1)+"行目で最初の値を入れる"}}}return null}],
 [/illegal start of type/,"この場所に、この記号は書けません。",["上のエラーから先に直す。それで消えることが多い"]],
 [/illegal start of expression/,"式（値や計算）を書く場所に、別のものがあります。",["カッコや } の打ち忘れがないか、上の行も見る","配列の値は [ ] ではなく { } で囲む","変わらない値には const ではなく final を使う"],"int[] a = {1, 2};",(m,x)=>{if(/^\s*const\s+/.test(x.m))return x.s.replace(/const/,"final");const k=x.s.match(/^(\s*\w+\[\]\s+\w+\s*=\s*)\[(.*)\](\s*;.*)$/);return k?k[1]+"{"+k[2]+"}"+k[3]:x.s.includes("=+")?x.s.replace("=+","+="):null}],
 [/not a statement/,"計算しただけで、結果を使っていません。",["変数に入れるか、System.out.println で表示する","1増やすなら x++; か x += 1;"],"x = x + 1;",(m,x)=>{const k=x.s.match(/^(\s*)(\w+)\s*([-+*/])\s*(\w+)\s*;\s*$/);return k?k[1]+k[2]+" = "+k[2]+" "+k[3]+" "+k[4]+";":null}],
 [/unexpected type/,"< > の中に int や double は書けません。",["int は Integer、double は Double、char は Character と書く"],"ArrayList<Integer> a = new ArrayList<>();",(m,x)=>x.s.replace(/<\s*(int|double|char|boolean|long)\s*>/g,(a,t)=>"<"+{int:"Integer",double:"Double",char:"Character",boolean:"Boolean",long:"Long"}[t]+">")],
 [/bad operand types for binary operator ['‘’"](.+?)['‘’"]/,m=>"この2つの値は、"+m[1]+" で計算したり比べたりできません。",["文字列が同じか調べるなら a.equals(b)","文字列を数にするなら Integer.parseInt(s)","文字列に使える計算は + だけ"],"if (s.equals(\"abc\")) {\n}"],
 [/cannot assign a value to final variable (\w+)/,m=>"「"+m[1]+"」は final（変えない約束）なので、値を変えられません。",["変えたいときは、作る行の final を消す"],"int x = 5;\nx = 6;"],
 [/unreachable statement/,"この行には、絶対にたどりつけません。",["前の return や、終わらないくり返しを見直す","while (true) の中に break があるか見る"]],
 [/integer number too large/,"数が大きすぎて、int に入りません。",["型を long にして、数の最後に L を付ける"],"long x = 10000000000L;",(m,x)=>x.s.replace(/(?<![\w.])(\d{10,})(?!\w)/,"$1L")],
 [/['‘’"]else['‘’"] without ['‘’"]if|illegal start of expression.*else/,"else の前に、つながる if がありません。",["if (...) { } のすぐあとに else を書く","if (...); のように ; を付けていないか見る"],"if (x > 0) {\n} else {\n}"],
 [/int cannot be dereferenced|(\w+) cannot be dereferenced/,"int などの数には . を付けて命令を呼べません。",["文字列にするなら String.valueOf(x)","数どうしは equals ではなく == で比べる"],"String s = String.valueOf(x);",(m,x)=>x.s.replace(/\b(\w+)\.toString\(\)/,"String.valueOf($1)")],
 [/illegal character: ['‘’"]\\?(.+?)['‘’"]/,"全角の記号など、プログラムに使えない文字があります。",["日本語入力をオフにして、半角で打ち直す"],strings],
 [/<identifier> expected/,"名前があるはずの場所に、別のものがあります。",["文は main などの { } の中に書く","class や int など、決まった意味の言葉は名前にできない"],"int score = 3;"],
 [/reached end of file while parsing/,"} が足りません。プログラムの終わりまで来てしまいました。",["{ と } の数を同じにする","「整形」ボタンで字下げをそろえると、足りない場所が見つけやすい"],"public class Main {\n    public static void main(String[] args) {\n    }\n}",(m,x)=>({code:x.lines.join("\n").trimEnd()+"\n}\n",label:"最後に } を足す"})],
 [/class, interface, enum, or record expected/,"} が多いか、クラスの外に文を書いています。",["{ と } の数を同じにする","文は main の { } の中に書く"]],
 [/missing return statement/,"return がないまま終わる道すじがあります。",["関数の最後に return 値; を書く","if で分けたときは、どの場合でも return する"],"static int f(int a) {\n    return a;\n}"],
 [/(?:method|constructor) (\w+) in (?:class|record|enum) \S+ cannot be applied|no suitable (?:method|constructor) found for (\w+)/,m=>"「"+(m[1]||m[2])+"」に渡す値の数か型がちがいます。",["関数を作った行の ( ) と、同じ数・同じ型の値を渡す"],"static int f(int a) { return a; }\n// f(1) と呼ぶ"],
 [/non-static (method|variable) (\w+)/,m=>"main から直接「"+m[2]+"」を使うには、static が必要です。",["「"+"int f()」を「static int f()」のように、前に static を付ける"],"static int f() {\n    return 1;\n}",(m,x)=>{const i=x.lines.findIndex(l=>new RegExp("^\\s*(?!.*\\bstatic\\b)(?:public |private )?[\\w<>\\[\\]]+\\s+"+m[2]+"\\s*"+(m[1]==="method"?"\\(":"[=;]")).test(l)&&!/^\s*(return|new)\b/.test(l));if(i<0)return null;const l=[...x.lines];l[i]=l[i].replace(/^(\s*(?:public |private )?)/,"$1static ");return {code:l.join("\n"),label:(i+1)+"行目に static を付ける"}}],
 [/invalid method declaration; return type required/,"関数が返す値の型が書かれていません。",["値を返さないなら void、整数を返すなら int を名前の前に書く"],"static int f(int a) {\n    return a;\n}",(m,x)=>{const k=x.s.match(/^(\s*(?:(?:public|private|static)\s+)*)(\w+\s*\(.*)$/);return k?k[1]+(/\breturn\s+[^;]/.test(x.lines.slice(x.n-1,x.n+10).join("\n").split("}")[0])?"int ":"void ")+k[2]:null}],
 [/unnamed classes are a preview|(?:implicitly declared|unnamed) classes/,"クラスの外に文や変数があります。",["public class Main { } の中に書く"],"public class Main {\n    public static void main(String[] args) {\n    }\n}"],
 [/unreported exception (\w+)/,m=>"この命令は「"+m[1]+"」という失敗が起きるかもしれないので、準備が必要です。",["main の ( ) のあとに throws Exception と書く"],"public static void main(String[] args) throws Exception {",(m,x)=>{const i=x.lines.findIndex(l=>/static void main\s*\([^)]*\)\s*\{/.test(l));if(i<0)return null;const l=[...x.lines];l[i]=l[i].replace(/\)\s*\{/,") throws Exception {");return {code:l.join("\n"),label:"main に throws Exception を付ける"}}],
 [/incomparable types|(\w+) and (\w+) cannot be compared/,"型のちがう値を比べています。",["両方の型をそろえてから比べる"]],
 [/package (\S+) does not exist/,m=>"「"+m[1]+"」という部品が見つかりません。",["import のつづりを確認する（java.util.Scanner など）"],"import java.util.Scanner;"],
 [/ArrayIndexOutOfBounds.*?Index (-?\d+) out of bounds for length (\d+)/,m=>"配列にない番号 "+m[1]+" を使いました。この配列は"+m[2]+"個なので、"+(m[2]==="0"?"使える番号がありません。":"使えるのは 0〜"+(m[2]-1)+" です。"),["番号は 0 から始まる","for の条件は i < a.length にする（<= にしない）"],"for (int i = 0; i < a.length; i++) {\n}"],
 [/StringIndexOutOfBounds/,"文字列にない番号の文字を取り出そうとしています。",["番号は 0 から s.length() - 1 まで"],"s.charAt(s.length() - 1)"],
 [/IndexOutOfBoundsException: Index (-?\d+) out of bounds for length (\d+)/,m=>"リストにない番号 "+m[1]+" を使いました。今の個数は"+m[2]+"個です。",["番号は 0 から a.size() - 1 まで","空のリストから取り出していないか見る"],"if (!a.isEmpty()) {\n    a.get(0);\n}"],
 [/NullPointerException(?:: Cannot (?:invoke|load|read|store)[^"]*"([^"]+)")?/,"何も入っていない変数（null）を使おうとしています。",["使う前に値を入れる（new や \"...\"）","if (s != null) で確かめてから使う"],"String s = \"\";\nSystem.out.println(s.length());"],
 [/NumberFormatException: For input string: (".*?")/,m=>m[1]+" は数に変えられません。",["parseInt に渡せるのは \"12\" のような数字だけ","小数なら Double.parseDouble を使う"],"int x = Integer.parseInt(\"12\");"],
 [/\/ by zero/,"0 で割ろうとしています。",["割る数が 0 でないか、先に if で確かめる"],"if (n != 0) {\n    System.out.println(10 / n);\n}"],
 [/InputMismatchException/,"入力された値の種類が、読む命令と合っていません。",["nextInt() には整数、nextDouble() には小数を入力する"],"int n = sc.nextInt();"],
 [/NoSuchElementException/,"読みこむ入力がありません。",["実行してから、下の入力欄に書いて「送信」を押す"]],
 [/StackOverflowError/,"関数が自分を呼び続けて、止まらなくなりました。",["呼ぶのをやめる条件を if で書く"],"static void count(int n) {\n    if (n == 0) return;\n    count(n - 1);\n}"],
 [/ClassCastException/,"中身の型とちがう型に変えようとしています。",["入れたときと同じ型で取り出す"]],
 [/NegativeArraySizeException/,"配列の大きさがマイナスになっています。",["大きさは 0 以上にする"],"int[] a = new int[5];"],
 [/can't find main|Main method not found/,"最初に動く main がありません。",["public static void main(String[] args) のつづりを確認する"],"public class Main {\n    public static void main(String[] args) {\n    }\n}"]
];
function jsymbol(m){
 const types={string:"String",Strin:"String",bool:"boolean",Int:"int",Double:"double",integer:"int",Boolean:"boolean",scanner:"Scanner",str:"String",float32:"float",system:"System"},names={True:"true",False:"false",None:"null",NULL:"null",nil:"null"};
 if(m[1]==="class"&&types[m[2]])return {to:types[m[2]],steps:["Java では "+types[m[2]]+" と書く。大文字と小文字を区別する"]};
 if(m[1]==="variable"&&names[m[2]])return {to:names[m[2]],steps:["Java では "+names[m[2]]+" と書く"]};
 if(m[1]==="method"&&m[2]==="elif")return {steps:["Java では else if と書く"]};
 if(m[2]==="length")return {steps:["配列の長さは a.length、文字列の長さは s.length()、リストの個数は a.size()"]};
 if(m[2]==="print"||m[2]==="println")return {steps:["表示は System.out.println( ) と書く"]};
 return null;
}

const gtype=t=>({int:"int（整数）",float64:"float64（小数）",string:"string（文字列）",bool:"bool（true / false）","untyped string":"文字列","untyped int":"整数","untyped float":"小数"}[t]||t);
const gkind=t=>/string/.test(t)?"文字列":/float/.test(t)?"小数":/int/.test(t)?"整数":t;
const packages="fmt math strings strconv os time sort bufio errors".split(" ");
const go=[
 [/^"(.+)" imported and not used/,m=>"import した「"+m[1]+"」を、どこでも使っていません。Goでは、これもエラーになります。",["使わないなら import の行を消す","ほかにもエラーがあるなら、そちらを先に直す"],"import \"fmt\"",(m,x)=>{const t=x.s.trim();if(t!=='import "'+m[1]+'"'&&t!=='"'+m[1]+'"')return null;const l=[...x.lines];l.splice(x.n-1,1);return {code:l.join("\n"),label:"使わない import を消す"}}],
 [/declared and not used(?:: (\w+))?|(\w+) declared (?:and|but) not used/,m=>"変数「"+(m[1]||m[2]||"")+"」を作ったのに、使っていません。Goでは、これもエラーになります。",["fmt.Println などで使う","いらないなら、作った行を消す","受け取るだけでよい値は _ にする"],"x := 5\nfmt.Println(x)",(m,x)=>{const n=m[1]||m[2],k=x.m.match(/^(\s*(?:for\s+)?)([\w, ]+?)(\s*:=)/);if(!n)return null;if(!k||!k[2].includes(",")){if(!/^\s*(?:var\s+)?\w+\b[^{]*$/.test(x.m)||/^\s*(?:if|for|switch)\b/.test(x.m)||!/^\s*(?:import\s+)?"fmt"/m.test(x.lines.join("\n"))||/[({\[,]\s*$/.test(x.m))return null;return {...insert(x,x.n,x.s.match(/^\s*/)[0]+"fmt.Println("+n+")"),label:"fmt.Println("+n+") で表示する"}}return [k[1]+k[2].split(",").map(v=>v.trim()===n?"_":v.trim()).join(", ")+x.s.slice(k[1].length+k[2].length),"使わない "+n+" を _ にする"]}],
 [/no new variables on left side of :=/,"この変数は、もう作ってあります。",["値を変えるだけなら := ではなく = を使う"],"x := 5\nx = 6",(m,x)=>x.s.replace(":=","=")],
 [/^undefined: (\w+)\.(\w+)(?: \(but have (\w+)\))?/,m=>m[1]+" の中に「"+m[2]+"」はありません。",m=>m[3]?["最初の文字を大文字にして "+m[1]+"."+m[3]+" と書く"]:["つづりを確認する。"+m[1]+". まで打つと、使える命令が出る"],"fmt.Println(\"こんにちは\")",(m,x)=>m[3]?x.s.replace(m[1]+"."+m[2],m[1]+"."+m[3]):null],
 [/^undefined: (\w+)/,m=>packages.includes(m[1])?"「"+m[1]+"」を使うには import が必要です。":{True:1,False:1,None:1,null:1}[m[1]]?"Goでは "+({True:"true",False:"false"}[m[1]]||"nil")+" と書きます。":"「"+m[1]+"」という名前は、まだ作られていません。",m=>packages.includes(m[1])?["package main の下に import \""+m[1]+"\" と書く"]:["つづりを確認する。大文字と小文字は別の名前になる","変数を最初に作るときは := を使う"],"x := 5\nfmt.Println(x)",(m,x)=>{
  const t={True:"true",False:"false",None:"nil",null:"nil"}[m[1]];if(t)return word(x.s,x.m,m[1],t);
  const k=x.m.match(/^(\s*)(\w+)(\s*)=(?!=)/);return k&&k[2]===m[1]?x.s.slice(0,k[0].length-1)+":="+x.s.slice(k[0].length):null}],
 [/newline in string|string literal not terminated/,"文字列の終わりの \" がありません。",["文字列は \" で始めて \" で終わる"],"fmt.Println(\"こんにちは\")",(m,x)=>{const k=x.s.match(/^(.*\(\s*"[^"]*?)\)\s*$/);return k?k[1]+"\")":null}],
 [/more than one character in rune literal|illegal rune literal/,"' ' で囲めるのは1文字だけです。",["文字列は \" \" で囲む"],"fmt.Println(\"abc\")",(m,x)=>x.s.replace(/'([^']*)'/g,'"$1"')],
 [/unexpected newline in argument list|missing ',' before newline in argument list/,"「)」がありません。",["( と ) の数を同じにする"],"fmt.Println(\"こんにちは\")",(m,x)=>count(x.m,"(")===count(x.m,")")+1&&!/,\s*$/.test(x.m)?end(x.s,x.m,")"):null],
 [/unexpected newline in composite literal|missing ',' before newline in composite literal/,"たてに並べるときは、最後の値のあとにも , が必要です。",["行の最後に , を付ける"],"a := []int{\n\t1,\n\t2,\n}",(m,x)=>/,\s*$/.test(x.m)?null:end(x.s,x.m,",")],
 [/unexpected newline, expect(?:ed|ing) \{ after (if|for)|expected '\{', found newline/,m=>(m[1]||"if や for")+" の { は、同じ行の最後に書きます。",["次の行に { を書かない","中身が1行でも { } が必要"],"if x > 0 {\n\tfmt.Println(x)\n}",(m,x)=>{const l=[...x.lines],s=l[x.n-1];if(l[x.n]?.trim()!=="{")return null;l[x.n-1]=s.trimEnd()+" {";l.splice(x.n,1);return {code:l.join("\n"),label:"{ を上の行に移す"}}],
 [/unexpected semicolon or newline before \{/,"{ は、同じ行の最後に書きます。",["次の行に { を書かない"],"func main() {"],
 [/expected boolean or range expression, found assignment/,"for の書き方がちがいます。",["区切りは , ではなく ; を使う","for のあとに ( ) はいらない"],"for i := 0; i < 3; i++ {\n}",(m,x)=>{const k=x.s.match(/^(\s*for\s+)([^,]*),([^,]*),(.*)$/);return k?k[1]+k[2]+";"+k[3]+";"+k[4]:null}],
 [/expected boolean expression, found assignment|cannot use assignment (.+) as value|cannot use (.+) as value/,"比べるときは = ではなく == を使います。",["= は「値を入れる」、== は「同じか調べる」"],"if x == 5 {\n}",(m,x)=>{const k=x.m.match(/^(\s*(?:\}?\s*else\s+)?if\b[^=<>!:]*[^=<>!:])=(?!=)/);return k?x.s.slice(0,k[0].length-1)+"=="+x.s.slice(k[0].length):null}],
 [/unexpected \+\+|unexpected --|found '(?:\+\+|--)'/,"++ や -- の使い方がちがいます。",["Goでは x++ だけを1行に書く。y := x++ や ++x は使えない","for の ( ) はいらない。区切りは ;"],"x++\ny := x",(m,x)=>{let k;if(k=x.s.match(/^(\s*)(\+\+|--)(\w+)\s*$/))return k[1]+k[3]+k[2];if(k=x.s.match(/^(\s*for\s+)([^,]*),([^,]*),(.*)$/))return k[1]+k[2]+";"+k[3]+";"+k[4];if(k=x.s.match(/^(\s*)(.+=\s*)(\w+)(\+\+|--)\s*$/)){const l=[...x.lines];l[x.n-1]=k[1]+k[3]+k[4];l.splice(x.n,0,k[1]+k[2]+k[3]);return {code:l.join("\n"),label:"2行に分ける"}}return null}],
 [/unexpected :=, expected|expected '\)', found ':='/,"for や if の条件を ( ) で囲んでいます。",["Goでは ( ) を書かない"],"for i := 0; i < 3; i++ {\n}",(m,x)=>{const k=x.s.match(/^(\s*(?:for|if))\s*\((.*)\)(\s*\{.*)$/);return k?k[1]+" "+k[2]+k[3]:null}],
 [/unexpected comma; expected \]|unexpected comma[;,] expect(?:ed|ing) \]/,"Goのスライス（リスト）は、型を付けて { } で作ります。",["整数なら []int{1, 2, 3}、文字列なら []string{\"a\"} と書く"],"a := []int{1, 2, 3}",(m,x)=>{const k=x.s.match(/^(.*=\s*)\[([^\]]*)\]\s*$/);return k?k[1]+"[]"+(/["]/.test(k[2])?"string":/\d\.\d/.test(k[2])?"float64":"int")+"{"+k[2]+"}":null}],
 [/unexpected name (\w+) at end of statement|expected ';', found (\w+)/,"Goの書き方とちがう並びになっています。",["変数は x := 5 か var x int = 5 と作る","ずっとくり返すのは for { }。while はない"],"x := 5\nfor x > 0 {\n\tx--\n}",(m,x)=>{let k;if(k=x.s.match(/^(\s*)while\s+(true\s*)?(.*)$/))return k[1]+"for "+k[3];if(k=x.s.match(/^(\s*)(int|string|float64|bool|double|String|float)\s+(\w+)\s*=\s*(.*?);?\s*$/))return k[1]+k[3]+" := "+k[4];return null}],
 [/unexpected (\)|\}|\]) at end of statement|expected statement, found '([)\]}])'/,m=>"「"+(m[1]||m[2])+"」が1つ多いです。",["いらないカッコを消す"],"fmt.Println(x)",(m,x)=>{const k=x.m.lastIndexOf(m[1]||m[2]);return k<0?null:x.s.slice(0,k)+x.s.slice(k+1)}],
 [/unexpected (?:keyword )?else|found 'else'/,"else は、} と同じ行に書きます。",["} else { と1行に書く","前に if があるか確かめる"],"if x > 0 {\n} else {\n}",(m,x)=>{const l=[...x.lines];let i=x.n-2;while(i>=0&&!l[i].trim())i--;if(i<0||l[i].trim()!=="}")return null;l[i]=l[i].trimEnd()+" "+l[x.n-1].trim();l.splice(i+1,x.n-1-i);return {code:l.join("\n"),label:"} と同じ行にまとめる"}}],
 [/non-declaration statement outside function body|expected declaration/,"func の外に文が書かれています。",["文は func main() { } の中に書く","} が多くないか、上の行も見る"],"func main() {\n\tfmt.Println(1)\n}"],
 [/unexpected EOF|found 'EOF'/,"} が足りません。プログラムの終わりまで来てしまいました。",["{ と } の数を同じにする"],"func main() {\n\tfmt.Println(1)\n}",(m,x)=>({code:x.lines.join("\n").trimEnd()+"\n}\n",label:"最後に } を足す"})],
 [/expected ['‘’"]package['‘’"]|expected package/,"1行目に package main がありません。",["いちばん上に package main と書く"],"package main\n\nimport \"fmt\"",(m,x)=>({code:"package main\n\n"+x.lines.join("\n"),label:"1行目に package main を足す"})],
 [/cannot find package "([^"]+)"|package (\S+) is not in std/,m=>"「"+(m[1]||m[2])+"」というパッケージ（部品）はありません。",["つづりを確認する（fmt、math、strings、strconv、time など）"],"import \"fmt\"",(m,x)=>{const n=m[1]||m[2],near=packages.find(p=>p.length===n.length&&[...p].filter((c,i)=>c!==n[i]).length===1);return near?x.s.replace('"'+n+'"','"'+near+'"'):null}],
 [/main is undeclared|function main is undeclared/,"最初に動く func main() がありません。",["func main() { } を書く"],"func main() {\n\tfmt.Println(1)\n}"],
 [/mismatched types (.+?) and ([^)]+)\)/,m=>"型のちがう値（"+gkind(m[1])+"と"+gkind(m[2])+"）を、いっしょに計算しています。",m=>/string/.test(m[1]+m[2])?["文字列と数をつなげるなら fmt.Println(\"a\", 5) のように , で並べる","数を文字列にするなら strconv.Itoa(x)"]:["float64(x) で小数にそろえる"],"x := 5\ny := 2.5\nfmt.Println(float64(x) * y)",(m,x)=>{let k;if(/string/.test(m[1]+m[2])&&(k=x.s.match(/^(\s*fmt\.Println\()(.*"[^"]*")\s*\+\s*(.+)$/)))return k[1]+k[2]+", "+k[3];k=x.s.match(/\b([A-Za-z_]\w*)\s*[-+*\/]\s*([A-Za-z_]\w*)\b/);if(!k)return null;const a=m[1]==="int"&&m[2]==="float64"?k[1]:m[1]==="float64"&&m[2]==="int"?k[2]:"";return a?word(x.s,x.m,a,"float64("+a+")"):null}],
 [/cannot use .+ \((untyped \w+) constant.*\) as (\S+) value|cannot use .+ \((?:variable|value|constant \S+) of type ([^)]+)\) as (\S+) value/,m=>gkind(m[1]||m[3])+"を、"+gtype(m[2]||m[4])+"のところに入れようとしています。",m=>{const a=m[1]||m[3],b=m[2]||m[4];return /string/.test(a)&&/int/.test(b)?["\" \" を取って数にする","文字列を数にするなら strconv.Atoi(s)"]:/string/.test(b)?["\" \" で囲んで文字列にする","数を文字列にするなら strconv.Itoa(x)"]:/float/.test(a)?["小数を入れるなら、型を float64 にする"]:[b+"(x) で型を変える"]},"var x int = 5",(m,x)=>{
  const a=m[1]||m[3],b=m[2]||m[4];if(/string/.test(a)&&/int|float/.test(b)&&/"-?[\d.]+"/.test(x.s))return x.s.replace(/"(-?[\d.]+)"/,"$1");if(/float/.test(a)&&b==="int"&&/\bvar\b/.test(x.m))return word(x.s,x.m,"int","float64");
  const k=x.s.match(/^(\s*(?:var\s+\w+\s+\w+|\w+)\s*=\s*)(.+?)\s*$/);if(!k)return null;if(b==="string"&&/^-?[\d.]+$/.test(k[2]))return k[1]+'"'+k[2]+'"';if(/^(int|float64)$/.test(a)&&/^(int|float64)$/.test(b)&&/^\w+$/.test(k[2]))return k[1]+b+"("+k[2]+")";return null}],
 [/cannot use nil as (\w+)/,m=>gtype(m[1])+"に nil（何もない）は入れられません。",["数なら 0、文字列なら \"\" を使う"],"x = 0",(m,x)=>word(x.s,x.m,"nil",m[1]==="string"?'""':m[1]==="bool"?"false":"0")],
 [/non-boolean condition in (if|for)/,"条件のところが、true / false になっていません。",["x != 0 や x > 0 のように、比べる式を書く"],"if x != 0 {\n}",(m,x)=>{const k=x.s.match(/^(\s*if\s+)(\w+)(\s*\{.*)$/);return k?k[1]+k[2]+" != 0"+k[3]:null}],
 [/\.append undefined/,"Goでは append( ) という命令でスライスに足します。",["a = append(a, 値) と書く"],"a = append(a, 3)",(m,x)=>x.s.replace(/\b(\w+)\.append\((.*)\)\s*$/,"$1 = append($1, $2)")],
 [/^append\(.*is not used/,"append の結果を、どこにも入れていません。",["a = append(a, 値) のように、もとの変数に入れ直す"],"a = append(a, 3)",(m,x)=>x.s.replace(/^(\s*)append\((\w+),/,"$1$2 = append($2,")],
 [/\(value of type .+\) is not used|is not used$/,"計算しただけで、結果を使っていません。",["変数に入れるか、fmt.Println で表示する"],"y := x + 1"],
 [/(\S+)\.(\w+) undefined \(type (\S+) has no field or method/,m=>"「"+m[1]+"」は "+gtype(m[3])+" なので、「"+m[2]+"」はありません。",["つづりを確認する。. を打つと、使える名前が出る","長さは len(x) で調べる"],"fmt.Println(len(s))",(m,x)=>/^(length|len|size)$/i.test(m[2])?x.s.replace(new RegExp("\\b"+m[1]+"\\."+m[2]+"(\\(\\))?"),"len("+m[1]+")"):null],
 [/assignment mismatch: (\d+) variables? but (\S+) returns (\d+)/,m=>m[2]+" は値を"+m[3]+"個返しますが、受け取る変数は"+m[1]+"個です。",["n, err := のように , で区切って受け取る","使わない値は _ にする"],"n, err := strconv.Atoi(\"5\")",(m,x)=>m[1]==="1"&&m[3]==="2"?x.s.replace(/^(\s*\w+)(\s*:?=)/,"$1, _$2"):null],
 [/invalid character U\+\w+|curly quotation mark/,"全角の記号など、プログラムに使えない文字があります。",["日本語入力をオフにして、半角で打ち直す"],"fmt.Println(\"こんにちは\")"],
 [/cannot assign to (\w+) \(.*constant|cannot assign to (\w+) \(neither addressable/,m=>"「"+(m[1]||m[2])+"」は const（変えない約束）なので、値を変えられません。",["変えたいときは const ではなく var か := で作る"],"x := 5\nx = 6"],
 [/cannot assign to (\w+)\[/,"文字列の中の1文字だけを、あとから変えることはできません。",["strings.Replace などで新しい文字列を作る"],"s = strings.Replace(s, \"a\", \"x\", 1)"],
 [/too many return values/,"関数が返す約束より多くの値を return しています。",["func の ( ) のあとに、返す値の型を書く"],"func add(a int, b int) int {\n\treturn a + b\n}"],
 [/not enough return values/,"return する値が足りません。",["func の行に書いた型と同じ数だけ返す"]],
 [/missing return/,"return がないまま終わる道すじがあります。",["関数の最後に return 値 を書く"],"func add(a int, b int) int {\n\treturn a + b\n}"],
 [/(not enough|too many) arguments in call to (\S+)/,m=>m[2]+" に渡す値が"+(m[1]==="too many"?"多すぎます。":"足りません。"),["関数を作った行の ( ) と、同じ数の値を渡す"],"add(1, 2)"],
 [/(break|continue) is not in a loop/,m=>m[1]+" は、くり返し（for）の中だけで使えます。",["for { } の中に書く"],"for {\n\tbreak\n}"],
 [/format (%\S+) has arg (.+) of wrong type (\S+)/,m=>m[1]+" と、渡した値（"+gkind(m[3])+"）の種類が合っていません。",["整数は %d、小数は %f、文字列は %s、迷ったら %v"],"fmt.Printf(\"%s\\n\", \"a\")",(m,x)=>{const t=m[3]==="string"?"%s":m[3]==="float64"?"%f":m[3]==="int"?"%d":"%v";return count(x.s,m[1])===1?x.s.replace(m[1],t):null}],
 [/reads arg #\d+, but call has \d+ arg/,"%d などの数より、渡した値が少ないです。",["% の数と、うしろに並べる値の数を同じにする"],"fmt.Printf(\"%d\\n\", x)"],
 [/call needs \d+ args? but has/,"%d などの数より、渡した値が多いです。",["% の数と、うしろに並べる値の数を同じにする"]],
 [/index (-?\d+) .*out of (?:bounds|range)|index out of range \[(-?\d+)\] with length (\d+)/,m=>"スライスにない番号 "+(m[1]||m[2])+" を使いました。"+(m[3]>0?"使えるのは 0〜"+(m[3]-1)+" です。":""),["番号は 0 から len(a)-1 まで","for i := range a と書くと安全"],"for i := range a {\n\tfmt.Println(a[i])\n}"],
 [/assignment to entry in nil map/,"まだ作っていない map に、値を入れようとしています。",["make(map[string]int) で作ってから使う"],"m := make(map[string]int)\nm[\"a\"] = 1"],
 [/nil pointer dereference/,"何も入っていないポインタ（nil）を使おうとしています。",["new や & で、指す先を作ってから使う","if p != nil で確かめる"],"x := 5\np := &x\nfmt.Println(*p)"],
 [/division by zero|divide by zero/,"0 で割ろうとしています。",["割る数が 0 でないか、先に if で確かめる"],"if n != 0 {\n\tfmt.Println(10 / n)\n}"],
 [/stack overflow|stack exceeds/,"関数が自分を呼び続けて、止まらなくなりました。",["呼ぶのをやめる条件を if で書く"]],
 [/^panic: (.+)/,m=>"panic（これ以上続けられない）で止まりました: "+m[1],["panic を書いた場所か、その前の計算を確かめる"]],
 [/^syntax error|^expected /,"この行の書き方が、Goの決まりに合っていません。",["カッコや , の打ち忘れがないか見る","1つ前の行もいっしょに確認する"]]
];
// Words a beginner may not know yet, explained under the steps.
const glossary=[
 [/引数/,"引数","関数に渡す値。add(1, 2) の 1 と 2"],[/字下げ/,"字下げ","行の先頭に空白を入れて、右にずらすこと。ふつうは半角スペース4個"],[/キー(?!ボード)/,"キー","辞書や表で、値を取り出すための名前"],
 [/null/,"null","「何も入っていない」という意味の値"],[/None/,"None","「何もない」という意味の値"],[/\bnil\b/,"nil","「何も入っていない」という意味の値"],
 [/void/,"void","「値を返さない」という意味"],[/static/,"static","クラスから直接使えるようにする印"],[/final/,"final","あとから変えられないようにする印"],[/ポインタ/,"ポインタ","値がしまってある場所を指すもの"],
 [/スライス/,"スライス","Goのリスト。同じ種類の値を順番に並べたもの"],[/配列/,"配列","同じ種類の値を、決まった個数だけ並べたもの"],[/タプル/,"タプル","( ) で値を並べたもの。あとから変えられない"],[/リスト/,"リスト","値を順番に並べたもの。a[0] が最初"],[/辞書/,"辞書","名前（キー）を付けて値をしまう入れ物"],
 [/モジュール|パッケージ/,"モジュール / パッケージ","便利な命令をまとめた部品。import で使えるようになる"],[/クラス/,"クラス","データと命令をまとめた設計図"],[/\breturn\b/,"return","関数の結果を、呼び出した場所に返す命令"],[/型/,"型","値の種類。整数、小数、文字列など"],[/関数/,"関数","命令をまとめて、名前を付けたもの"]
];
const words=(d,lang)=>{const text=[d.what,...d.steps].join(" ");return glossary.filter(([re,w])=>re.test(text)&&!(w==="型"&&lang==="py")).slice(0,2).map(([,word,meaning])=>({word,meaning}))};
const lists={py,java,go};
const value=(x,m)=>typeof x==="function"?x(m):x;
function match(message,lang){
 const list=lists[lang];if(!list)return null;
 const s=String(message).replace(/^(?:Exception in thread "\w+" )?(?:SyntaxError|IndentationError|TabError|NameError|UnboundLocalError|TypeError|ValueError|IndexError|AttributeError|ModuleNotFoundError|ImportError|ZeroDivisionError|RecursionError|FileNotFoundError|EOFError): /,"");
 for(const row of list){const m=s.match(row[0]);if(m)return {row,m}}
 return null;
}
function find(message,lang){
 const hit=match(message,lang);if(!hit)return null;
 const d={what:value(hit.row[1],hit.m),steps:value(hit.row[2],hit.m)||[],good:hit.row[3]||""};
 return {...d,words:words(d,lang)};
}
// The corrected program, or null. Nothing is changed without a click.
function fix(message,lang,code,n){
 const hit=match(message,lang),lines=code.split("\n"),s=lines[n-1];
 if(!hit?.row[4]||s===undefined)return null;
 const r=hit.row[4](hit.m,{s,m:plain(s,lang),lines,n,hint:String(message).match(/Did you mean: ['‘’"](\w+)/)?.[1]});
 if(!r)return null;
 const made=typeof r==="string"?{line:r}:Array.isArray(r)?{line:r[0],label:r[1]}:r;
 if(made.line!==undefined){if(made.line===s)return null;const next=[...lines];next[n-1]=made.line;made.code=next.join("\n");made.label??="直す → "+made.line.trim()}
 return made.code===code?null:{label:made.label,code:made.code};
}
const api={find,fix,lists};
if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.KakisuteErrorSchool=api;
})(globalThis);
