package main

import (
	"io"
	"unicode/utf8"
)

// Preserve partial UTF-8 sequences across pipe reads. If Windows tools
// emit legacy Japanese text, decode CP932 instead of dropping bytes.
type outputDecoder struct {
	dst io.Writer
	pending []byte
}

func (d *outputDecoder) Write(p []byte) (int, error) {
	d.pending = append(d.pending, p...)
	err := d.drain(false)
	return len(p), err
}

func (d *outputDecoder) Flush() error { return d.drain(true) }

func (d *outputDecoder) drain(final bool) error {
	p := d.pending
	out := make([]byte, 0, len(p))
	for len(p) > 0 {
		if !utf8.FullRune(p) && !final {
			break
		}
		r, n := utf8.DecodeRune(p)
		if r != utf8.RuneError || n > 1 {
			out = append(out, p[:n]...)
			p = p[n:]
			continue
		}
		s, consumed, wait := legacyRune(p, final)
		if wait { break }
		if consumed > 0 {
			out = append(out, s...)
			p = p[consumed:]
			continue
		}
		out = utf8.AppendRune(out, utf8.RuneError)
		p = p[1:]
	}
	d.pending = append(d.pending[:0], p...)
	if len(out) == 0 { return nil }
	_, err := d.dst.Write(out)
	return err
}
