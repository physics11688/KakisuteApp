package main

import (
	"fmt"
	"strings"
)

// The boards that the board tab knows. All but the UNO run UnoOS inside MicroPython.
type boardModel struct {
	id, name    string
	ports       []string // kinds of USB port, see portKind
	micropython bool
	radio       bool
	file        string // firmware in the bundle folder
	chip        uint32 // ESP32 family: what the ROM says at chipRegister
	chipID      uint16 // and what an image says
	offset      uint32
}

var boardModels = []boardModel{
	{id: "uno", name: "Arduino UNO R4 WiFi", ports: []string{"uno"}, radio: true},
	{id: "pico", name: "Raspberry Pi Pico", ports: []string{"pico"}, micropython: true, file: "unoos-pico.uf2.gz"},
	{id: "pico-w", name: "Raspberry Pi Pico W", ports: []string{"pico"}, micropython: true, radio: true, file: "unoos-pico-w.uf2.gz"},
	{id: "esp32", name: "ESP32 Dev Module", ports: []string{"uart"}, micropython: true, radio: true, file: "unoos-esp32.bin.gz", chip: 0x00f01d83, chipID: 0, offset: 0x1000},
	{id: "esp32-s3", name: "ESP32-S3", ports: []string{"s3", "uart"}, micropython: true, radio: true, file: "unoos-esp32-s3.bin.gz", chip: 9, chipID: 9},
}

// Without a choice, the UNO: the only board of earlier versions.
func modelOf(id string) boardModel {
	for _, m := range boardModels {
		if m.id == id {
			return m
		}
	}
	return boardModels[0]
}

type foundPort struct {
	Name string `json:"name"`
	Kind string `json:"kind"`
}

// What a USB port belongs to: "uno", "pico", "s3" (its own USB), "uart" (a USB
// serial chip, as on ESP32 boards) or "" for others.
func portKind(vid, pid string) string {
	vid, pid = strings.ToUpper(vid), strings.ToUpper(pid)
	switch {
	case vid == "2341" && (pid == "1002" || pid == "006D"): // running program, bootloader
		return "uno"
	case vid == "2E8A" && pid != "0004" && pid != "000C": // not a debug probe
		return "pico"
	case vid == "303A":
		return "s3"
	case vid == "10C4" || vid == "1A86" || vid == "0403":
		return "uart"
	}
	return ""
}

// macOS gives only names here: "usb" is any board with its own USB.
func portKindByName(name string) string {
	switch {
	case strings.HasPrefix(name, "/dev/cu.usbmodem"):
		return "usb"
	case strings.HasPrefix(name, "/dev/cu.usbserial"), strings.HasPrefix(name, "/dev/cu.SLAB_USBtoUART"), strings.HasPrefix(name, "/dev/cu.wchusbserial"):
		return "uart"
	}
	return ""
}

func (m boardModel) fits(kind string) bool {
	if kind == "wifi" {
		return m.radio
	}
	for _, k := range m.ports {
		if k == kind || kind == "usb" && k != "uart" {
			return true
		}
	}
	return false
}

func (m boardModel) choose(name string, found []foundPort) (string, error) {
	if name != "" {
		return name, nil
	}
	fitting := []string{}
	for _, p := range found {
		if m.fits(p.Kind) {
			fitting = append(fitting, p.Name)
		}
	}
	switch {
	case len(fitting) == 1:
		return fitting[0], nil
	case len(fitting) > 1:
		return "", fmt.Errorf("ボードが複数あります。上のポート欄に使うものを入力してください: %s", strings.Join(fitting, ", "))
	case len(found) > 0:
		return "", fmt.Errorf("%s が見つかりません。つないでいるボードに合わせて、上の「ボード」を選び直してください", m.name)
	}
	return "", fmt.Errorf("%s が見つかりません。USBケーブル（データ通信対応）を確認してください", m.name)
}

func (m boardModel) label() string {
	if m.id == "uno" {
		return "Arduino"
	}
	return m.name
}

// The limits of a program, reported before anything is sent.
func (m boardModel) diagnostics(code string) []diagnostic {
	if !m.micropython {
		return boardDiagnostics(code)
	}
	lines, err := boardLines(code)
	if err != nil {
		return []diagnostic{{Line: 1, Column: 1, Severity: "error", Message: err.Error(), Unit: "rune"}}
	}
	d, size := []diagnostic{}, 0
	for i, line := range lines {
		message := ""
		if size += len(line) + 1; size > 16000 && size-len(line)-1 <= 16000 {
			message = "プログラムが大きすぎます（全体で16000バイトまで。日本語は1文字3バイト）"
		} else if len(line) > 500 {
			message = "1行が長すぎます（500バイトまで。日本語は1文字3バイト）"
		} else if strings.HasPrefix(line, ":") {
			message = "行の先頭に : は書けません"
		}
		if message != "" && len(d) < 100 {
			d = append(d, diagnostic{Line: i + 1, Column: 1, Severity: "error", Message: message, Unit: "rune"})
		}
	}
	return d
}
