package main

import (
 "context"
 "io"
 "net/http"
 "net/http/httptest"
 "testing"
 "time"
)

func TestBrowserLifetimeReloadAndMultipleTabs(t *testing.T){
 now:=time.Now()
 l:=newBrowserLifetime(now)
 if l.expired(now.Add(89*time.Second)){t.Fatal("startup expired early")}
 if !l.attach(now.Add(time.Second))||!l.attach(now.Add(2*time.Second)){t.Fatal("attach")}
 l.detach(now.Add(3*time.Second))
 if l.expired(now.Add(time.Hour)){t.Fatal("another tab is alive")}
 l.detach(now.Add(4*time.Second))
 if l.expired(now.Add(8*time.Second)){t.Fatal("reload grace")}
 if !l.attach(now.Add(8*time.Second)){t.Fatal("reload rejected")}
 l.detach(now.Add(9*time.Second))
 if !l.expired(now.Add(14*time.Second)){t.Fatal("last tab did not expire")}
 if l.attach(now.Add(15*time.Second)){t.Fatal("accepted after shutdown")}
}
func TestBrowserLifetimeNoBrowser(t *testing.T){
 now:=time.Now();l:=newBrowserLifetime(now)
 if !l.expired(now.Add(browserStartupGrace)){t.Fatal("startup timeout missing")}
}
func TestLiveStreamDisconnect(t *testing.T){
 l:=newBrowserLifetime(time.Now())
 a:=&app{token:"test",life:l}
 srv:=httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter,r *http.Request){
  if r.Header.Get("X-Kakisute-Token")!="test"{t.Error("token")}
  a.api(w,r)
 }))
 defer srv.Close()
 ctx,cancel:=context.WithCancel(context.Background());defer cancel()
 req,_:=http.NewRequestWithContext(ctx,"GET",srv.URL+"/api/live",nil)
 req.Header.Set("X-Kakisute-Token","test")
 resp,e:=srv.Client().Do(req);if e!=nil{t.Fatal(e)}
 defer resp.Body.Close()
 b:=make([]byte,len(": kakisute\n\n"))
 if _,e=io.ReadFull(resp.Body,b);e!=nil{t.Fatal(e)}
 if resp.Header.Get("Content-Type")!="text/event-stream"{t.Fatal(resp.Header)}
 l.mu.Lock();active:=l.active;l.mu.Unlock()
 if active!=1{t.Fatalf("active=%d",active)}
 cancel();resp.Body.Close()
 until:=time.Now().Add(3*time.Second)
 for time.Now().Before(until){
  l.mu.Lock();active=l.active;l.mu.Unlock()
  if active==0{if !l.expired(time.Now().Add(browserReloadGrace)){t.Fatal("did not expire")};return}
  time.Sleep(10*time.Millisecond)
 }
 t.Fatal("disconnect was not observed")
}
func TestLiveStreamRequiresToken(t *testing.T){
 a:=&app{token:"secret",life:newBrowserLifetime(time.Now())}
 w:=httptest.NewRecorder()
 a.api(w,httptest.NewRequest("GET","/api/live",nil))
 if w.Code!=http.StatusForbidden{t.Fatal(w.Code)}
}

func TestBrowserJobNotification(t *testing.T){
 l:=newBrowserLifetime(time.Now())
 first,second:=l.jobSignal(),l.jobSignal()
 l.notifyJob()
 for _,ch:=range []<-chan struct{}{first,second}{
  select{case <-ch:default:t.Fatal("job notification not delivered")}
 }
 select{case <-l.jobSignal():t.Fatal("notification not reset");default:}
}
func TestBrowserMonitorExpires(t *testing.T){
 l:=newBrowserLifetime(time.Now())
 l.mu.Lock();l.deadline=time.Now().Add(30*time.Millisecond);l.mu.Unlock()
 ctx,cancel:=context.WithCancel(context.Background());defer cancel()
 go l.monitor(ctx,cancel)
 select{case <-ctx.Done():case <-time.After(2*time.Second):t.Fatal("monitor did not exit")}
}
