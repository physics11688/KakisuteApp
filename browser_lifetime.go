package main

import (
 "context"
 "fmt"
 "net/http"
 "sync"
 "time"
)

const browserStartupGrace = 90*time.Second
const browserReloadGrace = 5*time.Second

// A live HTTP stream is the lease for each open editor tab. Unlike a
// JavaScript heartbeat timer, a background tab does not have to run JS.
type browserLifetime struct {
 mu sync.Mutex
 active int
 deadline time.Time
 closing bool
 changed chan struct{}
 jobChanged chan struct{}
}

func newBrowserLifetime(now time.Time) *browserLifetime {
 return &browserLifetime{deadline: now.Add(browserStartupGrace),changed:make(chan struct{},1),jobChanged:make(chan struct{})}
}

func (l *browserLifetime) attach(now time.Time) bool {
 l.mu.Lock()
 defer l.mu.Unlock()
 if l.closing || (l.active==0 && !now.Before(l.deadline)) {
  l.closing=true
  l.signalChange()
  return false
 }
 l.active++
 l.signalChange()
 return true
}

func (l *browserLifetime) detach(now time.Time) {
 l.mu.Lock()
 defer l.mu.Unlock()
 if l.active==0{return}
 l.active--
 if l.active==0 {l.deadline=now.Add(browserReloadGrace)}
 l.signalChange()
}

// Only the first expiry commits shutdown. A reload can attach before it.
func (l *browserLifetime) expired(now time.Time) bool {
 l.mu.Lock()
 defer l.mu.Unlock()
 if l.closing{return true}
 if l.active>0||now.Before(l.deadline){return false}
 l.closing=true
 return true
}

// Called while holding l.mu.
func (l *browserLifetime) signalChange(){
 select{case l.changed<-struct{}{}:default:}
}
func (l *browserLifetime) notifyJob(){
 l.mu.Lock();defer l.mu.Unlock()
 close(l.jobChanged);l.jobChanged=make(chan struct{})
}
func (l *browserLifetime) jobSignal()<-chan struct{}{
 l.mu.Lock();defer l.mu.Unlock();return l.jobChanged
}

func (l *browserLifetime) monitor(ctx context.Context,cancel context.CancelFunc) {
 for {
  now:=time.Now()
  if l.expired(now){cancel();return}
  l.mu.Lock();active,deadline:=l.active,l.deadline;l.mu.Unlock()
  var timer *time.Timer
  var tick <-chan time.Time
  if active==0{timer=time.NewTimer(time.Until(deadline));tick=timer.C}
  select{case <-ctx.Done():if timer!=nil{timer.Stop()};return
  case <-l.changed:
  case <-tick:}
  if timer!=nil{timer.Stop()}
 }
}

func (l *browserLifetime) stream(w http.ResponseWriter,r *http.Request) {
 if !l.attach(time.Now()){http.Error(w,"Kakisute is closing",http.StatusServiceUnavailable);return}
 defer func(){l.detach(time.Now())}()
 w.Header().Set("Content-Type","text/event-stream")
 w.Header().Set("Cache-Control","no-store")
 w.Header().Set("X-Accel-Buffering","no")
 rc:=http.NewResponseController(w)
 send:=func(message string)error{
  // Limit a blocked write if the browser has disappeared.
  _=rc.SetWriteDeadline(time.Now().Add(5*time.Second))
  if _,e:=fmt.Fprint(w,message);e!=nil{return e}
  e:=rc.Flush()
  _=rc.SetWriteDeadline(time.Time{})
  return e
 }
 jobs:=l.jobSignal()
 if send(": kakisute\n\n")!=nil{return}
 ticker:=time.NewTicker(10*time.Second)
 defer ticker.Stop()
 for {
  select {
  case <-r.Context().Done():return
  case <-ticker.C:
   if send(": kakisute\n\n")!=nil{return}
  case <-jobs:
   jobs=l.jobSignal()
   if send("event: job\ndata: changed\n\n")!=nil{return}
  }
 }
}
