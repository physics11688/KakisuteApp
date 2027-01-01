"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs");
const engine=require("../web/completion.js"),C=require("../web/completion-c.js");
const keywords="auto break case char const continue default do double else enum extern float for goto if int long register return short signed sizeof static struct switch typedef union unsigned void volatile while".split(" ");
// The caret is at ‸.
function at(text,force=false){
 const caret=text.indexOf("‸"),code=text.replace("‸","");
 const r=engine.complete("c",code,caret,keywords,force);
 return {code,r,names:r?r.rows.map(x=>x.label||x.name):[],accept(name){
  const row=r.rows.find(x=>(x.label||x.name)===name);assert.ok(row,name+" in "+this.names);
  return engine.acceptEdit("c",code,r.start,r.end,row);
 }};
}
const program=`#include <stdio.h>
struct Pos { int x, y; };
typedef struct Player { char name[20]; int hp; struct Pos pos; struct Player *next; } Player;
enum Color { RED, GREEN };
#define SIZE 10
int counter;
int add(int a, int b) { int local = a; return local + b; }
void swap(int *a, int *b) { int t = *a; *a = *b; *b = t; }
Player *find(int id);
`;
const main=body=>program+"int main(void) {\n    Player hero, *p = &hero, team[3];\n    int score = 0; double rate; char word[20];\n    "+body+"\n    return 0;\n}\n";
test("members follow the type",()=>{
 const all=["name","hp","pos","next"];
 for(const s of ["hero.‸","p->‸","team[0].‸","team[score + 1].‸","find(3)->‸","p->next->‸","(*p).‸","(&hero)->‸","((Player *)p)->‸","p->next->next->‸","score = hero.‸"])assert.deepEqual(at(main(s)).names,all,s);
 for(const s of ["hero.pos.‸","p->pos.‸","team[1].next->pos.‸"])assert.deepEqual(at(main(s)).names,["x","y"],s);
 assert.deepEqual(at(main("p->h‸")).names,["hp"]);
 assert.deepEqual(at(main("struct Pos q = {.‸")).names,["x","y"]);
 assert.equal(at(main("score.‸")).r,null);assert.equal(at(main("rate = 3.‸")).r,null);
});
test("the wrong one of . and -> is corrected",()=>{
 assert.match(at(main("p.‸")).accept("->hp").text,/ p->hp\n/);
 assert.match(at(main("p.h‸")).accept("->hp").text,/ p->hp\n/);
 assert.match(at(main("hero->‸")).accept(".hp").text,/ hero\.hp\n/);
 assert.match(at(main("team.‸")).accept("[0].hp").text,/ team\[0\]\.hp\n/);
});
test("names follow the scope and show their types",()=>{
 const {r,names}=at(main("sc‸"));
 assert.equal(r.rows.find(x=>x.name==="score").detail,"int");assert.ok(names.includes("scanf"));
 assert.ok(!at(main("lo‸")).names.includes("local"));assert.ok(at(main("cou‸")).names.includes("counter"));
 const inner=at(program+"int main(void) {\n for (int index = 0; index < 3; index++) { ind‸ }\n}").names;assert.ok(inner.includes("index"));
 assert.ok(!at(program+"int main(void) {\n for (int index = 0; index < 3; index++) { }\n ind‸\n}").names.includes("index"));
 assert.ok(at("int f(int width) {\n return wi‸").names.includes("width"));
 assert.equal(at("int f(int width) {\n return wi‸").names[0],"width");
 assert.ok(at(main("SI‸")).names.includes("SIZE"));assert.ok(at(main("RE‸")).names.includes("RED"));
 assert.ok(at(main("Pl‸")).names.includes("Player"));
});
test("arguments prefer what fits",()=>{
 assert.deepEqual(at(main('scanf("%d", ‸)')).names,["&score","&counter"]);
 assert.match(at(main('scanf("%d", sc‸)')).accept("&score").text,/scanf\("%d", &score\)/);
 assert.deepEqual(at(main('scanf("%d", &‸)')).names,["score","counter"]);
 assert.deepEqual(at(main('scanf("%d %lf", &score, ‸)')).names,["&rate"]);
 assert.deepEqual(at(main('scanf("%19s", ‸)')).names,["word"]);
 assert.deepEqual(at(main('printf("%d %.1f %s\\n", score, ‸)')).names,["rate"]);
 assert.deepEqual(at(main('printf("%d%% %s\\n", score, ‸)')).names,["word"]);
 assert.deepEqual(at(main("strlen(‸)")).names,["word"]);
 assert.deepEqual(at(main("swap(‸)")).names,["&score","&counter"]);
 assert.equal(at(main("add(sc‸)")).names[0],"score");
});
test("conversions, escapes and headers",()=>{
 assert.ok(at(main('printf("%‸")')).names[0].startsWith("%d"));
 assert.ok(at(main('printf("%.‸")')).names[0].startsWith("%.2f"));
 assert.ok(at(main('scanf("%l‸")')).names.some(x=>x.startsWith("%lf")));
 assert.equal(at(main('printf("%%‸")')).r,null);assert.equal(at(main('puts("%‸")')).r,null);
 assert.ok(at(main('printf("a\\‸")')).names[0].startsWith("\\n"));
 assert.equal(at(main('printf("abc‸")')).r,null);assert.equal(at("// printf(\"%‸").r,null);
 assert.equal(at("#inc‸").accept("#include <stdio.h>").text,"#include <stdio.h>\n");
 assert.equal(at("#include <ma‸").accept("#include <math.h>").text,"#include <math.h>");
 assert.equal(at("#include <ma‸>\n").accept("#include <math.h>").text,"#include <math.h>\n");
 assert.ok(!at("#include <stdio.h>\n#‸").names.includes("#include <stdio.h>"));
});
test("new names are left alone",()=>{
 for(const s of ["int pri‸","int a, pri‸","int a = 1, pri‸","char *str‸","Player he‸","for (int i‸"])assert.equal(at(main(s)).r,null,s);
 for(const s of ["int f(int pri‸","int f(int a, double str‸"])assert.equal(at(s).r,null,s);
 assert.ok(at(main("int a = sco‸")).names.includes("score"));
 assert.ok(at(main("unsigned i‸")).names.includes("int"));
 assert.ok(at(main("struct P‸")).names.includes("Pos"));
 assert.ok(at(main("score * sc‸")).names.includes("score"));
});
test("ready-made blocks",()=>{
 const m=at("int ma‸");assert.equal(m.accept("int main(void)").text,"int main(void) {\n    \n    return 0;\n}");
 assert.ok(at("ma‸").names.includes("int main(void)"));assert.ok(!at(main("ma‸")).names.includes("int main(void)"));
 const e=at("int main(void) {\n    pri‸\n}").accept('printf("…\\n");');
 assert.equal(e.text,'#include <stdio.h>\nint main(void) {\n    printf("\\n");\n}');assert.equal(e.text.slice(e.start,e.start+2),"\\n");
 assert.ok(!at(main("score = fo‸")).names.includes("for くり返し"));
});
test("constants, hover and signature help",()=>{
 assert.equal(at(main("INT_M‸")).r.rows[0].detail,"limits.h");
 const code=main("score = add(1, 2);");
 assert.equal(engine.lookup("c",code,code.indexOf("score =")+1).signature,"int score");
 const s=code.slice(0,code.indexOf("2);"));assert.equal(engine.signature("c",s,s.length).signature,"int add(int a, int b)");
});
test("unfinished code never fails",()=>{
 const code=main('if (score > 3 && p->hp) { printf("%d", score); } int (*fp)(int, int) = add; int grid[3][3] = {{1,2},{3}};');
 for(let i=0;i<=code.length;i++){engine.complete("c",code,i,keywords,i%2===0);engine.complete("c",code.slice(0,i),i,keywords);engine.signature("c",code.slice(0,i),i,keywords)}
 for(const s of ["struct {","struct A { int","enum {","typedef","int (","int (*","for (","{{{","}}}","a[","(((","int f(","struct A a = {.","*","&","->",".","#","#include"])engine.complete("c",s,s.length,keywords,true);
});
test("the library agrees with the built-in interpreter",()=>{
 const source=fs.readFileSync(__dirname+"/../pycc/pycc.py","utf8");
 for(const row of C.library)assert.match(source,new RegExp("\\b"+row.name.replace(/f$/,"f?")+"\\b"),row.name);
 for(const [h] of C.headers)assert.ok(source.includes("'"+h+"'"),h);
});
test("completion is quick in a long program",()=>{
 const body=Array.from({length:300},(_,i)=>"int f"+i+"(int a, int b) {\n    int c = a + b;\n    for (int i = 0; i < c; i++) printf(\"%d\\n\", i);\n    return c;\n}\n").join("");
 const t=performance.now();for(let i=0;i<5;i++)at(body+"int main(void) { int v"+i+" = f2‸");
 assert.ok((performance.now()-t)/5<150,String((performance.now()-t)/5));
});
