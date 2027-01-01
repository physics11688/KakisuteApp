#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""pycc.py — Python のように、すぐ動かせる C 言語 (教育用インタプリタ)

  python3 pycc.py hello.c        C のファイルをそのまま実行
  python3 pycc.py                対話モード (1行ずつ試せる)
  python3 pycc.py -c 'C の文'    短いコードをその場で実行
  python3 pycc.py --check a.c    実行せずに間違いだけ調べる
  python3 pycc.py --leak a.c     free し忘れたメモリも報告する
  python3 pycc.py --py a.c       内部で作られた Python コードを見る

必要なのは Python 3.8 以上だけです。gcc などは要りません。

ファイルの構成:
  1. エラー表示   2. 型   3. 字句解析とプリプロセッサ   4. 構文解析と型検査
  5. Python コードの生成   6. メモリ   7. 標準ライブラリ   8. 実行と対話モード
"""
import sys, os, re, math, struct, time, random, functools, unicodedata, copy

if sys.version_info < (3, 8):
    sys.exit('Python 3.8 以上が必要です。')
if not all(hasattr(f, 'buffer') for f in (sys.stdin, sys.stdout, sys.stderr)):
    print('pycc は IDLE の中では動きません。Windows は「ターミナル」(PowerShell)、Mac は「ターミナル」を開いて、\n  '
          + ('py' if os.name == 'nt' else 'python3') + ' pycc.py\nと入力してください。')
    sys.exit(1)
PYCMD = 'py' if os.name == 'nt' else 'python3'

# ============================================================ 1. エラー表示
class CError(Exception):
    """実行前に見つかった間違い。fix は直し方 [(行, 始まり, 終わり, 新しい文字)] か、先頭に足す行 (文字列)"""
    def __init__(s, msg, line=0, col=None, hint=None, fix=None, end=None):
        Exception.__init__(s, msg)
        s.msg, s.line, s.col, s.hint, s.fix, s.end = msg, line, col, hint, fix, end

class CRun(Exception):
    """実行中に見つかった間違い"""
    def __init__(s, msg, hint=None):
        Exception.__init__(s, msg)
        s.msg, s.hint = msg, hint

class CExit(BaseException):
    def __init__(s, code):
        s.code = code

def width(text):
    return sum(2 if unicodedata.east_asian_width(c) in 'WF' else 1 for c in text)

def color(text, code):
    return '\033[%sm%s\033[0m' % (code, text) if COLOR else text

def _color_ok():
    if os.environ.get('NO_COLOR') or not sys.stderr or not sys.stderr.isatty():
        return False
    if os.name != 'nt': return os.environ.get('TERM') != 'dumb'
    try:                                       # Windows 10 以降は、頼めば色を使えるようになる
        import ctypes
        from ctypes import wintypes
        k = ctypes.WinDLL('kernel32')
        k.GetStdHandle.restype = wintypes.HANDLE
        k.GetConsoleMode.argtypes = [wintypes.HANDLE, ctypes.POINTER(wintypes.DWORD)]
        k.SetConsoleMode.argtypes = [wintypes.HANDLE, wintypes.DWORD]
        h, mode = k.GetStdHandle(wintypes.DWORD(-12 & 0xffffffff)), wintypes.DWORD()
        return bool(k.GetConsoleMode(h, ctypes.byref(mode)) and k.SetConsoleMode(h, mode.value | 4))
    except Exception: return False
COLOR = _color_ok()
REPORT = {'items': None, 'path': None, 'quiet': False}      # エディタに渡す診断 (--json, --report)
FILENAME = ['']          # 実行中の C ファイルの名前 (表示用)

def fold(text, first, rest):
    """端末の幅に合わせて折り返す"""
    if not sys.stderr.isatty(): return first + text
    import shutil
    lim = max(40, min(100, shutil.get_terminal_size().columns)) - 2
    r, line = [], first
    for w in re.findall(r'[!-~]+ ?|.', text):          # 英数字の並びは途中で切らない
        if width(line + w.rstrip()) > lim and line.strip() and w not in '、。)」':
            r.append(line)
            line = rest
        line += w
    return '\n'.join(r + [line])

def applyfix(lines, line, fix):
    """直し方 fix を当てはめた行を返す"""
    src = lines[line - 1]
    for ln, a, b, new in sorted(fix, reverse=True):
        if ln != line: return None
        src = src[:a] + new + src[b:]
    return src if src != lines[line - 1] else None

GLOSSARY = (            # 説明に出てきた言葉の意味。長い言葉を先に調べる
    ('プロトタイプ', '関数の名前・引数・戻り値だけを先に書いた行。例: int add(int a, int b);'),
    ('ローカル変数', '関数の { } の中で作った変数'), ('グローバル変数', '関数の外で作った、どこからでも使える変数'),
    ('オーバーフロー', '数が大きすぎて、型に入りきらなくなること'),
    ('ポインタ', '変数の「場所」(アドレス) を入れておく変数。*p で、その場所にある値を使う'),
    ('宣言', '「この名前を、この型で使います」と書くこと。例: int x;'),
    ('要素数', '配列に入る値の個数'), ('引数', '関数の ( ) に書いて渡す値'), ('戻り値', '関数が return で返す値'),
    ('初期値', '変数を作るときに、最初に入れる値'), ('メンバー', 'struct の中に並べた変数'),
    ('書式', 'printf や scanf の最初の "..." の部分'), ('定数', '10 や 3.14 のように、変わらない値'),
    ('ヘッダ', '#include で読みこむ、部品の一覧'), ('アドレス', '変数がメモリのどこにあるかを表す番号'),
    ('予約語', 'int や for のように、C が使い道を決めている言葉'))

def wordhelp(text):
    """説明に出てきた言葉のうち、先に出てくる 2 つまでの意味"""
    found = []
    for w, d in GLOSSARY:
        if w in text: found.append((text.index(w), w, d))
        text = text.replace(w, '\0' * len(w))
    return [(w, d) for _, w, d in sorted(found)[:2]]

def show(kind, msg, lines, line, col=None, hint=None, flow=None, fix=None, end=None, vals=None):
    """間違いを、場所・理由・直し方の順に表示する"""
    if REPORT['items'] is not None:
        record('warning' if kind == '注意' else 'error', msg, lines, line, col, hint, flow, fix, end, vals)
        if REPORT['quiet']: return
    flush()
    main = '33;1' if kind == '注意' else '31;1'
    single = len(lines) == 1
    place = ' '.join(x for x in (FILENAME[0], '%d行目:' % line if line and not single else '') if x)
    r = ['' if LASTCH[0] == '\n' else '\n', fold(msg, color('[%s]' % kind, main) + ' ' + (place + ' ' if place else ''), '  ')]
    if 1 <= line <= len(lines):
        around = 0 if kind == '注意' else 1
        r.append('')
        for i in range(max(1, line - around), min(len(lines), line + around) + 1):
            src = lines[i - 1].replace('\t', '    ')
            if i != line:
                if src.strip(): r.append(color('   %4d | %s' % (i, src), '2'))
                continue
            r.append(' %s %4s | %s' % (color('>', main), '' if single else i, src))
            if col is not None:
                raw = lines[i - 1]
                mark = '^' * max(1, width(raw[col:end].rstrip()) if end and end <= len(raw) else 1)
                r.append('        | ' + ' ' * width(raw[:col].replace('\t', '    ')) + color(mark, main))
        r.append('')
    if vals: r.append(fold(vals, '  ' + color('このときの値', '36') + ': ', ' ' * 4))
    if flow: r.append(fold(flow, '  ' + color('呼び出しの流れ', '36') + ': ', ' ' * 4))
    if hint: r.append(fold(hint, '  ' + color('アドバイス', '32;1') + ': ', ' ' * 4))
    if isinstance(fix, str): r.append('  ' + color('1行目に足す', '32;1') + ': ' + fix)
    elif fix and line:
        new = applyfix(lines, line, fix)
        if new is not None: r.append('  ' + color('直した例', '32;1') + ': ' + new.strip())
    for w, d in wordhelp(msg + '\n' + (hint or '')): r.append(fold(d, '  ' + color('ことば', '35') + ': ' + w + ' … ', ' ' * 4))
    sys.stderr.write('\n'.join(r) + '\n')
    sys.stderr.flush()

def record(severity, msg, lines, line, col, hint, flow, fix, end, vals):
    """エディタ用の診断。列は 1 から数えた文字数、fix は「line 行目を code にする」か「先頭に insert を足す」"""
    import json
    src = lines[line - 1] if 1 <= line <= len(lines) else ''
    if col is None: col, end = len(src) - len(src.lstrip()), len(src.rstrip())
    col = min(col, max(0, len(src) - 1))
    d = {'line': line, 'column': col + 1, 'length': max(1, min(end or 0, len(src)) - col), 'severity': severity, 'message': msg,
         'unit': 'rune', 'source': 'pycc', 'advice': hint or '', 'values': vals or '', 'flow': flow or '',
         'words': [{'word': w, 'meaning': d} for w, d in wordhelp(msg + '\n' + (hint or ''))]}
    if isinstance(fix, str): d['fix'] = {'insert': fix}
    elif fix and src:
        new = applyfix(lines, line, fix)
        if new is not None: d['fix'] = {'line': line, 'code': new}
    REPORT['items'].append(d)
    if REPORT['path'] and len(REPORT['items']) <= 100:
        with open(REPORT['path'], 'w', encoding='utf-8') as f: json.dump(REPORT['items'], f, ensure_ascii=False)

def showerr(e, lines):
    show('エラー', e.msg, lines, e.line, e.col, e.hint, None, e.fix, e.end)

def showwarns(warns, lines):
    for w in warns if REPORT['quiet'] else warns[:5]: show('注意', w[0], lines, w[1], w[2], w[3], None, w[4], w[5])
    if len(warns) > 5 and not REPORT['quiet']: sys.stderr.write('  (注意はほかに %d 個あります)\n' % (len(warns) - 5))

# ============================================================ 2. 型
# 名前: (バイト数, 符号つきか, 変換の順位, memoryview の記号)
INTS = {'bool': (1, 0, 0, 'B'), 'char': (1, 1, 1, 'b'), 'schar': (1, 1, 1, 'b'), 'uchar': (1, 0, 1, 'B'),
        'short': (2, 1, 2, 'h'), 'ushort': (2, 0, 2, 'H'), 'int': (4, 1, 3, 'i'), 'uint': (4, 0, 3, 'I'),
        'long': (8, 1, 4, 'q'), 'ulong': (8, 0, 4, 'Q'), 'llong': (8, 1, 5, 'q'), 'ullong': (8, 0, 5, 'Q')}
FLTS = {'float': (4, 'f'), 'double': (8, 'd')}
CNAME = {'bool': '_Bool', 'schar': 'signed char', 'uchar': 'unsigned char', 'ushort': 'unsigned short',
         'uint': 'unsigned int', 'ulong': 'unsigned long', 'llong': 'long long', 'ullong': 'unsigned long long'}

def lohi(k):
    size, signed = INTS[k][:2]
    if k == 'bool':
        return 0, 1
    return (-(1 << (size * 8 - 1)), (1 << (size * 8 - 1)) - 1) if signed else (0, (1 << (size * 8)) - 1)

class SD:
    """struct / union の中身"""
    def __init__(s, tag, union):
        s.tag, s.union, s.members, s.size, s.align = tag, union, None, 0, 1
    def find(s, name):
        for n, t, off in s.members or ():
            if n == name:
                return t, off
            if n is None:
                r = t.sd.find(name)
                if r:
                    return r[0], r[1] + off
    def names(s):
        r = []
        for n, t, off in s.members or ():
            r += [n] if n else t.sd.names()
        return r

class T:
    __slots__ = ('k', 'base', 'n', 'params', 'vararg', 'sd', 'const', 'vla', 'vn', 'noproto')
    def __init__(s, k, base=None, n=None, params=None, vararg=False, sd=None):
        s.k, s.base, s.n, s.params, s.vararg, s.sd = k, base, n, params, vararg, sd
        s.const = False
        s.vla = s.vn = None
        s.noproto = False
    def __str__(s):
        return tname(s)

VOID = T('void')
B = {k: T(k) for k in list(INTS) + list(FLTS)}
INT, UINT, LONG, ULONG, CHAR, DOUBLE, FLOAT = (B[k] for k in ('int', 'uint', 'long', 'ulong', 'char', 'double', 'float'))
VALIST = T('valist')
FILET = T('struct', sd=SD('FILE', False))
def ptr(t): return T('ptr', t)
def arr(t, n): return T('array', t, n)

def tname(t, inner=''):
    if t.k == 'ptr':
        c = ' const' if t.const else ''
        if t.base.k in ('func', 'array'):
            return tname(t.base, '(*' + inner + ')')
        return tname(t.base, '*' + c + inner)
    if t.k == 'array':
        return tname(t.base, inner + '[%s]' % ('' if t.n is None else t.n))
    if t.k == 'func':
        return tname(t.base, inner + '(%s)' % (', '.join(map(tname, t.params)) or 'void'))
    if t.k == 'struct':
        s = 'FILE' if t is FILET else ('union ' if t.sd.union else 'struct ') + (t.sd.tag or '(名前なし)')
    elif t.k == 'valist':
        s = 'va_list'
    else:
        s = CNAME.get(t.k, t.k)
    if t.const:
        s = 'const ' + s
    return s + (' ' + inner if inner else '')

def sz(t):
    k = t.k
    if k in INTS: return INTS[k][0]
    if k in FLTS: return FLTS[k][0]
    if k == 'array': return sz(t.base) * (t.n or 0)
    if k == 'struct': return t.sd.size
    return 1 if k in ('void', 'func') else 8

def al(t):
    return al(t.base) if t.k == 'array' else t.sd.align if t.k == 'struct' else sz(t)

def isint(t): return t.k in INTS
def isflt(t): return t.k in FLTS
def isnum(t): return t.k in INTS or t.k in FLTS
def isptr(t): return t.k == 'ptr'
def isagg(t): return t.k in ('array', 'struct')
def ischar(t): return t.k in ('char', 'schar', 'uchar')
def q(t):
    t = copy.copy(t)
    t.const = True
    return t

def same(a, b):
    if a is b: return True
    if a.k != b.k: return False
    if a.k == 'ptr': return same(a.base, b.base)
    if a.k == 'array': return same(a.base, b.base) and (a.n == b.n or a.n is None or b.n is None)
    if a.k == 'struct': return a.sd is b.sd
    if a.k == 'func':
        if not same(a.base, b.base): return False
        if a.noproto or b.noproto: return True
        return a.vararg == b.vararg and len(a.params) == len(b.params) and all(map(same, a.params, b.params))
    return True

def wrapc(v, k):
    """整数 v を型 k のビット数に切り詰める"""
    if k == 'bool': return int(v != 0)
    size, signed = INTS[k][:2]
    v &= (1 << (size * 8)) - 1
    return v - (1 << (size * 8)) if signed and v >> (size * 8 - 1) else v

def promote(t):
    return INT if INTS[t.k][2] < 3 else B[t.k]

def common(a, b):
    """二項演算で、両辺をどの型にそろえるか"""
    for k in ('double', 'float'):
        if k in (a.k, b.k): return B[k]
    a, b = promote(a), promote(b)
    if a.k == b.k: return a
    (sa, ga, ra, _), (sb, gb, rb, _) = INTS[a.k], INTS[b.k]
    if bool(ga) == bool(gb): return a if ra > rb else b
    u, s = (b, a) if ga else (a, b)
    if INTS[u.k][2] >= INTS[s.k][2]: return u
    return s if sz(s) > sz(u) else B['u' + s.k]

# ============================================================ 3. 字句解析とプリプロセッサ
TOK = re.compile(r'''(?P<ws>[ \t\r\f\v]+)
 |(?P<num>0[xX][0-9a-fA-F]+[uUlL]*|0[bB][01]+[uUlL]*|(?:\d+\.\d*|\.\d+|\d+)(?:[eE][+-]?\d+)?[uUlLfF]*)
 |(?P<id>[A-Za-z_][A-Za-z_0-9]*)|(?P<str>"(?:\\.|[^"\\\n])*")|(?P<chr>'(?:\\.|[^'\\\n])*')
 |(?P<op>\.\.\.|<<=|>>=|->|\+\+|--|<<|>>|<=|>=|==|!=|&&|\|\||[-+*/%&|^]=|\#\#|[-+*/%&|^~!<>=?:;,.()\[\]{}\#])''', re.X)
COMMENT = re.compile(r'//[^\n]*|/\*.*?\*/|"(?:\\.|[^"\\\n])*"|\'(?:\\.|[^\'\\\n])*\'|/\*', re.S)
ESC = {'n': 10, 't': 9, 'r': 13, '0': 0, 'a': 7, 'b': 8, 'f': 12, 'v': 11, '\\': 92, "'": 39, '"': 34, '?': 63, 'e': 27}

class Tok:
    __slots__ = ('k', 'v', 'line', 'col', 'end', 'hide', 'sp')
    def __init__(s, k, v, line, col, hide=frozenset(), sp=False):
        s.k, s.v, s.line, s.col, s.end, s.hide, s.sp = k, v, line, col, col + len(v), hide, sp
    def at(s, o, hide):
        """マクロ展開: 位置は使った場所 o のものにする"""
        t = Tok(s.k, s.v, o.line, o.col, hide, s.sp)
        t.end = o.end
        return t

def unescape(raw, tok):
    out, i = bytearray(), 0
    while i < len(raw):
        c = raw[i]
        if c != '\\':
            j = raw.find('\\', i)
            j = len(raw) if j < 0 else j
            out += raw[i:j].encode('utf-8', 'surrogateescape')
            i = j
            continue
        m = re.compile(r'\\(?:([0-7]{1,3})|x([0-9a-fA-F]+)|(.))', re.S).match(raw, i)
        if m.group(1): out.append(int(m.group(1), 8) & 255)
        elif m.group(2): out.append(int(m.group(2), 16) & 255)
        elif m.group(3) in ESC: out.append(ESC[m.group(3)])
        else: raise CError("'\\%s' という特殊文字はありません" % m.group(3), tok.line, tok.col,
                           '\\ そのものを書きたいときは \\\\ と2つ重ねます。')
        i = m.end()
    return bytes(out)

_lim = {'CHAR_BIT': '8', 'CHAR_MIN': '(-128)', 'CHAR_MAX': '127', 'SCHAR_MIN': '(-128)', 'SCHAR_MAX': '127', 'UCHAR_MAX': '255',
        'SHRT_MIN': '(-32768)', 'SHRT_MAX': '32767', 'USHRT_MAX': '65535', 'INT_MIN': '(-2147483647-1)',
        'INT_MAX': '2147483647', 'UINT_MAX': '4294967295U', 'LONG_MIN': '(-9223372036854775807L-1)',
        'LONG_MAX': '9223372036854775807L', 'ULONG_MAX': '18446744073709551615UL',
        'LLONG_MIN': '(-9223372036854775807LL-1)', 'LLONG_MAX': '9223372036854775807LL', 'ULLONG_MAX': '18446744073709551615ULL'}
_null = {'NULL': '((void*)0)'}
MACROS = {
    'stdio.h': dict(_null, EOF='(-1)', stdin='((FILE*)1)', stdout='((FILE*)2)', stderr='((FILE*)3)', BUFSIZ='8192',
                    SEEK_SET='0', SEEK_CUR='1', SEEK_END='2'),
    'stdlib.h': dict(_null, RAND_MAX='2147483647', EXIT_SUCCESS='0', EXIT_FAILURE='1'),
    'string.h': _null, 'stddef.h': _null, 'time.h': dict(_null, CLOCKS_PER_SEC='((clock_t)1000000)'),
    'stdbool.h': {'bool': '_Bool', 'true': '1', 'false': '0'}, 'limits.h': _lim,
    'float.h': {'FLT_MAX': '3.40282346638528859812e+38F', 'FLT_MIN': '1.17549435082228750797e-38F', 'FLT_EPSILON': '1.1920928955078125e-07F',
                'DBL_MAX': '1.7976931348623157e+308', 'DBL_MIN': '2.2250738585072014e-308', 'DBL_EPSILON': '2.220446049250313e-16',
                'DBL_DIG': '15', 'FLT_DIG': '6'},
    'math.h': {'M_PI': '3.14159265358979323846', 'M_E': '2.7182818284590452354', 'M_SQRT2': '1.41421356237309504880',
               'INFINITY': '(1e999F)', 'NAN': '(__nan)', 'HUGE_VAL': '(1e999)'},
    'stdint.h': {'%s%d_%s' % (p, b, m): str(v) + s for b in (8, 16, 32, 64) for p, m, v, s in (
        ('INT', 'MAX', 2 ** (b - 1) - 1, 'L' if b == 64 else ''), ('UINT', 'MAX', 2 ** b - 1, 'UL' if b == 64 else 'U' if b == 32 else ''))},
    'assert.h': {}, 'ctype.h': {}, 'stdarg.h': {}, 'unistd.h': {}, 'inttypes.h': {}}
for _b in (8, 16, 32, 64):
    MACROS['stdint.h']['INT%d_MIN' % _b] = '(-%d%s-1)' % (2 ** (_b - 1) - 1, 'L' if _b == 64 else '')
MACROS['stdint.h']['SIZE_MAX'] = '18446744073709551615UL'
MACROS['inttypes.h'] = dict(MACROS['stdint.h'], PRId64='"ld"', PRIu64='"lu"', PRId32='"d"', PRIu32='"u"', PRIx64='"lx"')

_szt = ('stddef.h', 'stdio.h', 'stdlib.h', 'string.h', 'time.h')
HTYPES = {'size_t': (ULONG, _szt), 'ptrdiff_t': (LONG, ('stddef.h',)), 'FILE': (FILET, ('stdio.h',)),
          'time_t': (LONG, ('time.h',)), 'clock_t': (LONG, ('time.h',)), 'va_list': (VALIST, ('stdarg.h', 'stdio.h')),
          'ssize_t': (LONG, ('stdio.h', 'unistd.h')), 'intptr_t': (LONG, ('stdint.h', 'inttypes.h')),
          'uintptr_t': (ULONG, ('stdint.h', 'inttypes.h'))}
for _n, _k in ((8, 'char'), (16, 'short'), (32, 'int'), (64, 'long')):
    HTYPES['int%d_t' % _n] = (B['schar' if _n == 8 else _k], ('stdint.h', 'inttypes.h'))
    HTYPES['uint%d_t' % _n] = (B['u' + _k], ('stdint.h', 'inttypes.h'))

# 標準ライブラリの関数の型。最初に使われたときに解析する
LIBSRC = {
 'stdio.h': '''int printf(const char*,...); int fprintf(FILE*,const char*,...); int sprintf(char*,const char*,...);
  int snprintf(char*,size_t,const char*,...); int scanf(const char*,...); int fscanf(FILE*,const char*,...);
  int sscanf(const char*,const char*,...); int vprintf(const char*,va_list); int vfprintf(FILE*,const char*,va_list);
  int vsprintf(char*,const char*,va_list); int vsnprintf(char*,size_t,const char*,va_list);
  int puts(const char*); int putchar(int); int getchar(void); char*fgets(char*,int,FILE*); int fputs(const char*,FILE*);
  int fgetc(FILE*); int getc(FILE*); int ungetc(int,FILE*); int fputc(int,FILE*); int putc(int,FILE*); FILE*fopen(const char*,const char*);
  int fclose(FILE*); int feof(FILE*); int ferror(FILE*); int fflush(FILE*); void rewind(FILE*); int fseek(FILE*,long,int);
  long ftell(FILE*); size_t fread(void*,size_t,size_t,FILE*); size_t fwrite(const void*,size_t,size_t,FILE*);
  void perror(const char*); int remove(const char*);''',
 'stdlib.h': '''void*malloc(size_t); void*calloc(size_t,size_t); void*realloc(void*,size_t); void free(void*); int rand(void);
  void srand(unsigned); void exit(int); void abort(void); int abs(int); long labs(long); long long llabs(long long); int atoi(const char*);
  long atol(const char*); double atof(const char*); long strtol(const char*,char**,int); unsigned long strtoul(const char*,char**,int);
  long long strtoll(const char*,char**,int); double strtod(const char*,char**); void qsort(void*,size_t,size_t,int(*)(const void*,const void*));
  void*bsearch(const void*,const void*,size_t,size_t,int(*)(const void*,const void*));''',
 'string.h': '''size_t strlen(const char*); char*strcpy(char*,const char*); char*strncpy(char*,const char*,size_t);
  char*strcat(char*,const char*); char*strncat(char*,const char*,size_t); int strcmp(const char*,const char*);
  int strncmp(const char*,const char*,size_t); char*strchr(const char*,int); char*strrchr(const char*,int);
  char*strstr(const char*,const char*); char*strtok(char*,const char*); char*strdup(const char*); size_t strspn(const char*,const char*);
  size_t strcspn(const char*,const char*); char*strpbrk(const char*,const char*); void*memcpy(void*,const void*,size_t); void*memmove(void*,const void*,size_t);
  void*memset(void*,int,size_t); int memcmp(const void*,const void*,size_t); void*memchr(const void*,int,size_t);''',
 'ctype.h': ' '.join('int %s(int);' % n for n in 'isalpha isdigit isalnum isspace isupper islower ispunct isprint isgraph iscntrl isxdigit isblank toupper tolower'.split()),
 'math.h': ' '.join('double %s(double); float %sf(float);' % (n, n) for n in
    'sqrt sin cos tan asin acos atan sinh cosh tanh exp exp2 log log10 log2 floor ceil round trunc fabs cbrt'.split()) +
    ' '.join('double %s(double,double); float %sf(float,float);' % (n, n) for n in 'pow atan2 fmod hypot fmax fmin'.split()) +
    ' long lround(double); int isnan(double); int isinf(double);',
 'time.h': 'time_t time(time_t*); clock_t clock(void); double difftime(time_t,time_t);',
 'unistd.h': 'unsigned sleep(unsigned); int usleep(unsigned);'}
LIBFN = {}
for _h, _s in LIBSRC.items():
    for _d in _s.split(';'):
        _m = re.search(r'(\w+)\(', _d)
        if _m: LIBFN[_m.group(1)] = (_h, ' '.join(_d.split()))

class Prep:
    """コメントの削除、#include や #define の処理をして、トークンの列を作る"""
    def __init__(s, src, macros, headers):
        s.macros, s.headers, s.out, s.buf = macros, headers, [], []
        s.slash = set()          # 「何か // コメント」となっている行
        s.lines = src.split('\n')
        def rep(m):
            g = m.group()
            if g[0] in '"\'': return g
            ln = src.count('\n', 0, m.start()) + 1
            if g == '/*':
                raise CError('コメント /* が */ で閉じられていません', ln, m.start() - src.rfind('\n', 0, m.start()) - 1)
            if g[1] == '/' and src[src.rfind('\n', 0, m.start()) + 1:m.start()].strip():
                s.slash.add(ln)
            return re.sub(r'[^\n]', ' ', g)
        code = COMMENT.sub(rep, src).split('\n')
        if code and code[0].startswith('#!'): code[0] = ''
        conds, i = [], 0         # conds: [今有効か, もう有効な枝があったか, 外側が有効か, 行]
        while i < len(code):
            ln, text = i + 1, code[i]
            i += 1
            while text.rstrip().endswith('\\') and i < len(code):
                text = text.rstrip()[:-1] + ' ' + code[i]
                i += 1
            if text.lstrip().startswith('#'):
                s.directive(text, ln, conds)
            elif not conds or conds[-1][0]:
                s.buf += s.lex(text, ln)
        if conds: raise CError('#if に対応する #endif がありません', conds[-1][3])
        s.flushbuf()

    def flushbuf(s):
        s.out += s.expand(s.buf)
        s.buf = []

    def lex(s, text, ln):
        r, i, sp = [], 0, False
        while i < len(text):
            m = TOK.match(text, i)
            if not m:
                c = text[i]
                n = unicodedata.normalize('NFKC', c)
                if c == '"': raise CError('文字列の終わりの " がありません', ln, i, '文字列は1行の中で "..." と閉じます。')
                if c == "'": raise CError("文字の終わりの ' がありません", ln, i)
                if c == '\u3000': raise CError('全角スペースが入っています', ln, i, '半角スペースに直してください。見えにくいので注意。', [(ln, i, i + 1, ' ')], i + 1)
                if c in '“”‘’': raise CError('引用符「%s」が全角です' % c, ln, i, '半角の " や \' に直してください。メモ帳やテキストエディットの自動変換が原因のこともあります。',
                                              s.zen(text, ln), i + 1)
                if n != c and n.isascii(): raise CError('全角文字「%s」が入っています' % c, ln, i, '半角の %s に直してください。日本語入力をオフにして打ちます。' % n, s.zen(text, ln), i + 1)
                if c == '\\': raise CError('ここに \\ は書けません', ln, i, None)
                if c == '@' or c == '$' or c == '`': raise CError('記号 %s は C では使えません' % c, ln, i)
                raise CError('文字「%s」はここでは使えません' % c, ln, i,
                             '変数名は半角の英数字と _ だけで付けます。文章は " " で囲みます。')
            k = m.lastgroup
            if k == 'ws': sp = True
            else:
                if k == 'num' and m.end() < len(text) and re.match(r'[A-Za-z_0-9.]', text[m.end()]):
                    raise CError('数の書き方が正しくありません', ln, i, '変数名を数字で始めることはできません。')
                r.append(Tok(k, m.group(), ln, i, sp=sp))
                sp = False
            i = m.end()
        return r

    def zen(s, text, ln):
        """" " の外にある全角文字を、まとめて半角にする"""
        new = ''.join(p if p[0] in '"\'' else unicodedata.normalize('NFKC', p.translate({0x201c: '"', 0x201d: '"', 0x2018: "'", 0x2019: "'"}))
                      for p in re.findall(r'"(?:\\.|[^"\\])*"|\'(?:\\.|[^\'\\])*\'|.', text))
        return [(ln, 0, len(text), new)]

    def directive(s, text, ln, conds):
        m = re.match(r'\s*#\s*(\w*)(.*)', text, re.S)
        name, rest = m.group(1), m.group(2)
        active = not conds or conds[-1][0]
        col = text.index('#')
        if name in ('if', 'ifdef', 'ifndef'):
            s.flushbuf()
            v = active and (s.ifexpr(rest, ln) if name == 'if' else (rest.strip() in s.macros) == (name == 'ifdef'))
            conds.append([bool(v), bool(v), active, ln])
        elif name in ('elif', 'else', 'endif'):
            if not conds: raise CError('#%s に対応する #if がありません' % name, ln, col)
            s.flushbuf()
            c = conds[-1]
            if name == 'endif': conds.pop()
            else:
                c[0] = c[2] and not c[1] and (name == 'else' or bool(s.ifexpr(rest, ln)))
                c[1] = c[1] or c[0]
        elif not active: return
        elif name == 'include':
            m = re.match(r'\s*<([\w./]+)>\s*;?\s*$', rest)
            if not m:
                if '"' in rest:
                    raise CError('自作ファイルの #include には対応していません', ln, col, 'pycc.py は 1 つのファイルで完結するプログラム用です。')
                raise CError('#include の書き方が正しくありません', ln, col, '例: #include <stdio.h>')
            h = m.group(1)
            if h not in MACROS:
                near = closest(h, MACROS)
                raise CError('<%s> というヘッダはありません' % h, ln, col,
                             '<%s> のことですか?' % near if near else '使えるもの: ' + ' '.join(sorted(MACROS)),
                             [(ln, 0, len(text), '#include <%s>' % near)] if near else None)
            s.flushbuf()
            s.headers.add(h)
            for n, v in MACROS[h].items():
                s.macros[n] = (None, s.lex(v, ln))
        elif name == 'define':
            s.flushbuf()
            m = re.match(r'\s*([A-Za-z_]\w*)(\(([^)]*)\))?(.*)', rest, re.S)
            if not m: raise CError('#define の書き方が正しくありません', ln, col, '例: #define SIZE 10')
            body = s.lex(m.group(4), ln)
            params = None if m.group(2) is None else [p.strip() for p in m.group(3).split(',') if p.strip()]
            if params is None and body and body[0].v == '=':
                raise CError('#define に = は要りません', ln, col, None, [(ln, 0, len(text), '#define %s %s' % (m.group(1), m.group(4).strip(' =;')))])
            s.macros[m.group(1)] = (params, body)
        elif name == 'undef':
            s.flushbuf()
            s.macros.pop(rest.strip(), None)
        elif name == 'error': raise CError('#error ' + rest.strip(), ln, col)
        elif name in ('pragma', ''): pass
        else:
            raise CError('#%s という命令はありません' % name, ln, col,
                         'C のコメントは # ではなく // です。', [(ln, col, col + 1, '//')])

    def ifexpr(s, rest, ln):
        rest = re.sub(r'defined\s*(?:\(\s*(\w+)\s*\)|(\w+))', lambda m: '1' if (m.group(1) or m.group(2)) in s.macros else '0', rest)
        py = []
        for t in s.expand(s.lex(rest, ln)):
            if t.k == 'num': py.append(str(int(t.v.rstrip('uUlL'), 0)))
            elif t.k == 'id': py.append('0')
            elif t.k == 'op': py.append({'&&': ' and ', '||': ' or ', '!': ' not ', '/': '//'}.get(t.v, t.v))
        try: return eval(''.join(py), {'__builtins__': {}})
        except Exception: raise CError('#if の条件が正しくありません', ln)

    def expand(s, toks):
        out, st = [], list(reversed(toks))
        while st:
            t = st.pop()
            mac = s.macros.get(t.v) if t.k == 'id' and t.v not in t.hide else None
            if t.k == 'id' and t.v == '__LINE__': t = Tok('num', str(t.line), t.line, t.col)
            if mac is None:
                out.append(t)
                continue
            params, body = mac
            hide = t.hide | {t.v}
            if params is None:
                st += [b.at(t, hide) for b in reversed(body)]
                continue
            if not st or st[-1].v != '(':
                out.append(t)
                continue
            st.pop()
            args, depth = [[]], 0
            while True:
                if not st: raise CError('マクロ %s の ) がありません' % t.v, t.line, t.col)
                a = st.pop()
                if a.v == ')' and depth == 0 and a.k == 'op': break
                if a.k == 'op' and a.v in '([{': depth += 1
                if a.k == 'op' and a.v in ')]}': depth -= 1
                if a.v == ',' and a.k == 'op' and depth == 0 and not (params[-1:] == ['...'] and len(args) == len(params)): args.append([])
                else: args[-1].append(a)
            if not params and args == [[]]: args = []
            if params[-1:] == ['...'] and len(args) == len(params) - 1: args.append([])
            if len(args) != len(params):
                raise CError('マクロ %s の引数は %d 個ですが、%d 個渡されています' % (t.v, len(params), len(args)), t.line, t.col)
            amap = {('__VA_ARGS__' if p == '...' else p): a for p, a in zip(params, args)}
            res, i = [], 0
            while i < len(body):
                b = body[i]
                if b.v == '#' and i + 1 < len(body) and body[i + 1].v in amap:
                    txt = ''.join((' ' if x.sp and j else '') + x.v for j, x in enumerate(amap[body[i + 1].v]))
                    res.append(Tok('str', '"' + txt.replace('\\', '\\\\').replace('"', '\\"') + '"', t.line, t.col))
                    i += 2
                elif b.v == '##' and res and i + 1 < len(body):
                    n = amap.get(body[i + 1].v, [body[i + 1]])
                    if n:
                        res[-1:] = s.lex(res[-1].v + n[0].v, t.line) + list(n[1:])
                    i += 2
                elif b.k == 'id' and b.v in amap:
                    pre = i + 1 < len(body) and body[i + 1].v == '##'
                    res += amap[b.v] if pre else s.expand(amap[b.v])
                    i += 1
                else:
                    res.append(b)
                    i += 1
            st += [b.at(t, hide | b.hide) for b in reversed(res)]
        return out

