package main

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"
	"unicode/utf8"

	"github.com/physics11688/KakisuteApp/remote"
	"go.bug.st/serial"
)

// Run code on an Arduino UNO R4 WiFi over USB or, with UnoOS, over Wi-Fi. Works with UnoPython alone and
// with the combined UnoOS firmware; both take programs through :paste.

const boardTemplate = "from machine import Pin\nfrom time import sleep_ms\n\nled = Pin(13, Pin.OUT)\nfor i in range(3):\n    led.on()\n    sleep_ms(300)\n    led.off()\n    sleep_ms(300)\nprint(\"完了\")\n"

type boardPort interface {
	io.ReadWriteCloser
	SetReadTimeout(time.Duration) error
}

// Replaced in tests.
var openBoardPort = func(name string) (boardPort, error) {
	if remote.Address(name) {
		return remote.Open(name)
	}
	return serial.Open(name, &serial.Mode{BaudRate: 115200})
}

func openError(name string, err error) error {
	if remote.Address(name) {
		return err
	}
	var p *serial.PortError
	if errors.As(err, &p) {
		switch p.Code() {
		case serial.PortBusy:
			return fmt.Errorf("%s は使用中です。Arduino IDEのシリアルモニタなど、ほかのアプリを閉じてください", name)
		case serial.PortNotFound:
			return fmt.Errorf("%s が見つかりません。USBの接続とポート名を確認してください", name)
		case serial.PermissionDenied:
			return fmt.Errorf("%s を開く権限がないか、ほかのアプリが使用中です（Linuxではユーザーを dialout グループに追加します）", name)
		}
	}
	return fmt.Errorf("%s を開けません: %w", name, err)
}

// The limits of UnoOS on the UNO, reported before anything is sent. Longer
// programs than the first pair run from the board's Flash; older versions and
// UnoPython on its own take only the short ones.
const (
	shortBytes, shortLines = 2047, 96
	longBytes, longLines   = 16383, 500
)

func holdsCode(line string) bool {
	text := strings.Trim(line, " \t")
	return text != "" && text[0] != '#'
}

func fitsShort(lines []string) bool {
	active, size := 0, 0
	for _, line := range lines {
		size += len(line) + 1
		if holdsCode(line) {
			active++
		}
	}
	return active <= shortLines && size <= shortBytes
}

func boardDiagnostics(code string) []diagnostic {
	d := []diagnostic{}
	add := func(line int, message string) {
		if len(d) < 100 {
			d = append(d, diagnostic{Line: line, Column: 1, Severity: "error", Message: message, Unit: "rune"})
		}
	}
	lines, err := boardLines(code)
	if err != nil {
		add(1, err.Error())
		return d
	}
	active, size := 0, 0
	for i, line := range lines {
		size += len(line) + 1
		if holdsCode(line) {
			active++
			if active == longLines+1 {
				add(i+1, "Arduinoで実行できるのは500行までです（空行とコメントを除く）")
			}
		}
		if len(line) > 191 {
			add(i+1, "1行が長すぎます（191バイトまで。日本語は1文字3バイト）")
		}
		if strings.HasPrefix(strings.TrimLeft(line, " "), "\t") {
			add(i+1, "字下げにはタブではなく半角スペースを使ってください")
		}
		if strings.HasPrefix(line, ":") {
			add(i+1, "行の先頭に : は書けません")
		}
		if size > longBytes && size-len(line)-1 <= longBytes {
			add(i+1, "プログラムが大きすぎます（全体で16,383バイトまで。日本語は1文字3バイト）")
		}
	}
	return d
}

func boardLines(code string) ([]string, error) {
	if !utf8.ValidString(code) {
		return nil, errors.New("文字コードが正しくありません")
	}
	code = strings.TrimPrefix(code, "\ufeff")
	code = strings.ReplaceAll(strings.ReplaceAll(code, "\r\n", "\n"), "\r", "\n")
	for _, r := range code {
		if r < 32 && r != '\n' && r != '\t' || r == 127 {
			return nil, errors.New("使えない制御文字が含まれています")
		}
	}
	return strings.Split(strings.TrimRight(code, "\n"), "\n"), nil
}

