#!/usr/bin/env python3
"""Linux/X11 comparison. Run under xvfb-run, with psutil and Playwright installed."""
import argparse
import json
import os
from pathlib import Path
import re
import statistics
import subprocess
import tempfile
import time
import signal

import psutil
from playwright.sync_api import sync_playwright

def wait_for(fn, timeout=30):
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        value = fn()
        if value:
            return value
        time.sleep(0.02)
    raise TimeoutError("application did not become ready")

def proc_tree(roots):
    processes = {}
    for root in roots:
        try:
            p = psutil.Process(root.pid)
            for q in [p] + p.children(recursive=True):
                processes[q.pid] = q
        except psutil.Error:
            pass
    return list(processes.values())

def memory(roots):
    rss = pss = 0
    for p in proc_tree(roots):
        try:
            m = p.memory_full_info()
            rss += m.rss
            pss += m.pss
        except (psutil.NoSuchProcess, psutil.ZombieProcess):
            continue
    return rss, pss

def cpu(roots):
    result = {}
    for p in proc_tree(roots):
        try:
            t = p.cpu_times()
            result[(p.pid,p.create_time())] = t.user+t.system
        except psutil.Error:
            pass
    return result

def stop(p):
    if p is None:
        return
    # All benchmark processes are launched in their own session.
    try:
        os.killpg(p.pid, signal.SIGTERM)
    except ProcessLookupError:
        pass
    try:
        p.wait(timeout=5)
    except subprocess.TimeoutExpired:
        try:
            os.killpg(p.pid, signal.SIGKILL)
        except ProcessLookupError:
            pass
        p.wait()

def check_alive(p):
    if p.poll() is not None:
        raise RuntimeError(f"{p.args[0]} exited with {p.returncode}")

