import com.sun.jdi.*;
import com.sun.jdi.connect.*;
import com.sun.jdi.event.*;
import com.sun.jdi.request.*;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.util.*;
import javax.tools.*;

/** 書き捨て.app の「変数を見る」: Java のプログラムを1行ずつ動かして、変数の値を書き出す。
 *  使い方: JavaTrace.java 記録先 作業フォルダ プログラム.java [引数...]   (書式は pycc.py の --trace と同じ) */
class JavaTrace {
    static final int STEPS = 2000, SIZE = 4000000, DEEP = 300;
    static final String[] LIBRARY = {"java.*", "javax.*", "jdk.*", "sun.*", "com.sun.*", "KakisuteFeed"};

    static class Frame {
        String name;
        int line;
        long index; // クラスファイルの中の位置。同じ行のくり返しは、ここが戻る
        Frame(String name) { this.name = name; }
    }

    static VirtualMachine vm;
    static Process program;
    static ThreadReference main;
    static Writer file;
    static List<Integer> endless = new ArrayList<>(); // while (true) の行
    static Set<String> mine = new HashSet<>();
    static List<ReferenceType> classes = new ArrayList<>();
    static List<Frame> stack = new ArrayList<>();
    static StringBuilder out = new StringBuilder();
    static ByteArrayOutputStream waiting = new ByteArrayOutputStream();
    static int steps, size;
    static boolean over, failed, started;
    static long thrown;
    static Frame thrownBy;
    static int thrownLine;

    public static void main(String[] a) throws Exception {
        file = Files.newBufferedWriter(Path.of(a[0]), StandardCharsets.UTF_8);
        JavaCompiler compiler = ToolProvider.getSystemJavaCompiler();
        if (compiler == null) {
            System.err.println("Java の開発キット（JDK）が見つかりません。JDK 11 以上を入れてください");
            System.exit(1);
        }
        Path classDir = Path.of(a[1], "classes");
        Files.createDirectories(classDir);
        if (compiler.run(null, System.err, System.err, "-g", "-encoding", "UTF-8", "-proc:none", "-d", classDir.toString(), a[2]) != 0) {
            System.err.println("error: compilation failed");
            System.exit(1);
        }
        try (var all = Files.walk(classDir)) {
            all.filter(p -> p.toString().endsWith(".class")).forEach(p -> mine.add(classDir.relativize(p).toString().replace(".class", "").replace(File.separatorChar, '.')));
        }
        mine.remove("KakisuteFeed"); // 自動実行が足した部分
        // ファイルの最初のクラスから動かす（java ファイル名 と同じ）
        String start = null;
        String base = Path.of(a[2]).getFileName().toString().replace(".java", "");
        for (String name : mine) if (name.equals(base) || name.endsWith("." + base)) start = name;
        if (start == null) for (String name : new TreeSet<>(mine)) if (start == null && hasMain(classDir, name)) start = name;
        if (start == null) {
            System.err.println("error: class found on application class path: " + base + " (main がありません)");
            System.exit(1);
        }
        List<String> source = Files.readAllLines(Path.of(a[2]), StandardCharsets.UTF_8);
        for (int i = 0; i < source.size(); i++) if (source.get(i).matches(".*\\b(while\\s*\\(\\s*true\\s*\\)|for\\s*\\(\\s*;\\s*;\\s*\\)).*")) endless.add(i + 1);
        ListeningConnector listen = null;
        for (ListeningConnector c : Bootstrap.virtualMachineManager().listeningConnectors()) if (c.transport().name().equals("dt_socket")) listen = c;
        Map<String, Connector.Argument> set = listen.defaultArguments();
        set.get("localAddress").setValue("127.0.0.1");
        set.get("port").setValue("0");
        set.get("timeout").setValue("20000");
        String address = listen.startListening(set);
        address = "127.0.0.1" + address.substring(address.lastIndexOf(':'));
        List<String> command = new ArrayList<>(List.of(Path.of(System.getProperty("java.home"), "bin", "java").toString(),
            "-agentlib:jdwp=transport=dt_socket,server=n,suspend=y,address=" + address,
            "-Dfile.encoding=UTF-8", "-Dstdout.encoding=UTF-8", "-Dstderr.encoding=UTF-8", "-Dsun.stdout.encoding=UTF-8", "-Dsun.stderr.encoding=UTF-8",
            "-XX:TieredStopAtLevel=1", "-Xss512k", "-cp", classDir.toString(), start));
        command.addAll(Arrays.asList(a).subList(3, a.length));
        program = new ProcessBuilder(command).redirectInput(ProcessBuilder.Redirect.INHERIT).redirectError(ProcessBuilder.Redirect.INHERIT).start();
        Runtime.getRuntime().addShutdownHook(new Thread(() -> program.destroyForcibly()));
        try {
            vm = listen.accept(set);
        } finally {
            listen.stopListening(set);
        }
        try {
            follow(start);
        } catch (VMDisconnectedException e) {
            // 終わった
        }
        InputStream in = program.getInputStream();
        for (byte[] b = new byte[8192]; ; ) {
            int n = in.read(b);
            if (n < 0) break;
            print(b, n);
        }
        int code = program.waitFor();
        if (started && !over) put("{\"kind\":\"exit\"}");
        file.close();
        System.exit(code);
    }

