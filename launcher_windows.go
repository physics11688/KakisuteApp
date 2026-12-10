//go:build windows

package main

import (
 "os/exec"
 "syscall"
 "unsafe"
)

const createNoWindow = 0x08000000

func configureLaunch(cmd *exec.Cmd) {
 cmd.SysProcAttr=&syscall.SysProcAttr{HideWindow:true,CreationFlags:createNoWindow}
}

func detachLauncher() (bool,error) {
 // GUI builds never allocate a console. Also detach manually built console
 // binaries when launched normally (Windows may briefly show a console).
 syscall.NewLazyDLL("kernel32.dll").NewProc("FreeConsole").Call()
 return false,nil
}

func startupError(message string) {
 title,_:=syscall.UTF16PtrFromString("Kakisute")
 body,e:=syscall.UTF16PtrFromString(message)
 if e!=nil{return}
 syscall.NewLazyDLL("user32.dll").NewProc("MessageBoxW").Call(0,uintptr(unsafe.Pointer(body)),uintptr(unsafe.Pointer(title)),0x10)
}
