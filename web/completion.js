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
const py=table(`print|print(*objects, sep=' ', end='\\n')|値を表示する
input|input(prompt='')|標準入力から1行読む
range|range(start, stop, step=1)|整数の範囲
len|len(obj)|要素数
int|int(x=0, base=10)|整数へ変換
float|float(x=0)|浮動小数点数へ変換
str|str(obj='')|文字列へ変換
list|list(iterable=())|リストを作る
dict|dict(**kwargs)|辞書を作る
set|set(iterable=())|集合を作る
tuple|tuple(iterable=())|タプルを作る
enumerate|enumerate(iterable, start=0)|番号と要素の組
zip|zip(*iterables)|複数の反復可能オブジェクトをまとめる
sorted|sorted(iterable, key=None, reverse=False)|並べ替えたリスト
sum|sum(iterable, start=0)|合計
min|min(iterable, key=None)|最小値
max|max(iterable, key=None)|最大値
abs|abs(x)|絶対値
round|round(number, ndigits=None)|丸める
pow|pow(base, exp, mod=None)|累乗
open|open(file, mode='r', encoding=None)|ファイルを開く
map|map(function, iterable, ...)|関数を適用
filter|filter(function, iterable)|条件で抽出
any|any(iterable)|どれか1つでも真か
all|all(iterable)|全部が真か
reversed|reversed(seq)|逆順
bool|bool(x)|真偽値へ変換
chr|chr(i)|文字番号を文字へ
ord|ord(c)|文字を文字番号へ
divmod|divmod(a, b)|商と余り
isinstance|isinstance(obj, classinfo)|型を判定
type|type(obj)|型を取得
help|help(obj)|ヘルプを表示`);
const c=table(`printf|int printf(const char *format, ...)|書式付き出力|stdio.h
scanf|int scanf(const char *format, ...)|書式付き入力|stdio.h
puts|int puts(const char *s)|文字列と改行を出力|stdio.h
putchar|int putchar(int c)|1文字出力|stdio.h
getchar|int getchar(void)|1文字入力|stdio.h
fgets|char *fgets(char *s, int n, FILE *stream)|1行読み込む|stdio.h
fopen|FILE *fopen(const char *filename, const char *mode)|ファイルを開く|stdio.h
fclose|int fclose(FILE *stream)|ファイルを閉じる|stdio.h
fprintf|int fprintf(FILE *stream, const char *format, ...)|ファイルへ書式付き出力|stdio.h
sprintf|int sprintf(char *s, const char *format, ...)|文字列へ書式付き出力|stdio.h
snprintf|int snprintf(char *s, size_t n, const char *format, ...)|長さを制限して文字列へ出力|stdio.h
sscanf|int sscanf(const char *s, const char *format, ...)|文字列を解析|stdio.h
malloc|void *malloc(size_t size)|メモリ確保|stdlib.h
calloc|void *calloc(size_t n, size_t size)|ゼロ初期化してメモリ確保|stdlib.h
realloc|void *realloc(void *ptr, size_t size)|メモリ再確保|stdlib.h
free|void free(void *ptr)|メモリ解放|stdlib.h
atoi|int atoi(const char *s)|整数へ変換|stdlib.h
strtol|long strtol(const char *s, char **end, int base)|整数へ変換|stdlib.h
rand|int rand(void)|擬似乱数|stdlib.h
srand|void srand(unsigned int seed)|乱数の種|stdlib.h
abs|int abs(int x)|絶対値|stdlib.h
exit|void exit(int status)|プログラムを終了|stdlib.h
strlen|size_t strlen(const char *s)|文字列のバイト数|string.h
strcmp|int strcmp(const char *s1, const char *s2)|文字列比較|string.h
strcpy|char *strcpy(char *dest, const char *src)|文字列コピー|string.h
strcat|char *strcat(char *dest, const char *src)|文字列連結|string.h
memcpy|void *memcpy(void *dest, const void *src, size_t n)|メモリコピー|string.h
memset|void *memset(void *s, int c, size_t n)|メモリを設定|string.h
sqrt|double sqrt(double x)|平方根|math.h
pow|double pow(double x, double y)|累乗|math.h
sin|double sin(double x)|正弦（ラジアン）|math.h
cos|double cos(double x)|余弦（ラジアン）|math.h
tan|double tan(double x)|正接（ラジアン）|math.h
exp|double exp(double x)|指数関数|math.h
log|double log(double x)|自然対数|math.h
log10|double log10(double x)|常用対数|math.h
fabs|double fabs(double x)|絶対値|math.h
floor|double floor(double x)|切り下げ|math.h
ceil|double ceil(double x)|切り上げ|math.h
time|time_t time(time_t *timer)|現在時刻|time.h
clock|clock_t clock(void)|CPU使用時間|time.h
isdigit|int isdigit(int c)|数字を判定|ctype.h
isalpha|int isalpha(int c)|英字を判定|ctype.h`);
const java=table(`String|||java.lang
System|||java.lang
Math|||java.lang
Integer|||java.lang
Double|||java.lang
Scanner|||java.util
ArrayList|||java.util
HashMap|||java.util
Arrays|||java.util
List|||java.util
Map|||java.util
Random|||java.util`,"型");
const members={
 py:{
 math:table(`sqrt|sqrt(x)|平方根
sin|sin(x)|正弦（ラジアン）
cos|cos(x)|余弦（ラジアン）
tan|tan(x)|正接（ラジアン）
atan2|atan2(y, x)|偏角
log|log(x, base=e)|対数
log10|log10(x)|常用対数
exp|exp(x)|指数関数
floor|floor(x)|切り下げ
ceil|ceil(x)|切り上げ
radians|radians(x)|度をラジアンへ
degrees|degrees(x)|ラジアンを度へ
pi||円周率
e||自然対数の底`),
 random:table(`random|random()|0以上1未満の乱数
randint|randint(a, b)|両端を含む整数乱数
choice|choice(seq)|要素を選ぶ
shuffle|shuffle(x)|その場で並べ替え
uniform|uniform(a, b)|一様乱数
sample|sample(population, k)|重ならないようにいくつか選ぶ
choices|choices(population, k=1)|重なってもよいので、いくつか選ぶ
seed|seed(a=None)|乱数の種`),
 datetime:table(`datetime||日付と時刻。datetime.datetime.now() で今
date||日付。datetime.date.today() で今日
timedelta|timedelta(days=0, seconds=0)|時間の長さ`),
 "datetime.datetime":table(`now|now()|今の日時
strptime|strptime(text, format)|文字列から日時を作る`),
 "datetime.date":table(`today|today()|今日の日付`),
 turtle:table(`forward|forward(distance)|前へ進む
backward|backward(distance)|後ろへ下がる
left|left(angle)|左へ回る（度）
right|right(angle)|右へ回る（度）
circle|circle(radius)|円をかく
goto|goto(x, y)|その場所へ動く
color|color(name)|線の色。"red" など
pensize|pensize(width)|線の太さ
penup|penup()|ペンを上げる（線をかかない）
pendown|pendown()|ペンを下ろす（線をかく）
begin_fill|begin_fill()|ここから塗りつぶす
end_fill|end_fill()|ここまでを塗りつぶす
speed|speed(n)|動く速さ。0が最速
hideturtle|hideturtle()|カメを隠す
Turtle|Turtle()|カメを1匹作る
done|done()|最後に書く。窓を開いたままにする`),
 os:table(`getcwd|getcwd()|現在の作業ディレクトリ
listdir|listdir(path='.')|ディレクトリ一覧
mkdir|mkdir(path)|ディレクトリを作る
makedirs|makedirs(name, exist_ok=False)|親も含めて作成
path||パス操作モジュール`),
 "os.path":table(`join|join(path, *paths)|パスを連結
exists|exists(path)|存在を確認
basename|basename(path)|ファイル名
dirname|dirname(path)|親ディレクトリ`),
 sys:table(`argv||コマンドライン引数
exit|exit(status=0)|終了
version||Pythonバージョン
path||モジュール検索パス`),
 json:table(`loads|loads(s)|JSON文字列を解析
dumps|dumps(obj, ensure_ascii=True, indent=None)|JSON文字列を生成
load|load(fp)|JSONファイルを読む
dump|dump(obj, fp)|JSONファイルへ書く`),
 time:table(`sleep|sleep(seconds)|待機
time|time()|UNIX時刻
perf_counter|perf_counter()|経過時間の計測`),
 list:table(`append|append(x)|末尾に追加
extend|extend(iterable)|複数要素を追加
insert|insert(i, x)|指定位置に挿入
pop|pop(index=-1)|要素を取り出す
remove|remove(x)|指定要素を削除
sort|sort(key=None, reverse=False)|その場で並べ替え
reverse|reverse()|順序を反転
count|count(x)|出現回数
index|index(x)|位置
clear|clear()|全要素を削除
copy|copy()|浅いコピー`),
 dict:table(`get|get(key, default=None)|値を取得
keys|keys()|キー一覧
values|values()|値一覧
items|items()|キーと値の組
update|update(other)|更新
pop|pop(key, default)|削除して取得
setdefault|setdefault(key, default=None)|既定値の登録
clear|clear()|全要素を削除`),
 str:table(`split|split(sep=None, maxsplit=-1)|分割
join|join(iterable)|文字列を連結
replace|replace(old, new, count=-1)|置換
strip|strip(chars=None)|両端の文字を除く
find|find(sub, start=0, end=None)|部分文字列を検索
startswith|startswith(prefix)|先頭一致
endswith|endswith(suffix)|末尾一致
lower|lower()|小文字へ
upper|upper()|大文字へ
format|format(*args, **kwargs)|書式化
count|count(sub)|いくつ含まれるか
isdigit|isdigit()|数字だけか
isalpha|isalpha()|文字だけか
title|title()|単語の先頭を大文字へ
zfill|zfill(width)|左を0で埋める
center|center(width)|中央にそろえる`),
 set:table(`add|add(x)|追加する
remove|remove(x)|削除する
discard|discard(x)|あれば削除する
union|union(other)|両方を合わせた集合
intersection|intersection(other)|両方にあるもの`),
 File:table(`read|read()|全部読む
readline|readline()|1行読む
readlines|readlines()|全部の行をリストで読む
write|write(text)|書く
close|close()|閉じる`)
 },
 java:{
 System:table(`out||標準出力
err||標準エラー出力
in||標準入力
currentTimeMillis|currentTimeMillis()|現在時刻（ミリ秒）
nanoTime|nanoTime()|時間計測
exit|exit(int status)|終了`),
 "System.out":table(`println|println(Object x)|値と改行を出力
print|print(Object x)|値を出力
printf|printf(String format, Object... args)|書式付き出力`),
 Math:table(`sqrt|sqrt(double a)|平方根
pow|pow(double a, double b)|累乗
sin|sin(double a)|正弦
cos|cos(double a)|余弦
tan|tan(double a)|正接
abs|abs(double a)|絶対値
max|max(double a, double b)|最大値
min|min(double a, double b)|最小値
random|random()|0以上1未満の乱数
PI||円周率
E||自然対数の底`),
 String:table(`length|length()|UTF-16コード単位数
charAt|charAt(int index)|指定位置の文字
substring|substring(int beginIndex, int endIndex)|部分文字列
equals|equals(Object other)|内容を比較
split|split(String regex)|分割
replace|replace(CharSequence target, CharSequence replacement)|置換
contains|contains(CharSequence s)|部分文字列を含むか
trim|trim()|両端の空白を除く
toUpperCase|toUpperCase()|大文字へ
toLowerCase|toLowerCase()|小文字へ`),
 Scanner:table(`nextInt|nextInt()|整数入力
nextDouble|nextDouble()|実数入力
nextLine|nextLine()|1行入力
next|next()|次のトークン
hasNext|hasNext()|次の入力があるか
close|close()|閉じる`),
 ArrayList:table(`add|add(E e)|要素追加
get|get(int index)|要素取得
set|set(int index, E element)|要素更新
remove|remove(int index)|要素削除
size|size()|要素数
clear|clear()|全削除
contains|contains(Object o)|要素が含まれるか`),
 Integer:table(`parseInt|parseInt(String s)|整数へ変換
toString|toString(int i)|文字列へ変換`),
 Double:table(`parseDouble|parseDouble(String s)|実数へ変換`),
 Arrays:table(`sort|sort(int[] a)|配列をソート
toString|toString(int[] a)|配列の文字列表現`)
 }};
