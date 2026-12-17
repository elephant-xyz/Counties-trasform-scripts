#!/usr/bin/env python3
"""Fetch Clark County Assessor parcel polygons (open MapServer Assessor/Layers/1) that intersect the Las Vegas permit
points in address-links-pip/{targets,validation}.ndjson. 2,000 ft envelope tiles containing a point (POST, paged by OID),
~1 request/s, raw bodies gzip'd byte-for-byte, one receipt line per request, resumable."""
import gzip, hashlib, json, os, sys, time, urllib.parse, urllib.request
URL = "https://maps.clarkcountynv.gov/arcgis/rest/services/Assessor/Layers/MapServer/1/query"
T = os.path.expanduser("~/oracle-runtime/data/transforms/clark/full-20261128-permits/address-links-pip")
OUT = os.path.expanduser("~/oracle-runtime/data/artifacts/parcels/clark/assessor-parcels-lvpip-20261130")
S = 2000.0  # 2,000 ft tiles (EPSG:3421) that contain at least one point
cells = set()
for f in ("targets.ndjson", "validation.ndjson"):
    for l in open(f"{T}/{f}"): d = json.loads(l); cells.add((int(d["x"] // S), int(d["y"] // S)))
cells = sorted(cells)
print(json.dumps({"tiles": len(cells)}), flush=True)
rc = open(f"{OUT}/receipts.ndjson", "a")
def fetch(cx, cy, off=0):
    tag = f"t{cx}_{cy}_o{off}"; path = f"{OUT}/raw/{tag}.json.gz"
    if os.path.exists(path):
        d = json.loads(gzip.open(path).read())
    else:
        env = {"xmin": cx * S, "ymin": cy * S, "xmax": (cx + 1) * S, "ymax": (cy + 1) * S, "spatialReference": {"wkid": 3421}}
        form = {"geometry": json.dumps(env), "geometryType": "esriGeometryEnvelope", "inSR": "3421", "outSR": "3421", "spatialRel": "esriSpatialRelIntersects",
                "outFields": "OID,APN,PARCELTYPE", "returnGeometry": "true", "orderByFields": "OID", "resultOffset": str(off), "resultRecordCount": "2000", "f": "json"}
        data = urllib.parse.urlencode(form).encode()
        for a in range(5):
            try:
                r = urllib.request.urlopen(urllib.request.Request(URL, data=data, headers={"User-Agent": "open-data-client/1.0", "Content-Type": "application/x-www-form-urlencoded"}), timeout=120)
                body = r.read(); status = r.status; break
            except Exception as e:
                print("retry", tag, e, flush=True); time.sleep(15 * (a + 1))
        else: sys.exit(f"failed {tag}")
        d = json.loads(body)
        if "error" in d: sys.exit(f"error {tag} {d['error']}")
        open(path + ".tmp", "wb").write(gzip.compress(body)); os.rename(path + ".tmp", path)
        rc.write(json.dumps({"tag": tag, "request": {"method": "POST", "url": URL, "form": form}, "status": status, "bytes": len(body),
                             "sha256": hashlib.sha256(body).hexdigest(), "features": len(d.get("features", [])), "exceededTransferLimit": bool(d.get("exceededTransferLimit")),
                             "fetchedAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())}) + "\n"); rc.flush()
        time.sleep(1.0)
    if d.get("exceededTransferLimit") and d.get("features"): fetch(cx, cy, off + len(d["features"]))
    elif d.get("exceededTransferLimit"): sys.exit(f"exceeded with no features {tag}")
for i, (cx, cy) in enumerate(cells):
    fetch(cx, cy)
    if i % 50 == 0: print(i, flush=True)
print("done", flush=True)
