#!/usr/bin/env python3
"""Polite single fetch: robots.txt first (saved), per-host min gap (file lock), raw bytes + receipt.
usage: pfetch.py <outdir> <url> [name] [--gap S]
exit 0 ok (2xx/3xx/404 recorded), 3 robots disallow, 4 stop-status (401/403/429/challenge), 5 network error."""
import sys, os, time, json, hashlib, fcntl, urllib.parse, urllib.request, urllib.robotparser, ssl, re

UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36"
STATE = (os.environ['WAKE_WORK_DIR'] + "/track-e/gap-v9/round2/county-inspected/.hoststate")
GAPS = {"web.archive.org": 8.0}
BANNED = ("smartgovcommunity.com", "energovpub.tylerhost.net", "services.wake.gov", "maps.raleighnc.gov", "maps.wake.gov")
os.makedirs(STATE, exist_ok=True)

def wait_turn(host, gap):
    lk = open(os.path.join(STATE, host + ".lock"), "a+")
    fcntl.flock(lk, fcntl.LOCK_EX)
    p = os.path.join(STATE, host + ".last")
    last = float(open(p).read()) if os.path.exists(p) else 0
    d = last + gap - time.time()
    if d > 0: time.sleep(d)
    return lk, p

def raw_get(url, timeout=120):
    import subprocess, tempfile
    with tempfile.TemporaryDirectory() as td:
        b, h = os.path.join(td, "b"), os.path.join(td, "h")
        r = subprocess.run(["curl", "-sS", "-L", "--max-redirs", "5", "-m", str(timeout), "-A", UA, "-H", "Accept-Language: en-US,en;q=0.9",
                            "-D", h, "-o", b, "-w", "%{http_code} %{url_effective}", url], capture_output=True, text=True)
        if r.returncode != 0:
            raise RuntimeError(f"curl rc={r.returncode} {r.stderr.strip()[:200]}")
        code, final = r.stdout.split(" ", 1)
        hdrs = {}
        for line in open(h, errors="replace").read().splitlines():
            if ":" in line: k, v = line.split(":", 1); hdrs[k.strip().title()] = v.strip()
        return int(code), open(b, "rb").read(), hdrs, final

def fetch(outdir, url, name=None, gap=None):
    u = urllib.parse.urlsplit(url); host = u.hostname
    if any(host.endswith(b) for b in BANNED):
        print("BANNED host", host); return 3, None
    gap = gap or GAPS.get(host, 2.5)
    rdir = os.path.join(outdir, "robots"); os.makedirs(rdir, exist_ok=True)
    rp_path = os.path.join(rdir, host + ".txt")
    if not os.path.exists(rp_path):
        lk, p = wait_turn(host, gap)
        try:
            st, body, h, _ = raw_get(f"{u.scheme}://{host}/robots.txt", 30)
        except Exception as e:
            st, body = -1, str(e).encode()
        open(p, "w").write(str(time.time())); lk.close()
        open(rp_path, "wb").write(body)
        json.dump({"url": f"{u.scheme}://{host}/robots.txt", "time": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()), "status": st, "bytes": len(body), "sha256": hashlib.sha256(body).hexdigest()}, open(rp_path + ".receipt.json", "w"))
        # User decision 2026-11-28: Esri-hosted services*.arcgis.com answer robots.txt with 403 "Invalid URL" = no robots file (allowed).
        esri_no_robots = host.endswith(".arcgis.com") and host.startswith("services") and body.strip() == b"Invalid URL"
        if st in (401, 403, 429) and not esri_no_robots:
            print(f"STOP robots status {st} {host}"); return 4, None
    meta = json.load(open(rp_path + ".receipt.json"))
    if meta["status"] == 200:
        rp = urllib.robotparser.RobotFileParser(); rp.parse(open(rp_path, encoding="utf-8", errors="replace").read().splitlines())
        if not rp.can_fetch(UA, url) or not rp.can_fetch("*", url):
            print(f"ROBOTS-DISALLOW {url}"); return 3, None
        cd = rp.crawl_delay("*") or rp.crawl_delay(UA)
        if cd: gap = max(gap, float(cd))
    name = name or re.sub(r"[^A-Za-z0-9._-]+", "_", (u.path + ("_" + u.query if u.query else "")))[-150:].strip("_") or "index"
    rawdir = os.path.join(outdir, "raw"); os.makedirs(rawdir, exist_ok=True)
    fp = os.path.join(rawdir, name)
    lk, p = wait_turn(host, gap)
    t = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
    try:
        st, body, h, final = raw_get(url, int(os.environ.get("PFETCH_TIMEOUT", "120")))
    except Exception as e:
        open(p, "w").write(str(time.time())); lk.close()
        rec = {"url": url, "time": t, "status": None, "error": repr(e)[:300]}
        open(os.path.join(outdir, "receipts.ndjson"), "a").write(json.dumps(rec) + "\n")
        print("NETERR", repr(e)[:200]); return 5, None
    open(p, "w").write(str(time.time())); lk.close()
    open(fp, "wb").write(body)
    rec = {"url": url, "final_url": final, "time": t, "status": st, "bytes": len(body), "sha256": hashlib.sha256(body).hexdigest(),
           "content_type": h.get("Content-Type"), "file": os.path.relpath(fp, outdir)}
    open(os.path.join(outdir, "receipts.ndjson"), "a").write(json.dumps(rec) + "\n")
    low = body[:4000].lower()
    if st in (401, 403, 429) or b"captcha" in low or b"just a moment" in low:
        print(f"STOP {st} {url}"); return 4, fp
    print(st, len(body), fp)
    return 0, fp

if __name__ == "__main__":
    a = sys.argv[1:]; gap = None
    if "--gap" in a: i = a.index("--gap"); gap = float(a[i + 1]); del a[i:i + 2]
    rc, _ = fetch(a[0], a[1], a[2] if len(a) > 2 else None, gap)
    sys.exit(rc)