def closest(name, names):
    import difflib
    for n in names:                       # itn -> int のような、文字の入れ替わり
        if n != name and sorted(n) == sorted(name): return n
    r = difflib.get_close_matches(name, list(names), 1, 0.7)
    return r[0] if r else None

# ============================================================ 4. 構文解析と型検査
class N:
    """構文木の節。op: 種類, ty: 型, a/b/c: 子, v: 付加情報"""
    __slots__ = ('op', 'ty', 'a', 'b', 'c', 'v', 'tok', 'paren')
    def __init__(s, op, ty=None, a=None, b=None, c=None, v=None, tok=None):
        s.op, s.ty, s.a, s.b, s.c, s.v, s.tok, s.paren = op, ty, a, b, c, v, tok, False

class Sym:
    def __init__(s, kind, name, ty, glob=False):
        s.kind, s.name, s.ty, s.glob = kind, name, ty, glob
        s.py = s.val = s.off = None
        s.fn, s.line, s.last = None, 0, 10 ** 9      # last: 使える範囲の最後の行
        s.taken = s.defined = s.falls = s.extern = s.lib = False

TYPEKW = set('void char short int long float double signed unsigned struct union enum const volatile static extern register inline typedef _Bool auto restrict __restrict _Noreturn'.split())
KEYWORDS = TYPEKW | set('if else while do for switch case default break continue return goto sizeof'.split())
PYHINT = {
    'print': 'C では printf("...\\n"); を使います (改行 \\n も自分で書きます)。', 'input': 'C では scanf("%d", &x); や fgets(...) で入力します。',
    'len': '文字列の長さは strlen(s)、配列の要素数は sizeof(a) / sizeof(a[0]) で求めます。',
    'range': 'C の繰り返しは for (int i = 0; i < 10; i++) { ... } と書きます。',
    'True': 'C では true (または 1) と書きます。true には #include <stdbool.h> が必要です。',
    'False': 'C では false (または 0) と書きます。false には #include <stdbool.h> が必要です。', 'None': 'C では NULL と書きます。',
    'elif': 'C では else if と書きます。', 'and': 'C では && と書きます。', 'or': 'C では || と書きます。', 'not': 'C では ! と書きます。',
    'def': 'C の関数は int add(int a, int b) { ... } のように、戻り値の型から書きます。', 'pass': 'C では空の { } を書きます。',
    'import': 'C では #include <stdio.h> のように書きます。', 'from': 'C では #include <stdio.h> のように書きます。',
    'str': 'C の文字列は char の配列です。例: char s[] = "abc";  数を文字列にするには sprintf を使います。',
    'in': 'C に in はありません。for で 1 つずつ調べます。', 'is': 'C では == で比べます。', 'lambda': 'C に lambda はありません。関数を書きます。',
    'try': 'C に try はありません。if で確かめます。', 'class': 'C に class はありません。struct を使います。', 'string': 'C に string 型はありません。例: char s[] = "abc";',
    'append': 'C の配列は長さが変わりません。', 'global': 'C では何も書かなくてもグローバル変数を変更できます。', 'del': 'malloc したメモリは free(p); で返します。',
    'gets': 'gets は危険なので C から削除されました。fgets(s, sizeof(s), stdin) を使います。'}
PREC = {'||': 1, '&&': 2, '|': 3, '^': 4, '&': 5, '==': 6, '!=': 6, '<': 7, '>': 7, '<=': 7, '>=': 7, '<<': 8, '>>': 8, '+': 9, '-': 9, '*': 10, '/': 10, '%': 10}
ASSIGN = ('=', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '<<=', '>>=')
PYFIX = {'and': '&&', 'or': '||', 'not': '!', 'elif': 'else if', 'None': 'NULL', 'True': 'true', 'False': 'false', 'is': '=='}
COUNTER = [0]
def uid(p):
    COUNTER[0] += 1
    return '%s%d' % (p, COUNTER[0])

def num(v, ty=INT, tok=None):
    return N('num', ty, v=v, tok=tok)

def falls(n):
    """この文を実行したあと、次の文へ進む可能性があるか"""
    if n is None: return True
    if n.op in ('return', 'break', 'continue'): return False
    if n.op == 'block': return all(falls(x) for x in n.v)
    if n.op == 'if': return n.c is None or falls(n.b) or falls(n.c)
    if n.op in ('while', 'do', 'for'):
        if n.op == 'do' and not falls(n.b) and not hasbreak(n.b): return False
        return not (n.a is None or n.a.op == 'num' and n.a.v) or hasbreak(n.b)
    if n.op == 'switch':
        return not any(x.op == 'case' and x.v is None for x in n.b.v) or hasbreak(n.b) or not n.b.v or falls(n.b.v[-1])
    if n.op == 'expr' and n.a.op == 'call' and n.a.a.op == 'var' and n.a.a.v.name in ('exit', 'abort'): return False
    return True

def hasbreak(n):
    if n is None: return False
    if n.op == 'break': return True
    if n.op == 'block': return any(map(hasbreak, n.v))
    return n.op == 'if' and (hasbreak(n.b) or hasbreak(n.c))

