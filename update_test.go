package main

import (
	"archive/zip"
	"bytes"
	"context"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
)

func TestVersionNumbers(t *testing.T) {
	version, notes := splitVersion(versionFile)
	if _, ok := parseVersion(version); !ok || notes == "" {
		t.Fatalf("VERSION: %q %q", version, notes)
	}
	for _, x := range []struct {
		a, b string
		want bool
	}{{"1.10.0", "1.9.9", true}, {"1.0.0", "1.0.0", false}, {"1.0.0", "1.0.1", false}, {"<html>", "1.0.0", false}, {"2.0", "1.0.0", false}} {
		if newerVersion(x.a, x.b) != x.want {
			t.Fatal(x)
		}
	}
}

// A made-up GitHub with a tiny program as the next version.
func fakeUpdate(t *testing.T, version, program string) *updater {
	t.Helper()
	var b bytes.Buffer
	z := zip.NewWriter(&b)
	for name, text := range map[string]string{"VERSION": version + "\n\n- よくなりました\n", "go.mod": "module x\n\ngo 1.23\n", "main.go": program} {
		f, _ := z.Create("KakisuteApp-main/" + name)
		f.Write([]byte(text))
	}
	z.Close()
	s := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/VERSION" {
			w.Write([]byte(version + "\n\n- よくなりました\n"))
		} else {
			w.Write(b.Bytes())
		}
	}))
	t.Cleanup(s.Close)
	exe := filepath.Join(t.TempDir(), "kakisute.exe")
	if err := os.WriteFile(exe, []byte("old"), 0755); err != nil {
		t.Fatal(err)
	}
	return &updater{versionURL: s.URL + "/VERSION", sourceURL: s.URL + "/zip", exe: exe}
}

func TestUpdate(t *testing.T) {
	if _, err := exec.LookPath("go"); err != nil {
		t.Skip("Go compiler unavailable")
	}
	good := "package main\n\nimport \"fmt\"\n\nfunc main() { fmt.Println(\"99.0.0\") }\n"
	u := fakeUpdate(t, "99.0.0", good)
	info, err := u.check(context.Background(), false)
	if err != nil || !info.Available || info.Latest != "99.0.0" || info.Notes != "- よくなりました" {
		t.Fatal(info, err)
	}
	version, err := u.install(context.Background())
	if err != nil || version != "99.0.0" {
		t.Fatal(version, err)
	}
	if out, err := exec.Command(u.exe).Output(); err != nil || strings.TrimSpace(string(out)) != "99.0.0" {
		t.Fatal(string(out), err)
	}
	// Whatever goes wrong, the installed program stays and nothing is left over.
	for name, u := range map[string]*updater{
		"broken source": fakeUpdate(t, "99.0.0", "package main\n\nfunc main() { x }\n"),
		"does not run":  fakeUpdate(t, "99.0.0", "package main\n\nfunc main() { panic(1) }\n"),
		"not newer":     fakeUpdate(t, "0.0.1", good),
	} {
		if _, err := u.install(context.Background()); err == nil {
			t.Fatal(name)
		}
		b, _ := os.ReadFile(u.exe)
		left, _ := os.ReadDir(filepath.Dir(u.exe))
		if string(b) != "old" || len(left) != 1 {
			t.Fatal(name, string(b), left)
		}
	}
}

func TestUpdateArchiveStaysInItsFolder(t *testing.T) {
	var b bytes.Buffer
	z := zip.NewWriter(&b)
	f, _ := z.Create("top/../../evil.txt")
	f.Write([]byte("x"))
	z.Close()
	if unpack(b.Bytes(), t.TempDir()) == nil {
		t.Fatal("left the folder")
	}
}

func TestUpdateAPIWithoutUpdater(t *testing.T) {
	a := &app{token: "test", dir: t.TempDir()}
	r := httptest.NewRequest("GET", "/api/update", nil)
	r.Header.Set("X-Kakisute-Token", "test")
	w := httptest.NewRecorder()
	a.api(w, r)
	if w.Code != 200 || strings.Contains(w.Body.String(), `"available":true`) {
		t.Fatal(w.Code, w.Body.String())
	}
}