type board struct {
	port   boardPort
	chunks chan []byte
	quit   chan struct{}
	unoos  bool
	kind   string // what MicroPython calls the board, empty for an Arduino
	keys   bool   // takes a key for the wireless link
	memory bool   // advertises :mem in the REPL help
	long   bool   // an Arduino that takes long programs
}

// The boards to choose from: those on USB, else the one last used over Wi-Fi.
func reachableBoards() ([]foundPort, error) {
	found, err := findBoards()
	if err == nil && len(found) == 0 {
		if s := remote.Load(); remote.Address(s.Address) && len(s.Keys) > 0 {
			found = []foundPort{{s.Address, "wifi"}}
		}
	}
	return found, err
}

var errBoardLost = errors.New("ボードとの接続が切れました。USBケーブルか無線の接続を確認してください")
var errBoardTimeout = errors.New("ボードから応答がありません")

func newBoard(port boardPort) (*board, error) {
	if err := port.SetReadTimeout(100 * time.Millisecond); err != nil {
		return nil, err
	}
	b := &board{port: port, chunks: make(chan []byte, 64), quit: make(chan struct{})}
	go func() {
		defer close(b.chunks)
		buffer := make([]byte, 4096)
		for {
			n, err := port.Read(buffer)
			if n > 0 {
				select {
				case b.chunks <- append([]byte(nil), buffer[:n]...):
				case <-b.quit:
					return
				}
			}
			select {
			case <-b.quit:
				return
			default:
			}
			if err != nil {
				return
			}
		}
	}()
	return b, nil
}

func (b *board) close() { close(b.quit); b.port.Close() }

func (b *board) write(s string) error {
	if _, err := io.WriteString(b.port, s); err != nil {
		return errBoardLost
	}
	return nil
}

// Next bytes, or nothing after the timeout.
func (b *board) read(ctx context.Context, timeout time.Duration) ([]byte, error) {
	timer := time.NewTimer(timeout)
	defer timer.Stop()
	select {
	case p, ok := <-b.chunks:
		if !ok {
			return nil, errBoardLost
		}
		return p, nil
	case <-timer.C:
		return nil, nil
	case <-ctx.Done():
		return nil, ctx.Err()
	}
}

// Everything up to a pause in the output.
func (b *board) untilQuiet(ctx context.Context, first time.Duration) (string, error) {
	var text []byte
	wait, end := first, time.Now().Add(2*time.Second)
	for time.Now().Before(end) {
		p, err := b.read(ctx, wait)
		if err != nil {
			return string(text), err
		}
		if p == nil {
			break
		}
		text = append(text, p...)
		wait = 120 * time.Millisecond
	}
	return string(text), nil
}

func (b *board) expect(ctx context.Context, timeout time.Duration, endings ...string) (string, error) {
	var text []byte
	end := time.Now().Add(timeout)
	for {
		for _, e := range endings {
			if strings.HasSuffix(string(text), e) {
				return string(text), nil
			}
		}
		left := time.Until(end)
		if left <= 0 {
			return string(text), errBoardTimeout
		}
		p, err := b.read(ctx, left)
		if err != nil {
			return string(text), err
		}
		text = append(text, p...)
	}
}

func atShell(s string) bool { return strings.HasSuffix(s, "# ") || strings.HasSuffix(s, " > ") }

var boardVersion = regexp.MustCompile(`UnoPython (\d+)\.(\d+)`)

