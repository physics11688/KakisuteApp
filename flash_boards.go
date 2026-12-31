package main

import (
	"bytes"
	"compress/gzip"
	"compress/zlib"
	"context"
	"crypto/md5"
	"encoding/binary"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"time"

	"go.bug.st/serial"
)

// Write the bundled firmware to a Raspberry Pi Pico (a file copied to the drive
// of its boot program) or an ESP32 (the serial protocol of its ROM). Both boot
// programs are in the chip's ROM, so an interrupted write can be repeated.

func firmwareFor(m boardModel) ([]byte, error) {
	missing := errors.New("この版には、選んだボードのファームウェアが入っていません")
	if !m.micropython {
		if len(firmwareImage) == 0 {
			return nil, missing
		}
		return firmwareImage, nil
	}
	f, err := bundle.Open("bundle/boards/" + m.file)
	if err != nil {
		return nil, missing
	}
	defer f.Close()
	z, err := gzip.NewReader(f)
	if err != nil {
		return nil, err
	}
	return io.ReadAll(z)
}

const rp2040Family = 0xe48bff56

// Refuse anything that is not a program for this board.
func (m boardModel) checkImage(image []byte) error {
	wrong := errors.New("このボード用のファームウェアではありません")
	switch {
	case !m.micropython:
		return checkFirmware(image)
	case strings.HasPrefix(m.id, "pico"):
		if len(image) == 0 || len(image)%512 != 0 || len(image) > 4<<20 {
			return wrong
		}
		for at := 0; at < len(image); at += 512 {
			word := func(i int) uint32 { return binary.LittleEndian.Uint32(image[at+i:]) }
			if word(0) != 0x0a324655 || word(4) != 0x9e5d5157 || word(508) != 0x0ab16f30 || word(28) != rp2040Family {
				return wrong
			}
		}
	default:
		if len(image) < 1<<16 || len(image) > 4<<20-int(m.offset) || image[0] != 0xe9 || binary.LittleEndian.Uint16(image[12:]) != m.chipID {
			return wrong
		}
	}
	return nil
}

func (j *job) flashModel(ctx context.Context, m boardModel, name string, image []byte) (string, error) {
	j.log("⚡ " + productName + "を " + m.name + " に書き込みます")
	if strings.HasPrefix(m.id, "pico") {
		return j.flashPico(ctx, m, name, image)
	}
	return j.flashESP(ctx, m, name, image)
}

// The board's port, once it is back after a restart.
func waitForPort(ctx context.Context, m boardModel, name string) (string, error) {
	for try := 0; try < 60; try++ {
		if err := ctx.Err(); err != nil {
			return "", err
		}
		found, err := searchBoards()
		if err == nil {
			for _, p := range found {
				if p.Name == name {
					return name, nil
				}
			}
			if name, err := m.choose("", found); err == nil {
				return name, nil
			}
		}
		flashPause(500 * time.Millisecond)
	}
	return "", errors.New("書き込みましたが、ボードが見つかりません。USBケーブルを挿し直してから「実行」を押してください")
}

