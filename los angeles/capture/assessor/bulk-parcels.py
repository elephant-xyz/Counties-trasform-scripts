#!/usr/bin/env python3
"""LA County Assessor public parcel layer: every field, no geometry, OBJECTID windows of 2,000, resumable."""
import gzip, json, os, sys, time, urllib.parse, urllib.request
U = "https://services.arcgis.com/RmCCgQtiZLDCtblq/arcgis/rest/services/LA_County_Parcels_(Public)/FeatureServer/0"
OUT = os.path.join(os.path.dirname(__file__), "..", "bulk"); STEP = 2000
def get(path, **q):
    for n in range(8):
        try:
            with urllib.request.urlopen(U + path + "?" + urllib.parse.urlencode({**q, "f": "json"}), timeout=120) as r:
                d = json.load(r)
            if "error" in d: raise RuntimeError(d["error"])
            return d
        except Exception as e:
            print("retry", n, e, file=sys.stderr, flush=True); time.sleep(min(120, 5 * 2 ** n))
    raise SystemExit("gave up")
meta = get(""); stamp = meta["editingInfo"]["dataLastEditDate"]
json.dump(meta, open(f"{OUT}/layer.json", "w"))
total = get("/query", where="1=1", returnCountOnly="true")["count"]
top = get("/query", where="1=1", outStatistics=json.dumps([{"statisticType": "max", "onStatisticField": "OBJECTID", "outStatisticFieldName": "m"}]))["features"][0]["attributes"]["m"]
got = 0
for lo in range(0, top, STEP):
    f = f"{OUT}/part-{lo:08d}.ndjson.gz"
    if os.path.exists(f):
        with gzip.open(f, "rt") as h: got += sum(1 for _ in h)
        continue
    d = get("/query", where=f"OBJECTID>{lo} AND OBJECTID<={lo+STEP}", outFields="*", returnGeometry="false", orderByFields="OBJECTID")
    if d.get("exceededTransferLimit"): raise SystemExit(f"window {lo} was cut short")
    with gzip.open(f + ".tmp", "wt") as h:
        for x in d["features"]: h.write(json.dumps(x["attributes"], separators=(",", ":")) + "\n")
    os.rename(f + ".tmp", f); got += len(d["features"])
    if lo % 100000 == 0: print(time.strftime("%F %T"), got, "of", total, flush=True)
    time.sleep(0.3)
assert get("")["editingInfo"]["dataLastEditDate"] == stamp, "the layer changed during the download: run again into a new folder"
json.dump({"rows": got, "expected": total, "dataLastEditDate": stamp, "complete": got == total}, open(f"{OUT}/complete.json", "w"))
print("DONE", got, "of", total, flush=True)