class Parser:
    def __init__(s, toks, lines, scopes, tags, headers, slash=(), repl=False):
        last = toks[-1] if toks else Tok('op', '', 1, 0)
        s.eof = Tok('eof', '', last.line, last.end)
        s.toks, s.lines, s.scopes, s.tags, s.headers, s.slash, s.repl = toks, lines, scopes, tags, headers, slash, repl
        s.p, s.warns, s.top, s.funcs, s.syms = 0, [], [], [], []
        s.fn, s.loops, s.switches, s.blocks, s.quiet = None, 0, [], [], 0
        s.result = None
        s.later = s.prescan()
        s.script = repl or 'main' not in s.later

    # ---- 道具
    def prescan(s):
        """ファイルの一番外側で定義されている関数の名前を先に集める"""
        r, d = set(), 0
        for i, t in enumerate(s.toks):
            if t.k == 'op':
                if t.v in '{(': d += 1
                elif t.v in '})': d -= 1
            elif d == 0 and t.k == 'id' and i + 1 < len(s.toks) and s.toks[i + 1].v == '(' and i and (
                    s.toks[i - 1].k == 'id' or s.toks[i - 1].v == '*'):
                r.add(t.v)
        return r

    @property
    def t(s): return s.toks[s.p] if s.p < len(s.toks) else s.eof
    def peek(s, n=1): return s.toks[s.p + n] if s.p + n < len(s.toks) else s.eof
    def next(s):
        t = s.t
        s.p += 1
        return t
    def isop(s, v): return s.t.v == v and s.t.k in ('op', 'id')
    def accept(s, v):
        if s.isop(v):
            s.p += 1
            return True
        return False
    def err(s, msg, tok=None, hint=None, fix=None):
        tok = tok or s.t
        raise CError(msg, tok.line, tok.col, hint, fix, tok.end)
    def warn(s, msg, tok, hint=None, fix=None):
        if not s.quiet: s.warns.append((msg, tok.line, tok.col, hint, fix, tok.end))
    def src(s, line): return s.lines[line - 1] if 1 <= line <= len(s.lines) else ''
    def fx(s, tok, new):
        """tok を new に書きかえる直し方 (マクロの中など、ソースと合わないときは None)"""
        if s.src(tok.line)[tok.col:tok.end] == tok.v: return [(tok.line, tok.col, tok.end, new)]
    def fxline(s, tok, pat, new):
        """tok のある行を正規表現で書きかえる直し方"""
        src = s.src(tok.line)
        out, n = re.subn(pat, new, src, count=1)
        if n: return [(tok.line, 0, len(src), out)]

    def expect(s, v, what=''):
        if s.accept(v): return s.toks[s.p - 1]
        t, prev = s.t, s.toks[s.p - 1] if s.p else s.t
        hint = PYHINT.get(t.v) if t.k == 'id' else None
        if t.k == 'id' and t.v in ('and', 'or', 'not', 'in', 'is', 'elif') and hint:
            s.err('C に %s はありません' % t.v, t, hint, s.fx(t, PYFIX[t.v]) if t.v in PYFIX else None)
        if v == ';':
            if t.v == ':': s.err('ここに : は書けません', t, 'C ではコロンと字下げの代わりに { } で囲みます。', s.fx(t, ' {'))
            if prev.line in s.slash and t.line != prev.line:
                hint = 'C の // は割り算ではなくコメントです。整数どうしなら / だけで Python の // のような割り算になります。'
            elif t.v == '(' and prev.k == 'id': hint = '関数の呼び出しでしたか? 型の名前の書きまちがいかもしれません。'
            elif t.v == '}' or t.line != prev.line or t.k == 'eof': hint = 'C では文の終わりに必ず ; を付けます。'
            fix = [(prev.line, prev.end, prev.end, ';')]
            if prev.line in s.slash and t.line != prev.line:
                k = s.src(prev.line).find('//', prev.end)
                m = re.match(r'//\s*(?:\d+|[\w()]+\s*(?=;))\s*(;?)', s.src(prev.line)[k:])
                if m: fix = [(prev.line, k, k + m.end(), m.group()[1:].rstrip(';') + ';')]
            raise CError('; (セミコロン) がありません', prev.line, prev.end, hint, fix)
        if v == '(' and prev.v in ('if', 'while', 'for', 'switch'):
            s.err('%s のあとに ( がありません' % prev.v, t, 'C では条件を必ず ( ) で囲みます。例: %s' % (
                'for (int i = 0; i < 10; i++)' if prev.v == 'for' else prev.v + ' (x > 0)'),
                None if prev.v == 'for' else s.fxline(t, r'\b%s\s+(.*?)\s*(:|\{|$)' % prev.v, lambda m: '%s (%s) {' % (prev.v, m.group(1))))
        names = {')': '閉じカッコ )', ']': '閉じカッコ ]', '}': '閉じカッコ }'}
        if t.line != prev.line or t.k == 'eof':
            raise CError('%s がありません' % names.get(v, v), prev.line, prev.end, hint, [(prev.line, prev.end, prev.end, v)] if v in ')]' else None)
        if v in ')]' and t.v in (';', '{') and t.k == 'op':
            raise CError('%s がありません' % names[v], prev.line, prev.end, hint or '開きカッコと閉じカッコの数をそろえます。', [(prev.line, prev.end, prev.end, v)])
        s.err('%s が必要ですが「%s」があります%s' % (names.get(v, v), t.v, what), t, hint)

    def find(s, name):
        for sc in reversed(s.scopes):
            if name in sc: return sc[name]
    def popscope(s):
        for y in s.scopes.pop().values(): y.last = s.toks[s.p - 1].line

    def declare(s, sym, tok):
        sc = s.scopes[-1]
        old = sc.get(sym.name)
        if old and not s.repl:
            s.err('%s はすでに宣言されています' % sym.name, tok, '2 回目からは型を書かずに %s = ...; とします。' % sym.name if sym.kind == 'var' else None)
        sc[sym.name] = sym
        return sym

    def istype(s, t=None):
        t = t or s.t
        if t.k != 'id': return False
        if t.v in TYPEKW: return True
        sym = s.find(t.v)
        if sym: return sym.kind == 'typedef'
        h = HTYPES.get(t.v)
        return bool(h and s.headers & set(h[1]))

    # ---- 型と宣言
    def declspec(s):
        ty, st, cnt, const = None, None, {}, False
        start = s.t
        while s.t.k == 'id':
            t = s.t
            if t.v in ('const', 'volatile', 'register', 'inline', 'auto', 'restrict', '_Noreturn'):
                const = const or t.v == 'const'
                s.p += 1
            elif t.v in ('static', 'extern', 'typedef'):
                st = t.v
                s.p += 1
            elif t.v in ('struct', 'union'): ty = s.structspec()
            elif t.v == 'enum': ty = s.enumspec()
            elif t.v in TYPEKW:
                cnt[t.v] = cnt.get(t.v, 0) + 1
                s.p += 1
            elif ty is None and not cnt and s.istype(t):
                sym = s.find(t.v)
                ty = sym.ty if sym else HTYPES[t.v][0]
                s.p += 1
            else: break
        if ty is None:
            c = lambda n: cnt.get(n, 0)
            u = 'u' if c('unsigned') else ''
            if c('void'): ty = VOID
            elif c('_Bool'): ty = B['bool']
            elif c('float'): ty = FLOAT
            elif c('double'): ty = DOUBLE
            elif c('char'): ty = B['uchar' if u else 'schar' if c('signed') else 'char']
            elif c('short'): ty = B[u + 'short']
            elif c('long') > 1: ty = B[u + 'llong']
            elif c('long'): ty = B[u + 'long']
            elif cnt: ty = B[u + 'int']
            else: s.err('型の名前が必要です', start, '例: int, double, char')
        elif cnt: s.err('型の書き方が正しくありません', start)
        return (q(ty) if const else ty), st

    def structspec(s):
        kw = s.next()
        tag, sd = None, None
        if s.t.k == 'id': tag = s.next().v
        if s.isop('{'):
            cur = s.tags[-1].get(tag) if tag else None
            if cur and cur[1].sd.members is not None and not s.repl: s.err('%s %s は 2 回定義されています' % (kw.v, tag), kw)
            if cur and cur[0] == kw.v and cur[1].sd.members is None: ty = cur[1]
            else:
                ty = T('struct', sd=SD(tag, kw.v == 'union'))
                if tag: s.tags[-1][tag] = (kw.v, ty)
            s.p += 1
            mem, off, align, size = [], 0, 1, 0
            while not s.accept('}'):
                if s.t.k == 'eof': s.err('%s の } がありません' % kw.v, kw)
                if not s.istype(): s.err('メンバーの型が必要です', None, '例: int x;')
                base, _ = s.declspec()
                if s.isop(';') and base.k == 'struct': ds = [(None, base)]
                else:
                    ds = []
                    while True:
                        nt, mt = s.declarator(base)
                        if not nt: s.err('メンバーの名前が必要です')
                        if s.isop(':'): s.err('ビットフィールドには対応していません')
                        if s.isop('='): s.err('struct の定義の中で初期値は書けません', None, '変数を作るときに struct P p = {1, 2}; のように書きます。')
                        ds.append((nt, mt))
                        if not s.accept(','): break
                s.expect(';')
                for nt, mt in ds:
                    if mt.k == 'struct' and mt.sd.members is None:
                        s.err('まだ中身が決まっていない型 %s です' % mt, nt, '自分自身を指すときはポインタ * にします。')
                    if mt.k in ('void', 'func'): s.err('メンバーを %s 型にはできません' % mt, nt)
                    a = al(mt)
                    align = max(align, a)
                    if kw.v == 'union': o = 0
                    else:
                        o = (off + a - 1) // a * a
                        off = o + sz(mt)
                    size = max(size, o + sz(mt))
                    if nt and any(n == nt.v for n, _, _ in mem): s.err('メンバー %s が重複しています' % nt.v, nt)
                    mem.append((nt.v if nt else None, mt, o))
            sd = ty.sd
            sd.members, sd.align, sd.size = mem, align, (size + align - 1) // align * align
            return ty
        if not tag: s.err('%s の名前か { が必要です' % kw.v)
        for sc in reversed(s.tags):
            if tag in sc:
                if sc[tag][0] != kw.v: s.err('%s は %s ではありません' % (tag, kw.v), kw)
                return sc[tag][1]
        ty = T('struct', sd=SD(tag, kw.v == 'union'))
        s.tags[-1][tag] = (kw.v, ty)
        return ty

    def enumspec(s):
        kw = s.next()
        tag = s.next().v if s.t.k == 'id' else None
        if s.accept('{'):
            v = 0
            while not s.accept('}'):
                if s.t.k != 'id': s.err('enum の中には名前を書きます')
                t = s.next()
                if s.accept('='): v = s.constint(s.cond())
                sym = Sym('enum', t.v, INT)
                sym.val = v
                s.declare(sym, t)
                v += 1
                if not s.accept(',') and not s.isop('}'): s.err(', か } が必要です')
            if tag: s.tags[-1][tag] = ('enum', INT)
        elif not any(tag in sc for sc in s.tags): s.err('enum %s は定義されていません' % tag, kw)
        return INT

    def constint(s, n):
        if n.op != 'num' or not isint(n.ty): s.err('ここには決まった整数 (定数) が必要です', n.tok)
        return n.v

    def declarator(s, base):
        """戻り値: (名前のトークン or None, 型)"""
        while s.accept('*'):
            base = ptr(base)
            while s.t.v in ('const', 'volatile', 'restrict', '__restrict'):
                if s.next().v == 'const': base.const = True
        if s.isop('(') and (s.peek().v in ('*', '(') or s.peek().k == 'id' and not s.istype(s.peek())):
            start, d = s.p + 1, 0
            while True:
                if s.t.k == 'eof': s.err(') がありません')
                if s.t.v == '(': d += 1
                if s.t.v == ')':
                    d -= 1
                    if d == 0: break
                s.p += 1
            s.p += 1
            ty = s.suffix(base)
            end, s.p = s.p, start
            r = s.declarator(ty)
            s.expect(')')
            s.p = end
            return r
        name = None
        if s.t.k == 'id' and s.t.v not in KEYWORDS: name = s.next()
        elif s.t.k == 'id' and s.t.v not in TYPEKW: s.err('%s は C の予約語なので名前に使えません' % s.t.v)
        return name, s.suffix(base)

    def suffix(s, base, first=True):
        if s.isop('['):
            o = s.next()
            if s.accept(']'): n = None
            elif s.quiet and first:      # 引数の int a[n] は int *a と同じなので n は読み飛ばす
                d = 1
                while d:
                    if s.t.k == 'eof': s.err('] がありません', o)
                    d += {'[': 1, ']': -1}.get(s.next().v, 0)
                n = None
            else:
                n = s.rv(s.cond())
                s.expect(']')
            sub = s.suffix(base, False)
            if sub.k in ('void', 'func'): s.err('%s の配列は作れません' % sub, o)
            if sub.k == 'array' and (sub.n is None):
                s.err('2 次元目以降の要素数は定数でなければなりません', o, '#define N 10 のように決めて int a[N][N]; とします。')
            if sub.k == 'struct' and sub.sd.members is None: s.err('%s の中身がまだ定義されていません' % sub, o)
            if n is None: return arr(sub, None)
            if not isint(n.ty): s.err('配列の要素数は整数でなければなりません', o)
            if n.op == 'num':
                if n.v < 0 or n.v == 0 and not s.repl: s.err('配列の要素数が %d になっています' % n.v, o, '1 以上にしてください。')
                return arr(sub, n.v)
            if s.fn is None and not (s.script and not s.repl and len(s.scopes) > 1):
                s.err('%s配列の要素数は定数でなければなりません' % ('対話モードで直接作る' if s.repl else '関数の外の'), o, '#define N 10 のように決めて使います。')
            r = arr(sub, None)
            r.vla = n
            return r
        if s.isop('('):
            s.p += 1
            params, names, va = [], [], False
            s.quiet += 1
            s.scopes.append({})
            s.tags.append({})
            f = T('func', base)
            if s.isop('void') and s.peek().v == ')': s.p += 1
            elif s.isop(')'): f.noproto = True
            else:
                while True:
                    if s.accept('...'):
                        va = True
                        break
                    if not s.istype():
                        h = HTYPES.get(s.t.v)
                        s.err('引数の型が必要です', None, '例: int add(int a, int b)' if not h else '%s には #include <%s> が必要です。' % (s.t.v, h[1][0]))
                    b, _ = s.declspec()
                    nt, pt = s.declarator(b)
                    if pt.k == 'array': pt = ptr(pt.base)
                    elif pt.k == 'func': pt = ptr(pt)
                    elif pt.k == 'void': s.err('引数を void 型にはできません', nt)
                    params.append(pt)
                    names.append(nt)
                    if not s.accept(','): break
            s.scopes.pop()
            s.tags.pop()
            s.quiet -= 1
            s.expect(')')
            f.params, f.vararg, f.vn = params, va, names
            if base.k in ('array', 'func'): s.err('関数は配列を返せません', None, 'ポインタを返すか、書き込み先の配列を引数で受け取ります。')
            return f
        return base

    def typename(s):
        ty, _ = s.declspec()
        nt, ty = s.declarator(ty)
        if nt: s.err('ここには型だけを書きます', nt)
        return ty

    def declaration(s):
        """変数や関数の宣言。初期化の文のリストを返す"""
        glob = s.fn is None and len(s.scopes) == 1
        start = s.t
        base, st = s.declspec()
        out = []
        if s.accept(';'): return out
        while True:
            nt, ty = s.declarator(base)
            if not nt:
                if s.t.k == 'id': s.err('ここに %s は書けません' % s.t.v)
                s.err('変数や関数の名前が必要です')
            if nt.v in ('print', 'input', 'len') and s.isop('('): pass
            if st == 'typedef':
                s.declare(Sym('typedef', nt.v, ty), nt)
            elif ty.k == 'func':
                sym = s.scopes[0].get(nt.v)
                if sym and sym.kind != 'func': sym = s.err('%s は関数以外の名前として使われています' % nt.v, nt) if not s.repl else None
                if sym and not same(sym.ty, ty):
                    if not s.repl: s.err('関数 %s の型が前の宣言と違います' % nt.v, nt, '前の宣言は %s でした。' % sym.ty)
                    sym = None
                if not sym:
                    sym = Sym('func', nt.v, ty, True)
                    sym.py = 'f_' + nt.v
                    s.scopes[0][nt.v] = sym
                if sym.ty.noproto: sym.ty = ty
                if s.isop('{'):
                    if not glob: s.err('関数の中に関数は書けません', nt, '前の関数の } が足りないのかもしれません。')
                    if sym.defined and not s.repl: s.err('関数 %s は 2 回定義されています' % nt.v, nt)
                    if nt.v == 'main' and ty.base.k != 'int': s.warn('main の戻り値は int にします', nt, 'int main(void) と書きます。')
                    s.function(sym, ty, nt)
                    return out
            else:
                if ty.k == 'void': s.err('変数を void 型にはできません', nt)
                if ty.k == 'struct' and ty.sd.members is None and st != 'extern':
                    s.err('%s は定義されていません' % ty, start, '先に struct %s { ... }; を書きます。' % ty.sd.tag)
                old = s.scopes[-1].get(nt.v) if glob else None
                if old and old.kind == 'var' and not s.repl and same(old.ty, ty) and (not s.isop('=') or not old.defined): sym = old
                else:
                    sym = Sym('var', nt.v, ty, glob or st == 'static')
                    sym.fn, sym.line = s.fn.v.py if s.fn else '_top', nt.line
                    sym.py = '%s_%s' % (nt.v, uid(''))
                    s.declare(sym, nt)
                    s.syms.append(sym)
                items = None
                if s.accept('='):
                    sym.defined = True
                    if ty.vla: s.err('要素数が変数の配列には、初期値を書けません', nt, '要素数を #define で定数にするか、あとから for で代入します。')
                    items, nty = s.initializer(ty, nt)
                    sym.ty = ty = nty
                    if sym.glob and not (s.script and glob):
                        for _, _, e in items:
                            if not s.isconst(e):
                                s.err('%sの初期値は、定数でなければなりません' % ('static 変数' if s.fn else '関数の外の変数'), e.tok or nt, '値は main の中で代入します。')
                elif ty.k == 'array' and ty.n is None and not ty.vla and st != 'extern':
                    s.err('配列の要素数がありません', nt, '例: int a[10];')
                elif ty.const and not sym.glob: s.warn('const 変数 %s に初期値がありません' % nt.v, nt)
                d = N('decl', ty, v=(sym, items), tok=nt)
                if sym.glob:
                    if items is not None: s.top.append(d)
                else: out.append(d)
            if not s.accept(','): break
        if s.isop('{') and ty.k != 'func': s.err('ここに { は書けません', None, '関数なら %s(void) のように ( ) が必要です。' % nt.v)
        s.expect(';')
        return out

    def isconst(s, n):
        if n.op in ('num', 'str', 'fnaddr', 'sym'): return True
        if n.op in ('cast', 'neg', 'bitnot'): return s.isconst(n.a)
        if n.op in ('ptradd', 'bin'): return s.isconst(n.a) and s.isconst(n.b)
        if n.op in ('addr', 'decay'):
            x = n.a
            while x.op in ('member', 'idx'):
                if x.op == 'idx' and not s.isconst(x.b): return False
                x = x.a
            return x.op == 'str' or x.op == 'var' and x.v.glob
        return False

    def initializer(s, ty, tok):
        out = []
        if isagg(ty):
            if ty.k == 'array' and not s.isop('{') and not (ischar(ty.base) and s.t.k == 'str'):
                s.err('配列の初期値は { } で書きます', None, '例: int a[3] = {1, 2, 3};' if not s.isop('[') else 'Python の [1, 2, 3] は、C では {1, 2, 3} です。')
            n = s.init(ty, 0, out)
            if ty.k == 'array' and ty.n is None:
                ty = copy.copy(ty)
                ty.n = n
        else: s.init(ty, 0, out)
        return out, ty

    def init(s, ty, off, out):
        if ty.k == 'array' and ty.n is None and off: s.err('要素数のない配列 [] のメンバーに初期値は書けません', None, 'メンバーの配列には int a[3]; のように要素数を書きます。')
        if ty.k == 'array':
            if ischar(ty.base) and (s.t.k == 'str' or s.isop('{') and s.peek().k == 'str' and s.peek(2).v in ('}', ',')):
                br = s.accept('{')
                n = s.primary()
                if br:
                    s.accept(',')
                    s.expect('}')
                if ty.n is not None and len(n.v) > ty.n:
                    s.warn('文字列 (%d バイト) が配列 (%d バイト) より長いので、はみ出した分は捨てられます' % (len(n.v), ty.n), n.tok)
                size = ty.n if ty.n is not None else len(n.v) + 1
                n.v = (n.v + b'\0')[:size]
                out.append((off, ty, n))
                return size
            br, idx, mx, es = s.accept('{'), 0, 0, sz(ty.base)
            while br and not s.isop('}') or not br and (ty.n is None or idx < ty.n) and not s.isop('}'):
                if br and s.accept('['):
                    idx = s.constint(s.cond())
                    s.expect(']')
                    s.expect('=')
                if ty.n is not None and not 0 <= idx < ty.n:
                    s.err('初期値が多すぎます (配列の要素数は %d)' % ty.n)
                s.init(ty.base, off + idx * es, out)
                idx += 1
                mx = max(mx, idx)
                if br:
                    if not s.accept(','): break
                elif s.isop(',') and idx != ty.n and s.peek().v != '}': s.p += 1
                else: break
            if br: s.expect('}')
            return mx
        if ty.k == 'struct':
            br = s.accept('{')
            if not br:
                save = s.p
                e = s.assign()
                if e.ty.k == 'struct' and e.ty.sd is ty.sd:
                    out.append((off, ty, e))
                    return
                s.p = save
                if save and s.toks[save - 1].v == '=': s.err('%s の初期値は { } で書きます' % ty, None, '例: = {1, 2};')
            mem = [m for m in ty.sd.members]
            i = 0
            while br and not s.isop('}') or not br and i < len(mem):
                if br and s.accept('.'):
                    t = s.next()
                    r = ty.sd.find(t.v)
                    if not r: s.err('%s に %s というメンバーはありません' % (ty, t.v), t)
                    s.expect('=')
                    i = next((j for j, m in enumerate(mem) if m[0] == t.v), i)
                    s.init(r[0], off + r[1], out)
                else:
                    if i >= len(mem): s.err('初期値が多すぎます (%s のメンバーは %d 個)' % (ty, len(mem)))
                    s.init(mem[i][1], off + mem[i][2], out)
                i = len(mem) if ty.sd.union else i + 1
                if br:
                    if not s.accept(','): break
                elif s.isop(',') and i < len(mem) and s.peek().v != '}': s.p += 1
                else: break
            if br: s.expect('}')
            return
        br = s.accept('{')
        t = s.t
        e = s.coerce(s.assign(), ty, t, '初期値')
        if br:
            s.accept(',')
            s.expect('}')
        out.append((off, ty, e))

    def function(s, sym, ty, nt):
        sym.defined = True
        sym.ty = ty
        f = N('func', ty, v=sym, tok=nt)
        s.scopes.append({})
        s.tags.append({})
        params = []
        for pn, pt in zip(ty.vn, ty.params):
            if not pn: s.err('引数の名前がありません', nt)
            p = Sym('var', pn.v, pt)
            p.py = '%s_%s' % (pn.v, uid(''))
            s.declare(p, pn)
            params.append(p)
        s.fn = f
        f.a = params
        f.b = s.block(False)
        s.fn = None
        s.popscope()
        s.tags.pop()
        if ty.base.k != 'void' and sym.name != 'main' and falls(f.b):
            sym.falls = True
            s.warn('関数 %s には return しないまま終わる道すじがあります' % sym.name, nt, 'この関数は %s を返す約束です。' % ty.base)
        s.funcs.append(f)

    # ---- 文
    def block(s, scope=True, switch=False):
        o = s.expect('{')
        if scope:
            s.scopes.append({})
            s.tags.append({})
        r, vla = [], False
        s.blocks.append(switch)
        while not s.accept('}'):
            if s.t.k == 'eof':
                raise CError('この { に対応する } がありません', o.line, o.col, '{ と } の数が合っているか確かめましょう。')
            x = s.stmt()
            vla = vla or x.op == 'decls' and any(d.ty.vla for d in x.v)
            r.append(x)
        s.blocks.pop()
        if scope:
            s.popscope()
            s.tags.pop()
        return N('block', v=r, a=vla, tok=o)

    def isdecl(s):
        return s.istype() and not (s.peek().v in ('(', '.') and s.t.v not in TYPEKW)

    def body(s, kw):
        """if や while の中身"""
        if s.isop(';') and s.peek().v == '{':
            s.warn('%s (...) のすぐあとに ; があります' % kw, s.t, 'この ; で %s の中身が空になり、次の { } は関係なく実行されます。; を消しましょう。' % kw, s.fx(s.t, ''))
        if s.isop(':'): s.err('ここに : は書けません', None, 'C ではコロンと字下げの代わりに { } で囲みます。最後の } も忘れずに。', s.fx(s.t, ' {'))
        if s.isdecl(): s.err('ここで変数を宣言するには { } で囲みます')
        s.blocks.append(False)
        r = s.stmt()
        s.blocks.pop()
        return r

    def condexpr(s):
        s.expect('(')
        t = s.t
        e = s.expr()
        if e.op == 'assign' and not e.paren:
            s.warn('条件の中で = (代入) を使っています', e.tok, '等しいか比べるときは == です。', s.fx(e.tok, '=='))
        s.expect(')')
        return s.truth(e)

    def truth(s, e):
        e = s.rv(e)
        if e.ty.k in ('void', 'struct', 'valist'): s.err('%s 型の値は条件に使えません' % e.ty, e.tok)
        return e

    def stmt(s):
        t = s.t
        v = t.v if t.k in ('op', 'id') else None
        if v == '{': return s.block()
        if v == ';':
            s.p += 1
            return N('empty', tok=t)
        if s.isdecl(): return N('decls', v=s.declaration(), tok=t)
        if t.k == 'id':
            if v == 'if':
                s.p += 1
                c = s.condexpr()
                a = s.body('if')
                b = s.body('else') if s.accept('else') else None
                return N('if', a=c, b=a, c=b, tok=t)
            if v == 'else': s.err('対応する if がない else です', t, 'if の中身が 2 文以上なら { } で囲みます。if (...) のあとの ; にも注意。')
            if v == 'while':
                s.p += 1
                c = s.condexpr()
                s.loops += 1
                b = s.body('while')
                s.loops -= 1
                return N('while', a=c, b=b, tok=t)
            if v == 'do':
                s.p += 1
                s.loops += 1
                b = s.body('do')
                s.loops -= 1
                if not s.isop('while'): s.err('do { ... } のあとに while (条件); が必要です')
                s.p += 1
                c = s.condexpr()
                s.expect(';')
                return N('do', a=c, b=b, tok=t)
            if v == 'for':
                s.p += 1
                if s.t.k == 'id' and s.peek().v == 'in': s.err('C に for 〜 in はありません', s.t, PYHINT['range'])
                s.expect('(')
                s.scopes.append({})
                s.tags.append({})
                init = []
                if s.isdecl(): init = s.declaration()
                elif not s.accept(';'):
                    init = [N('expr', a=s.expr(), tok=t)]
                    if s.isop(','): s.err('for の中は , ではなく ; で区切ります')
                    s.expect(';')
                if s.t.k == 'op' and s.t.v in (')', ':'): s.err('for の中には ; が 2 つ必要です', None, PYHINT['range'])
                c = None if s.isop(';') else s.truth(s.expr())
                if s.isop(')'): s.err('for の中には ; が 2 つ必要です', None, PYHINT['range'])
                s.expect(';')
                step = None if s.isop(')') else s.expr()
                s.expect(')')
                s.loops += 1
                b = s.body('for')
                s.loops -= 1
                s.popscope()
                s.tags.pop()
                return N('for', a=c, b=b, c=step, v=init, tok=t)
            if v == 'switch':
                s.p += 1
                s.expect('(')
                e = s.rv(s.expr())
                s.expect(')')
                if not isint(e.ty): s.err('switch で調べられるのは整数と文字だけです (%s 型は不可)' % e.ty, e.tok, 'if と else if で書きます。文字列の比較は strcmp です。')
                if not s.isop('{'): s.err('switch のあとに { がありません')
                s.switches.append((set(), promote(e.ty)))
                b = s.block(True, True)
                s.switches.pop()
                return N('switch', a=s.cast(e, promote(e.ty)), b=b, tok=t)
            if v in ('case', 'default') and (v == 'case' or s.peek().v == ':'):
                s.p += 1
                if not s.switches: s.err('%s は switch の中で使います' % v, t)
                if not s.blocks or not s.blocks[-1]: s.err('%s は switch の { } の直下に書いてください' % v, t, '前の case の } が足りないのかもしれません。')
                seen, ty = s.switches[-1]
                val = None
                if v == 'case':
                    e = s.rv(s.cond())
                    if e.op != 'num' or not isint(e.ty): s.err('case には決まった整数か文字を書きます', e.tok, '変数や文字列は使えません。')
                    val = wrapc(e.v, ty.k)
                if val in seen: s.err('同じ %s が 2 つあります' % v, t)
                seen.add(val)
                s.expect(':')
                return N('case', v=val, tok=t)
            if v == 'break' or v == 'continue':
                s.p += 1
                if not s.loops and (v == 'continue' or not s.switches): s.err('%s は繰り返しの中で使います' % v, t)
                s.expect(';')
                return N(v, tok=t)
            if v == 'return':
                s.p += 1
                if s.fn is None: s.err('return は関数の中で使います', t)
                rt = s.fn.ty.base
                if s.accept(';'):
                    if rt.k != 'void': s.err('return に値がありません', t, 'この関数は %s を返す約束です。' % rt)
                    return N('return', tok=t)
                e = s.expr()
                if rt.k == 'void': s.err('void の関数は値を返せません', t, '値を返すなら、関数の前の void を int などに変えます。')
                if e.op == 'var' and e.ty.k == 'array' and not e.v.glob or e.op == 'addr' and e.a.op == 'var' and not e.a.v.glob:
                    s.warn('関数が終わると消えるローカル変数の場所を返しています', e.tok or t, '呼び出し元の配列を引数でもらうか、malloc を使います。')
                e = s.coerce(e, rt, t, 'return の値')
                s.expect(';')
                return N('return', a=e, tok=t)
            if v == 'goto': s.err('goto には対応していません', t, 'while, break, 関数の return で書き直せます。')
            if s.peek().v == ':' and v not in KEYWORDS and v not in PYHINT: s.err('ラベル (goto の行き先) には対応していません', t)
            h = HTYPES.get(v)
            if h and not s.find(v) and s.peek().k == 'id' or v == 'bool' and not s.find(v):
                s.err('型 %s を使うには #include が必要です' % v, t, 'ファイルの先頭に足します。', '#include <%s>' % (h[1][0] if h else 'stdbool.h'))
            if s.peek().k == 'id' and not s.find(v) and v not in PYHINT and v not in KEYWORDS:
                n = closest(v, [x for x in KEYWORDS | {k for sc in s.scopes for k, y in sc.items() if y.kind == 'typedef'} if len(x) > 2])
                for sc in s.tags:
                    if v in sc: s.err('%s という型はありません' % v, t, '%s %s と書きます。' % (sc[v][0], v), s.fx(t, '%s %s' % (sc[v][0], v)))
                s.err('%s という型はありません' % v, t, '%s のことですか?' % n if n else None, s.fx(t, n) if n else None)
        e = s.expr()
        if s.repl and s.t.k == 'eof' and not s.scopes[1:]:
            if e.op == 'call' and e.a.op == 'var' and e.a.v.lib and LIBFN[e.a.v.name][0] == 'stdio.h' and isint(e.ty): return N('expr', a=e, tok=t)
            s.result = e
            return N('empty', tok=t)
        if e.op in ('bin', 'cmp', 'num', 'var', 'idx') and not s.repl:
            s.warn('この文は計算しただけで、結果が使われていません', t, '代入は = です。' if e.op == 'cmp' and e.v == '==' else None)
        if e.op == 'decay' or e.op == 'var' and e.v.kind == 'func': s.warn('関数を呼び出すには ( ) が必要です', t)
        s.expect(';')
        return N('expr', a=e, tok=t)

    def program(s):
        while s.t.k != 'eof':
            if s.isdecl():
                s.top += s.declaration()
            elif s.accept(';'): pass
            elif s.script: s.top.append(s.stmt())
            else:
                t = s.t
                if t.v == '}': s.err('} が多すぎます', t, '対応する { がありません。')
                if t.k == 'id' and t.v in PYHINT: s.err('ここに %s は書けません' % t.v, t, PYHINT[t.v])
                if t.k == 'id' and s.peek().k == 'id' and t.v not in KEYWORDS:
                    h = HTYPES.get(t.v) or (None, ('stdbool.h',)) if t.v == 'bool' or t.v in HTYPES else None
                    n = closest(t.v, TYPEKW)
                    s.err('%s という型はありません' % t.v, t, '#include <%s> が必要です。' % h[1][0] if h else '%s のことですか?' % n if n else None)
                if t.k == 'id' and s.peek().v == '(' and t.v not in KEYWORDS: s.err('関数の定義には戻り値の型が必要です', t, '例: int %s(void) { ... }' % t.v)
                s.err('関数の外に文は書けません', t, '処理は main などの関数の { } の中に書きます。} の位置が早すぎないかも確かめましょう。')
        for f in s.scopes[0].values():
            if f.kind == 'func' and f.val and not f.defined and not f.lib:
                raise CError('関数 %s は宣言だけで、中身がありません' % f.name, f.val.line, f.val.col, '名前の書きまちがいがないか確かめましょう。')

    # ---- 式
    def rv(s, n):
        """配列は先頭要素へのポインタに、関数は関数ポインタに変わる"""
        if n.ty.k == 'array': return N('decay', ptr(n.ty.base), n, tok=n.tok)
        if n.ty.k == 'func': return n.a if n.op == 'deref' else N('fnaddr', ptr(n.ty), v=s.use(n.v, n.tok), tok=n.tok)
        return n

    def use(s, sym, tok):
        if sym.val is None: sym.val = tok
        return sym

    def cast(s, n, ty):
        if n.ty.k == ty.k and (ty.k != 'ptr'): return n
        if n.op == 'num' and (isnum(ty) or isptr(ty)):
            if isint(ty):
                if isflt(n.ty):
                    if n.v != n.v or abs(n.v) >= 2 ** 63: return N('cast', ty, n, tok=n.tok)
                    return num(int(n.v != 0) if ty.k == 'bool' else wrapc(int(n.v), ty.k), ty, n.tok)
                return num(wrapc(n.v, ty.k), ty, n.tok)
            if isflt(ty): return num(f32(n.v) if ty.k == 'float' else float(n.v), ty, n.tok)
            return num(n.v, ty, n.tok)
        return N('cast', ty, n, tok=n.tok)

    def coerce(s, n, ty, tok, what='値'):
        """代入や引数渡しのときの型の検査と変換"""
        raw, n = n, s.rv(n)
        a, tok = n.ty, n.tok or tok
        if a.k == 'void': s.err('値を返さない関数の結果は使えません', tok)
        if isnum(ty):
            if isnum(a):
                if isflt(ty) and isint(a) and raw.op == 'bin' and raw.v == '/' or raw.op == 'num' and raw.c and isflt(ty):
                    s.warn('整数どうしの割り算なので、小数は切り捨てられます', tok, 'Python の 7 / 2 は 3.5 ですが C では 3 です。(double)a / b や 7.0 / 2 と書きます。')
                if n.op == 'num' and isint(ty) and ty.k != 'bool':
                    lo, hi = lohi(ty.k)
                    if isflt(a) and n.v != int(n.v): s.warn('%s 型には小数が入りません (%s は %d になります)' % (ty, repr(n.v), int(n.v)), tok, '小数を入れるなら double を使います。')
                    elif not lo <= n.v <= hi and not (INTS[ty.k][1] == 0 and n.v < 0) and not (ischar(ty) and -128 <= n.v <= 255):
                        s.warn('%d は %s 型の範囲 (%d〜%d) に入りません' % (n.v, ty, lo, hi), tok)
                return s.cast(n, ty)
            if isptr(a):
                if ty.k == 'bool': return s.cast(n, ty)
                if ischar(a.base) and ischar(ty): s.err('%sが文字列です。char に入るのは 1 文字だけです' % what, tok, "1 文字は 'a'、文字列は char s[] = \"abc\"; と書きます。",
                                                                      s.fx(tok, "'%s'" % raw.v.decode('latin-1')) if raw.op == 'str' and len(raw.v) == 1 and raw.v.isalnum() else None)
                if ischar(a.base): s.err('文字列を %s 型に入れることはできません' % ty, tok, '文字列を数にするには atoi(s) を使います。' if isint(ty) else None)
                s.err('%sの型が合いません: %s が必要ですが、ポインタ (%s) です' % (what, ty, a), tok, '* で中身を取り出すか、& を外しましょう。')
        elif isptr(ty):
            if isptr(a):
                if a.base.k == 'void' or ty.base.k == 'void' or same(a.base, ty.base): pass
                elif ischar(a.base) and ischar(ty.base): pass
                else: s.warn('%sのポインタの型が違います: %s が必要ですが %s です' % (what, ty, a), tok)
                if a.base.const and not ty.base.const and not (ty.base.k == 'void'): s.warn('const (変更禁止) の約束が外れてしまいます', tok)
                return s.cast(n, ty) if n.op == 'num' else N('cast', ty, n, tok=tok)
            if n.op == 'num' and n.v == 0 and isint(a): return num(0, ty, tok)
            if isnum(a):
                if ischar(ty.base): s.err("%sには文字列が必要ですが、%s 型の値です" % (what, a), tok, '文字列は " " で囲みます。1 文字なら変数を char にします。')
                s.err('%sにはアドレス (%s) が必要ですが、%s 型の値です' % (what, ty, a), tok, '変数の場所を渡すには & を付けます。例: &x')
        elif ty.k == 'struct' and a.k == 'struct' and a.sd is ty.sd: return n
        elif ty.k == 'valist' and a.k == 'valist': return n
        s.err('%sの型が合いません: %s が必要ですが %s です' % (what, ty, a), tok)

    def bin(s, op, l, r, tok):
        if op in ('<', '>', '<=', '>=', '==', '!=') and l.op == 'cmp' and not l.paren and l.v in ('<', '>', '<=', '>='):
            s.warn('a < b < c のようにつなげた比較は、C では正しく動きません', tok, 'a < b && b < c と書きます。')
        sl, sr = l, r
        l, r = s.rv(l), s.rv(r)
        a, b = l.ty, r.ty
        bad = lambda h=None: s.err('%s と %s に %s は使えません' % (a, b, op), tok, h)
        for x in (a, b):
            if x.k == 'void': s.err('値を返さない関数の結果は使えません', tok)
            if x.k in ('struct', 'valist'): bad('struct はメンバーごとに計算や比較をします。')
        if op in ('&&', '||'): return N('logic', INT, l, r, v=op, tok=tok) if l.op != 'num' or r.op != 'num' else num(int(bool(l.v and r.v) if op == '&&' else bool(l.v or r.v)), INT, tok)
        if op in ('==', '!=', '<', '>', '<=', '>='):
            if isnum(a) and isnum(b):
                c = common(a, b)
                l, r = s.cast(l, c), s.cast(r, c)
            elif isptr(a) and isptr(b):
                if sl.op == 'str' or sr.op == 'str' or (sl.ty.k == 'array' and sr.ty.k == 'array' and ischar(a.base)):
                    s.warn('文字列の中身は %s では比べられません (場所を比べてしまいます)' % op, tok, '#include <string.h> をして strcmp(a, b) %s 0 と書きます。' % op)
                elif not same(a.base, b.base) and 'void' not in (a.base.k, b.base.k): s.warn('違う型のポインタを比べています', tok)
            else:
                p, i = (a, r) if isptr(a) else (b, l)
                if not (i.op == 'num' and i.v == 0 and isint(i.ty)):
                    if ischar(p.base): s.err('文字列と数・文字は比べられません', tok, "1 文字を調べるなら s[0] == 'a' のように書きます。")
                    bad('ポインタの指す中身を使うなら * を付けます。')
            if l.op == 'num' and r.op == 'num':
                x, y = l.v, r.v
                return num(int({'==': x == y, '!=': x != y, '<': x < y, '>': x > y, '<=': x <= y, '>=': x >= y}[op]), INT, tok)
            return N('cmp', INT, l, r, v=op, tok=tok)
        if isptr(a) or isptr(b):
            if op == '+' and isptr(a) and isptr(b): bad('文字列をつなげるには strcat や sprintf を使います。' if ischar(a.base) else None)
            if op == '+' and isptr(b): l, r, a, b = r, l, b, a
            if op in '+-' and isptr(a):
                if a.base.k == 'void' or a.base.k == 'func' or a.base.k == 'struct' and a.base.sd.members is None: bad('void * は、型のあるポインタに代入してから使います。')
                if isint(b):
                    if sl.op == 'str' or sr.op == 'str': s.warn('文字列に数は + でつなげられません', tok, 'printf("%s%d", s, n) や sprintf を使います。')
                    if op == '-': r = s.un('-', s.cast(r, LONG), tok)
                    return N('ptradd', a, l, r, v=sz(a.base), tok=tok)
                if op == '-' and isptr(b) and same(a.base, b.base): return N('ptrdiff', LONG, l, r, v=sz(a.base), tok=tok)
            bad('C に文字列のくり返しはありません。' if op == '*' else 'べき乗は pow(x, y) です (#include <math.h>)。' if op == '*' else None)
        if op in ('<<', '>>'):
            if isflt(a) or isflt(b): bad()
            l, r = s.cast(l, promote(a)), s.cast(r, promote(b))
            if l.op == 'num' and r.op == 'num' and 0 <= r.v < sz(l.ty) * 8:
                return num(wrapc(l.v << r.v if op == '<<' else l.v >> r.v, l.ty.k), l.ty, tok)
            return N('bin', l.ty, l, r, v=op, tok=tok)
        if op in '%&|^' and (isflt(a) or isflt(b)): bad('小数の余りは fmod(x, y) です。' if op == '%' else None)
        c = common(a, b)
        l, r = s.cast(l, c), s.cast(r, c)
        if l.op == 'num' and r.op == 'num':
            x, y = l.v, r.v
            idiv = False
            if op in '/%' and isint(c):
                if y == 0:
                    s.warn('0 で割っています', tok)
                    return N('bin', c, l, r, v=op, tok=tok)
                v = abs(x) // abs(y) * (1 if (x < 0) == (y < 0) else -1)
                idiv = op == '/' and v * y != x
                if op == '%': v = x - v * y
            elif op == '/': v = fdiv(x, y)
            else: v = {'+': lambda: x + y, '-': lambda: x - y, '*': lambda: x * y, '&': lambda: x & y, '|': lambda: x | y, '^': lambda: x ^ y}[op]()
            if isint(c):
                w = wrapc(v, c.k)
                if w != v and INTS[c.k][1]: s.warn('計算結果 %d は %s 型の範囲に入りません' % (v, c), tok, '大きな数は long long を使います。例: 1000000LL * 1000000')
                v = w
            elif c.k == 'float': v = f32(v)
            n = num(v, c, tok)
            n.c = idiv
            return n
        return N('bin', c, l, r, v=op, tok=tok)

    def un(s, op, e, tok):
        e = s.rv(e)
        if op == '!':
            s.truth(e)
            return num(int(not e.v), INT, tok) if e.op == 'num' else N('not', INT, e, tok=tok)
        if not isnum(e.ty) or op == '~' and isflt(e.ty): s.err('%s 型に %s は使えません' % (e.ty, op), tok)
        e = s.cast(e, promote(e.ty)) if isint(e.ty) else e
        if op == '+': return e if e.op != 'var' else N('cast', e.ty, e, tok=tok)
        if e.op == 'num':
            v = -e.v if op == '-' else ~e.v
            return num(wrapc(v, e.ty.k) if isint(e.ty) else v, e.ty, tok)
        return N('neg' if op == '-' else 'bitnot', e.ty, e, tok=tok)

    def lval(s, n, tok):
        if n.op not in ('var', 'deref', 'idx', 'member') or n.ty.k == 'func': s.err('ここには代入できません', tok, '= の左側は変数や配列の要素でなければなりません。')
        if n.ty.k == 'array':
            s.err('配列に = で代入することはできません', tok, 'strcpy(s, "abc") を使います (#include <string.h>)。' if ischar(n.ty.base) else 'for で 1 つずつ代入します。')
        if n.ty.const: s.err('const が付いているので変更できません', tok)
        x = n
        while x.op == 'member':
            x = x.a
            if x.ty.const: s.err('const が付いているので変更できません', tok)
        return n

    def expr(s):
        e = s.assign()
        while s.isop(','):
            t = s.next()
            r = s.rv(s.assign())
            e = N('comma', r.ty, e, r, tok=t)
        return e

    def assign(s):
        l = s.cond()
        t = s.t
        if t.k != 'op' or t.v not in ASSIGN: return l
        s.p += 1
        s.lval(l, t)
        if s.t.v == '{': s.err('{ } の初期値は宣言のときだけ使えます', None, '(struct P){1, 2} の形か、1 つずつの代入にします。')
        r = s.assign()
        if t.v == '=': return N('assign', l.ty, l, s.coerce(r, l.ty, t, '代入する値'), tok=t)
        return s.opassign(l, t.v[:-1], r, t)

    def opassign(s, l, op, r, t, post=False):
        if l.ty.k not in INTS and l.ty.k not in FLTS and l.ty.k != 'ptr': s.err('%s 型に %s は使えません' % (l.ty, t.v), t)
        tmp = N('tmp', l.ty, tok=t)
        e = s.bin(op, tmp, r, t)
        if isptr(l.ty) and not isptr(e.ty): s.err('ポインタに %s は使えません' % t.v, t)
        return N('opassign', l.ty, l, s.cast(e, l.ty), tmp, v=post, tok=t)

    def cond(s):
        c = s.binary(1)
        if s.t.k != 'op' or s.t.v != '?': return c
        t = s.next()
        c = s.truth(c)
        a = s.rv(s.expr())
        s.expect(':')
        b = s.rv(s.cond())
        if isnum(a.ty) and isnum(b.ty):
            ty = common(a.ty, b.ty)
            a, b = s.cast(a, ty), s.cast(b, ty)
        elif isptr(a.ty) and b.op == 'num' and not b.v: ty = a.ty
        elif isptr(b.ty) and a.op == 'num' and not a.v: ty = b.ty
        elif same(a.ty, b.ty) or isptr(a.ty) and isptr(b.ty): ty = a.ty
        else: s.err('? : の両側の型が違います (%s と %s)' % (a.ty, b.ty), t)
        if c.op == 'num': return a if c.v else b
        return N('cond', ty, a, b, c, tok=t)

    def binary(s, lo):
        l = s.unary()
        while s.t.k == 'op' and PREC.get(s.t.v, 0) >= lo:
            t = s.next()
            if t.v == '*' and s.isop('*') and isnum(l.ty): s.err('C に ** はありません', t, 'べき乗は pow(x, y) を使います (#include <math.h>)。整数なら for でかけ算します。')
            l = s.bin(t.v, l, s.binary(PREC[t.v] + 1), t)
        return l

    def unary(s):
        t = s.t
        if t.k == 'op':
            if t.v == '(' and s.istype(s.peek()):
                s.p += 1
                ty = s.typename()
                s.expect(')')
                if s.isop('{'):
                    sym = Sym('var', '(複合リテラル)', ty, s.fn is None and len(s.scopes) == 1)
                    items, sym.ty = s.initializer(ty, t)
                    sym.py = uid('lit')
                    sym.taken = True
                    s.syms.append(sym)
                    return s.postfix(N('complit', sym.ty, N('var', sym.ty, v=sym, tok=t), v=items, tok=t))
                e = s.rv(s.unary())
                if ty.k == 'void': return N('cast', ty, e, tok=t)
                if not (isnum(ty) or isptr(ty)) or not (isnum(e.ty) or isptr(e.ty)) or isptr(ty) and isflt(e.ty) or isflt(ty) and isptr(e.ty):
                    s.err('%s を %s に変換することはできません' % (e.ty, ty), t)
                e = s.cast(e, ty)
                if e.op not in ('num', 'cast'): e = N('cast', ty, e, tok=t)
                elif e.op == 'num': e = num(e.v, e.ty, t)
                return e
            if t.v in ('-', '+', '!', '~'):
                s.p += 1
                return s.un(t.v, s.unary(), t)
            if t.v == '*':
                s.p += 1
                e = s.rv(s.unary())
                if not isptr(e.ty): s.err('* はポインタにだけ使えます (これは %s 型)' % e.ty, t)
                if e.ty.base.k == 'void': s.err('void * の中身は取り出せません', t, '(int *)p のように型を決めてから * を付けます。')
                if e.ty.base.k == 'func' and e.op == 'fnaddr': return N('var', e.ty.base, v=e.v, tok=t)
                return N('deref', e.ty.base, e, tok=t)
            if t.v == '&':
                s.p += 1
                e = s.unary()
                if e.ty.k == 'func': return s.rv(e)
                if e.op not in ('var', 'deref', 'idx', 'member', 'str', 'complit'): s.err('& は変数や配列の要素に付けます', t)
                if e.op == 'var': e.v.taken = True
                return N('addr', ptr(e.ty), e, tok=t)
            if t.v in ('++', '--'):
                s.p += 1
                return s.opassign(s.lval(s.unary(), t), t.v[0], num(1), t)
        if t.v == 'sizeof' and t.k == 'id':
            s.p += 1
            if s.isop('(') and s.istype(s.peek()):
                s.p += 1
                ty = s.typename()
                s.expect(')')
            else: ty = s.unary().ty
            if ty.vla: return N('vlasize', ULONG, v=ty, tok=t)
            if ty.k == 'struct' and ty.sd.members is None: s.err('%s の中身が定義されていません' % ty, t)
            return num(sz(ty), ULONG, t)
        return s.postfix(s.primary())

    def postfix(s, e):
        while s.t.k == 'op':
            t = s.t
            if t.v == '[':
                s.p += 1
                i = s.rv(s.expr())
                if s.isop(':'): s.err('C にスライス [a:b] はありません', None, 'for で 1 つずつ取り出します。')
                s.expect(']')
                if isptr(i.ty) and isint(e.ty): e, i = i, e
                if not isint(i.ty): s.err('[ ] の中は整数でなければなりません (これは %s 型)' % i.ty, t)
                if e.ty.k == 'array' and (e.ty.n or e.ty.vla):
                    if i.op == 'num' and i.v < 0: s.warn('負の番号です', t, 'Python の a[-1] (最後の要素) は C にはありません。')
                    elif i.op == 'num' and e.ty.n and i.v >= e.ty.n: s.warn('配列の範囲外です (要素数は %d、番号は 0〜%d)' % (e.ty.n, e.ty.n - 1), t)
                    e = N('idx', e.ty.base, e, i, tok=t)
                else:
                    p = s.rv(e)
                    if not isptr(p.ty): s.err('[ ] は配列かポインタに使います (これは %s 型)' % e.ty, t)
                    e = N('deref', p.ty.base, s.bin('+', p, i, t), tok=t)
            elif t.v in ('.', '->'):
                s.p += 1
                m = s.next()
                if t.v == '->':
                    p = s.rv(e)
                    if not isptr(p.ty): s.err('-> はポインタに使います', t, 'ポインタでない struct には . を使います。')
                    e = N('deref', p.ty.base, p, tok=t)
                elif isptr(e.ty) and e.ty.base.k == 'struct': s.err('ポインタなので . は使えません', t, '%s を -> に変えます。' % t.v, s.fx(t, '->'))
                if e.ty.k != 'struct': s.err('%s 型にメンバーはありません' % e.ty, t, PYHINT.get(m.v) or ('C にはメソッドがありません。関数を使います。' if s.isop('(') else None))
                if e.ty.sd.members is None: s.err('%s の中身が定義されていません' % e.ty, t)
                r = e.ty.sd.find(m.v)
                if not r: s.err('%s に %s というメンバーはありません' % (e.ty, m.v), m, 'メンバー: ' + ', '.join(e.ty.sd.names()))
                e = N('member', q(r[0]) if e.ty.const and r[0].k != 'array' else r[0], e, v=r[1], tok=m)
            elif t.v == '(': e = s.call(e)
            elif t.v in ('++', '--'):
                s.p += 1
                e = s.opassign(s.lval(e, t), t.v[0], num(1), t, True)
            else: break
        return e

    def call(s, f):
        t = s.next()
        if f.ty.k == 'func': ft = f.ty
        elif isptr(f.ty) and f.ty.base.k == 'func': ft = f.ty.base
        else: s.err('関数ではないものを呼び出しています (%s 型)' % f.ty, t, 'かけ算の * を忘れていませんか?' if isnum(f.ty) else None)
        name = f.v.name if f.op == 'var' else 'この関数'
        args = []
        while not s.accept(')'):
            if s.t.k == 'eof': s.err('( に対応する ) がありません', t)
            args.append(s.assign())
            if not s.accept(','):
                if s.t.v == '=' : s.err('ここに = は書けません', None, 'C に f(x=1) のような名前つき引数はありません。')
                s.expect(')')
                break
        n = len(ft.params)
        if len(args) < n or len(args) > n and not ft.vararg:
            s.err('%s の引数は %d 個%sですが、%d 個渡しています' % (name, n, '以上' if ft.vararg else '', len(args)), t,
                  '改行するだけなら printf("\\n"); です。' if name == 'printf' else None)
        out = []
        sc = name in ('scanf', 'fscanf', 'sscanf')
        for i, a in enumerate(args):
            if i < n: out.append(s.coerce(a, ft.params[i], a.tok or t, '%s の %d 番目の引数' % (name, i + 1)))
            else:
                a = s.rv(a)
                if a.ty.k == 'void': s.err('値を返さない関数の結果は使えません', a.tok or t)
                if a.ty.k == 'struct': s.err('struct をそのまま %s に渡すことはできません' % name, a.tok or t, 'p.x のようにメンバーを渡します。')
                out.append(s.cast(a, DOUBLE if isflt(a.ty) else promote(a.ty)) if isnum(a.ty) else a)
        if f.op == 'var':
            s.use(f.v, f.tok)
            if f.v.lib and name in ('printf', 'fprintf', 'sprintf', 'snprintf', 'scanf', 'fscanf', 'sscanf'):
                x = args[n - 1]
                if x.op == 'str': s.checkfmt(x, args[n:], sc, name)
                elif name == 'printf' and len(args) == 1: s.warn('書式は "..." で直接書きます', t, 'printf("%s", s); とします。')
            f = N('var', f.ty, v=f.v, tok=f.tok)
        elif f.op == 'deref' and f.ty.k == 'func': f = f.a
        return N('call', ft.base, f, v=out, tok=f.tok or t)

    def checkfmt(s, fmt, args, scan, name):
        """printf / scanf の書式と引数が合っているか調べる"""
        text, i = fmt.v.decode('latin-1'), 0
        fix = lambda ty: {'int': '%d', 'uint': '%u', 'long': '%ld', 'ulong': '%zu', 'llong': '%lld', 'ullong': '%llu', 'char': '%c', 'float': '%f',
                          'double': '%lf' if scan else '%f', 'short': '%hd' if scan else '%d'}.get(ty.k, '%s' if isptr(ty) and ischar(ty.base) else '%p' if isptr(ty) else '%d')
        nth = -1
        def spfix(ty):
            """nth 番目の % を、型 ty に合うものに書きかえる直し方"""
            t = fmt.tok
            ms = list(FMT.finditer(t.v))
            if nth >= len(ms): return None
            x = ms[nth]
            new = '%' + (x.group(1) or '') + (x.group(2) or '') + (x.group(3) or '' if isflt(ty) else '') + fix(ty)[1:]
            return s.fx(t, t.v[:x.start()] + new + t.v[x.end():])
        for m in FMT.finditer(text):
            nth += 1
            fl, w, pr, ln, c, st = m.group(1), m.group(2), m.group(3), m.group(4), m.group(5), m.group(6)
            spec = m.group()
            if c == '%': continue
            if not c and not st: s.err('書式 %s が正しくありません' % spec.strip(), fmt.tok, '%d 整数, %f 小数, %c 文字, %s 文字列。% そのものは %% と書きます。')
            need = 1 + ((w == '*') + (pr == '.*') if not scan else 0)
            if scan and w == '*': continue
            if i + need > len(args): s.err('%s の書式 %s に対応する値がありません' % (name, spec), fmt.tok, '% の数と、後ろに並べる値の数をそろえます。')
            i += need
            a = args[i - 1]
            tok = a.tok or fmt.tok
            ty = s.rv(a).ty
            if scan:
                if not isptr(ty): s.err('%s に渡す変数に & がありません' % name, tok, '%s は、入れる場所を受け取ります。変数の前に & を付けましょう。' % name,
                                          s.fx(tok, '&' + tok.v) if a.op in ('var', 'cast') and tok.k == 'id' else None)
                b = ty.base
                if b.k == 'array' and ischar(b.base) and (c == 's' or st): continue
                size = {'hh': 1, 'h': 2, 'l': 8, 'll': 8, 'z': 8, 'j': 8, 't': 8}.get(ln, 4)
                if st: ok = ischar(b)
                elif c in 'diuxXo': ok = isint(b) and sz(b) == size
                elif c in 'fFeEgG': ok = b.k == ('double' if ln in ('l', 'L') else 'float')
                else: ok = ischar(b)
                if not ok: s.err('書式 %s と変数の型 %s が合いません' % (spec, b), tok, '%s なら %s です。' % (b, fix(b)), spfix(b))
                continue
            if c in 'diuxXoc':
                if isflt(ty): s.err('%s は整数用ですが、%s 型の値です' % (spec, ty), tok, '小数は %f です。', spfix(ty))
                if isptr(ty): s.err('%s は整数用ですが、%s です' % (spec, '文字列' if ischar(ty.base) else 'ポインタ (%s)' % ty), tok, '文字列は %s です。' if ischar(ty.base) else '中身を表示するなら * を付けます。', spfix(ty) if ischar(ty.base) else None)
                big = ln in ('l', 'll', 'z', 'j', 't')
                if c != 'c' and big != (sz(ty) == 8): s.warn('%s と %s 型の大きさが違います' % (spec, ty), tok, '%s を使います。' % fix(ty), spfix(ty))
            elif c in 'fFeEgGaA':
                if not isflt(ty): s.err('%s は小数用ですが、%s 型の値です' % (spec, ty), tok, '%s を使うか、(double)x と変換します。' % fix(ty), spfix(ty))
            elif c == 's' and not (isptr(ty) and (ischar(ty.base) or ty.base.k == 'void')):
                s.err('%s は文字列用ですが、%s 型の値です' % (spec, ty), tok, '%s を使います。' % fix(ty), spfix(ty))
            elif c == 'p' and not isptr(ty): s.err('%%p はポインタ用ですが、%s 型の値です' % ty, tok, '場所を表示するなら & を付けます。')
        if i < len(args): s.warn('書式の % より値のほうが多く、余った値は無視されます', args[i].tok or fmt.tok, 'f"..." や print と違い、%d などを書いた場所に値が入ります。')

    def primary(s):
        t = s.next()
        if t.k == 'num': return s.number(t)
        if t.k == 'str':
            b = unescape(t.v[1:-1], t)
            while s.t.k == 'str':
                x = s.next()
                b += unescape(x.v[1:-1], x)
            return N('str', arr(CHAR, len(b) + 1), v=b, tok=t)
        if t.k == 'chr':
            b = unescape(t.v[1:-1], t)
            if len(b) != 1:
                if not b: s.err("'' の中が空です", t)
                s.err("' ' の中に書けるのは半角 1 文字だけです", t, '文字列は " " で囲みます。Python と違い、C では \' と " は別のものです。' if t.v.isascii() else '全角文字は 1 文字でも 3 バイトあるので、" " の文字列にします。', s.fx(t, '"%s"' % t.v[1:-1].replace('"', '\\"').replace("\\'", "'")))
            return num(wrapc(b[0], 'char'), INT, t)
        if t.v == '(' and t.k == 'op':
            e = s.expr()
            s.expect(')')
            e.paren = True
            return e
        if t.k == 'id': return s.ident(t)
        s.p -= 1
        prev = s.toks[s.p - 1] if s.p else t
        if t.k == 'eof': raise CError('式が途中で終わっています', prev.line, prev.end)
        if t.v == '[': s.err('ここに [ は書けません', t, 'C の配列は int a[3] = {1, 2, 3}; と書きます。')
        if prev.v == '=' and t.v == '=': s.err('= が多すぎます', t)
        s.err('ここに「%s」は書けません' % t.v, t, '式 (計算や値) が必要な場所です。')

    def number(s, t):
        m = re.match(r'(0[xX][0-9a-fA-F]+|0[bB][01]+|[\d.]+(?:[eE][+-]?\d+)?)([uUlLfF]*)$', t.v)
        x, suf = m.group(1), m.group(2).lower()
        hexa = x[:2] in ('0x', '0X', '0b', '0B')
        if not hexa and ('.' in x or 'e' in x.lower() or suf == 'f'):
            return num(f32(float(x)), FLOAT, t) if suf == 'f' else num(float(x), DOUBLE, t)
        if hexa: v = int(x, 0)
        elif len(x) > 1 and x[0] == '0':
            if not re.match('[0-7]+$', x): s.err('0 で始まる数は 8 進数なので、8 や 9 は使えません', t, '先頭の 0 を取りましょう。')
            v = int(x, 8)
        else: v = int(x)
        oct_ = hexa or x[0] == '0'
        for k in ('int', 'uint', 'long', 'ulong', 'llong', 'ullong'):
            if k[0] != 'u' and 'u' in suf or k[0] == 'u' and 'u' not in suf and not oct_: continue
            if suf.count('l') == 2 and 'llong' not in k or suf.count('l') == 1 and 'long' not in k: continue
            if v <= lohi(k)[1]: return num(v, B[k], t)
        s.err('数が大きすぎます', t, 'C の整数には上限があります (unsigned long long で約 1844 京)。')

    def ident(s, t):
        sym = s.find(t.v)
        if sym:
            if sym.kind == 'enum': return num(sym.val, INT, t)
            if sym.kind == 'typedef': s.err('%s は型の名前です' % t.v, t)
            return N('var', sym.ty, v=sym, tok=t)
        if t.v == '__func__' and s.fn:
            b = s.fn.v.name.encode()
            return N('str', arr(CHAR, len(b) + 1), v=b, tok=t)
        if t.v == '__nan': return num(math.nan, FLOAT, t)
        call = s.isop('(')
        if call and t.v == 'assert' and 'assert.h' in s.headers:
            a = s.p + 1
            e = s.condexpr()
            return N('assert', VOID, e, v=' '.join(x.v for x in s.toks[a:s.p - 1]), tok=t)
        if call and t.v in ('va_start', 'va_end', 'va_arg', 'va_copy') and 'stdarg.h' in s.headers:
            s.p += 1
            ap = s.assign()
            if ap.ty.k != 'valist' or ap.op != 'var': s.err('%s には va_list の変数が必要です' % t.v, t)
            ty, x = VOID, None
            if t.v == 'va_arg':
                s.expect(',')
                ty = s.typename()
                if ty.k in ('char', 'short', 'float', 'bool'): s.err('va_arg で %s は取り出せません' % ty, t, '%s を使います。' % ('double' if ty.k == 'float' else 'int'))
            elif t.v != 'va_end':
                s.expect(',')
                x = s.assign()
                if t.v == 'va_start' and not (s.fn and s.fn.ty.vararg): s.err('va_start は引数に ... がある関数で使います', t)
            s.expect(')')
            return N(t.v, ty, ap, x, tok=t)
        if t.v in LIBFN:
            h, src = LIBFN[t.v]
            if h not in s.headers and t.v not in s.later:
                s.err('%s を使うには #include <%s> が必要です' % (t.v, h), t, '#include は「この部品を使います」という宣言です (Python の import に近いもの)。', '#include <%s>' % h)
            if h in s.headers:
                sym = libsym(t.v)
                s.scopes[0][t.v] = sym
                return N('var', sym.ty, v=sym, tok=t)
        if t.v in KEYWORDS: s.err('ここに %s は書けません' % t.v, t, '式の中で型名を書くのは (int)x や sizeof(int) のときだけです。' if t.v in TYPEKW else None)
        for h, ms in MACROS.items():
            if t.v in ms: s.err('%s を使うには #include <%s> が必要です' % (t.v, h), t, None, '#include <%s>' % h)
        if t.v in PYHINT: s.err('C に %s はありません' % t.v if t.v != 'gets' else 'gets は使えません', t, PYHINT[t.v],
                                     s.fx(t, PYFIX[t.v]) if t.v in PYFIX else s.fxline(t, r'\bprint\(\s*"((?:\\.|[^"\\])*)"\s*\)', lambda m: 'printf("%s\\n")' % m.group(1)) if t.v == 'print' else None)
        if call and t.v in s.later: s.err('関数 %s は、この行より後ろで定義されています' % t.v, t, 'C は上から順に読みます。%s を先に書くか、先頭に宣言 (プロトタイプ) だけ書きます。' % t.v)
        if s.t.k == 'str' and t.v in 'fFrRbB': s.err('C に %s"..." はありません' % t.v, t, 'printf("x = %d\\n", x); のように書きます。')
        names = [n for sc in s.scopes for n, y in sc.items()] + [n for n, (h, _) in LIBFN.items() if h in s.headers]
        near = closest(t.v, names)
        if near: s.err('%s は宣言されていません' % t.v, t, '%s のことですか?' % near, s.fx(t, near))
        if call: s.err('関数 %s は見つかりません' % t.v, t)
        s.err('変数 %s は宣言されていません' % t.v, t, 'C では、使う前に型を付けて宣言します。例: int %s = 0;' % t.v if s.t.v == '=' else '宣言した { } の外では使えません。', s.fxdecl(t) if s.t.v == '=' else None)

    def fxdecl(s, t):
        """x = 5; に型を付ける直し方"""
        v = s.peek()
        if v.k == 'str': return s.fx(t, 'char %s[]' % t.v)
        if v.k in ('num', 'chr') and s.peek(2).v == ';':
            return s.fx(t, '%s %s' % ('char' if v.k == 'chr' else 'double' if re.search(r'^[^xX]*[.eE]', v.v) else 'int', t.v))

