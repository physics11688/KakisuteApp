"use strict";
// Works out what kind of value a name or an expression holds in Python, Java
// and Go, so that "x." offers what x can really do. Nothing is ever executed.
// Types are written list<int>, dict<str,int>, arr<int>, slice<Person>; "@math"
// is a module or a class itself.
(function(root){
const data=typeof module!=="undefined"&&module.exports?require("./completion-data.js"):root.KakisuteData;
const own=Object.hasOwn,word="[\\p{L}_$][\\p{L}\\p{N}_$]*";
const esc=s=>s.replace(/[.*+?^${}()|[\]\\]/g,"\\$&");
// Same length as the text: literals become ", comments become spaces.
function mask(text,lang,lex){
 const a=lex(text,lang).masked,b=lex(text,lang,true).masked;let out="";
 for(let i=0;i<a.length;i++)out+=a[i]===" "&&b[i]==="x"&&text[i]!=="x"||a[i]===" "&&b[i]==="x"&&text[i]==="x"?'"':a[i];
 return out;
}
// Cut at commas that are not inside brackets. Gives [start, end] pairs.
function pieces(m,separator=","){
 const list=[];let depth=0,from=0;
 for(let i=0;i<m.length;i++){const c=m[i];if("([{".includes(c))depth++;else if(")]}".includes(c))depth--;else if(c===separator&&!depth){list.push([from,i]);from=i+1}}
 list.push([from,m.length]);return list;
}
function splitType(t){return pieces(t.replace(/[<>]/g,c=>c==="<"?"(":")")).map(([a,b])=>t.slice(a,b).trim())}
const base=t=>t.replace(/<.*$/,"");
const args=t=>{const k=t.match(/^[^<]*<(.*)>$/);return k?splitType(k[1]):[]};
function close(m,i){let depth=0;for(let k=i;k<m.length;k++){if("([{".includes(m[k]))depth++;else if(")]}".includes(m[k])&&!--depth)return k}return -1}
// ---- reading the program ----
function javaType(t){
 t=t.trim().replace(/\s+/g,"").replace(/^(?:java\.util\.|java\.time\.)/,"");let n=0;
 while(t.endsWith("[]")){t=t.slice(0,-2);n++}
 if(t.endsWith("...")){t=t.slice(0,-3);n++}
 for(;n;n--)t="arr<"+t+">";
 return t;
}
function goType(t){
 t=t.trim();let k;
 if(t.startsWith("("))return "tuple<"+pieces(t.slice(1,-1)).map(([a,b])=>t.slice(1,-1).slice(a,b).trim()).map(x=>goType(x.replace(/^\w+\s+(?=\S)/,""))).join(",")+">";
 if(t.startsWith("*")||t.startsWith("&"))return goType(t.slice(1));
 if(k=t.match(/^(?:\[\d*\]|\.\.\.)(.+)$/))return "slice<"+goType(k[1])+">";
 if(t.startsWith("map[")){const e=close(t,3);return e<0?"":"map<"+goType(t.slice(4,e))+","+goType(t.slice(e+1))+">"}
 return t.replace(/\s.*$/,"");
}
function goResult(signature){const at=signature.indexOf("("),e=at<0?-1:close(signature,at),t=e<0?"":signature.slice(e+1).trim();return t?goType(t):""}
function show(lang,t){
 if(!t||t[0]==="@"||t==="None")return "";
 if(lang==="py")return t.replace(/iter</g,"並び<").replace(/<([^<>]*)>/g,"[$1]").replace(/<([^<>]*)>/g,"[$1]").replaceAll("<","[").replaceAll(">","]").replaceAll(",",", ");
 const b=base(t),a=args(t);
 if(b==="arr")return show(lang,a[0])+"[]";
 if(b==="slice")return "[]"+show(lang,a[0]);
 if(lang==="go"&&b==="map")return "map["+show(lang,a[0])+"]"+show(lang,a[1]);
 if(b==="tuple")return "("+a.map(x=>show(lang,x)).join(", ")+")";
 return a.length?b+"<"+a.map(x=>show(lang,x)).join(", ")+">":b;
}
const javaSkip=/^(?:return|new|else|import|package|throw|throws|case|class|interface|enum|record|extends|implements|instanceof|static|public|private|protected|abstract|do|goto|assert|break|continue|void|if|for|while|switch|final|yield)$/;
// { kind, name, type?, expr? [start,end], unpack, from, to, pos }
function read(lang,code,m){
 const names=[],types=new Map(),functions=new Map();
 const blocks=[],stack=[];
 if(lang!=="py")for(let i=0;i<m.length;i++){
  if(m[i]==="{"){const b={from:i,to:m.length,up:stack.at(-1)};stack.push(b);blocks.push(b)}
  else if(m[i]==="}"&&stack.length)stack.pop().to=i;
 }
 const around=pos=>{let best=null;for(const b of blocks)if(b.from<pos&&pos<=b.to&&(!best||b.from>best.from))best=b;return best};
 // A name in ( ) belongs to the block that follows.
 const following=pos=>{let depth=0;for(let i=pos;i<m.length;i++){if("([".includes(m[i]))depth++;else if(")]".includes(m[i])){if(depth)depth--;else{const k=m.slice(i+1).match(/^[^;{}\n]*\{/);return k?blocks.find(b=>b.from===i+k[0].length):around(pos)}}else if(m[i]==="{"&&!depth)return blocks.find(b=>b.from===i);else if(m[i]==="}")return around(pos)}return around(pos)};
 const inParens=pos=>{let depth=0;for(let i=pos-1;i>=0;i--){if(m[i]===")")depth++;else if(m[i]==="("){if(!depth)return true;depth--}else if("{}".includes(m[i])||m[i]===";"&&!/\bfor\s*\([^)]*$/.test(m.slice(Math.max(0,i-200),i+1)))return false}return false};
 const put=(name,pos,more={})=>{if(name!=="_"&&!/^\d/.test(name))names.push({name,pos,from:0,to:Infinity,...more})};
 if(lang==="py"){
  const lines=[];let at=0;for(const s of m.split("\n")){lines.push({s,at,indent:s.match(/^[ \t]*/)[0].length});at+=s.length+1}
  const bodyEnd=i=>{let j=i+1;while(j<lines.length&&(!lines[j].s.trim()||lines[j].indent>lines[i].indent))j++;return j<lines.length?lines[j].at:m.length+1};
  const open=[]; // functions and classes around the line
  for(let i=0;i<lines.length;i++){
   const {s,at,indent}=lines[i];if(!s.trim())continue;
   while(open.length&&at>=open.at(-1).to)open.pop();
   const fn=open.findLast(x=>x.fn),cls=open.findLast(x=>!x.fn),range=fn?{from:fn.from,to:fn.to}:{};
   let k;
   if(k=s.match(new RegExp("^\\s*(?:async\\s+)?def\\s+("+word+")\\s*\\(","u"))){
    const start=at+k[0].length,end=close(m,start-1),to=bodyEnd(i),item={fn:true,name:k[1],from:at,to,returns:[],cls:cls?.name};open.push(item);
    if(cls&&cls.indent<indent&&!fn){if(!k[1].startsWith("__"))cls.rows.push({name:k[1],signature:k[1]+"("+code.slice(start,end<0?start:end).replace(/^\s*self\s*,?\s*/,"")+")",description:cls.name+" の命令",detail:"",kind:"関数",call:true,body:item});else if(k[1]==="__init__")cls.signature=code.slice(start,end<0?start:end).replace(/^\s*self\s*,?\s*/,"")}
    else functions.set(k[1],item);
    if(end>0)for(const [a,b] of pieces(m.slice(start,end))){
     const p=m.slice(start+a,start+b).match(new RegExp("^\\s*\\**("+word+")\\s*(?::\\s*([\\w\\[\\], .]+?)\\s*)?(?:=(.*))?$","su"));if(!p)continue;
     const type=p[1]==="self"&&cls?cls.name:p[2]?pyHint(p[2]):"",eq=p[3]===undefined?-1:start+b-p[3].length;
     put(p[1],start+a,{type,from:at,to,param:true,...(eq>=0&&!type?{expr:[eq,start+b]}:{})});
    }
    continue;
   }
   if(k=s.match(new RegExp("^\\s*class\\s+("+word+")","u"))){const item={name:k[1],indent,to:bodyEnd(i),rows:[],signature:""};open.push(item);types.set(k[1],item);continue}
   if(k=s.match(/^\s*return\b\s*(\S.*)$/)){if(fn)fn.returns.push([at+s.length-k[1].length,at+s.length,fn]);continue}
   for(const f of s.matchAll(new RegExp("\\bfor\\s+([\\p{L}\\p{N}_,() ]+?)\\s+in\\s+","gu"))){
    const from=at+f.index+f[0].length,rest=m.slice(from,at+s.length),stop=rest.match(/^\s*for\b/)?0:cut(rest);
    const all=f[1].replace(/[()]/g," ").split(",").map(x=>x.trim());all.forEach((n,x)=>put(n,at+f.index,{...range,expr:[from,from+stop],loop:true,unpack:all.length>1?x:-1}));
   }
   if(k=s.match(new RegExp("^\\s*with\\s+(.+?)\\s+as\\s+("+word+")\\s*:","u")))put(k[2],at,{...range,expr:[at+s.indexOf(k[1]),at+s.indexOf(k[1])+k[1].length]});
   if(k=s.match(new RegExp("^\\s*except\\b.*\\bas\\s+("+word+")","u")))put(k[1],at,{...range,type:"Exception"});
   if(k=s.match(new RegExp("^(\\s*)self\\.("+word+")\\s*(?::[^=]+)?=(?!=)\\s*","u"))){if(cls&&!cls.rows.some(x=>x.name===k[2]))cls.rows.push({name:k[2],signature:"",description:cls.name+" の値",detail:"",kind:"変数",call:false,expr:[at+k[0].length,at+s.length]});continue}
   if(k=s.match(new RegExp("^(\\s*)("+word+"(?:\\s*,\\s*"+word+")*)\\s*(?::\\s*([\\w\\[\\], ]+?)\\s*)?=(?!=)\\s*","u"))){
    const from=at+k[0].length;let to=at+s.length;const openAt=s.slice(k[0].length).search(/[([{]/);
    if(openAt>=0){const e=close(m,from+openAt);if(e>=to)to=e+1}
    const all=k[2].split(",").map(x=>x.trim());
    all.forEach((n,x)=>put(n,at+k[1].length,{...range,...(k[3]&&all.length===1?{type:pyHint(k[3])}:{}),expr:[from,to],unpack:all.length>1?x:-1,multi:all.length>1}));
   }
  }
 }else if(lang==="java"){
  for(const k of m.matchAll(new RegExp("\\b(class|record|interface|enum)\\s+("+word+")\\s*(?:\\(([^)]*)\\))?[^{};]*\\{","gu"))){
   const b=blocks.find(x=>x.from===k.index+k[0].length-1),item={name:k[2],rows:[],block:b,constructors:[]};if(b)b.cls=item;types.set(k[2],item);
   if(k[1]==="record"){item.constructors.push("("+(k[3]||"")+")");for(const p of splitType(k[3]||"")){const q=p.match(/^(.+?)\s+(\w+)$/);if(q)item.rows.push({name:q[2],signature:q[2]+"()",description:k[2]+" の値",returns:javaType(q[1]),kind:"関数",call:true})}}
  }
  const type="("+word+"(?:\\.[A-Z]\\w*)*(?:\\s*<[\\w\\s,.<>\\[\\]?]*>)?(?:\\s*\\[\\s*\\])*(?:\\s*\\.\\.\\.)?)";
  for(const k of m.matchAll(new RegExp("(?<![\\p{L}\\p{N}_$.])(static\\s+|)(?:final\\s+|public\\s+|private\\s+|protected\\s+|synchronized\\s+)*(static\\s+|)(?:<[^>]*>\\s*)?(?:"+type+"\\s+)?("+word+")\\s*(\\([^()]*\\))\\s*(?:throws\\s+[\\w.,\\s]+)?\\{","gu"))){
   const b=around(k.index),cls=b?.cls;if(!cls||javaSkip.test(k[4])||/^(?:catch|synchronized|try)$/.test(k[4])||k[3]&&javaSkip.test(k[3])&&k[3]!=="void"&&!/^(public|private|protected|static|final)$/.test(k[3]))continue;
   const sig=code.slice(k.index,k.index+k[0].length).match(/\([^()]*\)/)[0];
   if(k[4]===cls.name){cls.constructors.push(sig);continue}
   if(!k[3])continue;
   cls.rows.push({name:k[4],signature:k[4]+sig+" → "+k[3].replace(/\s+/g," "),description:cls.name+" の命令（自分で作った関数）",returns:javaType(k[3]),kind:"関数",call:true,own:true});
  }
  for(const k of m.matchAll(new RegExp("(?<![\\p{L}\\p{N}_$.])"+type+"\\s+("+word+")\\s*(\\[\\s*\\])?\\s*(?==(?!=)|;|,|\\)|:(?!:))","gu"))){
   if(javaSkip.test(base(k[1]).trim())||javaSkip.test(k[2]))continue;
   const pos=k.index,paren=inParens(pos),b=paren?following(pos):around(pos),t=javaType(k[1]+(k[3]?"[]":"")),next=pos+k[0].length;
   const expr=m[next]==="="?[next+1,next+1+pieces(m.slice(next+1).replace(/\)(?=[^(]*$)/," ").split(/;/)[0])[0][1]]:m[next]===":"?[next+1,next+1+cutClose(m.slice(next+1))]:null;
   const row={type:t==="var"?"":t,...(t==="var"&&expr?{expr,loop:m[next]===":",unpack:-1}:{})};
   const add=(name,at)=>{if(b?.cls&&!paren){if(!b.cls.rows.some(x=>x.name===name&&!x.call))b.cls.rows.push({name,signature:"",description:b.cls.name+" の値",returns:t,kind:"変数",call:false,own:true});put(name,0,{...row,from:b.from,to:b.to,field:true})}else put(name,at,{...row,from:b?.from??0,to:b?.to??Infinity,param:paren})};
   add(k[2],pos);
   if(!paren){let i=next,g;while(i<m.length&&m[i]!==";"){const part=pieces(m.slice(i,i+400).split(";")[0])[0][1];i+=part;if(m[i]!==",")break;g=m.slice(i+1).match(new RegExp("^\\s*("+word+")\\s*(?=[=,;])","u"));if(!g)break;add(g[1],i+1);i+=1+g[0].length}}
  }
 }else{
  for(const k of m.matchAll(new RegExp("\\btype\\s+("+word+")\\s+(struct|interface)?","gu"))){
   const item={name:k[1],rows:[]};types.set(k[1],item);if(k[2]!=="struct")continue;
   const open=m.indexOf("{",k.index),end=close(m,open);if(open<0||end<0)continue;
   for(const line of m.slice(open+1,end).split(/[\n;]/)){const f=line.match(/^\s*([\p{L}_][\p{L}\p{N}_]*(?:\s*,\s*[\p{L}_][\p{L}\p{N}_]*)*)\s+([^"]+?)\s*"*\s*$/u);if(f)for(const n of f[1].split(","))item.rows.push({name:n.trim(),signature:"",description:k[1]+" の値",returns:goType(f[2]),kind:"変数",call:false})}
  }
  for(const k of m.matchAll(new RegExp("\\bfunc\\s*(?:\\(\\s*("+word+")?\\s*\\*?\\s*("+word+")\\s*\\)\\s*)?("+word+")?\\s*\\(","gu"))){
   const start=k.index+k[0].length,end=close(m,start-1);if(end<0)continue;
   const head=m.slice(end+1).match(/^[^{\n]*/)[0].trim(),b=blocks.find(x=>x.from>=end&&!m.slice(end,x.from).includes("\n"));if(!b)continue;
   if(k[1])put(k[1],k.index,{type:k[2],from:b.from,to:b.to,param:true});
   let waiting=[];for(const [a,c] of pieces(m.slice(start,end))){const p=m.slice(start+a,start+c).trim().match(new RegExp("^("+word+")(?:\\s+(.+))?$","u"));if(!p)continue;waiting.push([p[1],start+a]);if(p[2]){for(const [n,at] of waiting)put(n,at,{type:goType(p[2]),from:b.from,to:b.to,param:true});waiting=[]}}
   if(k[3]&&k[3]!=="main"){
    const row={name:k[3],signature:k[3]+"("+code.slice(start,end)+")"+(head?" "+head:""),description:k[2]?k[2]+" の命令":"編集中の関数",returns:head?goType(head):"",kind:"関数",call:true};
    if(k[2]){if(!types.has(k[2]))types.set(k[2],{name:k[2],rows:[]});types.get(k[2]).rows.push(row)}else functions.set(k[3],row);
   }
  }
  const scope=pos=>{const line=m.slice(m.lastIndexOf("\n",pos-1)+1,pos);if(/^\s*(?:\}\s*else\s+)?(?:for|if|switch)\b[^{]*$/.test(line)){const at=m.slice(pos).match(/^[^\n]*\{(?=[ \t]*(?:\n|$))/);if(at){const b=blocks.find(x=>x.from===pos+at[0].length-1);if(b)return b}}return around(pos)};
  for(const k of m.matchAll(new RegExp("("+word+"(?:\\s*,\\s*"+word+")*)\\s*:=[ \\t]*(range\\b[ \\t]*)?([^\\n;]*)","gu"))){
   const b=scope(k.index),from=k.index+k[0].length-k[3].length,all=k[1].split(",").map(x=>x.trim()),header=/^\s*(?:for|if|switch)\b/.test(m.slice(m.lastIndexOf("\n",k.index-1)+1,k.index)),length=header?k[3].replace(/\s*\{[ \t]*$/,"").length:lineEnd(m,from)-from;
   all.forEach((n,x)=>put(n,k.index,{expr:[from,from+length],range:!!k[2],unpack:all.length>1?x:-1,multi:all.length>1,from:b?.from??0,to:b?.to??Infinity}));
  }
  for(const k of m.matchAll(new RegExp("\\b(var|const)\\s+("+word+"(?:\\s*,\\s*"+word+")*)[ \\t]*([^\\s=][^=\\n]*?)?[ \\t]*(?:=[ \\t]*([^\\n]*))?(?=\\n|$)","gu"))){
   const b=around(k.index),end=k.index+k[0].length;
   k[2].split(",").forEach((n,x,all)=>put(n.trim(),b?k.index:0,{type:k[3]?goType(k[3]):"",...(!k[3]&&k[4]?{expr:[end-k[4].length,lineEnd(m,end-k[4].length)],unpack:all.length>1?x:-1,multi:all.length>1}:{}),from:b?.from??0,to:b?.to??Infinity,fixed:k[1]==="const"}));
  }
 }
 return {names,types,functions,blocks,around};
}
const lineEnd=(m,at)=>{let depth=0;for(let i=at;i<m.length;i++){if("([{".includes(m[i]))depth++;else if(")]}".includes(m[i])){if(!depth)return i;depth--}else if((m[i]==="\n"||m[i]===";")&&!depth)return i}return m.length};
// The end of "in xs:" or "in xs if x]".
function cut(s){let depth=0;for(let i=0;i<s.length;i++){const c=s[i];if("([{".includes(c))depth++;else if(")]}".includes(c)){if(!depth)return i;depth--}else if(!depth&&(c===":"||/^ (?:if|for) /.test(s.slice(i,i+5))))return i}return s.length}
function cutClose(s){let depth=0;for(let i=0;i<s.length;i++){if(s[i]==="(")depth++;else if(s[i]===")"){if(!depth)return i;depth--}}return s.length}
function pyHint(t){return t.trim().replace(/\s*\|.*$/,"").replaceAll("[","<").replaceAll("]",">").replace(/\s/g,"").replace(/^(List|Dict|Set|Tuple)/,x=>x.toLowerCase())}
// ---- types of expressions ----
class Reader{
 constructor(lang,code,lex){this.lang=lang;this.code=code;this.lex=lex;this.m=mask(code,lang,lex);this.busy=new Set();this.known=new Map();Object.assign(this,read(lang,code,this.m))}
 find(name,at){
  const fits=this.names.filter(x=>x.name===name&&x.from<=at&&at<=x.to);
  if(this.lang==="py"){ // the nearest earlier assignment in the function, then outside it
   const inner=fits.filter(x=>x.from>0),from=Math.max(0,...inner.map(x=>x.from)),near=from?inner.filter(x=>x.from===from):fits;
   const before=near.filter(x=>x.pos<at);return before.length?before.reverse():near.length?near:fits;
  }
  return fits.filter(x=>x.pos<=at).sort((a,b)=>b.from-a.from||b.pos-a.pos);
 }
 typeOfName(name,at){for(const x of this.find(name,at)){const t=this.bound(x);if(t)return t}return ""}
 bound(x){
  if(x.type)return x.type;if(!x.expr)return "";
  if(this.known.has(x))return this.known.get(x);if(this.busy.has(x)||this.busy.size>60)return "";
  this.busy.add(x);let t="";
  const [a,b]=x.expr,parts=x.multi&&pieces(this.m.slice(a,b));
  if(parts&&parts.length>1)t=x.unpack<parts.length?this.at(a+parts[x.unpack][0],a+parts[x.unpack][1]):"";
  else{
   t=this.at(a,b);
   if(x.range){const c=base(t);t=c==="map"?args(t)[x.unpack===1?1:0]||"":c==="int"?"int":x.unpack===1?this.element(t):"int"}
   else{
    if(x.loop)t=this.element(t);
    if(x.unpack>=0){
     if(base(t)==="tuple")t=args(t)[x.unpack]||"";
     else if(this.lang==="go")t=x.unpack?x.unpack===1&&/\[[^\]]*\]\s*$/.test(this.m.slice(a,b))?"bool":"":t; // v, ok := m[k]
     else t=this.element(t);
    }
   }
  }
  this.busy.delete(x);this.known.set(x,t);return t;
 }
 element(t){
  const b=base(t),a=args(t);
  if(b==="str")return "str";if(b==="range")return "int";if(b==="file")return "str";if(b==="string")return "rune";
  return a[0]||"";
 }
 index(t){const b=base(t),a=args(t);if(b==="dict"||b==="map")return a[1]||"";if(b==="string")return "byte";if(b==="tuple")return new Set(a).size===1?a[0]:"";return this.element(t)}
 at(a,b){return this.type(this.code.slice(a,b),this.m.slice(a,b),a)}
 text(source,at){return this.type(source,mask(source,this.lang,this.lex),at)}
 type(s,m,at,depth=0){
  const lead=m.length-m.trimStart().length;s=s.slice(lead,lead+m.trim().length);m=m.trim();at+=lead;
  if(!m||depth>12)return "";
  const py=this.lang==="py",sub=(a,b)=>this.type(s.slice(a,b),m.slice(a,b),at+a,depth+1);
  let level=0,flat="";for(const c of m){if(")]}".includes(c))level--;flat+=level>0?"_":c;if("([{".includes(c))level++}
  if(this.lang==="java")flat=flat.replace(/<[\w\s,.<>\[\]?]*>(?=\()/g,x=>"_".repeat(x.length));
  if(py){
   if(/^(?:lambda|yield|await)\b/.test(flat))return "";
   const cond=flat.search(/\sif\s/);if(cond>0)return sub(0,cond);
   if(pieces(m).length>1)return "tuple<"+pieces(m).filter(([a,b])=>m.slice(a,b).trim()).map(([a,b])=>sub(a,b)).join(",")+">";
   if(/^not\b|\s(?:in|is|not in)\s|==|!=|[<>]/.test(flat))return "bool";
   const or=flat.match(/\s(?:or|and)\s/);if(or)return sub(0,or.index);
  }else{
   if(/->/.test(flat))return "";
   const q=flat.indexOf("?");if(q>0&&flat.includes(":"))return sub(q+1,flat.indexOf(":",q));
   if(/==|!=|&&|\|\||^!|\binstanceof\b|(?<!<)<(?!<)|(?<!>)>(?!>)/.test(flat))return this.lang==="go"?"bool":"boolean";
  }
  const cast=this.lang==="java"&&m.match(/^\(\s*(\w+(?:<[^()]*>)?(?:\[\])*)\s*\)\s*(?=[\w("])/);
  if(cast&&!/[-+*/%]/.test(flat.slice(cast[0].length)))return javaType(cast[1]);
  const operators=[...flat.matchAll(/\*\*|\/\/|[-+*/%]/g)].filter(x=>x.index>0&&!/[-+*/%(,=]\s*$/.test(flat.slice(0,x.index)));
  if(operators.length){
   const marks=[0,...operators.flatMap(x=>[x.index,x.index+x[0].length]),m.length],kinds=[];for(let i=0;i<marks.length;i+=2)kinds.push(sub(marks[i],marks[i+1]));
   const text=py?"str":this.lang==="go"?"string":"String",list=kinds.find(x=>/^(?:list|set|Counter)\b/.test(x));
   if(kinds.includes(text)&&(this.lang!=="py"||operators[0][0]!=="/"))return text;if(list)return list;
   if(py&&operators.some(x=>x[0]==="/"))return "float";
   const real=kinds.find(x=>["float","double","float64"].includes(x));if(real)return real;
   return kinds.find(Boolean)||"";
  }
  return this.chain(s.replace(/^[-+&*]\s*/,x=>" ".repeat(x.length)),m.replace(/^[-+&*]\s*/,x=>" ".repeat(x.length)),at,depth);
 }
 // name.name(…)[…]: follow it from left to right.
 chain(s,m,at,depth){
  let i=m.length-m.trimStart().length,t="",row=null,k;const rest=()=>m.slice(i),py=this.lang==="py";
  const inner=(a,b)=>this.type(s.slice(a,b),m.slice(a,b),at+a,depth+1);
  const list=(a,b)=>pieces(m.slice(a,b)).filter(([x,y])=>m.slice(a+x,a+y).trim()).map(([x,y])=>inner(a+x,a+y));
  if(k=rest().match(py?/^[rbfuRBFU]{0,2}"+/:/^"+/)){t=py?/^[rR]?[bB]/.test(s.slice(i))?"bytes":"str":s[i]==="'"?this.lang==="go"?"rune":"char":this.lang==="go"?"string":"String";i+=k[0].length}
  else if(k=rest().match(/^(?:\d[\w.]*|\.\d+)/)){t=/^0x/i.test(k[0])||!/[.eE]/.test(k[0])?py||this.lang==="go"?"int":/[lL]$/.test(k[0])?"long":/[fF]$/.test(k[0])&&!/^0x/.test(k[0])?"float":"int":py?"float":this.lang==="go"?"float64":/[fF]$/.test(k[0])?"float":"double";i+=k[0].length}
  else if(m[i]==="["&&py){const e=close(m,i);if(e<0)return "list";const body=m.slice(i+1,e),loop=this.top(body,/\sfor\s/);t=loop>=0?"list<"+inner(i+1,i+1+loop)+">":"list<"+(list(i+1,e)[0]||"")+">";i=e+1}
  else if(m[i]==="{"&&py){const e=close(m,i);if(e<0)return "dict";const first=pieces(m.slice(i+1,e))[0],colon=this.top(m.slice(i+1,i+1+first[1]),/:/);t=!m.slice(i+1,e).trim()?"dict":colon>=0?"dict<"+inner(i+1,i+1+colon)+","+inner(i+2+colon,i+1+first[1]).replace(/^tuple$/,"")+">":"set<"+(list(i+1,e)[0]||"")+">";i=e+1}
  else if(m[i]==="("){const e=close(m,i);if(e<0)return "";t=py&&!m.slice(i+1,e).trim()?"tuple":inner(i+1,e);i=e+1}
  else if(this.lang==="java"&&(k=rest().match(/^new\s+([\w.]+)\s*(<[\w\s,.<>\[\]?]*>)?\s*/))){
   i+=k[0].length;t=javaType(k[1]+(k[2]&&k[2].replace(/\s/g,"")!=="<>"?k[2]:""));
   while(m[i]==="["){const e=close(m,i);if(e<0)return "arr<"+t+">";t="arr<"+t+">";i=e+1}
   if(m[i]==="("||m[i]==="{"){const e=close(m,i);i=e<0?m.length:e+1}
  }
  else if(this.lang==="go"&&(k=rest().match(/^(?:\[\d*\]|map\[)/))){const open=m.indexOf("{",i),end=open<0?-1:close(m,open);if(open<0)return "";t=goType(m.slice(i,open));i=end<0?m.length:end+1}
  else if(k=rest().match(new RegExp("^"+word,"u"))){
   const name=k[0];i+=name.length;
   if(/^(?:True|False|true|false)$/.test(name))t=this.lang==="java"?"boolean":"bool";
   else if(name==="this"&&this.lang==="java")t=this.classAt(at)?.name||"";
   else if(this.lang==="go"&&m[i]==="{"&&(this.types.has(name)||/^[A-Z]/.test(name))){const e=close(m,i);t=name;i=e<0?m.length:e+1}
   else if(t=this.typeOfName(name,at));
   else if(m[i]==="("){const e=close(m,i),a=i+1,b=e<0?m.length:e;t=this.call(name,()=>list(a,b),m.slice(a,b),at);i=b+1}
   else t=this.special(name);
  }else return "";
  while(i<m.length&&t){
   const space=rest().match(/^\s*/)[0].length;i+=space;if(i>=m.length)break;
   if(k=rest().match(new RegExp("^\\.\\s*("+word+")","u"))){
    i+=k[0].length;row=this.members(t).find(x=>x.name===k[1]);if(!row)return "";
    const from=t;t=this.result(row,from);
    if(row.returns==="T"&&from[0]==="@"&&m[i]==="("){const e=close(m,i);t=this.element(list(i+1,e<0?m.length:e)[0]||"")}
    if(m[i]==="("){const e=close(m,i);i=e<0?m.length:e+1;if(!row.call)return ""}
    else if(row.call&&this.lang!=="py")return "";
    continue;
   }
   if(m[i]==="["){const e=close(m,i);if(e<0)return "";const colon=this.top(m.slice(i+1,e),/:/)>=0;t=colon?t:this.index(t);i=e+1;continue}
   return "";
  }
  return t;
 }
 top(m,re){let depth=0,flat="";for(const c of m){if(")]}".includes(c))depth--;flat+=depth>0?"_":c;if("([{".includes(c))depth++}return flat.search(re)}
 result(row,owner){
  if(row.body)return this.returned(row.body);if(row.expr)return this.at(...row.expr);
  const a=args(owner),t=row.returns||(this.lang==="go"&&row.call?goResult(row.signature):"");
  return t.replace(/\b[TKV]\b/g,x=>x==="V"?a[1]||"":a[0]||"").replace(/<,?>$/,"");
 }
 returned(fn){if(this.busy.has(fn))return "";this.busy.add(fn);let t="";for(const [a,b] of fn.returns)if(t=this.at(a,b))break;this.busy.delete(fn);return t}
 classAt(at){let b=this.around?.(at);while(b&&!b.cls)b=b.up;return b?.cls}
 // A module, a class or a package that is not a variable.
 special(name){
  if(this.lang==="py"){
   const k=this.code.match(new RegExp("^\\s*(?:import\\s+([\\w.]+)\\s+as|from\\s+(\\w+)\\s+import\\s+(?:.*?\\b)?(\\w+)\\s+as)\\s+"+esc(name)+"\\b","m")),from=this.code.match(new RegExp("^\\s*from\\s+(\\w+)\\s+import\\s+[^\\n]*\\b"+esc(name)+"\\b","m"));
   const real=k?.[1]||(k?k[2]+"."+k[3]:from?from[1]+"."+name:name);
   return own(data.py.members,real)?"@"+real:"";
  }
  if(this.lang==="go"){
   const path=this.code.match(new RegExp("^\\s*(?:import\\s+)?"+esc(name)+"\\s+\"([\\w/]+)\"","m"))?.[1]?.split("/").at(-1),pkg=path||name;
   return own(data.go.members,pkg)?"@"+pkg:"";
  }
  if(this.lang==="java")return own(data.java.statics,name)||this.types.has(name)?"@"+name:"";
  return "";
 }
 call(name,list,inside,at){
  const user=this.types.get(name);if(user)return name;
  if(this.lang==="java"){const row=this.classAt(at)?.rows.find(x=>x.name===name&&x.call);return row?.returns||""}
  const fn=this.functions.get(name);if(fn)return this.lang==="go"?fn.returns:this.returned(fn);
  if(this.lang==="go"){
   if(name==="make")return goType(inside.slice(0,pieces(inside)[0][1]));if(name==="new")return goType(inside);
   if(["append","max","min"].includes(name))return list()[0]||"";if(/^(?:u?int\d*|float(?:32|64)|string|rune|byte)$/.test(name))return name;
   return goResult(data.go.builtins.find(x=>x.name===name)?.signature||"");
  }
  const a=()=>list(),e=t=>this.element(t);
  switch(name){
   case "list":case "sorted":case "set":case "reversed":case "filter":{const t=a();return (name==="sorted"?"list":["reversed","filter"].includes(name)?"iter":name)+"<"+e(t[name==="filter"?1:0]||"")+">"}
   case "map":{const f=inside.slice(0,pieces(inside)[0][1]).trim();return "iter<"+(/^(?:int|float|str)$/.test(f)?f:this.functions.has(f)?this.returned(this.functions.get(f)):"")+">"}
   case "enumerate":return "iter<tuple<int,"+e(a()[0]||"")+">>";
   case "zip":return "iter<tuple<"+a().map(e).join(",")+">>";
   case "min":case "max":{const t=a();return t.length===1?e(t[0]):t[0]||""}
   case "sum":return e(a()[0]||"")||"int";
   case "abs":return a()[0]||"int";
   case "round":{const t=a();return t.length>1?"float":"int"}
  }
  // from random import choice
  const from=this.code.match(new RegExp("^\\s*from\\s+(\\w+)\\s+import\\s+[^\\n]*\\b"+esc(name)+"\\b","m")),row=(from&&own(data.py.members,from[1])&&data.py.members[from[1]].find(x=>x.name===name))||data.py.builtins.find(x=>x.name===name);
  const t=row?.returns||"";if(t[0]==="@")return t.split(".").at(-1);
  return t==="T"?e(a()[0]||""):t==="Counter"?"Counter<"+e(a()[0]||"")+",int>":t==="deque"?"deque<"+e(a()[0]||"")+">":t;
 }
 members(t){
  const b=base(t);
  if(t[0]==="@"){
   const name=t.slice(1);if(this.lang!=="java")return data[this.lang].members[name]||[];
   if(this.types.has(name))return this.types.get(name).rows;
   return data.java.statics[name]||[];
  }
  if(this.types.has(b))return this.types.get(b).rows;
  const at={py:data.py.types,java:data.java.members,go:data.go.types}[this.lang];
  if(own(at,b))return at[b];
  return this.lang==="py"&&["list","dict","str","set","tuple","file","deque","csvwriter","float"].includes(b)?data.py.members[b]:[];
 }
 pretty(rows,owner){return rows.map(x=>({...x,detail:show(this.lang,this.result(x,owner))||x.detail||""}))}
}
let cache=null;
function reader(lang,code,lex){if(cache?.lang===lang&&cache.code===code)return cache.r;const r=new Reader(lang,code,lex);cache={lang,code,r};return r}
// The expression that ends just before a dot: "abc", xs[0], input().split()
function receiver(lang,code,dot,lex){
 const m=mask(code.slice(0,dot),lang,lex);let i=dot;
 for(;;){
  while(i>0&&/\s/.test(m[i-1])&&lang!=="py"&&/^\s*\n/.test(m.slice(i-1)+"\n"))i--; // builder style
  if(m[i-1]==='"'){while(m[i-1]==='"')i--;while(lang==="py"&&/[rbfuRBFU]/.test(m[i-1]||""))i--;break}
  if(")]}".includes(m[i-1]||" ")){let depth=0,k=i-1;for(;k>=0;k--){if(")]}".includes(m[k]))depth++;else if("([{".includes(m[k])&&!--depth)break}if(k<0)return null;i=k;if(/["\w\p{L}$)\]]/u.test(m[i-1]||""))continue;
   const made=lang==="java"&&m.slice(0,i).match(/new\s+[\w.]+\s*<[^()]*>$/);if(made)i-=made[0].length;break}
  const k=m.slice(0,i).match(new RegExp("(?:"+word+"|\\d[\\w.]*)$","u"));if(!k)return null;
  i-=k[0].length;if(m[i-1]==="."){i--;continue}
  if(lang==="java"&&/\bnew\s+$/.test(m.slice(0,i)))i-=m.slice(0,i).match(/new\s+$/)[0].length;
  break;
 }
 return i<dot?{from:i,text:code.slice(i,dot)}:null;
}
function members(lang,code,text,at,lex){
 const r=reader(lang,code,lex);let t=r.text(text,at);
 if(!t&&/^\p{L}[\w\p{L}.]*$/u.test(text.trim()))t=r.special(text.trim())||lang==="java"&&own(data.java.statics,text.trim())&&"@"+text.trim()||"";
 return t?r.pretty(r.members(t),t):[];
}
const api={data,mask,reader,receiver,members,show,goType,goResult,javaType,pieces,base,args};
if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.KakisuteTypes=api;
})(globalThis);