// Replaced in tests.
var espHurry time.Duration = 1
var searchBoards = findBoards
var driveFolders = func() []string {
	patterns := []string{"/media/*", "/media/*/*", "/run/media/*/*", "/mnt/*"}
	switch runtime.GOOS {
	case "windows":
		folders := []string{}
		for c := 'D'; c <= 'Z'; c++ {
			folders = append(folders, string(c)+`:\`)
		}
		return folders
	case "darwin":
		patterns = []string{"/Volumes/*"}
	}
	folders := []string{}
	for _, p := range patterns {
		found, _ := filepath.Glob(p)
		folders = append(folders, found...)
	}
	return folders
}

// The drive of a Pico that waits for a program.
func picoDrive() (string, error) {
	for _, folder := range driveFolders() {
		info, err := os.ReadFile(filepath.Join(folder, "INFO_UF2.TXT"))
		if err != nil {
			continue
		}
		if strings.Contains(string(info), "RPI-RP2") {
			return folder, nil
		}
		if strings.Contains(string(info), "RP2350") {
			return "", errors.New("つながっているのは Pico 2 です。Pico 2 にはまだ対応していません")
		}
	}
	return "", nil
}

func (j *job) flashPico(ctx context.Context, m boardModel, name string, image []byte) (string, error) {
	drive, err := picoDrive()
	if err != nil {
		return "", err
	}
	if drive == "" {
		// A board that already has UnoOS starts its boot program by itself.
		if name == "" {
			if found, err := searchBoards(); err == nil {
				name, _ = m.choose("", found)
			}
		}
		if name != "" {
			if touch, err := openFlashPort(name, 1200); err == nil {
				touch.Close()
			}
		}
		for try := 0; drive == "" && try < 240; try++ {
			if try == 12 || try == 0 && name == "" {
				j.log("Picoの BOOTSEL ボタンを押したまま、USBケーブルを挿し直してください（つないでからボタンを離します）。")
			}
			flashPause(500 * time.Millisecond)
			if err := ctx.Err(); err != nil {
				return "", err
			}
			if drive, err = picoDrive(); err != nil {
				return "", err
			}
		}
		if drive == "" {
			return "", errors.New("書き込みモードのPicoが見つかりません。BOOTSELボタンを押したままUSBケーブルをつないで、RPI-RP2 というドライブが出たら、もう一度「書き込む」を押してください")
		}
	}
	j.log("書き込んでいます。USBケーブルを抜かないでください（約10秒）。")
	target := filepath.Join(drive, "firmware.uf2")
	f, err := os.OpenFile(target, os.O_CREATE|os.O_WRONLY|os.O_TRUNC, 0644)
	if err != nil {
		return "", fmt.Errorf("Picoに書き込めません: %w", err)
	}
	_, err = f.Write(image)
	if err != nil {
		f.Close()
		return "", fmt.Errorf("書き込みの途中で止まりました。もう一度「書き込む」を押してください: %w", err)
	}
	// The board restarts as soon as it has everything, so errors here say little.
	f.Sync()
	f.Close()
	j.log("ボードの動作を確認しています…")
	flashPause(3 * time.Second)
	name, err = waitForPort(ctx, m, name)
	flashPause(2 * time.Second)
	return name, err
}

// What the ESP32's ROM needs from a port besides reading and writing.
type espPort interface {
	boardPort
	SetDTR(bool) error
	SetRTS(bool) error
	SetMode(*serial.Mode) error
}

const (
	espFlashBegin    = 0x10 // compressed
	espFlashData     = 0x11
	espSync          = 0x08
	espWriteRegister = 0x09
	espReadRegister  = 0x0a
	espSetFlash      = 0x0b
	espAttachFlash   = 0x0d
	espSetBaud       = 0x0f
	espFlashMD5      = 0x13
	espBlock         = 0x400
	espFastBaud      = 460800
	chipRegister     = 0x40001000 // differs between the chips
)

type espLoader struct {
	*board
	lines   espPort
	pending []byte
}

func slip(packet []byte) []byte {
	out := append(make([]byte, 0, len(packet)+16), 0xc0)
	for _, c := range packet {
		switch c {
		case 0xc0:
			out = append(out, 0xdb, 0xdc)
		case 0xdb:
			out = append(out, 0xdb, 0xdd)
		default:
			out = append(out, c)
		}
	}
	return append(out, 0xc0)
}

// The next packet between two 0xC0 bytes.
func (l *espLoader) packet(ctx context.Context, end time.Time) ([]byte, error) {
	for {
		start := bytes.IndexByte(l.pending, 0xc0)
		if start < 0 {
			l.pending = nil // text from the chip's start
		} else if stop := bytes.IndexByte(l.pending[start+1:], 0xc0); stop == 0 {
			l.pending = l.pending[start+1:]
			continue
		} else if stop > 0 {
			raw := l.pending[start+1 : start+1+stop]
			l.pending = l.pending[start+stop+2:]
			packet := bytes.ReplaceAll(bytes.ReplaceAll(raw, []byte{0xdb, 0xdc}, []byte{0xc0}), []byte{0xdb, 0xdd}, []byte{0xdb})
			return packet, nil
		}
		left := time.Until(end)
		if left <= 0 {
			return nil, errBoardTimeout
		}
		p, err := l.read(ctx, left)
		if err != nil {
			return nil, err
		}
		l.pending = append(l.pending, p...)
	}
}

func (l *espLoader) command(ctx context.Context, timeout time.Duration, op byte, check uint32, data []byte) (uint32, []byte, error) {
	head := []byte{0, op}
	head = binary.LittleEndian.AppendUint16(head, uint16(len(data)))
	head = binary.LittleEndian.AppendUint32(head, check)
	if _, err := l.lines.Write(slip(append(head, data...))); err != nil {
		return 0, nil, errBoardLost
	}
	for end := time.Now().Add(timeout / espHurry); ; {
		p, err := l.packet(ctx, end)
		if err != nil {
			return 0, nil, err
		}
		if len(p) < 12 || p[0] != 1 || p[1] != op {
			continue // an answer to an earlier command
		}
		// The last four bytes are the status.
		body := p[8:]
		if status := body[len(body)-4:]; status[0] != 0 {
			return 0, nil, fmt.Errorf("ボードの返事がエラーです (%02X %02X)", op, status[1])
		}
		return binary.LittleEndian.Uint32(p[4:]), body[:len(body)-4], nil
	}
}

func words(values ...uint32) []byte {
	out := []byte{}
	for _, v := range values {
		out = binary.LittleEndian.AppendUint32(out, v)
	}
	return out
}

func (l *espLoader) register(ctx context.Context, address uint32) (uint32, error) {
	value, _, err := l.command(ctx, time.Second, espReadRegister, 0, words(address))
	return value, err
}

func (l *espLoader) setRegister(ctx context.Context, address, value uint32) error {
	_, _, err := l.command(ctx, time.Second, espWriteRegister, 0, words(address, value, 0xffffffff, 0))
	return err
}

// Hold the boot pin low through a reset. DTR drives that pin and RTS the reset,
// through the usual two transistors or, on the S3's own USB, inside the chip.
func (l *espLoader) enterROM(ownUSB bool) {
	set := func(dtr, rts bool, wait time.Duration) {
		l.lines.SetDTR(dtr)
		l.lines.SetRTS(rts)
		l.lines.SetDTR(dtr) // some Windows drivers send RTS only together with DTR
		flashPause(wait)
	}
	if ownUSB {
		set(false, false, 100*time.Millisecond)
		set(true, false, 100*time.Millisecond)
		l.lines.SetRTS(true) // by way of both on: both off would start the program
		set(false, true, 100*time.Millisecond)
	} else {
		set(false, true, 100*time.Millisecond)
		l.lines.SetDTR(true)
		set(true, false, 50*time.Millisecond)
	}
	set(false, false, 0)
}

func (l *espLoader) sync(ctx context.Context) error {
	hello := append([]byte{7, 7, 0x12, 0x20}, bytes.Repeat([]byte{0x55}, 32)...)
	for try := 0; ; try++ {
		_, _, err := l.command(ctx, 150*time.Millisecond, espSync, 0, hello)
		if err == nil {
			// The ROM answers several times.
			l.untilQuiet(ctx, 100*time.Millisecond/espHurry)
			l.pending = nil
			return nil
		}
		if try == 6 || errors.Is(err, errBoardLost) || ctx.Err() != nil {
			return err
		}
	}
}

func openESP(name string) (*espLoader, error) {
	port, err := openFlashPort(name, 115200)
	if err != nil {
		return nil, openError(name, err)
	}
	lines, ok := port.(espPort)
	if !ok {
		port.Close()
		return nil, errors.New("このポートでは書き込めません")
	}
	b, err := newBoard(port)
	if err != nil {
		port.Close()
		return nil, openError(name, err)
	}
	return &espLoader{board: b, lines: lines}, nil
}

func (j *job) connectESP(ctx context.Context, m boardModel, name string) (*espLoader, string, error) {
	fixed := name
	var last error
	for try := 0; try < 20; try++ {
		if err := ctx.Err(); err != nil {
			return nil, "", err
		}
		if try == 3 {
			j.log("自動で書き込みモードにできません。基板の BOOT ボタンを押したまま RST（EN）ボタンを1回押し、BOOT を離してください。")
		}
		// With its own USB, the S3 may come back under another name.
		found, _ := searchBoards()
		kind := ""
		if fixed == "" {
			var err error
			if name, err = m.choose("", found); err != nil {
				last = err
				if try == 0 {
					return nil, "", err
				}
				flashPause(time.Second)
				continue
			}
		}
		for _, p := range found {
			if p.Name == name {
				kind = p.Kind
			}
		}
		l, err := openESP(name)
		if err != nil {
			if last = err; try == 0 && !errors.Is(err, errBoardLost) && kind != "s3" && kind != "usb" {
				return nil, "", err
			}
			flashPause(time.Second)
			continue
		}
		if err = l.start(ctx, try, kind == "s3" || kind == "usb"); err == nil {
			chip, err := l.register(ctx, chipRegister)
			if err == nil && chip != m.chip {
				l.close()
				other := "別の種類のESP32"
				for _, x := range boardModels {
					if x.chip == chip {
						other = x.name
					}
				}
				return nil, "", fmt.Errorf("つながっているのは%sです。上の「ボード」を選び直してください", other)
			}
			if err == nil {
				return l, name, nil
			}
		}
		l.close()
		last = errors.New("ボードを書き込みモードにできません。BOOTボタンを押したままUSBケーブルをつなぎ、もう一度「書き込む」を押してください")
		flashPause(500 * time.Millisecond)
	}
	return nil, "", last
}

// Without a reset on every other try: the user may have pressed the buttons.
func (l *espLoader) start(ctx context.Context, try int, ownUSB bool) error {
	if try%2 == 0 {
		l.enterROM(ownUSB)
	}
	return l.sync(ctx)
}

func (j *job) flashESP(ctx context.Context, m boardModel, name string, image []byte) (string, error) {
	var packed bytes.Buffer
	z, _ := zlib.NewWriterLevel(&packed, zlib.BestCompression)
	z.Write(image)
	z.Close()
	var err error
	for _, baud := range []int{espFastBaud, 115200} {
		var l *espLoader
		var port string
		if l, port, err = j.connectESP(ctx, m, name); err != nil {
			return "", err
		}
		// A half-written board does not start, so a stop request waits until the end.
		err = j.writeESP(context.WithoutCancel(ctx), l, m, baud, image, packed.Bytes())
		l.close()
		if err == nil {
			j.log("ボードの動作を確認しています…")
			flashPause(3 * time.Second)
			return waitForPort(ctx, m, port)
		}
		if baud != 115200 {
			j.log("うまくいかないので、ゆっくりした速さでやり直します（3分ほどかかります）。")
		}
	}
	return "", fmt.Errorf("書き込みの途中で止まりました。USBケーブルを確認して、もう一度「書き込む」を押してください（%w）", err)
}

func (j *job) writeESP(ctx context.Context, l *espLoader, m boardModel, baud int, image, packed []byte) error {
	s3, ownUSB := m.id == "esp32-s3", false
	if s3 {
		port, err := l.register(ctx, 0x3fcef14c) // where the ROM keeps the port in use
		if err != nil {
			return err
		}
		if ownUSB = port == 3 || port == 4; ownUSB {
			// Its watchdogs would interrupt the write.
			swd, err := l.register(ctx, 0x600080b4)
			if err != nil {
				return err
			}
			for _, r := range [][2]uint32{{0x600080b0, 0x50d83aa1}, {0x60008098, 0}, {0x600080b0, 0}, {0x600080b8, 0x8f1d312a}, {0x600080b4, swd | 1<<31}, {0x600080b8, 0}} {
				if err := l.setRegister(ctx, r[0], r[1]); err != nil {
					return err
				}
			}
		}
	}
	if !ownUSB && baud != 115200 {
		if _, _, err := l.command(ctx, time.Second, espSetBaud, 0, words(uint32(baud), 0)); err != nil {
			return err
		}
		if err := l.lines.SetMode(&serial.Mode{BaudRate: baud}); err != nil {
			return err
		}
		flashPause(50 * time.Millisecond)
		l.untilQuiet(ctx, 50*time.Millisecond)
		l.pending = nil
	}
	if _, _, err := l.command(ctx, 3*time.Second, espAttachFlash, 0, words(0, 0)); err != nil {
		return err
	}
	if _, _, err := l.command(ctx, 3*time.Second, espSetFlash, 0, words(0, 4<<20, 64<<10, 4<<10, 256, 0xffff)); err != nil {
		return err
	}
	j.log("古い内容を消しています（20秒ほど）。USBケーブルを抜かないでください。")
	blocks := (len(packed) + espBlock - 1) / espBlock
	begin := words(uint32((len(image)+espBlock-1)/espBlock*espBlock), uint32(blocks), espBlock, m.offset)
	if s3 {
		begin = append(begin, 0, 0, 0, 0) // not encrypted
	}
	if _, _, err := l.command(ctx, 2*time.Minute, espFlashBegin, 0, begin); err != nil {
		return err
	}
	next := 25
	for i := 0; i < blocks; i++ {
		block := packed[i*espBlock : min(len(packed), (i+1)*espBlock)]
		sum := byte(0xef)
		for _, c := range block {
			sum ^= c
		}
		if _, _, err := l.command(ctx, 20*time.Second, espFlashData, uint32(sum), append(words(uint32(len(block)), uint32(i), 0, 0), block...)); err != nil {
			return err
		}
		if done := (i + 1) * 100 / blocks; done >= next && next < 100 {
			j.log(fmt.Sprintf("書き込み中… %d%%", next))
			next += 25
		}
	}
	_, sum, err := l.command(ctx, 30*time.Second, espFlashMD5, 0, words(m.offset, uint32(len(image)), 0, 0))
	if err != nil {
		return err
	}
	if want := md5.Sum(image); string(sum) != hex.EncodeToString(want[:]) {
		return errors.New("書き込んだ内容が一致しません")
	}
	if ownUSB {
		l.setRegister(ctx, 0x6000812c, 0) // do not come back in the ROM
	}
	// Start the new program.
	l.lines.SetDTR(false)
	l.lines.SetRTS(true)
	flashPause(200 * time.Millisecond)
	l.lines.SetRTS(false)
	return nil
}
