#!/bin/bash
# After both S3 CAR imports report a cid: gateway readback (digest match) of the archive root and the
# tables root, plus a full-file sha256 check of every tables Parquet part through the public gateway.
# Writes out/wave2/upload/dallas-property_improvement-readback.json.
CODE=$(cd "$(dirname "$0")/.." && pwd)  # this county folder
set -u
WD=${DALLAS_WORKDIR:?set DALLAS_WORKDIR}; cd $WD
ARCH=baguqeeraareamlbptwwgnkimlgzfmrsdhfgx6et22winflikyix7bx4jufva
TBL=baguqeera4f7wgqzzmkekxpdvyoj6owqiyw7db4zsbn3qo7mp7wp2l5eza7za
.venv/bin/python $CODE/pipeline/readback.py $ARCH $TBL > out/wave2/upload/roots-readback.json
.venv/bin/python - <<'PY'
import json, hashlib, urllib.request, os
WD = "${DALLAS_WORKDIR:?set DALLAS_WORKDIR}"
idx = json.load(open(f"{WD}/out/wave2/dallas-property_improvement-tables-export.json"))
roots = json.load(open(f"{WD}/out/wave2/upload/roots-readback.json"))
parts = []
T = f"{WD}/out/wave2/dallas-property_improvement-tables"
import sys; sys.path.insert(0, f"{WD}/scripts"); import unixfs_car as U
for t in sorted(idx["tables"]):
    fp = f"{T}/{t}/part-00000.parquet"
    cid = U.b32(U.build(fp))
    url = f"https://ipfs.filebase.io/ipfs/{cid}"
    try:
        body = urllib.request.urlopen(url, timeout=900).read()
        ok = hashlib.sha256(body).hexdigest() == hashlib.sha256(open(fp, "rb").read()).hexdigest()
    except Exception as e:
        ok = False
    parts.append({"table": t, "cid": cid, "url": url, "sha256_match": ok})
out = {"archive_root": roots[0], "tables_root": roots[1], "parts": parts,
       "all_ok": all(r.get("digest_match") for r in roots) and all(p["sha256_match"] for p in parts)}
json.dump(out, open(f"{WD}/out/wave2/upload/dallas-property_improvement-readback.json", "w"), indent=1)
print(json.dumps({"all_ok": out["all_ok"], "roots": [(r["cid"], r.get("digest_match")) for r in roots], "parts_ok": sum(p["sha256_match"] for p in parts)}))
PY