// Stop whatever runs and reach the Python prompt, also while the board starts up.
func (b *board) connect(ctx context.Context) error {
	ready, answered := false, false
	for end := time.Now().Add(8 * time.Second); !ready; {
		if time.Now().After(end) {
			if answered {
				return errors.New("ボードがPythonの画面になりません。ボード側でエディタなどを開いている場合は、保存して閉じてください")
			}
			return errors.New("ボードから応答がありません。UnoPythonまたはUnoOSが書き込まれているか確認してください")
		}
		if err := b.write("\x03"); err != nil {
			return err
		}
		text, err := b.untilQuiet(ctx, 500*time.Millisecond)
		if err != nil {
			return err
		}
		answered = answered || text != ""
		// The UnoOS shell confirms Ctrl+C. Its editors do not, and must never get a
		// command typed into the user's text.
		if atShell(text) && strings.Contains(text, "^C") {
			if err = b.write("python\n"); err != nil {
				return err
			}
			if text, err = b.untilQuiet(ctx, 3*time.Second); err != nil {
				return err
			}
			if strings.Contains(text, "not installed") {
				return errors.New("このボードはUnoOS単体版です。Pythonを使うには、UnoPythonとの統合版を書き込んでください")
			}
			if atShell(text) {
				return fmt.Errorf("ボードのPythonを開始できません: %s", strings.TrimSpace(strings.ReplaceAll(text, "\r", "")))
			}
		}
		ready = strings.HasSuffix(text, ">>> ")
	}
	if err := b.write(":help\n"); err != nil {
		return err
	}
	text, err := b.expect(ctx, 3*time.Second, "\n>>> ")
	if err != nil {
		return err
	}
	b.unoos = strings.Contains(text, "UnoOS Python 1 |")
	if _, name, ok := strings.Cut(text, "[BOARD "); ok {
		b.kind, _, _ = strings.Cut(name, "]")
	}
	b.keys = strings.Contains(text, ":key")
	b.memory = b.kind == "" && strings.Contains(" "+strings.Join(strings.Fields(text), " ")+" ", " :mem ")
	b.long = strings.Contains(text, "[LONG ")
	if !b.unoos {
		var major, minor int
		if m := boardVersion.FindStringSubmatch(text); m != nil {
			fmt.Sscan(m[1], &major)
			fmt.Sscan(m[2], &minor)
		}
		if major == 0 && minor < 12 {
			return errors.New("ボードのUnoPythonが古いか、対応していない版です。v0.12以降を書き込んでください")
		}
	}
	return nil
}

// Send a program, finish it with the command and pass on what the board prints.
func (b *board) transfer(ctx context.Context, lines []string, command string, out io.Writer) (string, error) {
	status, err := b.send(ctx, lines, command, out)
	// The board had to clear the old program first. It ran nothing yet.
	if err == nil && status == "AGAIN" {
		status, err = b.send(ctx, lines, command, out)
	}
	return status, err
}

func (b *board) send(ctx context.Context, lines []string, command string, out io.Writer) (string, error) {
	if err := b.write(":paste\n"); err != nil {
		return "", err
	}
	if _, err := b.expect(ctx, 5*time.Second, "... "); err != nil {
		return "", err
	}
	for _, line := range lines {
		if err := b.write(line + "\n"); err != nil {
			return "", err
		}
		// Waiting for each line keeps the board's small input buffer from overflowing.
		text, err := b.expect(ctx, 5*time.Second, "... ")
		if err != nil {
			return "", err
		}
		if strings.Contains(text, "too l") {
			return "", errors.New("プログラムが大きすぎるか、長すぎる行があります")
		}
	}
	// A fresh token cannot be confused with the program's own output.
	random := make([]byte, 4)
	if _, err := rand.Read(random); err != nil {
		return "", err
	}
	token := hex.EncodeToString(random)
	if err := b.write(command + " " + token + "\n"); err != nil {
		return "", err
	}
	marker := "[RESULT " + token + " "
	pending := ""
	for {
		p, err := b.read(ctx, time.Hour)
		if err != nil {
			io.WriteString(out, pending)
			return "", err
		}
		pending += strings.ReplaceAll(string(p), "\r", "")
		if at := strings.Index(pending, marker); at >= 0 {
			io.WriteString(out, pending[:at])
			pending = pending[at:]
			// The prompt may arrive in parts.
			for end := time.Now().Add(5 * time.Second); !strings.HasSuffix(pending, "\n>>> "); {
				left := time.Until(end)
				if left <= 0 {
					return "", errBoardTimeout
				}
				if p, err = b.read(ctx, left); err != nil {
					return "", err
				}
				pending += strings.ReplaceAll(string(p), "\r", "")
			}
			status, _, _ := strings.Cut(pending[len(marker):], "]")
			return status, nil
		}
		keep := 0 // the start of a marker may be at the end
		for n := min(len(marker)-1, len(pending)); n > 0 && keep == 0; n-- {
			if strings.HasSuffix(pending, marker[:n]) {
				keep = n
			}
		}
		io.WriteString(out, pending[:len(pending)-keep])
		pending = pending[len(pending)-keep:]
	}
}

