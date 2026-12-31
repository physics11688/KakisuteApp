package main

import (
	"bytes"
	"context"
	"encoding/binary"
	"errors"
	"fmt"
	"os"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"
)

// Answers like the UNO R4 WiFi's bootloader (arduino-renesas-bootloader).
type fakeBootloader struct {
	mu       sync.Mutex
	out      []byte
	command  string
	data     int
	ram      []byte
	flash    []byte
	log      []string
	silent   bool // not in the bootloader
	garbled  bool // unreadable checksum replies
	spoil    int  // damage this many written blocks
	unplugAt int
	reset    bool
}

func (f *fakeBootloader) SetReadTimeout(time.Duration) error { return nil }
func (f *fakeBootloader) Close() error                       { return nil }
func (f *fakeBootloader) Read(p []byte) (int, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	if len(f.out) == 0 {
		f.mu.Unlock()
		time.Sleep(200 * time.Microsecond)
		f.mu.Lock()
		return 0, nil
	}
	n := copy(p[:min(3, len(p))], f.out)
	f.out = f.out[n:]
	return n, nil
}
func (f *fakeBootloader) Write(p []byte) (int, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	if f.silent {
		return len(p), nil
	}
	for _, c := range p {
		if f.data > 0 {
			f.ram = append(f.ram, c)
			f.data--
			continue
		}
		if c != '#' {
			f.command += string(c)
			continue
		}
		command := f.command
		f.command = ""
		f.log = append(f.log, command)
		a, b := 0, 0
		if x, y, _ := strings.Cut(command[1:], ","); x != "" {
			v, _ := strconv.ParseUint(x, 16, 32)
			w, _ := strconv.ParseUint(y, 16, 32)
			a, b = int(v), int(w)
		}
		reply := ""
		switch command[0] {
		case 'N':
			reply = "\n\r"
		case 'V':
			reply = "Arduino Bootloader (SAM-BA extended) 2.0 [Arduino:IKXYZ]\n\r"
		case 'I':
			reply = "nRF52840-QIAA\n\r"
		case 'X':
			reply = "X\n\r"
		case 'S':
			f.ram, f.data = nil, b
		case 'Y':
			if b > 0 {
				if f.unplugAt > 0 && a >= f.unplugAt {
					return 0, errors.New("gone")
				}
				copy(f.flash[a:], f.ram[:b])
				if f.spoil > 0 {
					f.spoil--
					f.flash[a] ^= 1
				}
			}
			reply = "Y\n\r"
		case 'Z':
			reply = fmt.Sprintf("Z%08X#\n\r", crc16(f.flash[a:a+b]))
			if f.garbled {
				reply = "Z0\x01?\x000000A#\n\r"
			}
		case 'K':
			f.reset = true
		}
		f.out = append(f.out, reply...)
	}
	return len(p), nil
}

func testImage(size int) []byte {
	image := make([]byte, size)
	for i := range image {
		image[i] = byte(i*7 + i>>8)
	}
	binary.LittleEndian.PutUint32(image, 0x20007f00)
	binary.LittleEndian.PutUint32(image[4:], flashStart+0x101)
	return image
}

func runFlash(t *testing.T, f *fakeBootloader, image []byte) (string, error) {
	t.Helper()
	oldFlash, oldBoard, oldPause := openFlashPort, openBoardPort, flashPause
	defer func() { openFlashPort, openBoardPort, flashPause = oldFlash, oldBoard, oldPause }()
	f.flash = bytes.Repeat([]byte{0xff}, flashEnd-flashStart)
	bauds := []int{}
	openFlashPort = func(name string, baud int) (boardPort, error) { bauds = append(bauds, baud); return f, nil }
	openBoardPort = func(string) (boardPort, error) { return &fakeBoard{unoos: true}, nil }
	flashPause = func(time.Duration) {}
	j := &job{}
	err := j.setupBoard(context.Background(), boardSetup{Write: true, Port: "COM9"}, image)
	if len(image) > 1024 && len(bauds) > 0 && (bauds[0] != 1200 || bauds[1] != bootloaderBaud) {
		t.Fatal(bauds)
	}
	out, _ := j.snapshot()
	return out, err
}

func TestFlash(t *testing.T) {
	image := testImage(10000)
	for _, f := range []*fakeBootloader{{}, {garbled: true}, {spoil: 2}} {
		out, err := runFlash(t, f, image)
		if err != nil || !f.reset || !bytes.Equal(f.flash[:len(image)], image) && !f.garbled {
			t.Fatal(err, f.reset, out)
		}
		if !strings.Contains(out, "100%") || !strings.Contains(out, "準備ができました") {
			t.Fatal(out)
		}
	}
}

