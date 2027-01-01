package main

import (
 "encoding/json"
 "net/http/httptest"
 "os"
 "path/filepath"
 "strings"
 "testing"
)

func TestThemeSettings(t *testing.T){
 a:=&app{token:"test",dir:t.TempDir()}
 get:=func()settings{
  r:=httptest.NewRequest("GET","/api/settings",nil);r.Header.Set("X-Kakisute-Token","test")
  w:=httptest.NewRecorder();a.api(w,r)
  if w.Code!=200{t.Fatal(w.Code,w.Body.String())}
  var data struct{Settings settings}
  if e:=json.Unmarshal(w.Body.Bytes(),&data);e!=nil{t.Fatal(e)}
  return data.Settings
 }
 if s:=get();s.Theme!="dark"{t.Fatal(s)}
 if e:=os.WriteFile(filepath.Join(a.dir,"settings.json"),[]byte("{\"lang\":\"c\",\"font\":20,\"drafts\":{\"c\":\"test\"}}"),0600);e!=nil{t.Fatal(e)}
 if s:=get();s.Theme!="dark"||s.Lang!="c"||s.Font!=20||s.Drafts["c"]!="test"{t.Fatal(s)}
 for _,v:=range []string{"light","ocean","paper","blackboard","dark","invalid"}{
  r:=httptest.NewRequest("POST","/api/settings",strings.NewReader("{\"lang\":\"c\",\"font\":20,\"drafts\":{\"c\":\"test\"},\"theme\":\""+v+"\"}"));r.Header.Set("X-Kakisute-Token","test")
  w:=httptest.NewRecorder();a.api(w,r)
  if w.Code!=200{t.Fatal(w.Code,w.Body.String())}
  if s:=get();s.Theme!=normalizeTheme(v)||s.Drafts["c"]!="test"{t.Fatal(s)}
 }
}
func TestThemeAssets(t *testing.T){
 css,e:=assets.ReadFile("web/style.css");if e!=nil{t.Fatal(e)}
 html,e:=assets.ReadFile("web/index.html");if e!=nil{t.Fatal(e)}
 js,e:=assets.ReadFile("web/app.js");if e!=nil{t.Fatal(e)}
 for _,v:=range []string{"dark","ocean","sakura-night","forest","blackboard","light","sakura","mint","sky","paper"}{
  if !strings.Contains(string(css),"html[data-theme=\""+v+"\"]")||!strings.Contains(string(html),"value=\""+v+"\""){t.Fatal("missing theme",v)}
 }
 if !strings.Contains(string(js),"applyTheme(x.settings.theme)")||strings.Count(string(js),"theme:$(\"theme\").value")!=1||strings.Count(string(js),"settingsNow()")!=3{t.Fatal("theme persistence not wired")}
}
