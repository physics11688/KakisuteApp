package main

import (
	"bytes"
	"runtime"
	"testing"
)

func TestOutputDecoderUTF8(t *testing.T) {
	var b bytes.Buffer
	d := outputDecoder{dst: &b}
	want := "こんにちは、世界！🍎\n"
	for _, c := range []byte(want) {
		if _, err := d.Write([]byte{c}); err != nil { t.Fatal(err) }
	}
	if err := d.Flush(); err != nil { t.Fatal(err) }
	if b.String() != want { t.Fatalf("got %q", b.String()) }
}
func TestOutputDecoderCP932(t *testing.T) {
	if runtime.GOOS != "windows" { t.Skip("Windows CP932 fallback") }
	var b bytes.Buffer
	d := outputDecoder{dst: &b}
	for _, c := range []byte{0x93, 0xfa, 0x96, 0x7b, 0x8c, 0xea, 0x0a} {
		if _, err := d.Write([]byte{c}); err != nil { t.Fatal(err) }
	}
	if err := d.Flush(); err != nil { t.Fatal(err) }
	if b.String() != "日本語\n" { t.Fatalf("got %q", b.String()) }
}
