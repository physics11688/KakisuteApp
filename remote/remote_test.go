package remote

import (
	"bytes"
	"crypto/cipher"
	"encoding/binary"
	"io"
	"net"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"golang.org/x/crypto/chacha20"
	"golang.org/x/crypto/chacha20poly1305"
)

var testSalt = bytes.Repeat([]byte("s"), SaltSize)

// The board's side, answering in capitals. The real one is tested in UnoOS.
type testBoard struct {
	c          net.Conn
	seal       cipher.AEAD
	sent, read uint64
}

func (b *testBoard) say(text string) {
	m := binary.LittleEndian.AppendUint16(nil, uint16(len(text)))
	b.c.Write(b.seal.Seal(m, nonce(1, b.sent), []byte(text), m[:2]))
	b.sent++
}
func (b *testBoard) hear() (string, bool) {
	head := make([]byte, 2)
	if _, err := io.ReadFull(b.c, head); err != nil {
		return "", false
	}
	body := make([]byte, int(binary.LittleEndian.Uint16(head))+16)
	io.ReadFull(b.c, body)
	text, err := b.seal.Open(nil, nonce(0, b.read), body, head)
	b.read++
	return string(text), err == nil
}

func serve(t *testing.T, key []byte, talk func(*testBoard)) string {
	l, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { l.Close() })
	go func() {
		c, err := l.Accept()
		if err != nil {
			return
		}
		defer c.Close()
		theirs, own := bytes.Repeat([]byte("n"), 16), make([]byte, 16)
		c.Write(append(append([]byte(greeting), testSalt...), theirs...))
		if _, err := io.ReadFull(c, own); err != nil {
			return
		}
		k, _ := chacha20.HChaCha20(key, theirs)
		k, _ = chacha20.HChaCha20(k, own)
		b := &testBoard{c: c}
		b.seal, _ = chacha20poly1305.New(k)
		if text, ok := b.hear(); !ok || text != "" {
			return
		}
		b.say("")
		talk(b)
	}()
	return l.Addr().String()
}

func with(key []byte) func([]byte) ([]byte, error) {
	return func(salt []byte) ([]byte, error) { return key, nil }
}

func TestTalk(t *testing.T) {
	key := bytes.Repeat([]byte("k"), 32)
	address := serve(t, key, func(b *testBoard) {
		for {
			text, ok := b.hear()
			if !ok {
				return
			}
			b.say(strings.ToUpper(text))
		}
	})
	c, err := dial(address, with(key))
	if err != nil {
		t.Fatal(err)
	}
	defer c.Close()
	c.SetReadTimeout(30 * time.Millisecond)
	if n, err := c.Read(make([]byte, 9)); n != 0 || err != nil {
		t.Fatal("timeout", n, err)
	}
	long := strings.Repeat("abc", 200)
	if n, err := io.WriteString(c, long); n != len(long) || err != nil {
		t.Fatal(n, err)
	}
	c.SetReadTimeout(5 * time.Second)
	got := make([]byte, len(long))
	if _, err := io.ReadFull(c, got); err != nil || string(got) != strings.ToUpper(long) {
		t.Fatal(err, string(got))
	}
}

func TestRefused(t *testing.T) {
	key := bytes.Repeat([]byte("k"), 32)
	if _, err := dial(serve(t, key, func(*testBoard) {}), with(bytes.Repeat([]byte("x"), 32))); err != ErrKey {
		t.Fatal(err)
	}
	c, err := dial(serve(t, key, func(b *testBoard) { b.c.Write(make([]byte, 18)); b.hear() }), with(key))
	if err != nil {
		t.Fatal(err)
	}
	if _, err = c.Read(make([]byte, 9)); err != ErrLost {
		t.Fatal("forged message", err)
	}
	l, _ := net.Listen("tcp", "127.0.0.1:0")
	defer l.Close()
	go func() { c, _ := l.Accept(); c.Write([]byte(strings.Repeat("HTTP/1.0 ", 9))); c.Close() }()
	if _, err = dial(l.Addr().String(), with(key)); err != errNot {
		t.Fatal(err)
	}
	if Address("COM5") || Address("/dev/ttyACM0") || Address("fe80::1") || !Address("192.168.1.50") {
		t.Fatal("address")
	}
}

func TestSaved(t *testing.T) {
	old := savedPath
	defer func() { savedPath = old }()
	path := filepath.Join(t.TempDir(), "new", "remote.json")
	savedPath = func() (string, error) { return path, nil }
	key := bytes.Repeat([]byte("k"), 32)
	if Load().Key(testSalt) != nil {
		t.Fatal("key from nowhere")
	}
	if err := Remember("192.168.1.50", testSalt, key); err != nil {
		t.Fatal(err)
	}
	if err := Remember("", []byte("other"), key); err != nil {
		t.Fatal(err)
	}
	if s := Load(); s.Address != "192.168.1.50" || !bytes.Equal(s.Key(testSalt), key) {
		t.Fatal(s)
	}
	if info, err := os.Stat(path); err != nil || os.PathSeparator == '/' && info.Mode().Perm() != 0600 {
		t.Fatal(info, err)
	}
}
