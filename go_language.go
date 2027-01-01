package main

import (
 "context"
 "errors"
 "os"
 "os/exec"
 "path/filepath"
 "regexp"
 "runtime"
 "sort"
 "strconv"
 "strings"
)

const goTemplate = "package main\n\nimport \"fmt\"\n\nfunc main() {\n    fmt.Println(\"Hello, World!\")\n}\n"

func goCompilerEnv(dir string) []string {
 // Scratch files are independent of the host's module and workspace settings.
 // Do not download modules, toolchains, or invoke cgo during live checking.
 return append(os.Environ(),"GOENV=off","GOPATH="+filepath.Join(dir,"gopath"),"GO111MODULE=off","GOWORK=off","GOTOOLCHAIN=local","GOPROXY=off","GOSUMDB=off","GOFLAGS=","CGO_ENABLED=0","GOOS="+runtime.GOOS,"GOARCH="+runtime.GOARCH)
}
var goDiag = regexp.MustCompile(`^(.+?\.go):([0-9]+):(?:([0-9]+):)?\s*(.+)$`)
func parseGoDiagnostics(out,name,severity string)[]diagnostic{
 d:=[]diagnostic{}
 for _,line:=range strings.Split(strings.ReplaceAll(out,"\r\n","\n"),"\n"){
  m:=goDiag.FindStringSubmatch(line)
  if m==nil||filepath.Base(m[1])!=name{continue}
  row,_:=strconv.Atoi(m[2]);col,_:=strconv.Atoi(m[3]);if col<1{col=1}
  d=append(d,diagnostic{Line:row,Column:col,Severity:severity,Message:m[4],Unit:"byte"})
  if len(d)>=100{break}
 }
 // Often only a result of another mistake, so show it after the others.
 sort.SliceStable(d,func(a,b int)bool{return !unusedImport(d[a])&&unusedImport(d[b])})
 return d
}
func unusedImport(d diagnostic)bool{return strings.HasSuffix(d.Message,"imported and not used")}
func goBuild(ctx context.Context,dir,name,exe string)(string,error){
 if _,e:=exec.LookPath("go");e!=nil{return "",errors.New("Go が見つかりません。GoをインストールしPATHを確認してください")}
 return toolCommand(ctx,dir,"go",[]string{"build","-o",exe,name},"")
}
