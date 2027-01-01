"use strict";
// Local, deterministic explanations. The original diagnostic is never replaced.
(function(root){
 const details=typeof module!=="undefined"&&module.exports?require("./error-details.js"):root.KakisuteErrorDetails;
 const rules=[

 [/^undefined:\s*(.+)$/i,m=>"「"+m[1]+"」が定義されていません。変数や関数の名前、宣言、必要な import を確認しましょう。"],
 [/imported and not used/i,()=>"読み込んだパッケージを使っていません。Goでは未使用の import はコンパイルエラーになります。使うか、不要な import を削除しましょう。"],
 [/declared and not used/i,()=>"宣言した変数を使っていません。Goでは関数内の未使用変数はコンパイルエラーになります。値を使うか、不要なら宣言を削除しましょう。"],
 [/no new variables on left side of :=/i,()=>"左側に新しい変数がありません。すでに宣言した変数へ代入する場合は := ではなく = を使いましょう。"],
 [/non-name .* on left side of :=|cannot use .* on left side of :=/i,()=>"短い変数宣言 := の左側には新しい変数名などが必要です。既存の値への代入なら = を使いましょう。"],
 [/syntax error: unexpected|expected (?:operand|identifier|statement|declaration|type)/i,()=>"Goの文法に合わない記号や名前があります。括弧、カンマ、変数宣言、直前の行を確認しましょう。"],
 [/cannot use .* as .* (?:value|argument|in)|mismatched types|cannot convert/i,()=>"値の型が合っていません。Goでは int と float64 などを混ぜて計算する場合、必要に応じて明示的に型を変換します。"],
 [/assignment mismatch|too many return values|not enough return values/i,()=>"受け取る変数の数と、関数が返す値の数が合っていません。Goでは関数が複数の値を返すことがあります。"],
 [/redeclared in this block|redeclared in this package/i,()=>"同じ範囲で同じ名前を重複して宣言しています。新しい名前を使うか、既存の変数への代入にしましょう。"],
 [/main is undeclared in the main package|function main is undeclared|not a main package/i,()=>"実行するには package main と func main() が必要です。プログラムの開始位置を確認しましょう。"],
 [/cannot find package|package .* is not in std|no required module provides package/i,()=>"指定したパッケージが見つかりません。import のつづりを確認しましょう。書き捨て.appのGo実行は標準ライブラリを対象としています。"],
 [/index out of range|slice bounds out of range/i,()=>"配列やスライスの範囲を超えています。要素番号は0から始まり、最後は len(x)-1 です。"],
 [/invalid memory address or nil pointer dereference/i,()=>"値が入っていないポインタ（nil）を使おうとしています。先に値が設定されているか確認しましょう。"],
 [/integer divide by zero/i,()=>"整数を0で割ることはできません。割る数を確認しましょう。"],
 [/Printf.*(?:wrong type|format|arg|verb)|fmt\.\w+.*(?:format|directive|arg)/i,()=>"fmt.Printf などの書式指定（%d、%f、%s など）と、渡した値の種類や個数が合っているか確認しましょう。"],
 [/unreachable code/i,()=>"この文には処理が到達しない可能性があります。手前の return などを確認しましょう。"],
 [/panic:/i,()=>"Goのプログラムが異常な状態になり停止しました。続く原文にある原因や行番号を確認しましょう。"],

 [/suggest parentheses around assignment used as truth value|using the result of an assignment as a condition|assignment in conditional expression/i,()=>"条件式の中に代入の = が使われています。等しいか比較したいなら == を使います。代入が目的なのか比較が目的なのか確認しましょう。"],
 [/comparison .* (?:always true|always false)|comparison is always (?:true|false)|tautological comparison|self-comparison always evaluates/i,()=>"条件が常に真（true）または偽（false）になる可能性があります。比較する値や変数の型を確認しましょう。"],
 [/suggest parentheses around .* in operand|operator precedence|parentheses around.*within/i,()=>"演算子の優先順位によって、考えていた順番と異なる計算になる可能性があります。先に計算したい部分を括弧で囲みましょう。"],
 [/misleading-indentation|this .+ clause does not guard|this .+ statement does not guard/i,()=>"字下げの見た目と、実際に実行される文のまとまりが異なります。if や for の対象となる文を { } で囲んで確認しましょう。"],
 [/empty body|empty-body|empty statement after/i,()=>"if や for などの直後に空の文があります。余分なセミコロン（;）で処理が終わっていないか確認しましょう。"],
 [/statement with no effect|expression result unused|left-hand operand of comma expression has no effect/i,()=>"この式を計算しても、結果が保存されず使われていません。代入するつもりで == と書いていないかなどを確認しましょう。"],
 [/conversion from .* to .* may change value|implicit conversion .* (?:loses|changes)|float-conversion|possible lossy conversion|implicit conversion from .* to .* changes value/i,()=>"値の型を変える際に、値が変わる可能性があります。例えば実数を int に入れると小数部分が失われます。変換が必要か確認しましょう。"],
 [/integer overflow|overflow in conversion|constant conversion|out of range for type/i,()=>"数値がその型で表せる範囲を超える可能性があります。値の大きさと int、long などの型を確認しましょう。"],
 [/comparison of integer expressions of different signedness|comparison of integers of different signs|sign-compare/i,()=>"負の数を表せる整数と表せない整数を比較しています。負の値がある場合に意図しない比較になることがあるため、型を確認しましょう。"],
 [/shadows a (?:previous|local|global)|declaration .* shadows|shadowed declaration/i,()=>"同じ名前の変数が別の場所で宣言され、元の変数が見えなくなっています。別の名前にするか、どの変数を使うのか確認しましょう。"],
 [/array subscript .* (?:outside|above|below|out of)|array index .* past the end|array-bounds/i,()=>"配列の範囲外にアクセスする可能性があります。要素数が n なら使える添字は 0 から n-1 までです。"],
 [/format .* (?:expects|specifies)|more .* conversions than data arguments|data argument not used by format string|format-extra-args|format-overflow|format-truncation/i,()=>"printf や scanf の %d、%f、%s などと、引数の型・個数・文字列の長さを確認しましょう。"],
 [/may be used uninitialized|might not have been initialized|possibly unbound/i,()=>"変数に値を入れる前に使う経路がある可能性があります。if のどちらの分岐でも値が設定されるか確認しましょう。"],
 [/unreachable code|unreachable statement|code will never be executed/i,()=>"この文まで処理が到達しない可能性があります。手前に return、break などがないか、条件式が正しいか確認しましょう。"],
 [/implicit fallthrough|fall through|fallthrough/i,()=>"switch の case から次の case へ続けて処理される可能性があります。ここで処理を終えるなら break が必要です。"],
 [/deprecated|deprecationwarning/i,()=>"この機能は非推奨（今後の利用が勧められていない機能）です。現在は使えても将来使えなくなる場合があります。代わりの機能がないか確認しましょう。"],
 [/unchecked (?:conversion|cast|call|operation)|rawtypes|raw type/i,()=>"Javaのコレクションなどで、要素の型が十分に指定されていません。例えば ArrayList<String> のように扱う値の型を明示しましょう。"],
 [/invalid escape sequence|unrecognized escape sequence|unknown escape sequence/i,()=>"文字列のバックスラッシュ（\\）の後が正しい特殊表記になっていません。改行は \\n、バックスラッシュ自体は \\\\ と書きます。"],
 [/['‘’"]is['‘’"] with a literal|['‘’"]is not['‘’"] with a literal|did you mean ['‘’"]==['‘’"]/i,()=>"Pythonで値が等しいか比較したいときは通常 == を使います。is は同じオブジェクトかを調べるためのものです。"],
 [/list indices must be integers or slices|tuple indices must be integers or slices/i,()=>"リストやタプルの要素番号には整数などが必要です。カンマや角括弧の位置も確認しましょう。"],
 [/object is not callable; perhaps you missed a comma|perhaps you missed a comma/i,()=>"括弧で囲んだ値の間にカンマ（,）が抜けている可能性があります。要素や引数の区切りを確認しましょう。"],
 [/unused import|imported but unused/i,()=>"読み込んだモジュールやクラスが使われていません。不要であれば import 文を削除できます。"],
 [/resource leak|resourcewarning|unclosed file/i,()=>"開いたファイルなどが閉じられていない可能性があります。使い終わったら閉じる処理があるか確認しましょう。"],
 [/未定義の名前の可能性:\s*(.+)/i,m=>"「"+m[1]+"」という名前がまだ定義されていない可能性があります。名前のつづりと、値を代入した行を確認しましょう。"],
 [/name ['‘’"](.+?)['‘’"] is not defined/i,m=>"「"+m[1]+"」という名前が見つかりません。使う前に値を代入したか、つづりが正しいか確認しましょう。"],
 [/undeclared identifier ['‘’"](.+?)['‘’"]|['‘’"](.+?)['‘’"] (?:undeclared|was not declared)/i,m=>"「"+(m[1]||m[2])+"」が宣言されていません。使う前に、例えば int x = 0; のように型と名前を書いたか確認しましょう。"],
 [/cannot find symbol/i,()=>"変数、関数（メソッド）、または型の名前が見つかりません。つづり・大文字小文字・宣言・import を確認しましょう。"],
 [/cannot access local variable|local variable .+ referenced before assignment|UnboundLocalError/i,()=>"関数の中で、まだ値が入っていない変数を使っています。値を代入してから使いましょう。"],
 [/variable .+ might not have been initialized|uninitialized|used uninitialized/i,()=>"変数に最初の値を入れていない可能性があります。値を代入してから使っているか確認しましょう。"],
 [/expected ['‘’"]\;['‘’"]|['‘’"]\;['‘’"] expected/i,()=>"文の終わりにセミコロン（;）が必要です。指摘された行だけでなく、その一つ前の行末も確認しましょう。"],
 [/expected ['‘’"]\:['‘’"]|['‘’"]\:['‘’"] expected/i,()=>"コロン（:）が必要です。if、for、while、def などの行末を確認しましょう。"],
 [/expected ['‘’"]\)['‘’"]|['‘’"]\)['‘’"] expected|['‘’"]\(['‘’"] was never closed/i,()=>"丸括弧 ( ) の対応が合っていません。開いた括弧を閉じているか、括弧の中の書き方も確認しましょう。"],
 [/expected ['‘’"]\]['‘’"]|['‘’"]\]['‘’"] expected|['‘’"]\[['‘’"] was never closed/i,()=>"角括弧 [ ] の対応が合っていません。開いた括弧に対応する ] があるか確認しましょう。"],
 [/expected ['‘’"]\}['‘’"]|['‘’"]\}['‘’"] expected|['‘’"]\{['‘’"] was never closed|reached end of file while parsing|expected declaration or statement at end of input/i,()=>"ブロックや括弧が閉じられていない可能性があります。特に { と } の組を確認しましょう。"],
 [/closing parenthesis .+ does not match opening parenthesis|mismatched input/i,()=>"開いた括弧と閉じた括弧の種類が合っていない可能性があります。( )、[ ]、{ } を確認しましょう。"],
 [/unterminated string|unterminated triple-quoted|EOL while scanning string literal|missing terminating .*character|unclosed string literal|unclosed character literal/i,()=>"文字列や文字を囲む引用符（\" または '）が閉じていない可能性があります。左右の引用符と、文字列途中の引用符を確認しましょう。"],
 [/expected an indented block/i,()=>"次の行の字下げ（インデント）が必要です。if、for、def などの下に、通常は半角スペース4個分の字下げをしてください。"],
 [/unexpected indent|unindent does not match|inconsistent use of tabs and spaces|IndentationError|TabError/i,()=>"字下げ（インデント）が合っていません。同じまとまりの文は同じ深さにし、タブとスペースの混在にも注意しましょう。"],
 [/invalid syntax|illegal start of expression|not a statement|expected expression|expected primary-expression/i,()=>"この場所の書き方が言語の文法に合っていません。記号の抜け、括弧、引用符、直前の行を確認しましょう。"],
 [/invalid character|illegal character|stray .* in program/i,()=>"ここには使えない文字がある可能性があります。全角の空白・括弧・記号が混ざっていないか確認しましょう。"],
 [/assignment to expression with array type|assignment to expression with non-lvalue|lvalue required/i,()=>"代入の左側に値を入れられる変数などが必要です。= の左側を確認しましょう。"],
 [/incompatible types|incompatible pointer type|invalid operands|bad operand types|cannot be converted to|unsupported operand type/i,()=>"値の種類（型）が合っていません。整数、実数、文字列などを混ぜていないか、演算や代入の前後を確認しましょう。"],
 [/can only concatenate|must be str, not|can't multiply sequence/i,()=>"文字列と数値など、異なる型をそのまま計算・連結しています。数値にするか文字列にするか考えて変換しましょう。"],
 [/too (?:few|many) arguments|missing .*required positional argument|takes .* positional arguments|actual and formal argument lists differ|no suitable method|method .* cannot be applied/i,()=>"関数に渡す値（引数）の数や種類が合っていません。関数の説明にある括弧の中と、呼び出しの内容を比べましょう。"],
 [/implicit declaration of function|call to undeclared function/i,()=>"関数の宣言が見つかりません。関数名と、必要な #include があるか確認しましょう。"],
 [/conflicting types|redefinition of|already defined/i,()=>"同じ名前の宣言が重複しているか、前に宣言した型と一致していません。名前と型を確認しましょう。"],
 [/format .* expects argument of type|format specifies type|format .* expects a matching|too many arguments for format/i,()=>"printf や scanf の書式指定（%d、%f、%s など）と、渡した値の種類・個数が合っていない可能性があります。"],
 [/no such file or directory|file not found/i,()=>"指定されたファイルが見つかりません。ファイル名・保存場所・#include の名前などを確認しましょう。"],
 [/undefined reference to|unresolved external symbol/i,()=>"関数や変数の実体を実行ファイルに結び付けられません。名前のつづり、定義の有無、必要なライブラリを確認しましょう。"],
 [/unused (?:variable|parameter|function|value)|set but not used/i,()=>"宣言した変数や引数などが使われていません。必要なら使い、不要なら削除できます。これは通常、実行できないエラーではなく警告です。"],
 [/control reaches end of non-void function|missing return statement|return type defaults/i,()=>"値を返す関数に return 文がない可能性があります。戻り値の型と、すべての分岐で値を返しているか確認しましょう。"],
 [/division by zero|divide by zero|ZeroDivisionError|ArithmeticException: \/ by zero/i,()=>"0で割ることはできません。割る数が0になっていないか確認しましょう。"],
 [/list index out of range|tuple index out of range|string index out of range|IndexError|ArrayIndexOutOfBoundsException|StringIndexOutOfBoundsException/i,()=>"配列・リスト・文字列の範囲外を指定しています。番号は通常0から始まり、要素数が5なら最後は4です。"],
 [/KeyError/i,()=>"辞書に存在しないキーを使っています。キーのつづりと登録した内容を確認しましょう。"],
 [/invalid literal for int|could not convert string to float|NumberFormatException/i,()=>"入力した文字列を数値に変換できません。数字以外の文字や空の入力が混ざっていないか確認しましょう。"],
 [/ModuleNotFoundError|No module named|package .+ does not exist|ImportError/i,()=>"利用しようとしたモジュールやパッケージを読み込めません。名前、import 文、インストール状況を確認しましょう。"],
 [/AttributeError|has no attribute/i,()=>"その値には指定した名前の機能や属性がありません。値の型と、ドットの後の名前を確認しましょう。"],
 [/object is not callable|called object .* is not a function/i,()=>"関数ではない値に括弧を付けて呼び出しています。関数名と変数名を取り違えていないか確認しましょう。"],
 [/object is not subscriptable|array required/i,()=>"角括弧 [ ] で要素を取り出せない種類の値です。配列やリスト、文字列かどうか確認しましょう。"],
 [/NullPointerException|NoneType/i,()=>"値が存在しない状態（null または None）で、その値の機能を使おうとしている可能性があります。先に値が入っているか確認しましょう。"],
 [/EOFError|NoSuchElementException|InputMismatchException/i,()=>"入力が足りないか、入力された値の種類が想定と違います。標準入力欄から必要な値を送信したか確認しましょう。"],
 [/RecursionError|StackOverflowError/i,()=>"関数の呼び出しが深くなりすぎました。自分自身を呼び出す関数なら、終了条件が正しいか確認しましょう。"],
 [/FileNotFoundError/i,()=>"開こうとしたファイルがありません。ファイル名と保存場所を確認しましょう。"],
 [/PermissionError|permission denied|AccessDeniedException/i,()=>"ファイルなどにアクセスする権限がありません。保存場所やアクセス権を確認しましょう。"],
 [/public class .* should be declared in a file named|class .* is public, should be declared/i,()=>"Javaでは public class の名前とファイル名を一致させる必要があります。クラス名を確認しましょう。"],
 [/non-static .* cannot be referenced from a static context/i,()=>"static の付いた場所から、そのまま使えない変数やメソッドを呼んでいます。main と宣言の static の有無を確認しましょう。"],
 [/segmentation fault|access violation|0xc0000005/i,()=>"メモリの使ってはいけない場所にアクセスした可能性があります。配列の番号、ポインタ、初期化を確認しましょう。"],
 [/SyntaxError/i,()=>"プログラムの文法に誤りがあります。指摘された場所と、その直前の行の記号を確認しましょう。"],
 [/TypeError/i,()=>"値の種類（型）や関数の使い方が合っていません。渡している値を確認しましょう。"],
 [/ValueError/i,()=>"値の種類は合っていますが、その内容が処理に適していません。入力した値や変換する文字列を確認しましょう。"],
 [/exec:.*executable file not found|executable file not found|command not found/i,()=>"実行に必要なプログラムが見つかりません。Python、GCC/Clang、Javaなどをインストールし、PATHが設定されているか確認しましょう。"]
 ];
 function explain(message,lang=""){
  const s=String(message??""),own=details.find(s,lang)?.what;
  if(own)return own;
  for(const [pattern,fn] of rules){const m=s.match(pattern);if(m)return fn(m)}
  return "";
 }
 // files: names of other tabs that the program imports.
 function runtimeHints(stderr,failure="",lang="",files=[]){
  const hints=[],seen=new Set();
  const add=(original,line=0,severity="error")=>{
   const jp=explain(original,lang)||(severity==="warning"?"注意が必要な書き方が見つかりました。実行できる場合でも、意図した処理になるか確認しましょう。詳しくは原文を確認してください。":"個別の日本語解説は未登録です。原文と指摘された行を確認しましょう。");
   const key=severity+"\u0000"+line+"\u0000"+original;
   if(seen.has(key))return;
   seen.add(key);hints.push({original,jp,line,severity,...(pythonFile&&line&&line===pythonLine&&{file:pythonFile})});
  };
  let pythonLine=0,pythonFile="";
  const all=String(stderr||"").split(/\r?\n/);
  // The first line of the learner's own file below an exception or panic.
  const place=i=>{for(const s of all.slice(i+1,i+40)){const m=lang==="java"?s.match(/^\s*at (?!java|jdk|sun)[\w$.<>]+\((?:\w+\.java):(\d+)\)/):s.match(/Kakisute_code\.go:(\d+)/);if(m)return Number(m[1])}return 0};
  const symbol=(text,i)=>{if(text!=="cannot find symbol")return text;let a="",b="";for(const s of all.slice(i+1,i+6)){const m=s.match(/^\s*symbol:\s*(.+?)\s*$/),t=s.match(/^\s*location:.* of type (.+?)\s*$/);if(m)a=": "+m[1].replace(/\s+/g," ");if(t)b=" ["+t[1]+"]"}return a?text+a+b:text};
  for(const [index,raw] of all.entries()){
   const line=raw.trim();
   const c=line.match(/^.+?:([0-9]+):(?:[0-9]+:)?\s*(fatal error|error|warning):\s*(.+)$/);
   if(c){add(symbol(c[3],index),Number(c[1]),c[2]==="warning"?"warning":"error");continue}
   const g=line.match(/^.+?\.go:(\d+):\d+:\s*(.+)$/);
   if(g){add(g[2],Number(g[1]),"error");continue}
   if(/^panic:\s*/.test(line)){add(line,place(index));continue}
   const frame=line.match(/^File ".*", line (\d+)/);
   // The last place in the learner's own file, not inside a library.
   if(frame){if(/Kakisute_code\.py"/.test(line)||!/[\\/](?:lib|Lib|python[\d.]*)[\\/]|<frozen/.test(line)){pythonLine=Number(frame[1]);const name=line.match(/([^\\/"]+)", line/)?.[1];pythonFile=files.includes(name)?name:""}continue}
   const pyWarn=line.match(/^.+?:(\d+):\s*([\w.]*Warning:\s*.+)$/);
   if(pyWarn){add(pyWarn[2],Number(pyWarn[1]),"warning");continue}
   if(/^(?:[\w.]*Warning):\s*/.test(line)){add(line,pythonLine,"warning");continue}
   if(/^(?:[\w.]+(?:Error|Exception)|SyntaxError|Error):\s*/.test(line)&&!/^error: can't find main/i.test(line)||lang==="py"&&/^(?:\w+Error|KeyboardInterrupt)$/.test(line)){add(line,pythonLine);continue}
   const generic=line.match(/^(?:[\w./\\-]+:\s*)?warning:\s*(.+)$/i);
   if(generic){add(generic[1],0,"warning");continue}
   if(/^Note:\s*/.test(line)&&/deprecated|unchecked|unsafe operations/i.test(line)){add(line,0,"warning");continue}
   if(/^Exception in thread\b/.test(line)){add(line,place(index));continue}
   if(/^error: can't find main|main\.main|function main is undeclared/.test(line)&&/can't find main|undeclared/.test(line)){add(line);continue}
   if(lang==="go"&&/^fatal error: (?:stack overflow|all goroutines)/.test(line)){add(line,place(index));continue}
   if(/undefined reference to|unresolved external symbol|segmentation fault|access violation/i.test(line))add(line);
  }
  if(failure){
   const jp=explain(failure,lang);
   if(jp)add(failure);
   if(!hints.some(x=>x.severity==="error"))hints.unshift({original:failure,jp:"実行が正常に終了しませんでした。上の実行結果にある最初のエラーを確認しましょう。",line:0,severity:"error"});
  }
  // An unused Go import is often only a result of another mistake.
  const late=x=>/imported and not used$/.test(x.original)?1:0;
  return hints.sort((a,b)=>late(a)-late(b)).slice(0,12);
 }
 const api={explain,runtimeHints};
 if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.KakisuteErrorHelp=api;
})(globalThis);
