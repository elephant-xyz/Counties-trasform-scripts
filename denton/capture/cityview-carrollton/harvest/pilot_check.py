#!/usr/bin/env python3
"""Pilot check: pilot status counts + coverage against c02-coverage-samples.json.

A DCAD sample counts as found only when one of its lossless number candidates
(the number itself; NN-000NNNN -> PRNN-N) is listed on the requested parcel's own
property page. Usage: python3 -I pilot_check.py <harvest_dir> <samples.json> <pilot-pids.txt>
"""
import collections
import json
import os
import re
import statistics
import sys


def candidates(pn):
    if not pn:
        return []
    pn = pn.strip()
    c = [pn]
    m = re.match(r"^(\d{2})-0*(\d+)$", pn)
    if m:
        c.append("PR%s-%d" % (m.group(1), int(m.group(2))))
    return c


H, samples_p, pilot_p = sys.argv[1:4]
pilot = [x.strip() for x in open(pilot_p) if x.strip()]
by = collections.Counter()
permits = []
tries = collections.Counter()
secs = []
rows = []
for p in pilot:
    sp = os.path.join(H, "status", p + ".json")
    if not os.path.exists(sp):
        by["missing"] += 1
        continue
    st = json.load(open(sp))
    by[st["status"]] += 1
    tries[st.get("tries")] += 1
    if st.get("seconds"):
        secs.append(st["seconds"])
    if st["status"] == "done":
        permits.append(st["permitCount"])
    if st["status"] != "done":
        rows.append((p, st["status"], st.get("reason")))
res = collections.Counter()
detail = []
for s in json.load(open(samples_p)):
    pid = str(s["pID"])
    sp = os.path.join(H, "status", pid + ".json")
    if pid not in pilot:
        res["not_in_seed_or_pilot"] += 1
        detail.append({"pID": pid, "dcad": s.get("permitNumber"), "result": "not in Carrollton seed (not C02 in nightly)"})
        continue
    st = json.load(open(sp)) if os.path.exists(sp) else {"status": "missing"}
    if st["status"] != "done":
        res["parcel_" + st["status"]] += 1
        detail.append({"pID": pid, "dcad": s.get("permitNumber"), "result": st["status"]})
        continue
    ex = json.load(open(os.path.join(H, "extracted", pid + ".json")))
    nums = {x["permitNumber"] for x in ex["permits"]}
    if not s.get("permitNumber"):
        res["sample_without_number"] += 1
        continue
    hit = next((c for c in candidates(s["permitNumber"]) if c in nums), None)
    if hit:
        res["found_on_own_page"] += 1
        row = next(x for x in ex["permits"] if x["permitNumber"] == hit)
        detail.append({"pID": pid, "dcad": s["permitNumber"], "portal": hit, "result": "found",
                       "dcadIssue": (s.get("issueDate") or "")[:10], "portalIssued": row.get("dateIssuedRaw")})
    else:
        res["not_on_own_page"] += 1
        detail.append({"pID": pid, "dcad": s["permitNumber"], "dcadIssue": (s.get("issueDate") or "")[:10], "result": "not on own page"})
out = {
    "pilotParcels": len(pilot),
    "byStatus": dict(by),
    "permitsOnDoneParcels": sum(permits),
    "parcelsWithZeroPermits": sum(1 for x in permits if x == 0),
    "meanPermitsPerDoneParcel": round(statistics.mean(permits), 2) if permits else None,
    "medianPermitsPerDoneParcel": statistics.median(permits) if permits else None,
    "maxPermits": max(permits) if permits else None,
    "triesHistogram": {str(k): v for k, v in tries.items()},
    "meanSecondsPerParcelRequest": round(statistics.mean(secs), 2) if secs else None,
    "notDone": rows,
    "coverage": dict(res),
    "coverageDetail": detail,
}
print(json.dumps(out, indent=1))