// Stop the program and return an UnoOS board to its shell.
func (b *board) leave(interrupted bool) {
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()
	if interrupted {
		if b.write("\x03") != nil {
			return
		}
		b.untilQuiet(ctx, time.Second)
	}
	if b.unoos {
		if b.write(":quit\n") == nil {
			b.untilQuiet(ctx, 500*time.Millisecond)
		}
	}
}

// The console's input line while Python on the board waits for commands.
type boardInput struct {
	b    *board
	echo io.Writer
	end  func()
}

func (i *boardInput) Write(p []byte) (int, error) {
	line := strings.TrimSpace(string(p))
	if line == "exit()" || line == ":quit" {
		i.end()
		return len(p), nil
	}
	if !i.b.unoos { // UnoOS echoes by itself
		i.echo.Write(p)
	}
	return len(p), i.b.write(strings.TrimRight(string(p), "\r\n") + "\n")
}
func (i *boardInput) Close() error { return nil }

type boardRun struct {
	port, model string
	save        bool
	interactive bool
}

// Keeps the end of the output, where the board reports an error.
type tailWriter struct {
	dst  io.Writer
	tail string
}

func (t *tailWriter) Write(p []byte) (int, error) {
	t.tail += string(p)
	if len(t.tail) > 1024 {
		t.tail = t.tail[len(t.tail)-1024:]
	}
	return t.dst.Write(p)
}

var boardErrorLine = regexp.MustCompile(`(?m)^(?:Python error \(line (\d+)\)|Error at line (\d+)): (.*)$`)