def libsym(name, cache={}):
    if name not in cache:
        pp = Prep(LIBFN[name][1] + ';', {}, set())
        p = Parser(pp.out, [], [{}], [{}], set(MACROS))
        base, _ = p.declspec()
        nt, ty = p.declarator(base)
        sym = Sym('func', name, ty, True)
        sym.py, sym.lib, sym.defined = 'c_' + name, True, True
        cache[name] = sym
    return cache[name]

FMT = re.compile(r'%([-+ #0]*)(\d+|\*)?(\.(?:\d+|\*)?)?(hh|h|ll|l|z|j|t|L)?(?:([diuxXocsfFeEgGaApn%])|(\[\^?\]?[^\]]*\]))?')

# ============================================================ 5. Python コードの生成
# C の関数 1 つを Python の関数 1 つに変換し、exec で実行する。
# & で場所を取られないただの変数は Python の変数に、それ以外は「メモリ」(6 章) に置く。
EXTRA = {}        # 生成コードのファイル名 -> C の行ではない行
DBG = {}          # (生成コードのファイル名, 関数) -> 変数 (止まったときに値を見せるため)
LINEMAP = {}      # 生成コードのファイル名 -> (行の対応表, C のソースの行)
PYNAMES = {}      # Python の変数名 -> C の変数名
TMPLS = []

