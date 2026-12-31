package main

import (
	"bytes"
	"compress/zlib"
	"context"
	"crypto/md5"
	"encoding/binary"
	"encoding/hex"
	"errors"
	"io"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"

	"go.bug.st/serial"
)

// Answers like the ROM of an ESP32 (Espressif's serial protocol), once the reset
// lines have started it with the boot pin low.
type fakeESP struct {
	mu              sync.Mutex
	chip, usb       uint32
	dtr, rts, rom   bool
	lineBaud, baud  int
	noFast, buttons bool
	in, out, packed []byte
	flash           []byte
	offset, size    uint32
	blocks, seq     uint32
	started         int
	registers       map[uint32]uint32
}

func (f *fakeESP) SetReadTimeout(time.Duration) error { return nil }
func (f *fakeESP) Close() error                       { return nil }
func (f *fakeESP) SetDTR(on bool) error               { f.mu.Lock(); f.dtr = on; f.mu.Unlock(); return nil }
func (f *fakeESP) SetRTS(on bool) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	if f.rts && !on { // out of reset; the boot pin is low while DTR is on
		f.rom, f.baud = f.dtr && !f.buttons || f.usb != 0, 115200
		if f.usb != 0 && f.packed != nil {
			f.rom = false
		}
		f.in, f.out = nil, []byte("ets Jul 29 2019 \xc0 12:21:46\r\nboot\r\n")
		if !f.rom {
			f.started++
		}
	}
	f.rts = on
	return nil
}
func (f *fakeESP) SetMode(m *serial.Mode) error {
	f.mu.Lock()
	f.lineBaud = m.BaudRate
	f.mu.Unlock()
	return nil
}
func (f *fakeESP) Read(p []byte) (int, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	if len(f.out) == 0 {
		f.mu.Unlock()
		time.Sleep(50 * time.Microsecond)
		f.mu.Lock()
		return 0, nil
	}
	n := copy(p[:min(5, len(p))], f.out)
	f.out = f.out[n:]
	return n, nil
}
func (f *fakeESP) Write(p []byte) (int, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	if !f.rom || f.lineBaud != f.baud || f.noFast && f.baud != 115200 {
		return len(p), nil
	}
	f.in = append(f.in, p...)
	for {
		a := bytes.IndexByte(f.in, 0xc0)
		if a < 0 {
			return len(p), nil
		}
		b := bytes.IndexByte(f.in[a+1:], 0xc0)
		if b < 0 {
			return len(p), nil
		}
		raw := f.in[a+1 : a+1+b]
		f.in = f.in[a+b+2:]
		packet := []byte{}
		for i := 0; i < len(raw); i++ {
			if raw[i] == 0xdb {
				i++
				packet = append(packet, map[byte]byte{0xdc: 0xc0, 0xdd: 0xdb}[raw[i]])
			} else {
				packet = append(packet, raw[i])
			}
		}
		f.answer(packet)
	}
}
func (f *fakeESP) answer(p []byte) {
	op, data := p[1], p[8:]
	word := func(i int) uint32 { return binary.LittleEndian.Uint32(data[i*4:]) }
	value, body, status, times := uint32(0), []byte{}, byte(0), 1
	if int(binary.LittleEndian.Uint16(p[2:])) != len(data) {
		status = 1
	}
	switch op {
	case 8:
		value, times = 0x20120707, 8
	case 9:
		f.registers[word(0)] = word(1)
	case 10:
		value = map[uint32]uint32{0x40001000: f.chip, 0x3fcef14c: f.usb, 0x600080b4: 0xc0db0001}[word(0)]
	case 0x0f:
		defer func() { f.baud = int(word(0)) }()
	case 0x10:
		f.size, f.blocks, f.offset, f.seq, f.packed = word(0), word(1), word(3), 0, []byte{}
		if word(2) != 0x400 || (len(data) == 20) != (f.chip == 9) {
			status = 1
		}
	case 0x11:
		sum := byte(0xef)
		for _, c := range data[16:] {
			sum ^= c
		}
		if word(1) != f.seq || int(word(0)) != len(data)-16 || binary.LittleEndian.Uint32(p[4:]) != uint32(sum) {
			status = 1
		} else {
			f.packed = append(f.packed, data[16:]...)
			if f.seq++; f.seq == f.blocks {
				z, err := zlib.NewReader(bytes.NewReader(f.packed))
				if err == nil {
					f.flash, err = io.ReadAll(z)
				}
				if err != nil {
					status = 1
				}
			}
		}
	case 0x13:
		sum := md5.Sum(f.flash)
		if word(0) != f.offset || int(word(1)) != len(f.flash) {
			sum[0]++
		}
		body = []byte(hex.EncodeToString(sum[:]))
	}
	reply := []byte{1, op}
	reply = binary.LittleEndian.AppendUint16(reply, uint16(len(body)+4))
	reply = binary.LittleEndian.AppendUint32(reply, value)
	reply = append(append(reply, body...), status, 5*status, 0, 0)
	for ; times > 0; times-- {
		f.out = append(f.out, slip(reply)...)
	}
}

