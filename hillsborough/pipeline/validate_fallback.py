#!/usr/bin/env python3
"""Fallback validator (elephant-cli not installed): validates per-property output dirs against the
LIVE lexicon (manifest from https://lexicon.elephant.xyz/api/manifest, schemas by CID from IPFS).

Mirrors elephant-cli validate checks we can reproduce offline:
  * each root file named <dataGroup schema CID>.json is a known data group; root validates against it
    (link objects are treated as CID strings);
  * every relationship file validates against the relationship schema named by the root property's cid;
  * every linked entity validates against the class schema named by the relationship's from/to cid,
    with draft-07 format checks (date) and the lexicon 'currency' format;
  * no unused data JSON file; link targets exist.
Does NOT reproduce: hash/CID canonicalization, IPLD codec checks, CAR checks.
Usage: validate_fallback.py <manifest.json> <schema_cache_dir> <output_root> <errors.csv>
"""
import csv, json, os, sys, urllib.request
import jsonschema
from jsonschema import Draft7Validator, FormatChecker

MAN = json.load(open(sys.argv[1]))
CACHE, ROOT, ERR = sys.argv[2], sys.argv[3], sys.argv[4]
GROUPS = {v["ipfsCid"]: k for k, v in MAN.items() if v.get("type") == "dataGroup"}
fc = FormatChecker()


@fc.checks("currency")
def _cur(x):
    return isinstance(x, (int, float)) and round(x, 2) == x


def schema(cid):
    p = f"{CACHE}/{cid}.json"
    if not os.path.exists(p):
        with urllib.request.urlopen(f"https://ipfs.filebase.io/ipfs/{cid}", timeout=60) as r:
            open(p, "wb").write(r.read())
    return json.load(open(p))


def as_cid_strings(obj):
    if isinstance(obj, dict) and set(obj) == {"/"}:
        return "cid:" + obj["/"]
    if isinstance(obj, dict):
        return {k: as_cid_strings(v) for k, v in obj.items()}
    if isinstance(obj, list):
        return [as_cid_strings(v) for v in obj]
    return obj


errors = []
props = sorted(os.listdir(ROOT))
checked = collections_entities = 0
for prop in props:
    dd = f"{ROOT}/{prop}/data"
    files = set(f for f in os.listdir(dd) if f.endswith(".json"))
    used = set()
    roots = [f for f in files if f[:-5] in GROUPS]
    if not any(GROUPS[f[:-5]] == "Seed" for f in roots):
        errors.append((prop, "-", "missing Seed root"))
    for rf in roots:
        used.add(rf)
        gs = schema(rf[:-5])
        root = json.load(open(f"{dd}/{rf}"))
        for e in Draft7Validator(gs, format_checker=fc).iter_errors(as_cid_strings(root)):
            errors.append((prop, rf, f"{'/'.join(map(str, e.path))}: {e.message}"))
        for rkey, val in (root.get("relationships") or {}).items():
            spec = gs["properties"]["relationships"]["properties"].get(rkey)
            if spec is None:
                continue
            rcid = spec.get("cid") or spec.get("items", {}).get("cid")
            rs = schema(rcid)
            for link in (val if isinstance(val, list) else [val]):
                rfile = link["/"][2:]
                if rfile not in files:
                    errors.append((prop, rf, f"missing link target {rfile}")); continue
                used.add(rfile)
                rel = json.load(open(f"{dd}/{rfile}"))
                for e in Draft7Validator(rs, format_checker=fc).iter_errors(as_cid_strings(rel)):
                    errors.append((prop, rfile, f"{'/'.join(map(str, e.path))}: {e.message}"))
                for side in ("from", "to"):
                    tfile = rel[side]["/"][2:]
                    if tfile not in files:
                        errors.append((prop, rfile, f"missing {side} target {tfile}")); continue
                    used.add(tfile)
                    cs = schema(rs["properties"][side]["cid"])
                    ent = json.load(open(f"{dd}/{tfile}"))
                    checked += 1
                    for e in Draft7Validator(cs, format_checker=fc).iter_errors(ent):
                        errors.append((prop, tfile, f"{'/'.join(map(str, e.path))}: {e.message}"))
    for f in sorted(files - used):
        errors.append((prop, f, "Unused data JSON file"))

with open(ERR, "w", newline="") as fh:
    w = csv.writer(fh)
    w.writerow(["property", "file", "error"])
    w.writerows(errors)
print(json.dumps({"properties": len(props), "entity_validations": checked, "error_rows": len(errors)}))
sys.exit(1 if errors else 0)
