#!/usr/bin/env python3
"""Collect issuer point geometry (EPSG:3421, NV State Plane East ft) for City of Las Vegas permits the address linkers left
as no_match, plus a validation sample of rows whose printed 11-digit APN is in the County property set. Offline."""
import gzip, json, os, random
RAW = os.path.expanduser("~/oracle-runtime/data/artifacts/permits/clark/full-20261128-permits/las-vegas/raw/list")
T = os.path.expanduser("~/oracle-runtime/data/transforms/clark/full-20261128-permits")
OUT = f"{T}/address-links-pip"
want = {(x["layer"], x["request_identifier"]) for x in map(json.loads, open(f"{T}/address-links-xapo/las-vegas-unlinked-no-match.ndjson"))}
props = set()
for line in open(f"{T}/som-county-property/property.ndjson"):
    i = line.index('"parcel_identifier":"') + 21; props.add(line[i:i + 11])
random.seed(20261130)
tg = open(f"{OUT}/targets.ndjson", "w"); va = open(f"{OUT}/validation.ndjson", "w")
st = {"targets": 0, "targets_no_geometry": 0, "validation": 0, "srs": set()}
for f in sorted(os.listdir(RAW)):
    pre = f.startswith("before-2004"); layer = "pre2004" if pre else "current"
    for line in gzip.open(f"{RAW}/{f}").read().decode().split("\n"):
        if not line: continue
        b = json.loads(json.loads(line)["bodyText"])
        sr = (b.get("spatialReference") or {}).get("latestWkid") or (b.get("spatialReference") or {}).get("wkid"); st["srs"].add(sr)
        for ft in b.get("features", []):
            a = ft["attributes"]; g = ft.get("geometry") or {}
            rid = str(a["OBJECTID"] if pre else a["ObjectId"])
            xy = (g.get("x"), g.get("y")) if g.get("x") not in (None, "NaN") else None
            if (layer, rid) in want:
                if not xy: st["targets_no_geometry"] += 1; continue
                tg.write(json.dumps({"layer": layer, "request_identifier": rid, "x": xy[0], "y": xy[1], "sr": sr, "file": f}) + "\n"); st["targets"] += 1
            else:
                apn = str((a.get("PARCEL") if pre else a.get("PRCLID")) or "").strip()
                if xy and len(apn) == 11 and apn.isdigit() and apn in props and random.random() < 0.02:
                    va.write(json.dumps({"layer": layer, "request_identifier": rid, "x": xy[0], "y": xy[1], "sr": sr, "printedApn": apn}) + "\n"); st["validation"] += 1
st["srs"] = sorted(map(str, st["srs"])); print(json.dumps(st))