func espImage(chip byte) []byte {
	image := make([]byte, 100000)
	for i := range image {
		image[i] = byte(i * i >> 7)
	}
	image[0], image[12], image[13] = 0xe9, chip, 0
	return image
}

// Swap what the tests cannot have; found is what searchBoards returns.
func fakePorts(t *testing.T, open func(string, int) (boardPort, error), found func() []foundPort) {
	oldFlash, oldBoard, oldPause, oldSearch, oldDrives := openFlashPort, openBoardPort, flashPause, searchBoards, driveFolders
	t.Cleanup(func() {
		espHurry = 1
		openFlashPort, openBoardPort, flashPause, searchBoards, driveFolders = oldFlash, oldBoard, oldPause, oldSearch, oldDrives
	})
	openFlashPort = open
	openBoardPort = func(string) (boardPort, error) { return &fakeBoard{unoos: true, micropython: true}, nil }
	flashPause = func(time.Duration) {}
	espHurry = 10
	searchBoards = func() ([]foundPort, error) { return found(), nil }
}

func TestFlashESP(t *testing.T) {
	run := func(f *fakeESP, model string, image []byte) (string, error) {
		f.registers = map[uint32]uint32{}
		kind := "uart"
		if f.usb != 0 {
			kind = "s3"
		}
		fakePorts(t, func(_ string, baud int) (boardPort, error) { return f, f.SetMode(&serial.Mode{BaudRate: baud}) }, func() []foundPort { return []foundPort{{"COM5", kind}} })
		j := &job{}
		err := j.setupBoard(context.Background(), boardSetup{Write: true, Board: model}, image)
		out, _ := j.snapshot()
		return out, err
	}
	image := espImage(0)
	for _, f := range []*fakeESP{{}, {noFast: true}} {
		f.chip = 0x00f01d83
		out, err := run(f, "esp32", image)
		if err != nil || !bytes.Equal(f.flash, image) || f.offset != 0x1000 || f.started != 1 || !strings.Contains(out, "準備ができました") {
			t.Fatal(err, f.started, out)
		}
		if f.noFast != strings.Contains(out, "ゆっくり") || f.size < uint32(len(image)) || f.size%0x400 != 0 {
			t.Fatal(out, f.size)
		}
	}
	image = espImage(9)
	for _, usb := range []uint32{0, 4} {
		f := &fakeESP{chip: 9, usb: usb}
		out, err := run(f, "esp32-s3", image)
		if err != nil || !bytes.Equal(f.flash, image) || f.offset != 0 || f.started != 1 {
			t.Fatal(err, f.started, out)
		}
		if usb != 0 && (f.registers[0x600080b4] != 0xc0db0001|1<<31 || f.baud != 115200) {
			t.Fatal(f.registers)
		}
	}
	if _, err := run(&fakeESP{chip: 9}, "esp32", espImage(0)); err == nil || !strings.Contains(err.Error(), "ESP32-S3") {
		t.Fatal(err)
	}
	if out, err := run(&fakeESP{chip: 9, buttons: true}, "esp32-s3", image); err == nil || !strings.Contains(out, "BOOT") {
		t.Fatal(err, out)
	}
	for model, wrong := range map[string][]byte{"esp32": espImage(9), "esp32-s3": espImage(0), "pico": espImage(0)} {
		if _, err := run(&fakeESP{}, model, wrong); err == nil {
			t.Fatal("accepted a wrong image for", model)
		}
	}
}

func uf2(blocks int) []byte {
	image := make([]byte, blocks*512)
	for at := 0; at < len(image); at += 512 {
		for i, v := range map[int]uint32{0: 0x0a324655, 4: 0x9e5d5157, 28: rp2040Family, 508: 0x0ab16f30} {
			binary.LittleEndian.PutUint32(image[at+i:], v)
		}
	}
	return image
}

