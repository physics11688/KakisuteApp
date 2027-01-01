package main

import (
	"archive/zip"
	"bytes"
	"context"
	_ "embed"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
	"sync"
	"time"
)

// The first line of VERSION is the version, the rest says what is new. Raising
// the number on main is what offers an update to everybody.
//
//go:embed VERSION
var versionFile string

const repository = "physics11688/KakisuteApp"

// updater builds the newest source, as the installers do, and puts it in the
// place of the running program.
type updater struct {
	versionURL, sourceURL, exe string
	working                    sync.Mutex
	mu                         sync.Mutex
	latest                     string // VERSION on main, once it is known
}

type updateInfo struct {
	Current   string `json:"current"`
	Latest    string `json:"latest"`
	Notes     string `json:"notes"`
	Available bool   `json:"available"`
}

func newUpdater() *updater {
	if arduinoEdition { // UnoOS brings its own firmware and is updated as a whole.
		return nil
	}
	exe, err := os.Executable()
	if err == nil {
		exe, err = filepath.EvalSymlinks(exe)
	}
	if err != nil {
		return nil
	}
	_ = os.Remove(exe + ".old") // what Windows could not delete while it ran
	return &updater{
		versionURL: "https://raw.githubusercontent.com/" + repository + "/main/VERSION",
		sourceURL:  "https://codeload.github.com/" + repository + "/zip/refs/heads/main",
		exe:        exe,
	}
}

func splitVersion(text string) (version, notes string) {
	version, notes, _ = strings.Cut(strings.ReplaceAll(text, "\r\n", "\n"), "\n")
	return strings.TrimSpace(version), strings.TrimSpace(notes)
}

func parseVersion(s string) (v [3]int, ok bool) {
	parts := strings.Split(s, ".")
	if len(parts) != 3 {
		return v, false
	}
	for i, p := range parts {
		n, err := strconv.Atoi(p)
		if err != nil || n < 0 {
			return v, false
		}
		v[i] = n
	}
	return v, true
}

func newerVersion(a, b string) bool {
	x, ok := parseVersion(a)
	y, known := parseVersion(b)
	if !ok || !known {
		return false
	}
	for i := range x {
		if x[i] != y[i] {
			return x[i] > y[i]
		}
	}
	return false
}

func download(ctx context.Context, url string, limit int64) ([]byte, error) {
	req, err := http.NewRequestWithContext(ctx, "GET", url, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("User-Agent", "Kakisute")
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		return nil, errors.New("GitHubにつながりません。インターネットの接続を確認してください")
	}
	defer res.Body.Close()
	if res.StatusCode != 200 {
		return nil, fmt.Errorf("GitHubから受け取れませんでした（%s）", res.Status)
	}
	b, err := io.ReadAll(io.LimitReader(res.Body, limit+1))
	if err != nil {
		return nil, errors.New("受け取りの途中で接続が切れました。もう一度試してください")
	}
	if int64(len(b)) > limit {
		return nil, errors.New("受け取ったファイルが大きすぎます")
	}
	return b, nil
}

// check asks GitHub once per start, or again when the user asks.
func (u *updater) check(ctx context.Context, again bool) (updateInfo, error) {
	current, _ := splitVersion(versionFile)
	info := updateInfo{Current: current, Latest: current}
	u.mu.Lock()
	defer u.mu.Unlock()
	if u.latest == "" || again {
		ctx, cancel := context.WithTimeout(ctx, 10*time.Second)
		defer cancel()
		b, err := download(ctx, u.versionURL, 64<<10)
		if err != nil {
			return info, err
		}
		u.latest = string(b)
	}
	latest, notes := splitVersion(u.latest)
	if newerVersion(latest, current) {
		info.Latest, info.Notes, info.Available = latest, notes, true
	}
	return info, nil
}

func findGo() (string, error) {
	if p, err := exec.LookPath("go"); err == nil {
		return p, nil
	}
	places := []string{"/usr/local/go/bin/go", "/opt/homebrew/bin/go", "/usr/local/bin/go"}
	if runtime.GOOS == "windows" {
		places = []string{filepath.Join(os.Getenv("ProgramFiles"), "Go", "bin", "go.exe")}
	}
	for _, p := range places {
		if _, err := os.Stat(p); err == nil {
			return p, nil
		}
	}
	return "", errors.New("更新には Go が必要です。https://go.dev/dl/ から入れて、書き捨て.app を開き直してください")
}

// unpack writes the archive's files below dir, without its top folder.
func unpack(archive []byte, dir string) error {
	z, err := zip.NewReader(bytes.NewReader(archive), int64(len(archive)))
	if err != nil {
		return errors.New("受け取ったファイルが壊れています。もう一度試してください")
	}
	left := int64(200 << 20)
	for _, f := range z.File {
		_, name, ok := strings.Cut(f.Name, "/")
		if !ok || name == "" || strings.HasSuffix(name, "/") || !f.Mode().IsRegular() {
			continue
		}
		if !filepath.IsLocal(filepath.FromSlash(name)) {
			return errors.New("受け取ったファイルに正しくない名前があります: " + name)
		}
		path := filepath.Join(dir, filepath.FromSlash(name))
		if err = os.MkdirAll(filepath.Dir(path), 0700); err != nil {
			return err
		}
		r, err := f.Open()
		if err != nil {
			return err
		}
		b, err := io.ReadAll(io.LimitReader(r, left+1))
		r.Close()
		if err != nil {
			return err
		}
		if left -= int64(len(b)); left < 0 {
			return errors.New("受け取ったファイルが大きすぎます")
		}
		if err = os.WriteFile(path, b, 0600); err != nil {
			return err
		}
	}
	return nil
}

