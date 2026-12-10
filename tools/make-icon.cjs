"use strict";
// Regenerate app icon SVG, ICO, and Windows COFF resources with Node.js.
// Run from repository root: node tools/make-icon.cjs
function makeAssets(){
 const svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256"><rect x="8" y="8" width="240" height="240" rx="52" fill="#16212e"/><rect x="12" y="12" width="232" height="232" rx="48" fill="none" stroke="#365064" stroke-width="8"/><path d="M79 68v120" fill="none" stroke="#edf4f8" stroke-width="24" stroke-linecap="round"/><path d="M161 69l-65 59 65 59" fill="none" stroke="#42d3b1" stroke-width="24" stroke-linecap="round" stroke-linejoin="round"/><path d="M178 187h22" fill="none" stroke="#edf4f8" stroke-width="10" stroke-linecap="round"/></svg>\n';
 const le16=(a,o,v)=>{a[o]=v&255;a[o+1]=(v>>>8)&255};
 const le32=(a,o,v)=>{for(let i=0;i<4;i++)a[o+i]=(v>>>(8*i))&255};
 const ascii=(a,o,s)=>{for(let i=0;i<s.length;i++)a[o+i]=s.charCodeAt(i)};
 const align=(v,n=4)=>Math.ceil(v/n)*n;
 const dist=(x,y,x1,y1,x2,y2)=>{const dx=x2-x1,dy=y2-y1,t=Math.max(0,Math.min(1,((x-x1)*dx+(y-y1)*dy)/(dx*dx+dy*dy)));return Math.hypot(x-x1-t*dx,y-y1-t*dy)};
 const round=(x,y,r)=>Math.hypot(Math.max(Math.abs(x-128)-(120-r),0),Math.max(Math.abs(y-128)-(120-r),0))<=r&&Math.abs(x-128)<=120&&Math.abs(y-128)<=120;
 function pixel(x,y){
  if(!round(x,y,52))return [0,0,0,0];
  let c=round(x,y,44)&&Math.abs(x-128)<=112&&Math.abs(y-128)<=112?[22,33,46,255]:[54,80,100,255];
  // SVG border inner edge: inset 8, radius 44.
  if(Math.hypot(Math.max(Math.abs(x-128)-68,0),Math.max(Math.abs(y-128)-68,0))<=44&&Math.abs(x-128)<=112&&Math.abs(y-128)<=112)c=[22,33,46,255];
  if(dist(x,y,79,68,79,188)<=12)c=[237,244,248,255];
  if(Math.min(dist(x,y,161,69,96,128),dist(x,y,96,128,161,187))<=12)c=[66,211,177,255];
  if(dist(x,y,178,187,200,187)<=5)c=[237,244,248,255];
  return c;
 }
 function dib(n){
  const stride=align(Math.ceil(n/8)),bitmap=new Uint8Array(40+4*n*n+stride*n);
  le32(bitmap,0,40);le32(bitmap,4,n);le32(bitmap,8,n*2);le16(bitmap,12,1);le16(bitmap,14,32);le32(bitmap,20,4*n*n);
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
   let r=0,g=0,b=0,a=0;const ss=4;
   for(let j=0;j<ss;j++)for(let i=0;i<ss;i++){const c=pixel((x+(i+.5)/ss)*256/n,(y+(j+.5)/ss)*256/n);r+=c[0]*c[3];g+=c[1]*c[3];b+=c[2]*c[3];a+=c[3]}
   const p=40+((n-1-y)*n+x)*4;bitmap[p]=a?Math.round(b/a):0;bitmap[p+1]=a?Math.round(g/a):0;bitmap[p+2]=a?Math.round(r/a):0;bitmap[p+3]=Math.round(a/(ss*ss));
   if(bitmap[p+3]===0)bitmap[40+4*n*n+(n-1-y)*stride+(x>>3)]|=128>>(x&7);
  }
  return bitmap;
 }
 const sizes=[16,32,48,64,128],images=sizes.map(dib);
 const ico=new Uint8Array(6+16*sizes.length+images.reduce((n,a)=>n+a.length,0));
 le16(ico,2,1);le16(ico,4,sizes.length);
 let at=6+16*sizes.length;
 for(let i=0;i<sizes.length;i++){const o=6+16*i;ico[o]=ico[o+1]=sizes[i];le16(ico,o+4,1);le16(ico,o+6,32);le32(ico,o+8,images[i].length);le32(ico,o+12,at);ico.set(images[i],at);at+=images[i].length}
 const group=new Uint8Array(6+14*sizes.length);le16(group,2,1);le16(group,4,sizes.length);
 for(let i=0;i<sizes.length;i++){const o=6+14*i;group[o]=group[o+1]=sizes[i];le16(group,o+4,1);le16(group,o+6,32);le32(group,o+8,images[i].length);le16(group,o+12,i+1)}
 // Standard PE resource tree: RT_ICON (3), RT_GROUP_ICON (14), ID, language.
 const payloads=[...images,group],count=payloads.length;
 const root=0,iconDir=32,groupDir=iconDir+16+8*sizes.length,langBase=groupDir+24,entryBase=langBase+24*count;
 let dataStart=align(entryBase+16*count),pos=dataStart;
 const offsets=payloads.map(p=>{const o=pos;pos=align(pos+p.length);return o});
 const rsrc=new Uint8Array(pos),directory=(o,n)=>le16(rsrc,o+14,n),entry=(o,id,dest,sub)=>{le32(rsrc,o,id);le32(rsrc,o+4,dest|(sub?0x80000000:0))};
 directory(root,2);entry(16,3,iconDir,true);entry(24,14,groupDir,true);
 directory(iconDir,sizes.length);for(let i=0;i<sizes.length;i++)entry(iconDir+16+i*8,i+1,langBase+i*24,true);
 directory(groupDir,1);entry(groupDir+16,1,langBase+sizes.length*24,true);
 for(let i=0;i<count;i++){const ld=langBase+i*24,de=entryBase+i*16;directory(ld,1);entry(ld+16,1033,de,false);le32(rsrc,de,offsets[i]);le32(rsrc,de+4,payloads[i].length);rsrc.set(payloads[i],offsets[i])}
 function coff(machine,relocType){
  const dataOffset=60,relocOffset=dataOffset+rsrc.length,symbolOffset=relocOffset+10*count;
  const obj=new Uint8Array(symbolOffset+18+4);
  le16(obj,0,machine);le16(obj,2,1);le32(obj,8,symbolOffset);le32(obj,12,1);
  ascii(obj,20,".rsrc");le32(obj,36,rsrc.length);le32(obj,40,dataOffset);le32(obj,44,relocOffset);le16(obj,52,count);le32(obj,56,0x40300040);
  obj.set(rsrc,dataOffset);
  for(let i=0;i<count;i++){const o=relocOffset+i*10;le32(obj,o,entryBase+i*16);le32(obj,o+4,0);le16(obj,o+8,relocType)}
  ascii(obj,symbolOffset,".rsrc");le16(obj,symbolOffset+12,1);obj[symbolOffset+16]=3;le32(obj,symbolOffset+18,4);
  return obj;
 }
 return {"web/icon.svg":svg,"web/icon.ico":ico,"icon_windows_amd64.syso":coff(0x8664,3),"icon_windows_386.syso":coff(0x14c,7),"icon_windows_arm64.syso":coff(0xaa64,2)};
}
const fs=require("node:fs");
for(const [path,data] of Object.entries(makeAssets()))fs.writeFileSync(path,data);
