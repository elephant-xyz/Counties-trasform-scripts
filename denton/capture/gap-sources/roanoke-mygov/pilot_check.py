"""Check a tenant's pilot against DCAD permit samples on the pilot streets.

  python3 -I pilot_check.py <slug>

For every DCAD permit (dcad-permits-mygov-issuers.jsonl, issuer = city unit) on a pilot-street
parcel and inside the tenant's coverage window: was the parcel located (a status file linked to
that pID) and does a MyGov permit there carry the same number (YY-seq, or IMD:<n> for imports)?
This is verification only; linking never uses permit numbers.
"""
import collections
import json
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common as C  # noqa: E402


def norm_num(n):
    m = re.search(r"(\d{2,4})\s*-\s*0*(\d+)[A-Z]?\s*$", (n or "").strip())
    return (m.group(1)[-2:], int(m.group(2))) if m else None


def main(slug):
    cfg = C.TENANTS[slug]
    tdir = os.path.join(C.HERE, slug)
    pilot = C.read_json(os.path.join(tdir, "pilot.json"))
    streets = set(pilot["streets"])
    dcad = C.Dcad()
    by_pid = collections.defaultdict(list)  # pid -> [(code_id, description)]
    statuses = 0
    for fn in os.listdir(os.path.join(tdir, "status")):
        st = C.read_json(os.path.join(tdir, "status", fn))
        statuses += 1
        link = dcad.link(st["address"], cfg["city_unit"])
        if not link.get("parcel_identifier"):
            continue
        prec = C.read_json(os.path.join(tdir, "raw", "projects", f"{st['location_id']}.json"), {})
        projs = (prec.get("body") or {}).get("projects") or []
        by_pid[link["parcel_identifier"]].append(None)
        for p in projs:
            by_pid[link["parcel_identifier"]].append((p.get("code_id"), p.get("description") or ""))
    start = cfg["coverage_start"]
    end = cfg["coverage_end"] or "9999"
    res = collections.Counter()
    by_year = collections.defaultdict(collections.Counter)
    misses = []
    for l in open(C.DCAD_ISSUERS):
        r = json.loads(l)
        if r["issuer"] != cfg["city_unit"]:
            continue
        info = dcad.pids.get(r["pID"])
        if not info or C.search_street(info[2] or "") not in streets:
            continue
        d = (r["issueDate"] or "")[:7]
        if not d or d < start[:7] or d[:len(end)] > end:
            continue
        res["dcad_permits"] += 1
        y = d[:4]
        by_year[y]["n"] += 1
        projs = [x for x in by_pid.get(r["pID"], []) if x]
        located = r["pID"] in by_pid
        res["parcel_located"] += located
        by_year[y]["located"] += located
        target = norm_num(r["permitNumber"])
        dn = re.sub(r"\s+", "", r["permitNumber"] or "")
        m = bool(target and any(norm_num(c) == target for c, _ in projs)) or bool(
            dn and any(re.search(r"IMD:\s*" + re.escape(dn) + r"\b", desc) for _, desc in projs))
        res["number_match"] += m
        by_year[y]["number_match"] += m
        if not m and len(misses) < 15:
            misses.append({"pID": r["pID"], "permitNumber": r["permitNumber"], "issueDate": r["issueDate"][:10],
                           "located": located, "mygov_numbers": [c for c, _ in projs][:8]})
    out = {"slug": slug, "streets": sorted(streets), "status_files": statuses,
           "linked_pids": len(by_pid), **res, "by_year": {k: dict(v) for k, v in sorted(by_year.items())},
           "misses_sample": misses, "pilot": pilot}
    C.write_json(os.path.join(tdir, "pilot_check.json"), out, indent=1)
    print(json.dumps(out, indent=1))


if __name__ == "__main__":
    main(sys.argv[1])