// install builds the newest version and returns its number. Until the very
// last step the installed program is not touched.
func (u *updater) install(ctx context.Context) (string, error) {
	if !u.working.TryLock() {
		return "", errors.New("更新はもう始まっています")
	}
	defer u.working.Unlock()
	ctx, cancel := context.WithTimeout(ctx, 15*time.Minute)
	defer cancel()
	goPath, err := findGo()
	if err != nil {
		return "", err
	}
	archive, err := download(ctx, u.sourceURL, 50<<20)
	if err != nil {
		return "", err
	}
	source, err := os.MkdirTemp("", "kakisute-update-")
	if err != nil {
		return "", err
	}
	defer os.RemoveAll(source)
	if err = unpack(archive, source); err != nil {
		return "", err
	}
	text, err := os.ReadFile(filepath.Join(source, "VERSION"))
	if err != nil {
		return "", errors.New("受け取ったファイルに VERSION がありません")
	}
	version, _ := splitVersion(string(text))
	current, _ := splitVersion(versionFile)
	if !newerVersion(version, current) {
		return "", errors.New("もう最新の版です")
	}
	// Beside the program: a rename cannot cross disks.
	f, err := os.CreateTemp(filepath.Dir(u.exe), ".kakisute-*.exe")
	if err != nil {
		return "", errors.New("アプリのあるフォルダに書き込めません: " + filepath.Dir(u.exe))
	}
	fresh := f.Name()
	f.Close()
	defer os.Remove(fresh)
	flags := "-s -w"
	if runtime.GOOS == "windows" {
		flags += " -H=windowsgui"
	}
	cmd := exec.CommandContext(ctx, goPath, "build", "-trimpath", "-buildvcs=false", "-ldflags="+flags, "-o", fresh, ".")
	configureProcess(cmd)
	cmd.Dir = source
	cmd.WaitDelay = 2 * time.Second
	cmd.Env = append(os.Environ(), "GOTOOLCHAIN=local", "GOWORK=off", "GOFLAGS=", "CGO_ENABLED=0", "GOOS="+runtime.GOOS, "GOARCH="+runtime.GOARCH)
	if out, err := cmd.CombinedOutput(); err != nil {
		if ctx.Err() != nil {
			return "", errors.New("更新を中止しました。今の版はそのまま使えます")
		}
		detail := strings.TrimSpace(string(out))
		if len(detail) > 600 {
			detail = detail[:600]
		}
		return "", errors.New("新しい版を組み立てられませんでした。今の版はそのまま使えます。Go が古いときは https://go.dev/dl/ から新しくしてください。\n" + strings.ToValidUTF8(detail, ""))
	}
	if err = os.Chmod(fresh, 0755); err != nil {
		return "", err
	}
	// Does it start at all?
	try, stop := context.WithTimeout(ctx, 30*time.Second)
	defer stop()
	probe := exec.CommandContext(try, fresh, "--version")
	configureProcess(probe)
	if out, err := probe.Output(); err != nil || strings.TrimSpace(string(out)) != version {
		return "", errors.New("新しい版が起動しないので、入れ替えませんでした。今の版はそのまま使えます")
	}
	if err = replaceProgram(fresh, u.exe); err != nil {
		return "", fmt.Errorf("入れ替えられませんでした。今の版はそのまま使えます: %w", err)
	}
	return version, nil
}

// replaceProgram also works while the program runs: Windows lets a running
// program be renamed, though not overwritten.
func replaceProgram(fresh, exe string) error {
	if runtime.GOOS != "windows" {
		return os.Rename(fresh, exe)
	}
	old := exe + ".old"
	_ = os.Remove(old)
	if err := os.Rename(exe, old); err != nil {
		return err
	}
	if err := os.Rename(fresh, exe); err != nil {
		return errors.Join(err, os.Rename(old, exe))
	}
	_ = os.Remove(old)
	return nil
}

// restart starts the installed program; it opens its own browser tab.
func (u *updater) restart() error {
	cmd := exec.Command(u.exe)
	configureLaunch(cmd)
	if err := cmd.Start(); err != nil {
		return err
	}
	go cmd.Wait()
	return nil
}

func (a *app) updateAPI(w http.ResponseWriter, r *http.Request) {
	u := a.updater
	if u == nil {
		if r.Method == "GET" {
			current, _ := splitVersion(versionFile)
			respond(w, updateInfo{Current: current, Latest: current})
			return
		}
		fail(w, errors.New("この版は、アプリの中からは更新できません"))
		return
	}
	switch {
	case r.Method == "GET" && r.URL.Path == "/api/update":
		info, err := u.check(r.Context(), r.URL.Query().Get("again") == "1")
		if err != nil {
			fail(w, err)
			return
		}
		respond(w, info)
	case r.Method == "POST" && r.URL.Path == "/api/update":
		version, err := u.install(r.Context())
		if err != nil {
			fail(w, err)
			return
		}
		respond(w, version)
	case r.Method == "POST" && r.URL.Path == "/api/restart":
		if err := u.restart(); err != nil {
			fail(w, err)
			return
		}
		respond(w, true)
	default:
		http.Error(w, "Method not allowed", 405)
	}
}