def run_one(kind, binary, chromium):
    with tempfile.TemporaryDirectory(prefix="kakisute-bench-") as work:
        work = Path(work)
        env = dict(os.environ, XDG_CONFIG_HOME=str(work/"config"))
        root = browser = None
        connection = None
        log = work/"application.log"
        try:
            with log.open("wb") as fp:
                begin = time.monotonic()
                if kind == "Rust":
                    ready = work/"ready"
                    env["KAKISUTE_BENCH_READY"] = str(ready)
                    root = subprocess.Popen([str(binary)],env=env,stdout=fp,stderr=subprocess.STDOUT,start_new_session=True)
                    def native_ready():
                        check_alive(root)
                        if not ready.exists():
                            return False
                        return subprocess.run(
                            ["xdotool","search","--onlyvisible","--name","Kakisute"],
                            stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,
                        ).returncode == 0
                    wait_for(native_ready)
                    roots = [root]
                else:
                    env["KAKISUTE_NO_BROWSER"] = "1"
                    root = subprocess.Popen([str(binary),"--foreground"],env=env,stdout=fp,stderr=subprocess.STDOUT,start_new_session=True)
                    def find_url():
                        check_alive(root)
                        m = re.search(r"http://127\.0\.0\.1:\d+/\?token=[0-9a-f]+",log.read_text(errors="replace"))
                        return m.group(0) if m else None
                    url = wait_for(find_url)
                    profile = work/"chrome"
                    browser = subprocess.Popen([
                        chromium.executable_path,"--no-sandbox","--disable-dev-shm-usage",
                        "--no-first-run","--no-default-browser-check","--disable-background-networking",
                        "--disable-component-update","--disable-extensions","--disable-sync",
                        "--remote-debugging-port=0",f"--user-data-dir={profile}",
                        "--window-size=1100,760",url
                    ],stdout=fp,stderr=subprocess.STDOUT,start_new_session=True)
                    portfile = profile/"DevToolsActivePort"
                    def get_port():
                        check_alive(browser)
                        if portfile.exists():
                            first = portfile.read_text().splitlines()
                            if first and first[0].isdigit():
                                return first[0]
                        return None
                    port = wait_for(get_port)
                    connection = chromium.connect_over_cdp(f"http://127.0.0.1:{port}")
                    context = connection.contexts[0]
                    page = next((p for p in context.pages if p.url.startswith(url)),None)
                    if page is None:
                        page = context.pages[0] if context.pages else context.wait_for_event("page",timeout=10000)
                    page.wait_for_url(url,timeout=15000)
                    page.wait_for_function("document.querySelector('#source')?.value.length > 0")
                    roots = [root,browser]
                startup = (time.monotonic()-begin)*1000
                # Exclude initial font upload, Python diagnostics and startup housekeeping.
                time.sleep(4)
                samples = [memory(roots)]
                before = cpu(roots)
                tick = time.monotonic()
                for _ in range(5):
                    time.sleep(1)
                    samples.append(memory(roots))
                after = cpu(roots)
                elapsed = time.monotonic()-tick
                cpu_pct = 100*sum(max(0,t-before.get(p,0)) for p,t in after.items())/elapsed
                return {"startup_ms":round(startup,2),
                        "rss_mib":round(statistics.median(x[0] for x in samples)/2**20,2),
                        "pss_mib":round(statistics.median(x[1] for x in samples)/2**20,2),
                        "cpu_percent_one_core":round(cpu_pct,3)}
        except Exception:
            print(log.read_text(errors="replace")[-6000:] if log.exists() else "",flush=True)
            raise
        finally:
            if connection is not None:
                try: connection.close()
                except Exception: pass
            stop(browser)
            stop(root)

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("--go",type=Path,required=True)
    parser.add_argument("--rust",type=Path,required=True)
    parser.add_argument("--trials",type=int,default=3)
    parser.add_argument("--output",type=Path,default=Path("benchmark.json"))
    args=parser.parse_args()
    if args.trials<1:
        parser.error("--trials must be >= 1")
    binaries={"Go":args.go.resolve(),"Rust":args.rust.resolve()}
    results={k:[] for k in binaries}
    with sync_playwright() as p:
        for trial in range(args.trials):
            # Alternate order to reduce systematic effects of warming OS caches.
            for kind in (["Go","Rust"] if trial%2==0 else ["Rust","Go"]):
                sample=run_one(kind,binaries[kind],p.chromium)
                results[kind].append(sample)
                print(kind,trial+1,json.dumps(sample),flush=True)
    medians={k:{metric:round(statistics.median(s[metric] for s in v),3) for metric in v[0]} for k,v in results.items()}
    report={"environment":{"platform":os.uname().sysname,"machine":os.uname().machine,"display":os.environ.get("DISPLAY"),
                         "cpu_count":os.cpu_count(),"memory_bytes":psutil.virtual_memory().total,
                         "browser":"dedicated fresh Chromium profile per trial",
                         "go_commit":os.environ.get("GO_BENCH_COMMIT"),"rust_commit":os.environ.get("GITHUB_SHA"),
                         "startup_definition":"process start to editor-ready check; Rust first UI layout + visible window, Go initialized textarea via CDP"},
            "binary_bytes":{k:v.stat().st_size for k,v in binaries.items()},
            "samples":results,"medians":medians}
    args.output.write_text(json.dumps(report,ensure_ascii=False,indent=2)+"\n")
    lines=["| Metric | Go + Chromium | Rust native |","|---|---:|---:|",
           f"| Binary bytes | {report['binary_bytes']['Go']} | {report['binary_bytes']['Rust']} |"]
    for metric in medians["Go"]:
        lines.append(f"| {metric} | {medians['Go'][metric]} | {medians['Rust'][metric]} |")
    summary="\n".join(lines)+"\n"
    print(summary)
    if os.environ.get("GITHUB_STEP_SUMMARY"):
        with open(os.environ["GITHUB_STEP_SUMMARY"],"a") as f:
            f.write("### Linux Xvfb benchmark (median)\n\n"+summary+"\nFresh Chromium process included; not representative of reusing an open browser. Virtual display; startup readiness is approximate, and Rust feature parity is incomplete.\n")

if __name__=="__main__":
    main()
