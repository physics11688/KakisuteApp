import ast
import builtins
import json
import sys
import symtable
import tokenize
import io
import warnings

with open(sys.argv[1], encoding="utf-8") as source:
    code = source.read()
def emit(items):
    print(json.dumps(items, ensure_ascii=False))

def error(e):
    return {"line": e.lineno or 1, "column": e.offset or 1,
            "severity": "error", "message": str(e.msg), "unit": "rune"}

with warnings.catch_warnings(record=True) as captured:
    warnings.simplefilter("always")
    try:
        tree = ast.parse(code)
        compile(code, "<source>", "exec")
        root = symtable.symtable(code, "<source>", "exec")
    except SyntaxError as e:
        emit([error(e)])
        sys.exit(0)
warning_items = []
seen_warnings = set()
for w in captured:
    key = (w.lineno, w.category.__name__, str(w.message))
    if key not in seen_warnings:
        seen_warnings.add(key)
        warning_items.append({"line": w.lineno or 1, "column": 1,
                              "severity": "warning", "message": w.category.__name__ + ": " + str(w.message),
                              "unit": "rune"})

# Conservative unresolved-global check. Never import or execute user code.
# Dynamic namespaces and wildcard imports prevent reliable static inference.
dynamic = any(
    (isinstance(n, ast.ImportFrom) and any(a.name == "*" for a in n.names))
    or (isinstance(n, ast.Name) and n.id in {"exec", "eval", "globals", "locals"})
    for n in ast.walk(tree)
)
if dynamic:
    emit(warning_items[:100])
    sys.exit(0)

known = set(dir(builtins)) | {"__name__", "__file__", "__package__", "__doc__",
                              "__builtins__", "__loader__", "__spec__", "__cached__"}
known |= {s.get_name() for s in root.get_symbols()
          if s.is_assigned() or s.is_imported() or s.is_namespace()}
# A global assignment inside a function is also a possible module binding.
def global_bindings(table):
    for s in table.get_symbols():
        if s.is_global() and (s.is_assigned() or s.is_imported()):
            known.add(s.get_name())
    for child in table.get_children():
        global_bindings(child)
global_bindings(root)
lines = code.splitlines()
results = warning_items
class Check(ast.NodeVisitor):
    def __init__(self):
        self.table = root
    def visit_Name(self, n):
        if not isinstance(n.ctx, ast.Load) or n.id in known:
            return
        try:
            symbol = self.table.lookup(n.id)
        except KeyError:
            return
        if not symbol.is_global():
            return
        col = len(lines[n.lineno-1].encode("utf-8")[:n.col_offset].decode("utf-8")) + 1
        results.append({"line": n.lineno, "column": col, "length": len(n.id),
                        "severity": "warning", "message": "未定義の名前の可能性: " + n.id, "unit": "rune"})
    def visit_FunctionDef(self, n):
        # Defaults/decorators are evaluated in the enclosing scope.
        for v in n.decorator_list + n.args.defaults + [v for v in n.args.kw_defaults if v is not None]:
            self.visit(v)
        child = next((t for t in self.table.get_children()
                      if t.get_name() == n.name and t.get_lineno() == n.lineno), None)
        if child is not None:
            previous = self.table
            self.table = child
            for v in n.body:
                self.visit(v)
            self.table = previous
    visit_AsyncFunctionDef = visit_FunctionDef
    # These introduce special scopes; avoid false positives in the lightweight checker.
    def visit_ClassDef(self, n): pass
    def visit_Lambda(self, n): pass
    def visit_ListComp(self, n): pass
    visit_SetComp = visit_ListComp
    visit_DictComp = visit_ListComp
    visit_GeneratorExp = visit_ListComp
    def visit_AnnAssign(self, n):
        if n.value: self.visit(n.value)
Check().visit(tree)
emit(results[:100])
