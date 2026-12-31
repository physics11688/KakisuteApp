package main

import (
	"context"
	"crypto/rand"
	"encoding/binary"
	"encoding/hex"
	"errors"
	"fmt"
	"regexp"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/physics11688/KakisuteApp/remote"
	"go.bug.st/serial"
)

// Write the bundled firmware to an Arduino UNO R4 WiFi, the way the official
// tool (bossac) does: opening the port at 1200 baud starts the bootloader, which
// then takes extended SAM-BA commands at 230400 baud. The bootloader itself is
// never written, so an interrupted write can always be repeated.

const (
	flashStart     = 0x4000 // behind the bootloader
	flashEnd       = 0x40000
	flashBlock     = 4096
	bootloaderBaud = 230400
)

// Replaced in tests.
var openFlashPort = func(name string, baud int) (boardPort, error) {
	return serial.Open(name, &serial.Mode{BaudRate: baud})
}
var flashPause = time.Sleep

// Refuse anything that is not a program for this board.
func checkFirmware(image []byte) error {
	if len(image) < 1024 || len(image) > flashEnd-flashStart {
		return errors.New("ファームウェアの大きさが正しくありません")
	}
	stack, reset := binary.LittleEndian.Uint32(image), binary.LittleEndian.Uint32(image[4:])
	if stack <= 0x20000000 || stack > 0x20008000 || reset&1 == 0 || reset < flashStart || reset >= uint32(flashStart+len(image)) {
		return errors.New("このボード用のファームウェアではありません")
	}
	return nil
}

func crc16(data []byte) uint16 {
	var crc uint16
	for _, c := range data {
		crc ^= uint16(c) << 8
		for i := 0; i < 8; i++ {
			if crc&0x8000 != 0 {
				crc = crc<<1 ^ 0x1021
			} else {
				crc <<= 1
			}
		}
	}
	return crc
}

type bootloader struct{ *board }

func (l bootloader) ask(ctx context.Context, timeout time.Duration, command string) (string, error) {
	if err := l.write(command + "#"); err != nil {
		return "", err
	}
	text, err := l.expect(ctx, timeout, "\n\r")
	return strings.TrimSpace(text), err
}

func (l bootloader) identify(ctx context.Context) error {
	l.untilQuiet(ctx, 200*time.Millisecond) // drop the old program's output
	if _, err := l.ask(ctx, time.Second, "N"); err != nil {
		return err
	}
	version, err := l.ask(ctx, time.Second, "V")
	if err != nil {
		return err
	}
	_, features, found := strings.Cut(version, "[Arduino:")
	chip, err := l.ask(ctx, time.Second, "I")
	if err != nil {
		return err
	}
	// The UNO R4 WiFi's bootloader gives this name to the official tool.
	if !found || !strings.Contains(features, "Y") || chip != "nRF52840-QIAA" {
		return errors.New("書き込みに対応していないボードです")
	}
	return nil
}

func (l bootloader) writeBlock(ctx context.Context, address int, block []byte) error {
	if err := l.write(fmt.Sprintf("S%08X,%08X#", 0, len(block))); err != nil {
		return err
	}
	// The bootloader must have read the command before the data arrives.
	flashPause(10 * time.Millisecond)
	if err := l.write(string(block)); err != nil {
		return err
	}
	flashPause(time.Duration(len(block))*10*time.Second/bootloaderBaud + 10*time.Millisecond)
	for _, command := range []string{fmt.Sprintf("Y%08X,0", 0), fmt.Sprintf("Y%08X,%08X", address, len(block))} {
		reply, err := l.ask(ctx, 5*time.Second, command)
		if err != nil {
			return err
		}
		if reply != "Y" {
			return fmt.Errorf("ボードの返事が正しくありません: %q", reply)
		}
	}
	return nil
}

// Some bootloaders may garble this reply; only a well-formed one counts.
func (l bootloader) matches(ctx context.Context, address int, block []byte) (same, known bool, err error) {
	reply, err := l.ask(ctx, 5*time.Second, fmt.Sprintf("Z%08X,%08X", address, len(block)))
	if err != nil {
		return false, false, err
	}
	var crc uint32
	if len(reply) != 10 || reply[9] != '#' {
		return false, false, nil
	}
	if _, err := fmt.Sscanf(reply, "Z%08X#", &crc); err != nil || crc > 0xffff {
		return false, false, nil
	}
	return uint16(crc) == crc16(block), true, nil
}

