"use strict";
// Python, Java and Go: what a value is, and what is offered for it.
const test=require("node:test"),assert=require("node:assert/strict");
const engine=require("../web/completion.js"),data=require("../web/completion-data.js");
// § marks the caret.
const at=(lang,text,force=false)=>{const caret=text.indexOf("§");return engine.complete(lang,text.replace("§",""),caret,[],force)};
const names=(lang,text)=>at(lang,text)?.rows.map(x=>x.name)??[];
const detail=(lang,text,name)=>at(lang,text)?.rows.find(x=>x.name===name)?.detail;
const accept=(lang,text,pick)=>{const caret=text.indexOf("§"),code=text.replace("§",""),c=engine.complete(lang,code,caret,[],false),row=c.rows.find(x=>x.name===pick||x.label===pick);assert.ok(row,pick);const e=engine.acceptEdit(lang,code,c.start,c.end,row);return {...e,shown:e.text.slice(0,e.start)+"§"+e.text.slice(e.end)}};
const java=body=>"import java.util.*;\nclass Dog { String name; int age; Dog(String n) { name = n; } String bark() { return name; } }\npublic class Main {\n    static int add(int a, int b) { return a + b; }\n    public static void main(String[] args) {\n        "+body+"\n    }\n}\n";
const go=body=>"package main\n\nimport (\n\t\"fmt\"\n\t\"strconv\"\n\t\"time\"\n)\n\ntype Person struct {\n\tName string\n\tAge  int\n}\n\nfunc (p *Person) Hello(n int) string { return p.Name }\nfunc two() (int, error) { return 1, nil }\n\nfunc main() {\n\t"+body+"\n}\n";

