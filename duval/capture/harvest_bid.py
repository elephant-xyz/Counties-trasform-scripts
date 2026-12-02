#!/usr/bin/env python3
"""Polite, resumable bulk harvest of the City of Jacksonville BID "All Permits" layer.

Keyset pagination on OBJECTID against a frozen snapshot (max OBJECTID at start).
Each page body is stored byte-for-byte (gzip container) with a receipt line.
Stops (non-zero) on repeated failures so an operator can check the VPN.
"""
import subprocess, gzip, hashlib, json, os, sys, time, urllib.parse, urllib.request, urllib.error, socket

OUT = sys.argv[1]
DELAY = float(os.environ.get("BID_DELAY", "1.5"))
LAYER = "https://maps.coj.net/bid/duval.ashx?HTTPS://CMVXDWVZDA.QQQ/Z4"
QUERY = LAYER + "/query"
REFERER = "https://maps.coj.net/bid/default.aspx"
UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36"
PAGE = 2000

os.makedirs(os.path.join(OUT, "pages"), exist_ok=True)
SNAP = os.path.join(OUT, "snapshot.json")
CKPT = os.path.join(OUT, "checkpoint.json")
RECEIPTS = os.path.join(OUT, "receipts.jsonl")


def post(params, timeout=120):
    # curl uses the macOS system trust store (python's bundled OpenSSL cannot verify the coj.net chain)
    body = urllib.parse.urlencode(params)
    t = time.time()
    p = subprocess.run(["curl", "-sS", "--compressed", "--max-time", str(timeout), "-A", UA, "-e", REFERER,
                        "-H", "Content-Type: application/x-www-form-urlencoded",
                        "--data-binary", body, "-o", "-", "-w", "\n%{http_code}", QUERY],
                       capture_output=True)
    if p.returncode != 0:
        raise ConnectionError("curl rc=%d %s" % (p.returncode, p.stderr.decode()[:200]))
    raw, _, code = p.stdout.rpartition(b"\n")
    status = int(code)
    if status != 200:
        raise ConnectionError("http %d %s" % (status, raw[:200]))
    return status, raw, time.time() - t, body


def robust(params):
    wait = 10
    for attempt in range(1, 7):
        try:
            status, raw, dt, body = post(params)
            doc = json.loads(raw)
            if "error" in doc:
                raise RuntimeError("arcgis error %s" % json.dumps(doc["error"])[:300])
            return status, raw, dt, body, doc
        except (urllib.error.URLError, socket.timeout, RuntimeError, ValueError, ConnectionError, OSError) as e:
            print(time.strftime("%H:%M:%S"), "attempt", attempt, "failed:", repr(e)[:300], flush=True)
            if attempt == 6:
                raise
            time.sleep(wait)
            wait = min(wait * 2, 300)


if os.path.exists(SNAP):
    snap = json.load(open(SNAP))
else:
    _, _, _, _, d = robust({"where": "1=1", "outFields": "OBJECTID", "returnGeometry": "false",
                            "orderByFields": "OBJECTID DESC", "resultRecordCount": "1", "f": "json"})
    max_oid = int(d["features"][0]["attributes"]["OBJECTID"])
    time.sleep(DELAY)
    _, _, _, _, d = robust({"where": "OBJECTID <= %d" % max_oid, "returnCountOnly": "true", "f": "json"})
    snap = {"maxObjectId": max_oid, "count": int(d["count"]),
            "observedAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
            "layerUrl": LAYER, "pageSize": PAGE}
    json.dump(snap, open(SNAP, "w"), indent=1)
print("snapshot", snap, flush=True)

ck = json.load(open(CKPT)) if os.path.exists(CKPT) else {"lastObjectId": 0, "pages": 0, "rows": 0}
max_oid = snap["maxObjectId"]
slow = 0
while ck["lastObjectId"] < max_oid:
    where = "OBJECTID > %d AND OBJECTID <= %d" % (ck["lastObjectId"], max_oid)
    params = {"where": where, "outFields": "*", "returnGeometry": "false",
              "orderByFields": "OBJECTID ASC", "resultRecordCount": str(PAGE), "f": "json"}
    status, raw, dt, body, doc = robust(params)
    feats = doc.get("features")
    if not isinstance(feats, list):
        print("page omitted features", flush=True); sys.exit(2)
    if not feats:
        break
    oids = [f["attributes"]["OBJECTID"] for f in feats]
    if oids != sorted(oids) or oids[0] <= ck["lastObjectId"]:
        print("ordering violation", flush=True); sys.exit(3)
    name = "page-%06d-oid-%09d-%09d.json.gz" % (ck["pages"], oids[0], oids[-1])
    tmp = os.path.join(OUT, "pages", name + ".tmp")
    with open(tmp, "wb") as fh:
        with gzip.GzipFile(fileobj=fh, mode="wb", mtime=0) as gz:
            gz.write(raw)
    os.rename(tmp, os.path.join(OUT, "pages", name))
    rec = {"page": ck["pages"], "file": name, "method": "POST", "url": QUERY, "body": body,
           "referer": REFERER, "status": status, "bytes": len(raw),
           "sha256": hashlib.sha256(raw).hexdigest(), "rows": len(feats),
           "firstObjectId": oids[0], "lastObjectId": oids[-1], "elapsedSec": round(dt, 2),
           "capturedAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())}
    with open(RECEIPTS, "a") as fh:
        fh.write(json.dumps(rec) + "\n")
    ck = {"lastObjectId": oids[-1], "pages": ck["pages"] + 1, "rows": ck["rows"] + len(feats)}
    json.dump(ck, open(CKPT + ".tmp", "w")); os.rename(CKPT + ".tmp", CKPT)
    if ck["pages"] % 25 == 0:
        print(time.strftime("%H:%M:%S"), ck, "last %.1fs" % dt, flush=True)
    # slow down if the server is getting slower
    slow = slow + 1 if dt > 30 else 0
    time.sleep(DELAY * (4 if slow >= 3 else 1))

if ck["rows"] > snap["count"]:
    print("ROW COUNT EXCEEDS SNAPSHOT", ck, snap, flush=True); sys.exit(4)
json.dump({"done": True, **ck, "snapshotCount": snap["count"],
           "finishedAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())},
          open(os.path.join(OUT, "DONE.json"), "w"))
print("DONE", ck, snap, flush=True)