func (j *job) runBoard(ctx context.Context, code string, o boardRun) error {
	model := modelOf(o.model)
	limits := func(d []diagnostic) error {
		if len(d) == 0 {
			return nil
		}
		j.errorLog.log(fmt.Sprintf("main.py:%d: error: %s", d[0].Line, d[0].Message))
		return fmt.Errorf("%d行目: %s", d[0].Line, d[0].Message)
	}
	if err := limits(model.diagnostics(code)); err != nil {
		return err
	}
	lines, err := boardLines(code)
	if err != nil {
		return err
	}
	var found []foundPort
	if o.port == "" {
		if found, err = reachableBoards(); err != nil {
			return err
		}
	}
	name, err := model.choose(o.port, found)
	if err != nil {
		return err
	}
	j.log("▶ " + model.label() + " (" + name + ")")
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
		return err
	}
	if model.micropython != (b.kind != "") {
		// The other family has other limits, modules and pins.
		b.leave(false)
		if b.kind != "" {
			return fmt.Errorf("つながっているのは %s です。上の「ボード」を選び直してください", b.kind)
		}
		return errors.New("つながっているのは Arduino UNO です。上の「ボード」を選び直してください")
	}
	var record *boardRecorder
	if j.tracing {
		fits := func(l []string) bool { return b.kind != "" || fitsShort(l) || b.long }
		// Notes where a condition does not hold are left out when there is no room.
		for _, full := range []bool{true, false} {
			if record, err = recordBoard(code, b.kind != "", full); err != nil {
				b.leave(false)
				return err
			}
			if d := model.diagnostics(strings.Join(record.lines, "\n")); len(d) == 0 && fits(record.lines) {
				break
			}
			record = nil
		}
		if record == nil {
			b.leave(false)
			return errors.New("プログラムが大きいので、変数の記録を足すとボードに入りきりません。短くするか、「実行」で動かしてください")
		}
		lines = record.lines
	}
	if b.kind == "" && !b.long && !fitsShort(lines) {
		b.leave(false)
		return errors.New("このArduinoに入っている版で動くのは、中身のある行が96行、全体で2047バイトまでです。「書き込み・Wi-Fi」から新しいUnoOSを書き込むと、500行まで動かせます")
	}
	decoder := &outputDecoder{dst: j}
	out := &tailWriter{dst: decoder}
	finished := false
	defer func() { decoder.Flush(); b.leave(!finished) }()
	if o.save {
		finished, err = b.save(ctx, lines, out)
		if err == nil {
			j.log("ボードに main.py として保存しました。次に電源を入れると自動で動きます。")
		}
		return err
	}
	var to io.Writer = out
	if record != nil {
		record.dst = out
		to = record
	}
	status, err := b.transfer(ctx, lines, ":end", to)
	if record != nil {
		record.finish()
		line := 0
		if m := boardErrorLine.FindAllStringSubmatch(out.tail, -1); err == nil && status != "OK" && m != nil {
			line, _ = strconv.Atoi(m[len(m)-1][1] + m[len(m)-1][2])
		}
		steps := record.steps(err == nil && status == "OK", line)
		j.mu.Lock()
		j.steps = steps
		j.mu.Unlock()
	}
	if err != nil {
		return err
	}
	finished = true
	decoder.Flush()
	if status != "OK" {
		if m := boardErrorLine.FindAllStringSubmatch(out.tail, -1); m != nil {
			last := m[len(m)-1]
			j.errorLog.log(fmt.Sprintf("main.py:%s%s: error: %s", last[1], last[2], last[3]))
		}
		if !o.interactive || record != nil {
			return errors.New("プログラムがエラーで止まりました")
		}
	}
	if o.interactive && record == nil {
		return j.boardConsole(ctx, b, decoder)
	}
	return nil
}

func (b *board) save(ctx context.Context, lines []string, out io.Writer) (bool, error) {
	command, want := ":save", "SAVED"
	if !b.unoos {
		command, want = ":store", "STORED"
	}
	status, err := b.transfer(ctx, lines, command, out)
	if err != nil {
		return false, err
	}
	if status != want {
		return true, errors.New("ボードに保存できませんでした")
	}
	if !b.unoos {
		if err = b.write(":save\n"); err != nil {
			return false, err
		}
		text, err := b.expect(ctx, 20*time.Second, "\n>>> ")
		if err != nil {
			return false, err
		}
		if !strings.Contains(text, "Saved main.py") {
			return true, errors.New("ボードに保存できませんでした")
		}
	}
	return true, nil
}

func (j *job) boardConsole(ctx context.Context, b *board, out io.Writer) error {
	ctx2, cancel := context.WithCancel(ctx)
	defer cancel()
	var once sync.Once
	if b.memory {
		limit := "96行・2047バイト"
		if b.long {
			limit = "500行・16383バイト"
		}
		io.WriteString(out, "UNO 対話モード（最大"+limit+"） メモリ確認は :mem\n")
	}
	io.WriteString(out, ">>> ")
	j.mu.Lock()
	j.input = &boardInput{b: b, echo: j, end: func() { once.Do(cancel) }}
	j.mu.Unlock()
	defer func() { j.mu.Lock(); j.input = nil; j.mu.Unlock() }()
	for {
		p, err := b.read(ctx2, time.Hour)
		if err != nil {
			if ctx.Err() == nil && ctx2.Err() != nil {
				j.log("")
				return nil
			}
			return err
		}
		out.Write([]byte(strings.ReplaceAll(string(p), "\r", "")))
	}
}
