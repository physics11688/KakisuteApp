// unossh shows an UnoOS board's screen over Wi-Fi, encrypted. It is not SSH and
// cannot talk to SSH servers.
package main

import (
	"errors"
	"fmt"
	"io"
	"os"
	"time"

	"github.com/physics11688/KakisuteApp/remote"
	"golang.org/x/term"
)

const usage = `使い方: unossh [ボードのアドレス]

UnoOSのボードを、同じWi-Fiから操作します。
  unossh 192.168.1.50   このアドレスのボードにつなぐ
  unossh                前につないだボードにつなぐ

先にボードをUSBでつなぎ、UnoOSアプリの「書き込み・Wi-Fi」で合言葉を登録してください。
終わるときは Ctrl+] を押します。
`

const quitKey = 0x1d // Ctrl+]

func connect(address string) (*remote.Conn, error) {
	var salt, key []byte
	lookup := func(s []byte) ([]byte, error) {
		salt = append([]byte(nil), s...)
		if key = remote.Load().Key(s); key != nil {
			return key, nil
		}
		return nil, errAsk
	}
	conn, err := remote.Dial(address, lookup)
	if errors.Is(err, errAsk) || errors.Is(err, remote.ErrKey) {
		// Ask between two connections: the board does not wait for typing.
		fmt.Fprint(os.Stderr, "合言葉: ")
		typed, e := term.ReadPassword(int(os.Stdin.Fd()))
		fmt.Fprintln(os.Stderr)
		if e != nil {
			return nil, errors.New("合言葉を読み取れません。ターミナルで実行してください")
		}
		key = remote.Key(string(typed), salt)
		time.Sleep(1200 * time.Millisecond) // the board pauses after a wrong key
		conn, err = remote.Dial(address, func(s []byte) ([]byte, error) {
			if string(s) != string(salt) {
				return nil, errors.New("ボードが変わりました。もう一度実行してください")
			}
			return key, nil
		})
	}
	if err != nil {
		return nil, err
	}
	if err := remote.Remember(address, salt, key); err != nil {
		fmt.Fprintln(os.Stderr, "注意: 鍵をこのパソコンに保存できませんでした:", err)
	}
	return conn, nil
}

var errAsk = errors.New("ask")

func run() error {
	address := remote.Load().Address
	if len(os.Args) > 2 || len(os.Args) == 2 && !remote.Address(os.Args[1]) || address == "" && len(os.Args) == 1 {
		fmt.Fprint(os.Stderr, usage)
		os.Exit(2)
	}
	if len(os.Args) == 2 {
		address = os.Args[1]
	}
	conn, err := connect(address)
	if err != nil {
		return err
	}
	defer conn.Close()
	fmt.Fprintf(os.Stderr, "%s につながりました。Enterを押すと画面が動きます。終わるときは Ctrl+]\r\n", address)
	if in := int(os.Stdin.Fd()); term.IsTerminal(in) {
		restore, err := term.MakeRaw(in)
		if err != nil {
			return err
		}
		defer term.Restore(in, restore)
		defer colours()()
	}
	done := make(chan error, 2)
	go func() { _, err := io.Copy(os.Stdout, conn); done <- err }()
	go func() { done <- typing(conn, os.Stdin) }()
	err = <-done
	fmt.Fprint(os.Stderr, "\r\n終了しました。\r\n")
	return err
}

// Pass on the keys until Ctrl+] or the end of the input.
func typing(to io.Writer, from io.Reader) error {
	buffer := make([]byte, 256)
	for {
		n, err := from.Read(buffer)
		for i, c := range buffer[:n] {
			if c == quitKey {
				_, err = to.Write(buffer[:i])
				return err
			}
		}
		if _, e := to.Write(buffer[:n]); e != nil {
			return e
		}
		if err == io.EOF {
			time.Sleep(time.Second) // piped input: show the answer
			return nil
		}
		if err != nil {
			return err
		}
	}
}

func main() {
	if err := run(); err != nil {
		fmt.Fprintln(os.Stderr, "unossh:", err)
		os.Exit(1)
	}
}
