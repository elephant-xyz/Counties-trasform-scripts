#!/usr/bin/env python3
"""Build the combined Clark NV Property Improvement group input from hard links only.

Every source property directory is recreated as a real directory under OUT/<APN>/ whose
files are hard links to the source files (no data copied; the CLI does not follow
symlinked property directories). Sources are never modified. On an APN present in more
than one source, the parcel is kept from the issuer listed in COLLISION_KEEP (a CSV
apn,issuer) per kit rule #463 (issuing authority wins); without an entry the run stops.

Usage: clark-publish-link-input.py OUT REPORT_JSON issuer=path[:sub] ...
  path   directory whose children are per-APN directories
  sub    optional relative path inside each APN dir holding the JSON files
"""
import csv, json, os, sys, time

def main():
    out, report = sys.argv[1], sys.argv[2]
    specs = []
    for arg in sys.argv[3:]:
        issuer, rest = arg.split("=", 1)
        path, _, sub = rest.partition(":")
        specs.append((issuer, os.path.expanduser(path), sub))
    keep = {}
    kp = os.environ.get("COLLISION_KEEP")
    if kp and os.path.exists(kp):
        with open(kp) as f:
            for row in csv.DictReader(f):
                keep[row["apn"]] = row["issuer"]

    seen = {}  # apn -> list of (issuer, dir)
    per = {}
    for issuer, path, sub in specs:
        n = 0
        for name in sorted(os.listdir(path)):
            if name.startswith(".") or name.startswith("__"):
                continue
            d = os.path.join(path, name, sub) if sub else os.path.join(path, name)
            if not os.path.isdir(d):
                continue  # summary.json, validate.json, ndjson files
            files = [x for x in os.listdir(d) if x.endswith(".json") and os.path.isfile(os.path.join(d, x))]
            if not files:
                continue
            seen.setdefault(name, []).append((issuer, d))
            n += 1
        per[issuer] = {"path": path, "sub": sub, "apns": n}

    collisions = {a: v for a, v in seen.items() if len(v) > 1}
    unresolved = [a for a in collisions if a not in keep]
    rep = {"builtAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
           "sources": per, "apns": len(seen),
           "collisions": [{"apn": a, "issuers": [i for i, _ in v], "kept": keep.get(a)} for a, v in sorted(collisions.items())]}
    if unresolved:
        rep["status"] = "stopped: unresolved APN collisions (add apn,issuer rows to COLLISION_KEEP)"
        json.dump(rep, open(report, "w"), indent=1)
        print(json.dumps(rep, indent=1))
        sys.exit(1)

    if os.path.exists(out) and os.listdir(out):
        sys.exit(f"{out} is not empty; the wrapper clears it first")
    os.makedirs(out, exist_ok=True)
    links = 0
    for apn, v in seen.items():
        if len(v) > 1:
            v = [x for x in v if x[0] == keep[apn]]
        issuer, d = v[0]
        dst = os.path.join(out, apn)
        os.mkdir(dst)
        for x in os.listdir(d):
            src = os.path.join(d, x)
            if x.endswith(".json") and os.path.isfile(src):
                os.link(src, os.path.join(dst, x))
                links += 1
    rep["links"] = links
    rep["status"] = "ok"
    json.dump(rep, open(report, "w"), indent=1)
    print(json.dumps({k: rep[k] for k in ("apns", "links", "status")} | {"collisions": len(collisions)}))

main()
