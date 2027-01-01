package main

import (
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"sync"
	"testing"
)

// A program cut at any line of main must still be a complete program.
func TestRunToAnyLine(t *testing.T) {
	if runtime.GOOS != "linux" {
		t.Skip("the compilers need long here; the code is the same")
	}
	tool := map[string]string{"c": "gcc", "java": "javac", "go": "go", "py": "python3"}

	src := map[string]string{"c": `#include <stdio.h>
#include <string.h>
int main(void) {
    int n = 3, sum = 0;
    int a[3] = {1, 2, 3};
    for (int i = 0; i < n; i++) {
        if (a[i] % 2 == 0) {
            sum += a[i];
        } else {
            sum -= 1;
        }
    }
    for (int i = 0; i < n; i++)
        sum++;
    do {
        n--;
    } while (n > 0);
    while (n < 2) {
        switch (n) {
        case 0:
            n++;
            break;
        default:
            n = 5;
        }
    }
    if (n) printf("}%d\n", strlen("a{") > 0);
    return 0;
}
`, "java": `import java.util.*;
public class Main {
    public static void main(String[] args) {
        List<Integer> xs = new ArrayList<>();
        for (int i = 0; i < 3; i++) {
            xs.add(i);
        }
        for (int x : xs)
            System.out.println(x);
        try {
            int y = Integer.parseInt("3");
            System.out.println(y);
        } catch (Exception e) {
            System.out.println("{");
        }
        int k = 0;
        do {
            k++;
        } while (k < 3);
        if (k == 3) {
            k = 4;
        } else if (k > 9) {
            k = 1;
        }
    }
}
`, "go": `package main

import (
	"fmt"
	"os"
	"strings"
)

func main() {
	a, b := 1, 2
	var names []string
	names = append(names, "x")
	for i, v := range names {
		t := strings.ToUpper(v)
		fmt.Println(i, t)
	}
	for i := 0; i < 3; i++ {
		if c := a + b; c > 2 {
			d := c * 2
			fmt.Println(d)
		} else {
			a++
		}
	}
	m := map[string]int{"a": 1}
	for k := range m {
		fmt.Println(k)
	}
	f, err := os.Open("x")
	if err != nil {
		fmt.Println(err)
	}
	_ = f
}
`, "py": `import random
class A:
    def f(self):
        return 1
total = 0
for i in range(3):
    if i % 2:
        total += i
    else:
        # memo
        total -= 1
try:
    x = int("a")
except ValueError:
    print("no")
def g(a):
    try:
        for b in a:
            print(b)
    finally:
        pass
while total < 3:
    total += 1
`}
	var wg sync.WaitGroup
	sem := make(chan int, 4)
	list := [][2]string{}
	for l, c := range src {
		list = append(list, [2]string{l, c})
		more, e := os.ReadFile("tests/step/" + l + ".txt")
		if e != nil {
			t.Fatal(e)
		}
		list = append(list, [2]string{l, strings.ReplaceAll(string(more), "\r\n", "\n")})
	}
	for _, x := range list {
		l, c := x[0], x[1]
		if _, e := exec.LookPath(tool[l]); e != nil {
			continue
		}
		for i := range strings.Split(strings.TrimSpace(c), "\n") {
			s, e := stepCode(l, c, i+1)
			line := strings.Split(c, "\n")[i]
			if e != nil {
				if !strings.HasPrefix(e.Error(), "main 内") && e != errMiddle {
					t.Errorf("%s %d %q: %v", l, i+1, line, e)
				}
				continue
			}
			wg.Add(1)
			sem <- 1
			go func() {
				defer wg.Done()
				defer func() { <-sem }()
				d := t.TempDir()
				n := "Main." + l
				p := filepath.Join(d, n)
				os.WriteFile(p, []byte(s), 0600)
				a := map[string][]string{"c": {"gcc", "-fsyntax-only", n}, "java": {"javac", "-d", d, n}, "go": {"go", "build", "-o", d + "/x", n}, "py": {"python3", "-c", "import ast,sys;ast.parse(open('" + n + "').read())"}}[l]
				x := exec.Command(a[0], a[1:]...)
				x.Dir = d
				o, e := x.CombinedOutput()
				if e != nil {
					t.Errorf("%s %d %q\n%s", l, i+1, line, o)
				}
			}()
		}
	}
	wg.Wait()
}

// Only these lines are in the middle of a statement.
func TestMostLinesCanBeChosen(t *testing.T) {
	for l, most := range map[string]int{"c": 2, "java": 11, "go": 6, "py": 14} {
		b, e := os.ReadFile("tests/step/" + l + ".txt")
		if e != nil {
			t.Fatal(e)
		}
		c, n := strings.ReplaceAll(string(b), "\r\n", "\n"), 0
		for i := range strings.Split(strings.TrimSpace(c), "\n") {
			if _, e := stepCode(l, c, i+1); e == errMiddle {
				n++
			}
		}
		if n > most {
			t.Errorf("%s: %d lines refused, at most %d expected", l, n, most)
		}
	}
}

func TestMiddleOfAStatement(t *testing.T) {
	if _, e := stepCode("c", "int main(void) {\n    printf(\"%d\",\n        2);\n    return 0;\n}\n", 2); e == nil || !strings.Contains(e.Error(), "途中です") {
		t.Fatal(e)
	}
}
