package main

import (
 "path/filepath"
 "regexp"
 "strconv"
 "strings"
)

var cMainParams = regexp.MustCompile(`\bmain\s*\(([^()]*)\)\s*\{`)
var unusedMainName = regexp.MustCompile(`^unused parameter ['‘’"]?(argc|argv)['‘’"]?(?:\s|$)`)
var caretExcerpt = regexp.MustCompile(`^\s*(?:[0-9]+\s*\||\||[\^~]+)`)
var clangSummary = regexp.MustCompile(`^\s*[0-9]+ warnings?(?: and [0-9]+ errors?)? generated\.\s*$`)

func ignoreMainParameterWarning(code,name,line string) bool {
 m:=compilerDiag.FindStringSubmatch(strings.TrimSuffix(line,"\r"))
 if m==nil||m[4]!="warning"||filepath.Base(m[1])!=name{return false}
 p:=unusedMainName.FindStringSubmatch(m[5]);if p==nil{return false}
 row,e:=strconv.Atoi(m[2]);if e!=nil{return false}
 col,e:=strconv.Atoi(m[3]);if e!=nil||row<1||col<1{return false}
 lines:=strings.Split(code,"\n");if row>len(lines)||col>len(lines[row-1])+1{return false}
 offset:=col-1
 for _,s:=range lines[:row-1]{offset+=len(s)+1}
 masked:=mask(code)
 for _,loc:=range cMainParams.FindAllStringSubmatchIndex(masked,-1){
  start,end:=loc[2],loc[3]
  if offset<start||offset>=end{continue}
  // Match the actual parameter, not a same-named local or another function.
  for _,part:=range strings.Split(masked[start:end],","){
   next:=start+len(part)
   if offset>=start&&offset<next&&regexp.MustCompile(`\b`+p[1]+`\b`).MatchString(part){return true}
   start=next+1
  }
 }
 return false
}

// Only remove the unused argc/argv diagnostic and its source excerpt.
// Other warnings, compilation errors and user program output are preserved.
func filterMainParameterWarnings(out,code,name string) string {
 lines:=strings.Split(strings.ReplaceAll(out,"\r\n","\n"),"\n")
 kept:=make([]string,0,len(lines))
 suppressed:=false
 for i:=0;i<len(lines);i++{
  if !ignoreMainParameterWarning(code,name,lines[i]){
   kept=append(kept,lines[i]);continue
  }
  suppressed=true
  // GCC prefixes excerpts with a line number or pipe.
  for i+1<len(lines)&&caretExcerpt.MatchString(lines[i+1]){i++}
  // Clang prints an unadorned source line followed by its caret.
  if i+2<len(lines)&&compilerDiag.FindStringSubmatch(lines[i+1])==nil&&caretExcerpt.MatchString(lines[i+2]){
   i+=2
   for i+1<len(lines)&&caretExcerpt.MatchString(lines[i+1]){i++}
  }
 }
 if !suppressed{return out}
 result:=make([]string,0,len(kept))
 for i,line:=range kept{
  if clangSummary.MatchString(line){continue}
  // Discard GCC's function heading only if its diagnostics were all removed.
  if strings.Contains(line,": In function "){
   found:=false
   for _,next:=range kept[i+1:]{
    if strings.Contains(next,": In function "){break}
    if compilerDiag.MatchString(next){found=true;break}
   }
   if !found{continue}
  }
  result=append(result,line)
 }
 return strings.Join(result,"\n")
}