    static boolean hasMain(Path dir, String name) throws IOException {
        // 定数表に main という名前があるか
        return new String(Files.readAllBytes(dir.resolve(name.replace('.', File.separatorChar) + ".class")), StandardCharsets.ISO_8859_1).contains("main\u0001");
    }

    static void print(byte[] b, int n) throws IOException {
        System.out.write(b, 0, n);
        System.out.flush();
        if (!over && waiting.size() < 4000) waiting.write(b, 0, n);
    }

    /** 1行が終わるまでに表示された文字 */
    static void drain() throws IOException {
        InputStream in = program.getInputStream();
        byte[] b = new byte[8192];
        while (in.available() > 0) print(b, in.read(b, 0, Math.min(b.length, in.available())));
    }

    static void follow(String start) throws Exception {
        EventRequestManager m = vm.eventRequestManager();
        ClassPrepareRequest loaded = m.createClassPrepareRequest();
        for (String x : LIBRARY) loaded.addClassExclusionFilter(x);
        loaded.enable();
        while (true) {
            EventSet set = vm.eventQueue().remove(20);
            drain();
            if (set == null) continue;
            boolean go = true, seen = false;
            // 同じ場所での終わりと次の行は、終わりを先に
            for (Event e : set) if (e instanceof MethodExitEvent && !over) left((MethodExitEvent) e);
            for (Event e : set) {
                if (e instanceof VMDeathEvent || e instanceof VMDisconnectEvent) go = e instanceof VMDeathEvent;
                if (e instanceof ClassPrepareEvent) {
                    ReferenceType type = ((ClassPrepareEvent) e).referenceType();
                    if (mine.contains(type.name())) prepared(type, start);
                }
                if (over) continue;
                if (e instanceof BreakpointEvent && e.request().getProperty("main") != null) begin((BreakpointEvent) e);
                else if ((e instanceof StepEvent || e instanceof BreakpointEvent) && ((LocatableEvent) e).thread().equals(main) && !seen) {
                    seen = true; // 同じ場所で両方が来る
                    moved(main);
                }
                if (e instanceof ExceptionEvent) threw((ExceptionEvent) e);
            }
            if (!go) return;
            if (over) {
                vm.dispose(); // あとは、ふつうの速さで動く
                return;
            }
            set.resume();
        }
    }

    static void prepared(ReferenceType type, String start) throws Exception {
        classes.add(type);
        EventRequestManager m = vm.eventRequestManager();
        // while (true) の中が1行だけだと、行が変わらないので止まらない。中の最初の行でも止める
        for (int loop : endless) {
            Location first = null;
            try {
                for (Location x : type.allLineLocations()) if (x.lineNumber() > loop && (first == null || x.lineNumber() < first.lineNumber())) first = x;
            } catch (AbsentInformationException e) {
                // 行の情報がない
            }
            if (first != null) m.createBreakpointRequest(first).enable();
        }
        if (!type.name().equals(start)) return;
        for (Method x : type.methodsByName("main")) {
            if (x.location() == null || x.location().lineNumber() < 0) continue;
            List<Location> lines = x.allLineLocations();
            BreakpointRequest b = m.createBreakpointRequest(lines.get(0));
            b.addCountFilter(1);
            b.putProperty("main", true);
            b.enable();
        }
    }