test("Python values keep their kind through calls, loops and indexes",()=>{
 for(const [code,name] of [
  ["input().§","split"],["a = input().split()\na[0].§","upper"],["a = input().split()\na.§","append"],["\"abc\".§","replace"],["f\"{1}\".§","upper"],
  ["d = {\"a\": \"x\"}\nfor k, v in d.items():\n    v.§","upper"],["for i, w in enumerate(input().split()):\n    w.§","strip"],["with open(\"a\") as f:\n    f.§","readline"],
  ["import random\nx = random.choice([\"a\"])\nx.§","upper"],["def f():\n    return [1]\nf().§","append"],["class A:\n    def __init__(self):\n        self.items = []\na = A()\na.items.§","append"],
  ["x = {1, 2}\nx.§","add"],["import datetime as dt\nnow = dt.datetime.now()\nnow.§","strftime"],["import os\nos.path.§","exists"],["def f(s: str):\n    s.§","upper"],["x = sorted(\"abc\")\nx.§","append"]])
  assert.ok(names("py",code).includes(name),code);
 assert.equal(detail("py","total = sum([1, 2]) / 2\ntot§","total"),"float");
 assert.equal(detail("py","nums = list(map(int, input().split()))\nnu§","nums"),"list[int]");
 assert.equal(detail("py","a, count = map(int, input().split())\ncou§","count"),"int");
});
test("Java variables offer the members of their declared type, in their block only",()=>{
 for(const [body,name] of [
  ["String s = \"a\"; s.§","length"],["int[] a = {1}; a.§","length"],["Map<String, Integer> m = new HashMap<>(); m.§","put"],["ArrayList<String> xs = new ArrayList<>(); xs.get(0).§","toUpperCase"],
  ["Random r = new Random(); r.§","nextInt"],["Dog d = new Dog(\"a\"); d.§","bark"],["Dog d = new Dog(\"a\"); d.bark().§","length"],["var s = \"a,b\".split(\",\"); s[0].§","trim"],
  ["StringBuilder b = new StringBuilder(); b.append(1).§","reverse"],["for (Map.Entry<String, Integer> e : m.entrySet()) { e.§ }","getKey"],["Character.§","isDigit"],["try { } catch (Exception e) { e.§ }","getMessage"],["new Dog(\"a\").§","age"]])
  assert.ok(names("java",java(body)).includes(name),body);
 assert.equal(detail("java",java("double price = 1.5; pri§"),"price"),"double");
 assert.ok(!names("java",java("for (int index = 0; index < 3; index++) { } ind§")).includes("index"));
 assert.ok(names("java",java("for (int index = 0; index < 3; index++) { ind§ }")).includes("index"));
 assert.ok(names("java",java("ad§")).includes("add"));
});
test("Go variables, structs and results",()=>{
 for(const [body,name] of [["p := Person{}\n\tp.§","Hello"],["ps := []Person{{\"a\", 1}}\n\tps[0].§","Name"],["now := time.Now()\n\tnow.§","Year"],["for _, q := range []Person{} {\n\t\tq.§\n\t}","Age"],["_, err := two()\n\terr.§","Error"],["q := &Person{}\n\tq.§","Age"]])
  assert.ok(names("go",go(body)).includes(name),body);
 assert.equal(detail("go",go("num, err := strconv.Atoi(\"5\")\n\tnu§"),"num"),"int");
 assert.equal(detail("go",go("table := map[string]int{}\n\ttab§"),"table"),"map[string]int");
 assert.ok(!names("go",go("if true {\n\t\tinside := 1\n\t}\n\tinsi§")).includes("inside"));
 assert.deepEqual(names("go",go("p := Person{Name: \"a\", A§}")).slice(0,1),["Age"]);
});
test("places inside strings",()=>{
 assert.deepEqual(names("py","name = \"a\"\nprint(f\"こんにちは{na§}\")"),["name"]);
 assert.ok(names("py","name = \"a\"\nprint(f\"{name.§}\")").includes("upper"));
 assert.ok(names("py","x = 1.5\nprint(f\"{x:§}\")").includes(".2f"));
 assert.equal(at("py","x = 1\nprint(f\"{{x§}}\")"),null);assert.equal(at("py","x = 1\nprint(\"{x§}\")"),null);
 assert.ok(names("java",java("System.out.printf(\"%§\");")).includes("%d"));assert.ok(names("go",go("fmt.Printf(\"%§\")")).includes("%v"));
 assert.equal(at("java",java("System.out.println(\"%§\");")),null);
 assert.ok(names("go","package main\n\nimport \"§").includes("math"));
 assert.equal(accept("go","package main\n\nimport \"ma§\"","math").shown,"package main\n\nimport \"math§\"");
});
test("choosing adds what the program needs",()=>{
 assert.equal(accept("java","public class Main {\n    Arr§\n}","ArrayList").shown,"import java.util.ArrayList;\n\npublic class Main {\n    ArrayList§\n}");
 assert.equal(accept("java",java("Scanner sc = new §"),"Scanner").added.length,0);
 assert.match(accept("java",java("Scanner sc = new §"),"Scanner").shown,/new Scanner\(System\.in\)§/);
 assert.match(accept("go","package main\n\nfunc main() {\n\tprintl§\n}","println").shown,/^package main\n\nimport "fmt"\n\nfunc main\(\) \{\n\tfmt\.Println\(§\)/);
 assert.match(accept("py","dic§","さいころ").text,/^import random\n\ndice = random/);
 assert.equal(accept("py","print(1, en§)","end=").shown,"print(1, end=§)");
});
test("names being made up are left alone",()=>{
 for(const [lang,text] of [["java",java("int co§")],["java",java("String na§")],["go",go("var x§")],["go","package main\n\nfunc ma§"],["py","def pri§"]])assert.equal(at(lang,text),null,text);
});
test("Japanese words find the command",()=>{
 assert.ok(names("py","入力§").includes("input"));assert.ok(names("py","四捨五入§").includes("round"));assert.ok(names("java",java("入力§")).includes("scan"));assert.ok(names("go",go("くり返し§")).includes("for"));
});
test("every row is explained, and typing anywhere is safe and quick",()=>{
 for(const lang of ["py","java","go"])for(const group of ["members","statics","types"])for(const rows of Object.values(data[lang][group]||{}))if(Array.isArray(rows))for(const x of rows)assert.ok(x.name&&x.description,x.name);
 const broken=["a = a + b\nb = b + a\na.","x = (((","for i in ","class A(\n def f(self,\n self.x = self.","f(\"","{{{[[[","def f(:\n return f()\nf()."];
 const samples={py:broken.concat(data.snippets.py.map(x=>x.insert.replace(/[|«»]/g,""))),java:[java("Dog d = new Dog(\"a\"); int[] a = {1}, b; for (var x : a) { d.bark(). }")],go:[go("p := Person{\"a\", 1}\n\tfor i, v := range p.Name {\n\t\tfmt.Println(i, v.)\n\t}")]};
 let count=0;const start=performance.now();
 for(const lang in samples)for(const s of samples[lang])for(let i=0;i<=s.length;i++)for(const code of [s,s.slice(0,i)]){engine.complete(lang,code,i,[],i%2===0);engine.signature(lang,code,i);count++}
 assert.ok((performance.now()-start)/count<20);
 const long="x = 0\n"+"x = x + y\ny = x * 2\n".repeat(400)+"x.",t=performance.now();engine.complete("py",long,long.length,[],true);assert.ok(performance.now()-t<1500);
});
