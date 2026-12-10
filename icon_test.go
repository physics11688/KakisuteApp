package main

import (
 "debug/pe"
 "encoding/binary"
 "net/http/httptest"
 "os"
 "runtime"
 "testing"
)

func TestAppIconAssets(t *testing.T) {
 for _,p:=range []string{"/icon.svg","/icon.ico"} {
  a:=&app{host:"127.0.0.1:1234"}
  w:=httptest.NewRecorder()
  a.ServeHTTP(w,httptest.NewRequest("GET","http://"+a.host+p,nil))
  if w.Code!=200 {t.Fatalf("%s: %d",p,w.Code)}
  if p=="/icon.svg" && w.Header().Get("Content-Type")!="image/svg+xml"{t.Fatal(w.Header())}
  if p=="/icon.ico" {
   data:=w.Body.Bytes()
   if len(data)<6||binary.LittleEndian.Uint16(data[2:])!=1||binary.LittleEndian.Uint16(data[4:])!=5 {t.Fatal("invalid ICO")}
  }
 }
}
func TestWindowsExecutableIcon(t *testing.T){
 if runtime.GOOS!="windows"{t.Skip("Windows PE resources")}
 path,e:=os.Executable();if e!=nil{t.Fatal(e)}
 f,e:=pe.Open(path);if e!=nil{t.Fatal(e)};defer f.Close()
 s:=f.Section(".rsrc");if s==nil{t.Fatal("missing PE resource section")}
 d,e:=s.Data();if e!=nil{t.Fatal(e)}
 if len(d)<32||binary.LittleEndian.Uint16(d[14:])<2||binary.LittleEndian.Uint32(d[16:])!=3||binary.LittleEndian.Uint32(d[24:])!=14{t.Fatal("missing icon/group resource")}
 // Check that the first icon's PE RVA points inside the resource section.
 off:=binary.LittleEndian.Uint32(d[20:])&0x7fffffff
 off=binary.LittleEndian.Uint32(d[off+20:])&0x7fffffff
 off=binary.LittleEndian.Uint32(d[off+20:])&0x7fffffff
 rva:=binary.LittleEndian.Uint32(d[off:])
 if rva<s.VirtualAddress||rva-s.VirtualAddress>=uint32(len(d)){t.Fatalf("bad icon RVA: %x",rva)}
}