func TestFlashFailures(t *testing.T) {
	for _, c := range []struct {
		f    *fakeBootloader
		want string
	}{
		{&fakeBootloader{unplugAt: 4096}, "途中で止まりました"},
		{&fakeBootloader{spoil: 99}, "一致しません"},
		{&fakeBootloader{silent: true}, "リセットボタン"},
	} {
		if _, err := runFlash(t, c.f, testImage(10000)); err == nil || !strings.Contains(err.Error(), c.want) || c.f.reset {
			t.Fatal(err, c.want)
		}
	}
}

func TestFirmwareCheck(t *testing.T) {
	if err := checkFirmware(testImage(200000)); err != nil {
		t.Fatal(err)
	}
	for _, image := range [][]byte{nil, make([]byte, 5000), testImage(300000), []byte(strings.Repeat("hello", 1000))} {
		f := &fakeBootloader{}
		if _, err := runFlash(t, f, image); err == nil || len(f.log) > 0 {
			t.Fatal("accepted", len(image))
		}
	}
	if got := crc16([]byte("123456789")); got != 0x31c3 {
		t.Fatalf("%x", got)
	}
}

// Optional: a simulated bootloader and board behind real serial ports.
func TestFlashPort(t *testing.T) {
	boot, board, file := os.Getenv("KAKISUTE_TEST_BOOTLOADER"), os.Getenv("KAKISUTE_TEST_PORT"), os.Getenv("KAKISUTE_TEST_FIRMWARE")
	if boot == "" || board == "" || file == "" {
		t.Skip("no simulated bootloader")
	}
	image, err := os.ReadFile(file)
	if err != nil {
		t.Fatal(err)
	}
	old := openBoardPort
	defer func() { openBoardPort = old }()
	openBoardPort = func(string) (boardPort, error) { return old(board) }
	j := &job{}
	started := time.Now()
	err = j.setupBoard(context.Background(), boardSetup{Write: true, Port: boot, WifiName: "教室 5", WifiPass: "pass word"}, image)
	out, _ := j.snapshot()
	t.Log(out, time.Since(started))
	if err != nil {
		t.Fatal(err)
	}
}

func TestBoardSetup(t *testing.T) {
	old := openBoardPort
	defer func() { openBoardPort = old }()
	f := &fakeBoard{unoos: true}
	openBoardPort = func(string) (boardPort, error) { return f, nil }
	j := &job{}
	if err := j.setupBoard(context.Background(), boardSetup{Port: "COM9", Format: true, WifiName: "教室 5", WifiPass: "pass word"}, nil); err != nil {
		t.Fatal(err)
	}
	out, _ := j.snapshot()
	if !strings.Contains(out, "教室 5") || strings.Contains(out, "pass word") || !strings.Contains(out, "初期化しました") {
		t.Fatal(out)
	}
	if f.wifi != "教室 5\npass word\n" || !f.formatted {
		t.Fatalf("%q", f.wifi)
	}
	for _, s := range []boardSetup{{}, {WifiPass: "12345678"}, {WifiName: "a", WifiPass: "short"}, {WifiName: "a\nb"}, {WifiName: strings.Repeat("あ", 11)}, {WifiName: "a", WifiPass: strings.Repeat("p", 64)}} {
		if s.check() == nil {
			t.Fatal("accepted", s)
		}
	}
	if (boardSetup{WifiName: "open"}).check() != nil || (boardSetup{Write: true}).check() != nil {
		t.Fatal("refused")
	}
}

func TestSetupPort(t *testing.T) {
	name := os.Getenv("KAKISUTE_TEST_PORT")
	if name == "" {
		t.Skip("no board")
	}
	for _, s := range []boardSetup{{Port: name, Format: true}, {Port: name, WifiName: "教室 5", WifiPass: "pass word"}} {
		j := &job{}
		if err := j.setupBoard(context.Background(), s, nil); err != nil {
			out, _ := j.snapshot()
			t.Fatal(err, out)
		}
	}
	j := &job{cancel: func() {}, errorLog: &job{}, board: boardRun{port: name}}
	j.run(context.Background(), "uno", "import network\nw = network.WLAN(network.STA_IF)\nw.active(True)\nw.connect()\nprint('ok')\n", nil, false)
	if out, _ := j.snapshot(); !strings.Contains(out, "\nok\n") {
		t.Fatal(out)
	}
}
