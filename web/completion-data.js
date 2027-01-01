"use strict";
// What Python, Java and Go offer, in words a beginner can read.
// name|signature|description|type of the result. T, K and V stand for the types
// inside the receiver, as in list<T>. Used by completion-types.js.
(function(root){
const table=(text,kind="関数")=>text.trim().split("\n").map(row=>{
 const [name,signature="",description="",returns=""]=row.split("|");
 return {name,signature,description,detail:"",returns,kind,call:signature.includes("(")};
});
const py={
builtins:table(`print|print(*objects, sep=' ', end='\\n')|画面に表示する|None
input|input(prompt='')|キーボードから入力を1行読む（結果は文字列）|str
range|range(start, stop, step=1)|0から順番の整数。for と一緒に使う|range
len|len(obj)|長さ・個数を調べる|int
int|int(x=0, base=10)|整数に変える。int(input()) で数を入力|int
float|float(x=0)|小数に変える|float
str|str(obj='')|文字列に変える|str
bool|bool(x=False)|True か False に変える|bool
list|list(iterable=())|リストを作る|list
dict|dict(**kwargs)|辞書を作る|dict
set|set(iterable=())|集合（同じものが入らない箱）を作る|set
tuple|tuple(iterable=())|タプル（変えられない並び）を作る|tuple
enumerate|enumerate(iterable, start=0)|番号と要素をいっしょに取り出す
zip|zip(*iterables)|2つのリストを同時に取り出す
sorted|sorted(iterable, key=None, reverse=False)|小さい順に並べた新しいリスト|list
reversed|reversed(seq)|逆の順番で取り出す
sum|sum(iterable, start=0)|合計を求める|int
min|min(iterable, key=None)|いちばん小さい値
max|max(iterable, key=None)|いちばん大きい値
abs|abs(x)|マイナスを取った大きさ（絶対値）|int
round|round(number, ndigits=None)|四捨五入する（ちょうど半分は偶数側）|int
pow|pow(base, exp, mod=None)|何乗かを求める（** と同じ）|int
divmod|divmod(a, b)|割り算の商と余りを同時に求める|tuple<int,int>
open|open(file, mode='r', encoding=None)|ファイルを開く（読む・書く）|file
map|map(function, iterable, ...)|全部の要素に同じ関数を使う
filter|filter(function, iterable)|条件に合うものだけ選ぶ
any|any(iterable)|1つでも True なら True|bool
all|all(iterable)|全部 True なら True|bool
isinstance|isinstance(obj, classinfo)|値の種類を確かめる|bool
type|type(obj)|値の種類を調べる
chr|chr(i)|文字コードから1文字を作る|str
ord|ord(c)|1文字の文字コードを調べる|int
hex|hex(x)|16進数の文字列にする|str
bin|bin(x)|2進数の文字列にする|str
format|format(value, format_spec='')|けた数などを整えた文字列にする|str
super|super()|親クラスの命令を呼ぶ
id|id(obj)|値を区別する番号|int
help|help(obj)|使い方（英語）を表示する
ValueError|ValueError(message)|値が正しくないときのエラー。except でも使う
TypeError|TypeError(message)|種類がちがうときのエラー
IndexError|IndexError(message)|リストの番号がないときのエラー
KeyError|KeyError(key)|辞書のキーがないときのエラー
ZeroDivisionError|ZeroDivisionError(message)|0で割ったときのエラー
FileNotFoundError|FileNotFoundError(message)|ファイルがないときのエラー
Exception|Exception(message)|どんなエラーにも当てはまる|`),
members:{
math:table(`sqrt|sqrt(x)|ルート（平方根）|float
floor|floor(x)|小数を切り捨てる|int
ceil|ceil(x)|小数を切り上げる|int
pow|pow(x, y)|x の y 乗（小数で返す）|float
gcd|gcd(a, b)|最大公約数|int
lcm|lcm(a, b)|最小公倍数|int
factorial|factorial(n)|階乗（5なら 5×4×3×2×1）|int
hypot|hypot(x, y)|直角三角形の斜めの長さ|float
dist|dist(p, q)|2つの点の距離|float
fabs|fabs(x)|マイナスを取った大きさ（絶対値）|float
sin|sin(x)|サイン（角度はラジアン）|float
cos|cos(x)|コサイン（角度はラジアン）|float
tan|tan(x)|タンジェント（角度はラジアン）|float
atan2|atan2(y, x)|向きの角度を求める（ラジアン）|float
radians|radians(x)|度をラジアンに変える|float
degrees|degrees(x)|ラジアンを度に変える|float
log|log(x, base=e)|対数|float
log10|log10(x)|10を底とする対数|float
log2|log2(x)|2を底とする対数|float
exp|exp(x)|e の x 乗|float
pi||円周率 3.14159…|float
e||自然対数の底 2.718…|float
inf||無限大|float`),
random:table(`randint|randint(a, b)|a から b までのランダムな整数（b も出る）|int
choice|choice(seq)|リストから1つランダムに選ぶ|T
choices|choices(population, k=1)|重なりありで k 個選ぶ|list
sample|sample(population, k)|重なりなしで k 個選ぶ|list
shuffle|shuffle(x)|リストをばらばらに混ぜる|None
random|random()|0以上1未満のランダムな小数|float
uniform|uniform(a, b)|a から b までのランダムな小数|float
randrange|randrange(start, stop, step=1)|range の中からランダムに選ぶ|int
seed|seed(a=None)|毎回同じ結果にしたいときの番号|None`),
time:table(`sleep|sleep(seconds)|決めた秒数だけ待つ|None
time|time()|今の時刻（1970年からの秒数）|float
perf_counter|perf_counter()|かかった時間を測るときに使う|float
strftime|strftime(format)|今の日時を文字にする（'%H:%M:%S' など）|str
localtime|localtime()|今の日時を、年・月・日などに分ける`),
datetime:table(`datetime||日付と時刻。datetime.datetime.now() で今|@datetime.datetime
date||日付だけ。datetime.date.today() で今日|@datetime.date
timedelta|timedelta(days=0, hours=0, minutes=0, seconds=0)|「3日」などの時間の長さ|timedelta`),
"datetime.datetime":table(`now|now()|今の日付と時刻|datetime
strptime|strptime(date_string, format)|文字から日時を作る|datetime
fromisoformat|fromisoformat(date_string)|'2026-04-01' などから日時を作る|datetime`),
"datetime.date":table(`today|today()|今日の日付|date
fromisoformat|fromisoformat(date_string)|'2026-04-01' などから日付を作る|date`),
os:table(`getcwd|getcwd()|今のフォルダの場所|str
listdir|listdir(path='.')|フォルダの中の一覧|list<str>
mkdir|mkdir(path)|フォルダを作る|None
makedirs|makedirs(name, exist_ok=False)|とちゅうのフォルダもまとめて作る|None
remove|remove(path)|ファイルを消す（元に戻せない）|None
rename|rename(src, dst)|名前を変える|None
path||ファイルの場所を調べる道具|@os.path`),
"os.path":table(`join|join(path, *paths)|フォルダ名とファイル名をつなぐ|str
exists|exists(path)|ファイルやフォルダがあるか調べる|bool
isfile|isfile(path)|ファイルかどうか|bool
isdir|isdir(path)|フォルダかどうか|bool
basename|basename(path)|ファイル名だけ取り出す|str
dirname|dirname(path)|フォルダの部分だけ取り出す|str
getsize|getsize(path)|ファイルの大きさ（バイト）|int`),
sys:table(`argv||実行するときに渡した値|list<str>
exit|exit(status=0)|プログラムを終わる|None
version||Pythonのバージョン|str
path||import で探す場所|list<str>
setrecursionlimit|setrecursionlimit(limit)|関数が自分を呼べる回数を変える|None`),
json:table(`loads|loads(s)|JSONの文字から辞書やリストを作る|dict
dumps|dumps(obj, ensure_ascii=True, indent=None)|辞書やリストをJSONの文字にする|str
load|load(fp)|JSONファイルを読む|dict
dump|dump(obj, fp, ensure_ascii=True, indent=None)|JSONファイルに書く|None`),
csv:table(`reader|reader(csvfile)|CSVを1行ずつリストで読む|iter<list<str>>
writer|writer(csvfile)|CSVを書く|csvwriter
DictReader|DictReader(csvfile)|CSVを1行ずつ辞書で読む|iter<dict<str,str>>`),
string:table(`ascii_lowercase||a から z まで|str
ascii_uppercase||A から Z まで|str
ascii_letters||英字全部|str
digits||0 から 9 まで|str`),
statistics:table(`mean|mean(data)|平均|float
median|median(data)|中央値（真ん中の値）|float
mode|mode(data)|最頻値（いちばん多い値）|T
stdev|stdev(data)|標準偏差（ちらばり）|float`),
collections:table(`Counter|Counter(iterable)|それぞれ何個あるか数える|Counter
defaultdict|defaultdict(default_factory)|最初の値が決まっている辞書|dict
deque|deque(iterable=())|両はしから出し入れできる並び|deque`),
turtle:table(`forward|forward(distance)|カメを前に進める|None
backward|backward(distance)|カメを後ろに進める|None
right|right(angle)|右に曲がる（度）|None
left|left(angle)|左に曲がる（度）|None
penup|penup()|ペンを上げる（線をかかない）|None
pendown|pendown()|ペンを下ろす（線をかく）|None
goto|goto(x, y)|決めた場所へ動く|None
color|color(name)|線の色を変える（'red' など）|None
circle|circle(radius)|円をかく|None
speed|speed(speed)|動く速さ（1〜10、0は最速）|None
shape|shape(name)|カメの形（'turtle' など）|None
begin_fill|begin_fill()|ぬりつぶしを始める|None
end_fill|end_fill()|ぬりつぶしを終わる|None
done|done()|最後に書く。窓を開いたままにする|None`),
list:table(`append|append(x)|いちばん後ろに1つ足す|None
pop|pop(index=-1)|取り出して消す（何も書かないと最後）|T
remove|remove(x)|同じ値を1つ消す|None
insert|insert(i, x)|i 番目に入れる|None
sort|sort(key=None, reverse=False)|このリストを小さい順に並べ替える|None
reverse|reverse()|このリストを逆の順番にする|None
index|index(x)|何番目にあるか調べる|int
count|count(x)|いくつ入っているか数える|int
extend|extend(iterable)|別のリストを後ろにつなげる|None
clear|clear()|全部消す|None
copy|copy()|同じ中身のリストを作る|list<T>`),
dict:table(`get|get(key, default=None)|値を取り出す。なければ決めた値|V
keys|keys()|キーの一覧|iter<K>
values|values()|値の一覧|iter<V>
items|items()|キーと値をセットで取り出す（for で使う）|iter<tuple<K,V>>
pop|pop(key, default)|取り出して消す|V
update|update(other)|別の辞書の中身を足す|None
setdefault|setdefault(key, default=None)|なければ入れて、その値を返す|V
clear|clear()|全部消す|None
copy|copy()|同じ中身の辞書を作る|dict<K,V>`),
str:table(`split|split(sep=None, maxsplit=-1)|区切りで分けてリストにする|list<str>
strip|strip(chars=None)|前後の空白を消す|str
replace|replace(old, new, count=-1)|文字を置きかえる|str
join|join(iterable)|リストの文字を、この文字でつなぐ|str
upper|upper()|大文字にする|str
lower|lower()|小文字にする|str
find|find(sub, start=0, end=None)|何文字目にあるか調べる（なければ -1）|int
count|count(sub)|いくつあるか数える|int
startswith|startswith(prefix)|この文字で始まるか|bool
endswith|endswith(suffix)|この文字で終わるか|bool
isdigit|isdigit()|全部数字か。int() の前に確かめる|bool
isalpha|isalpha()|全部文字（数字や記号なし）か|bool
isupper|isupper()|大文字か|bool
islower|islower()|小文字か|bool
title|title()|単語の先頭を大文字にする|str
capitalize|capitalize()|最初の1文字を大文字にする|str
center|center(width, fillchar=' ')|決めた幅の真ん中に置く|str
ljust|ljust(width, fillchar=' ')|左によせて幅をそろえる|str
rjust|rjust(width, fillchar=' ')|右によせて幅をそろえる|str
zfill|zfill(width)|前に0を付けてけたをそろえる|str
format|format(*args, **kwargs)|{ } の場所に値を入れる|str
index|index(sub)|何文字目にあるか調べる（なければエラー）|int
splitlines|splitlines()|1行ずつに分ける|list<str>
encode|encode(encoding='utf-8')|バイト列に変える`),
set:table(`add|add(x)|1つ入れる|None
remove|remove(x)|1つ消す（なければエラー）|None
discard|discard(x)|1つ消す（なくてもエラーにならない）|None
union|union(other)|両方を合わせた集合（縦棒と同じ）|set<T>
intersection|intersection(other)|両方にあるものだけの集合（& と同じ）|set<T>
difference|difference(other)|相手にないものだけの集合（- と同じ）|set<T>
clear|clear()|全部消す|None
copy|copy()|同じ中身の集合を作る|set<T>`),
tuple:table(`index|index(x)|何番目にあるか調べる|int
count|count(x)|いくつ入っているか数える|int`),
file:table(`read|read()|全部読む|str
readline|readline()|1行読む|str
readlines|readlines()|全部の行をリストで読む|list<str>
write|write(text)|書きこむ（改行は \\n を付ける）|int
close|close()|閉じる（with を使えば書かなくてよい）|None`),
datetime_:[],
deque:table(`append|append(x)|後ろに足す|None
appendleft|appendleft(x)|前に足す|None
pop|pop()|後ろから取り出す|T
popleft|popleft()|前から取り出す|T
clear|clear()|全部消す|None`),
csvwriter:table(`writerow|writerow(row)|1行書く（リストを渡す）|None
writerows|writerows(rows)|何行もまとめて書く|None`),
float:table(`is_integer|is_integer()|小数点より下が0か|bool`)
},
types:{}
};
delete py.members.datetime_;
// The dates: a type may share its name with a module.
py.types.datetime=table(`year||年|int
month||月|int
day||日|int
hour||時|int
minute||分|int
second||秒|int
strftime|strftime(format)|日時を文字にする（'%Y/%m/%d %H:%M' など）|str
weekday|weekday()|曜日の番号（月曜が0）|int
date|date()|日付だけにする|date`);
py.types.date=py.types.datetime.filter(x=>!["hour","minute","second","date"].includes(x.name));
py.types.timedelta=table(`days||日数|int
seconds||1日に満たない分の秒数|int
total_seconds|total_seconds()|全部を秒で表す|float`);
py.types.Counter=[...table(`most_common|most_common(n=None)|多い順に並べる|list<tuple<K,int>>`),...py.members.dict];
py.moduleHelp={math:"計算（ルート、円周率、三角関数など）",random:"ランダム（さいころ、くじ引き）",time:"待つ、時間を測る",datetime:"日付と時刻",os:"ファイルやフォルダ",sys:"プログラムを終わる、渡した値を読む",json:"JSON形式のデータ",csv:"CSV（表）ファイル",string:"アルファベットなどの文字の集まり",statistics:"平均や中央値などの統計",collections:"数える・出し入れする便利な入れ物",turtle:"カメで絵をかく"};
py.autoImports=[["random","randint"],["random","choice"],["random","shuffle"],["time","sleep"],["math","sqrt"],["math","pi"],["math","floor"],["math","ceil"],["math","gcd"],["collections","Counter"],["collections","deque"],...Object.keys(py.moduleHelp).map(x=>[x])];
py.specs=`d|整数
.2f|小数点より下を2けたにする
>5|右によせて5文字分にする
<5|左によせて5文字分にする
^5|真ん中によせて5文字分にする
03d|前に0を付けて3けたにする
,|3けたごとにカンマを入れる
.1%|パーセントで表す
b|2進数にする
x|16進数にする`.split("\n").map(x=>x.split("|"));

// Java: the row's fourth column is the result type; rows of types name the package.
const java={
types:[
["String","文字列（\"こんにちは\" など）",""],["System","画面への表示や時刻",""],["Math","計算（ルート、ランダムなど）",""],["Integer","整数。文字列を整数に変えるときにも使う",""],["Double","小数。文字列を小数に変えるときにも使う",""],["Long","大きな整数",""],["Boolean","true / false",""],["Character","1文字を調べる",""],["StringBuilder","文字列をつなげて作る",""],["Thread","待つときに Thread.sleep を使う",""],["Object","どんな値も入る型",""],["Exception","エラー全般。catch で使う",""],["RuntimeException","自分でエラーを起こすときに使う",""],["NumberFormatException","数に変えられないときのエラー",""],["ArithmeticException","0で割ったときのエラー",""],["IllegalArgumentException","渡した値が正しくないときのエラー",""],
["Scanner","キーボードから読む","java.util"],["ArrayList","長さを変えられるリスト","java.util"],["List","リスト","java.util"],["HashMap","名前（キー）で値を取り出す表","java.util"],["Map","キーと値の表","java.util"],["HashSet","同じものが入らない箱","java.util"],["Set","同じものが入らない箱","java.util"],["Arrays","配列を並べ替える・表示する","java.util"],["Collections","リストを並べ替える・混ぜる","java.util"],["Random","ランダムな数","java.util"],["ArrayDeque","両はしから出し入れできる並び","java.util"],["InputMismatchException","入力の種類がちがうときのエラー","java.util"],
["LocalDate","日付","java.time"],["LocalDateTime","日付と時刻","java.time"],["LocalTime","時刻","java.time"]
].map(([name,description,pkg])=>({name,signature:"",description,detail:pkg,returns:"",kind:"型",call:false,...(pkg?{java:pkg+"."+name}:{})})),
// Typed inside ( ) after new.
makers:{Scanner:"Scanner(System.in)|",ArrayList:"ArrayList<>()|",HashMap:"HashMap<>()|",HashSet:"HashSet<>()|",ArrayDeque:"ArrayDeque<>()|",Random:"Random()|",StringBuilder:"StringBuilder()|"},
statics:{
System:table(`out||画面への表示。System.out.println( )|@System.out
err||エラーの表示|@System.out
in||キーボードからの入力。new Scanner(System.in)
currentTimeMillis|currentTimeMillis()|今の時刻（ミリ秒）|long
nanoTime|nanoTime()|かかった時間を測る（ナノ秒）|long
exit|exit(int status)|プログラムを終わる|void`),
"System.out":table(`println|println(Object x)|表示して改行する|void
print|print(Object x)|改行しないで表示する|void
printf|printf(String format, Object... args)|%d や %.2f の形を決めて表示する|void`),
Math:table(`random|random()|0以上1未満のランダムな小数|double
sqrt|sqrt(double a)|ルート（平方根）|double
pow|pow(double a, double b)|a の b 乗|double
abs|abs(double a)|マイナスを取った大きさ（絶対値）|double
max|max(double a, double b)|大きいほう|double
min|min(double a, double b)|小さいほう|double
round|round(double a)|四捨五入する|long
floor|floor(double a)|小数を切り捨てる|double
ceil|ceil(double a)|小数を切り上げる|double
sin|sin(double a)|サイン（角度はラジアン）|double
cos|cos(double a)|コサイン（角度はラジアン）|double
tan|tan(double a)|タンジェント（角度はラジアン）|double
atan2|atan2(double y, double x)|向きの角度（ラジアン）|double
toRadians|toRadians(double deg)|度をラジアンに変える|double
toDegrees|toDegrees(double rad)|ラジアンを度に変える|double
hypot|hypot(double x, double y)|直角三角形の斜めの長さ|double
log|log(double a)|自然対数|double
exp|exp(double a)|e の a 乗|double
PI||円周率 3.14159…|double
E||自然対数の底 2.718…|double`),
Integer:table(`parseInt|parseInt(String s)|文字列を整数に変える|int
toString|toString(int i)|整数を文字列に変える|String
valueOf|valueOf(String s)|文字列を Integer に変える|Integer
compare|compare(int x, int y)|大きさを比べる|int
toBinaryString|toBinaryString(int i)|2進数の文字列にする|String
toHexString|toHexString(int i)|16進数の文字列にする|String
MAX_VALUE||int のいちばん大きい値|int
MIN_VALUE||int のいちばん小さい値|int`),
Double:table(`parseDouble|parseDouble(String s)|文字列を小数に変える|double
toString|toString(double d)|小数を文字列に変える|String
compare|compare(double x, double y)|大きさを比べる|int`),
Long:table(`parseLong|parseLong(String s)|文字列を long に変える|long
MAX_VALUE||long のいちばん大きい値|long`),
Boolean:table(`parseBoolean|parseBoolean(String s)|文字列を true / false に変える|boolean`),
Character:table(`isDigit|isDigit(char c)|数字か調べる|boolean
isLetter|isLetter(char c)|文字か調べる|boolean
isUpperCase|isUpperCase(char c)|大文字か|boolean
isLowerCase|isLowerCase(char c)|小文字か|boolean
toUpperCase|toUpperCase(char c)|大文字にする|char
toLowerCase|toLowerCase(char c)|小文字にする|char
getNumericValue|getNumericValue(char c)|'7' を 7 に変える|int`),
String:table(`valueOf|valueOf(Object x)|数などを文字列に変える|String
format|format(String format, Object... args)|%d や %.2f を使って文字列を作る|String
join|join(CharSequence sep, Iterable items)|区切りを入れてつなぐ|String`),
Arrays:table(`toString|toString(int[] a)|配列の中身を表示できる文字列にする|String
sort|sort(int[] a)|小さい順に並べ替える|void
fill|fill(int[] a, int val)|全部を同じ値にする|void
asList|asList(T... a)|並べた値からリストを作る|List
copyOf|copyOf(int[] a, int newLength)|長さを変えた配列を作る
equals|equals(int[] a, int[] b)|中身が同じか調べる|boolean
deepToString|deepToString(Object[] a)|2次元配列の中身を文字列にする|String
stream|stream(int[] a)|合計などをまとめて計算する|IntStream`),
Collections:table(`sort|sort(List list)|小さい順に並べ替える|void
shuffle|shuffle(List list)|ばらばらに混ぜる|void
reverse|reverse(List list)|逆の順番にする|void
max|max(Collection c)|いちばん大きい値
min|min(Collection c)|いちばん小さい値`),
List:table(`of|of(E... elements)|変えられないリストを作る|List`),
Map:table(`of|of(K k1, V v1, ...)|変えられない表を作る|Map`),
Thread:table(`sleep|sleep(long millis)|決めたミリ秒だけ待つ（main に throws Exception が必要）|void`),
LocalDate:table(`now|now()|今日の日付|LocalDate
of|of(int year, int month, int day)|年月日から日付を作る|LocalDate`),
LocalDateTime:table(`now|now()|今の日付と時刻|LocalDateTime`),
LocalTime:table(`now|now()|今の時刻|LocalTime`)
},
members:{
String:table(`length|length()|文字数|int
equals|equals(Object other)|中身が同じか（== は使わない）|boolean
charAt|charAt(int index)|何文字目かの1文字（0から）|char
substring|substring(int beginIndex, int endIndex)|一部分を取り出す|String
contains|contains(CharSequence s)|この文字が入っているか|boolean
indexOf|indexOf(String str)|何文字目にあるか（なければ -1）|int
split|split(String regex)|区切りで分けて配列にする|arr<String>
replace|replace(CharSequence target, CharSequence replacement)|文字を置きかえる|String
trim|trim()|前後の空白を消す|String
toUpperCase|toUpperCase()|大文字にする|String
toLowerCase|toLowerCase()|小文字にする|String
isEmpty|isEmpty()|空（0文字）か|boolean
startsWith|startsWith(String prefix)|この文字で始まるか|boolean
endsWith|endsWith(String suffix)|この文字で終わるか|boolean
equalsIgnoreCase|equalsIgnoreCase(String other)|大文字小文字を気にせず同じか|boolean
compareTo|compareTo(String other)|辞書の順番で比べる|int
repeat|repeat(int count)|くり返した文字列を作る|String
toCharArray|toCharArray()|1文字ずつの配列にする|arr<char>`),
Scanner:table(`nextInt|nextInt()|整数を読む|int
nextLine|nextLine()|1行読む|String
next|next()|空白までの文字を読む|String
nextDouble|nextDouble()|小数を読む|double
nextBoolean|nextBoolean()|true / false を読む|boolean
hasNext|hasNext()|次の入力があるか|boolean
hasNextInt|hasNextInt()|次が整数か|boolean
hasNextLine|hasNextLine()|次の行があるか|boolean
close|close()|使い終わったら閉じる|void`),
ArrayList:table(`add|add(E e)|後ろに1つ足す|boolean
get|get(int index)|何番目かを取り出す（0から）|T
size|size()|個数|int
set|set(int index, E element)|何番目かの値を変える|T
remove|remove(int index)|何番目かを消す|T
contains|contains(Object o)|入っているか調べる|boolean
indexOf|indexOf(Object o)|何番目にあるか（なければ -1）|int
isEmpty|isEmpty()|空か|boolean
clear|clear()|全部消す|void
sort|sort(Comparator c)|並べ替える（null を渡すと小さい順）|void`),
HashMap:table(`put|put(K key, V value)|キーと値を入れる|V
get|get(Object key)|キーの値を取り出す（なければ null）|V
getOrDefault|getOrDefault(Object key, V defaultValue)|なければ決めた値を返す|V
containsKey|containsKey(Object key)|キーがあるか|boolean
containsValue|containsValue(Object value)|値があるか|boolean
keySet|keySet()|キーの一覧|Set<K>
values|values()|値の一覧|Collection<V>
entrySet|entrySet()|キーと値をセットで取り出す|Set<Map.Entry<K,V>>
remove|remove(Object key)|キーを消す|V
size|size()|個数|int
isEmpty|isEmpty()|空か|boolean
clear|clear()|全部消す|void`),
"Map.Entry":table(`getKey|getKey()|キー|K
getValue|getValue()|値|V
setValue|setValue(V value)|値を変える|V`),
HashSet:table(`add|add(E e)|1つ入れる|boolean
contains|contains(Object o)|入っているか調べる|boolean
remove|remove(Object o)|1つ消す|boolean
size|size()|個数|int
isEmpty|isEmpty()|空か|boolean
clear|clear()|全部消す|void`),
ArrayDeque:table(`addLast|addLast(E e)|後ろに足す|void
addFirst|addFirst(E e)|前に足す|void
pollFirst|pollFirst()|前から取り出す（空なら null）|T
pollLast|pollLast()|後ろから取り出す（空なら null）|T
peekFirst|peekFirst()|前の値を見る|T
size|size()|個数|int
isEmpty|isEmpty()|空か|boolean`),
Random:table(`nextInt|nextInt(int bound)|0 から bound-1 までのランダムな整数|int
nextDouble|nextDouble()|0以上1未満のランダムな小数|double
nextBoolean|nextBoolean()|ランダムに true / false|boolean`),
StringBuilder:table(`append|append(Object x)|後ろにつなげる|StringBuilder
toString|toString()|文字列にする|String
length|length()|文字数|int
reverse|reverse()|逆の順番にする|StringBuilder
insert|insert(int offset, Object x)|とちゅうに入れる|StringBuilder
charAt|charAt(int index)|何文字目かの1文字|char
setLength|setLength(int length)|長さを変える（0で空にする）|void`),
arr:table(`length||個数（( ) は付けない）|int
clone|clone()|同じ中身の配列を作る|arr<T>`),
LocalDate:table(`getYear|getYear()|年|int
getMonthValue|getMonthValue()|月|int
getDayOfMonth|getDayOfMonth()|日|int
getDayOfWeek|getDayOfWeek()|曜日
plusDays|plusDays(long days)|何日か後の日付|LocalDate
isBefore|isBefore(LocalDate other)|相手より前か|boolean`),
LocalTime:table(`getHour|getHour()|時|int
getMinute|getMinute()|分|int
getSecond|getSecond()|秒|int`),
IntStream:table(`sum|sum()|合計|int
max|max()|最大（.getAsInt() を付ける）
min|min()|最小（.getAsInt() を付ける）`),
Exception:table(`getMessage|getMessage()|エラーの説明|String
printStackTrace|printStackTrace()|エラーのくわしい内容を表示する|void`)
}};
const jm=java.members;
jm.List=jm.ArrayList;jm.Map=jm.HashMap;jm.Set=jm.HashSet;jm.Collection=jm.HashSet;jm.Deque=jm.Queue=jm.ArrayDeque;
jm.LocalDateTime=[...jm.LocalDate.map(x=>({...x,returns:x.returns.replace("LocalDate","LocalDateTime")})),...jm.LocalTime];
for(const x of java.types)if(/Exception$/.test(x.name))jm[x.name]=jm.Exception;
java.statics["System.err"]=java.statics["System.out"];
java.packages=[["java.util.Scanner","キーボードから読む"],["java.util.ArrayList","リスト"],["java.util.HashMap","キーと値の表"],["java.util.Random","ランダム"],["java.util.Arrays","配列の道具"],["java.util.*","java.util を全部まとめて使う"],["java.time.LocalDate","日付"],["java.time.LocalDateTime","日付と時刻"]];

// Go: the result type is read from the signature.
const go={
builtins:table(`len|len(v) int|長さ・個数を調べる
append|append(slice, elems...)|スライスに足す。a = append(a, 値) と書く
make|make(T, size)|スライスや map を作る
cap|cap(v) int|スライスの入れ物の大きさ
copy|copy(dst, src) int|スライスの中身を写す
delete|delete(m, key)|map からキーを消す
panic|panic(v)|プログラムを止める
max|max(x, y)|いちばん大きい値
min|min(x, y)|いちばん小さい値
clear|clear(m)|中身を全部消す
string|string(x) string|文字列に変える
int|int(x) int|整数に変える（小数点より下は消える）
float64|float64(x) float64|小数に変える
error||エラーを表す型
bool||true / false の型
rune||1文字を表す型
byte||1バイトを表す型`),
members:{
fmt:table(`Println|Println(a ...any)|表示して改行する
Printf|Printf(format string, a ...any)|%d や %s の形を決めて表示する
Print|Print(a ...any)|改行しないで表示する
Sprintf|Sprintf(format string, a ...any) string|%d などを使って文字列を作る
Sprint|Sprint(a ...any) string|値を文字列にする
Scan|Scan(a ...any) (n int, err error)|キーボードから読む。fmt.Scan(&x) と & を付ける
Scanln|Scanln(a ...any) (n int, err error)|1行分を読む。& を付ける
Errorf|Errorf(format string, a ...any) error|説明付きのエラーを作る`),
math:table(`Sqrt|Sqrt(x float64) float64|ルート（平方根）
Pow|Pow(x, y float64) float64|x の y 乗
Abs|Abs(x float64) float64|マイナスを取った大きさ（絶対値）
Floor|Floor(x float64) float64|小数を切り捨てる
Ceil|Ceil(x float64) float64|小数を切り上げる
Round|Round(x float64) float64|四捨五入する
Max|Max(x, y float64) float64|大きいほう
Min|Min(x, y float64) float64|小さいほう
Mod|Mod(x, y float64) float64|小数の割り算の余り
Hypot|Hypot(p, q float64) float64|直角三角形の斜めの長さ
Sin|Sin(x float64) float64|サイン（角度はラジアン）
Cos|Cos(x float64) float64|コサイン（角度はラジアン）
Tan|Tan(x float64) float64|タンジェント（角度はラジアン）
MaxInt||int のいちばん大きい値
Pi||円周率 3.14159…`),
strings:table(`Split|Split(s, sep string) []string|区切りで分ける
Fields|Fields(s string) []string|空白で分ける
Join|Join(elems []string, sep string) string|区切りを入れてつなぐ
Contains|Contains(s, substr string) bool|この文字が入っているか
Replace|Replace(s, old, new string, n int) string|文字を n 回まで置きかえる
ReplaceAll|ReplaceAll(s, old, new string) string|文字を全部置きかえる
TrimSpace|TrimSpace(s string) string|前後の空白を消す
ToUpper|ToUpper(s string) string|大文字にする
ToLower|ToLower(s string) string|小文字にする
Index|Index(s, substr string) int|何バイト目にあるか（なければ -1）
Count|Count(s, substr string) int|いくつあるか数える
Repeat|Repeat(s string, count int) string|くり返した文字列を作る
HasPrefix|HasPrefix(s, prefix string) bool|この文字で始まるか
HasSuffix|HasSuffix(s, suffix string) bool|この文字で終わるか`),
strconv:table(`Atoi|Atoi(s string) (int, error)|文字列を整数に変える
Itoa|Itoa(i int) string|整数を文字列に変える
ParseFloat|ParseFloat(s string, bitSize int) (float64, error)|文字列を小数に変える（bitSize は 64）
ParseBool|ParseBool(str string) (bool, error)|文字列を true / false に変える`),
time:table(`Sleep|Sleep(d Duration)|待つ。time.Sleep(2 * time.Second)
Now|Now() Time|今の日付と時刻
Since|Since(t Time) Duration|その時刻からかかった時間
Second||1秒
Millisecond||1ミリ秒（1000分の1秒）
Minute||1分`),
rand:table(`Intn|Intn(n int) int|0 から n-1 までのランダムな整数
Float64|Float64() float64|0以上1未満のランダムな小数
Shuffle|Shuffle(n int, swap func(i, j int))|順番を混ぜる
Perm|Perm(n int) []int|0 から n-1 を混ぜたスライス`),
sort:table(`Ints|Ints(x []int)|整数を小さい順に並べ替える
Strings|Strings(x []string)|文字列をabc順に並べ替える
Float64s|Float64s(x []float64)|小数を小さい順に並べ替える
Slice|Slice(x any, less func(i, j int) bool)|決めた順番で並べ替える`),
bufio:table(`NewScanner|NewScanner(r io.Reader) *bufio.Scanner|1行ずつ読む道具を作る
NewReader|NewReader(rd io.Reader) *bufio.Reader|まとめて読む道具を作る`),
errors:table(`New|New(text string) error|エラーを作る`),
os:table(`ReadFile|ReadFile(name string) ([]byte, error)|ファイルを全部読む
Exit|Exit(code int)|プログラムを終わる
Stdin||キーボードからの入力`)
},
types:{
"bufio.Scanner":table(`Scan|Scan() bool|次の1行を読む。for sc.Scan() { } と使う
Text|Text() string|読んだ1行を文字列で返す`),
"bufio.Reader":table(`ReadString|ReadString(delim byte) (string, error)|区切りの文字（'\\n' など）まで読む`),
Time:table(`Year|Year() int|年
Month|Month() Month|月
Day|Day() int|日
Hour|Hour() int|時
Minute|Minute() int|分
Second|Second() int|秒
Weekday|Weekday() Weekday|曜日
Format|Format(layout string) string|文字にする（"2006/01/02 15:04" の形で書く）`),
Duration:table(`Seconds|Seconds() float64|秒で表す
Milliseconds|Milliseconds() int64|ミリ秒で表す`),
error:table(`Error|Error() string|エラーの説明`)
}};
go.packageHelp={fmt:"表示と入力",math:"計算（ルートなど）",strings:"文字列の道具",strconv:"文字列と数の変換",os:"ファイルや終了",time:"待つ、時刻",rand:"ランダム",sort:"並べ替え",bufio:"1行ずつ読む",errors:"エラーを作る",json:"JSON形式のデータ",utf8:"文字の数え方"};

const verbs={java:`%d|整数
%s|文字列など、なんでも
%f|小数
%.2f|小数点より下を2けた
%5d|5文字分の幅で右によせる
%03d|前に0を付けて3けた
%c|1文字
%b|true / false
%n|改行
%%|% そのもの`,go:`%d|整数
%s|文字列
%f|小数
%.2f|小数点より下を2けた
%v|なんでも表示できる（迷ったらこれ）
%+v|構造体を、名前付きで表示
%5d|5文字分の幅で右によせる
%03d|前に0を付けて3けた
%c|1文字
%t|true / false
%q|" " 付きの文字列
%T|型の名前
%%|% そのもの`};
for(const k in verbs)verbs[k]=verbs[k].split("\n").map(x=>{const [name,description]=x.split("|");return {name,description,signature:"",detail:"",kind:"変換指定",insert:name}});

const snippet=(name,label,description,insert,imports=[])=>({name,label,description,signature:"",kind:"ひな形",insert,...(Array.isArray(imports)&&imports.length?{imports}:{}),...(typeof imports==="string"?{java:imports}:{})});
const snippets={
py:[
 snippet("for","for くり返し","決まった回数くり返す","for i in range(«10»):\n    "),
 snippet("for","for リスト","リストの中身を1つずつ取り出す","for «item» in items:\n    print(item)"),
 snippet("forenum","for 番号付き","番号と中身をいっしょに取り出す enumerate","for i, item in enumerate(«items»):\n    print(i, item)"),
 snippet("fordict","for 辞書","辞書のキーと値を1つずつ取り出す items","for key, value in «d».items():\n    print(key, value)"),
 snippet("while","while くり返し","条件が成り立つ間くり返す","while «条件»:\n    "),
 snippet("while","while ずっと","ずっとくり返す。終わるときは break 無限","while True:\n    |"),
 snippet("if","if もし","条件で分ける","if «条件»:\n    "),
 snippet("if","if / else","もし〜なら、そうでなければ","if «条件»:\n    pass\nelse:\n    pass"),
 snippet("if","if / elif / else","3つに分ける","if «条件1»:\n    pass\nelif 条件2:\n    pass\nelse:\n    pass"),
 snippet("inputint","整数を入力","キーボードから整数を読む","«n» = int(input(\"数を入力: \"))"),
 snippet("inputstr","文字を入力","キーボードから文字を読む","«name» = input(\"名前を入力: \")"),
 snippet("inputtwo","1行に2つの整数を入力","空白で区切った数を読む split map","«a», b = map(int, input().split())"),
 snippet("inputlist","整数のリストを入力","空白で区切った数をリストにする","«a» = list(map(int, input().split()))"),
 snippet("printf","文字と値を表示","f文字列で、文の中に値を入れる","print(f\"答えは{«x»}です\")"),
 snippet("def","def 関数","自分の命令を作る","def «名前»():\n    "),
 snippet("def","def 値を返す関数","計算した結果を返す return","def «add»(a, b):\n    return a + b"),
 snippet("class","class クラス","データと命令をまとめた設計図","class «Name»:\n    def __init__(self, name):\n        self.name = name\n\n    def hello(self):\n        print(self.name)"),
 snippet("try","try エラー対策","エラーが起きても止まらないようにする except","try:\n    «n» = int(input(\"数を入力: \"))\nexcept ValueError:\n    print(\"数字を入れてね\")"),
 snippet("dice","さいころ","1から6のランダムな数","«dice» = random.randint(1, 6)\nprint(dice)",[["random"]]),
 snippet("openread","ファイルを読む","1行ずつ読んで表示する with","with open(\"«memo.txt»\", encoding=\"utf-8\") as f:\n    for line in f:\n        print(line.strip())"),
 snippet("openwrite","ファイルに書く","新しいファイルに書く（前の中身は消える） with","with open(\"«memo.txt»\", \"w\", encoding=\"utf-8\") as f:\n    f.write(\"こんにちは\\n\")"),
 snippet("kazuate","数当てゲーム","ランダムな数を当てる 見本","answer = random.randint(1, 100)\nwhile True:\n    n = int(input(\"1〜100の数は？ \"))\n    if n == answer:\n        print(\"あたり！\")\n        break\n    elif n < answer:\n        print(\"もっと大きい\")\n    else:\n        print(\"もっと小さい\")\n",[["random"]])
],
java:[
 snippet("main","main 最初に動く場所","プログラムの全体の形","public class Main {\n    public static void main(String[] args) {\n        |\n    }\n}"),
 snippet("psvm","main だけ","最初に動く場所","public static void main(String[] args) {\n    |\n}"),
 snippet("sout","画面に表示","println を入れる","System.out.println(|);"),
 snippet("println","画面に表示","System.out.println を入れる","System.out.println(|);"),
 snippet("printf","形を決めて表示","%d は整数、%s は文字列","System.out.printf(\"答えは%d%n\", «x»);"),
 snippet("for","for くり返し","決まった回数くり返す","for (int i = 0; i < «10»; i++) {\n    \n}"),
 snippet("for","for 中身を1つずつ","配列やリストから1つずつ取り出す foreach","for («int» x : a) {\n    System.out.println(x);\n}"),
 snippet("while","while くり返し","条件が成り立つ間くり返す","while («条件») {\n    \n}"),
 snippet("while","while ずっと","ずっとくり返す。終わるときは break; 無限","while (true) {\n    |\n}"),
 snippet("if","if もし","条件で分ける","if («条件») {\n    \n}"),
 snippet("if","if / else","もし〜なら、そうでなければ","if («条件») {\n    \n} else {\n    \n}"),
 snippet("if","if / else if / else","3つに分ける","if («条件1») {\n    \n} else if (条件2) {\n    \n} else {\n    \n}"),
 snippet("switch","switch 値で分ける","値ごとにちがうことをする","switch («x») {\n    case 1:\n        System.out.println(\"1です\");\n        break;\n    default:\n        System.out.println(\"それ以外\");\n}"),
 snippet("scan","キーボードから入力","Scanner を作って整数を読む","Scanner sc = new Scanner(System.in);\nint «n» = sc.nextInt();","java.util.Scanner"),
 snippet("input","キーボードから入力","Scanner を作って整数を読む","Scanner sc = new Scanner(System.in);\nint «n» = sc.nextInt();","java.util.Scanner"),
 snippet("array","配列を作る","同じ種類の値を並べる","int[] «a» = {1, 2, 3};"),
 snippet("list","リストを作る","あとから足せる並び ArrayList","ArrayList<«Integer»> list = new ArrayList<>();","java.util.ArrayList"),
 snippet("map","表を作る","名前で値を取り出す HashMap","HashMap<«String», Integer> map = new HashMap<>();","java.util.HashMap"),
 snippet("method","関数を作る","計算した結果を返す static","static int «add»(int a, int b) {\n    return a + b;\n}"),
 snippet("class","クラスを作る","データと命令をまとめた設計図","class «Name» {\n    String name;\n\n    Name(String name) {\n        this.name = name;\n    }\n\n    void hello() {\n        System.out.println(name);\n    }\n}"),
 snippet("try","try エラー対策","エラーが起きても止まらないようにする catch","try {\n    |\n} catch (Exception e) {\n    System.out.println(\"エラー: \" + e.getMessage());\n}"),
 snippet("dice","さいころ","1から6のランダムな数 random","int «dice» = (int) (Math.random() * 6) + 1;")
],
go:[
 snippet("main","main 最初に動く場所","最初に動く関数","func main() {\n\t|\n}"),
 snippet("package","プログラムの全体の形","package から main まで 見本","package main\n\nimport \"fmt\"\n\nfunc main() {\n\tfmt.Println(\"«こんにちは»\")\n}"),
 snippet("表示","画面に表示","文字を表示する","fmt.Println(\"«こんにちは»\")","go:fmt"),
 snippet("println","画面に表示","fmt.Println を入れる","fmt.Println(|)","go:fmt"),
 snippet("printf","形を決めて表示","%d は整数、%s は文字列、%v はなんでも","fmt.Printf(\"答えは%d\\n\", «x»)","go:fmt"),
 snippet("for","for くり返し","決まった回数くり返す","for i := 0; i < «10»; i++ {\n\t\n}"),
 snippet("for","for 中身を1つずつ","スライスから番号と値を取り出す range","for i, v := range «a» {\n\tfmt.Println(i, v)\n}"),
 snippet("for","for 条件","条件が成り立つ間くり返す while","for «条件» {\n\t\n}"),
 snippet("for","for ずっと","ずっとくり返す。終わるときは break 無限","for {\n\t|\n}"),
 snippet("while","くり返し（Goでは for）","条件が成り立つ間くり返す","for «条件» {\n\t\n}"),
 snippet("if","if もし","条件で分ける","if «条件» {\n\t\n}"),
 snippet("if","if / else","もし〜なら、そうでなければ","if «条件» {\n\t\n} else {\n\t\n}"),
 snippet("if","if / else if / else","3つに分ける","if «条件1» {\n\t\n} else if 条件2 {\n\t\n} else {\n\t\n}"),
 snippet("iferr","エラー確認","err を調べる","if err != nil {\n\t|\n}"),
 snippet("switch","switch 値で分ける","値ごとにちがうことをする","switch «x» {\ncase 1:\n\tfmt.Println(\"1です\")\ndefault:\n\tfmt.Println(\"それ以外\")\n}"),
 snippet("func","関数を作る","計算した結果を返す","func «add»(a int, b int) int {\n\treturn a + b\n}"),
 snippet("scan","キーボードから入力","整数を1つ読む","var «n» int\nfmt.Scan(&n)","go:fmt"),
 snippet("input","キーボードから入力","整数を1つ読む","var «n» int\nfmt.Scan(&n)","go:fmt"),
 snippet("slice","スライス（リスト）を作る","あとから足せる並び","«a» := []int{1, 2, 3}"),
 snippet("map","map（表）を作る","名前で値を取り出す","«m» := map[string]int{\"りんご\": 100}"),
 snippet("struct","構造体を作る","いくつかの値をまとめる type","type «Person» struct {\n\tName string\n\tAge  int\n}"),
 snippet("dice","さいころ","1から6のランダムな数 random","«dice» := rand.Intn(6) + 1","go:math/rand")
]};
// Small whole programs.
snippets.py.push(
 snippet("greet","入力して答える","名前を聞いて、あいさつする",'name = input("«名前は？»")\nprint("こんにちは、" + name + "さん")'),
 snippet("janken","じゃんけん","コンピューターとじゃんけんをする",'hands = ["グー", "チョキ", "パー"]\nme = int(input("0:グー 1:チョキ 2:パー "))\nyou = random.randint(0, 2)\nprint("相手は", hands[you])\nif me == you:\n    print("あいこ")\nelif (me - you) % 3 == 2:\n    print("勝ち！")\nelse:\n    print("負け")',[["random"]]),
 snippet("kuku","九九の表","くり返しの中で、くり返す","for a in range(1, 10):\n    for b in range(1, 10):\n        print(a * b, end=\"\\t\")\n    print()"),
 snippet("average","合計と平均","点数のリストから計算する",'scores = [«80, 65, 92»]\nprint("合計", sum(scores))\nprint("平均", sum(scores) / len(scores))')
);
// print and input themselves come before the blocks built on them.
for(const row of snippets.py)if(/^(print|input)/.test(row.name))row.after=true;
for(const row of snippets.go)if(row.java){row.path=row.java.slice(3);delete row.java}
const api={py,java,go,verbs,snippets};
if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.KakisuteData=api;
})(globalThis);