def ld(t): return 'ld_' + ('ptr' if t.k == 'ptr' else t.k)
def st(t): return 'st_' + ('ptr' if t.k == 'ptr' else t.k)

def wrap(e, k):
    """整数演算の結果 e を型 k の範囲に収める式"""
    size, signed = INTS[k][:2]
    if not signed: return '(%s&%d)' % (e, (1 << size * 8) - 1)
    lo, hi = lohi(k)
    return '(_t if %d<=(_t:=%s)<=%d else ovf(_t,%r))' % (lo, e, hi, k)

class Gen:
    def __init__(s, parser, lines):
        s.p, s.lines, s.out, s.map = parser, lines, [], []
        s.frame, s.globs, s.ctx = None, set(), []
        s.extra = set()          # C の行ではない、準備と後始末の行 (生成コードの行番号)

    def emit(s, ind, text, tok):
        s.out.append(' ' * ind + text)
        s.map.append(tok.line if tok else 0)

    def generate(s, ns):
        for sym in s.p.syms:
            sym.inmem = sym.taken or isagg(sym.ty) or sym.glob and s.p.repl
            PYNAMES[sym.py] = sym.name
            if sym.glob:
                if sym.ty.vla: pass
                elif sym.inmem: sym.off = MEM.galloc(sz(sym.ty), sym.name)
                elif sym.ty.k != 'valist': ns[sym.py] = 0.0 if isflt(sym.ty) else 0
        for f in s.p.funcs: s.func(f)
        top = N('func', T('func', VOID, params=[]), b=N('block', v=s.p.top, a=False), a=[], v=None)
        s.func(top, '_top')
        if s.p.result: s.func(N('func', T('func', VOID, params=[]), b=N('block', v=[N('result', a=s.p.result, tok=s.p.result.tok)], a=False), a=[]), '_res')
        code = '\n'.join(s.out) + '\n'
        fname = '<c:%d>' % len(LINEMAP)
        for f in s.p.funcs:
            DBG[fname, f.v.py] = f.a[:]
            PYFUNC[f.v.py] = f.v
        for sym in s.p.syms: DBG.setdefault((fname, sym.fn), []).append(sym)
        DBG[fname, ''] = s.p.scopes[0]
        LINEMAP[fname] = (s.map, s.lines)
        EXTRA[fname] = s.extra
        exec(compile(code, fname, 'exec'), ns)
        for f in s.p.funcs:
            g = ns[f.v.py]
            MEM.fns[MEM.fnaddr(f.v)] = (lambda *a, g=g, name=f.v.name: nn(g(*a), name)) if f.v.falls else g
        return code

    # ---- 関数
    def slot(s, size):
        """関数のメモリ領域に size バイトの場所を作る (前後に立ち入り禁止の区間を置く)"""
        off = len(s.frame)
        s.frame += b'\2' * size + b'\4' * (16 + -size % 16)
        return off

    def func(s, f, name=None):
        s.frame, s.globs, s.ctx = bytearray(b'\4' * 16), set(), []
        s.rt = f.ty.base
        save = s.out, s.map
        s.out, s.map = [], []
        for p in f.a:
            p.inmem = p.taken or p.ty.k == 'struct'
            PYNAMES[p.py] = p.name
            if p.inmem:
                p.off = s.slot(sz(p.ty))
                s.emit(2, ('cps(fp+%d,%s,%d)' % (p.off, p.py, sz(p.ty)) if p.ty.k == 'struct' else '%s(fp+%d,%s)' % (st(p.ty), p.off, p.py)), f.tok)
        copies = len(s.out)
        s.stmt(f.b, 2)
        if not s.out: s.emit(2, 'pass', f.tok)
        body, bmap = s.out, s.map
        s.out, s.map = save
        if f.v and f.v.name == 'main':
            body.append('  return 0')
            bmap.append(0)
        a = [p.py for p in f.a] + (['*_va'] if f.ty.vararg else [])
        s.emit(0, 'def %s(%s):' % (name or f.v.py, ','.join(a)), f.tok)
        if s.globs: s.emit(1, 'global ' + ','.join(sorted(s.globs)), f.tok)
        if len(s.frame) > 16:
            TMPLS.append(bytes(s.frame))
            s.emit(1, 'fp=enter(TMPLS[%d])' % (len(TMPLS) - 1), f.tok)
            s.extra.add(len(s.out))
        elif any('vla(' in x for x in body): s.emit(1, 'fp=enter(b"")', f.tok)
        else:
            s.out += [x[1:] for x in body]
            s.map += bmap
            return
        s.emit(1, 'try:', f.tok)
        s.extra.update(range(len(s.out), len(s.out) + copies + 1))
        s.out += body
        s.map += bmap
        s.emit(1, 'except ERRS as _e:', f.tok)
        s.emit(2, 'snap(_e)', f.tok)
        s.emit(2, 'raise', f.tok)
        s.emit(1, 'finally: leave(fp)', f.tok)
        s.extra.update(range(len(s.out) - 3, len(s.out) + 1))

    # ---- 文
    def sub(s, n, ind):
        k = len(s.out)
        if n is not None: s.stmt(n, ind)
        if len(s.out) == k: s.emit(ind, 'pass', n and n.tok)

    def jump(s, kind, ind, tok):
        """break / continue。for の continue では、更新の式を実行してから次の回へ進む"""
        vla = None
        for c in reversed(s.ctx):
            if c[0] == 'vla': vla = c[1]
            elif c[0] == 'switch':
                if kind == 'continue':
                    c[2] = True
                    s.emit(ind, c[1] + '=1', tok)
                break
            else:
                if vla: s.emit(ind, 'setsp(%s)' % vla, tok)
                vla = None
                if kind == 'continue': c[1](ind)
                break
        if vla: s.emit(ind, 'setsp(%s)' % vla, tok)
        s.emit(ind, 'break' if c[0] == 'switch' else kind, tok)

    def stmt(s, n, ind):
        op, tok = n.op, n.tok
        if op == 'block':
            if n.a:
                v = uid('_s')
                s.emit(ind, v + '=getsp()', tok)
                s.ctx.append(('vla', v))
            for x in n.v: s.stmt(x, ind)
            if n.a:
                s.ctx.pop()
                s.emit(ind, 'setsp(%s)' % v, tok)
        elif op == 'decls':
            for d in n.v: s.decl(d, ind)
        elif op == 'decl': s.decl(n, ind)
        elif op == 'expr': s.emit(ind, s.void(n.a), tok)
        elif op == 'result':
            e = s.p.rv(n.a) if n.a.ty.k != 'array' else n.a
            s.emit(ind, 'showres(%s,%d)' % (s.val(e), keep(e.ty)), tok)
        elif op == 'if':
            s.emit(ind, 'if %s:' % s.test(n.a), tok)
            s.sub(n.b, ind + 1)
            if n.c is not None:
                s.emit(ind, 'else:', n.c.tok)
                s.sub(n.c, ind + 1)
        elif op in ('while', 'do', 'for'):
            for x in n.v or ():
                s.stmt(x, ind)
            if op == 'do':
                s.emit(ind, 'while True:', tok)
                end = lambda i: s.emit(i, 'if not (%s): break' % s.test(n.a), n.a.tok or tok)
            else:
                s.emit(ind, 'while %s:' % (s.test(n.a) if n.a else 'True'), tok)
                end = (lambda i: s.emit(i, s.void(n.c), tok)) if n.c else lambda i: None
            s.ctx.append(('loop', end))
            s.sub(n.b, ind + 1)
            s.ctx.pop()
            if falls(n.b): end(ind + 1)
        elif op == 'switch':
            m, flag = uid('_m'), uid('_c')
            cases, groups, dflt = {}, [], -1
            for x in n.b.v:
                if x.op == 'case':
                    if not groups or groups[-1]: groups.append([])
                    if x.v is None: dflt = len(groups) - 1
                    else: cases[x.v] = len(groups) - 1
                elif groups: groups[-1].append(x)
                elif x.op == 'decls': s.stmt(x, ind)
            s.emit(ind, '%s=%r.get(%s,%d)' % (m, cases, s.val(n.a), dflt), tok)
            at = len(s.out)
            vla = n.b.a and uid('_s')
            if vla:
                s.emit(ind, vla + '=getsp()', tok)
                s.ctx.append(('vla', vla))
            c = ['switch', flag, False]
            s.emit(ind, 'while %s>=0:' % m, tok)
            s.ctx.append(c)
            for i, g in enumerate(groups):
                s.emit(ind + 1, 'if %s<=%d:' % (m, i), g[0].tok if g else tok)
                s.sub(N('block', v=g, a=False, tok=tok), ind + 2)
            s.emit(ind + 1, 'break', tok)
            s.ctx.pop()
            if c[2]:
                s.out.insert(at, ' ' * ind + flag + '=0')
                s.map.insert(at, tok.line)
                s.emit(ind, 'if %s:' % flag, tok)
                s.jump('continue', ind + 1, tok)
            if vla:
                s.ctx.pop()
                s.emit(ind, 'setsp(%s)' % vla, tok)
        elif op in ('break', 'continue'): s.jump(op, ind, tok)
        elif op == 'return':
            if n.a is None: s.emit(ind, 'return', tok)
            elif n.a.ty.k == 'struct': s.emit(ind, 'return blob(%s,%d)' % (s.val(n.a), sz(n.a.ty)), tok)
            else: s.emit(ind, 'return ' + s.val(n.a), tok)

    def decl(s, d, ind):
        sym, items = d.v
        ty = sym.ty
        if not sym.glob and sym.off is None and sym.inmem and not ty.vla: sym.off = s.slot(sz(ty))
        if ty.vla:
            ty.vn = sym.py + '_n'
            if sym.glob: s.globs |= {sym.py, ty.vn}
            s.emit(ind, '%s=vlen(%s)' % (ty.vn, s.val(ty.vla)), d.tok)
            s.emit(ind, '%s=vla(%s*%d)' % (sym.py, ty.vn, sz(ty.base)), d.tok)
            return
        if items is None:
            if sym.inmem and not sym.glob: s.emit(ind, 'un(fp+%d,%d)' % (sym.off, sz(ty)), d.tok)
            return
        if not sym.inmem:
            if sym.glob: s.globs.add(sym.py)
            s.emit(ind, '%s=%s' % (sym.py, s.val(items[0][2])), d.tok)
            return
        for x in s.inits(sym, items): s.emit(ind, x, d.tok)

    def inits(s, sym, items):
        """初期値: 定数はまとめて書き込み、残りは 1 つずつ代入する"""
        base = str(sym.off) if sym.glob else 'fp+%d' % sym.off
        buf, rest = bytearray(sz(sym.ty)), []
        for off, t, e in items:
            if t.k == 'array': buf[off:off + len(e.v)] = e.v
            elif e.op == 'num': struct.pack_into('<' + FC[t.k], buf, off, e.v)
            elif t.k == 'struct': rest.append('cps(%s+%d,%s,%d)' % (base, off, s.val(e), sz(t)))
            else: rest.append('%s(%s+%d,%s)' % (st(t), base, off, s.val(e)))
        first = 'wri(%s,%r)' % (base, bytes(buf)) if any(buf) else 'zero(%s,%d)' % (base, len(buf))
        return [first] + rest

    # ---- 式
    def addr(s, n):
        """左辺値の場所を (式, 定数) の組で返す"""
        op = n.op
        if op == 'var':
            sym = n.v
            if n.ty.vla: return sym.py, 0
            if sym.glob:
                if sym.off is None: sym.off = MEM.galloc(sz(sym.ty), sym.name)
                return '', sym.off
            return 'fp', sym.off
        if op == 'str': return '', MEM.string(n.v)
        if op == 'deref': return s.val(n.a), 0
        if op == 'member':
            b, c = s.addr(n.a)
            return b, c + n.v
        if op == 'idx':
            b, c = s.addr(n.a)
            t, size = n.a.ty, sz(n.ty)
            if n.b.op == 'num' and t.n and 0 <= n.b.v < t.n: return b, c + n.b.v * size
            x = n.a
            while x.op == 'idx': x = x.a
            name = x.v.name if x.op == 'var' else x.tok.v if x.op == 'member' else '配列'
            lim = t.vn if t.vla else t.n
            e = '(_t if 0<=(_t:=%s)<%s else oob(_t,%s,%r))' % (s.val(n.b), lim, lim, name)
            if size != 1: e += '*%d' % size
            return (b + '+' + e if b else e), c
        if op == 'complit':
            sym = n.a.v
            if not sym.glob and sym.off is None: sym.off = s.slot(sz(sym.ty))
            return '(%s,%s)[-1]' % (','.join(s.inits(sym, n.v)), sym.off if sym.glob else 'fp+%d' % sym.off), 0
        return s.val(n), 0           # struct を返す式

    def adr(s, n):
        b, c = s.addr(n)
        return str(c) if not b else '(%s+%d)' % (b, c) if c else b if b.isidentifier() else '(%s)' % b

    def test(s, n):
        """Python の条件式にする"""
        if n.op == 'cmp': return '%s%s%s' % (s.val(n.a), n.v, s.val(n.b))
        if n.op == 'logic': return '(%s) %s (%s)' % (s.test(n.a), 'and' if n.v == '&&' else 'or', s.test(n.b))
        if n.op == 'not': return 'not (%s)' % s.test(n.a)
        if n.op == 'num': return repr(bool(n.v))
        return s.val(n)

    def void(s, n):
        """値を使わない式"""
        if n.op == 'opassign' and n.v:
            n = N('opassign', n.ty, n.a, n.b, n.c, v=False, tok=n.tok)
        if n.op == 'call': return s.call(n)
        if n.op == 'comma': return '(%s,%s)' % (s.void(n.a), s.void(n.b))
        r = s.val(n)
        return r

    def conv(s, e, a, b):
        if b.k == 'void': return e
        if b.k == 'bool': return '(1 if %s else 0)' % e
        if isint(b):
            if isflt(a): return 'f2i(%s,%r)' % (e, b.k)
            if isptr(a): lo, hi = 0, 2 ** 64
            else: lo, hi = lohi(a.k)
            l, h = lohi(b.k)
            if l <= lo and hi <= h: return e
            mask = (1 << sz(b) * 8) - 1
            return '(%s&%d)' % (e, mask) if l == 0 else '((%s+%d&%d)-%d)' % (e, -l, mask, -l)
        if isflt(b):
            if isint(a): e = 'float(%s)' % e
            return 'f32(%s)' % e if b.k == 'float' and a.k != 'float' else e
        return e

    def call(s, n):
        f, args = n.a, [s.val(a) for a in n.v]
        if f.op == 'fnaddr': f = N('var', f.ty.base, v=f.v)
        if f.op == 'var' and f.v.kind == 'func': return '%s(%s)' % (f.v.py, ','.join(args))
        return 'fnp(%s)(%s)' % (s.val(f), ','.join(args))

    def val(s, n):
        op, ty = n.op, n.ty
        if op == 'num':
            if isflt(ty):
                if n.v != n.v: return 'NAN'
                if n.v in (math.inf, -math.inf): return 'INF' if n.v > 0 else '(-INF)'
                return repr(float(n.v)) if n.v >= 0 else '(%r)' % float(n.v)
            return str(n.v) if n.v >= 0 else '(%d)' % n.v
        if op in ('var', 'deref', 'idx', 'member', 'str', 'complit'):
            if op == 'var' and n.v.kind == 'func': return str(MEM.fnaddr(n.v))
            if op == 'var' and not n.v.inmem:
                if n.v.glob: s.globs.add(n.v.py)
                return n.v.py
            a = s.adr(n)
            return a if isagg(ty) else '%s(%s)' % (ld(ty), a)
        if op in ('decay', 'addr'): return s.adr(n.a)
        if op == 'fnaddr': return str(MEM.fnaddr(n.v))
        if op == 'tmp': return n.v
        if op == 'cast': return s.conv(s.val(n.a), n.a.ty, ty)
        if op == 'assign':
            if ty.k == 'struct': return 'cps(%s,%s,%d)' % (s.adr(n.a), s.val(n.b), sz(ty))
            if n.a.op == 'var' and not n.a.v.inmem:
                if n.a.v.glob: s.globs.add(n.a.v.py)
                return '(%s:=%s)' % (n.a.v.py, s.val(n.b))
            return '%s(%s,%s)' % (st(ty), s.adr(n.a), s.val(n.b))
        if op == 'opassign':
            reg = n.a.op == 'var' and not n.a.v.inmem
            if reg:
                v = n.a.v.py
                if n.a.v.glob: s.globs.add(v)
                n.c.v = v
                if not n.v: return '(%s:=%s)' % (v, s.val(n.b))
                o = uid('_b')
                return '((%s:=%s),(%s:=%s))[0]' % (o, v, v, s.val(n.b))
            a = uid('_a')
            if not n.v:
                n.c.v = '%s(%s)' % (ld(ty), a)
                return '%s((%s:=%s),%s)' % (st(ty), a, s.adr(n.a), s.val(n.b))
            o = uid('_b')
            n.c.v = '(%s:=%s(%s))' % (o, ld(ty), a)
            return '(%s((%s:=%s),%s),%s)[1]' % (st(ty), a, s.adr(n.a), s.val(n.b), o)
        if op in ('cmp', 'logic', 'not'): return '(1 if %s else 0)' % s.test(n)
        if op == 'cond': return '(%s if %s else %s)' % (s.val(n.a), s.test(n.c), s.val(n.b))
        if op == 'comma': return '(%s,%s)[1]' % (s.void(n.a), s.val(n.b))
        if op == 'call':
            e = s.call(n)
            if n.a.op == 'var' and n.a.v.kind == 'func' and n.a.v.falls: e = 'nn(%s,%r)' % (e, n.a.v.name)
            return 'unb(fp+%d,%s)' % (s.slot(sz(ty)), e) if ty.k == 'struct' else e
        if op == 'ptradd':
            e = s.val(n.b)
            if n.b.op == 'num': return '(%s%+d)' % (s.val(n.a), n.b.v * n.v)
            return '(%s+%s%s)' % (s.val(n.a), e, '*%d' % n.v if n.v != 1 else '')
        if op == 'ptrdiff': return '((%s-%s)//%d)' % (s.val(n.a), s.val(n.b), n.v)
        if op == 'neg': return '(-%s)' % s.val(n.a) if isflt(ty) else wrap('-' + s.val(n.a), ty.k)
        if op == 'bitnot': return wrap('~' + s.val(n.a), ty.k) if not INTS[ty.k][1] else '(~%s)' % s.val(n.a)
        if op == 'vlasize': return '(%s*%d)' % (n.v.vn or 'vlen(%s)' % s.val(n.v.vla), sz(n.v.base))
        if op == 'assert': return '(0 if %s else asrt(%r,%d))' % (s.test(n.a), n.v, n.tok.line)
        if op == 'va_start': return '(%s:=iter(_va))' % n.a.v.py
        if op == 'va_end': return '0'
        if op == 'va_arg': return 'vaarg(%s,%r)' % (n.a.v.py, 'f' if isflt(ty) else 'i')
        if op == 'va_copy': return '(_l:=list(%s),(%s:=iter(_l)),(%s:=iter(_l)))' % (n.b.v.py, n.b.v.py, n.a.v.py)
        if op == 'bin':
            a, b, o = s.val(n.a), s.val(n.b), n.v
            if isflt(ty):
                if o == '/': e = 'fdiv(%s,%s)' % (a, b) if n.b.op != 'num' or not n.b.v else '(%s/%s)' % (a, b)
                else: e = '(%s%s%s)' % (a, o, b)
                return 'f32(%s)' % e if ty.k == 'float' else e
            if o in '&|^': return '(%s%s%s)' % (a, o, b)
            signed = INTS[ty.k][1]
            if o in '/%':
                if not signed: return '(%s%s%s)' % (a, '//' if o == '/' else '%', b)
                if n.b.op == 'num' and n.b.v > 0:
                    return ('(_t//{0} if (_t:={1})>=0 else -(-_t//{0}))' if o == '/' else '(_t%{0} if (_t:={1})>=0 else -(-_t%{0}))').format(b, a)
                return ('wrapc(idiv(%s,%s),%r)' % (a, b, ty.k)) if o == '/' else 'imod(%s,%s)' % (a, b)
            if o in ('<<', '>>'):
                bits = sz(ty) * 8
                if n.b.op != 'num' or not 0 <= n.b.v < bits: b = 'shc(%s,%d)' % (b, bits)
                return wrap('(%s<<%s)' % (a, b), ty.k) if o == '<<' else '(%s>>%s)' % (a, b)
            return wrap('%s%s%s' % (a, o, b), ty.k)
        raise CError('内部エラー: ' + op)

