#!/usr/bin/env python3
"""Harvest Clark County ACCELA_XAPO_POINTS (open ArcGIS MapServer) address points -> parcel. ~1 req/s, resumable.
Raw page bodies are kept byte-for-byte (gzip) with a receipts.ndjson line per page."""
import gzip, hashlib, json, os, sys, time, urllib.parse, urllib.request
X = "https://maps.clarkcountynv.gov/arcgis/rest/services/Accela/ACCELA_XAPO_POINTS/MapServer/0/query"
OUT = os.path.expanduser("~/oracle-runtime/data/artifacts/addresses/clark/xapo-20261130")
F = "OBJECTID,parcel,addressStatus,houseNumberStart,houseFractionStart,unitStart,unitEnd,streetDirection,streetName,streetSuffix,city,zip,sourceFlag,Mod_Date"
rc = open(f"{OUT}/receipts.ndjson", "a")
done = {int(f.split(".")[0]) for f in os.listdir(f"{OUT}/raw")}
last = max(done) if done else 0
lastoid = 0
if done:
    feats = json.loads(gzip.open(f"{OUT}/raw/{last:05d}.json.gz").read())["features"]
    lastoid = feats[-1]["attributes"]["OBJECTID"] if feats else None
page = last + 1 if done else 0
while lastoid is not None:
    q = {"where": f"OBJECTID > {lastoid}", "outFields": F, "returnGeometry": "false", "orderByFields": "OBJECTID", "resultRecordCount": "2000", "f": "json"}
    url = X + "?" + urllib.parse.urlencode(q)
    for a in range(5):
        try:
            r = urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "open-data-client/1.0"}), timeout=90)
            body = r.read(); st = r.status; break
        except Exception as e:
            print("retry", page, e, flush=True); time.sleep(10 * (a + 1))
    else:
        sys.exit("failed page %d" % page)
    d = json.loads(body)
    if "error" in d: sys.exit("error %s" % d["error"])
    feats = d.get("features", [])
    with open(f"{OUT}/raw/{page:05d}.json.gz.tmp", "wb") as f: f.write(gzip.compress(body))
    os.rename(f"{OUT}/raw/{page:05d}.json.gz.tmp", f"{OUT}/raw/{page:05d}.json.gz")
    rc.write(json.dumps({"page": page, "request": {"method": "GET", "url": X, "params": q}, "status": st, "bytes": len(body), "sha256": hashlib.sha256(body).hexdigest(), "features": len(feats), "fetchedAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())}) + "\n"); rc.flush()
    if page % 25 == 0: print(page, len(feats), flush=True)
    lastoid = feats[-1]["attributes"]["OBJECTID"] if feats else None
    page += 1
    time.sleep(1.0)
print("done pages", page, flush=True)
