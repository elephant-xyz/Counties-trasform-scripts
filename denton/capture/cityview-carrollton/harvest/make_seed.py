#!/usr/bin/env python3
"""Seed list: Denton CAD parcels whose city taxing unit is Carrollton (C02).

Source: DCAD nightly appraisal export (the same file the probe and
attribute_issuers.py used). The probe's 24,366 is the ROW count with
cityTaxingUnitCode == C02; some pIDs appear on more than one row, so the
distinct pID count is lower. seed.csv holds one row per distinct pID.

Usage: python3 -I make_seed.py <nightly_appraisals.csv> <seed.csv>
"""
import csv
import hashlib
import json
import sys

src, out = sys.argv[1], sys.argv[2]
rows = 0
seen = {}
with open(src, encoding="utf-8", errors="replace", newline="") as f:
    for r in csv.DictReader(f):
        if (r.get("cityTaxingUnitCode") or "").strip() != "C02":
            continue
        rows += 1
        pid = (r.get("pid") or "").strip()
        if not pid.isdigit():
            continue
        if pid not in seen:
            seen[pid] = {"pID": pid, "propType": r.get("propType") or "",
                         "situs_full_address": r.get("situs_full_address") or "",
                         "pYear": r.get("pYear") or ""}
pids = sorted(seen, key=int)
with open(out, "w", newline="", encoding="utf-8") as f:
    w = csv.DictWriter(f, fieldnames=["pID", "propType", "situs_full_address", "pYear"])
    w.writeheader()
    for p in pids:
        w.writerow(seen[p])
sha = hashlib.sha256(open(src, "rb").read()).hexdigest()
print(json.dumps({"source": src, "sourceSha256": sha, "c02Rows": rows, "distinctPids": len(pids), "out": out}))
