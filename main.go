package main

import (
 "context"
 "crypto/rand"
 "embed"
 "encoding/hex"
 "encoding/json"
 "fmt"
 "io"
 "log"
 "net"
 "net/http"
 "os"
 "os/exec"
 "os/signal"
 "path/filepath"
 "runtime"
 "strings"
 "sync"
 "syscall"
 "time"
 "errors"
)

//go:embed web/*
var assets embed.FS

type request struct {
 Lang string `json:"lang"`
 Code string `json:"code"`
 Args string `json:"args"`
 Name string `json:"name"`
 Line int `json:"line"`
 Interactive bool `json:"interactive"`
 Input string `json:"input"`
 Quick bool `json:"quick"`
 Save bool `json:"save"`
 Trace bool `json:"trace"`
 Board string `json:"board"`
 Engine string `json:"engine"`
 Setup *boardSetup `json:"setup"`
 Files map[string]string `json:"files"`
 Answers []string `json:"answers"`
}
// The open files of a language; see web/tabs.js.
type tabRow struct{
 At int `json:"at"`
 List []tabFile `json:"list"`
}
type tabFile struct{
 Name string `json:"name"`
 Text string `json:"text"`
 File bool `json:"file"`
 Saved bool `json:"saved"`
 Answers []string `json:"answers,omitempty"`
}
type settings struct{
 Lang string `json:"lang"`
 Drafts map[string]string `json:"drafts"`
 Tabs map[string]tabRow `json:"tabs"`
 Font int `json:"font"`
 Board string `json:"board"`
 Engine string `json:"engine"`
 Theme string `json:"theme"`
 Live bool `json:"live"` // 自動実行
}
func normalizeTheme(theme string) string {
 switch theme {case "dark","ocean","sakura-night","forest","blackboard","light","sakura","mint","sky","paper":return theme;default:return "dark"}
}
type app struct {
 mu sync.Mutex
 current *job
 token string
 dir string
 host string
 life *browserLifetime
 runContext context.Context
 jobs sync.WaitGroup
 stopping bool
 checkSlot chan struct{}
 updater *updater
}
func respond(w http.ResponseWriter,v any){w.Header().Set("Content-Type","application/json; charset=utf-8");json.NewEncoder(w).Encode(v)}
func fail(w http.ResponseWriter,err error){w.Header().Set("Content-Type","application/json; charset=utf-8");w.WriteHeader(http.StatusBadRequest);respond(w,map[string]string{"error":err.Error()})}
func decode(w http.ResponseWriter,r *http.Request,v any)error{
 r.Body=http.MaxBytesReader(w,r.Body,4<<20)
 d:=json.NewDecoder(r.Body);d.DisallowUnknownFields();if e:=d.Decode(v);e!=nil{return e};if e:=d.Decode(new(any));e!=io.EOF{return fmt.Errorf("invalid JSON body")};return nil
}
func(a *app) save(q request)(string,error){
 if _,ok:=templates[q.Lang];!ok{return "",fmt.Errorf("未対応言語")}
 dir:=filepath.Join(a.dir,"sources");if e:=os.MkdirAll(dir,0700);e!=nil{return "",e}
 name:="Kakisute_code."+q.Lang;if q.Lang=="java"{name=javaName(q.Code)+".java"};if q.Lang=="uno"{name="Kakisute_arduino.py"}
 path:=filepath.Join(dir,name);return path,os.WriteFile(path,[]byte(q.Code),0600)
}
func(a *app) api(w http.ResponseWriter,r *http.Request){
 if r.Header.Get("X-Kakisute-Token")!=a.token{http.Error(w,"Forbidden",403);return}
 if r.Method=="GET"&&r.URL.Path=="/api/live"{
  if a.life==nil{http.NotFound(w,r);return}
  a.life.stream(w,r);return
 }
 if r.URL.Path=="/api/update"||r.URL.Path=="/api/restart"{a.updateAPI(w,r);return}
 if r.Method=="GET"&&r.URL.Path=="/api/status"{
  a.mu.Lock();j:=a.current;a.mu.Unlock();if j==nil{respond(w,map[string]any{"output":"","done":true});return}
  s,d:=j.snapshot();stderr,failure:=j.errorSnapshot();j.mu.Lock();found:=j.diagnostics;steps:="";if d{steps=j.steps};j.mu.Unlock()
  respond(w,map[string]any{"output":s,"done":d,"stderr":stderr,"failure":failure,"diagnostics":found,"steps":steps});return
 }
 if r.Method=="GET"&&r.URL.Path=="/api/settings"{
  s:=settings{Lang:"py",Drafts:map[string]string{},Font:16,Theme:"dark"};if b,e:=os.ReadFile(filepath.Join(a.dir,"settings.json"));e==nil{_ = json.Unmarshal(b,&s)}
  if _,ok:=templates[s.Lang];!ok{s.Lang="py"};if arduinoEdition{s.Lang="uno"};if s.Font<10||s.Font>32{s.Font=16};if s.Drafts==nil{s.Drafts=map[string]string{}}
  s.Theme=normalizeTheme(s.Theme);s.Board=modelOf(s.Board).id;s.Engine=normalizeEngine(s.Engine)
  respond(w,map[string]any{"settings":s,"templates":templates,"firmware":strings.TrimSpace(firmwareVersion),"python":hasPython(),"autoEngine":cEngine("auto")});return
 }
 if r.Method=="GET"&&r.URL.Path=="/api/boards"{
  found,e:=reachableBoards();if e!=nil{fail(w,e);return};respond(w,found);return
 }
 if r.Method=="GET"&&r.URL.Path=="/api/licenses"{respond(w,licenses);return}
 if r.Method!="POST"{http.Error(w,"Method not allowed",405);return}
 if r.URL.Path=="/api/settings"{
  var s settings;if e:=decode(w,r,&s);e!=nil{fail(w,e);return}
  s.Theme=normalizeTheme(s.Theme);s.Board=modelOf(s.Board).id;s.Engine=normalizeEngine(s.Engine)
  b,e:=json.MarshalIndent(s,"","  ");if e==nil{e=os.WriteFile(filepath.Join(a.dir,"settings.json"),b,0600)};if e!=nil{fail(w,e);return};respond(w,true);return
 }
 var q request;if e:=decode(w,r,&q);e!=nil{fail(w,e);return}
 if r.URL.Path=="/api/check"{
  if q.Quick&&q.Lang=="go"{if len(q.Code)>256<<10{fail(w,fmt.Errorf("リアルタイム検査は256 KiBまでです"));return};respond(w,quickGoCheck(q.Code));return}
  if a.checkSlot!=nil{select{case a.checkSlot<-struct{}{}:defer func(){<-a.checkSlot}();case <-r.Context().Done():return}}
  if r.Context().Err()!=nil{return}
  d,e:=checkBoardCode(r.Context(),q.Lang,q.Board,q.Engine,q.Code);if e!=nil{fail(w,e);return};respond(w,d);return
 }
 if r.URL.Path=="/api/auto"{a.autoRun(w,r,q);return}
 if r.URL.Path=="/api/format"{
  f,e:=formatCode(r.Context(),q.Lang,q.Code);if e!=nil{fail(w,e);return};respond(w,f);return
 }
 a.mu.Lock();defer a.mu.Unlock()
 switch r.URL.Path{
 case "/api/detect":if arduinoEdition{respond(w,"uno")}else{respond(w,detect(q.Code,q.Name,q.Lang))}
 case "/api/run","/api/setup":
  if a.stopping||(a.runContext!=nil&&a.runContext.Err()!=nil){fail(w,fmt.Errorf("Kakisute は終了中です"));return}
  if _,ok:=templates[q.Lang];!ok&&q.Setup==nil{fail(w,fmt.Errorf("未対応言語"));return}
  if a.current!=nil{_,done:=a.current.snapshot();if !done{fail(w,fmt.Errorf("実行中です。先に停止してください"));return}}
  if r.URL.Path=="/api/setup"{
   if q.Setup==nil{fail(w,fmt.Errorf("設定がありません"));return}
   if e:=q.Setup.check();e!=nil{fail(w,e);return}
   var image []byte
   if q.Setup.Write{var e error;if image,e=firmwareFor(modelOf(q.Setup.Board));e!=nil{fail(w,e);return}}
   parent:=a.runContext;if parent==nil{parent=context.Background()}
   ctx,cancel:=context.WithCancel(parent);j:=&job{cancel:cancel,errorLog:&job{}};a.current=j;a.jobs.Add(1)
   go func(){defer a.jobs.Done();j.setup(ctx,*q.Setup,image)}();if a.life!=nil{a.life.notifyJob()};respond(w,true);return
  }
  var args []string;var e error
  if q.Lang!="uno"{args,e=splitArgs(q.Args);if e!=nil{fail(w,e);return}}
  code:=q.Code;if q.Line>0{code,e=cutCode(q,cEngine(q.Engine));if e!=nil{fail(w,e);return}}
  if _,e=a.save(q);e!=nil{fail(w,e);return}
  parent:=a.runContext;if parent==nil{parent=context.Background()}
  ctx,cancel:=context.WithCancel(parent);j:=&job{cancel:cancel,errorLog:&job{},engine:q.Engine,files:q.Files,tracing:q.Trace&&!q.Save,board:boardRun{port:strings.TrimSpace(q.Args),model:q.Board,save:q.Save,interactive:q.Interactive}};a.current=j
  a.jobs.Add(1)
  go func(){defer a.jobs.Done();j.run(ctx,q.Lang,code,args,q.Interactive)}();if a.life!=nil{a.life.notifyJob()};respond(w,true)
 case "/api/stop":if a.current!=nil{a.current.cancel()};respond(w,true)
 case "/api/input":
  if a.current==nil{fail(w,fmt.Errorf("実行中ではありません"));return}
  // Do not hold the application lock during a potentially blocking pipe write.
  j:=a.current;a.mu.Unlock();e:=j.send(q.Input);a.mu.Lock();if e!=nil{fail(w,e);return};respond(w,true)
 case "/api/vscode":
  p,e:=a.save(q);if e==nil{cmd:=exec.Command("code","-n",p);configureLaunch(cmd);e=cmd.Start();if e==nil{go cmd.Wait()}}
  if e!=nil{fail(w,e);return};respond(w,p)
 default:http.NotFound(w,r)
 }
}
func(a *app) ServeHTTP(w http.ResponseWriter,r *http.Request){
 if r.Host!=a.host{http.Error(w,"Forbidden",403);return}
 if origin:=r.Header.Get("Origin");origin!=""&&origin!="http://"+a.host{http.Error(w,"Forbidden",403);return}
 w.Header().Set("Cache-Control","no-store");w.Header().Set("X-Content-Type-Options","nosniff")
 w.Header().Set("Content-Security-Policy","default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'")
 if strings.HasPrefix(r.URL.Path,"/api/"){a.api(w,r);return}
 if r.Method!="GET"{http.Error(w,"Method not allowed",405);return}
 if r.URL.Path=="/"{
  if r.URL.Query().Get("token")!=a.token{http.Error(w,"Forbidden",403);return}
  b:=indexPage();w.Header().Set("Content-Type","text/html; charset=utf-8");w.Write(b);return
 }
 name:=strings.TrimPrefix(r.URL.Path,"/");if name!="app.js"&&name!="variables.js"&&name!="live.js"&&name!="files.js"&&name!="tabs.js"&&name!="tab-bar.js"&&name!="guide.js"&&name!="update.js"&&name!="completion.js"&&name!="boards.js"&&name!="completion-python.js"&&name!="completion-c.js"&&name!="completion-guide.js"&&name!="history.js"&&name!="line-commands.js"&&name!="editor-tools.js"&&name!="error-help.js"&&name!="error-school.js"&&name!="completion-data.js"&&name!="completion-types.js"&&name!="error-details.js"&&name!="samples.js"&&name!="drawing.js"&&name!="style.css"&&name!="icon.svg"&&name!="icon.ico"{http.NotFound(w,r);return}
 b,e:=assets.ReadFile("web/"+name);if e!=nil{http.NotFound(w,r);return}
 if name=="icon.svg"&&len(editionIcon)>0{b=editionIcon}
 if strings.HasSuffix(name,".js"){w.Header().Set("Content-Type","text/javascript; charset=utf-8")}else if name=="icon.svg"{w.Header().Set("Content-Type","image/svg+xml")}else if name=="icon.ico"{w.Header().Set("Content-Type","image/x-icon")}else{w.Header().Set("Content-Type","text/css; charset=utf-8")};w.Write(b)
}
// The Arduino edition is the same page under its own name; app.js and the style
// sheet look at data-edition.
func indexPage()[]byte{
 b,_:=assets.ReadFile("web/index.html");if !arduinoEdition{return b}
 return []byte(strings.NewReplacer("<html ","<html data-edition=\"unoos\" ","書き捨て.app",productName).Replace(string(b)))
}
func hasPython()bool{_,_,e:=pythonCommand();return e==nil}
func openBrowser(url string)error{
 var cmd *exec.Cmd
 switch runtime.GOOS{case "windows":cmd=exec.Command("rundll32","url.dll,FileProtocolHandler",url);case "darwin":cmd=exec.Command("open",url);default:cmd=exec.Command("xdg-open",url)}
 configureLaunch(cmd)
 if e:=cmd.Start();e!=nil{return e}
 go func(){if e:=cmd.Wait();e!=nil{log.Printf("browser launcher: %v",e)}}()
 return nil
}
func runApp(foreground bool) (result error) {
 base,e:=os.UserConfigDir();if e!=nil{return e}
 dir:=filepath.Join(base,settingsFolder);if e=os.MkdirAll(dir,0700);e!=nil{return e}
 if !foreground {
  f,e:=os.OpenFile(filepath.Join(dir,"kakisute.log"),os.O_WRONLY|os.O_CREATE|os.O_TRUNC,0600)
  if e!=nil{return e};defer f.Close()
  log.SetOutput(f)
  defer func(){if result!=nil{log.Print(result)}}()
 }
 b:=make([]byte,32);if _,e=rand.Read(b);e!=nil{return e}
 l,e:=net.Listen("tcp4","127.0.0.1:0");if e!=nil{return e};defer l.Close()
 ctx,cancel:=signal.NotifyContext(context.Background(),os.Interrupt,syscall.SIGTERM);defer cancel()
 a:=&app{token:hex.EncodeToString(b),dir:dir,host:l.Addr().String(),life:newBrowserLifetime(time.Now()),runContext:ctx,checkSlot:make(chan struct{},1),updater:newUpdater()}
 url:="http://"+a.host+"/?token="+a.token
 if foreground{fmt.Println("Kakisute:",url);fmt.Println("タブを閉じると終了します。")}
 srv:=&http.Server{Handler:a,ReadHeaderTimeout:10*time.Second,IdleTimeout:90*time.Second,BaseContext:func(net.Listener)context.Context{return ctx}}
 stopped:=make(chan error,1)
 go func(){stopped<-srv.Serve(l)}()
 go a.life.monitor(ctx,cancel)
 if os.Getenv("KAKISUTE_NO_BROWSER")!="1"{if e=openBrowser(url);e!=nil{cancel()}}
 var serverErr error
 select {
 case <-ctx.Done():
 case serverErr=<-stopped:cancel()
 }
 // Block new jobs, cancel running code and let its cleanup finish.
 a.mu.Lock();a.stopping=true;if a.current!=nil{a.current.cancel()};a.mu.Unlock()
 shutdownCtx,shutdownCancel:=context.WithTimeout(context.Background(),5*time.Second)
 if err:=srv.Shutdown(shutdownCtx);err!=nil{_ = srv.Close()}
 shutdownCancel()
 a.jobs.Wait()
 if e!=nil{return fmt.Errorf("ブラウザを起動できません: %w",e)}
 if serverErr!=nil&&!errors.Is(serverErr,http.ErrServerClosed){return serverErr}
 return nil
}

func main(){
 if len(os.Args)>1&&os.Args[1]=="--version"{version,_:=splitVersion(versionFile);fmt.Println(version);return}
 foreground:=len(os.Args)>1&&os.Args[1]=="--foreground"
 child:=len(os.Args)>1&&os.Args[1]=="--background-child"
 if !foreground&&!child{
  detached,e:=detachLauncher()
  if e!=nil{startupError(productName+": "+e.Error());return}
  if detached{return}
 }
 if e:=runApp(foreground);e!=nil{
  if foreground{fmt.Fprintln(os.Stderr,e)}else{startupError(productName+": "+e.Error())}
 }
}
