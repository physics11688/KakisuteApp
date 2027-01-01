"""書き捨て.app の「変数を見る」: Python を動かしながら、1 行ごとの変数の値を書き出す
使い方: pytrace.py 記録先 プログラム [引数...]   (書式は pycc.py の --trace と同じ)"""
import sys, os, json, types, traceback

STEPS, EVENTS, SIZE, DEEP = 2000, 300000, 4000000, 800

def text(v, depth=0, left=None):
    """値を短い文字にする。プログラムの __repr__ は呼ばない"""
    t = type(v)
    if left is None: left = [60]    # 大きなリストでも、調べるのは画面に出る分だけ
    left[0] -= 1
    if t is str: return repr(v if len(v) <= 80 else v[:80] + '…')
    if t in (int, float, bool, type(None), complex, bytes, range):
        if t is int and abs(v) >= 10 ** 60: return '(とても大きな数)'
        return repr(v)[:100]
    if depth > 3: return '…'
    if isinstance(v, (list, tuple, set, frozenset, dict)):
        r, n = [], len(v)
        for x in v:
            if len(r) == 20 or left[0] <= 0:
                r.append('…')
                break
            r.append(text(x, depth + 1, left) + ': ' + text(dict.__getitem__(v, x), depth + 1, left) if isinstance(v, dict) else text(x, depth + 1, left))
        s = ', '.join(r)
        if isinstance(v, tuple): return '(' + s + (',)' if n == 1 else ')')
        if isinstance(v, list): return '[' + s + ']'
        return '{' + s + '}' if n or isinstance(v, dict) else 'set()'
    if isinstance(v, (types.FunctionType, types.BuiltinFunctionType, types.MethodType)): return v.__name__ + '()'
    if isinstance(v, type): return v.__name__
    if t.__module__ == '__main__':
        d = getattr(v, '__dict__', None) or {}
        return t.__name__ + '(' + ', '.join('%s=%s' % (k, text(x, depth + 1, left)) for k, x in list(d.items())[:12]) + ')'
    try: return repr(v)[:120]
    except Exception: return t.__name__

def rows(d, top):
    r = []
    for k, v in list(d.items()):
        if k.startswith('__') or k.startswith('.') or isinstance(v, types.ModuleType): continue
        if top and isinstance(v, (type, types.FunctionType, types.BuiltinFunctionType, types.BuiltinMethodType, types.MethodType)): continue
        try: s = text(v)
        except Exception: s = '?'
        r.append([k, s if len(s) <= 160 else s[:156] + ' …', type(v).__name__])
        if len(r) == 40: break
    return r