# ============================================================ 6. メモリ
# 64 MB の bytearray を本物のメモリに見立てる。1 バイトごとに「状態」を記録し、
# C では黙って壊れる間違い (範囲外、解放済み、未初期化など) をその場で見つける。
MSIZE = 1 << 26
M = bytearray(MSIZE)          # 中身
V = bytearray(MSIZE)          # 状態: 0 何もない 1 使える 2 未初期化 3 free 済み 4 すき間 5 終わった関数 6 読み取り専用
GBASE, SBASE, HBASE = 0x10000, 0x1000000, 0x1800000      # グローバル, スタック, ヒープの開始位置
SP = SBASE
FC = {k: v[3] for k, v in INTS.items()}
FC.update({k: v[1] for k, v in FLTS.items()})
FC['ptr'] = 'q'
TYPES_KEEP = []
def keep(t):
    TYPES_KEEP.append(t)
    return len(TYPES_KEEP) - 1

_mv = memoryview(M)
VW = {1: V, 2: memoryview(V).cast('H'), 4: memoryview(V).cast('I'), 8: memoryview(V).cast('Q')}
def _accessors():
    for k, c in FC.items():
        n = struct.calcsize('<' + c)
        sh, ones, twos = n.bit_length() - 1, int('01' * n, 16), int('02' * n, 16)
        view, state = _mv.cast(c) if c != 'B' else M, VW[n]
        src = '''
def ld_{k}(a):
    try:
        if {al}S[a>>{sh}]=={one}: return D[a>>{sh}]
    except IndexError: pass
    return slow_ld(a,{k!r})
def st_{k}(a,v):
    try:
        if {al}(S[a>>{sh}]=={one} or S[a>>{sh}]=={two}):
            S[a>>{sh}]={one}
            D[a>>{sh}]=v
            return v
    except IndexError: pass
    return slow_st(a,v,{k!r})
'''.format(k=k, al='not a&%d and ' % (n - 1) if n > 1 else '', sh=sh, one=ones, two=twos)
        env = {'S': state, 'D': view, 'slow_ld': slow_ld, 'slow_st': slow_st}
        exec(compile(src.replace('>>0', ''), '<mem>', 'exec'), env)
        globals()['ld_' + k], globals()['st_' + k] = env['ld_' + k], env['st_' + k]

def slow_ld(a, k):
    c = '<' + FC[k]
    return struct.unpack(c, rd(a, struct.calcsize(c)))[0]
def slow_st(a, v, k):
    wr(a, struct.pack('<' + FC[k], v))
    return v

def rd(a, n):
    """a から n バイト読む"""
    if n and (a < 0 or a + n > MSIZE or V[a:a + n].translate(None, b'\1\6')): fault(a, n, False)
    return bytes(M[a:a + n])
def wr(a, data):
    n = len(data)
    if n and (a < 0 or a + n > MSIZE or V[a:a + n].translate(None, b'\1\2')): fault(a, n, True)
    M[a:a + n] = data
    V[a:a + n] = b'\1' * n
def wri(a, data):
    M[a:a + len(data)] = data
    V[a:a + len(data)] = b'\1' * len(data)
def zero(a, n): wri(a, bytes(n))
def un(a, n): V[a:a + n] = b'\2' * n
def cps(d, src, n):
    """struct のコピー (未初期化のメンバーは、未初期化のまま写す)"""
    return unb(d, blob(src, n))
def blob(a, n):
    if a < 0 or a + n > MSIZE or V[a:a + n].translate(None, b'\1\2\6'): fault(a, n, False, b'\1\2\6')
    return bytes(M[a:a + n]), bytes(V[a:a + n]).replace(b'\6', b'\1')
def unb(a, b):
    n = len(b[0])
    if a < 0 or a + n > MSIZE or V[a:a + n].translate(None, b'\1\2'): fault(a, n, True)
    M[a:a + n], V[a:a + n] = b
    return a

def fault(a, n, write, ok=None, strlen=False):
    act = '書き込もう' if write else '読もう'
    if 0 <= a < 4096 or -4096 < a < 0:
        raise CRun('NULL ポインタの指す先を%sとしました' % act, 'どこも指していないポインタに * や -> や [ ] は使えません。先に if (p != NULL) で確かめます。')
    ok = ok or (b'\1\2' if write else b'\1\6')
    i = a
    while 0 <= i < min(a + n, MSIZE) and V[i] in ok: i += 1
    s = V[i] if 0 <= i < MSIZE else 0
    if 4096 <= a < GBASE: raise CRun('関数の場所を、データとして%sとしました' % act)
    if s == 2:
        raise CRun('まだ値を入れていないメモリを読もうとしました', '文字列の終わりの \'\\0\' を忘れていませんか?' if strlen else
                   '宣言しただけの変数や配列、malloc した直後のメモリには、でたらめな値が入っています。先に値を入れましょう。')
    if s == 3: raise CRun('free したあとのメモリを%sとしました' % act, 'free(p) のあとは p を使えません。p = NULL; としておくと安全です。')
    if s == 5: raise CRun('すでに終わった関数のローカル変数を%sとしました' % act, 'ローカル変数は関数が終わると消えます。malloc を使うか、呼び出し元で用意します。')
    if s == 6: raise CRun('書きかえられない文字列を変更しようとしました', 'char *s = "abc"; ではなく char s[] = "abc"; とすると変更できます。')
    if s == 4:
        raise CRun('配列や変数の範囲の外を%sとしました' % act, MEM.near(i) or ('文字列の終わりの \'\\0\' を忘れていませんか?' if strlen else
                   '番号や長さが大きすぎないか確かめましょう。文字列には \'\\0\' の分も 1 バイト必要です。'))
    raise CRun('使ってはいけない場所 (0x%x) を%sとしました' % (a & (2 ** 64 - 1), act), 'ポインタに正しい場所が入っているか確かめましょう。')

class Mem:
    def __init__(s):
        s.g, s.strs, s.fns, s.fna = GBASE, {}, {}, {}
        s.blocks, s.freed, s.top, s.end = {}, set(), HBASE, MSIZE - 64
    def galloc(s, n, name=''):
        a = s.g
        s.g += n + 16 + -n % 16
        if s.g > SBASE: raise CError('グローバル変数が大きすぎます (合計 15 MB まで)')
        V[a:s.g] = b'\1' * n + b'\4' * (s.g - a - n)
        return a
    def string(s, b):
        if b not in s.strs:
            s.strs[b] = a = s.galloc(len(b) + 1)
            M[a:a + len(b)] = b
            V[a:a + len(b) + 1] = b'\6' * (len(b) + 1)
        return s.strs[b]
    def fnaddr(s, sym):
        if sym.py not in s.fna:
            a = s.fna[sym.py] = 4096 + 16 * len(s.fna)
            if sym.lib: s.fns[a] = globals()[sym.py]
        return s.fna[sym.py]
    def malloc(s, n, fill=None):
        if n < 0 or n > MSIZE: return 0
        need = n + 16 + -n % 16
        if s.top + need > s.end:
            # 使い切ったら、生きているブロックの間で一番広いすき間を探す
            best, prev = (0, 0), HBASE
            for a in sorted(s.blocks) + [MSIZE - 64]:
                best = max(best, (a - prev, prev))
                if a in s.blocks: prev = a + s.blocks[a][0] + 16 + -s.blocks[a][0] % 16
            if best[0] < need: return 0
            s.top, s.end = best[1], best[1] + best[0]
        a = s.top
        s.top += need
        V[a:a + need] = (b'\2' if fill is None else b'\1') * n + b'\4' * (need - n)
        if fill is not None: M[a:a + n] = bytes(n)
        s.blocks[a] = (n, cline())
        s.freed.discard(a)
        return a
    def free(s, p):
        if p == 0: return
        if p not in s.blocks:
            if p in s.freed: raise CRun('同じメモリを 2 回 free しました', '1 回の malloc に free は 1 回だけです。')
            raise CRun('malloc で確保したのではない場所を free しようとしました', 'free に渡せるのは、malloc / calloc / realloc が返したアドレスそのものだけです。')
        n = s.blocks.pop(p)[0]
        V[p:p + n] = b'\3' * n
        s.freed.add(p)
    def near(s, i):
        for a, (n, ln) in s.blocks.items():
            if a <= i < a + n + 32: return '%d行目で確保した %d バイトの領域から、はみ出しています。malloc の大きさは足りていますか? (例: malloc(n * sizeof(int)))' % (ln, n)
MEM = Mem()
_accessors()

def enter(tmpl):
    global SP
    fp, e = SP, SP + len(tmpl)
    if e > HBASE - 16: raise RecursionError
    V[fp:e] = tmpl
    SP = e
    return fp
def leave(fp):
    global SP
    if SP > fp: V[fp:SP] = b'\5' * (SP - fp)
    SP = fp
def getsp(): return SP
def setsp(a): leave(a)
def vlen(n):
    if n <= 0: raise CRun('配列の要素数が %d になっています' % n, '1 以上でなければなりません。')
    return n
def vla(n):
    return enter(b'\2' * n + b'\4' * (16 + -n % 16)) if n < HBASE - SP else enter(range(n))

# ---- 生成コードから呼ばれる小さな道具
WARNED = set()
def cframe():
    f = sys._getframe(1)
    while f and not f.f_code.co_filename.startswith('<c:'): f = f.f_back
    return f
def cline():
    f = cframe()
    return LINEMAP[f.f_code.co_filename][0][f.f_lineno - 1] if f else 0
def rtwarn(msg, hint):
    """実行中の注意。同じ行では 1 回だけ出す"""
    f = cframe()
    if not f: return
    ln = cline()
    if (f.f_code.co_filename, ln, hint) in WARNED: return
    WARNED.add((f.f_code.co_filename, ln, hint))
    show('注意', msg, LINEMAP[f.f_code.co_filename][1], ln, None, hint)
def ovf(v, k):
    w = wrapc(v, k)
    rtwarn('計算結果 %d は %s 型に入りきらず、%d になりました (オーバーフロー)' % (v, CNAME.get(k, k), w),
           'Python の整数は無限に大きくなれますが、C の %s は %d バイトしかありません。%s' % (CNAME.get(k, k), INTS[k][0], 'long long を使うともっと大きな数を扱えます。' if k == 'int' else ''))
    return w
def oob(i, n, name):
    raise CRun('配列 %s の範囲外です (番号 %d、使えるのは 0〜%d)' % (name, i, n - 1),
               'Python の a[-1] (最後の要素) は C にはありません。' if i < 0 else '要素数が %d なら、最後の番号は %d です。for の条件が <= になっていませんか?' % (n, n - 1))
def idiv(a, b):
    r = abs(a) // abs(b)
    return r if (a < 0) == (b < 0) else -r
def imod(a, b):
    r = abs(a) % abs(b)
    return -r if a < 0 else r
def shc(n, bits):
    if 0 <= n < bits: return n
    raise CRun('シフトする量 %d が正しくありません (0〜%d)' % (n, bits - 1))
def fdiv(a, b):
    try: return a / b
    except ZeroDivisionError: return math.nan if a == 0 or a != a else math.copysign(math.inf, a) * math.copysign(1, b)
_sf = struct.Struct('f')
def f32(v):
    try: return _sf.unpack(_sf.pack(v))[0]
    except OverflowError: return math.copysign(math.inf, v)
def f2i(v, k):
    lo, hi = lohi(k)
    if v == v and abs(v) != math.inf and lo <= (i := int(v)) <= hi: return i
    rtwarn('小数 %r は %s 型の範囲に入りません' % (v, CNAME.get(k, k)), '範囲外の値を整数に変えたときの結果は決まっていません。')
    return lo if INTS[k][1] else wrapc(int(v), k) if v == v and abs(v) != math.inf else 0
def fnp(a):
    f = MEM.fns.get(a)
    if f: return f
    raise CRun('NULL の関数ポインタを呼び出しました' if a == 0 else '関数ポインタが正しい関数を指していません')
def nn(v, name):
    if v is None: raise CRun('関数 %s が return しないまま終わったので、値がありません' % name, 'すべての道すじで return を書きましょう。')
    return v
def asrt(text, line): raise CRun('assert が失敗しました: %s' % text, 'ここでは「%s」が成り立つはずでした。' % text)
def vaarg(ap, kind):
    try: v = next(ap)
    except StopIteration: raise CRun('va_arg で取り出す引数がもうありません')
    if isinstance(v, float) != (kind == 'f'): raise CRun('va_arg の型が、渡された引数の型と違います')
    return v

# ============================================================ 7. 標準ライブラリ
# ---- 出力と入力
OUT = []
LASTCH = ['\n']         # 最後に画面へ出した文字
TTY = sys.stdout.isatty()
def out(text):
    """text は 1 文字 = 1 バイトの文字列"""
    OUT.append(text)
    if TRACE[0]: TRACE[0].text += text
    if len(OUT) > 2000 or TTY and '\n' in text: flush()