members.py.Turtle=members.py.turtle.filter(x=>x.name!=="Turtle"&&x.name!=="done");
members.java["System.err"]=members.java["System.out"];
members.java.List=members.java.ArrayList;
const goMembers={"fmt":[{"name":"Println","signature":"Println(a ...any) (n int, err error)","description":"値を表示し改行する","detail":"fmt","kind":"関数","call":true},{"name":"Print","signature":"Print(a ...any) (n int, err error)","description":"値を表示する","detail":"fmt","kind":"関数","call":true},{"name":"Printf","signature":"Printf(format string, a ...any) (n int, err error)","description":"書式付き出力","detail":"fmt","kind":"関数","call":true},{"name":"Sprintf","signature":"Sprintf(format string, a ...any) string","description":"書式付き文字列を作る","detail":"fmt","kind":"関数","call":true},{"name":"Scan","signature":"Scan(a ...any) (n int, err error)","description":"標準入力から値を読み取る","detail":"fmt","kind":"関数","call":true},{"name":"Scanln","signature":"Scanln(a ...any) (n int, err error)","description":"標準入力から値を読み取る","detail":"fmt","kind":"関数","call":true},{"name":"Scanf","signature":"Scanf(format string, a ...any) (n int, err error)","description":"書式に従って入力する","detail":"fmt","kind":"関数","call":true},{"name":"Errorf","signature":"Errorf(format string, a ...any) error","description":"エラー値を作る","detail":"fmt","kind":"関数","call":true}],"math":[{"name":"Sqrt","signature":"Sqrt(x float64) float64","description":"平方根","detail":"math","kind":"関数","call":true},{"name":"Pow","signature":"Pow(x, y float64) float64","description":"累乗","detail":"math","kind":"関数","call":true},{"name":"Sin","signature":"Sin(x float64) float64","description":"正弦（ラジアン）","detail":"math","kind":"関数","call":true},{"name":"Cos","signature":"Cos(x float64) float64","description":"余弦（ラジアン）","detail":"math","kind":"関数","call":true},{"name":"Tan","signature":"Tan(x float64) float64","description":"正接","detail":"math","kind":"関数","call":true},{"name":"Abs","signature":"Abs(x float64) float64","description":"絶対値","detail":"math","kind":"関数","call":true},{"name":"Floor","signature":"Floor(x float64) float64","description":"切り下げ","detail":"math","kind":"関数","call":true},{"name":"Ceil","signature":"Ceil(x float64) float64","description":"切り上げ","detail":"math","kind":"関数","call":true},{"name":"Round","signature":"Round(x float64) float64","description":"丸める","detail":"math","kind":"関数","call":true},{"name":"Log","signature":"Log(x float64) float64","description":"自然対数","detail":"math","kind":"関数","call":true},{"name":"Exp","signature":"Exp(x float64) float64","description":"指数関数","detail":"math","kind":"関数","call":true},{"name":"Pi","signature":"","description":"円周率","detail":"math","kind":"定数","call":false},{"name":"E","signature":"","description":"自然対数の底","detail":"math","kind":"定数","call":false}],"strings":[{"name":"Split","signature":"Split(s, sep string) []string","description":"文字列を分割","detail":"strings","kind":"関数","call":true},{"name":"Join","signature":"Join(elems []string, sep string) string","description":"文字列を連結","detail":"strings","kind":"関数","call":true},{"name":"Contains","signature":"Contains(s, substr string) bool","description":"部分文字列を含むか","detail":"strings","kind":"関数","call":true},{"name":"ReplaceAll","signature":"ReplaceAll(s, old, new string) string","description":"すべて置換","detail":"strings","kind":"関数","call":true},{"name":"TrimSpace","signature":"TrimSpace(s string) string","description":"前後の空白を除く","detail":"strings","kind":"関数","call":true},{"name":"ToUpper","signature":"ToUpper(s string) string","description":"大文字に変換","detail":"strings","kind":"関数","call":true},{"name":"ToLower","signature":"ToLower(s string) string","description":"小文字に変換","detail":"strings","kind":"関数","call":true},{"name":"HasPrefix","signature":"HasPrefix(s, prefix string) bool","description":"先頭一致","detail":"strings","kind":"関数","call":true},{"name":"Repeat","signature":"Repeat(s string, count int) string","description":"文字列を繰り返す","detail":"strings","kind":"関数","call":true},{"name":"Fields","signature":"Fields(s string) []string","description":"空白で分割","detail":"strings","kind":"関数","call":true}],"strconv":[{"name":"Atoi","signature":"Atoi(s string) (int, error)","description":"文字列を整数へ変換","detail":"strconv","kind":"関数","call":true},{"name":"Itoa","signature":"Itoa(i int) string","description":"整数を文字列へ変換","detail":"strconv","kind":"関数","call":true},{"name":"ParseFloat","signature":"ParseFloat(s string, bitSize int) (float64, error)","description":"文字列を実数へ変換","detail":"strconv","kind":"関数","call":true},{"name":"ParseInt","signature":"ParseInt(s string, base, bitSize int) (int64, error)","description":"文字列を整数へ変換","detail":"strconv","kind":"関数","call":true},{"name":"FormatFloat","signature":"FormatFloat(f float64, fmt byte, prec, bitSize int) string","description":"実数を文字列へ変換","detail":"strconv","kind":"関数","call":true}],"os":[{"name":"Args","signature":"","description":"コマンドライン引数","detail":"os","kind":"定数","call":false},{"name":"Stdin","signature":"","description":"標準入力","detail":"os","kind":"定数","call":false},{"name":"Stdout","signature":"","description":"標準出力","detail":"os","kind":"定数","call":false},{"name":"ReadFile","signature":"ReadFile(name string) ([]byte, error)","description":"ファイルを読む","detail":"os","kind":"関数","call":true},{"name":"WriteFile","signature":"WriteFile(name string, data []byte, perm FileMode) error","description":"ファイルへ書く","detail":"os","kind":"関数","call":true},{"name":"Open","signature":"Open(name string) (*File, error)","description":"ファイルを開く","detail":"os","kind":"関数","call":true},{"name":"Exit","signature":"Exit(code int)","description":"終了する","detail":"os","kind":"関数","call":true},{"name":"Getenv","signature":"Getenv(key string) string","description":"環境変数を読む","detail":"os","kind":"関数","call":true}],"time":[{"name":"Now","signature":"Now() Time","description":"現在時刻","detail":"time","kind":"関数","call":true},{"name":"Sleep","signature":"Sleep(d Duration)","description":"指定時間待つ","detail":"time","kind":"関数","call":true},{"name":"Since","signature":"Since(t Time) Duration","description":"経過時間","detail":"time","kind":"関数","call":true},{"name":"Second","signature":"","description":"1秒","detail":"time","kind":"定数","call":false},{"name":"Millisecond","signature":"","description":"1ミリ秒","detail":"time","kind":"定数","call":false},{"name":"Minute","signature":"","description":"1分","detail":"time","kind":"定数","call":false}],"rand":[{"name":"Intn","signature":"Intn(n int) int","description":"0以上n未満の整数乱数","detail":"math/rand","kind":"関数","call":true},{"name":"Float64","signature":"Float64() float64","description":"0以上1未満の実数乱数","detail":"math/rand","kind":"関数","call":true},{"name":"Shuffle","signature":"Shuffle(n int, swap func(i, j int))","description":"順序をランダム化","detail":"math/rand","kind":"関数","call":true}],"sort":[{"name":"Ints","signature":"Ints(x []int)","description":"整数スライスを昇順に並べ替える","detail":"sort","kind":"関数","call":true},{"name":"Strings","signature":"Strings(x []string)","description":"文字列を並べ替える","detail":"sort","kind":"関数","call":true},{"name":"Slice","signature":"Slice(x any, less func(i, j int) bool)","description":"指定条件で並べ替える","detail":"sort","kind":"関数","call":true}],"bufio":[{"name":"NewScanner","signature":"NewScanner(r io.Reader) *Scanner","description":"入力を行などに分けて読む","detail":"bufio","kind":"関数","call":true},{"name":"NewReader","signature":"NewReader(rd io.Reader) *Reader","description":"バッファ付き入力を作る","detail":"bufio","kind":"関数","call":true},{"name":"NewWriter","signature":"NewWriter(w io.Writer) *Writer","description":"バッファ付き出力を作る","detail":"bufio","kind":"関数","call":true}],"errors":[{"name":"New","signature":"New(text string) error","description":"エラーを作る","detail":"errors","kind":"関数","call":true},{"name":"Is","signature":"Is(err, target error) bool","description":"エラーが一致するか","detail":"errors","kind":"関数","call":true}],"json":[{"name":"Marshal","signature":"Marshal(v any) ([]byte, error)","description":"JSONへ変換","detail":"encoding/json","kind":"関数","call":true},{"name":"Unmarshal","signature":"Unmarshal(data []byte, v any) error","description":"JSONを読み取る","detail":"encoding/json","kind":"関数","call":true}],"utf8":[{"name":"RuneCountInString","signature":"RuneCountInString(s string) int","description":"文字（ルーン）の数を数える","detail":"unicode/utf8","kind":"関数","call":true},{"name":"ValidString","signature":"ValidString(s string) bool","description":"UTF-8として正しいか","detail":"unicode/utf8","kind":"関数","call":true}]};
const goBuiltins=[{"name":"len","signature":"len(v) int","description":"長さ・要素数","kind":"組み込み関数","call":true},{"name":"cap","signature":"cap(v) int","description":"容量","kind":"組み込み関数","call":true},{"name":"append","signature":"append(slice, elems...)","description":"スライスに要素を追加","kind":"組み込み関数","call":true},{"name":"make","signature":"make(T, size) T","description":"スライス・マップ・チャネルを作る","kind":"組み込み関数","call":true},{"name":"new","signature":"new(T) *T","description":"値を確保しポインタを返す","kind":"組み込み関数","call":true},{"name":"copy","signature":"copy(dst, src) int","description":"スライスの要素をコピー","kind":"組み込み関数","call":true},{"name":"delete","signature":"delete(m, key)","description":"マップから削除","kind":"組み込み関数","call":true},{"name":"clear","signature":"clear(t)","description":"マップやスライスの要素を消去","kind":"組み込み関数","call":true},{"name":"close","signature":"close(ch)","description":"チャネルを閉じる","kind":"組み込み関数","call":true},{"name":"panic","signature":"panic(v any)","description":"異常終了を開始","kind":"組み込み関数","call":true},{"name":"recover","signature":"recover() any","description":"panicから回復","kind":"組み込み関数","call":true},{"name":"min","signature":"min(x, y, ...)","description":"最小値","kind":"組み込み関数","call":true},{"name":"max","signature":"max(x, y, ...)","description":"最大値","kind":"組み込み関数","call":true},{"name":"print","signature":"print(args...)","description":"簡易出力","kind":"組み込み関数","call":true},{"name":"println","signature":"println(args...)","description":"簡易出力と改行","kind":"組み込み関数","call":true}];
members.go=goMembers;
members.uno={...smart.modules,...smart.constants};
const goPaths={"fmt":"fmt","math":"math","strings":"strings","strconv":"strconv","os":"os","time":"time","rand":"math/rand","sort":"sort","bufio":"bufio","errors":"errors","json":"encoding/json","utf8":"unicode/utf8"};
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
const pyResults={input:"str",str:"str",list:"list",dict:"dict",set:"set",sorted:"list",open:"File",split:"list",readlines:"list",read:"str",readline:"str",replace:"str",strip:"str",upper:"str",lower:"str",join:"str",keys:"list",values:"list",listdir:"list",sample:"list",choices:"list",Turtle:"Turtle"};
function typeMembers(lang,code,type){return classRows(lang,code,type)??(lang==="uno"?smart.types:members[lang])[type]??[]}
// The kind of value a name holds, from its last assignment. Never runs code.
function typeOfName(lang,code,name,depth=0){
 if(depth>4)return "";
 if(name==="self")return [...code.matchAll(/^class\s+([\p{L}_][\p{L}\p{N}_]*)/gmu)].at(-1)?.[1]??"";
 let found="";
 const file=lang==="py"&&code.match(new RegExp("\\bwith\\s+open\\(.*\\)\\s+as\\s+"+escapeRE(name)+"\\b"));
 if(file)found="File";
 for(const m of code.matchAll(new RegExp("(?:^|[\\n:;])[ \\t]*"+escapeRE(name)+"[ \\t]*=(?!=)[ \\t]*([^\\n]*)","gu")))found=typeOf(lang,code,m[1].trim(),depth+1)||found;
 return found;
}
function typeOf(lang,code,expr,depth=0){
 const method=expr.match(/["'\])]\.(\w+)\([^()]*\)\s*(?:#.*)?$/)?.[1],made=lang==="uno"?smart.results:pyResults;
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
function resolve(lang,chain,code){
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
 }else if(lang==="java"){
  for(const m of code.matchAll(/\b(String|Scanner|ArrayList|List)\s*(?:<[^>]+>)?\s+([\p{L}_$][\p{L}\p{N}_$]*)/gu))if(m[2]===first&&!tail)return all[m[1]];
 }
 return [];
}
const moduleNames=lang=>Object.keys(lang==="uno"?smart.modules:members.py).filter(x=>!x.includes(".")&&!["list","dict","str","set","File","Turtle"].includes(x));
let globalCache=null;
function globals(lang,code,keywords){
 const key=(keywords||[]).join(" ");
 if(globalCache?.lang===lang&&globalCache.code===code&&globalCache.key===key)return globalCache.rows;
 const result=new Map();
 for(const name of keywords||[])result.set(name,{name,kind:"キーワード",signature:""});
 for(const row of (lang==="uno"?smart.builtins:isPython(lang)?py:lang==="c"?c:lang==="go"?goBuiltins:java))result.set(row.name,row);
 if(isPython(lang)){
  for(const name of moduleNames(lang))if(!result.has(name))result.set(name,{name,kind:"モジュール",description:lang==="uno"?smart.moduleHelp[name]:""});
  for(const m of code.matchAll(/^\s*from\s+([\w.]+)\s+import\s+([^\n#]+)/gm))for(const part of m[2].split(",")){
   const p=part.trim().replace(/[()]/g,"").split(/\s+as\s+/),item=(Object.hasOwn(members[lang],m[1])?members[lang][m[1]]:[]).find(x=>x.name===p[0]);if(item)result.set(p[1]||p[0],{...item,name:p[1]||p[0]});
  }
 }
 if(lang==="go"){
  for(const [name,path] of Object.entries(goPaths))result.set(name,{name,kind:"パッケージ",detail:path});
  for(const m of goImports(code))if(m.alias&&!result.has(m.alias))result.set(m.alias,{name:m.alias,kind:"パッケージ",detail:m.path});
 }
 const masked=lex(code,lang).masked;
 if(lang==="go")for(const m of masked.matchAll(/\bfunc\s+([\p{L}_][\p{L}\p{N}_]*)\s*(\([^)\n]*\))\s*([^{\n]*)\{/gu)){
  if(m[1]!=="main")result.set(m[1],{name:m[1],signature:m[1]+m[2]+(m[3].trim()?" "+m[3].trim():""),description:"編集中の関数",kind:"関数",call:true});
 }
 for(const m of masked.matchAll(isPython(lang)?/\bdef\s+([\p{L}_][\p{L}\p{N}_]*)\s*(\([^)\n]*\))/gu:/\b([\p{L}_$][\p{L}\p{N}_$]*)\s*(\([^)\n]*\))\s*\{/gu)){
  if(!["if","for","while","switch","catch","with","main"].includes(m[1])&&!(lang==="go"&&result.get(m[1])?.call))result.set(m[1],{name:m[1],signature:m[1]+m[2],description:"編集中の関数",kind:"関数",call:true});
 }
 if(isPython(lang)){
  for(const m of masked.matchAll(/(?:^|[\n:;])[ \t]*([\p{L}_][\p{L}\p{N}_]*)[ \t]*=(?!=)|\bfor[ \t]+([\p{L}_][\p{L}\p{N}_]*)[ \t]+in\b|^class[ \t]+([\p{L}_][\p{L}\p{N}_]*)/gmu)){
   const name=m[1]||m[2]||m[3];
   if(m[3])result.set(name,{name,signature:name+"()",description:"編集中のクラス",kind:"クラス",call:true});
   else if(!result.get(name)?.call)result.set(name,{name,signature:"",description:"",detail:typeOfName(lang,code,name),kind:"変数",call:false});
  }
  // Not imported yet: choosing one adds the import line.
  for(const [module,name] of smart.autoImports[lang]){
   if(!name){if(!pythonImports(masked).some(x=>!x.name&&x.module===module)){const row=result.get(module);if(row?.kind==="モジュール")result.set(module,{...row,detail:"import "+module,imports:[[module]]})}continue}
   if(result.has(name))continue;
   const item=members[lang][module].find(x=>x.name===name);
   result.set(name,{...item,detail:"from "+module,imports:[[module,name]]});
  }
 }
 for(const m of masked.matchAll(/[\p{L}_$][\p{L}\p{N}_$]*/gu))if(!result.has(m[0]))result.set(m[0],{name:m[0],kind:"識別子"});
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
 if(m=line.match(/^\s*(from|import)\s+(\w*)$/))return {word:m[2],rows:moduleNames(lang).map(name=>({name,signature:"",description:lang==="uno"?smart.moduleHelp[name]:"",kind:"モジュール",insert:name+(m[1]==="from"?" import ":"")}))};
 if(m=line.match(/^\s*from\s+(\w+)\s+(\w*)$/))return Object.hasOwn(members[lang],m[1])&&"import".startsWith(m[2])?{word:m[2],rows:[{name:"import",signature:"",description:"使うものを選ぶ",kind:"キーワード",insert:"import "}]}:null;
 if(m=line.match(/^\s*from\s+([\w.]+)\s+import\s+((?:\w+\s*,\s*)*)(\w*)$/)){
  const used=m[2].split(",").map(x=>x.trim());
  return {word:m[3],rows:(Object.hasOwn(members[lang],m[1])?members[lang][m[1]]:[]).filter(x=>!used.includes(x.name)).map(x=>({...x,insert:x.name}))};
 }
 return null;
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
// C: the lines that begin with #.
const headers=table(`stdio.h||表示と入力（printf、scanf）
stdlib.h||乱数、変換、メモリー（rand、atoi）
string.h||文字列（strlen、strcmp）
math.h||数学（sqrt、pow）
time.h||時刻（time）
ctype.h||文字の種類（isdigit）
stdbool.h||true と false`,"ヘッダ");
// The % marks inside the text of printf and scanf.
const marks=table(`%d||整数（int）
%f||小数（float、double）
%lf||小数（double）。scanf で使う
%s||文字列（char の配列）
%c||1文字（char）
%.2f||小数を、小数点より下2けたで
%3d||整数を、3けたの幅でそろえる
%%||％ の文字そのもの`,"書式");
function cFormat(prefix,caret){
 const m=prefix.slice(prefix.lastIndexOf("\n")+1).match(/\b(?:f|s)?(printf|scanf)\s*\(\s*(?:\w+\s*,\s*)?"(?:[^"\\]|\\.)*?((?<!%)(?:%%)*)(%[\d.l]*)$/);
 if(!m)return null;
 const rows=marks.filter(x=>x.name.startsWith(m[3])&&x.name!==m[3]&&(m[1]==="printf"?x.name!=="%lf":/^%(?:d|f|lf|s|c)$/.test(x.name)));
 return rows.length?{start:caret-m[3].length,end:caret,rows:rows.map(x=>({...x,insert:x.name}))}:null;
}
function cDirective(prefix,code,caret){
 const line=prefix.slice(prefix.lastIndexOf("\n")+1);let m;
 const fit=(word,rows,end)=>{rows=rows.filter(x=>x.name.startsWith(word)&&x.name!==word);return rows.length?{start:caret-word.length,end,rows}:null};
 if(m=line.match(/^\s*#\s*(\w*)$/))return fit(m[1],[...headers.map(x=>({...x,name:"include <"+x.name+">",label:"#include <"+x.name+">",insert:"include <"+x.name+">\n"})),{name:"define",label:"#define",description:"名前に値をつける",signature:"",detail:"",kind:"",call:false,insert:"define «MAX» 100"}],caret);
 if(m=line.match(/^\s*#\s*include\s*<([\w.]*)$/)){const close=code[caret]===">"?1:0;return fit(m[1],headers.map(x=>({...x,insert:x.name+">"})),caret+close)}
 return null;
}
function complete(lang,code,caret,keywords=[],force=false){
 const prefix=code.slice(0,caret),state=lex(prefix,lang);
 // In an f-string the names between { } are code.
 const format=state.inside&&(lang==="py"||lang==="uno"&&smart.parts.formats)&&guide.inFormat(prefix);
 if(state.inside&&!format)return lang==="c"?cFormat(prefix,caret)||cDirective(prefix,code,caret):null;
 if(lang==="c"){const directive=cDirective(prefix,code,caret);if(directive)return directive}
 let start=caret,end=caret;
 while(start>0&&idPart.test(code[start-1]))start--;
 while(end<code.length&&idPart.test(code[end]))end++;
 let word=code.slice(start,caret),pool=null,extra=[];
 const chain=prefix.slice(0,start).match(/([\p{L}_$][\p{L}\p{N}_$]*(?:\.[\p{L}_$][\p{L}\p{N}_$]*)*)\.$/u)?.[1];
 if(format&&!chain){
  const vars=guide.variables(lex(code,lang).masked,code,x=>typeOfName(lang,code,x),caret);
  if(!word)return vars.length?{start,end,passive:true,rows:vars.reverse().slice(0,9).map(x=>({name:x.name,signature:"",description:"変数の中身を入れる",detail:"",kind:"変数",call:false}))}:null;
 }
 else if(isPython(lang)){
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
   const next=guide.next({lang,code,caret,masked:lex(code,lang).masked,smart,typeOfName:x=>typeOfName(lang,code,x),force});
   if(next&&next.word===word){
    if(!word&&(next.specific||force)){
     const more=force?globals(lang,code,keywords).filter(x=>x.name!==word).sort((a,b)=>Number(a.kind==="識別子")-Number(b.kind==="識別子")).slice(0,30):[];
     return {start,end,rows:[...next.rows,...more],passive:true};
    }
    extra=next.rows;
   }
  }
  if(!pool&&/^\s*(?:def|class|for)\s+[\p{L}\p{N}_]*$/u.test(prefix.slice(prefix.lastIndexOf("\n")+1)))return null; // naming something new
 }
 if(!pool){
  if(!chain&&(!word||!idStart.test(word[0]))&&!force)return null;
  if(!chain&&!force&&!word.length)return null;
  pool=chain?resolve(lang,chain,code):globals(lang,code,keywords);
  if(!chain&&word&&/^[ \t]*$/.test(prefix.slice(prefix.lastIndexOf("\n")+1,start)))extra=[...extra,...(smart.snippets[lang]||[])];
 }
 // An input in a condition: the whole comparison.
 if(chain&&pool.some(x=>x.name==="value")&&!pool.some(x=>x.name==="on")&&/^[ \t]*(?:if|elif|while)\b/.test(prefix.slice(prefix.lastIndexOf("\n")+1))&&!code.slice(end).split("\n",1)[0].trim())
  extra=[["0","押されている（PULL_UPのとき）"],["1","押されていない"]].map(([x,text])=>({name:"value() == "+x,signature:"",description:text,detail:"",kind:"つぎの候補",call:false,insert:"value() == "+x+":\n    |",first:true}));
 const next=code.slice(end),usable=x=>force&&!(x.kind==="識別子"&&x.name===word)||x.name!==word||x.insert||x.call&&!/^\s*\(/.test(next);
 const ranked=[],seen=new Set();
 for(const row of [...extra,...pool]){
  const key=(row.label||row.name)+(row.kind==="ひな形"?" ":"");if(seen.has(key))continue;seen.add(key);const rank=match(row,word);if(rank!==null&&usable(row))ranked.push({row,rank});
 }
 if(!ranked.length&&word.length>=3)for(const row of pool)if(row.kind!=="識別子"&&nearly(row.name,word))ranked.push({row,rank:4});
 const order=x=>x.first?0:x.kind==="ひな形"?1:x.kind==="変数"||x.kind==="設定"?2:x.signature?3:4;
 ranked.sort((a,b)=>a.rank-b.rank||Number(a.row.name!==word)-Number(b.row.name!==word)||order(a.row)-order(b.row)||(a.row.first&&b.row.first||chain&&isPython(lang)||a.row.kind==="ひな形"&&b.row.kind==="ひな形"?0:a.row.name.localeCompare(b.row.name)));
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
 // What ready-made C and Go need at the top.
 const top=row.insert!==undefined&&(lang==="c"&&/\b(?:printf|scanf)\(/.test(text)?missingHeader(next,"stdio.h"):lang==="go"&&/\bfmt\./.test(text)?missingGoImport(next,"fmt"):null);
 if(top){
  next=next.slice(0,top.offset)+top.text+next.slice(top.offset);
  if(top.offset<=a){a+=top.text.length;b+=top.text.length}
  added.push(lang==="c"?"stdio.h":"fmt");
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
  const m=pre.slice(0,x.i).match(/([\p{L}_$][\p{L}\p{N}_$]*(?:\.[\p{L}_$][\p{L}\p{N}_$]*)*)\s*$/u);
  if(!m)continue;
  const parts=m[1].split("."),name=parts.pop(),pool=parts.length?resolve(lang,parts.join("."),code):globals(lang,code,keywords);
  const row=pool.find(r=>r.name===name&&r.signature);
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
 const name=masked.slice(a,b),chain=masked.slice(0,a).match(/([\p{L}_$][\p{L}\p{N}_$]*(?:\.[\p{L}_$][\p{L}\p{N}_$]*)*)\.$/u)?.[1];
 const pool=chain?resolve(lang,chain,code):globals(lang,code,keywords);
 const row=pool.find(x=>x.name===name&&x.signature);
 return row?{...row,start:a,end:b}:null;
}
function missingHeader(code,header){
 if(!header||!c.some(x=>x.detail===header))return null;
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
function findMistake(lang,code,line,message){
 const attribute=/unknown (?:object |collection )?attribute|has no attribute/.test(message);
 if(!attribute&&!/unknown name|未定義の名前|not defined|isn't defined|no module named|can't import name|undeclared|^undefined: |cannot find symbol|unknown module/.test(message))return null;
 const text=maskLine(lang,code,line);
 if(attribute){
  for(const m of text.matchAll(/([\p{L}_][\p{L}\p{N}_]*(?:\.[\p{L}_][\p{L}\p{N}_]*)*)\.([\p{L}_][\p{L}\p{N}_]*)/gu)){
   const rows=resolve(lang,m[1],code);
   if(rows.length&&!rows.some(x=>x.name===m[2]))return {name:m[2],guess:closest(rows,m[2]),choices:rows.map(x=>x.name)};
  }
  return null;
 }
 const module=text.match(/^\s*(?:from|import)\s+(\w+)/);
 if(module&&isPython(lang)){const all=moduleNames(lang).map(name=>({name}));return all.some(x=>x.name===module[1])?null:{name:module[1],guess:closest(all,module[1]),choices:all.map(x=>x.name)}}
 const known=globals(lang,code,[]).filter(x=>x.kind!=="識別子"),words=isPython(lang)?new Set("and as break class continue def elif else except False finally for from if import in is None not or pass raise return True try while self lambda global with print range async await assert del nonlocal yield".split(" ")):new Set();
 const parameters=new Set([...lex(code,lang).masked.matchAll(/\bdef\s+\w+\s*\(([^)]*)\)/g)].flatMap(m=>m[1].split(",").map(x=>x.split("=")[0].trim())));
 const quoted=message.match(/['‘’"]([\p{L}_][\p{L}\p{N}_]*)['‘’"]|(?:可能性|undefined): ([\p{L}_][\p{L}\p{N}_]*)/u);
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
const engine={halfWidth:guide.halfWidth,inText,setBoard,maskLine,findMistake,complete,signature,lookup,missingHeader,missingGoImport,missingPythonImport,acceptEdit,newlineEdit,pairEdit};
if(typeof module!=="undefined"&&module.exports)module.exports=engine;else root.KakisuteCompletion=engine;
})(globalThis);