class Trace:
    def __init__(self, path, name):
        self.f = open(path, 'w', encoding='utf-8', buffering=1)
        self.name, self.frames, self.n, self.raw, self.size, self.out, self.failed = name, [], 0, 0, 0, '', False
        self.held = None    # 関数の終わりの記録。エラーで終わったのかは、次の出来事で分かる
    def flush(self):
        d, self.held = self.held, None
        if d: self.put(d[0])
    def stop(self, why=None):
        sys.settrace(None)
        self.flush()
        for x in self.frames: x[0].f_trace = None
        self.frames = []
        if why: self.put({'kind': why})
    def put(self, d):
        s = json.dumps(d, ensure_ascii=False, separators=(',', ':'))
        self.size += len(s)
        self.f.write(s.encode('utf-8', 'replace').decode('utf-8') + '\n')
    def call(self, f, event, arg):
        name = f.f_code.co_name
        # 内包表記などは 1 行の中の動きなので、追いかけない
        if f.f_code.co_filename != self.name or name[:1] == '<' and name != '<module>': return None
        # class の中身は、定義の途中なので追いかけない
        if name != '<module>' and not f.f_code.co_flags & 2: return None
        if f.f_code.co_flags & 0x2a0: return None       # ジェネレーターと async は行き来するので追いかけない
        # Python の深さの限界に、記録のしくみが先にぶつからないようにする
        if len(self.frames) >= DEEP:
            self.stop('limit')
            return None
        self.frames.append([f, 0])
        return self.local
    def local(self, f, event, arg):
        if not self.frames or self.frames[-1][0] is not f: return self.local
        top = self.frames[-1]
        self.raw += 1
        if self.raw > EVENTS: self.stop('limit')
        elif event == 'line':
            if f.f_lineno == top[1]: return self.local
            self.failed = False
            if top[1]: self.step('line', top[1], f.f_lineno)
            elif len(self.frames) > 1: self.step('call', self.frames[-2][1], f.f_lineno)
            else: self.step('start', 0, f.f_lineno)
            top[1] = f.f_lineno
        elif event == 'exception':
            # for の終わりの合図は間違いではない
            if arg[0] is SystemExit: self.failed = 'shown'
            elif arg[0] not in (StopIteration, GeneratorExit) and not self.failed:
                self.failed = True
                # finally や with を通ったエラー: 呼んだ関数が、本当はエラーで終わっていた
                tb = arg[2].tb_next if arg[2] else None
                if self.held and self.held[1] is not None:
                    while tb and tb.tb_frame is not self.held[1]: tb = tb.tb_next
                    if tb:
                        self.error(tb.tb_lineno)
                        self.failed = 'shown'
        elif event == 'return':
            if self.failed:
                if self.failed != 'shown': self.step('error', top[1], 0)
                self.failed = 'shown'
            elif len(self.frames) == 1: self.step('end', top[1], 0)
            else: self.step('return', top[1], 0, None if arg is None else text(arg))
            if self.frames: self.frames.pop()
        return self.local
    def error(self, line):
        d = self.held[0]
        d['line'] = line
        d['kind'] = 'error'
        d.pop('value', None)
    def step(self, kind, line, nxt, value=None):
        self.flush()
        self.n += 1
        fs = self.frames if len(self.frames) <= 8 else self.frames[:2] + self.frames[-6:]
        d = {'kind': kind, 'line': line, 'next': nxt,
             'frames': [['' if f.f_code.co_name == '<module>' else f.f_code.co_name, rows(f.f_locals, f.f_code.co_name == '<module>')] for f, _ in fs]}
        if value is not None: d['value'] = value[:120]
        if self.out: d['out'], self.out = self.out[:2000], ''
        if kind in ('return', 'end'): self.held = d, self.frames[-1][0]
        else: self.put(d)
        if self.n >= STEPS or self.size > SIZE: self.stop('limit')

def main():
    path, name = sys.argv[1], sys.argv[2]
    sys.argv = sys.argv[2:]
    sys.path[0] = os.path.dirname(os.path.abspath(name))
    with open(name, 'rb') as f: src = f.read()
    try: code = compile(src, name, 'exec', dont_inherit=True)
    except (SyntaxError, ValueError) as e:
        e.__traceback__ = None
        traceback.print_exception(type(e), e, None)
        return 1
    mod = types.ModuleType('__main__')
    mod.__file__ = name
    mod.__builtins__ = __builtins__
    sys.modules['__main__'] = mod
    t = Trace(path, name)
    write = sys.stdout.write
    def log(s):
        if len(t.out) < 2000 and isinstance(s, str): t.out += s
        return write(s)
    sys.stdout.write = log
    sys.settrace(t.call)
    try: exec(code, mod.__dict__)
    except SystemExit:
        t.stop('exit')
        raise
    except BaseException as e:
        tb = e.__traceback__
        while tb and tb.tb_frame.f_code.co_filename != name: tb = tb.tb_next
        if tb and t.held and t.held[0]['kind'] == 'end': t.error(tb.tb_lineno)
        t.stop()
        traceback.print_exception(type(e), e.with_traceback(tb), tb)
        return 1
    t.stop()
    return 0

if __name__ == '__main__': sys.exit(main())
