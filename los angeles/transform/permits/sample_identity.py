#!/usr/bin/env python3
"""Diagnostic only: copy County-group identity files for a sample of snapshot parcels into
<out>/as-is/<ain>/data/ (names as the County zip has them) and <out>/alias/<ain>/data/ (plus
relationship_address_parcel.json = same bytes as address_has_parcel.json, the name the kit asks for).
usage: sample_identity.py <bulk dir> <county run dir> <out dir> <per-jurisdiction>"""
import json, os, random, sys, zipfile
bulk, run, out, per = sys.argv[1], sys.argv[2], sys.argv[3], int(sys.argv[4])
SEED = "bafkreibhurphpjdq33ysit57jtzmdldgngepsdbsw4vm7esawth2ezgaxu"
FILES = ["parcel.json", "address.json", "address_has_parcel.json", "property.json", f"{SEED}.json"]
rng = random.Random(6037)
picked, missing = [], 0
for juris in ["city-of-los-angeles", "unincorporated-los-angeles", "arcadia", "glendora", "manhattan-beach", "el-monte"]:
    seen = []
    with open(os.path.join(bulk, juris, "linked-permits.jsonl")) as f:
        for i, line in enumerate(f):
            if i > 200000: break
            if i % 97 == 0:
                p = json.loads(line)["parcel_identifier"]
                if p not in seen: seen.append(p)
    rng.shuffle(seen)
    n = 0
    for ain in seen:
        z = os.path.join(run, "parcels", ain[:4], ain, "transformed.zip")
        if not os.path.exists(z):
            missing += 1; continue
        with zipfile.ZipFile(z) as zf:
            data = {name: zf.read(f"data/{name}") for name in FILES}
        for variant in ("as-is", "alias"):
            d = os.path.join(out, variant, ain, "data"); os.makedirs(d, exist_ok=True)
            for name, b in data.items():
                open(os.path.join(d, name), "wb").write(b)
            if variant == "alias":
                open(os.path.join(d, "relationship_address_parcel.json"), "wb").write(data["address_has_parcel.json"])
        picked.append((juris, ain)); n += 1
        if n >= per: break
print(json.dumps({"picked": len(picked), "no_county_zip": missing}))