def flush():
    if not OUT: return
    data = ''.join(OUT).encode('latin-1')
    LASTCH[0] = '\n' if data[-1:] in (b'\n', b'') else '.'
    OUT.clear()
    try:
        sys.stdout.buffer.write(data)
        sys.stdout.buffer.flush()
    except BrokenPipeError:
        os._exit(0)

class Stream:
    def __init__(s, f, mode='r', std=False):
        s.f, s.mode, s.buf, s.p, s.eof, s.std = f, mode, b'', 0, False, std
        s.text, s.cut = std, 0       # text: 行末の \r\n を \n として読む, cut: そのとき減ったバイト数
    def getc(s):
        if s.p >= len(s.buf):
            if s.mode == 'w': raise CRun('書き込み用に開いたファイルからは読めません', 'fopen の "w" を "r" にします。')
            if s.std: flush()
            s.buf, s.p = s.f.readline(), 0
            s.cut = 0
            if s.text and s.buf[-2:] == b'\r\n': s.buf, s.cut = s.buf[:-2] + b'\n', 1
            if not s.buf:
                s.eof = True
                return -1
        s.p += 1
        return s.buf[s.p - 1]
    def ungetc(s, c):
        if c < 0: return
        s.eof = False
        if s.p and s.buf[s.p - 1] == c: s.p -= 1
        else: s.buf, s.p = bytes([c]) + s.buf[s.p:], 0
    def sync(s):
        if s.p < len(s.buf): s.f.seek(s.p - len(s.buf) - s.cut, 1)
        s.buf, s.p = b'', 0
    def write(s, text):
        if s.mode == 'r': raise CRun('読み込み用に開いたファイルには書けません', 'fopen の "r" を "w" (上書き) か "a" (追記) にします。')
        if s.mode == '+': s.sync()
        s.f.write(text.encode('latin-1'))
class Out(Stream):
    def write(s, text): out(text)
class Err(Stream):
    def write(s, text):
        flush()
        sys.stderr.buffer.write(text.encode('latin-1'))
        sys.stderr.buffer.flush()
class StrIn(Stream):
    def __init__(s, b): Stream.__init__(s, None); s.buf = b
    def getc(s):
        if s.p >= len(s.buf):
            s.eof = True
            return -1
        s.p += 1
        return s.buf[s.p - 1]
STDIN = Stream(sys.stdin.buffer, std=True)
FILES = {1: STDIN, 2: Out(None, 'w'), 3: Err(None, 'w')}
def file(p):
    f = FILES.get(p)
    if f: return f
    raise CRun('ファイルが開けていません (FILE * が NULL です)' if p == 0 else 'すでに閉じたファイルか、正しくない FILE * です',
               'fopen のあとは if (fp == NULL) で、開けたかどうかを必ず確かめます。' if p == 0 else None)

def cbytes(a):
    """場所 a から '\\0' の手前までを読む"""
    if not 4096 <= a < MSIZE: fault(a, 1, False)
    e = M.find(0, a)
    if e < 0 or V[a:e + 1].translate(None, b'\1\6'): fault(a, (e if e >= 0 else MSIZE) + 1 - a, False, strlen=True)
    return bytes(M[a:e])
def cstr(a): return cbytes(a).decode('latin-1')
def puts_to(a, b): wr(a, b + b'\0')

FMTC = {}
def parsefmt(text):
    r, p = [], 0
    for m in FMT.finditer(text):
        if m.start() > p: r.append(text[p:m.start()])
        p = m.end()
        fl, w, pr, ln, c, _ = m.groups()
        if c == '%': r.append('%')
        elif not c: raise CRun('書式 %s が正しくありません' % m.group())
        else:
            stars = (w == '*') + (pr == '.*')
            size = {'hh': 1, 'h': 2, 'l': 8, 'll': 8, 'z': 8, 'j': 8, 't': 8}.get(ln, 4)
            r.append((fl, w or '', pr or '', c, stars, size * 8))
    if p < len(text): r.append(text[p:])
    return r

def cformat(fmt, args):
    text = cstr(fmt)
    spec = FMTC.get(text)
    if spec is None: spec = FMTC[text] = parsefmt(text)
    r, it = [], iter(args)
    for x in spec:
        if x.__class__ is str:
            r.append(x)
            continue
        fl, w, pr, c, stars, bits = x
        try:
            if stars:
                if w == '*':
                    n = next(it)
                    if n < 0: fl, n = fl + '-', -n
                    w = str(n)
                if pr == '.*':
                    n = next(it)
                    pr = '.%d' % n if n >= 0 else ''
            v = next(it)
        except StopIteration: raise CRun('printf の書式に対応する値が足りません')
        if c in 'diuxXo':
            if isinstance(v, float): raise CRun('%%%s に小数が渡されました' % c)
            v &= (1 << bits) - 1
            if c in 'di' and v >> (bits - 1): v -= 1 << bits
            if c in 'uxXo': fl = fl.replace('+', '').replace(' ', '')    # 符号は符号付きの整数だけ
            if c == 'u': c = 'd'
            if '#' in fl and (v == 0 or c == 'o'):
                fl = fl.replace('#', '')
                n = len('%o' % v) + 1    # 先頭に 0 がつく長さ
                if v and pr: pr = '.%d' % max(n, int(pr[1:] or 0))
                elif v and not ('0' in fl and '-' not in fl and int(w or 0) >= n): pr = '.%d' % n
            if pr:
                fl = fl.replace('0', '')
                if pr == '.': pr = '.0'
                if v == 0 and pr == '.0': c, v, pr = 's', '', ''
        elif c in 'fFeEgG':
            if not isinstance(v, float): raise CRun('%%%s に整数が渡されました' % c)
            if v != v or v in (math.inf, -math.inf): fl = fl.replace('0', '')
        elif c == 'c': c, v, pr = 's', chr(v & 255), ''
        elif c == 's':
            if v == 0: raise CRun('%s に NULL が渡されました')
            if pr:
                n, b = int(pr[1:] or 0), b''
                while len(b) < n:
                    ch = rd(v + len(b), 1)
                    if ch == b'\0': break
                    b += ch
                v = b.decode('latin-1')
            else: v = cstr(v)
        elif c == 'p': c, v = 's', hex(v) if v else '(nil)'
        elif c in 'aA': c, v = 's', v.hex()
        else: raise CRun('%%%s には対応していません' % c)
        r.append(('%' + fl + w + pr + c) % v)
    return ''.join(r)

def c_printf(f, *a):
    t = cformat(f, a)
    out(t)
    return len(t)
def c_vprintf(f, ap): return c_printf(f, *ap)
def c_fprintf(p, f, *a):
    t = cformat(f, a)
    file(p).write(t)
    return len(t)
def c_vfprintf(p, f, ap): return c_fprintf(p, f, *ap)
def c_sprintf(d, f, *a):
    b = cformat(f, a).encode('latin-1')
    puts_to(d, b)
    return len(b)
def c_vsprintf(d, f, ap): return c_sprintf(d, f, *ap)
def c_snprintf(d, n, f, *a):
    b = cformat(f, a).encode('latin-1')
    if n: puts_to(d, b[:n - 1])
    return len(b)
def c_vsnprintf(d, n, f, ap): return c_snprintf(d, n, f, *ap)
def c_puts(a):
    out(cstr(a) + '\n')
    return 1
def c_putchar(c):
    out(chr(c & 255))
    return c & 255
def c_getchar(): return STDIN.getc()
def c_fgetc(p): return file(p).getc()
c_getc = c_fgetc
def c_ungetc(c, p):
    file(p).ungetc(c)
    return c
def c_fputc(c, p):
    file(p).write(chr(c & 255))
    return c & 255
c_putc = c_fputc
def c_fputs(a, p):
    file(p).write(cstr(a))
    return 1
def c_fgets(d, n, p):
    f, b = file(p), bytearray()
    while len(b) < n - 1:
        c = f.getc()
        if c < 0: break
        b.append(c)
        if c == 10: break
    if not b: return 0
    puts_to(d, b)
    return d
def c_fopen(name, mode):
    n, m = cbytes(name).decode('utf-8', 'surrogateescape'), cstr(mode)
    if not re.match(r'[rwa]b?\+?b?$', m): raise CRun('fopen のモード "%s" は正しくありません' % m, '"r" 読む, "w" 書く (上書き), "a" 追記')
    try: f = open(n, m.replace('b', '') .replace('+', '') + 'b' + ('+' if '+' in m else ''))
    except OSError: return 0
    k = max(FILES) + 1 if len(FILES) > 3 else 16
    FILES[k] = Stream(f, '+' if '+' in m else 'r' if m[0] == 'r' else 'w')
    FILES[k].text = os.name == 'nt' and 'b' not in m      # Windows のテキストファイル
    return k
def c_fclose(p):
    f = file(p)
    if f.f and not f.std: f.f.close()
    del FILES[p]
    return 0
def c_feof(p): return int(file(p).eof)
def c_ferror(p): return 0 * bool(file(p))
def c_fflush(p):
    if p <= 2: flush()
    elif file(p).f: file(p).f.flush()
    return 0
def c_fseek(p, off, wh):
    f = file(p)
    if f.mode != 'w': f.sync()
    f.f.seek(off, wh)
    f.eof = False
    return 0
def c_rewind(p): c_fseek(p, 0, 0)
def c_ftell(p):
    f = file(p)
    return f.f.tell() - (len(f.buf) - f.p + f.cut if f.p < len(f.buf) else 0)
def c_fread(d, size, n, p):
    f, b = file(p), bytearray()
    while len(b) < size * n:
        c = f.getc()
        if c < 0: break
        b.append(c)
    wr(d, bytes(b))
    return len(b) // size if size else 0
def c_fwrite(d, size, n, p):
    file(p).write(blob(d, size * n)[0].decode('latin-1'))
    return n
def c_perror(a): FILES[3].write(cstr(a) + ': error\n')
def c_remove(a):
    try: os.remove(cbytes(a).decode('utf-8', 'surrogateescape'))
    except OSError: return -1
    return 0

SPACE = b' \t\n\r\v\f'
NUMCH = {'d': rb'[+-]?\d*', 'i': rb'[+-]?(0[xX]?[0-9a-fA-F]*|\d*)', 'x': rb'[+-]?(0[xX])?[0-9a-fA-F]*', 'o': rb'[+-]?[0-7]*',
         'f': rb'[+-]?(\d*\.?\d*([eE]?|[eE][+-]?\d*)|i|in|inf|n|na|nan)'}
NUMCH = {k: re.compile(v + rb'\Z') for k, v in NUMCH.items()}
def cscan(f, fmt, args):
    """scanf の本体"""
    text, i, n, it = cstr(fmt), 0, 0, iter(args)
    def skip():
        c = f.getc()
        while c >= 0 and c in SPACE: c = f.getc()
        f.ungetc(c)
        return c
    while i < len(text):
        if text[i].isspace():
            i += 1
            skip()
            continue
        m = FMT.match(text, i)
        if not m or m.group() == '%%':
            want = text[i]
            i += 2 if m else 1
            if m: skip()
            c = f.getc()
            if c != ord(want):
                f.ungetc(c)
                return n if n or c >= 0 else -1
            continue
        i = m.end()
        fl, w, _, ln, c, st = m.groups()
        skipit = w == '*'
        w = int(w) if w and w != '*' else 0
        if c not in ('c', 'n') and not st and skip() < 0: return n or -1
        b = bytearray()
        if c == 'n': raise CRun('scanf の %n には対応していません')
        if c == 'c' or c == 's' or st:
            if st:
                neg, body = st[1] == '^', st[2:-1] if st[1] == '^' else st[1:-1]
                body = re.sub(r'(.)-(.)', lambda g: ''.join(map(chr, range(ord(g.group(1)), ord(g.group(2)) + 1))), body)
                ok = lambda x: (chr(x) in body) != neg
            else: ok = (lambda x: True) if c == 'c' else lambda x: x not in SPACE
            lim = w or (1 if c == 'c' else 1 << 30)
            while len(b) < lim:
                x = f.getc()
                if x < 0: break
                if not ok(x):
                    f.ungetc(x)
                    break
                b.append(x)
            if not b: return n if n or not f.eof else -1
            if not skipit:
                wr(next(it), bytes(b) + (b'' if c == 'c' else b'\0'))
                n += 1
            continue
        kind = {'u': 'd', 'X': 'x'}.get(c, c if c in 'dixo' else 'f')
        while not w or len(b) < w:
            x = f.getc()
            if x < 0 or not NUMCH[kind].match(bytes(b) + bytes([x])):
                f.ungetc(x)
                break
            b.append(x)
        t = b.decode()
        try:
            v = float(re.sub(r'[eE][+-]?$', '', t)) if kind == 'f' else int(t, {'d': 10, 'x': 16, 'o': 8}.get(kind) or (16 if 'x' in t.lower() else 8 if t.lstrip('+-')[:1] == '0' else 10))
        except ValueError: return n
        if skipit: continue
        p = next(it)
        if kind == 'f': (st_double if ln in ('l', 'L') else st_float)(p, v if ln in ('l', 'L') else f32(v))
        else:
            k = {'hh': 'char', 'h': 'short', 'l': 'long', 'll': 'llong', 'z': 'long', 'j': 'long', 't': 'long'}.get(ln, 'int')
            globals()['st_' + k](p, wrapc(v, k))
        n += 1
    return n
def c_scanf(f, *a): return cscan(STDIN, f, a)
def c_fscanf(p, f, *a): return cscan(file(p), f, a)
def c_sscanf(b, f, *a): return cscan(StrIn(cbytes(b)), f, a)

# ---- stdlib.h
def c_malloc(n): return MEM.malloc(n)
def c_calloc(n, size): return MEM.malloc(n * size, 0)
def c_free(p): MEM.free(p)
def c_realloc(p, n):
    if p == 0: return MEM.malloc(n)
    if p not in MEM.blocks: MEM.free(p)
    old = MEM.blocks[p][0]
    a = MEM.malloc(n)
    if a:
        k = min(old, n)
        M[a:a + k], V[a:a + k] = M[p:p + k], V[p:p + k]
        MEM.free(p)
    return a
RNG = random.Random(1)
def c_rand(): return RNG.getrandbits(31)
def c_srand(n): RNG.seed(n)
def c_exit(n): raise CExit(n)
def c_abort(): raise CRun('abort() が呼ばれました')
def c_abs(n): return wrapc(abs(n), 'int')
def c_labs(n): return wrapc(abs(n), 'long')
c_llabs = c_labs
def _toint(a, base, k):
    t = cstr(a)
    m = re.match(r'[ \t\n\r\v\f]*([+-]?)', t)
    p = m.end()
    if base in (0, 16) and re.match('0[xX][0-9a-fA-F]', t[p:]): base, p = 16, p + 2
    elif base == 0: base = 8 if t[p:p + 1] == '0' else 10
    q_, v = p, 0
    while q_ < len(t):
        d = '0123456789abcdefghijklmnopqrstuvwxyz'.find(t[q_].lower())
        if not 0 <= d < base: break
        v, q_ = v * base + d, q_ + 1
    lo, hi = lohi(k)
    v = -v if m.group(1) == '-' else v
    return (min(max(v, lo), hi) if INTS[k][1] else wrapc(v, k)), (a + q_ if q_ > p else a)
def c_atoi(a): return wrapc(_toint(a, 10, 'long')[0], 'int')
def c_atol(a): return _toint(a, 10, 'long')[0]
def _strto(k):
    def f(a, endp, base):
        v, e = _toint(a, base, k)
        if endp: st_ptr(endp, e)
        return v
    return f
c_strtol, c_strtoll, c_strtoul = _strto('long'), _strto('llong'), _strto('ulong')
def c_strtod(a, endp):
    m = re.match(r'[ \t\n\r\v\f]*([+-]?(?:(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?|inf|nan))', cstr(a), re.I)
    if endp: st_ptr(endp, a + m.end() if m else a)
    return float(m.group(1)) if m else 0.0
def c_atof(a): return c_strtod(a, 0)
def c_qsort(base, n, size, f):
    f = fnp(f)
    items = [blob(base + i * size, size) for i in range(n)]
    order = sorted(range(n), key=functools.cmp_to_key(lambda i, j: f(base + i * size, base + j * size)))
    for i, j in enumerate(order): unb(base + i * size, items[j])
def c_bsearch(key, base, n, size, f):
    f, lo, hi = fnp(f), 0, n
    while lo < hi:
        m = (lo + hi) // 2
        r = f(key, base + m * size)
        if r == 0: return base + m * size
        lo, hi = (lo, m) if r < 0 else (m + 1, hi)
    return 0

# ---- string.h
def c_strlen(a): return len(cbytes(a))
def c_strcpy(d, a):
    puts_to(d, cbytes(a))
    return d
def _upto(a, n):
    """最大 n バイト、'\\0' の手前まで"""
    e = M.find(0, a, a + n) if a >= 4096 else a
    return rd(a, n if e < 0 else e - a) if a >= 4096 or not n else fault(a, n, False)
def c_strncpy(d, a, n):
    wr(d, _upto(a, n).ljust(n, b'\0'))
    return d
def c_strcat(d, a):
    puts_to(d + len(cbytes(d)), cbytes(a))
    return d
def c_strncat(d, a, n):
    puts_to(d + len(cbytes(d)), _upto(a, n))
    return d
def _cmp(a, b): return (a > b) - (a < b)
def c_strcmp(a, b): return _cmp(cbytes(a), cbytes(b))
def c_strncmp(a, b, n): return _cmp(_upto(a, n), _upto(b, n))
def _at(a, i): return a + i if i >= 0 else 0
def c_strchr(a, c): return _at(a, (cbytes(a) + b'\0').find(c & 255))
def c_strrchr(a, c): return _at(a, (cbytes(a) + b'\0').rfind(c & 255))
def c_strstr(a, b): return _at(a, cbytes(a).find(cbytes(b)))
def c_strspn(a, b):
    t = cbytes(a)
    return len(t) - len(t.lstrip(cbytes(b))) if cbytes(b) else 0
def c_strcspn(a, b):
    t, k = cbytes(a), cbytes(b)
    return next((i for i, c in enumerate(t) if c in k), len(t))
def c_strpbrk(a, b):
    i = c_strcspn(a, b)
    return a + i if M[a + i] else 0
def c_strdup(a):
    b = cbytes(a)
    p = MEM.malloc(len(b) + 1)
    if p: puts_to(p, b)
    return p
STRTOK = [0]
def c_strtok(a, d):
    a = a or STRTOK[0]
    if not a: return 0
    a += c_strspn(a, d)
    if not M[a]:
        STRTOK[0] = 0
        return 0
    e = a + c_strcspn(a, d)
    STRTOK[0] = e + 1 if M[e] else 0
    if M[e]: wr(e, b'\0')
    return a
def c_memcpy(d, a, n):
    if n: cps(d, a, n)
    return d
c_memmove = c_memcpy
def c_memset(d, c, n):
    wr(d, bytes([c & 255]) * n)
    return d
def c_memcmp(a, b, n): return _cmp(rd(a, n), rd(b, n))
def c_memchr(a, c, n): return _at(a, rd(a, n).find(c & 255))

# ---- ctype.h
def _ct(f): return lambda c: int(0 <= c < 128 and f(chr(c)))
c_isalpha, c_isdigit, c_isalnum = _ct(str.isalpha), _ct(str.isdigit), _ct(str.isalnum)
c_isupper, c_islower = _ct(str.isupper), _ct(str.islower)
c_isspace, c_isblank = _ct(lambda c: c in ' \t\n\r\v\f'), _ct(lambda c: c in ' \t')
c_isprint, c_isgraph, c_iscntrl = _ct(lambda c: ' ' <= c <= '~'), _ct(lambda c: '!' <= c <= '~'), _ct(lambda c: c < ' ' or c == '\x7f')
c_ispunct, c_isxdigit = _ct(lambda c: '!' <= c <= '~' and not c.isalnum()), _ct(lambda c: c in '0123456789abcdefABCDEF')
def c_toupper(c): return c - 32 if 97 <= c <= 122 else c
def c_tolower(c): return c + 32 if 65 <= c <= 90 else c

# ---- math.h
def _round(x): return math.copysign(math.floor(abs(x) + 0.5), x) if abs(x) < 2 ** 52 else x
def _keep(f): return lambda x: math.copysign(float(f(x)), x) if abs(x) < 2 ** 53 else x
def _pow(x, y):
    try: return math.pow(x, y)
    except ZeroDivisionError: return math.inf
    except ValueError: return math.inf if x == 0 else math.nan
def _log(f): return lambda x: f(x) if x > 0 else -math.inf if x == 0 else math.nan
def _cbrt(x):
    r = math.copysign(abs(x) ** (1 / 3), x)
    return float(round(r)) if abs(r) < 1e6 and round(r) ** 3 == x else r
MATH = {'floor': _keep(math.floor), 'ceil': _keep(math.ceil), 'trunc': _keep(math.trunc), 'round': _round, 'pow': _pow, 'cbrt': _cbrt, 'exp2': lambda x: _pow(2.0, x),
        'log': _log(math.log), 'log10': _log(math.log10), 'log2': _log(math.log2), 'fmax': lambda a, b: b if a != a or b > a else a, 'fmin': lambda a, b: b if a != a or b < a else a}
def _math(n):
    f = MATH.get(n) or getattr(math, n)
    def g(*a):
        try: return f(*a)
        except ValueError: return math.nan
        except OverflowError: return math.inf
    return g
for _n in re.findall(r'double (\w+)\(', LIBSRC['math.h']):
    globals()['c_' + _n] = _math(_n)
    globals()['c_%sf' % _n] = lambda *a, f=_math(_n): f32(f(*a))
def c_lround(x): return int(_round(x))
def c_isnan(x): return int(x != x)
def c_isinf(x): return int(abs(x) == math.inf)

# ---- time.h, unistd.h
def c_time(p):
    t = int(time.time())
    if p: st_long(p, t)
    return t
def c_clock(): return int(time.process_time() * 1e6)
def c_difftime(a, b): return float(a - b)
def c_sleep(n):
    flush()
    time.sleep(n)
    return 0
def c_usleep(n):
    flush()
    time.sleep(n / 1e6)
    return 0
NAN, INF = math.nan, math.inf

# ============================================================ 8. 実行と対話モード
def values(f, ln):
    """止まった行に出てくる変数の、そのときの値"""
    fn = f.f_code.co_filename
    lines = LINEMAP[fn][1]
    if not 1 <= ln <= len(lines): return None
    src = re.sub(COMMENT, ' ', re.sub(r'"(?:\\.|[^"\\])*"', ' ', lines[ln - 1]))
    loc, r = f.f_locals, []
    syms = DBG.get((fn, f.f_code.co_name), [])
    for name in dict.fromkeys(re.findall(r'(?<![\w.>])[A-Za-z_]\w*', src)):
        got = None
        for y in syms:                      # 同じ名前なら、内側 (後ろ) で宣言されたものを優先する
            if y.name != name or y.line > ln or y.ty.vla: continue
            if y.inmem and y.off is not None and (y.glob or 'fp' in loc): got = peek(y.off + (0 if y.glob else loc['fp']), y.ty, 0)
            elif not y.inmem and y.py in (globals() if y.glob else loc) and y.ty.k != 'valist': got = display((globals() if y.glob else loc)[y.py], y.ty)
        if got is None:
            y = DBG[fn, ''].get(name)
            if not y or y.kind != 'var' or y.ty.vla: continue
            if y.inmem and y.off is not None: got = peek(y.off, y.ty, 0)
            elif y.py in globals(): got = display(globals()[y.py], y.ty)
            else: continue
        r.append('%s = %s' % (name, got if len(got) < 70 else got[:66] + ' ...'))
    return ', '.join(r[:8])