func startBootloader(ctx context.Context, name string) (bootloader, error) {
	var last error
	for try := 0; try < 3; try++ {
		touch, err := openFlashPort(name, 1200)
		if err != nil {
			return bootloader{}, openError(name, err)
		}
		touch.Close()
		// The board's USB chip resets the processor twice, in about 0.3 seconds.
		flashPause(800 * time.Millisecond)
		port, err := openFlashPort(name, bootloaderBaud)
		if err != nil {
			last = openError(name, err)
			continue
		}
		b, err := newBoard(port)
		if err != nil {
			port.Close()
			return bootloader{}, openError(name, err)
		}
		l := bootloader{b}
		if err = l.identify(ctx); err == nil {
			return l, nil
		}
		b.close()
		if !errors.Is(err, errBoardTimeout) {
			return bootloader{}, err
		}
		last = errors.New("ボードを書き込みモードにできません。基板のリセットボタンを素早く2回押してから、もう一度試してください")
	}
	return bootloader{}, last
}

// What the write dialog asks for. The password goes to the board only; it is
// neither logged nor stored on the PC.
type boardSetup struct {
	Write    bool   `json:"write"`
	Format   bool   `json:"format"`
	Port     string `json:"port"`
	Board    string `json:"board"`
	WifiName string `json:"wifiName"`
	WifiPass string `json:"wifiPass"`
	LinkPass string `json:"linkPass"` // for using the board over Wi-Fi
}

func (s boardSetup) check() error {
	for _, text := range []string{s.WifiName, s.WifiPass} {
		for _, r := range text {
			if r < 32 || r == 127 || r == utf8.RuneError {
				return errors.New("Wi-Fiの名前やパスワードに使えない文字があります")
			}
		}
	}
	if s.WifiName == "" && s.WifiPass != "" {
		return errors.New("Wi-Fiの名前（SSID）も入力してください")
	}
	if len(s.WifiName) > 32 {
		return errors.New("Wi-Fiの名前は32バイトまでです")
	}
	if n := len(s.WifiPass); n != 0 && (n < 8 || n > 63) {
		return errors.New("Wi-Fiのパスワードは8〜63文字です")
	}
	if s.LinkPass != "" {
		if err := remote.CheckPassphrase(s.LinkPass); err != nil {
			return err
		}
	}
	if !modelOf(s.Board).radio && (s.WifiName != "" || s.LinkPass != "") {
		return errors.New("このボードには無線がありません。Wi-Fiと合言葉の欄を空にしてください")
	}
	if remote.Address(s.Port) {
		return errors.New("書き込みと登録には、USBケーブルでの接続が必要です")
	}
	if !s.Write && !s.Format && s.WifiName == "" && s.LinkPass == "" {
		return errors.New("登録するWi-Fiの名前か、無線の合言葉を入力してください")
	}
	return nil
}

func (j *job) setupBoard(ctx context.Context, s boardSetup, image []byte) error {
	if err := s.check(); err != nil {
		return err
	}
	model := modelOf(s.Board)
	if s.Write {
		if err := model.checkImage(image); err != nil {
			return err
		}
	}
	if s.Write && model.micropython {
		name, err := j.flashModel(ctx, model, s.Port, image)
		if err != nil {
			return err
		}
		return j.prepareBoard(context.WithoutCancel(ctx), name, s)
	}
	name := s.Port
	if name == "" {
		found, err := findBoards()
		if err != nil {
			return err
		}
		if name, err = model.choose("", found); err != nil {
			return err
		}
	}
	// A half-written board does not start, so a stop request waits until the end.
	ctx = context.WithoutCancel(ctx)
	if s.Write {
		if err := j.flashBoard(ctx, name, image); err != nil {
			return err
		}
	}
	return j.prepareBoard(ctx, name, s)
}

func (j *job) flashBoard(ctx context.Context, name string, image []byte) error {
	j.log("⚡ " + productName + "を書き込みます (" + name + ")")
	j.log("終わるまでUSBケーブルを抜かないでください（約30秒）。")
	l, err := startBootloader(ctx, name)
	if err != nil {
		return err
	}
	err = j.writeFirmware(ctx, l, image)
	if err == nil {
		err = l.write("K#") // start the new program
		flashPause(200 * time.Millisecond)
	}
	l.close()
	if err != nil {
		return fmt.Errorf("書き込みの途中で止まりました。USBケーブルを確認して、もう一度「書き込む」を押してください（%w）", err)
	}
	j.log("ボードの動作を確認しています…")
	flashPause(2500 * time.Millisecond)
	return nil
}

