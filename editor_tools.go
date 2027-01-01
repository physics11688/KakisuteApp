package main

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"runtime"
	"strconv"
	"strings"
	"time"
)

// Python syntax checker is embedded in python_checker.go.

type diagnostic struct {
	Line int `json:"line"`
	Column int `json:"column"`
	Length int `json:"length,omitempty"`
	Severity string `json:"severity"`
	Message string `json:"message"`
	Unit string `json:"unit"`
	// Only pycc fills these. Its messages are already in Japanese.
	Source string `json:"source,omitempty"`
	Advice string `json:"advice,omitempty"`
	Values string `json:"values,omitempty"`
	Flow string `json:"flow,omitempty"`
	Words []glossaryWord `json:"words,omitempty"`
	Fix *diagnosticFix `json:"fix,omitempty"`
}
// What a technical word in the message means.
type glossaryWord struct {
	Word string `json:"word"`
	Meaning string `json:"meaning"`
}
// Replace line Line with Code, or put Insert at the top.
type diagnosticFix struct {
	Line int `json:"line,omitempty"`
	Code string `json:"code,omitempty"`
	Insert string `json:"insert,omitempty"`
}
type formatResult struct {
	Code string `json:"code"`
	Tool string `json:"tool"`
}
func toolCommand(ctx context.Context, dir, name string, args []string, input string) (string,error) {
	cmd := exec.CommandContext(ctx,name,args...)
	configureProcess(cmd)
	cmd.Dir=dir
	cmd.WaitDelay=2*time.Second
	cmd.Env=append(os.Environ(),"PYTHONIOENCODING=utf-8","PYTHONUTF8=1","LC_ALL=C","LANG=C")
	if name=="go"{cmd.Env=goCompilerEnv(dir)}
	cmd.Stdin=strings.NewReader(input)
	j:=&job{}
	// Separate decoders preserve multibyte characters across pipe reads.
	stdout:=&outputDecoder{dst:j}
	stderr:=&outputDecoder{dst:j}
	cmd.Stdout=stdout;cmd.Stderr=stderr
	err:=cmd.Run()
	_ = stdout.Flush();_ = stderr.Flush()
	out,_:=j.snapshot()
	if ctx.Err()!=nil{return out,ctx.Err()}
	return out,err
}
func pythonTool(ctx context.Context,dir,mode,code string)(string,error){
	p,flags,err:=pythonCommand()
	if err!=nil{return "",err}
	return toolCommand(ctx,dir,p,append(flags,"-I","-X","utf8","-c",pythonCheckScript,mode),code)
}
// javac names the missing symbol only in the lines below "cannot find symbol".
func javaSymbol(message string,rest []string)string{
	if message!="cannot find symbol"{return ""}
	symbol,kind:="",""
	for i,s:=range rest{
		if i>5||compilerDiag.MatchString(s){break}
		s=strings.TrimSpace(s)
		if t,ok:=strings.CutPrefix(s,"symbol:");ok{symbol=": "+strings.Join(strings.Fields(t)," ")}
		if k:=strings.Index(s," of type ");strings.HasPrefix(s,"location:")&&k>=0{kind=" ["+s[k+9:]+"]"}
	}
	if symbol==""{return ""}
	return symbol+kind
}
var compilerDiag=regexp.MustCompile("^(.+?):([0-9]+):(?:([0-9]+):)?\\s*(fatal error|error|warning):\\s*(.*)$")
func parseDiagnostics(out,name string)[]diagnostic{
	d:=[]diagnostic{}
	lines:=strings.Split(strings.ReplaceAll(out,"\r\n","\n"),"\n")
	for i,s:=range lines{
		m:=compilerDiag.FindStringSubmatch(s)
		if m==nil||filepath.Base(m[1])!=name{continue}
		line,_:=strconv.Atoi(m[2]);col,_:=strconv.Atoi(m[3])
		unit:="byte"
		if col==0{
			unit="rune";col=1
			if i+2<len(lines){
				if n:=strings.Index(lines[i+2],"^");n>=0{col=len([]rune(lines[i+2][:n]))+1}
			}
		}
		severity:="error";if m[4]=="warning"{severity="warning"}
		d=append(d,diagnostic{Line:line,Column:col,Severity:severity,Message:m[5]+javaSymbol(m[5],lines[i+1:]),Unit:unit})
		if len(d)>=100{break}
	}
	return d
}
func checkCode(ctx context.Context,lang,code string)([]diagnostic,error){return checkBoardCode(ctx,lang,"","",code)}
func checkBoardCode(ctx context.Context,lang,board,engine,code string)([]diagnostic,error){
	if len(code)>256<<10{return nil,fmt.Errorf("リアルタイム検査は256 KiBまでです")}
	timeout:=8*time.Second
	// A cold JVM can take longer to start, especially on CI or older PCs.
	// Editing cancels the request, so the upper limit does not block typing.
	if lang=="java"{timeout=20*time.Second}
	if lang=="go"{timeout=45*time.Second}
	ctx,cancel:=context.WithTimeout(ctx,timeout);defer cancel()
	dir,err:=os.MkdirTemp("","kakisute-check-");if err!=nil{return nil,err};defer os.RemoveAll(dir)
	if lang=="uno"{
		// The PC's Python is optional here; the board checks the syntax as well.
		limits:=modelOf(board).diagnostics(code)
		if _,_,e:=pythonCommand();e!=nil{return limits,nil}
		d,e:=checkCode(ctx,"py",code);if e!=nil{return limits,nil}
		return append(limits,d...),nil
	}
	if lang=="py"{
		out,e:=pythonTool(ctx,dir,"check",code);if e!=nil{return nil,fmt.Errorf("Python検査: %w",e)}
		d:=[]diagnostic{};if e=json.Unmarshal([]byte(out),&d);e!=nil{return nil,fmt.Errorf("Python検査の結果を読み取れません: %w",e)};return d,nil
	}
	name:="Kakisute_code.c";if lang=="java"{name=javaName(code)+".java"};if lang=="go"{name="Kakisute_code.go"}
	if err=os.WriteFile(filepath.Join(dir,name),[]byte(code),0600);err!=nil{return nil,err}
	if lang=="c"&&cEngine(engine)=="pycc"{return pyccCheck(ctx,dir,name)}
	if lang=="go"{
  if e:=checkGoImports(code);e!=nil{return []diagnostic{{Line:1,Column:1,Severity:"error",Message:e.Error(),Unit:"byte"}},nil}
  exe:=filepath.Join(dir,"check");if runtime.GOOS=="windows"{exe+=".exe"}
  out,e:=goBuild(ctx,dir,name,exe)
  d:=parseGoDiagnostics(out,name,"error")
  if e!=nil{if len(d)==0{return nil,fmt.Errorf("Go検査: %w: %s",e,strings.TrimSpace(out))};return d,nil}
  vet,e:=toolCommand(ctx,dir,"go",[]string{"vet",name},"")
  w:=parseGoDiagnostics(vet,name,"warning")
  if e!=nil&&len(w)==0{return d,nil}
  return append(d,w...),nil
 }
 var compiler string
 var args []string
	switch lang{
	case "c":
		compiler=cCompiler()
		args=[]string{"-std=c17","-fsyntax-only","-Wall","-Wextra","-Wshadow","-Wfloat-conversion","-fdiagnostics-color=never"}
		if compiler=="gcc"{args=append(args,"-finput-charset=UTF-8","-fdiagnostics-column-unit=byte")}
		args=append(args,name)
	case "java":
		compiler="javac"
		args=[]string{"-proc:none","-Xlint:deprecation,unchecked,rawtypes","-encoding","UTF-8","-J-Duser.language=en","-J-Duser.country=US","-classpath",dir,"-d",dir,name}
	default:return nil,fmt.Errorf("未対応言語")
	}
	if _,err=exec.LookPath(compiler);err!=nil{return nil,fmt.Errorf("%s が見つかりません",compiler)}
	out,err:=toolCommand(ctx,dir,compiler,args,"")
	if lang=="c"{out=filterMainParameterWarnings(out,code,name)}
	d:=parseDiagnostics(out,name)
	if err!=nil&&len(d)==0{return nil,fmt.Errorf("%s 検査: %v: %s",compiler,err,strings.TrimSpace(out))}
	return d,nil
}
func indentBraces(code string)string{
	// Avoid rewriting preprocessor continuations or Java text blocks.
	if strings.Contains(code,"\\\n")||strings.Contains(code,"\\\r\n")||strings.Contains(code,"\"\"\""){return code}
	masked:=strings.Split(mask(code),"\n")
	lines:=strings.Split(code,"\n")
	depth:=0
	inComment:=false
	for i,line:=range lines{
		m:=strings.TrimSpace(masked[i])
		trim:=strings.TrimLeft(line," \t")
		// Preserve comment layout and all preprocessor directives.
		if !inComment&&!strings.HasPrefix(trim,"#")&&m!=""{
			n:=depth
			for _,r:=range m{if r!='}'{break};n--}
			if n<0{n=0}
			lines[i]=strings.Repeat(" ",4*n)+trim
		}
		if !strings.HasPrefix(trim,"#"){
			depth+=strings.Count(m,"{")-strings.Count(m,"}")
			if depth<0{depth=0}
		}
		if strings.Contains(line,"/*")&&!strings.Contains(line,"*/"){inComment=true}
		if strings.Contains(line,"*/"){inComment=false}
	}
	return strings.Join(lines,"\n")
}
func formatCode(ctx context.Context,lang,code string)(formatResult,error){
	if lang=="go"{return formatGo(code)}
	if lang=="uno"{lang="py"}
	ctx,cancel:=context.WithTimeout(ctx,10*time.Second);defer cancel()
	dir,err:=os.MkdirTemp("","kakisute-format-");if err!=nil{return formatResult{},err};defer os.RemoveAll(dir)
	if lang=="py"{
		for _,name:=range []string{"ruff","black"}{
			if _,e:=exec.LookPath(name);e!=nil{continue}
			args:=[]string{"--isolated","format","-"};if name=="black"{args=[]string{"--quiet","-"}}
			cmd:=exec.CommandContext(ctx,name,args...)
			configureProcess(cmd);cmd.Dir=dir;cmd.Stdin=strings.NewReader(code)
			cmd.Env=append(os.Environ(),"PYTHONUTF8=1","PYTHONIOENCODING=utf-8")
			var b bytes.Buffer;cmd.Stdout=&b
			if e:=cmd.Run();e!=nil{return formatResult{},fmt.Errorf("%s: %w",name,e)}
			return formatResult{b.String(),name},nil
		}
		out,e:=pythonTool(ctx,dir,"format",code);if e!=nil{return formatResult{},e}
		var result string
		if e=json.Unmarshal([]byte(out),&result);e!=nil{
			var msg map[string]string
			if json.Unmarshal([]byte(out),&msg)==nil{return formatResult{},fmt.Errorf("%s",msg["error"])}
			return formatResult{},e
		}
		return formatResult{result,"Python標準・インデント整形"},nil
	}
	if lang!="c"&&lang!="java"{return formatResult{},fmt.Errorf("未対応言語")}
	if _,e:=exec.LookPath("clang-format");e==nil{
		name:="scratch.c";if lang=="java"{name="Scratch.java"}
		// Keep a separate stdout buffer: warnings must not enter source code.
		cmd:=exec.CommandContext(ctx,"clang-format","--assume-filename="+name,"--style={BasedOnStyle: LLVM, IndentWidth: 4}")
		configureProcess(cmd);cmd.Dir=dir;cmd.Stdin=strings.NewReader(code)
		var b bytes.Buffer;cmd.Stdout=&b
		if e=cmd.Run();e!=nil{return formatResult{},e}
		return formatResult{b.String(),"clang-format"},nil
	}
	return formatResult{indentBraces(code),"標準・インデント整形"},nil
}
