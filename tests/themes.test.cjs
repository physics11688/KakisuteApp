"use strict";
// Ten themes, five dark and five light, and every one of them readable.
const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs");
const css=fs.readFileSync(__dirname+"/../web/style.css","utf8"),html=fs.readFileSync(__dirname+"/../web/index.html","utf8");
const channel=c=>c<=.03928?c/12.92:((c+.055)/1.055)**2.4;
const light=h=>{if(h.length===4)h="#"+[...h.slice(1)].map(c=>c+c).join("");const [r,g,b]=[1,3,5].map(i=>channel(parseInt(h.slice(i,i+2),16)/255));return .2126*r+.7152*g+.0722*b};
const contrast=(a,b)=>{const [x,y]=[light(a),light(b)].sort((p,q)=>q-p);return (x+.05)/(y+.05)};
const themes=[...css.matchAll(/html\[data-theme="([\w-]+)"\]\{\s*color-scheme: (\w+);([^}]*)\}/g)].map(m=>({name:m[1],scheme:m[2],c:Object.fromEntries([...m[3].matchAll(/--([\w-]+): (#\w+);/g)].map(x=>[x[1],x[2]]))}));
test("five dark and five light themes, all in the menu",()=>{
 const menu=html.match(/<select id="theme".*?<\/select>/s)[0],groups=[...menu.matchAll(/<optgroup.*?<\/optgroup>/gs)].map(g=>[...g[0].matchAll(/value="([\w-]+)"/g)].map(x=>x[1]));
 assert.deepEqual(groups.map(x=>x.length),[5,5]);
 for(const [i,scheme] of ["dark","light"].entries())assert.deepEqual([...groups[i]].sort(),themes.filter(x=>x.scheme===scheme).map(x=>x.name).sort());
});
test("text can be read in every theme",()=>{
 const names=Object.keys(themes[0].c);
 for(const {name,c} of themes){
  assert.deepEqual(names.filter(x=>!c[x]),[],name);
  for(const [text,...grounds] of [["fg","bg","editor","control"],["keyword","editor"],["string","editor"],["number","editor"],["comment","editor"],["directive","editor"],["muted","bg"],["popup-fg","popup"],["description","popup"],["detail","popup"],["signature","popup"],["error","panel"],["warning","panel"],["selected-fg","selected"],["fg","selected"],["gutter","editor"]])
   for(const ground of grounds)assert.ok(contrast(c[text],c[ground])>=4.5,name+": "+text+" on "+ground+" "+contrast(c[text],c[ground]).toFixed(2));
  assert.ok(contrast("#ffffff",c.accent)>=4.5,name+" button "+contrast("#ffffff",c.accent).toFixed(2));
 }
});
