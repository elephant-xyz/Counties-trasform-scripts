#!/usr/bin/env python3
"""Resumable, polite ArcGIS FeatureServer collector (OBJECTID-range pages, gzipped).

Usage: collect_arcgis.py <layer_query_url> <out_dir> <min_oid> <max_oid> <outFields> [page=2000] [conc=2]

Each page is saved as <out_dir>/pages/oid_<start>_<end>.json.gz (raw response bytes, gzip).
A JSONL manifest (<out_dir>/manifest.jsonl) records, per page: oid range, exact
source_http_request, url, http status, row count, sha256 of raw body, bytes, elapsed.
Pages already present in the manifest with status 200 and a matching file are skipped.
Stops if free disk drops below 1 GB.
"""
import gzip, hashlib, json, os, shutil, sys, threading, time, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor

URL, OUT, LO, HI, FIELDS = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4]), sys.argv[5]
PAGE = int(sys.argv[6]) if len(sys.argv) > 6 else 2000
CONC = int(sys.argv[7]) if len(sys.argv) > 7 else 2
UA = "oracle-public-data/1.0"
os.makedirs(f"{OUT}/pages", exist_ok=True)
MAN = f"{OUT}/manifest.jsonl"
lock = threading.Lock()
stop = threading.Event()
stats = {"requests": 0, "retries": 0, "errors": 0, "http_codes": {}}

done = set()
if os.path.exists(MAN):
    for line in open(MAN):
        r = json.loads(line)
        if r.get("http_status") == 200 and r.get("ok") and os.path.exists(r["file"]):
            done.add(r["oid_start"])


def build(start, end):
    qs = {
        "f": ["json"],
        "orderByFields": ["OBJECTID"],
        "outFields": [FIELDS],
        "returnGeometry": ["false"],
        "where": [f"OBJECTID>={start} AND OBJECTID<{end}"],
    }
    req = {"method": "GET", "multiValueQueryString": qs, "url": URL}
    full = URL + "?" + urllib.parse.urlencode({k: v[0] for k, v in qs.items()})
    return req, full


def fetch(start):
    if stop.is_set():
        return
    end = min(start + PAGE, HI + 1)
    req, full = build(start, end)
    delay = 2.0
    for attempt in range(8):
        if shutil.disk_usage(OUT).free < 1 << 30:
            stop.set(); print("STOP: free disk < 1 GB", flush=True); return
        t0 = time.time()
        code, body, err = None, b"", None
        try:
            with urllib.request.urlopen(urllib.request.Request(full, headers={"User-Agent": UA}), timeout=120) as resp:
                code, body = resp.status, resp.read()
        except urllib.error.HTTPError as e:
            code, err = e.code, str(e)
        except Exception as e:  # network
            err = repr(e)
        el = time.time() - t0
        with lock:
            stats["requests"] += 1
            stats["http_codes"][str(code)] = stats["http_codes"].get(str(code), 0) + 1
        ok, rows = False, None
        if code == 200:
            try:
                d = json.loads(body)
                if "error" in d:
                    err = json.dumps(d["error"])[:300]
                else:
                    rows = len(d.get("features", []))
                    ok = not d.get("exceededTransferLimit", False) or rows == end - start
                    if not ok:
                        err = "exceededTransferLimit with short page"
            except Exception as e:
                err = "bad json: " + repr(e)
        if ok:
            fn = f"{OUT}/pages/oid_{start:07d}_{end:07d}.json.gz"
            with gzip.open(fn, "wb", compresslevel=6) as g:
                g.write(body)
            rec = {"oid_start": start, "oid_end_exclusive": end, "url": URL, "source_http_request": req,
                   "http_status": code, "row_count": rows, "sha256": hashlib.sha256(body).hexdigest(),
                   "bytes": len(body), "elapsed_s": round(el, 3), "attempt": attempt + 1, "ok": True,
                   "file": fn, "fetched_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())}
            with lock:
                open(MAN, "a").write(json.dumps(rec) + "\n")
            time.sleep(0.25)
            return
        with lock:
            stats["retries"] += 1
            open(f"{OUT}/errors.jsonl", "a").write(json.dumps({"oid_start": start, "http_status": code, "error": err, "attempt": attempt + 1, "at": time.time()}) + "\n")
        time.sleep(delay)
        delay = min(delay * 2, 120)
    with lock:
        stats["errors"] += 1
    print(f"FAILED page {start}", flush=True)


starts = [s for s in range(LO, HI + 1, PAGE) if s not in done]
print(f"pages total={len(range(LO, HI + 1, PAGE))} todo={len(starts)} skip={len(done)}", flush=True)
t0 = time.time()
with ThreadPoolExecutor(CONC) as ex:
    list(ex.map(fetch, starts))
stats["wall_s"] = round(time.time() - t0, 1)
print(json.dumps(stats), flush=True)
open(f"{OUT}/run_stats.jsonl", "a").write(json.dumps({**stats, "todo": len(starts), "at": time.time()}) + "\n")
