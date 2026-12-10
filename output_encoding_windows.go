//go:build windows

package main

import (
	"syscall"
	"unicode/utf16"
	"unsafe"
)

var multiByteToWideChar = syscall.NewLazyDLL("kernel32.dll").NewProc("MultiByteToWideChar")

func legacyRune(p []byte, final bool) (string, int, bool) {
	b := p[0]
	n := 1
	if b >= 0x81 && b <= 0x9f || b >= 0xe0 && b <= 0xfc {
		if len(p) < 2 { return "", 0, !final }
		t := p[1]
		if !(t >= 0x40 && t <= 0x7e || t >= 0x80 && t <= 0xfc) { return "", 0, false }
		n = 2
	} else if b < 0xa1 || b > 0xdf {
		return "", 0, false
	}
	var buf [2]uint16
	count, _, _ := multiByteToWideChar.Call(932, 8, uintptr(unsafe.Pointer(&p[0])), uintptr(n), uintptr(unsafe.Pointer(&buf[0])), uintptr(len(buf)))
	if count == 0 { return "", 0, false }
	return string(utf16.Decode(buf[:int(count)])), n, false
}