    static void begin(BreakpointEvent e) throws Exception {
        if (main != null) return;
        main = e.thread();
        started = true;
        EventRequestManager m = vm.eventRequestManager();
        StepRequest s = m.createStepRequest(main, StepRequest.STEP_LINE, StepRequest.STEP_INTO);
        for (String x : LIBRARY) s.addClassExclusionFilter(x);
        s.enable();
        MethodExitRequest r = m.createMethodExitRequest();
        r.addThreadFilter(main);
        for (String x : LIBRARY) r.addClassExclusionFilter(x);
        r.setSuspendPolicy(EventRequest.SUSPEND_EVENT_THREAD);
        r.enable();
        ExceptionRequest x = m.createExceptionRequest(null, true, true);
        x.addThreadFilter(main);
        x.enable();
        moved(main);
    }

    /** 自分のプログラムの関数だけを、外側から順に */
    static List<StackFrame> frames() throws Exception {
        List<StackFrame> r = new ArrayList<>();
        for (StackFrame f : main.frames()) if (mine.contains(f.location().declaringType().name()) && f.location().lineNumber() > 0) r.add(0, f);
        return r;
    }

    static String title(Method m) {
        String c = named(m.declaringType());
        if (m.isConstructor()) return c;
        if (m.isStaticInitializer()) return c + " の準備";
        return m.name().startsWith("lambda$") ? "ラムダ式" : m.name();
    }

    static void moved(ThreadReference t) throws Exception {
        List<StackFrame> now = frames();
        if (now.isEmpty()) return;
        // 見つからない終わり（エラーで抜けたなど）は、そのまま外す
        while (stack.size() > now.size()) stack.remove(stack.size() - 1);
        while (stack.size() < now.size()) {
            StackFrame f = now.get(stack.size());
            Frame x = new Frame(title(f.location().method()));
            stack.add(x);
            if (stack.size() > DEEP) {
                stop("limit");
                return;
            }
            if (stack.size() < now.size()) x.line = f.location().lineNumber();
        }
        Frame top = stack.get(stack.size() - 1);
        int line = now.get(now.size() - 1).location().lineNumber();
        long index = now.get(now.size() - 1).location().codeIndex();
        // 呼んだ関数から行の途中に戻っただけなら、まだ同じ行
        if (line == top.line && index > top.index) return;
        top.index = index;
        failed = false;
        if (top.line > 0) step("line", top.line, line, null);
        else if (stack.size() == 1) step("start", 0, line, null);
        else step("call", stack.get(stack.size() - 2).line, line, null);
        top.line = line;
    }

    static void left(MethodExitEvent e) throws Exception {
        List<StackFrame> now = frames();
        if (now.size() != stack.size() || stack.isEmpty() || !mine.contains(e.method().declaringType().name())) return;
        Frame top = stack.get(stack.size() - 1);
        if (!top.name.equals(title(e.method())) || top.line == 0) return;
        int line = now.get(now.size() - 1).location().lineNumber();
        // 同じ行にまとめて書いた短い関数でも、終わりの行は正しい
        if (line > 0 && line != top.line) {
            step("line", top.line, line, null);
            top.line = line;
        }
        if (over) return;
        if (stack.size() == 1) {
            step("end", top.line, 0, null);
            over = true;
        } else {
            boolean none = e.method().returnTypeName().equals("void");
            // 値を読むとき（toArray など）にプログラムが少し動くので、先に記録する
            step("return", top.line, 0, none ? null : text(e.returnValue(), 0, new int[] {60}));
        }
        if (!stack.isEmpty()) stack.remove(stack.size() - 1);
    }

