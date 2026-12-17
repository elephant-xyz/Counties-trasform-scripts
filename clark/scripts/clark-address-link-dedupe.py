#!/usr/bin/env python3
"""Drop address-linked records whose permit_number is already on that parcel in any per-APN build
(las-vegas-v3, henderson-multi, north-las-vegas-multi zips; mesquite-multi, boulder-city-multi dirs), or already
linked earlier in this pass. Rewrites address-links/<city>.ndjson in place (originals kept as .pre-dedupe)."""
import json, os, zipfile, collections
T = os.path.expanduser("~/oracle-runtime/data/transforms/clark/full-20261128-permits"); A = f"{T}/address-links"
cities = ["las-vegas", "henderson", "north-las-vegas"]
need = set()
for c in cities:
    for line in open(f"{A}/{c}.ndjson"): need.add(json.loads(line)["apn"])
have = collections.defaultdict(set)
def pis(names): return [n for n in names if n.lstrip("./").startswith("property_improvement_") and n.count("_") == 2]
for d in ["las-vegas-v3", "henderson-multi", "north-las-vegas-multi"]:
    for apn in need:
        z = f"{T}/{d}/{apn}.zip"
        if os.path.exists(z):
            with zipfile.ZipFile(z) as zz:
                for n in pis(zz.namelist()): have[apn].add(json.loads(zz.read(n)).get("permit_number"))
for d in ["mesquite-multi", "boulder-city-multi"]:
    for apn in need:
        p = f"{T}/{d}/{apn}"
        if os.path.isdir(p):
            for n in pis(os.listdir(p)): have[apn].add(json.load(open(f"{p}/{n}")).get("permit_number"))
st = {}
for c in cities:
    os.replace(f"{A}/{c}.ndjson", f"{A}/{c}.ndjson.pre-dedupe")
    kept = dropped = parcels = 0
    with open(f"{A}/{c}.ndjson", "w") as o:
        for line in open(f"{A}/{c}.ndjson.pre-dedupe"):
            x = json.loads(line); recs = []
            for r in x["records"]:
                pn = r.get("permit_number")
                if pn and pn in have[x["apn"]]: dropped += 1; continue
                if pn: have[x["apn"]].add(pn)
                recs.append(r)
            if recs: x["records"] = recs; o.write(json.dumps(x, separators=(",", ":")) + "\n"); kept += len(recs); parcels += 1
    s = json.load(open(f"{A}/{c}-summary.json")); s.update({"afterDedupe": {"parcels": parcels, "permits": kept, "droppedPermitNumberAlreadyOnParcel": dropped}})
    json.dump(s, open(f"{A}/{c}-summary.json", "w"), indent=1); st[c] = s["afterDedupe"]
print(json.dumps(st))
