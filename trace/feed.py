"""書き捨て.app の「自動実行」: 覚えておいた入力をプログラムに渡し、足りなくなったら知らせて終わる
使い方: feed.py 知らせるファイル プログラム [引数...]"""
import sys, os

ask, raw = sys.argv[1], sys.stdin.buffer
sys.argv = sys.argv[2:]

class Bytes:
    def readline(self, size=-1):
        line = raw.readline()
        sys.stdout.flush()
        if not line:
            open(ask, 'w').close()
            sys.stderr.flush()
            os._exit(0)
        # 手で打ったときと同じように、画面にも出す
        out = sys.__stdout__.buffer
        out.write(line)
        out.flush()
        return line
    def read(self, size=-1): return self.readline()
    def isatty(self): return False

class Text:
    encoding, errors, closed = 'utf-8', 'replace', False
    def __init__(self, b): self.buffer = b
    def readline(self, size=-1): return self.buffer.readline().decode('utf-8', 'replace')
    def read(self, size=-1): return self.readline()
    def __iter__(self): return self
    def __next__(self): return self.readline()
    def isatty(self): return False
    def flush(self): pass

sys.stdin = Text(Bytes())
with open(sys.argv[0], encoding='utf-8') as f: source = f.read()
exec(compile(source, sys.argv[0], 'exec'), {'__name__': '__main__', '__file__': sys.argv[0], '__builtins__': __builtins__})
