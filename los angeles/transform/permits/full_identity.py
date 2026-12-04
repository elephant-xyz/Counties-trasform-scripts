#!/usr/bin/env python3
"""Copy the County group's identity files, names unchanged, for every parcel in a linked snapshot:
<county run>/parcels/<ain[:4]>/<ain>/transformed.zip data/{parcel,address,address_has_parcel,property,<seed>}.json
-> <out>/<ain>/data/. Skips parcels already copied (resumable). Missing zips/files are counted, never invented.
usage: full_identity.py <bulk dir> <county run dir> <out dir> <seed cid> [workers]"""
import json, os, sys, zipfile
from multiprocessing import Pool
bulk, run, out, seed = sys.argv[1:5]
workers = int(sys.argv[5]) if len(sys.argv) > 5 else 8
FILES = ["parcel.json", "address.json", "address_has_parcel.json", "property.json", f"{seed}.json"]

def one(ain):
    d = os.path.join(out, ain, "data")
    if all(os.path.exists(os.path.join(d, f)) for f in FILES):
        return "already"
    z = os.path.join(run, "parcels", ain[:4], ain, "transformed.zip")
    if not os.path.exists(z):
        return "no_county_zip"
    with zipfile.ZipFile(z) as zf:
        names = set(zf.namelist())
        miss = [f for f in FILES if f"data/{f}" not in names]
        if miss:
            return "missing:" + ",".join(sorted(miss))
        data = {f: zf.read(f"data/{f}") for f in FILES}
    os.makedirs(d, exist_ok=True)
    for f, b in data.items():
        tmp = os.path.join(d, f + ".tmp")
        with open(tmp, "wb") as h:
            h.write(b)
        os.replace(tmp, os.path.join(d, f))
    return "copied"

if __name__ == "__main__":
    parcels = set()
    for j in sorted(os.listdir(bulk)):
        p = os.path.join(bulk, j, "linked-permits.jsonl")
        if os.path.isfile(p):
            with open(p) as f:
                for line in f:
                    if line.strip():
                        parcels.add(json.loads(line)["parcel_identifier"])
    parcels = sorted(parcels)
    print(f"snapshot parcels: {len(parcels)}", flush=True)
    counts = {}
    with Pool(workers) as pool:
        for i, r in enumerate(pool.imap_unordered(one, parcels, chunksize=500), 1):
            counts[r] = counts.get(r, 0) + 1
            if i % 50000 == 0:
                print(i, json.dumps(counts), flush=True)
    print("done", json.dumps(counts), flush=True)
    json.dump(counts, open(os.path.join(out, "_identity-summary.json"), "w"), indent=1)
