//go:build !windows

package main

import (
 "fmt"
 "os"
 "os/exec"
 "syscall"
)

func configureLaunch(cmd *exec.Cmd) {}

func detachLauncher() (bool,error) {
 path,e:=os.Executable()
 if e!=nil{return false,e}
 cmd:=exec.Command(path,"--background-child")
 cmd.SysProcAttr=&syscall.SysProcAttr{Setsid:true}
 // No inherited terminal handles; the child writes startup errors to a log.
 if e=cmd.Start();e!=nil{return false,e}
 _=cmd.Process.Release()
 return true,nil
}

func startupError(message string) {
 fmt.Fprintln(os.Stderr,message)
}