func (j *job) prepareBoard(ctx context.Context, name string, s boardSetup) error {
	port, err := openBoardPort(name)
	if err != nil {
		return openError(name, err)
	}
	b, err := newBoard(port)
	if err != nil {
		port.Close()
		return openError(name, err)
	}
	defer b.close()
	if err = b.connect(ctx); err != nil {
		if s.Write {
			return fmt.Errorf("書き込みましたが、動作を確認できません: %w", err)
		}
		return err
	}
	defer b.leave(false)
	if model := modelOf(s.Board); model.micropython != (b.kind != "") {
		return errors.New("選んだボードとつながっているボードが違います。上の「ボード」を選び直してください")
	}
	if !b.unoos {
		return errors.New("Wi-Fiの登録にはUnoOSとの統合版が必要です。「書き込む」を選んでください")
	}
	if s.Format {
		if err = b.write(":quit\n"); err != nil {
			return err
		}
		if _, err = b.untilQuiet(ctx, time.Second); err != nil {
			return err
		}
		if err = b.write("format YES\n"); err != nil {
			return err
		}
		text, err := b.untilQuiet(ctx, 5*time.Second)
		if err != nil {
			return err
		}
		if !strings.Contains(text, "Formatted") {
			return errors.New("ボードの保存領域を初期化できませんでした")
		}
		j.log("保存領域を初期化しました。")
		if err = b.connect(ctx); err != nil {
			return err
		}
	}
	if s.WifiName != "" {
		status, err := b.transfer(ctx, []string{s.WifiName, s.WifiPass}, ":wifi", j)
		if err != nil {
			return err
		}
		if status != "SAVED" {
			return errors.New("Wi-Fiをボードに保存できませんでした")
		}
		j.log("Wi-Fi「" + s.WifiName + "」を登録しました。プログラムでは wifi.connect() と書くだけでつながります。")
	}
	if s.LinkPass != "" {
		if err := j.registerKey(ctx, b, s.LinkPass); err != nil {
			return err
		}
	}
	j.log("準備ができました。「実行」を押すとプログラムが動きます。")
	return nil
}

var linkState = regexp.MustCompile(`\[REMOTE ([^\]]*)\]`)

// Give the board a key for the wireless link, then wait for its address.
func (j *job) registerKey(ctx context.Context, b *board, passphrase string) error {
	if !b.keys {
		return errors.New("このボードのUnoOSは無線での操作に対応していません。「書き込む」を選んで新しくしてください")
	}
	salt := make([]byte, remote.SaltSize)
	if _, err := rand.Read(salt); err != nil {
		return err
	}
	key := remote.Key(passphrase, salt)
	status, err := b.transfer(ctx, []string{hex.EncodeToString(salt), hex.EncodeToString(key)}, ":key", j)
	if err != nil {
		return err
	}
	if status != "SAVED" {
		return errors.New("無線の合言葉をボードに登録できませんでした")
	}
	if err = remote.Remember("", salt, key); err != nil {
		return fmt.Errorf("無線の鍵をこのパソコンに保存できません: %w", err)
	}
	j.log("無線の合言葉を登録しました。ボードがWi-Fiにつながるのを待っています…")
	for try := 0; try < 30; try++ {
		if err = b.write(":remote\n"); err != nil {
			return err
		}
		text, err := b.expect(ctx, 15*time.Second, "\n>>> ")
		if err != nil {
			return err
		}
		m := linkState.FindStringSubmatch(text)
		if m == nil || m[1] == "NONE" {
			return errors.New("このボードの書き込み版では、無線での操作は使えません")
		}
		if remote.Address(m[1]) {
			if err = remote.Remember(m[1], salt, key); err != nil {
				return err
			}
			j.log("📶 これからは、同じWi-Fiから無線でも使えます。ボードの電源は、USBの充電器などから取れます。")
			j.log("　エディタ: そのまま「実行」を押します")
			j.log("　ターミナル: unossh " + m[1])
			return nil
		}
		flashPause(time.Second)
	}
	j.log("注意: 合言葉は登録しましたが、ボードがWi-Fiにつながりません。Wi-Fiの名前とパスワードを確認してください。")
	return nil
}

func (j *job) writeFirmware(ctx context.Context, l bootloader, image []byte) error {
	if reply, err := l.ask(ctx, 5*time.Second, fmt.Sprintf("X%08X", 0)); err != nil {
		return err
	} else if reply != "X" {
		return fmt.Errorf("ボードの返事が正しくありません: %q", reply)
	}
	shown := -1
	for at := 0; at < len(image); at += flashBlock {
		block := make([]byte, flashBlock)
		copy(block, image[at:])
		for try := 1; ; try++ {
			if err := l.writeBlock(ctx, at, block); err != nil {
				return err
			}
			same, known, err := l.matches(ctx, at, block)
			if err != nil {
				return err
			}
			if same || !known {
				break
			}
			if try == 3 {
				return errors.New("書き込んだ内容が一致しません")
			}
		}
		if tenth := min(at+flashBlock, len(image)) * 10 / len(image); tenth != shown {
			shown = tenth
			fmt.Fprintf(j, "%d%% ", tenth*10)
		}
	}
	j.log("")
	return nil
}