class Trace:
    """1 行ごとに変数の値を書き出す (エディタの「変数を見る」用)。1 行が 1 つの JSON"""
    def __init__(s, path):
        s.f = open(path, 'w', encoding='utf-8', buffering=1)
        s.frames, s.n, s.raw, s.size, s.text, s.failed = [], 0, 0, 0, '', False
    def start(s): sys.settrace(s.call)
    def stop(s, why=None):
        sys.settrace(None)
        for x in s.frames: x[0].f_trace = None
        if why: s.put({'kind': why})
        s.frames = []
    def put(s, d):
        import json
        text = json.dumps(d, ensure_ascii=False, separators=(',', ':'))
        s.size += len(text)
        s.f.write(text + '\n')
    def call(s, f, event, arg):
        fn = f.f_code.co_filename
        if fn not in LINEMAP or f.f_code.co_name[:2] != 'f_': return None
        s.frames.append([f, 0, LINEMAP[fn][0], None])          # [フレーム, 今の行, 行の対応表, 終わる直前の変数]
        return s.local
    def local(s, f, event, arg):
        if not s.frames or s.frames[-1][0] is not f: return s.local
        top = s.frames[-1]
        s.raw += 1
        if s.raw > 300000: s.stop('limit')
        elif event == 'line':
            if f.f_lineno in EXTRA[f.f_code.co_filename]:
                # このあとローカル変数の場所が片付けられるので、先に値を読んでおく
                if top[1] and not s.failed: top[3] = s.vars(top[1])
                return s.local
            ln = top[2][f.f_lineno - 1]
            if not ln or ln == top[1]: return s.local
            s.failed = False
            if top[1]: s.step('line', top[1], ln)
            else: s.step('call' if len(s.frames) > 1 else 'start', s.frames[-2][1] if len(s.frames) > 1 else 0, ln)
            top[1] = ln
        elif event == 'exception':
            if not s.failed and issubclass(arg[0], ERRS):
                s.failed = True
                s.step('error', top[1], 0)
        elif event == 'return':
            if s.failed: pass
            elif len(s.frames) == 1: s.step('end', top[1], 0)
            else:
                y = PYFUNC.get(f.f_code.co_name)
                t = y.ty.base if y else None
                s.step('return', top[1], 0, None if t is None or t.k in ('void', 'valist') or arg is None else display(arg, t))
            if s.frames: s.frames.pop()
        return s.local
    def step(s, kind, line, nxt, value=None):
        s.n += 1
        d = {'kind': kind, 'line': line, 'next': nxt, 'frames': s.frames[-1][3] or s.vars(nxt or line)}
        if value is not None: d['value'] = value[:120]
        if s.text: d['out'], s.text = s.text.encode('latin-1', 'replace').decode('utf-8', 'replace')[:2000], ''
        s.put(d)
        if s.n >= 2000 or s.size > 4000000: s.stop('limit')
    def vars(s, here):
        live, g = [], globals()
        for k, (f, now, m, _) in enumerate(s.frames):
            if k == len(s.frames) - 1: now = here
            fn, name, loc = f.f_code.co_filename, f.f_code.co_name, f.f_locals
            got = {}
            for y in DBG.get((fn, name), []):
                if y.kind != 'var' or y.ty.vla or y.ty.k == 'valist' or y.name[:1] == '(' or not y.line <= now <= y.last: continue
                if y.inmem and y.off is not None:
                    if not y.glob and 'fp' not in loc: continue
                    a = y.off + (0 if y.glob else loc['fp'])
                elif y.glob or y.py in loc: a = None
                elif y.line < now: got[y.name] = [y, None, None]; continue
                else: continue
                got[y.name] = [y, a, None if a is not None else (g if y.glob else loc).get(y.py)]
            live.append((PYNAMES.get(name, name[2:]), got, now))
        top = {}
        if s.frames:
            for y in DBG[s.frames[0][0].f_code.co_filename, ''].values():
                if y.kind == 'var' and y.glob and not y.lib and not y.ty.vla and y.ty.k != 'valist' and y.py:
                    top[y.name] = [y, y.off if y.inmem else None, None if y.inmem else g.get(y.py)]
        if top: live.insert(0, ('', top, 0))
        if len(live) > 8: live = live[:2] + live[-6:]
        places = [(a, sz(y.ty), y.name, y.ty) for _, got, _ in live for y, a, _ in got.values() if a is not None]
        r = []
        for name, got, now in live:
            vs = []
            for n, (y, a, v) in list(got.items())[:40]:
                try:
                    if a is not None: text = peek(a, y.ty, 0)
                    elif v is None: text = '(未初期化)'
                    else: text = display(v, y.ty)
                    if y.ty.k == 'ptr' and y.ty.base.k != 'func' and not ischar(y.ty.base):
                        if a is not None and '未初期化' not in text: v = ld_ptr(a)
                        if v: text = s.target(v, places) or s.heap(v, y.ty.base) or text
                    # 宣言の行をまだ実行していない
                    if '未初期化' in text and y.line == now: continue
                except (CRun, ArithmeticError, LookupError, TypeError, ValueError): text = '?'
                vs.append([n, text if len(text) <= 160 else text[:156] + ' ...', str(tname(y.ty))])
            r.append([name, vs])
        return r
    def heap(s, v, t):
        """malloc した場所の中身"""
        b = MEM.blocks.get(v)
        n = b[0] // sz(t) if b and t.k not in ('void', 'func') and sz(t) else 0
        if not n: return None
        r = [peek(v + i * sz(t), t, 1) for i in range(min(n, 20))]
        return '→ ' + (r[0] if n == 1 else '{' + ', '.join(r) + (', ...' if n > 20 else '') + '}')
    def target(s, v, places):
        """ポインタが指す変数の名前"""
        for a, n, name, t in places:
            if not a <= v < a + n: continue
            while t.k == 'array' and sz(t.base):
                name += '[%d]' % ((v - a) // sz(t.base))
                a += (v - a) // sz(t.base) * sz(t.base)
                t = t.base
            return '→ ' + name
        return None
TRACE = [None]
PYFUNC = {}       # Python の関数名 -> C の関数

def lastframe(e):
    tb, last = e.__traceback__, None
    while tb:
        if tb.tb_frame.f_code.co_filename in LINEMAP: last = tb
        tb = tb.tb_next
    return last

def snap(e):
    """関数が終わってローカル変数が消える前に、値を控えておく"""
    tb = lastframe(e)
    if tb and tb.tb_frame is sys._getframe(1): e.vals = snapvals(tb)
def snapvals(tb):
    try: return values(tb.tb_frame, LINEMAP[tb.tb_frame.f_code.co_filename][0][tb.tb_lineno - 1])
    except (RecursionError, KeyError, CRun): return None

def where(e):
    """Python の例外から、C の行と関数の呼び出しの流れを求める"""
    r, tb = [], e.__traceback__
    while tb:
        f = tb.tb_frame.f_code
        if f.co_filename in LINEMAP:
            m, lines = LINEMAP[f.co_filename]
            ln = m[tb.tb_lineno - 1]
            r.append((f.co_name[2:] if f.co_name[:2] == 'f_' else '', ln, lines))
        tb = tb.tb_next
    return r

def report(e):
    fr = where(e)
    hint = None
    if isinstance(e, CRun): msg, hint = e.msg, e.hint
    elif isinstance(e, ZeroDivisionError): msg, hint = '0 で割りました', '割る前に、割る数が 0 でないか if で確かめます。'
    elif isinstance(e, RecursionError): msg, hint = '関数の呼び出しが深くなりすぎました (スタックオーフロー)', '再帰を止める条件 (if ... return) はありますか? 大きすぎるローカル配列も原因になります。'
    elif isinstance(e, KeyboardInterrupt): msg = 'Ctrl+C で中断しました'
    elif isinstance(e, NameError):
        n = re.search(r"'(\w+)'", str(e)).group(1)
        msg, hint = '変数 %s に値を入れる前に、使っています' % PYNAMES.get(n, n), 'C の変数には最初でたらめな値が入っています。int x = 0; のように初期値を入れましょう。'
    elif isinstance(e, MemoryError): msg = 'メモリが足りません'
    else: raise e
    extra = None
    if sum(1 for f in fr if f[0]) > 1:
        names = ['%s (%d行目)' % f[:2] for f in fr if f[0]]
        if len(names) > 6: names = names[:3] + ['… 途中 %d 回 …' % (len(names) - 5)] + names[-2:]
        extra = ' → '.join(names)
    tb = lastframe(e)
    vals = getattr(e, 'vals', None) or (snapvals(tb) if tb else None)
    show('中断' if isinstance(e, KeyboardInterrupt) else '実行時エラー', msg, fr[-1][2] if fr else [], fr[-1][1] if fr else 0, None, hint, extra, None, None, vals)

ERRS = (CRun, ArithmeticError, RecursionError, NameError, MemoryError, KeyboardInterrupt)

def load(src, state, ns, repl=False):
    """ソースを解析して Python コードに変換し、ns に読み込む"""
    macros, headers, scopes, tags = state
    pp = Prep(src, macros, headers)
    p = Parser(pp.out, pp.lines, scopes, tags, headers, pp.slash, repl)
    try: p.program()
    finally:
        showwarns(p.warns, pp.lines)
    return p, pp.lines

def run_source(src, args, opts, state=None):
    src = src.lstrip('\ufeff').replace('\r\n', '\n')
    lines, ns = src.split('\n'), globals()
    try:
        p, lines = load(src, state or ({}, set(), [{}], [{}]), ns)
        main = p.scopes[0].get('main')
        if not (main and main.defined) and not p.top:
            near = closest('main', [f.v.name for f in p.funcs])
            raise CError('main 関数がありません', 0, None, '%s は main の書きまちがいですか?' % near if near else 'C のプログラムは int main(void) { ... } から始まります。')
        code = Gen(p, lines).generate(ns)
    except CError as e:
        showerr(e, lines)
        return 1
    except RecursionError:
        show('エラー', '式やカッコの入れ子が深すぎます', lines, 0)
        return 1
    if not (main and main.defined) and state is None and not opts:
        sys.stderr.write('(main がないので、上から順に実行します。本物の C では int main(void) { ... } が必要です)\n')
    if opts.get('py'):
        sys.stdout.write(code)
        return 0
    if opts.get('check'):
        if not opts.get('json'): print('文法の間違いは見つかりませんでした。')
        return 0
    ret = 0
    try:
        ns['_top']()
        if opts.get('trace'):
            TRACE[0] = Trace(opts['trace'])
            TRACE[0].start()
        if main and main.defined:
            a = []
            if main.ty.params:
                av = [MEM.string(x.encode('utf-8', 'surrogateescape')) for x in args]
                t = MEM.galloc(8 * (len(av) + 1))
                for i, x in enumerate(av):
                    n = len(rd(x, 1)) and M.find(0, x) - x + 1
                    V[x:x + n] = b'\1' * n
                    st_ptr(t + 8 * i, x)
                a = [len(av), t, 0][:len(main.ty.params)]
            ret = ns['f_main'](*a) or 0
    except CExit as e:
        if TRACE[0]: TRACE[0].stop('exit')
        ret = e.code
    except ERRS as e:
        if TRACE[0]: TRACE[0].stop()
        report(e)
        ret = 130 if isinstance(e, KeyboardInterrupt) else 1
    if TRACE[0]: TRACE[0].stop()
    flush()
    for k, f in FILES.items():
        if k > 3: f.f.close()
    if opts.get('leak'):
        if MEM.blocks:
            by = {}
            for n, ln in MEM.blocks.values(): by.setdefault(ln, []).append(n)
            show('注意', 'free されていないメモリが %d 個 (合計 %d バイト) あります' % (len(MEM.blocks), sum(n for n, _ in MEM.blocks.values())), [], 0, None, None,
                 '\n'.join('  %d行目で確保: %d 個、%d バイト' % (ln, len(x), sum(x)) for ln, x in sorted(by.items())))
        else: sys.stderr.write('メモリはすべて free されています。\n')
    return ret & 255

def display(v, t, depth=0):
    """対話モードで値を表示する"""
    if t.k == 'struct':
        if depth > 3: return '{...}'
        return '{' + ', '.join('.%s = %s' % (n or '', display(v + o, mt, depth + 1) if isagg(mt) else peek(v + o, mt, depth)) for n, mt, o in t.sd.members or ()) + '}'
    if t.k == 'array':
        if ischar(t.base):
            try: return quote(cbytes(v)[:t.n])
            except CRun: pass
        n = t.n or 0
        return '{' + ', '.join(peek(v + i * sz(t.base), t.base, depth + 1) for i in range(min(n, 20))) + (', ...' if n > 20 else '') + '}'
    if t.k == 'ptr':
        if ischar(t.base) and v:
            try: return quote(cbytes(v))
            except CRun: pass
        return hex(v) if v else 'NULL'
    if isflt(t): return '%.*g' % (7 if t.k == 'float' else 15, v) + ('.0' if v == v and abs(v) < 1e15 and v == int(v) else '')
    if ischar(t) and 32 <= v < 127: return "%d '%s'" % (v, chr(v))
    return str(v)
def peek(a, t, depth):
    if isagg(t): return display(a, t, depth + 1)
    try: return display(globals()[ld(t)](a), t, depth)
    except CRun: return '(未初期化)'
def quote(b): return '"' + b.decode('utf-8', 'replace').replace('\\', '\\\\').replace('\n', '\\n').replace('"', '\\"') + '"'
def showres(v, k):
    t = TYPES_KEEP[k]
    if t.k != 'void': out('=> %s  (%s)\n' % (display(v, t).encode('utf-8').decode('latin-1'), tname(t).encode('utf-8').decode('latin-1')))

HELP = '''C の文や式を入力すると、すぐに実行します。#include は不要です。
  int x = 7;           変数を作る
  x / 2                式の値と型を見る (最後に ; を付けない)
  &x                   変数の場所を見る
  for (int i = 0; i < 3; i++) printf("%d\\n", i);
  int sq(int n) {      { } が閉じるまで続きを入力できる
:vars  変数の一覧   :load a.c  ファイルを読み込む   :reset  最初から   :quit  終了'''

def newstate():
    macros = {}
    for h, ms in MACROS.items():
        for n, v in ms.items(): macros[n] = (None, Prep.lex(None, v, 0))
    return macros, set(MACROS), [{}], [{}]

def incomplete(src):
    """カッコが閉じていないなど、続きの行が必要か"""
    if src.rstrip().endswith('\\'): return True
    d = 0
    for m in COMMENT.finditer(src):
        if m.group() == '/*': return True
    for c in re.sub(COMMENT, ' ', src):
        d += (c in '([{') - (c in ')]}')
    return d > 0

def readline(prompt, tty):
    if tty:
        flush()
        try: return input(prompt)
        except EOFError: return None
    b = STDIN.f.readline()
    return b.decode('utf-8', 'replace').rstrip('\r\n') if b else None

def repl():
    global SP
    tty = sys.stdin.isatty()
    if tty:
        try: import readline as _
        except ImportError: pass
        print('pycc — C の対話モード   :help で使い方、:quit で終了')
    state, ns = newstate(), globals()
    while True:
        try:
            src = readline('C> ', tty)
            while src is not None and incomplete(src):
                more = readline('.. ', tty)
                if more is None: break
                src += '\n' + more
        except KeyboardInterrupt:
            print()
            continue
        if src is None: break
        cmd = src.split()
        if not cmd: continue
        if cmd[0] in (':quit', ':q', 'exit', 'quit', 'exit()', 'quit()'): break
        if cmd[0] in (':help', ':h', 'help'):
            print(HELP)
            continue
        if cmd[0] == ':reset':
            state = newstate()
            print('変数と関数をすべて消しました。')
            continue
        if cmd[0] == ':vars':
            for n, y in state[2][0].items():
                if y.kind == 'var' and y.off is not None: print('%s = %s' % (tname(y.ty, n), peek(y.off, y.ty, 0)))
                elif y.kind == 'func' and not y.lib: print(tname(y.ty, n))
            continue
        if cmd[0] == ':load' and len(cmd) == 2:
            try: src = open(cmd[1], encoding='utf-8-sig').read()
            except OSError:
                print(nofile(cmd[1]), end='')
                continue
            except UnicodeDecodeError: src = open(cmd[1], encoding='cp932', errors='replace').read()
        elif cmd[0][0] == ':':
            print('そのような命令はありません。:help を見てください。')
            continue
        lines = src.split('\n')
        save = [dict(x) for x in (state[0], state[2][0], state[3][0])]
        try:
            WARNED.clear()
            p, lines = load(src, state, ns, True)
            Gen(p, lines).generate(ns)
        except CError as e:
            showerr(e, lines)
            del state[2][1:], state[3][1:]
            for d, o in zip((state[0], state[2][0], state[3][0]), save):
                d.clear()
                d.update(o)
            continue
        try:
            ns['_top']()
            if p.result: ns['_res']()
        except CExit as e:
            flush()
            print('(exit(%d) が呼ばれました)' % e.code)
        except ERRS as e: report(e)
        if OUT and not OUT[-1].endswith('\n') and tty: out('\n')
        leave(SBASE)
    flush()
    return 0

def main():
    for f in (sys.stdout, sys.stderr):
        try: f.reconfigure(encoding='utf-8', errors='replace')
        except (AttributeError, ValueError): pass
    sys.setrecursionlimit(20000)
    argv, opts = sys.argv[1:], {}
    while argv and argv[0].startswith('--'):
        o = argv.pop(0)[2:]
        if o == 'report' and argv: REPORT['items'], REPORT['path'] = [], argv.pop(0)
        elif o == 'trace' and argv: opts['trace'] = argv.pop(0)        # エディタ用: 1 行ごとの変数の値を書き出す
        elif o == 'live': globals()['TTY'] = True       # エディタ用: 端末でなくても 1 行ごとに表示する
        elif o == 'json':
            REPORT['items'], REPORT['quiet'] = [], True
            opts['check'] = opts['json'] = True
        elif o in ('check', 'leak', 'py'): opts[o] = True
        else:
            print(__doc__.split('ファイルの構成')[0].strip())
            return 0 if o == 'help' else 2
    if argv and argv[0] == '-h':
        print(__doc__.split('ファイルの構成')[0].strip())
        return 0
    if not argv: return repl()
    if argv[0] == '-c':
        if len(argv) < 2: sys.exit('-c のあとに C の文を書きます。')
        src = argv[1]
        if src[:1] == "'":
            sys.stderr.write('コマンドプロンプトでは \' \' で囲めません。%s pycc.py だけを入力して、対話モードで試すのが簡単です。\n' % PYCMD)
            return 2
        state = None if re.search(r'\bmain\s*\(', src) else newstate()     # main がなければ #include を省略できる
        return run_source(src, ['-c'] + argv[2:], opts, state)
    try:
        with open(argv[0], 'rb') as f: raw = f.read()
    except OSError:
        sys.stderr.write(nofile(argv[0]))
        return 2
    FILENAME[0] = os.path.basename(argv[0])
    if raw[:5] == b'{\\rtf':
        sys.stderr.write('%s は C のプログラムではなく、書式つきの文書 (RTF) です。\n'
                         '  アドバイス: テキストエディットのメニューで「フォーマット」→「標準テキストにする」を選んでから保存し直します。\n' % argv[0])
        return 2
    if raw[:2] in (b'\xff\xfe', b'\xfe\xff'): src = raw.decode('utf-16', 'replace')
    else:
        try: src = raw.decode('utf-8-sig')
        except UnicodeDecodeError: src = raw.decode('cp932', 'replace')      # 古いメモ帳などの Shift_JIS
    code = run_source(src, argv, opts)
    if opts.get('json'):
        import json
        print(json.dumps(REPORT['items'], ensure_ascii=False))
        return 0
    return code

def nofile(name):
    """ファイルが開けないときの説明"""
    d, base = os.path.split(name)
    if os.path.isdir(name): return '%s はフォルダです。C のファイルを指定してください。\n' % name
    r = ['ファイル %s が見つかりません。' % name, '  今いるフォルダ: ' + os.getcwd()]
    try: fs = [f for f in sorted(os.listdir(d or '.')) if not f.startswith('.')]
    except OSError: return '\n'.join(r + ['  アドバイス: フォルダ %s がありません。' % d]) + '\n'
    cs = [f for f in fs if f.lower().endswith('.c')]
    near = next((f for f in (base + '.txt', base + '.c', base + '.rtf', os.path.splitext(base)[0] + '.c') if f in fs), None) or closest(base, cs)
    if near and near.endswith('.txt'):
        r.append('  アドバイス: %s があります。名前の最後の .txt を消してください。%s' % (near, 'エクスプローラーの「表示」で「ファイル名拡張子」を出すと直せます。' if os.name == 'nt' else ''))
    elif near:
        p = os.path.join(d, near)
        r.append('  アドバイス: もしかして: %s pycc.py %s' % (PYCMD, '"%s"' % p if ' ' in p else p))
    elif cs: r.append('  ここにある C のファイル: ' + ', '.join(cs[:10]))
    else: r.append('  アドバイス: C のファイルがあるフォルダへ cd で移動してから実行します。例: cd Desktop')
    return '\n'.join(r) + '\n'

def start():
    """Python 3.10 以前は再帰で OS のスタックを使い切って落ちるので、大きなスタックを持つスレッドで動かす"""
    if sys.version_info >= (3, 11): return main()
    import ctypes, threading
    r, done = [1], threading.Event()
    def work():
        try: r[0] = main()
        except SystemExit as e: r[0] = e.code
        finally: done.set()
    threading.stack_size(255 << 20)          # Windows では 256 MB 未満しか指定できない
    t = threading.Thread(target=work, daemon=True)
    t.start()
    last = 0
    while not done.is_set():
        try: done.wait(0.05)       # join は、古い Python では Ctrl+C を受けると使えなくなる
        except KeyboardInterrupt:              # Ctrl+C を、動かしているスレッドに伝える (続けて 2 回なら強制終了)
            if time.time() - last < 2: os._exit(130)
            last = time.time()
            ctypes.pythonapi.PyThreadState_SetAsyncExc(ctypes.c_ulong(t.ident), ctypes.py_object(KeyboardInterrupt))
    return r[0]

def ownwindow():
    """Windows でダブルクリックやドラッグ&ドロップから開かれた (終わると窓が消える) か"""
    # NUL も isatty() が True になるので、出力先も調べる (エディタから使われたときは窓がない)
    if os.name != 'nt' or not sys.stdin.isatty() or not sys.stdout.isatty(): return False
    try:
        import ctypes
        from ctypes import wintypes
        k = ctypes.WinDLL('kernel32')
        k.OpenProcess.restype = wintypes.HANDLE
        k.CloseHandle.argtypes = [wintypes.HANDLE]
        k.QueryFullProcessImageNameW.argtypes = [wintypes.HANDLE, wintypes.DWORD, wintypes.LPWSTR, ctypes.POINTER(wintypes.DWORD)]
        ids = (wintypes.DWORD * 64)()
        for pid in ids[:k.GetConsoleProcessList(ids, 64)]:
            h = k.OpenProcess(0x1000, False, pid)
            if not h: return False
            name, n = ctypes.create_unicode_buffer(1024), wintypes.DWORD(1024)
            ok = k.QueryFullProcessImageNameW(h, 0, name, ctypes.byref(n))
            k.CloseHandle(h)
            if not ok or not os.path.basename(name.value).lower().startswith('py'): return False
        return True
    except Exception: return False

if __name__ == '__main__':
    code = start()
    flush()
    if len(sys.argv) > 1 and ownwindow():
        try: input('\n(Enter キーを押すと閉じます)')
        except (EOFError, KeyboardInterrupt): pass
    sys.exit(code)
