package main

import (
 "context"
 "errors"
 "fmt"
 "io"
 "os"
 "os/exec"
 "path/filepath"
 "regexp"
 "runtime"
 "strings"
 "sync"
 "time"
 "unicode"
 "unicode/utf8"
)

var templates = map[string]string{
 "go":goTemplate,
 "py":"#!/usr/bin/env python3\n# -*- coding: utf-8 -*-\n\n",
 "c":"#include <stdio.h>\n#include <stdlib.h>\n\nint main(int argc, char *argv[]) {\n    \n    return 0;\n}\n",
 "uno":boardTemplate,
 "java":"public class Kakisute_code {\n    public static void main(String[] args) {\n        \n    }\n}\n",
}
func splitArgs(s string) ([]string,error) {
 var args []string
 var b strings.Builder
 var quote rune
 started:=false
 for _,r:=range s {
  if quote!=0 {if r==quote {quote=0} else {b.WriteRune(r)};continue}
  if r=='"' || r=='\'' {quote=r;started=true;continue}
  if unicode.IsSpace(r) {if started {args=append(args,b.String());b.Reset();started=false};continue}
  started=true;b.WriteRune(r)
 }
 if quote!=0 {return nil,errors.New("引数の引用符が閉じていません")}
 if started {args=append(args,b.String())};return args,nil
}

