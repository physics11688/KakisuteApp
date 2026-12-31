// Package remote reaches an UnoOS board over Wi-Fi. UnoOS's
// integration/RemoteLink.h describes the protocol.
package remote

import (
	"crypto/cipher"
	"crypto/rand"
	"crypto/sha256"
	"encoding/binary"
	"errors"
	"io"
	"net"
	"strings"
	"sync"
	"time"

	"golang.org/x/crypto/chacha20"
	"golang.org/x/crypto/chacha20poly1305"
	"golang.org/x/crypto/pbkdf2"
)

const (
	port     = "2222"
	greeting = "UnoSSH1\n"
	SaltSize = 16
	MinPass  = 8
	maxText  = 128
	alive    = 15 * time.Second
	silent   = 60 * time.Second // the board may be inside a long network call
)

var (
	ErrKey     = errors.New("合言葉が違います")
	ErrLost    = errors.New("ボードとの無線接続が切れました")
	errBusy    = errors.New("ボードが返事をしません。ほかのパソコンが接続中か、プログラムが無線を使っています")
	errUnknown = errors.New("このパソコンには、このボードの鍵がありません。USBでつないで「書き込み・Wi-Fi」で合言葉を登録するか、unossh で一度つないでください")
	errNot     = errors.New("つながった相手はUnoOSのボードではありません")
)

// Key makes the board's key from the passphrase. It is slow on purpose: someone
// who records a connection must not be able to try many passphrases.
func Key(passphrase string, salt []byte) []byte {
	return pbkdf2.Key([]byte(passphrase), salt, 600_000, chacha20poly1305.KeySize, sha256.New)
}

// Address reports whether a port name is a board's network address.
func Address(name string) bool { return net.ParseIP(name).To4() != nil }

// Conn is the board's screen (Read) and keyboard (Write).
type Conn struct {
	conn    net.Conn
	seal    cipher.AEAD
	sendMu  sync.Mutex
	sent    uint64
	read    uint64
	arrived chan []byte
	quit    chan struct{}
	once    sync.Once
	err     error // set before arrived is closed
	rest    []byte
	timeout time.Duration
}

// Dial connects to the board. key returns the key for the board's salt.
func Dial(address string, key func(salt []byte) ([]byte, error)) (*Conn, error) {
	return dial(net.JoinHostPort(address, port), key)
}

func dial(address string, key func(salt []byte) ([]byte, error)) (*Conn, error) {
	c, err := net.DialTimeout("tcp", address, 5*time.Second)
	if err != nil {
		return nil, errors.New("ボードにつながりません。同じWi-Fiか、アドレスと電源を確認してください")
	}
	ok := false
	defer func() {
		if !ok {
			c.Close()
		}
	}()
	c.SetDeadline(time.Now().Add(8 * time.Second))
	hello := make([]byte, len(greeting)+SaltSize+16)
	if _, err = io.ReadFull(c, hello); err != nil {
		return nil, errBusy
	}
	if string(hello[:len(greeting)]) != greeting {
		return nil, errNot
	}
	salt, theirs := hello[len(greeting):len(greeting)+SaltSize], hello[len(greeting)+SaltSize:]
	secret, err := key(salt)
	if err != nil {
		return nil, err
	}
	own := make([]byte, 16)
	if _, err = rand.Read(own); err != nil {
		return nil, err
	}
	session, err := chacha20.HChaCha20(secret, theirs)
	if err == nil {
		session, err = chacha20.HChaCha20(session, own)
	}
	if err != nil {
		return nil, err
	}
	seal, err := chacha20poly1305.New(session)
	if err != nil {
		return nil, err
	}
	b := &Conn{conn: c, seal: seal, arrived: make(chan []byte, 64), quit: make(chan struct{}), timeout: -1}
	c.SetDeadline(time.Now().Add(8 * time.Second))
	if _, err = c.Write(append(own, b.message(nil)...)); err != nil {
		return nil, ErrLost
	}
	// The board hangs up without a word when the key is wrong.
	if _, err = b.receive(); err != nil {
		var slow net.Error
		if errors.As(err, &slow) && slow.Timeout() {
			return nil, errBusy
		}
		return nil, ErrKey
	}
	c.SetDeadline(time.Time{})
	ok = true
	go b.listen()
	go b.keepAlive()
	return b, nil
}

func nonce(direction byte, n uint64) []byte {
	b := make([]byte, chacha20poly1305.NonceSize)
	b[0] = direction
	binary.LittleEndian.PutUint64(b[4:], n)
	return b
}

func (c *Conn) message(text []byte) []byte {
	m := binary.LittleEndian.AppendUint16(nil, uint16(len(text)))
	m = c.seal.Seal(m, nonce(0, c.sent), text, m[:2])
	c.sent++
	return m
}

func (c *Conn) receive() ([]byte, error) {
	head := make([]byte, 2)
	if _, err := io.ReadFull(c.conn, head); err != nil {
		return nil, err
	}
	n := int(binary.LittleEndian.Uint16(head))
	if n > maxText {
		return nil, ErrLost
	}
	text := make([]byte, n+c.seal.Overhead())
	if _, err := io.ReadFull(c.conn, text); err != nil {
		return nil, err
	}
	text, err := c.seal.Open(text[:0], nonce(1, c.read), text, head)
	c.read++
	return text, err
}

func (c *Conn) listen() {
	defer close(c.arrived)
	for {
		c.conn.SetReadDeadline(time.Now().Add(silent))
		text, err := c.receive()
		if err != nil {
			c.err = ErrLost
			c.conn.Close()
			return
		}
		if len(text) == 0 {
			continue
		}
		select {
		case c.arrived <- text:
		case <-c.quit:
			c.err = ErrLost
			return
		}
	}
}

func (c *Conn) keepAlive() {
	tick := time.NewTicker(alive)
	defer tick.Stop()
	for {
		select {
		case <-tick.C:
			if c.send(nil) != nil {
				return
			}
		case <-c.quit:
			return
		}
	}
}

func (c *Conn) send(text []byte) error {
	c.sendMu.Lock()
	defer c.sendMu.Unlock()
	c.conn.SetWriteDeadline(time.Now().Add(silent))
	if _, err := c.conn.Write(c.message(text)); err != nil {
		return ErrLost
	}
	return nil
}

func (c *Conn) Write(p []byte) (int, error) {
	for at := 0; at < len(p); at += maxText {
		if err := c.send(p[at:min(at+maxText, len(p))]); err != nil {
			return at, err
		}
	}
	return len(p), nil
}

// Read behaves like a serial port's: no bytes and no error after the timeout.
func (c *Conn) Read(p []byte) (int, error) {
	if len(c.rest) == 0 {
		var late <-chan time.Time
		if c.timeout >= 0 {
			timer := time.NewTimer(c.timeout)
			defer timer.Stop()
			late = timer.C
		}
		select {
		case text, ok := <-c.arrived:
			if !ok {
				return 0, c.err
			}
			c.rest = text
		case <-late:
			return 0, nil
		}
	}
	n := copy(p, c.rest)
	c.rest = c.rest[n:]
	return n, nil
}

func (c *Conn) SetReadTimeout(d time.Duration) error { c.timeout = d; return nil }

func (c *Conn) Close() error {
	c.once.Do(func() { close(c.quit) })
	return c.conn.Close()
}

// CheckPassphrase refuses what is too easy to guess.
func CheckPassphrase(p string) error {
	if len(strings.TrimSpace(p)) < MinPass {
		return errors.New("合言葉は8文字以上にしてください")
	}
	return nil
}
