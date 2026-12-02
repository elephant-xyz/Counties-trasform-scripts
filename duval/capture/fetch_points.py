#!/usr/bin/env python3
"""Fetch the City's point geometry from the BID All Permits layer (same proxy, Referer and rate as the harvest).
  no-re : every record with no RE number and an ADDRESS_ID (keyset pages of 2,000)
  sample: a validation sample of records that carry an RE (pages of 500 at random OBJECTID starts)
Usage: fetch_points.py <out-dir>
"""
import gzip, hashlib, json, os, random, subprocess, sys, time, urllib.parse

OUT = sys.argv[1]; os.makedirs(OUT + "/pages", exist_ok=True)
QUERY = "https://maps.coj.net/bid/duval.ashx?HTTPS://CMVXDWVZDA.QQQ/Z4/query"
REFERER = "https://maps.coj.net/bid/default.aspx"
UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36"
MAXOID = 3793382  # the harvest snapshot
FIELDS = "OBJECTID,RecordID,RE,ADDRESS_ID,GEOSCORE,TRUE_LOCATION"
rc = open(OUT + "/receipts.jsonl", "a")


def fetch(name, where, count):
    path = OUT + "/pages/" + name
    if os.path.exists(path):
        return json.load(gzip.open(path))
    body = urllib.parse.urlencode({"where": where, "outFields": FIELDS, "returnGeometry": "true", "outSR": "4326",
                                   "geometryPrecision": "7", "orderByFields": "OBJECTID ASC", "resultRecordCount": str(count), "f": "json"})
    for attempt in (1, 2, 3):
        t = time.time()
        p = subprocess.run(["curl", "-sS", "--compressed", "--max-time", "120", "-A", UA, "-e", REFERER,
                            "-H", "Content-Type: application/x-www-form-urlencoded", "--data-binary", body, "-o", "-", "-w", "\n%{http_code}", QUERY], capture_output=True)
        raw, _, code = p.stdout.rpartition(b"\n")
        try:
            doc = json.loads(raw)
            if p.returncode == 0 and code == b"200" and "error" not in doc: break
        except ValueError: pass
        print("attempt", attempt, "failed", p.returncode, code, raw[:150], flush=True)
        if attempt == 3: sys.exit(5)
        time.sleep(20 * attempt)
    with open(path + ".tmp", "wb") as fh:
        with gzip.GzipFile(fileobj=fh, mode="wb", mtime=0) as gz: gz.write(raw)
    os.rename(path + ".tmp", path)
    rc.write(json.dumps({"file": name, "method": "POST", "url": QUERY, "body": body, "status": 200, "bytes": len(raw),
                         "sha256": hashlib.sha256(raw).hexdigest(), "rows": len(doc["features"]), "elapsedSec": round(time.time() - t, 2),
                         "capturedAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())}) + "\n"); rc.flush()
    time.sleep(1.5)
    return doc


last = 0; n = 0; i = 0
while True:
    doc = fetch("no-re-%04d.json.gz" % i, "(RE IS NULL OR RE = '') AND ADDRESS_ID IS NOT NULL AND OBJECTID > %d AND OBJECTID <= %d" % (last, MAXOID), 2000)
    fs = doc["features"]
    if not fs: break
    n += len(fs); last = fs[-1]["attributes"]["OBJECTID"]; i += 1
    if i % 10 == 0: print("no-re pages", i, "rows", n, flush=True)
print("no-re rows", n, flush=True)
random.seed(12031)
starts = sorted(random.sample(range(1, MAXOID - 5000), 14)); m = 0
for j, s in enumerate(starts):
    doc = fetch("sample-%02d-oid-%d.json.gz" % (j, s), "RE IS NOT NULL AND RE <> '' AND OBJECTID > %d AND OBJECTID <= %d" % (s, MAXOID), 500)
    m += len(doc["features"])
random.seed(904)
for j, s in enumerate(sorted(random.sample(range(1, MAXOID - 5000), 60))):
    doc = fetch("sample2-%02d-oid-%d.json.gz" % (j, s), "RE IS NOT NULL AND RE <> '' AND OBJECTID > %d AND OBJECTID <= %d" % (s, MAXOID), 100)
    m += len(doc["features"])
print("sample rows", m, "POINT FETCH DONE", flush=True)
