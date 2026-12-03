#!/usr/bin/env python3
"""Scan Henderson / North Las Vegas EnerGov permitdetail raw (all phases) -> one compact record per case_id.
Later phases win (detail < detail-bt < detail-lo < detail-retry) when they hold a 200 + Result.
usage: clark-energov-scan.py <city> <out.ndjson>"""
import gzip, json, os, sys, collections
city, out = sys.argv[1], sys.argv[2]
R = os.path.expanduser(f"~/oracle-runtime/data/artifacts/permits/clark/full-20261128-permits/{city}/raw")
KEEP = ["PermitId", "PermitNumber", "PermitType", "PermitStatus", "IssueDate", "ExpireDate", "FinalizeDate", "ApplyDate", "WorkClassName", "Description", "MainAddress", "MainParcelNumber"]
best = {}; st = collections.Counter()
for phase in ["detail", "detail-bt", "detail-lo", "detail-retry"]:
    d = f"{R}/{phase}"
    if not os.path.isdir(d): continue
    for f in sorted(os.listdir(d)):
        if not f.endswith(".ndjson.gz"): continue
        try:
            fh = gzip.open(f"{d}/{f}", "rt")
            for line in fh:
                if not line.strip(): continue
                try: r = json.loads(line)
                except Exception: st["bad_line"] += 1; continue
                st[f"lines_{phase}"] += 1
                ex = next((x for x in r.get("exchanges", []) if x.get("kind") == "permitdetail"), None)
                if not ex or (ex.get("response") or {}).get("status") != 200: st["no_200"] += 1; continue
                try: res = json.loads(ex["bodyText"]).get("Result")
                except Exception: st["body_unparsable"] += 1; continue
                if not res: st["no_result"] += 1; continue
                best[r["case_id"].lower()] = {"case_id": r["case_id"], "phase": phase, "file": f"{phase}/{f}", "request": ex["request"],
                    "response": {k: ex["response"].get(k) for k in ("status", "sha256", "bytes")}, "fetchedAt": ex.get("fetchedAt"),
                    "r": {k: res.get(k) for k in KEEP}}
        except EOFError: st["truncated_gz"] += 1  # file still being written (running phase)
with open(out, "w") as o:
    for v in best.values(): o.write(json.dumps(v, separators=(",", ":")) + "\n")
st["cases"] = len(best); print(json.dumps(st))
