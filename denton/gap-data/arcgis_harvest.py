#!/usr/bin/env python3
"""Polite, resumable ArcGIS REST layer harvester (anonymous). One worker, >=1.5 s between requests.
Usage: arcgis_harvest.py <layer_url> <where> <out_dir> [--page N] [--fields *] [--outsr 4326]
Writes out_dir/page-XXXXX.geojson (raw response bytes) + out_dir/manifest.jsonl (url, sha256, bytes, count)."""
import sys, os, json, time, hashlib, urllib.request, urllib.parse, datetime
url, where, out = sys.argv[1], sys.argv[2], sys.argv[3]
def opt(k, d):
    return sys.argv[sys.argv.index(k)+1] if k in sys.argv else d
page = int(opt('--page', '1000')); fields = opt('--fields', '*'); outsr = opt('--outsr', '4326')
os.makedirs(out, exist_ok=True)
UA = {"User-Agent": "Mozilla/5.0 (open-data research client)"}
def get(u):
    for a in range(6):
        try:
            with urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=120) as r: return r.read()
        except Exception as e:
            print("retry", a, e, flush=True); time.sleep(20*(a+1))
    raise SystemExit("failed " + u)
meta = json.loads(get(url + "?f=json")); time.sleep(1.5)
json.dump(meta, open(os.path.join(out, "layer.json"), "w"), indent=1)
q = url + "/query?" + urllib.parse.urlencode({"where": where, "returnIdsOnly": "true", "f": "json"})
ids = sorted(json.loads(get(q)).get("objectIds") or []); time.sleep(1.5)
oid = meta.get("objectIdField") or next((f["name"] for f in meta.get("fields", []) if f["type"] == "esriFieldTypeOID"), "OBJECTID")
print("ids", len(ids), "oidField", oid, flush=True)
man = os.path.join(out, "manifest.jsonl")
covered = set()
if os.path.exists(man):
    for l in open(man):
        r = json.loads(l); covered.update(range(r["oid_min"], r["oid_max"] + 1)) if "oid_min" in r else None
def fetch(chunk, tag, depth=0):
    params = {"where": f"{oid}>={chunk[0]} AND {oid}<={chunk[-1]}" + (f" AND ({where})" if where != "1=1" else ""),
              "outFields": fields, "outSR": outsr, "returnGeometry": "true", "f": "geojson"}
    body = urllib.parse.urlencode(params).encode()
    for a in range(3):
        try:
            req = urllib.request.Request(url + "/query", data=body, headers=UA)
            with urllib.request.urlopen(req, timeout=300) as r: raw = r.read()
            d = json.loads(raw)
            if "error" in d: raise ValueError(str(d["error"])[:200])
            n = len(d.get("features", [])); break
        except Exception as e:
            print("retry", tag, a, e, flush=True); time.sleep(15*(a+1))
    else:
        if len(chunk) == 1: print("GIVEUP oid", chunk[0], flush=True); return
        h = len(chunk)//2; fetch(chunk[:h], tag+"a", depth+1); fetch(chunk[h:], tag+"b", depth+1); return
    fn = os.path.join(out, f"page-{tag}.geojson"); open(fn, "wb").write(raw)
    rec = {"page": tag, "oid_min": chunk[0], "oid_max": chunk[-1], "file": os.path.basename(fn),
           "request": {"method": "POST", "url": url + "/query", "body": params},
           "features": n, "bytes": len(raw), "sha256": hashlib.sha256(raw).hexdigest(),
           "fetched_at": datetime.datetime.now(datetime.timezone.utc).isoformat()}
    open(man, "a").write(json.dumps(rec) + "\n"); print("page", tag, n, flush=True)
    time.sleep(1.5)
for i in range(0, len(ids), page):
    chunk = ids[i:i+page]
    if all(c in covered for c in chunk): continue
    fetch(chunk, f"{i//page:05d}")
print("DONE", flush=True)