// Mask comments and literals without changing byte offsets or line breaks.
func mask(s string) string {
 b:=[]byte(s)
 for i:=0;i<len(b); {
  start:=i
  switch {
  case strings.HasPrefix(s[i:],"//"):
   for i<len(b)&&s[i]!='\n'{i++}
  case strings.HasPrefix(s[i:],"/*"):
   i+=2;for i<len(b)&&!strings.HasPrefix(s[i:],"*/"){i++};if i<len(b){i+=2}
  case s[i]=='`':
   i++;for i<len(b)&&s[i]!='`'{i++};if i<len(b){i++}
  case s[i]=='"'||s[i]=='\'':
   q:=s[i];i++
   for i<len(b){if s[i]=='\\'&&i+1<len(b){i+=2;continue};c:=s[i];i++;if c==q{break}}
  default:i++;continue
  }
  for j:=start;j<i;j++ {if b[j]!='\n'&&b[j]!='\r'{b[j]=' '}}
 }
 return string(b)
}
var mainRE=regexp.MustCompile(`\bmain\s*\([^)]*\)\s*(?:throws\s+[\w., ]+)?\s*\{`)
var classRE=regexp.MustCompile(`\b(?:public\s+)?(?:final\s+|abstract\s+)?class\s+([\pL_$][\pL\pN_$]*)`)
var publicClassRE=regexp.MustCompile(`\bpublic\s+(?:(?:final|abstract|strictfp)\s+)*class\s+([\pL_$][\pL\pN_$]*)`)
func javaName(code string) string {
 m:=publicClassRE.FindStringSubmatch(mask(code));if len(m)>1{return m[1]}
 m=classRE.FindStringSubmatch(mask(code));if len(m)>1{return m[1]};return "Kakisute_code"
}
// Modules that only exist on the board.
var boardImport=regexp.MustCompile(`(?m)^\s*(?:from|import)\s+(?:machine|webserver)\b`)
func detect(code,name,fallback string) string {
 switch strings.ToLower(filepath.Ext(name)){case ".py":if fallback=="uno"||boardImport.MatchString(code){return "uno"};return "py";case ".c",".h":return "c";case ".java":return "java";case ".go":return "go"}
 m:=mask(code)
 if regexp.MustCompile(`(?m)^\s*package\s+main\b|\bfunc\s+main\s*\(`).MatchString(m){return "go"}
 if classRE.MatchString(m)||strings.Contains(m,"import java."){return "java"}
 if regexp.MustCompile(`(?m)^\s*#\s*include\b|\bint\s+main\s*\(`).MatchString(m){return "c"}
 if regexp.MustCompile(`(?m)^\s*(?:def\s+\w+|from\s+\w+\s+import\b|import\s+\w+|print\s*\(|#!.*python)`).MatchString(code){if fallback=="uno"||boardImport.MatchString(code){return "uno"};return "py"}
 if _,ok:=templates[fallback];ok{return fallback};return "py"
}
func stepCode(lang,code string,line int)(string,error){
 lines:=strings.Split(code,"\n")
 if line<1||line>len(lines){return "",errors.New("行番号が範囲外です")}
 prefix:=strings.Join(lines[:line],"\n")
 if lang=="py"||lang=="uno"{return closePython(prefix)}
 m:=mask(code);loc:=mainRE.FindStringIndex(m)
 if loc==nil{return "",errors.New("main が見つかりません")}
 start:=loc[1];depth:=1;end:=-1
 for i:=start;i<len(m);i++{switch m[i]{case '{':depth++;case '}':depth--};if depth==0{end=i;break}}
 if end<0{return "",errors.New("main の閉じ括弧がありません")}
 cut:=len(prefix)
 if cut<start{return "",errors.New("main 内の行を選択してください")}
 if cut>=end{return code,nil}
 // Cut inside a string or a comment?
 if probe:=mask(code[:cut]+"\n;");probe[len(probe)-1]!=';'{return "",errMiddle}
 if strings.HasSuffix(strings.TrimRight(prefix," \t\r"),"\\"){return "",errMiddle}
 next:="";if line<len(lines){next=lines[line]}
 // Inside a block: close what is open, so that the lines so far can run.
 closing,ok:=closeBlocks(lang,m[start:cut],next);if !ok{return "",errMiddle}
 if lang=="go"{prefix=ignoreGoImports(dropGoLabels(prefix,m[:cut]),m[:cut]+m[end:])}
 suffix:="\n"+closing;if lang=="c"{suffix+="    return 0;\n"}
 // What follows main keeps its line numbers.
 if lang!="go"{suffix="\n"+strings.ReplaceAll(suffix[1:],"\n"," ")}
 if missing:=strings.Count(code[cut:end],"\n")-strings.Count(suffix,"\n");missing>0{suffix+=strings.Repeat("\n",missing)}
 return prefix+suffix+code[end:],nil
}
type job struct{
 mu sync.Mutex
 output []byte
 errorLog *job
 failure string
 engine string // for C: auto, gcc or pycc
 diagnostics []diagnostic // from pycc
 files map[string]string // other tabs that a Python program imports
 tracing bool // record the variables line by line
 answers []string // 自動実行: what to answer; nil when someone is at the keyboard
 asked bool // the answers were not enough
 auto bool // runs by itself
 hold bool // the program cannot tell that it waits: give it a moment, then ask
 steps string // the record: one JSON object a line
 done bool
 cancel context.CancelFunc
 input io.WriteCloser
 board boardRun
}
const outputLimit=1<<20
func(j *job) Write(p []byte)(int,error){
 j.mu.Lock();defer j.mu.Unlock()
 if len(p)>=outputLimit{j.output=append(j.output[:0],p[len(p)-outputLimit:]...)}else{
  excess:=len(j.output)+len(p)-outputLimit
  if excess>0{copy(j.output,j.output[excess:]);j.output=j.output[:len(j.output)-excess]}
  j.output=append(j.output,p...)
 }
 // Never retain a leading continuation byte when dropping old output.
 for len(j.output)>0&&!utf8.RuneStart(j.output[0]){j.output=j.output[1:]}
 return len(p),nil
}
func(j *job) log(s string){fmt.Fprintln(j,s)}
func(j *job) snapshot()(string,bool){j.mu.Lock();defer j.mu.Unlock();return strings.ToValidUTF8(string(j.output),"�"),j.done}
func(j *job) errorSnapshot()(string,string){
 j.mu.Lock();failure:=j.failure;log:=j.errorLog;j.mu.Unlock()
 if log==nil{return "",failure}
 s,_:=log.snapshot();return s,failure
}
func(j *job) send(s string)error{
 j.mu.Lock();w:=j.input;j.mu.Unlock()
 if w==nil{return errors.New("実行中の入力先がありません")}
 _,err:=io.WriteString(w,s+"\n");return err
}
func(j *job) command(ctx context.Context,dir,name string,args ...string)error{
 j.log("▶ "+name+" "+strings.Join(args," "))
 return j.start(ctx,dir,name,args...)
}
func(j *job) start(ctx context.Context,dir,name string,args ...string)error{
 cmd:=exec.CommandContext(ctx,name,args...)
 configureProcess(cmd)
 cmd.WaitDelay=2*time.Second;cmd.Dir=dir
 cmd.Env=append(os.Environ(),"PYTHONUTF8=1","PYTHONIOENCODING=utf-8")
 var errorWriter io.Writer=j
 if j.errorLog!=nil{errorWriter=io.MultiWriter(j,j.errorLog)}
 stdout:=&outputDecoder{dst:j};stderr:=&outputDecoder{dst:errorWriter}
 cmd.Stdout=stdout;cmd.Stderr=stderr
 in,err:=cmd.StdinPipe();if err!=nil{return err}
 defer in.Close()
 if err=cmd.Start();err!=nil{return err}
 j.mu.Lock();j.input=in;j.mu.Unlock()
 if j.answers!=nil{
  go func(){
   for _,s:=range j.answers{if _,e:=io.WriteString(in,s+"\n");e!=nil{return}}
   if !j.hold{in.Close();return}
   // A compiled program does not tell that it is waiting: it just stays.
   select{case <-ctx.Done():case <-time.After(2500*time.Millisecond):j.mu.Lock();j.asked=true;j.mu.Unlock();j.cancel()}
  }()
 }
 err=cmd.Wait()
 if e:=stdout.Flush();err==nil&&e!=nil{err=e}
 if e:=stderr.Flush();err==nil&&e!=nil{err=e}
 j.mu.Lock();j.input=nil;j.mu.Unlock()
 return err
}
func cCompiler() string {
 if runtime.GOOS=="darwin"{if _,e:=exec.LookPath("clang");e==nil{return "clang"}}
 if _,e:=exec.LookPath("gcc");e==nil{return "gcc"}
 return "clang"
}
func pythonCommand() (string,[]string,error) {
 names:=[]string{"python3","python"};if runtime.GOOS=="windows"{names=[]string{"py","python","python3"}}
 for _,name:=range names{if p,e:=exec.LookPath(name);e==nil{if name=="py"{return p,[]string{"-3"},nil};return p,nil,nil}}
 return "",nil,errors.New("Python 3 が見つかりません")
}
func(j *job) run(ctx context.Context,lang,code string,args []string,interactive bool){
 defer func(){j.cancel();j.mu.Lock();j.done=true;j.mu.Unlock()}()
 if lang=="uno"{j.finish(ctx,j.runBoard(ctx,code,j.board));return}
 dir,err:=os.MkdirTemp("","kakisute-");if err!=nil{j.log(err.Error());return};defer os.RemoveAll(dir)
 name:="Kakisute_code."+lang;if lang=="java"{name=javaName(code)+".java"}
 path:=filepath.Join(dir,name)
 if err=os.WriteFile(path,[]byte(code),0600);err!=nil{j.log(err.Error());return}
 switch lang{
 case "py":
  if err=writeModules(dir,name,j.files);err!=nil{break}
  var p string;var flags []string;p,flags,err=pythonCommand()
  if err==nil&&j.tracing{err=j.tracePython(ctx,dir,p,flags,name,args);break}
  if err==nil{flags=append(flags,"-u");if interactive{flags=append(flags,"-i")};flags=append(flags,path);err=j.command(ctx,dir,p,append(flags,args...)...)}
 case "c":
  if j.tracing||cEngine(j.engine)=="pycc"{err=j.runPycc(ctx,dir,name,args);break}
  exe:=filepath.Join(dir,"program");if runtime.GOOS=="windows"{exe+=".exe"}
  compiler:=cCompiler()
  flags:=[]string{"-std=c17","-Wall","-Wextra","-Wshadow","-Wfloat-conversion","-fdiagnostics-color=never"}
  if compiler=="gcc"{flags=append(flags,"-finput-charset=UTF-8","-fexec-charset=UTF-8","-fdiagnostics-column-unit=byte")}
  flags=append(flags,path,"-o",exe)
  if runtime.GOOS!="windows"{flags=append(flags,"-lm")}
  j.log("▶ "+compiler+" "+strings.Join(flags," "))
  var compilerOutput string
  compilerOutput,err=toolCommand(ctx,dir,compiler,flags,"")
  compilerOutput=filterMainParameterWarnings(compilerOutput,code,name)
  if strings.TrimSpace(compilerOutput)!=""{
   j.Write([]byte(compilerOutput))
   if !strings.HasSuffix(compilerOutput,"\n"){j.log("")}
   if j.errorLog!=nil{j.errorLog.Write([]byte(compilerOutput))}
  }
  if err==nil{err=j.command(ctx,dir,exe,args...)}
 case "go":
  if err=checkGoImports(code);err!=nil{break}
  exe:=filepath.Join(dir,"program");if runtime.GOOS=="windows"{exe+=".exe"}
  j.log("▶ go build -o "+exe+" "+name)
  var compilerOutput string
  compilerOutput,err=goBuild(ctx,dir,name,exe)
  if strings.TrimSpace(compilerOutput)!=""{
   j.log(strings.TrimRight(compilerOutput,"\r\n"))
   if j.errorLog!=nil{j.errorLog.Write([]byte(compilerOutput))}
  }
  if err==nil{
   vetCtx,cancelVet:=context.WithTimeout(ctx,15*time.Second)
   vetOutput,_:=toolCommand(vetCtx,dir,"go",[]string{"vet",name},"")
   cancelVet()
   for _,d:=range parseGoDiagnostics(vetOutput,name,"warning"){
    line:=fmt.Sprintf("%s:%d:%d: warning: %s",name,d.Line,d.Column,d.Message)
    j.log(line);if j.errorLog!=nil{j.errorLog.log(line)}
   }
   if j.tracing{
    if err=j.traceGo(ctx,dir,name,code,args);!j.auto||!errors.Is(err,errNotRecorded){break}
    j.hold=true
   }
   err=j.command(ctx,dir,exe,args...)
  }
 case "java":
  if j.answers!=nil{if err=os.WriteFile(path,[]byte(feedJava(code,filepath.Join(dir,askFile))),0600);err!=nil{break}}
  if j.tracing{err=j.traceJava(ctx,dir,path,args);j.readAsk(dir);break}
  err=j.command(ctx,dir,"java",append([]string{"-Dfile.encoding=UTF-8","-Dstdout.encoding=UTF-8","-Dstderr.encoding=UTF-8","-Dsun.stdout.encoding=UTF-8","-Dsun.stderr.encoding=UTF-8",path},args...)...)
  j.readAsk(dir)
 default:err=errors.New("未対応言語")
 }
 j.finish(ctx,err)
}
func(j *job) setup(ctx context.Context,s boardSetup,image []byte){
 defer func(){j.cancel();j.mu.Lock();j.done=true;j.mu.Unlock()}()
 j.finish(context.WithoutCancel(ctx),j.setupBoard(ctx,s,image))
}
func(j *job) finish(ctx context.Context,err error){
 if ctx.Err()!=nil{j.log("■ 停止しました")}else if err!=nil{
  j.mu.Lock();j.failure=err.Error();j.mu.Unlock()
  j.log("Error: "+err.Error())
 }else{j.log("✓ 完了")}
}
