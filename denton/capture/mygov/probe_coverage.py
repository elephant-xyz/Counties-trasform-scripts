"""Coverage + benchmark probe: DCAD permit samples -> MyGov address lookup -> projects.

Usage: python3 -I probe_coverage.py <issuer> <slug> <per_year> <out.json>
  e.g. python3 -I probe_coverage.py C13 little_elm_tx 2 out/c13.json

For each sampled DCAD permit (stratified by issue year), the property situs comes from the
DCAD roll (nightly_appraisals.csv, by pID). The probe searches "<num> <street>" on the
MyGov tenant, keeps only results whose address starts with the same house number and
contains the street name (exact-text gate; no fuzzy pick), lists Permits ("pi") projects,
and compares permit numbers by normalized (two-digit year, integer sequence).
Matching is for coverage measurement only; it is never used as a harvest link.
Concurrency 1, >= 1.1 s between requests.
"""
import collections
import csv
import json
import os
import random
import re
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from mygov_client import MyGov  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
DCAD_PERMITS = os.path.join(HERE, "dcad-permits-mygov-issuers.jsonl")
ROLL = "~/oracle-jobs/tx-denton/downloads/dcad/nightly/nightly_appraisals.csv"


def norm_num(n):
    m = re.search(r"(\d{2})\s*-\s*0*(\d+)\s*$", (n or "").strip())
    if m:
        return (m.group(1), int(m.group(2)))
    return None


def load_roll(pids):
    out = {}
    for r in csv.DictReader(open(ROLL, errors="replace")):
        p = r["pid"].strip()
        if p.isdigit() and int(p) in pids:
            out[int(p)] = r
    return out


def main(issuer, slug, per_year, out_path, seed=7):
    rows = [json.loads(l) for l in open(DCAD_PERMITS) if f'"issuer": "{issuer}"' in l]
    rows = [r for r in rows if r["issuer"] == issuer]
    roll = load_roll({r["pID"] for r in rows})
    by_year = collections.defaultdict(list)
    for r in rows:
        y = (r.get("issueDate") or "")[:4]
        rr = roll.get(r["pID"])
        if not (y.isdigit() and "2000" <= y <= "2026" and rr):
            continue
        if not (rr["situsStreetNumb"].strip().isdigit() and rr["situsStreetName"].strip()):
            continue
        by_year[y].append(r)
    rnd = random.Random(seed)
    sample = []
    for y in sorted(by_year):
        sample += rnd.sample(by_year[y], min(per_year, len(by_year[y])))

    c = MyGov(slug)
    results = []
    for r in sample:
        rr = roll[r["pID"]]
        num, street = rr["situsStreetNumb"].strip(), rr["situsStreetName"].strip()
        q = f"{num} {street}"
        res = {"pID": r["pID"], "dcad_permit": r["permitNumber"], "dcad_issue": r["issueDate"],
               "dcad_type": r["permitType"], "query": q, "geoID": rr["geoID"]}
        try:
            hits = c.search(q)
        except RuntimeError as e:
            res["error"] = str(e)
            results.append(res)
            continue
        locs = [h for h in hits if re.match(rf"^(.*\s)?{re.escape(num)}\s", h["address"] + " ")
                and street.lower() in h["address"].lower()]
        res["search_hits"] = len(hits)
        res["locations"] = [{"address": h["address"], "location_id": h["location_id"]} for h in locs[:3]]
        projs = []
        for h in locs[:3]:
            mods = c.modules(h["location_id"])
            pi = [m for m in mods if m.get("module") == "pi"]
            if pi and pi[0].get("total_projects"):
                for p in c.projects(h["location_id"]):
                    projs.append({"location_id": h["location_id"], "id": p.get("id"), "code_id": p.get("code_id"),
                                  "title": p.get("title"), "status": p.get("status"),
                                  "description": (p.get("description") or "")[:300],
                                  "item_date_started": p.get("item_date_started"),
                                  "date_completed": p.get("date_completed")})
        res["projects"] = projs
        target = norm_num(r["permitNumber"])
        dn = re.sub(r"\s+", "", r["permitNumber"] or "")
        res["number_match"] = bool(target and any(norm_num(p["code_id"]) == target for p in projs))
        # imported legacy permits carry the legacy number in the description ("Permit IMD:<n> imported ...")
        res["imported_number_match"] = bool(dn and any(
            re.search(r"IMD:\s*" + re.escape(dn) + r"\b", p["description"]) for p in projs))
        y = r["issueDate"][:4]
        res["any_project_same_year"] = any(
            p["item_date_started"] and time.strftime("%Y", time.gmtime(int(p["item_date_started"]))) == y
            for p in projs)
        results.append(res)
        print(issuer, y, q, len(hits), len(locs), len(projs), res["number_match"], res["imported_number_match"], flush=True)

    allp = [p for x in results for p in x.get("projects", []) if p.get("item_date_started")]
    allp.sort(key=lambda p: p["item_date_started"])
    picks = (allp[-2:] + allp[:1]) if allp else []
    detail_samples = [c.details(p["id"], p["location_id"]) for p in picks]
    lat = collections.defaultdict(list)
    for name, sec, nbytes, status in c.calls:
        lat[name].append(sec)
    summary = {
        "issuer": issuer, "slug": slug, "samples": len(results),
        "located": sum(1 for x in results if x.get("locations")),
        "with_projects": sum(1 for x in results if x.get("projects")),
        "number_match": sum(1 for x in results if x.get("number_match")),
        "imported_number_match": sum(1 for x in results if x.get("imported_number_match")),
        "project_start_range": [time.strftime("%Y-%m-%d", time.gmtime(allp[0]["item_date_started"])),
                                time.strftime("%Y-%m-%d", time.gmtime(allp[-1]["item_date_started"]))] if allp else None,
        "projects_seen": len(allp),
        "by_year": {},
        "latency_s": {k: {"n": len(v), "mean": round(sum(v) / len(v), 3), "max": round(max(v), 3)}
                      for k, v in lat.items()},
        "errors": sum(1 for _, _, _, s in c.calls if str(s).startswith("ERR")),
        "requests": len(c.calls),
        "elapsed_s": round(sum(s for _, s, _, _ in c.calls), 1),
    }
    for x in results:
        y = x["dcad_issue"][:4]
        b = summary["by_year"].setdefault(y, {"n": 0, "located": 0, "number_match": 0, "imported_number_match": 0, "same_year_project": 0})
        b["imported_number_match"] += bool(x.get("imported_number_match"))
        b["n"] += 1
        b["located"] += bool(x.get("locations"))
        b["number_match"] += bool(x.get("number_match"))
        b["same_year_project"] += bool(x.get("any_project_same_year"))
    json.dump({"summary": summary, "results": results, "detail_samples": detail_samples}, open(out_path, "w"), indent=1)
    print(json.dumps(summary, indent=1))


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2], int(sys.argv[3]), sys.argv[4])