    static void threw(ExceptionEvent e) throws Exception {
        List<StackFrame> now = frames();
        if (now.isEmpty() || stack.isEmpty()) return;
        Location at = e.catchLocation();
        if (at != null && !mine.contains(at.declaringType().name())) return;
        // 受け止める関数まで戻る。その手前の関数はエラーで終わる
        int keep = 0;
        if (at != null) for (int i = now.size(); i > 0 && keep == 0; i--) if (now.get(i - 1).location().method().equals(at.method())) keep = i;
        if (keep >= stack.size()) {
            thrown = e.exception().uniqueID();
            thrownBy = stack.get(stack.size() - 1);
            thrownLine = now.get(now.size() - 1).location().lineNumber();
            return;
        }
        while (stack.size() > now.size()) stack.remove(stack.size() - 1);
        if (now.size() > stack.size()) return;
        int line = now.get(now.size() - 1).location().lineNumber();
        Frame top = stack.get(stack.size() - 1);
        // finally を通って、もう一度投げられた
        if (thrownBy == top && e.exception().uniqueID() == thrown) line = thrownLine;
        if (!failed) step("error", line > 0 ? line : top.line, 0, null);
        failed = true;
        while (stack.size() > keep) stack.remove(stack.size() - 1);
        if (at == null) {
            over = true;
        }
    }

    static void stop(String why) throws Exception {
        if (over) return;
        put("{\"kind\":\"" + why + "\"}");
        over = true;
    }

    static void put(String s) throws IOException {
        size += s.length();
        file.write(s);
        file.write('\n');
        file.flush();
    }

    static String quote(String s) {
        StringBuilder b = new StringBuilder("\"");
        for (char c : s.toCharArray()) {
            if (c == '"' || c == '\\') b.append('\\').append(c);
            else if (c == '\n') b.append("\\n");
            else if (c < 32 || Character.isSurrogate(c)) b.append(String.format("\\u%04x", (int) c));
            else b.append(c);
        }
        return b.append('"').toString();
    }

    static void step(String kind, int line, int next, String value) throws Exception {
        drain();
        List<Object[]> rows = new ArrayList<>();
        int n = stack.size();
        StringBuilder b = new StringBuilder("{\"kind\":\"" + kind + "\",\"line\":" + line + ",\"next\":" + next + ",\"frames\":[[\"\",[");
        statics(b);
        b.append("]]");
        for (int i = 0; i < n; i++) {
            if (n > 8 && i >= 2 && i < n - 6) continue;
            b.append(",[").append(quote(stack.get(i).name)).append(",[");
            locals(b, i);
            b.append("]]");
        }
        b.append("]");
        if (value != null) b.append(",\"value\":").append(quote(cut(value, 120)));
        if (waiting.size() > 0) {
            b.append(",\"out\":").append(quote(cut(new String(waiting.toByteArray(), StandardCharsets.UTF_8), 2000)));
            waiting.reset();
        }
        put(b.append("}").toString());
        if (++steps >= STEPS || size > SIZE) stop("limit");
    }

    static String cut(String s, int n) { return s.length() <= n ? s : s.substring(0, n - 2) + " …"; }

    static void row(StringBuilder b, String name, Value v, String type) {
        if (b.charAt(b.length() - 1) != '[') b.append(',');
        String s;
        try {
            s = text(v, 0, new int[] {60});
        } catch (VMDisconnectedException e) {
            throw e;
        } catch (Exception e) {
            s = "?";
        }
        b.append('[').append(quote(name)).append(',').append(quote(cut(s, 160))).append(',').append(quote(type)).append(']');
    }

    static void statics(StringBuilder b) {
        int n = 0;
        for (ReferenceType c : new ArrayList<>(classes)) {
            if (!(c instanceof ClassType) || ((ClassType) c).isEnum()) continue;
            for (Field f : c.fields()) {
                if (!f.isStatic() || f.isSynthetic() || ++n > 40) continue;
                row(b, f.name(), c.getValue(f), type(f.genericSignature(), f.typeName()));
            }
        }
    }

