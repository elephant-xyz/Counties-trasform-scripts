#!/usr/bin/env python3
"""Pilot: fetch every BID permit of ~25 chosen parcels (one request per parcel, by RE).
Writes pages + receipts in the same shape as the bulk harvest so the converter is shared.
Usage: pilot_fetch.py <out-dir> <re-list-file>
"""
import gzip, hashlib, json, os, subprocess, sys, time, urllib.parse

OUT, LIST = sys.argv[1:3]
QUERY = "https://maps.coj.net/bid/duval.ashx?HTTPS://CMVXDWVZDA.QQQ/Z4/query"
REFERER = "https://maps.coj.net/bid/default.aspx"
UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36"
os.makedirs(os.path.join(OUT, "pages"), exist_ok=True)
res = [l.strip() for l in open(LIST) if l.strip()]
with open(os.path.join(OUT, "receipts.jsonl"), "w") as rc:
    for i, re_ in enumerate(res):
        body = urllib.parse.urlencode({"where": "RE = '%s'" % re_, "outFields": "*", "returnGeometry": "false",
                                       "orderByFields": "OBJECTID ASC", "f": "json"})
        t = time.time()
        p = subprocess.run(["curl", "-sS", "--compressed", "--max-time", "120", "-A", UA, "-e", REFERER,
                            "-H", "Content-Type: application/x-www-form-urlencoded", "--data-binary", body,
                            "-o", "-", "-w", "\n%{http_code}", QUERY], capture_output=True)
        raw, _, code = p.stdout.rpartition(b"\n")
        dt = time.time() - t
        doc = json.loads(raw)
        assert int(code) == 200 and "error" not in doc, (code, raw[:200])
        if doc.get("exceededTransferLimit"):
            print(re_, "SKIPPED: more than one page of permits", flush=True); time.sleep(1.5); continue
        name = "page-%06d-re-%s.json.gz" % (i, re_.replace(" ", ""))
        with open(os.path.join(OUT, "pages", name), "wb") as fh:
            with gzip.GzipFile(fileobj=fh, mode="wb", mtime=0) as gz:
                gz.write(raw)
        rc.write(json.dumps({"page": i, "file": name, "method": "POST", "url": QUERY, "body": body, "referer": REFERER,
                             "status": int(code), "bytes": len(raw), "sha256": hashlib.sha256(raw).hexdigest(),
                             "rows": len(doc["features"]), "elapsedSec": round(dt, 2),
                             "capturedAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())}) + "\n")
        print(re_, len(doc["features"]), round(dt, 2), flush=True)
        time.sleep(1.5)