func TestFlashPico(t *testing.T) {
	drive, image := filepath.Join(t.TempDir(), "RPI-RP2"), uf2(300)
	appear := func(text string) {
		os.MkdirAll(drive, 0755)
		os.WriteFile(filepath.Join(drive, "INFO_UF2.TXT"), []byte(text), 0644)
	}
	const pico = "UF2 Bootloader v3.0\r\nModel: Raspberry Pi RP2\r\nBoard-ID: RPI-RP2\r\n"
	touched := []int{}
	ports := []foundPort{{"COM4", "pico"}}
	fakePorts(t, func(_ string, baud int) (boardPort, error) {
		touched = append(touched, baud)
		appear(pico)
		return &fakeESP{}, nil
	}, func() []foundPort { return ports })
	driveFolders = func() []string { return []string{filepath.Dir(drive), drive} }
	run := func(ctx context.Context, s boardSetup) (string, error) {
		s.Write = true
		j := &job{}
		err := j.setupBoard(ctx, s, image)
		out, _ := j.snapshot()
		return out, err
	}
	// UnoOS is on the board: no button needed.
	out, err := run(context.Background(), boardSetup{Board: "pico"})
	written, _ := os.ReadFile(filepath.Join(drive, "firmware.uf2"))
	if err != nil || !bytes.Equal(written, image) || len(touched) != 1 || touched[0] != 1200 || strings.Contains(out, "BOOTSEL") {
		t.Fatal(err, touched, out)
	}
	// A new board: wait for the button.
	os.RemoveAll(drive)
	ports = nil
	pauses := 0
	flashPause = func(time.Duration) {
		if pauses++; pauses == 5 {
			appear(pico)
			ports = []foundPort{{"COM7", "pico"}}
		}
	}
	if out, err = run(context.Background(), boardSetup{Board: "pico-w"}); err != nil || !strings.Contains(out, "BOOTSEL") {
		t.Fatal(err, out)
	}
	appear("Board-ID: RP2350\r\n")
	if _, err = run(context.Background(), boardSetup{Board: "pico"}); err == nil || !strings.Contains(err.Error(), "Pico 2") {
		t.Fatal(err)
	}
	os.RemoveAll(drive)
	ctx, cancel := context.WithCancel(context.Background())
	flashPause = func(time.Duration) { cancel() }
	if _, err = run(ctx, boardSetup{Board: "pico"}); !errors.Is(err, context.Canceled) {
		t.Fatal(err)
	}
	if (boardSetup{Board: "pico", WifiName: "home"}).check() == nil {
		t.Fatal("Wi-Fi on a board without a radio")
	}
}

func TestBoardChoice(t *testing.T) {
	for _, x := range []struct{ vid, pid, kind string }{{"2341", "006d", "uno"}, {"2e8a", "0005", "pico"}, {"2E8A", "000C", ""}, {"303A", "1001", "s3"}, {"10c4", "EA60", "uart"}, {"046d", "c52b", ""}} {
		if got := portKind(x.vid, x.pid); got != x.kind {
			t.Error(x, got)
		}
	}
	found := []foundPort{{"COM3", "uno"}, {"COM4", "pico"}, {"COM5", "uart"}}
	for id, want := range map[string]string{"uno": "COM3", "pico": "COM4", "pico-w": "COM4", "esp32": "COM5", "esp32-s3": "COM5"} {
		if got, err := modelOf(id).choose("", found); err != nil || got != want {
			t.Error(id, got, err)
		}
	}
	if _, err := modelOf("pico").choose("", found[:1]); err == nil || !strings.Contains(err.Error(), "選び直して") {
		t.Error(err)
	}
	if name, err := modelOf("esp32-s3").choose("", []foundPort{{"/dev/cu.usbmodem1", portKindByName("/dev/cu.usbmodem1")}}); err != nil || name == "" {
		t.Error(err)
	}
	long := strings.Repeat("x = 1\n", 200)
	if len(modelOf("pico").diagnostics(long)) != 0 || len(modelOf("uno").diagnostics(long)) == 0 {
		t.Error("limits")
	}
	if d := modelOf("esp32").diagnostics(strings.Repeat("x = 100\n", 2100)); len(d) != 1 || d[0].Line < 1990 {
		t.Error(d)
	}
	// The board that answers is not the chosen one.
	f := &fakeBoard{unoos: true}
	j, _, done := runOn(t, f, "x = 1", boardRun{model: "pico"})
	wait(t, done)
	if out, _ := j.snapshot(); !strings.Contains(out, "Arduino UNO です") {
		t.Error(out)
	}
}