    static void locals(StringBuilder b, int at) throws Exception {
        StackFrame f = frames().get(at);
        ObjectReference self = f.thisObject();
        List<LocalVariable> names;
        try {
            names = f.visibleVariables();
        } catch (AbsentInformationException e) {
            names = List.of();
        }
        if (names.size() > 40) names = names.subList(0, 40);
        // 値を文字にするとフレームは無効になることがあるので、先にぜんぶ読む
        Map<LocalVariable, Value> values = f.getValues(names);
        if (self != null && !title(f.location().method()).equals("ラムダ式")) row(b, "this", self, named(self.referenceType()));
        for (LocalVariable v : names) row(b, v.name(), values.get(v), type(v.genericSignature(), v.typeName()));
    }

    /** 名前のないクラスは、もとのクラスの名前で呼ぶ */
    static String named(ReferenceType t) {
        String name = simple(t.name());
        if (!name.contains("$") || !(t instanceof ClassType) || !mine.contains(t.name())) return name;
        ClassType c = (ClassType) t;
        return c.interfaces().isEmpty() ? c.superclass() == null ? name : named(c.superclass()) : named(c.interfaces().get(0));
    }

    static String simple(String name) {
        name = name.substring(name.lastIndexOf('.') + 1);
        String s = name.substring(name.lastIndexOf('$') + 1);
        return s.isEmpty() || Character.isDigit(s.charAt(0)) ? name : s;
    }

    /** 型の名前。List<Integer> のように中身の型も出す */
    static String type(String generic, String plain) {
        if (generic != null) {
            try {
                return signature(generic, new int[] {0});
            } catch (RuntimeException e) {
                // ふつうの名前を使う
            }
        }
        String dims = "";
        while (plain.endsWith("[]")) {
            plain = plain.substring(0, plain.length() - 2);
            dims += "[]";
        }
        return simple(plain) + dims;
    }

    static String signature(String s, int[] at) {
        char c = s.charAt(at[0]++);
        switch (c) {
            case '[': return signature(s, at) + "[]";
            case '*': return "?";
            case '+': return "? extends " + signature(s, at);
            case '-': return "? super " + signature(s, at);
            case 'T': {
                int end = s.indexOf(';', at[0]);
                String name = s.substring(at[0], end);
                at[0] = end + 1;
                return name;
            }
            case 'L': {
                StringBuilder name = new StringBuilder(), rest = new StringBuilder();
                while (s.charAt(at[0]) != ';') {
                    if (s.charAt(at[0]) == '<') {
                        at[0]++;
                        rest.setLength(0);
                        while (s.charAt(at[0]) != '>') rest.append(rest.length() > 0 ? ", " : "").append(signature(s, at));
                        at[0]++;
                    } else name.append(s.charAt(at[0]++));
                }
                at[0]++;
                return simple(name.toString().replace('/', '.')) + (rest.length() > 0 ? "<" + rest + ">" : "");
            }
            default: return "BbyteCcharDdoubleFfloatIintJlongSshortZboolean".replaceAll(".*" + c + "([a-z]+).*", "$1");
        }
    }

