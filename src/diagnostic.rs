//! Deterministic diagnostic parser; no AI or toolchain guessing.
use regex::Regex;
use std::sync::OnceLock;
use serde::Deserialize;
#[derive(Clone,Copy,Debug,PartialEq,Eq)]
pub enum Severity { Error, Warning }
#[derive(Clone,Debug,PartialEq,Eq)]
pub struct Diagnostic {pub severity:Severity,pub line:usize,pub column:usize,pub original:String,pub help:String}
impl Diagnostic {
    pub fn is_error(&self)->bool{self.severity==Severity::Error}
}
fn patterns()->&'static Vec<(Regex,&'static str)>{
    static RULES:OnceLock<Vec<(Regex,&'static str)>>=OnceLock::new();
    RULES.get_or_init(||[
        (r###"(?i)imported and not used"###,r###"読み込んだパッケージを使っていません。Goでは未使用の import はコンパイルエラーになります。使うか、不要な import を削除しましょう。"###),
        (r###"(?i)declared and not used"###,r###"宣言した変数を使っていません。Goでは関数内の未使用変数はコンパイルエラーになります。値を使うか、不要なら宣言を削除しましょう。"###),
        (r###"(?i)no new variables on left side of :="###,r###"左側に新しい変数がありません。すでに宣言した変数へ代入する場合は := ではなく = を使いましょう。"###),
        (r###"(?i)non-name .* on left side of :=|cannot use .* on left side of :="###,r###"短い変数宣言 := の左側には新しい変数名などが必要です。既存の値への代入なら = を使いましょう。"###),
        (r###"(?i)syntax error: unexpected|expected (?:operand|identifier|statement|declaration|type)"###,r###"Goの文法に合わない記号や名前があります。括弧、カンマ、変数宣言、直前の行を確認しましょう。"###),
        (r###"(?i)cannot use .* as .* (?:value|argument|in)|mismatched types|cannot convert"###,r###"値の型が合っていません。Goでは int と float64 などを混ぜて計算する場合、必要に応じて明示的に型を変換します。"###),
        (r###"(?i)assignment mismatch|too many return values|not enough return values"###,r###"受け取る変数の数と、関数が返す値の数が合っていません。Goでは関数が複数の値を返すことがあります。"###),
        (r###"(?i)redeclared in this block|redeclared in this package"###,r###"同じ範囲で同じ名前を重複して宣言しています。新しい名前を使うか、既存の変数への代入にしましょう。"###),
        (r###"(?i)main is undeclared in the main package|function main is undeclared|not a main package"###,r###"実行するには package main と func main() が必要です。プログラムの開始位置を確認しましょう。"###),
        (r###"(?i)cannot find package|package .* is not in std|no required module provides package"###,r###"指定したパッケージが見つかりません。import のつづりを確認しましょう。書き捨て.appのGo実行は標準ライブラリを対象としています。"###),
        (r###"(?i)index out of range|slice bounds out of range"###,r###"配列やスライスの範囲を超えています。要素番号は0から始まり、最後は len(x)-1 です。"###),
        (r###"(?i)invalid memory address or nil pointer dereference"###,r###"値が入っていないポインタ（nil）を使おうとしています。先に値が設定されているか確認しましょう。"###),
        (r###"(?i)integer divide by zero"###,r###"整数を0で割ることはできません。割る数を確認しましょう。"###),
        (r###"(?i)Printf.*(?:wrong type|format|arg|verb)|fmt\.\w+.*(?:format|directive|arg)"###,r###"fmt.Printf などの書式指定（%d、%f、%s など）と、渡した値の種類や個数が合っているか確認しましょう。"###),
        (r###"(?i)unreachable code"###,r###"この文には処理が到達しない可能性があります。手前の return などを確認しましょう。"###),
        (r###"(?i)panic:"###,r###"Goのプログラムが異常な状態になり停止しました。続く原文にある原因や行番号を確認しましょう。"###),
        (r###"(?i)suggest parentheses around assignment used as truth value|using the result of an assignment as a condition|assignment in conditional expression"###,r###"条件式の中に代入の = が使われています。等しいか比較したいなら == を使います。代入が目的なのか比較が目的なのか確認しましょう。"###),
        (r###"(?i)comparison .* (?:always true|always false)|comparison is always (?:true|false)|tautological comparison|self-comparison always evaluates"###,r###"条件が常に真（true）または偽（false）になる可能性があります。比較する値や変数の型を確認しましょう。"###),
        (r###"(?i)suggest parentheses around .* in operand|operator precedence|parentheses around.*within"###,r###"演算子の優先順位によって、考えていた順番と異なる計算になる可能性があります。先に計算したい部分を括弧で囲みましょう。"###),
        (r###"(?i)misleading-indentation|this .+ clause does not guard|this .+ statement does not guard"###,r###"字下げの見た目と、実際に実行される文のまとまりが異なります。if や for の対象となる文を { } で囲んで確認しましょう。"###),
        (r###"(?i)empty body|empty-body|empty statement after"###,r###"if や for などの直後に空の文があります。余分なセミコロン（;）で処理が終わっていないか確認しましょう。"###),
        (r###"(?i)statement with no effect|expression result unused|left-hand operand of comma expression has no effect"###,r###"この式を計算しても、結果が保存されず使われていません。代入するつもりで == と書いていないかなどを確認しましょう。"###),
        (r###"(?i)conversion from .* to .* may change value|implicit conversion .* (?:loses|changes)|float-conversion|possible lossy conversion|implicit conversion from .* to .* changes value"###,r###"値の型を変える際に、値が変わる可能性があります。例えば実数を int に入れると小数部分が失われます。変換が必要か確認しましょう。"###),
        (r###"(?i)integer overflow|overflow in conversion|constant conversion|out of range for type"###,r###"数値がその型で表せる範囲を超える可能性があります。値の大きさと int、long などの型を確認しましょう。"###),
        (r###"(?i)comparison of integer expressions of different signedness|comparison of integers of different signs|sign-compare"###,r###"負の数を表せる整数と表せない整数を比較しています。負の値がある場合に意図しない比較になることがあるため、型を確認しましょう。"###),
        (r###"(?i)shadows a (?:previous|local|global)|declaration .* shadows|shadowed declaration"###,r###"同じ名前の変数が別の場所で宣言され、元の変数が見えなくなっています。別の名前にするか、どの変数を使うのか確認しましょう。"###),
        (r###"(?i)array subscript .* (?:outside|above|below|out of)|array index .* past the end|array-bounds"###,r###"配列の範囲外にアクセスする可能性があります。要素数が n なら使える添字は 0 から n-1 までです。"###),
        (r###"(?i)format .* (?:expects|specifies)|more .* conversions than data arguments|data argument not used by format string|format-extra-args|format-overflow|format-truncation"###,r###"printf や scanf の %d、%f、%s などと、引数の型・個数・文字列の長さを確認しましょう。"###),
        (r###"(?i)may be used uninitialized|might not have been initialized|possibly unbound"###,r###"変数に値を入れる前に使う経路がある可能性があります。if のどちらの分岐でも値が設定されるか確認しましょう。"###),
        (r###"(?i)unreachable code|unreachable statement|code will never be executed"###,r###"この文まで処理が到達しない可能性があります。手前に return、break などがないか、条件式が正しいか確認しましょう。"###),
        (r###"(?i)implicit fallthrough|fall through|fallthrough"###,r###"switch の case から次の case へ続けて処理される可能性があります。ここで処理を終えるなら break が必要です。"###),
        (r###"(?i)deprecated|deprecationwarning"###,r###"この機能は非推奨（今後の利用が勧められていない機能）です。現在は使えても将来使えなくなる場合があります。代わりの機能がないか確認しましょう。"###),
        (r###"(?i)unchecked (?:conversion|cast|call|operation)|rawtypes|raw type"###,r###"Javaのコレクションなどで、要素の型が十分に指定されていません。例えば ArrayList<String> のように扱う値の型を明示しましょう。"###),
        (r###"(?i)invalid escape sequence|unrecognized escape sequence|unknown escape sequence"###,r###"文字列のバックスラッシュ（\）の後が正しい特殊表記になっていません。改行は \n、バックスラッシュ自体は \\ と書きます。"###),
        (r###"(?i)['‘’"]is['‘’"] with a literal|['‘’"]is not['‘’"] with a literal|did you mean ['‘’"]==['‘’"]"###,r###"Pythonで値が等しいか比較したいときは通常 == を使います。is は同じオブジェクトかを調べるためのものです。"###),
        (r###"(?i)list indices must be integers or slices|tuple indices must be integers or slices"###,r###"リストやタプルの要素番号には整数などが必要です。カンマや角括弧の位置も確認しましょう。"###),
        (r###"(?i)object is not callable; perhaps you missed a comma|perhaps you missed a comma"###,r###"括弧で囲んだ値の間にカンマ（,）が抜けている可能性があります。要素や引数の区切りを確認しましょう。"###),
        (r###"(?i)unused import|imported but unused"###,r###"読み込んだモジュールやクラスが使われていません。不要であれば import 文を削除できます。"###),
        (r###"(?i)resource leak|resourcewarning|unclosed file"###,r###"開いたファイルなどが閉じられていない可能性があります。使い終わったら閉じる処理があるか確認しましょう。"###),
        (r###"(?i)cannot find symbol"###,r###"変数、関数（メソッド）、または型の名前が見つかりません。つづり・大文字小文字・宣言・import を確認しましょう。"###),
        (r###"(?i)cannot access local variable|local variable .+ referenced before assignment|UnboundLocalError"###,r###"関数の中で、まだ値が入っていない変数を使っています。値を代入してから使いましょう。"###),
        (r###"(?i)variable .+ might not have been initialized|uninitialized|used uninitialized"###,r###"変数に最初の値を入れていない可能性があります。値を代入してから使っているか確認しましょう。"###),
        (r###"(?i)expected ['‘’"]\;['‘’"]|['‘’"]\;['‘’"] expected"###,r###"文の終わりにセミコロン（;）が必要です。指摘された行だけでなく、その一つ前の行末も確認しましょう。"###),
        (r###"(?i)expected ['‘’"]\:['‘’"]|['‘’"]\:['‘’"] expected"###,r###"コロン（:）が必要です。if、for、while、def などの行末を確認しましょう。"###),
        (r###"(?i)expected ['‘’"]\)['‘’"]|['‘’"]\)['‘’"] expected|['‘’"]\(['‘’"] was never closed"###,r###"丸括弧 ( ) の対応が合っていません。開いた括弧を閉じているか、括弧の中の書き方も確認しましょう。"###),
        (r###"(?i)expected ['‘’"]\]['‘’"]|['‘’"]\]['‘’"] expected|['‘’"]\[['‘’"] was never closed"###,r###"角括弧 [ ] の対応が合っていません。開いた括弧に対応する ] があるか確認しましょう。"###),
        (r###"(?i)expected ['‘’"]\}['‘’"]|['‘’"]\}['‘’"] expected|['‘’"]\{['‘’"] was never closed|reached end of file while parsing|expected declaration or statement at end of input"###,r###"ブロックや括弧が閉じられていない可能性があります。特に { と } の組を確認しましょう。"###),
        (r###"(?i)closing parenthesis .+ does not match opening parenthesis|mismatched input"###,r###"開いた括弧と閉じた括弧の種類が合っていない可能性があります。( )、[ ]、{ } を確認しましょう。"###),
        (r###"(?i)unterminated string|unterminated triple-quoted|EOL while scanning string literal|missing terminating .*character|unclosed string literal|unclosed character literal"###,r###"文字列や文字を囲む引用符（" または '）が閉じていない可能性があります。左右の引用符と、文字列途中の引用符を確認しましょう。"###),
        (r###"(?i)expected an indented block"###,r###"次の行の字下げ（インデント）が必要です。if、for、def などの下に、通常は半角スペース4個分の字下げをしてください。"###),
        (r###"(?i)unexpected indent|unindent does not match|inconsistent use of tabs and spaces|IndentationError|TabError"###,r###"字下げ（インデント）が合っていません。同じまとまりの文は同じ深さにし、タブとスペースの混在にも注意しましょう。"###),
        (r###"(?i)invalid syntax|illegal start of expression|not a statement|expected expression|expected primary-expression"###,r###"この場所の書き方が言語の文法に合っていません。記号の抜け、括弧、引用符、直前の行を確認しましょう。"###),
        (r###"(?i)invalid character|illegal character|stray .* in program"###,r###"ここには使えない文字がある可能性があります。全角の空白・括弧・記号が混ざっていないか確認しましょう。"###),
        (r###"(?i)assignment to expression with array type|assignment to expression with non-lvalue|lvalue required"###,r###"代入の左側に値を入れられる変数などが必要です。= の左側を確認しましょう。"###),
        (r###"(?i)incompatible types|incompatible pointer type|invalid operands|bad operand types|cannot be converted to|unsupported operand type"###,r###"値の種類（型）が合っていません。整数、実数、文字列などを混ぜていないか、演算や代入の前後を確認しましょう。"###),
        (r###"(?i)can only concatenate|must be str, not|can't multiply sequence"###,r###"文字列と数値など、異なる型をそのまま計算・連結しています。数値にするか文字列にするか考えて変換しましょう。"###),
        (r###"(?i)too (?:few|many) arguments|missing .*required positional argument|takes .* positional arguments|actual and formal argument lists differ|no suitable method|method .* cannot be applied"###,r###"関数に渡す値（引数）の数や種類が合っていません。関数の説明にある括弧の中と、呼び出しの内容を比べましょう。"###),
        (r###"(?i)implicit declaration of function|call to undeclared function"###,r###"関数の宣言が見つかりません。関数名と、必要な #include があるか確認しましょう。"###),
        (r###"(?i)conflicting types|redefinition of|already defined"###,r###"同じ名前の宣言が重複しているか、前に宣言した型と一致していません。名前と型を確認しましょう。"###),
        (r###"(?i)format .* expects argument of type|format specifies type|format .* expects a matching|too many arguments for format"###,r###"printf や scanf の書式指定（%d、%f、%s など）と、渡した値の種類・個数が合っていない可能性があります。"###),
        (r###"(?i)no such file or directory|file not found"###,r###"指定されたファイルが見つかりません。ファイル名・保存場所・#include の名前などを確認しましょう。"###),
        (r###"(?i)undefined reference to|unresolved external symbol"###,r###"関数や変数の実体を実行ファイルに結び付けられません。名前のつづり、定義の有無、必要なライブラリを確認しましょう。"###),
        (r###"(?i)unused (?:variable|parameter|function|value)|set but not used"###,r###"宣言した変数や引数などが使われていません。必要なら使い、不要なら削除できます。これは通常、実行できないエラーではなく警告です。"###),
        (r###"(?i)control reaches end of non-void function|missing return statement|return type defaults"###,r###"値を返す関数に return 文がない可能性があります。戻り値の型と、すべての分岐で値を返しているか確認しましょう。"###),
        (r###"(?i)division by zero|divide by zero|ZeroDivisionError|ArithmeticException: \/ by zero"###,r###"0で割ることはできません。割る数が0になっていないか確認しましょう。"###),
        (r###"(?i)list index out of range|tuple index out of range|string index out of range|IndexError|ArrayIndexOutOfBoundsException|StringIndexOutOfBoundsException"###,r###"配列・リスト・文字列の範囲外を指定しています。番号は通常0から始まり、要素数が5なら最後は4です。"###),
        (r###"(?i)KeyError"###,r###"辞書に存在しないキーを使っています。キーのつづりと登録した内容を確認しましょう。"###),
        (r###"(?i)invalid literal for int|could not convert string to float|NumberFormatException"###,r###"入力した文字列を数値に変換できません。数字以外の文字や空の入力が混ざっていないか確認しましょう。"###),
        (r###"(?i)ModuleNotFoundError|No module named|package .+ does not exist|ImportError"###,r###"利用しようとしたモジュールやパッケージを読み込めません。名前、import 文、インストール状況を確認しましょう。"###),
        (r###"(?i)AttributeError|has no attribute"###,r###"その値には指定した名前の機能や属性がありません。値の型と、ドットの後の名前を確認しましょう。"###),
        (r###"(?i)object is not callable|called object .* is not a function"###,r###"関数ではない値に括弧を付けて呼び出しています。関数名と変数名を取り違えていないか確認しましょう。"###),
        (r###"(?i)object is not subscriptable|array required"###,r###"角括弧 [ ] で要素を取り出せない種類の値です。配列やリスト、文字列かどうか確認しましょう。"###),
        (r###"(?i)NullPointerException|NoneType"###,r###"値が存在しない状態（null または None）で、その値の機能を使おうとしている可能性があります。先に値が入っているか確認しましょう。"###),
        (r###"(?i)EOFError|NoSuchElementException|InputMismatchException"###,r###"入力が足りないか、入力された値の種類が想定と違います。標準入力欄から必要な値を送信したか確認しましょう。"###),
        (r###"(?i)RecursionError|StackOverflowError"###,r###"関数の呼び出しが深くなりすぎました。自分自身を呼び出す関数なら、終了条件が正しいか確認しましょう。"###),
        (r###"(?i)FileNotFoundError"###,r###"開こうとしたファイルがありません。ファイル名と保存場所を確認しましょう。"###),
        (r###"(?i)PermissionError|permission denied|AccessDeniedException"###,r###"ファイルなどにアクセスする権限がありません。保存場所やアクセス権を確認しましょう。"###),
        (r###"(?i)public class .* should be declared in a file named|class .* is public, should be declared"###,r###"Javaでは public class の名前とファイル名を一致させる必要があります。クラス名を確認しましょう。"###),
        (r###"(?i)non-static .* cannot be referenced from a static context"###,r###"static の付いた場所から、そのまま使えない変数やメソッドを呼んでいます。main と宣言の static の有無を確認しましょう。"###),
        (r###"(?i)segmentation fault|access violation|0xc0000005"###,r###"メモリの使ってはいけない場所にアクセスした可能性があります。配列の番号、ポインタ、初期化を確認しましょう。"###),
        (r###"(?i)SyntaxError"###,r###"プログラムの文法に誤りがあります。指摘された場所と、その直前の行の記号を確認しましょう。"###),
        (r###"(?i)TypeError"###,r###"値の種類（型）や関数の使い方が合っていません。渡している値を確認しましょう。"###),
        (r###"(?i)ValueError"###,r###"値の種類は合っていますが、その内容が処理に適していません。入力した値や変換する文字列を確認しましょう。"###),
        (r###"(?i)exec:.*executable file not found|executable file not found|command not found"###,r###"実行に必要なプログラムが見つかりません。Python、GCC/Clang、Javaなどをインストールし、PATHが設定されているか確認しましょう。"###),
        (r"文字列リテラルが閉じられていません|文字リテラルが閉じられていません|引用符が閉じられていません","文字列や文字を囲む引用符が閉じていません。開いた引用符を閉じ、文字列の途中で改行しないようにしましょう。"),
        (r"シンボルを見つけられません|シンボルが見つかりません|宣言されていません|定義されていません","変数・メソッド・型の名前が見つかりません。名前のつづりや宣言、import を確認しましょう。"),
        (r"';'がありません|';'が必要です|セミコロンが必要","文の末尾にセミコロン（;）が必要です。指摘された行とその前の行を確認しましょう。"),
        (r"型が不適合|互換性のない型|変換できません","値の型が合っていません。代入する値と変数の型を確認しましょう。"),
        (r"式の開始が不正|文ではありません|構文エラー","文法上の誤りです。括弧や記号、直前の行を確認しましょう。"),
        (r"構文解析中にファイルの終わり|ファイルの終わりに達しました","開いた波括弧やブロックが閉じられているか確認しましょう。"),
        (r"初期化されていない|初期化されていない可能性","変数を使う前に値を代入しましょう。"),
        (r"(?i)name [\x27\x22].+?[\x27\x22] is not defined|undeclared|undefined|not defined","名前が定義されていません。宣言とつづりを確認しましょう。"),
    ].into_iter().map(|(pattern,help)|(Regex::new(pattern).expect("valid diagnostic regex"),help)).collect())
}
pub fn explain(original:&str)->String{
    for (pattern,help) in patterns(){if pattern.is_match(original){return (*help).into()}}
    "個別の解説は未登録です。原文と指摘された行を確認してください。".into()
}
fn re(slot:&'static OnceLock<Regex>,pattern:&str)->&'static Regex{slot.get_or_init(||Regex::new(pattern).unwrap())}
fn num(s:Option<regex::Match<'_>>)->usize{s.and_then(|v|v.as_str().parse().ok()).unwrap_or(0)}
#[derive(Deserialize)]
struct PythonItem{line:usize,column:usize,severity:String,message:String}
pub fn python_static(stdout:&str)->Result<Vec<Diagnostic>,serde_json::Error>{
    let items:Vec<PythonItem>=serde_json::from_str(stdout)?;
    Ok(items.into_iter().map(|i|{
        let help=if i.message.starts_with("未定義の名前の可能性: "){
            "この名前は定義されていない可能性があります。つづり、変数への代入、import を確認しましょう。".to_owned()
        }else if i.message.contains("perhaps you meant '=='")||i.message.contains("Maybe you meant '=='"){
            "条件式で = を使っています。比較するときは == を使いましょう。".to_owned()
        }else{explain(&i.message)};
        Diagnostic{severity:if i.severity=="warning"{Severity::Warning}else{Severity::Error},line:i.line,column:i.column,original:i.message,help}
    }).collect())
}
pub fn parse(stderr:&str,info:&str)->Vec<Diagnostic>{
    static COMPILER:OnceLock<Regex>=OnceLock::new();
    static GO:OnceLock<Regex>=OnceLock::new();
    static PY_FRAME:OnceLock<Regex>=OnceLock::new();
    static PY_WARNING:OnceLock<Regex>=OnceLock::new();
    static PY_ERROR:OnceLock<Regex>=OnceLock::new();
    static JAVA_FRAME:OnceLock<Regex>=OnceLock::new();
    static GENERIC:OnceLock<Regex>=OnceLock::new();
    let compiler=re(&COMPILER,r"(?i)^.+?\.(?:java|c|h|cpp|cc|cxx):(\d+):(?:(\d+):)?\s*(fatal error|error|warning|エラー|警告)\s*[:：]\s*(.+)$");
    let go=re(&GO,r"^.+?\.go:(\d+):(?:(\d+):)?\s*(.+)$");
    let py_frame=re(&PY_FRAME,r#"^File ".*", line (\d+)"#);
    let py_warning=re(&PY_WARNING,r"^.+?\.py:(\d+):\s*([\w.]*Warning:\s*.+)$");
    let py_error=re(&PY_ERROR,r"^(?:[\w.]+(?:Error|Exception|Warning)|Error|Exception):(?:\s*.*)?$");
    let java_frame=re(&JAVA_FRAME,r"\((?:[^()]+\.java):(\d+)\)");
    let generic=re(&GENERIC,r"(?i)^(?:[^:]+:\s*)?(fatal error|error|warning|エラー|警告)\s*[:：]\s*(.+)$");
    let mut result:Vec<Diagnostic>=Vec::new();
    let mut py_line=0;
    let mut java_pending:Option<String>=None;
    fn add(result:&mut Vec<Diagnostic>,severity:Severity,line:usize,column:usize,original:&str){
        if result.len()>=40{return}
        let original=original.trim();
        if original.is_empty(){return}
        if result.iter().any(|d|d.severity==severity&&d.line==line&&d.column==column&&d.original==original){return}
        result.push(Diagnostic{severity,line,column,original:original.into(),help:explain(original)});
    }
    for raw in stderr.lines(){
        let line=raw.trim();
        if let Some(m)=compiler.captures(line){
            let severity=if matches!(m[3].to_lowercase().as_str(),"warning"|"警告"){Severity::Warning}else{Severity::Error};
            let message=&m[4];
            if severity==Severity::Warning&&message.contains("unused parameter")&&["'argc'","'argv'","‘argc’","‘argv’"].iter().any(|p|message.contains(p)){continue}
            add(&mut result,severity,num(m.get(1)),num(m.get(2)),message);continue
        }
        if let Some(m)=go.captures(line){add(&mut result,Severity::Error,num(m.get(1)),num(m.get(2)),&m[3]);continue}
        if let Some(m)=py_frame.captures(line){py_line=num(m.get(1));continue}
        if let Some(m)=py_warning.captures(line){add(&mut result,Severity::Warning,num(m.get(1)),0,&m[2]);continue}
        if line.starts_with("Exception in thread "){java_pending=Some(line.into());continue}
        if let Some(m)=java_frame.captures(line){if let Some(message)=java_pending.take(){add(&mut result,Severity::Error,num(m.get(1)),0,&message)}continue}
        if py_error.is_match(line){
            let severity=if line.split(':').next().unwrap_or("").ends_with("Warning"){Severity::Warning}else{Severity::Error};
            add(&mut result,severity,py_line,0,line);continue
        }
        // Java source-file launcher appends a redundant compilation summary.
        if matches!(line,"error: compilation failed"|"エラー: コンパイルが失敗しました")&&result.iter().any(Diagnostic::is_error){continue}
        if let Some(m)=generic.captures(line){let severity=if matches!(m[1].to_lowercase().as_str(),"warning"|"警告"){Severity::Warning}else{Severity::Error};add(&mut result,severity,0,0,&m[2]);continue}
        if line.starts_with("panic:")||line.contains("undefined reference to")||line.contains("unresolved external symbol")||line.contains("segmentation fault"){add(&mut result,Severity::Error,0,0,line);}
    }
    if let Some(message)=java_pending{add(&mut result,Severity::Error,0,0,&message)}
    // A non-zero exit is not evidence of missing tools. Show infrastructure advice only when explicitly reported.
    if !result.iter().any(Diagnostic::is_error){
        if let Some(message)=info.lines().find_map(|s|s.strip_prefix("エラー: ").or_else(||s.strip_prefix("Error: "))){
            let help=if message.ends_with(" の実行ファイルが見つかりません")||message=="Python 3 が見つかりません。PATHを確認してください。"||message=="GCC / Clang が見つかりません"||message=="Python 3 が見つかりません"{"必要な処理系が見つかりません。インストールとPATHを確認してください。"}
            else if message.contains("タイムアウト"){"検査・コンパイルが制限時間内に終わりませんでした。"}
            else if message.contains("引数の引用符"){"コマンドライン引数の引用符の対応を確認してください。"}
            else{"実行が正常に終了しませんでした。実行結果の最初のエラーを確認してください。"};
            result.push(Diagnostic{severity:Severity::Error,line:0,column:0,original:message.into(),help:help.into()});
        }
    }
    result
}
#[cfg(test)]
mod tests{
    use super::*;
    #[test] fn java_japanese_unclosed_string(){
        let s=r#"C:\Users\student\AppData\Local\Temp\.tmpAbc\Main.java:3: エラー: 文字列リテラルが閉じられていません
        System.out.println("Hello
                           ^
C:\Users\student\AppData\Local\Temp\.tmpAbc\Main.java:4: エラー: 文字列リテラルが閉じられていません
");
^
エラー2個
エラー: コンパイルが失敗しました"#;
        let d=parse(s,"エラー: 終了コード: exit code: 1");
        assert_eq!(d.len(),2);assert_eq!(d[0].line,3);assert_eq!(d[1].line,4);
        assert!(d[0].help.contains("引用符"));assert!(!d[0].help.contains("PATH"));
        assert!(d.iter().all(Diagnostic::is_error));
    }
    #[test] fn c_warning_and_error(){
        let d=parse("Kakisute_code.c:4:8: warning: unused variable 'x'\nKakisute_code.c:5:2: error: expected ';' before '}'","エラー: 終了コード: exit status: 1");
        assert_eq!(d.len(),2);assert_eq!(d[0].severity,Severity::Warning);assert_eq!(d[1].column,2);assert!(d[1].help.contains("セミコロン"));
    }
    #[test] fn python_traceback_and_go(){
        let d=parse("Traceback (most recent call last):\n  File \"Kakisute_code.py\", line 4, in <module>\n    print(x)\nNameError: name 'x' is not defined","エラー: 終了コード: 1");
        assert_eq!(d[0].line,4);assert!(d[0].help.contains("定義"));
        let d=parse("Kakisute_code.go:6:2: declared and not used: x","エラー: 終了コード: 1");
        assert_eq!(d[0].line,6);assert!(d[0].help.contains("変数"));
    }
    #[test] fn java_runtime_and_tool_failure(){
        let d=parse("Exception in thread \"main\" java.lang.ArithmeticException: / by zero\n\tat Main.main(Main.java:5)","");
        assert_eq!(d[0].line,5);assert!(d[0].help.contains("0"));
        let d=parse("","エラー: Python 3 が見つかりません");assert!(d[0].help.contains("PATH"));
        let d=parse("","エラー: 終了コード: exit code: 1");assert!(!d[0].help.contains("PATH"));
    }
}
