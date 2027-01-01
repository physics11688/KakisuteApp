//go:build !unoos

package main

import (
	"strings"
	"testing"
	"time"
)

func TestVariablesOfGo(t *testing.T) {
	code := `package main

import "fmt"

var count = first()

func first() int { return 1 }

type dog struct{ name string }

func add(a, b int) int {
	count++
	return a + b
}

func main() {
	d := &dog{"ポチ"}
	total := 0
	for i := 0; i < 2; i++ {
		total = add(total, i)
	}
	fmt.Println("合計", total, d.name)
	var list []int
	fmt.Println(list[total])
}
`
	text, steps := record(t, "go", code, 60*time.Second)
	if len(steps) < 3 {
		t.Fatal(text, steps)
	}
	last := steps[len(steps)-1]
	values, printed := "", ""
	for _, s := range steps {
		values += s.Value
		printed += s.Out
	}
	if last.Kind != "error" || last.Line != 24 || !strings.Contains(frames(last), `["count","3","int"]`) || !strings.Contains(frames(last), `["total","1","int"]`) || values != "01" || printed != "合計 1 ポチ\n" || !strings.Contains(text, "index out of range") {
		t.Fatalf("%s %+v", text, steps)
	}
	if text, steps = record(t, "go", "package main\n\nfunc main() {\n\tx := 1\n}\n", 60*time.Second); len(steps) != 0 || !strings.Contains(text, "declared and not used: x") {
		t.Fatal(text, steps)
	}
	// What an endless loop did is there after a stop.
	if _, steps = record(t, "go", "package main\n\nfunc main() {\n\ti := 0\n\tfor {\n\t\ti++\n\t}\n}\n", 8*time.Second); len(steps) < 1000 || steps[len(steps)-1].Kind != "limit" {
		t.Fatal(len(steps))
	}
}