    static String text(Value v, int depth, int[] left) throws Exception {
        left[0]--;
        if (v == null) return "null";
        if (v instanceof VoidValue) return "";
        if (v instanceof CharValue) {
            char c = ((CharValue) v).value();
            return c < 32 ? "'" + (c == '\n' ? "\\n" : c == '\t' ? "\\t" : String.format("\\u%04x", (int) c)) + "'" : "'" + c + "'";
        }
        if (v instanceof PrimitiveValue) return v.toString();
        if (v instanceof StringReference) {
            String s = ((StringReference) v).value();
            return quote(s.length() > 80 ? s.substring(0, 80) + "…" : s).replaceAll("\\\\u00([01].)", "\\\\x$1");
        }
        if (depth > 3) return "…";
        if (v instanceof ArrayReference) return list((ArrayReference) v, "{", "}", depth, left);
        ObjectReference o = (ObjectReference) v;
        ClassType t = (ClassType) o.referenceType();
        String name = t.name();
        if (name.startsWith("java.")) {
            Field boxed = t.fieldByName("value");
            if (boxed != null && boxed.type() instanceof PrimitiveType) return text(o.getValue(boxed), depth, left);
            if (is(t, "java.util.Collection") && name.startsWith("java.util.")) {
                Value a = call(o, "toArray", "()[Ljava/lang/Object;");
                if (a instanceof ArrayReference) return list((ArrayReference) a, "[", "]", depth, left);
            }
            if (is(t, "java.util.Map") && name.startsWith("java.util.")) {
                Value set = call(o, "entrySet", "()Ljava/util/Set;");
                Value a = set == null ? null : call((ObjectReference) set, "toArray", "()[Ljava/lang/Object;");
                if (a instanceof ArrayReference) return list((ArrayReference) a, "{", "}", depth, left);
            }
            Field key = t.fieldByName("key"), value = t.fieldByName("value");
            if (key != null && value != null) return text(o.getValue(key), depth, left) + "=" + text(o.getValue(value), depth, left);
            if (is(t, "java.lang.Throwable")) {
                Value why = o.getValue(t.fieldByName("detailMessage"));
                return simple(name) + (why == null ? "" : ": " + text(why, depth, left));
            }
            if (name.startsWith("java.time.") || name.startsWith("java.math.") || name.startsWith("java.lang.StringBu") || name.startsWith("java.util.Optional")) {
                Value s = call(o, "toString", "()Ljava/lang/String;");
                if (s instanceof StringReference) return name.contains("StringBu") ? text(s, depth, left) : ((StringReference) s).value();
            }
            return simple(name);
        }
        if (!mine.contains(name)) return name.contains("$$Lambda") ? "ラムダ式" : simple(name);
        if (is(t, "java.lang.Enum")) {
            for (ClassType c = t; c != null; c = c.superclass()) if (c.name().equals("java.lang.Enum")) return ((StringReference) o.getValue(c.fieldByName("name"))).value();
        }
        StringBuilder b = new StringBuilder(named(t)).append("(");
        int n = 0;
        List<Field> fields = new ArrayList<>();
        for (Field f : t.allFields()) if (!f.isStatic() && !f.isSynthetic() && mine.contains(f.declaringType().name())) fields.add(f);
        for (Field f : fields) {
            if (n++ > 0) b.append(", ");
            if (n > 12 || left[0] <= 0) {
                b.append("…");
                break;
            }
            b.append(f.name()).append("=").append(text(o.getValue(f), depth + 1, left));
        }
        return b.append(")").toString();
    }

    static String list(ArrayReference a, String open, String close, int depth, int[] left) throws Exception {
        StringBuilder b = new StringBuilder(open);
        int n = a.length();
        List<Value> values = n == 0 ? List.of() : a.getValues(0, Math.min(n, 21));
        for (int i = 0; i < values.size(); i++) {
            if (i > 0) b.append(", ");
            if (i == 20 || left[0] <= 0) {
                b.append("…");
                break;
            }
            b.append(text(values.get(i), depth + 1, left));
        }
        return b.append(close).toString();
    }

    static boolean is(ClassType t, String name) {
        for (ClassType c = t; c != null; c = c.superclass()) {
            if (c.name().equals(name)) return true;
        }
        for (InterfaceType i : t.allInterfaces()) if (i.name().equals(name)) return true;
        return false;
    }

    /** Java の部品の関数だけを呼ぶ。プログラムの toString() は呼ばない */
    static Value call(ObjectReference o, String name, String signature) {
        EventRequestManager m = vm.eventRequestManager();
        List<EventRequest> on = new ArrayList<>();
        for (List<? extends EventRequest> l : List.of(m.stepRequests(), m.methodExitRequests(), m.exceptionRequests())) for (EventRequest r : l) if (r.isEnabled()) on.add(r);
        try {
            for (Method x : o.referenceType().methodsByName(name, signature)) {
                if (x.isAbstract()) continue;
                for (EventRequest r : on) r.disable();
                return o.invokeMethod(main, x, List.of(), ObjectReference.INVOKE_SINGLE_THREADED);
            }
        } catch (VMDisconnectedException e) {
            throw e;
        } catch (Exception e) {
            return null;
        } finally {
            for (EventRequest r : on) r.enable();
        }
        return null;
    }
}
