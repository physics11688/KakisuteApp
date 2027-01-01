"use strict";
// C: the standard library, and a small parser that knows the types of the names
// in the edited code. It accepts unfinished programs and never runs them.
(function(root){
const table=text=>text.trim().split("\n").map(row=>{
 const [signature,description]=row.split("|"),name=signature.match(/(\w+)\(/)[1];
 return {name,signature,description,kind:"関数",call:true};
});
const from=(header,rows,weight=0)=>rows.map(x=>({...x,detail:header,weight}));
const library=[
 ...from("stdio.h",table(`int printf(const char *format, ...)|書式付き出力。Python の print に近い
int scanf(const char *format, ...)|キーボードから読む。変数には & を付ける
int puts(const char *s)|文字列と改行を表示
int putchar(int c)|1文字を表示
int getchar(void)|1文字を読む
char *fgets(char *s, int n, FILE *stream)|1行を読む`),-2),
 ...from("stdio.h",table(`FILE *fopen(const char *filename, const char *mode)|ファイルを開く（"r" 読む "w" 書く "a" 追記）
int fclose(FILE *stream)|ファイルを閉じる
int fprintf(FILE *stream, const char *format, ...)|ファイルへ書式付き出力
int fscanf(FILE *stream, const char *format, ...)|ファイルから書式付き入力
int sprintf(char *s, const char *format, ...)|文字列へ書式付き出力
int snprintf(char *s, size_t n, const char *format, ...)|長さを制限して文字列へ出力
int sscanf(const char *s, const char *format, ...)|文字列から値を取り出す
int fputs(const char *s, FILE *stream)|文字列をファイルへ書く（改行は付かない）
int fputc(int c, FILE *stream)|1文字をファイルへ書く
int fgetc(FILE *stream)|ファイルから1文字を読む
int feof(FILE *stream)|ファイルの終わりまで読んだか
int fflush(FILE *stream)|たまっている出力をすぐに出す
void perror(const char *s)|直前のエラーの理由を表示`)),
 ...from("stdio.h",table(`int putc(int c, FILE *stream)|1文字をファイルへ書く
int getc(FILE *stream)|ファイルから1文字を読む
int ungetc(int c, FILE *stream)|読んだ1文字を戻す
int ferror(FILE *stream)|読み書きのエラーがあったか
void rewind(FILE *stream)|ファイルの先頭に戻る
int fseek(FILE *stream, long offset, int whence)|読み書きの位置を動かす
long ftell(FILE *stream)|今の読み書きの位置
size_t fread(void *ptr, size_t size, size_t n, FILE *stream)|まとめて読む
size_t fwrite(const void *ptr, size_t size, size_t n, FILE *stream)|まとめて書く`),1),
 ...from("stdlib.h",table(`void *malloc(size_t size)|メモリを確保（使い終わったら free）
void *calloc(size_t n, size_t size)|0 で埋めたメモリを確保
void *realloc(void *ptr, size_t size)|確保したメモリの大きさを変える
void free(void *ptr)|メモリを返す
int rand(void)|乱数。rand() % 6 で 0〜5
void srand(unsigned int seed)|乱数の種を決める。srand(time(NULL))
int abs(int x)|整数の絶対値
int atoi(const char *s)|文字列を int に変える。Python の int(s)
double atof(const char *s)|文字列を double に変える。Python の float(s)
void exit(int status)|プログラムを終わる
void qsort(void *base, size_t n, size_t size, int (*compare)(const void *, const void *))|配列を並べ替える`),-1),
 ...from("stdlib.h",table(`void *bsearch(const void *key, const void *base, size_t n, size_t size, int (*compare)(const void *, const void *))|並んだ配列から探す
long atol(const char *s)|文字列を long に変える
long strtol(const char *s, char **end, int base)|文字列を整数に変える
unsigned long strtoul(const char *s, char **end, int base)|文字列を符号なし整数に変える
long long strtoll(const char *s, char **end, int base)|文字列を long long に変える
double strtod(const char *s, char **end)|文字列を double に変える
long labs(long x)|long の絶対値
long long llabs(long long x)|long long の絶対値
void abort(void)|異常終了する`),1),
 ...from("string.h",table(`size_t strlen(const char *s)|文字列の長さ（バイト数）。Python の len(s)
int strcmp(const char *s1, const char *s2)|文字列を比べる。同じなら 0
char *strcpy(char *dest, const char *src)|文字列をコピー
char *strcat(char *dest, const char *src)|文字列をつなげる
void *memset(void *s, int c, size_t n)|メモリを同じ値で埋める
void *memcpy(void *dest, const void *src, size_t n)|メモリをコピー`),-1),
 ...from("string.h",table(`int strncmp(const char *s1, const char *s2, size_t n)|先頭の n 文字を比べる
char *strncpy(char *dest, const char *src, size_t n)|最大 n 文字をコピー
char *strncat(char *dest, const char *src, size_t n)|最大 n 文字をつなげる
char *strchr(const char *s, int c)|文字を探す。なければ NULL
char *strrchr(const char *s, int c)|文字を後ろから探す。なければ NULL
char *strstr(const char *s, const char *word)|文字列の中から文字列を探す。なければ NULL
char *strtok(char *s, const char *separators)|文字列を区切る。Python の split に近い
char *strdup(const char *s)|文字列の複製を作る（使い終わったら free）
size_t strspn(const char *s, const char *accept)|accept の文字が続く長さ
size_t strcspn(const char *s, const char *reject)|reject の文字が出るまでの長さ
char *strpbrk(const char *s, const char *accept)|accept のどれかの文字を探す
void *memmove(void *dest, const void *src, size_t n)|重なっていても安全なコピー
int memcmp(const void *a, const void *b, size_t n)|メモリを比べる
void *memchr(const void *s, int c, size_t n)|メモリから値を探す`)),
 ...from("math.h",table(`double sqrt(double x)|平方根
double pow(double x, double y)|x の y 乗。Python の x ** y
double fabs(double x)|小数の絶対値
double floor(double x)|切り下げ
double ceil(double x)|切り上げ
double round(double x)|四捨五入
double sin(double x)|正弦（ラジアン）
double cos(double x)|余弦（ラジアン）
double tan(double x)|正接（ラジアン）`),-1),
 ...from("math.h",table(`double asin(double x)|逆正弦
double acos(double x)|逆余弦
double atan(double x)|逆正接
double atan2(double y, double x)|点 (x, y) の向き（ラジアン）
double sinh(double x)|双曲線正弦
double cosh(double x)|双曲線余弦
double tanh(double x)|双曲線正接
double exp(double x)|e の x 乗
double exp2(double x)|2 の x 乗
double log(double x)|自然対数
double log10(double x)|常用対数
double log2(double x)|2 を底とする対数
double trunc(double x)|小数点以下を捨てる
long lround(double x)|四捨五入して整数にする
double cbrt(double x)|立方根
double fmod(double x, double y)|小数の余り
double hypot(double x, double y)|直角三角形の斜辺
double fmax(double x, double y)|大きいほう
double fmin(double x, double y)|小さいほう
int isnan(double x)|NaN（数でない）か
int isinf(double x)|無限大か`)),
 ...from("math.h",table("sqrt pow fabs floor ceil round sin cos tan asin acos atan atan2 sinh cosh tanh exp exp2 log log10 log2 trunc cbrt fmod hypot fmax fmin".split(" ").map(x=>"float "+x+"f(float x"+(/^(pow|atan2|fmod|hypot|fmax|fmin)$/.test(x)?", float y":"")+")|float 用の "+x).join("\n")),2),
 ...from("ctype.h",table(`int isdigit(int c)|数字か
int isalpha(int c)|英字か
int isalnum(int c)|英数字か
int isspace(int c)|空白・改行か
int isupper(int c)|大文字か
int islower(int c)|小文字か
int ispunct(int c)|記号か
int isxdigit(int c)|16進数の文字か
int toupper(int c)|大文字にする
int tolower(int c)|小文字にする`)),
 ...from("ctype.h",table(`int isprint(int c)|表示できる文字か
int isgraph(int c)|空白以外の表示できる文字か
int iscntrl(int c)|制御文字か
int isblank(int c)|空白かタブか`),1),
 ...from("time.h",table(`time_t time(time_t *timer)|今の時刻（秒）。time(NULL)
clock_t clock(void)|使った CPU 時間
double difftime(time_t end, time_t start)|時刻の差（秒）`)),
 ...from("assert.h",table(`void assert(int condition)|条件が成り立たなければ止める`))
];
const constant=(header,text)=>text.split("\n").map(x=>{const [name,description]=x.split("|");return {name,signature:"",description,detail:header,kind:"定数",call:false}});
const constants=[
 ...constant("stdio.h","NULL|どこも指さないポインタ。Python の None に近い\nEOF|入力の終わり\nstdin|標準入力\nstdout|標準出力\nstderr|標準エラー出力\nSEEK_SET|ファイルの先頭から\nSEEK_CUR|今の位置から\nSEEK_END|ファイルの終わりから"),
 ...constant("stdlib.h","RAND_MAX|rand() の最大値\nEXIT_SUCCESS|正常終了（0）\nEXIT_FAILURE|異常終了（1）"),
 ...constant("stdbool.h","true|真。Python の True\nfalse|偽。Python の False"),
 ...constant("limits.h","INT_MAX|int の最大値\nINT_MIN|int の最小値\nUINT_MAX|unsigned int の最大値\nLONG_MAX|long の最大値\nLONG_MIN|long の最小値\nLLONG_MAX|long long の最大値\nLLONG_MIN|long long の最小値\nCHAR_MAX|char の最大値\nCHAR_MIN|char の最小値"),
 ...constant("float.h","DBL_MAX|double の最大値\nDBL_MIN|double の最小の正の値\nDBL_EPSILON|double の誤差の目安\nFLT_MAX|float の最大値"),
 ...constant("math.h","M_PI|円周率\nM_E|自然対数の底\nINFINITY|無限大\nNAN|数でない値"),
 ...constant("time.h","CLOCKS_PER_SEC|clock() の1秒分")
];
const typeRow=(name,description,detail="")=>({name,signature:"",description,detail,kind:"型",call:false});
const types=[
 typeRow("int","整数"),typeRow("double","小数。Python の float"),typeRow("char","1文字"),typeRow("float","小数（精度が低い）"),typeRow("void","値がない"),
 typeRow("long","大きな整数"),typeRow("short","小さな整数"),typeRow("unsigned","0 以上の整数"),typeRow("signed","符号付き"),
 typeRow("struct","いくつかの値をまとめた型"),typeRow("union","同じ場所を共有する型"),typeRow("enum","名前を付けた整数"),typeRow("const","変えられない値"),typeRow("static","終わっても残る変数・このファイルだけの名前"),
 typeRow("bool","真偽値。true か false","stdbool.h"),typeRow("size_t","大きさ・個数","stddef.h"),typeRow("FILE","開いたファイル","stdio.h"),typeRow("time_t","時刻","time.h"),typeRow("clock_t","CPU 時間","time.h"),
 ...[8,16,32,64].flatMap(n=>[typeRow("int"+n+"_t",n+"ビットの整数","stdint.h"),typeRow("uint"+n+"_t",n+"ビットの 0 以上の整数","stdint.h")])
];
const headers=[["stdio.h","入出力: printf scanf fgets"],["stdlib.h","メモリ・乱数・変換: malloc rand atoi qsort"],["string.h","文字列: strlen strcmp strcpy"],["math.h","数学: sqrt pow sin"],["time.h","時刻: time clock"],["ctype.h","文字の種類: isdigit toupper"],["stdbool.h","bool true false"],["limits.h","整数の範囲: INT_MAX"],["stdint.h","大きさの決まった整数: int32_t"],["float.h","小数の範囲: DBL_MAX"],["stddef.h","size_t NULL"],["assert.h","assert"],["stdarg.h","個数の決まっていない引数: va_list"]];
const keywordHelp={break:"くり返しや switch を抜ける",continue:"次の回へ進む",return:"値を返して関数を終わる",sizeof:"大きさ（バイト数）",goto:"ラベルへ飛ぶ",case:"switch の場合分け",default:"どの case でもないとき",typedef:"型に別の名前を付ける",else:"そうでなければ"};

const snippet=(name,label,description,insert,header="",top=false)=>({name,label,description,detail:"",signature:"",kind:"ひな形",call:false,insert,header,top});
const snippets=[
 snippet("printf",'printf("…\\n");',"表示して改行する",'printf("«»\\n");',"stdio.h"),
 snippet("printf",'printf("%d\\n", …);',"整数を表示する",'printf("%d\\n", |);',"stdio.h"),
 snippet("scanf",'scanf("%d", &…);',"整数を読む",'scanf("%d", &|);',"stdio.h"),
 snippet("表示","画面に表示","文字を表示する",'printf("«こんにちは»\\n");',"stdio.h"),
 snippet("入力","数を入力","変数を作って、キーボードから整数を読む",'int «n»;\nprintf("数は？ ");\nscanf("%d", &n);',"stdio.h"),
 snippet("fgets","1行読む","改行を取りのぞいて読む",'char line[«100»];\nif (fgets(line, sizeof line, stdin)) {\n    line[strcspn(line, "\\n")] = \'\\0\';\n}',"string.h"),
 snippet("for","for くり返し","決まった回数くり返す。Python の for i in range(10)","for (int i = 0; i < «10»; i++) {\n    \n}"),
 snippet("for","for 配列","配列の要素を順に使う","for (int i = 0; i < (int)(sizeof «a» / sizeof a[0]); i++) {\n    \n}"),
 snippet("while","while くり返し","条件が成り立つ間くり返す","while («条件») {\n    \n}"),
 snippet("do","do … while","1回は必ず行うくり返し","do {\n    |\n} while (条件);"),
 snippet("if","if もし","条件で分ける","if («条件») {\n    \n}"),
 snippet("if","if / else","もし〜なら、そうでなければ","if («条件») {\n    \n} else {\n    \n}"),
 snippet("else","else if","そうでなくて、もし〜なら。Python の elif","else if («条件») {\n    \n}"),
 snippet("else","else {","そうでなければ","else {\n    |\n}"),
 snippet("switch","switch 場合分け","整数の値で分ける","switch («値») {\n    case 1:\n        \n        break;\n    default:\n        break;\n}"),
 snippet("malloc","malloc で配列","大きさを実行中に決める配列","int *«a» = malloc(n * sizeof(int));\nif (a == NULL) return 1;","stdlib.h"),
 snippet("main","int main(void)","ここからプログラムが始まる","int main(void) {\n    |\n    return 0;\n}","",true),
 snippet("struct","struct 構造体","いくつかの値をまとめる","struct «Name» {\n    int x;\n};",""),
 snippet("typedef","typedef struct","名前だけで使える構造体","typedef struct {\n    |\n} Name;",""),
 snippet("enum","enum 列挙","名前を付けた整数","enum «Color» { RED, GREEN, BLUE };","")
];
const spec=(name,description,cls)=>({name,label:name+"  "+description,signature:"",description:"",detail:"変換指定",kind:"変換指定",call:false,cls});
const printfSpecs=[spec("%d","整数 int","int"),spec("%f","小数 double","float"),spec("%.2f","小数点以下2けた","float"),spec("%s","文字列","str"),spec("%c","1文字 char","char"),spec("%5d","5けたの幅にそろえる","int"),spec("%05d","5けたまで 0 で埋める","int"),spec("%-10s","左づめで10文字の幅","str"),spec("%ld","long","int"),spec("%lld","long long","int"),spec("%u","unsigned int","int"),spec("%zu","size_t（sizeof や strlen の結果）","int"),spec("%x","16進数","int"),spec("%e","指数表示 1.5e+10","float"),spec("%g","短いほうの小数表示","float"),spec("%p","ポインタ（アドレス）","ptr"),spec("%%","% そのもの","")];
const scanfSpecs=[spec("%d","整数 int","int"),spec("%lf","小数 double","float"),spec("%f","小数 float","float"),spec("%99s","空白までの文字列（最大99文字）","str"),spec("%c","1文字 char","char"),spec("%ld","long","int"),spec("%lld","long long","int"),spec("%u","unsigned int","int"),spec("%x","16進数","int")];
const escapes=[["\\n","改行"],["\\t","タブ"],['\\"','" そのもの'],["\\'","' そのもの"],["\\\\","\\ そのもの"],["\\0","文字列の終わり"],["\\a","音を鳴らす"],["\\r","行の先頭に戻る"]].map(([name,d])=>({name,label:name+"  "+d,signature:"",description:"",detail:"特殊文字",kind:"特殊文字",call:false}));

// ---- Parser. A type is {base, show, ptr, arr}: array dimensions come off first.
const words=new Set("int double char float void long short unsigned signed bool _Bool".split(" "));
const qualifiers=new Set("const static extern register volatile inline typedef restrict auto".split(" "));
const headerTypes=new Set(types.filter(x=>x.detail).map(x=>x.name).concat("va_list","ptrdiff_t","intptr_t","uintptr_t"));
const notNames=new Set("auto break case char const continue default do double else enum extern float for goto if inline int long register return short signed sizeof static struct switch typedef union unsigned void volatile while".split(" "));
const isName=t=>t&&/^[\p{L}_$]/u.test(t.text);
function tokens(masked){
 const clean=masked.replace(/^[ \t]*#(?:[^\n]*\\\n)*[^\n]*/gm,x=>x.replace(/[^\n]/g," "));
 return [...clean.matchAll(/[\p{L}_$][\p{L}\p{N}_$]*|\d[\w.]*|->|\.\.\.|&&|\|\||[=!<>]=|\+\+|--|[^\s]/gu)].map(m=>({text:m[0],at:m.index,end:m.index+m[0].length}));
}
class Parser{
 constructor(toks){this.t=toks;this.structs=new Map();this.typedefs=new Map();this.functions=new Map();this.variables=[];this.enums=[];this.anonymous=0;this.scopes=[{from:0,to:Infinity,depth:0}]}
 text(i){return this.t[i]?.text}
 close(i){ // the index of the bracket that closes the one at i
  let depth=0;
  for(let k=i;k<this.t.length;k++){const x=this.text(k);if(x==="("||x==="["||x==="{")depth++;else if((x===")"||x==="]"||x==="}")&&!--depth)return k}
  return this.t.length;
 }
 specifier(i){
  let base="",show=[],type=null,typedef=false,start=i;
  for(;i<this.t.length;i++){
   const x=this.text(i);
   if(qualifiers.has(x)){if(x==="typedef")typedef=true;continue}
   if(words.has(x)){show.push(x);base=base==="float"||x==="double"||x==="float"?"float":x==="char"?"char":x==="void"?"void":base==="char"?"char":"int";continue}
   if(base||type)break;
   if(x==="struct"||x==="union"||x==="enum"){
    let tag="",next=i+1;
    if(isName(this.t[next]))tag=this.text(next++);
    if(this.text(next)==="{"){
     const stop=this.close(next);
     if(x==="enum"){
      for(let k=next+1,fresh=true;k<stop;k++){if(fresh&&isName(this.t[k])){this.enums.push({name:this.text(k),of:tag});fresh=false}else if(this.text(k)===",")fresh=true}
     }else{
      tag=tag||"#"+ ++this.anonymous;
      const members=[];this.structs.set(x+" "+tag,members);
      for(let k=next+1;k<stop;){
       const s=this.specifier(k);if(!s){k++;continue}
       k=this.declarators(s.next,s.type,d=>members.push({name:d.name,type:d.type}),stop);
      }
     }
     next=Math.min(stop+1,this.t.length);
    }
    type=x==="enum"?{base:"int",show:"enum "+tag,ptr:0,arr:0}:{base:x+" "+tag,show:tag[0]==="#"?x:x+" "+tag,ptr:0,arr:0,bare:!tag};
    i=next-1;continue;
   }
   if(this.typedefs.has(x)){type={...this.typedefs.get(x),show:x};continue}
   if(headerTypes.has(x)){type={base:x==="FILE"||x==="va_list"?x:"int",show:x,ptr:0,arr:0};continue}
   break;
  }
  if(!base&&!type)return null;
  return {type:type||{base,show:show.join(" "),ptr:0,arr:0},next:i,typedef,start};
 }
 declarator(i,type){
  let ptr=0,inner=0,name="",at=0,params=null;
  for(;this.text(i)==="*"||this.text(i)==="const"||this.text(i)==="restrict";i++)if(this.text(i)==="*")ptr++;
  if(this.text(i)==="("&&this.text(i+1)==="*"){ // int (*name)(...)
   inner=1;i+=2;if(isName(this.t[i])){name=this.text(i);at=this.t[i].at;i++}
   while(i<this.t.length&&this.text(i)!==")")i++;
   i++;
  }else if(isName(this.t[i])&&!notNames.has(this.text(i))){name=this.text(i);at=this.t[i].at;i++}
  let arr=0;
  for(;this.text(i)==="[";i=this.close(i)+1)arr++;
  const open=i;
  if(this.text(i)==="("){params=[i+1,this.close(i)];i=params[1]+1}
  return {name,at,open,next:i,params,pointer:inner>0,type:{...type,ptr:type.ptr+ptr+(inner&&!params?1:0),arr:type.arr+(inner&&arr?arr-0:arr),fn:!!inner&&!!params}};
 }
 // Every name of one declaration. Returns the index after it.
 declarators(i,type,each,stop=this.t.length){
  while(i<stop){
   const d=this.declarator(i,type);
   if(d.next===i)return i+1;
   i=d.next;
   if(this.text(i)===":")i+=2; // bit field
   if(this.text(i)==="="){d.init=this.t[i+1]?.at;for(i++;i<stop&&this.text(i)!==","&&this.text(i)!==";";i++)if("([{".includes(this.text(i)))i=this.close(i)}
   if(d.name&&each(d,i)===false)return i;
   if(this.text(i)!==",")return this.text(i)===";"?i+1:i;
   i++;
  }
  return i;
 }
 parameters([from,to]){
  const rows=[];
  for(let i=from;i<to;){
   if(this.text(i)==="..."){rows.push({name:"...",type:null});break}
   const s=this.specifier(i);if(!s){i++;continue}
   const d=this.declarator(s.next,s.type);
   if(!(d.type.base==="void"&&!d.type.ptr&&!d.name))rows.push({name:d.name,at:d.at,type:d.type});
   for(i=d.next;i<to&&this.text(i)!==",";i++);
   i++;
  }
  return rows;
 }
 parse(source){
  let fresh=true,pending=null;
  for(let i=0;i<this.t.length;){
   const x=this.text(i),scope=this.scopes.at(-1);
   if(x==="{"){
    const own={from:this.t[i].at,to:Infinity,depth:scope.depth+1};
    if(pending?.params)for(const p of pending.params)if(p.name&&p.type)this.variables.push({...p,scope:own,at:this.t[i].at,parameter:true});
    if(pending?.vars)for(const v of pending.vars)v.scope=own;
    pending=null;this.scopes.push(own);fresh=true;i++;continue;
   }
   if(x==="}"){if(this.scopes.length>1)this.scopes.pop().to=this.t[i].at;fresh=true;i++;continue}
   if(x===";"||x===":"||x==="else"||x==="do"){fresh=true;i++;if(x===";"&&!(pending?.until>i))pending=null;continue}
   if(x==="for"&&this.text(i+1)==="("){
    const end=this.close(i+1),vars=[],s=this.specifier(i+2);
    const own={from:this.t[i].at,to:Infinity,depth:scope.depth+1};
    if(s)this.declarators(s.next,s.type,d=>{const v={name:d.name,type:d.type,at:d.at,scope:own};vars.push(v);this.variables.push(v)},end);
    // Without braces the variable belongs to one statement: its end is the next ";".
    if(this.text(end+1)==="{"){const stop=this.close(end+1);own.to=this.t[stop]?.at??Infinity}
    else{let k=end+1;while(k<this.t.length&&this.text(k)!==";"&&this.text(k)!=="}"&&this.text(k)!=="{")k++;if(this.text(k)==="{")k=this.close(k);own.to=this.t[k]?.end??Infinity}
    i=Math.min(end+1,this.t.length);fresh=true;continue;
   }
   if(fresh){
    fresh=false;
    const s=this.specifier(i);
    if(s&&!["(",".","->","="].includes(this.text(s.next))){
     i=Math.max(i+1,this.declarators(s.next,s.type,(d,after)=>{
      if(s.typedef){this.typedefs.set(d.name,d.type);return}
      if(d.params&&!d.pointer){
       const params=this.parameters(d.params),last=this.t[d.params[1]],body=this.text(after)==="{";
       const signature=source.slice(this.t[s.start].at,last?last.end:undefined).replace(/\s+/g," ").trim();
       if(body||!this.functions.has(d.name))this.functions.set(d.name,{name:d.name,type:d.type,params,signature,at:d.at});
       if(body){pending={params};return false}
       return;
      }
      this.variables.push({name:d.name,type:d.type,at:d.at,init:d.init,scope});
     }));
     fresh=true;continue;
    }
   }
   i++;
  }
  return this;
 }
}
function typeText(type){return type.show+(type.fn?" (*)()":(type.ptr?" "+"*".repeat(type.ptr):"")+"[]".repeat(type.arr))}
function kindOf(type){
 if(!type||type.fn)return "";
 if(type.ptr+type.arr)return type.base==="char"&&type.ptr+type.arr===1?"str":"ptr";
 return type.base;
}
let cache=null;
function analyze(code,lex){
 if(cache?.code===code)return cache.value;
 const masked=lex(code,"c").masked,toks=tokens(masked),p=new Parser(toks).parse(code);
 const macros=[...code.matchAll(/^[ \t]*#[ \t]*define[ \t]+(\w+)(\([^)\n]*\))?[ \t]*([^\n]*)/gm)].map(m=>({name:m[1],signature:m[2]?m[1]+m[2]:"",description:"#define "+m[3].replace(/\/[/*].*/,"").trim(),detail:"",kind:"定数",call:!!m[2]}));
 cache={code,value:{masked,toks,p,macros}};return cache.value;
}
let libraryTypes=null;
function libraryFunction(name){
 if(!libraryTypes)libraryTypes=new Map(library.map(row=>[row.name,new Parser(tokens(row.signature+";")).parse(row.signature).functions.get(row.name)]));
 return libraryTypes.get(name);
}
// Names usable at the caret. Without a caret: every name in the file.
function visible(info,caret){
 const found=new Map();
 for(const v of info.p.variables){
  if(caret!==undefined&&(v.at>=caret||caret<=v.scope.from&&v.scope.depth||caret>v.scope.to))continue;
  const old=found.get(v.name);
  if(!old||v.scope.depth>=old.scope.depth)found.set(v.name,v);
 }
 return [...found.values()];
}
const variableRow=v=>({name:v.name,signature:typeText(v.type).replace(/ ?(\**)(\[\])*$/,(x,p)=>" "+p+v.name+"[]".repeat(v.type.arr)),description:v.parameter?"引数":v.scope.depth?"変数":"どこからでも使える変数",detail:typeText(v.type),kind:"変数",call:false,type:v.type});
function globals(code,keywords,lex,caret){
 const info=analyze(code,lex),rows=new Map(),own=visible(info,caret);
 for(const name of keywords||[])if(notNames.has(name))rows.set(name,{name,kind:"キーワード",signature:"",description:keywordHelp[name]||""});
 for(const row of [...types,...library,...constants,...info.macros])rows.set(row.name,row);
 for(const [name,type] of info.p.typedefs)rows.set(name,{name,signature:"",description:"typedef した型",detail:name===type.show?"":type.show,kind:"型",call:false});
 for(const x of info.p.enums)rows.set(x.name,{name:x.name,signature:"",description:"enum "+x.of,detail:"",kind:"定数",call:false});
 for(const f of info.p.functions.values())if(f.name!=="main")rows.set(f.name,{name:f.name,signature:f.signature,description:"編集中の関数",detail:typeText(f.type),kind:"関数",call:true});
 for(const v of own)rows.set(v.name,variableRow(v));
 // Names the parser could not place. Members and variables of other blocks are not offered.
 const hidden=new Set(["main",...info.p.variables.map(x=>x.name),...[...info.p.structs.values()].flat().map(x=>x.name),...[...info.p.functions.values()].flatMap(f=>f.params.map(x=>x.name)),...[...info.p.structs.keys()].map(x=>x.split(" ")[1])]);
 for(const t of info.toks)if(isName(t)&&!notNames.has(t.text)&&!rows.has(t.text)&&!hidden.has(t.text))rows.set(t.text,{name:t.text,kind:"識別子"});
 return [...rows.values()];
}
const step=t=>t&&(t.arr?{...t,arr:t.arr-1}:t.ptr?{...t,ptr:t.ptr-1}:null);
// The type of an expression: tokens from..to. Operators after the first value are ignored.
function typeOf(info,toks,from,to,caret){
 const p=info.p,text=i=>i<to?toks[i]?.text:undefined;
 const close=i=>{let d=0;for(;i<to;i++){if("([".includes(text(i)))d++;else if(")]".includes(text(i))&&!--d)return i}return to};
 const value=i=>{
  if(text(i)==="*"){return step(value(i+1))}
  if(text(i)==="&"){const t=value(i+1);return t&&{...t,ptr:t.ptr+1}}
  let t=null;
  if(text(i)==="("){
   const end=close(i),sub=new Parser(toks.slice(i+1,end));sub.structs=p.structs;sub.typedefs=p.typedefs;
   const s=sub.specifier(0);
   if(s){const cast=sub.declarator(s.next,s.type).type;if(text(end+1)!==undefined&&!["->",".","["].includes(text(end+1)))return cast;t=cast}
   else t=typeOf(info,toks,i+1,end,caret);
   i=end+1;
  }else if(isName(toks[i])){
   const name=text(i),v=visible(info,caret).find(x=>x.name===name),f=p.functions.get(name)||libraryFunction(name);
   t=v?v.type:f?{...f.type,fn:true}:null;i++;
  }
  for(;t&&i<to;){
   const x=text(i);
   if(x==="["){t=step(t);i=close(i)+1}
   else if(x==="("){t={...t,fn:false};i=close(i)+1}
   else if(x==="."||x==="->"){t=p.structs.get(t.base)?.find(m=>m.name===text(i+1))?.type??null;i+=2}
   else break;
  }
  return t;
 };
 return value(from);
}
// The call around the caret: name, argument index, and where it opens.
function callAt(toks,count){
 let depth=0,arg=0;
 for(let i=count-1;i>=0;i--){
  const x=toks[i].text;
  if(")]}".includes(x))depth++;
  else if("([{".includes(x)){if(depth){depth--;continue}if(x!=="("||!isName(toks[i-1])||notNames.has(toks[i-1].text))return null;return {name:toks[i-1].text,arg,open:toks[i].at}}
  else if(!depth&&x===",")arg++;
  else if(!depth&&x===";")return null;
 }
 return null;
}
const formatIndex={printf:0,scanf:0,fprintf:1,fscanf:1,sprintf:1,sscanf:1,snprintf:2};
function conversions(text,scan){
 return [...text.matchAll(/%(?:%|[-+ #0]*(\*|\d+)?(?:\.(\*|\d+))?(hh|h|ll|l|z|j|t|L)?([a-zA-Z]|\[\^?\]?[^\]]*\]))/g)].filter(m=>m[0]!=="%%").flatMap(m=>{
  if(scan&&m[1]==="*")return [];
  const c=m[4][0],kind="diuxXo".includes(c)?"int":"fFeEgGaA".includes(c)?"float":c==="c"?"char":c==="s"||c==="["?"str":"ptr";
  return [...(!scan&&m[1]==="*"?["int"]:[]),...(m[2]==="*"?["int"]:[]),kind];
 });
}
// What the argument at the caret should be: {kind, address, type}.
function expected(code,info,call){
 if(!call)return null;
 const at=formatIndex[call.name];
 if(at!==undefined&&call.arg>at){
  const scan=call.name.endsWith("scanf"),strings=[...code.slice(call.open).matchAll(/"((?:\\.|[^"\\\n])*)"/g)];
  // The format is made of the strings before the first comma that follows them.
  let format="",end=-1;
  for(const s of strings){if(at===1&&call.name==="sscanf"&&end<0&&/^\s*$/.test(code.slice(call.open+1,call.open+s.index))){end=-2;continue}if(end>=0&&/\S/.test(code.slice(call.open+end,call.open+s.index)))break;format+=s[1];end=s.index+s[0].length}
  const kind=conversions(format,scan)[call.arg-at-1];
  return kind?{kind,address:scan&&kind!=="str"}:null;
 }
 const param=(info.p.functions.get(call.name)||libraryFunction(call.name))?.params[call.arg];
 return param?.type?{kind:kindOf(param.type),type:param.type,address:false}:null;
}
function fits(want,type){
 const kind=kindOf(type);
 if(want.address)return false;
 if(want.kind==="ptr")return want.type?type.ptr+type.arr>0&&(want.type.base==="void"||want.type.base===type.base)&&!type.fn:kind==="ptr"||kind==="str";
 if(want.kind==="str")return kind==="str";
 if(want.kind==="int"||want.kind==="char")return kind==="int"||kind==="char";
 if(want.kind==="float")return kind==="float"||!!want.type&&kind==="int";
 return !!want.kind&&kind===want.kind;
}
function wantsAddress(want,type){
 if(type.ptr+type.arr||type.fn)return false;
 if(want.address)return want.kind==="char"?type.base==="char":want.kind===type.base;
 return want.kind==="ptr"&&want.type&&want.type.ptr===1&&!want.type.arr&&want.type.base===type.base&&type.base!=="void";
}
const memberRow=(m,extra={})=>({name:m.name,signature:typeText(m.type)+" "+m.name,description:"",detail:typeText(m.type),kind:"メンバー",call:false,...extra});
/* Suggestions for a place. Returns undefined to use every name, null for none,
   or {start,end,word,rows,extra}: rows replaces the pool and extra comes first. */
function context(code,caret,start,end,state,lex,force){
 const prefix=code.slice(0,caret),line=prefix.slice(prefix.lastIndexOf("\n")+1),word=code.slice(start,caret);
 const directive=line.match(/^([ \t]*)(#[ \t]*(\w*))$/)||line.match(/^([ \t]*)(#[ \t]*include[ \t]*<?([\w./]*))$/);
 if(directive&&state.context!=="comment"){
  const at=caret-directive[2].length,rest=code.slice(caret).match(/^[\w.]*>?/)[0],typed=directive[3],include=/include/.test(directive[2]);
  const used=new Set([...code.matchAll(/^[ \t]*#[ \t]*include[ \t]*<([^>\n]+)>/gm)].map(m=>m[1]));
  const text=typed&&!include?typed:"",filter=include?(typed==="include"?"":typed):"";
  const rows=[];
  if(!text||"include".startsWith(text))for(const [h,d] of headers)if(!used.has(h)&&h.startsWith(filter))rows.push({name:"#include <"+h+">",insert:"#include <"+h+">"+(!include&&!code.slice(caret+rest.length).trim()&&!code.slice(caret+rest.length).includes("\n")?"\n":""),signature:"",description:d,detail:"ヘッダ",kind:"ヘッダ",call:false});
  if(!include)for(const [n,i,d] of [["define","#define «NAME» 100","値に名前を付ける"],["ifdef","#ifdef «NAME»\n\n#endif","名前が決めてあるときだけ使う"],["ifndef","#ifndef «NAME»\n\n#endif","名前が決めていないときだけ使う"]])if(n.startsWith(text))rows.push({name:"#"+n,insert:i,signature:"",description:d,detail:"",kind:"前処理",call:false});
  return rows.length?{start:at,end:caret+rest.length,word:"",rows}:null;
 }
 if(/^[ \t]*#/.test(line)&&!/^[ \t]*#[ \t]*define[ \t]+\w+(\([^)]*\))?[ \t]/.test(line))return null;
 if(state.inside){
  if(state.context==="comment")return null;
  const back=prefix.match(/\\+$/)?.[0].length||0;
  if(back%2)return {start:caret-1,end:caret,word:"\\",rows:escapes};
  const part=prefix.match(/%[-+ #0]*\d*(?:\.\d*)?(?:hh|h|ll|l|z)?$/)?.[0];
  if(!part||state.context!=='"'||(prefix.slice(0,-part.length).match(/%*$/)[0].length%2))return null;
  const info=analyze(code,lex),count=info.toks.filter(t=>t.at<caret).length,call=callAt(info.toks,count);
  if(!call||formatIndex[call.name]!==call.arg)return null;
  return {start:caret-part.length,end:caret,word:part,rows:call.name.endsWith("scanf")?scanfSpecs:printfSpecs};
 }
 if(/^\d/.test(word))return null;
 const info=analyze(code,lex),toks=info.toks;
 const count=toks.filter(t=>t.at<start).length,last=toks[count-1]?.text;
 // Members: a.b, p->b, f(x)[1].b, {.b = 1}
 if(last==="."||last==="->"){
  const op=toks[count-1];let i=count-2;
  if(last==="."&&(toks[i]?.text==="{"||toks[i]?.text===",")){
   let d=0,k=i;for(;k>=0;k--){const x=toks[k].text;if(")]}".includes(x))d++;else if("([{".includes(x)){if(!d)break;d--}}
   const v=info.p.variables.find(x=>x.init===toks[k]?.at);
   return v&&info.p.structs.has(v.type.base)?{rows:info.p.structs.get(v.type.base).map(m=>memberRow(m)),word}:null;
  }
  const stop=i+1;
  for(;i>=0;i--){
   const x=toks[i].text;
   if(x===")"||x==="]"){let d=0;for(;i>=0;i--){if(")]".includes(toks[i].text))d++;else if("([".includes(toks[i].text)&&!--d)break}
    if(i>0&&(toks[i-1].text===")"||toks[i-1].text==="]"||isName(toks[i-1])&&!notNames.has(toks[i-1].text)))continue;
    break}
   if(!isName(toks[i]))return null;
   if(toks[i-1]?.text==="."||toks[i-1]?.text==="->"){i--;continue}
   break;
  }
  const type=typeOf(info,toks,Math.max(0,i),stop,start);
  if(!type){
   const all=[...info.p.structs.values()].flat();
   return all.length?{rows:all.map(m=>memberRow(m)),word}:null;
  }
  const members=info.p.structs.get(type.base);
  if(!members)return null;
  const depth=type.ptr+type.arr,right=depth===1&&!type.arr?"->":depth===0?".":null;
  if(right===last)return {rows:members.map(m=>memberRow(m)),word};
  const fix=right?right:type.arr===1&&!type.ptr?"[«0»].":type.arr===1&&type.ptr===1?"[«0»]->":"";
  if(!fix)return null;
  const why=right==="->"?"ポインタなので . ではなく -> を使います":right==="."?"ポインタではないので -> ではなく . を使います":"配列なので [番号] が必要です";
  return {start:op.at,end,word,rows:members.map(m=>memberRow(m,{label:fix.replace(/[«»]/g,"")+m.name,insert:fix+m.name,description:why}))};
 }
 // "struct " is followed by a tag.
 if(last==="struct"||last==="union"||last==="enum"){
  const rows=[...info.p.structs.keys()].map(x=>x.split(" ")).filter(x=>x[0]===last&&x[1][0]!=="#"&&x[1]!==word).map(x=>({name:x[1],signature:"",description:x[0]+" "+x[1],detail:"",kind:"型",call:false}));
  return rows.length&&(word||force)?{rows,word}:null;
 }
 // After a type comes a new name: do not disturb.
 let begin=count,depth=0;
 for(;begin>0;begin--){const x=toks[begin-1].text;if(x===";"||x==="{"||x==="}"||x==="("&&!depth)break;if(x===")")depth++;else if(x==="(")depth--}
 const sub=new Parser(toks.slice(0,count));sub.structs=new Map(info.p.structs);sub.typedefs=info.p.typedefs;
 const outer=!info.p.scopes.some(x=>x.depth&&x.from<start)?0:visibleDepth(toks,count);
 const naming=from=>{
  const s=sub.specifier(from);if(!s)return false;
  let i=s.next;
  for(;;){
   while(["*","const"].includes(sub.text(i)))i++;
   if(i>=count)return i===s.next&&/^(unsigned|signed|long|short|const|static|extern|typedef|inline)$/.test(toks[count-1]?.text)?"type":"name";
   const d=sub.declarator(i,s.type);if(d.next===i)return false;
   i=d.next;
   if(sub.text(i)==="="){for(i++;i<count&&sub.text(i)!==",";i++)if("([{".includes(sub.text(i)))i=sub.close(i)}
   if(sub.text(i)!==","||i>=count)return false;
   i++;
  }
 };
 let comma=begin;
 if(toks[begin-1]?.text==="(")for(let k=begin,d=0;k<count;k++){const x=toks[k].text;if("([{".includes(x))d++;else if(")]}".includes(x))d--;else if(x===","&&!d)comma=k+1}
 const place=begin<count?naming(begin)||comma!==begin&&comma<count&&naming(comma):"";
 if(place==="name"){
  if(!outer&&!info.p.functions.has("main")&&word&&"main".startsWith(word)&&toks[begin].text==="int")return {rows:[{...snippets.find(x=>x.name==="main"),insert:"main(void) {\n    |\n    return 0;\n}"}],word};
  return force?undefined:null;
 }
 if(place==="type")return word||force?{rows:types,word}:null;
 // Arguments: what the format or the parameter asks for comes first.
 const call=callAt(toks,count),want=expected(code,info,call);
 if(want){
  const own=visible(info,start),extra=[],skip=new Set(),amp=last==="&";
  const ready=last==="("||last===","||amp;
  if(ready)for(const v of own){
   if(wantsAddress(want,v.type)){if(amp)extra.push({...variableRow(v),first:true});else{extra.push({...variableRow(v),label:"&"+v.name,insert:"&"+v.name,description:"アドレスを渡す（値を書きこんでもらう）",first:true});skip.add(v.name)}}
   else if(!amp&&fits(want,v.type)){extra.push({...variableRow(v),first:true});skip.add(v.name)}
  }
  extra.reverse(); // the nearest variable first
  if(extra.length&&(word||force||ready))return {extra,skip,word,only:!word&&!force};
 }
 if(!word&&last==="&"&&!force)return null;
 if(last==="case"&&info.p.enums.length)return {extra:info.p.enums.map(x=>({name:x.name,signature:"",description:"enum "+x.of,detail:"",kind:"定数",call:false,first:true})),skip:new Set(info.p.enums.map(x=>x.name)),word,only:!word};
 // A ready-made block belongs at the start of a statement.
 if(word&&(begin===count||["else","do",":",")"].includes(last)&&/^[ \t]*$/.test(code.slice(code.lastIndexOf("\n",start-1)+1,start)))){
  const inside=visibleDepth(toks,count)>0,main=info.p.functions.has("main");
  return {extra:snippets.filter(x=>x.top?!inside&&!main:true),word};
 }
}
function visibleDepth(toks,count){let d=0;for(let i=0;i<count;i++)if(toks[i].text==="{")d++;else if(toks[i].text==="}")d=Math.max(0,d-1);return d}
const api={library,constants,types,snippets,headers,globals,context,allHeaders:new Set([...library,...constants,...types].map(x=>x.detail).filter(Boolean))};
if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.KakisuteC=api;
})(globalThis);
