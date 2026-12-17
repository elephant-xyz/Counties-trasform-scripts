"""MyGov public-portal harvester (design + small working probe). NOT a full-harvest launcher.

Pipeline per tenant (one PHPSESSID session per tenant, concurrency 1, >= 1.1 s/request):
  1. index    : enumerate the tenant's locations by searching every DCAD street name in the
                city (getLookupResults, cap 100 results). A capped street is split by
                "<house-number prefix> <street>" (1..9, then 10..99, ...) until each query
                returns < 100. Output: locations.jsonl {location_id, address, query}.
  2. modules  : getLocationModules per location -> keep locations with pi.total_projects > 0.
  3. projects : getLocationModuleProjects(pi) -> permit list rows.
  4. details  : getModuleProjectDetails per project -> audits (workflow steps, inspections,
                users), documents. Raw JSON kept verbatim with sha256.
  5. link     : exact address link only. MyGov address "<num> <street> <suffix>., <city>, TX <zip>"
                is normalized (case, trailing '.', suffix abbreviations) and must equal exactly one
                DCAD situs (num + street name + suffix) in the same city unit; otherwise the
                permit stays unlinked with reason (no_dcad_match | ambiguous_dcad_match |
                non_denton_address). Never link by permit-number similarity or date.
  6. snapshot : <bulkDir>/<jurisdiction>/linked-permits.jsonl + summary.json
                (county-permit-adapter "bulk snapshot" format).

Resume: every step writes deterministic keys (location_id, project id) under
<out>/<slug>/{index,modules,projects,details}/ and skips existing files.

Usage (probe only, bounded):
  python3 -I harvest_mygov.py probe <slug> <city_unit_code> <max_streets> <out_dir>
"""
import collections
import csv
import hashlib
import json
import os
import re
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from mygov_client import MyGov  # noqa: E402

ROLL = "~/oracle-jobs/tx-denton/downloads/dcad/nightly/nightly_appraisals.csv"
CAP = 100
SUFFIX = {"DRIVE": "DR", "DR": "DR", "STREET": "ST", "ST": "ST", "LANE": "LN", "LN": "LN", "COURT": "CT",
          "CT": "CT", "ROAD": "RD", "RD": "RD", "TRAIL": "TRL", "TRL": "TRL", "AVENUE": "AVE", "AVE": "AVE",
          "BOULEVARD": "BLVD", "BLVD": "BLVD", "PARKWAY": "PKWY", "PKWY": "PKWY", "CIRCLE": "CIR",
          "CIR": "CIR", "PLACE": "PL", "PL": "PL", "WAY": "WAY", "COVE": "CV", "CV": "CV", "LOOP": "LOOP"}


def norm_addr(num, street, suffix=""):
    s = re.sub(r"[.,]", " ", f"{street} {suffix}".upper())
    toks = [SUFFIX.get(t, t) for t in s.split()]
    return f"{num.strip()} {' '.join(toks)}".strip()


def mygov_addr_key(address):
    """'2525 Lakebend Dr., Little Elm, TX 75068' -> ('2525 LAKEBEND DR', 'LITTLE ELM').
    Leading business names ('Culver's 2386 E Eldorado ...') are dropped up to the first house number."""
    parts = [p.strip() for p in address.split(",")]
    m = re.search(r"(\d+[A-Z]?)\s+(.*)$", parts[0], re.I)
    if not m:
        return None, (parts[1].upper() if len(parts) > 1 else "")
    return norm_addr(m.group(1), m.group(2)), (parts[1].upper() if len(parts) > 1 else "")


def dcad_index(city_code):
    idx = collections.defaultdict(list)
    streets = collections.Counter()
    for r in csv.DictReader(open(ROLL, errors="replace")):
        if r["cityTaxingUnitCode"] != city_code:
            continue
        name = r["situsStreetName"].strip()
        if name:
            streets[name] += 1
        if r["situsStreetNumb"].strip() and name:
            pre = r["situsStreetPrefix"].strip()
            st = f"{pre} {name}" if pre else name
            idx[norm_addr(r["situsStreetNumb"], st, r["situsStreetSuff"])].append(int(r["pid"]))
    return idx, streets


def search_street(name):
    """DCAD street names sometimes carry a suffix ('HART RD', 'BLAKELY Pl,'); MyGov stores
    'Hart Rd.', so search on the name without a trailing suffix token."""
    toks = re.sub(r"[.,]", " ", name).split()
    while len(toks) > 1 and toks[-1].upper() in SUFFIX:
        toks.pop()
    return " ".join(toks)


def enumerate_street(c, street, out):
    queue = [("", street)]  # (house-number prefix, street)
    while queue:
        prefix, st = queue.pop(0)
        q = f"{prefix} {st}".strip()
        hits = c.search(q)
        if len(hits) >= CAP and len(prefix) < 2:
            # capped: split by house-number prefix ("1 X".."9 X", then "10 X".."19 X", ...)
            digits = "123456789" if not prefix else "0123456789"
            queue += [(prefix + d, st) for d in digits]
            # note: "12 X" also matches 1200-1299 etc. via substring search; dedup by location_id
        for h in hits:
            out[h["location_id"]] = {"location_id": h["location_id"], "address": h["address"], "query": q,
                                     "capped": len(hits) >= CAP}


def sha(b):
    return hashlib.sha256(b if isinstance(b, bytes) else json.dumps(b, sort_keys=True).encode()).hexdigest()


def probe(slug, city_code, max_streets, out_dir, max_details=150):
    os.makedirs(out_dir, exist_ok=True)
    idx, streets = dcad_index(city_code)
    c = MyGov(slug)
    t0 = time.time()
    locs = {}
    names = sorted({search_street(st) for st in streets})
    import random
    random.Random(3).shuffle(names)
    for name in names[:max_streets]:  # random bounded street sample
        enumerate_street(c, name, locs)
        print("street", name, "locations so far", len(locs), "requests", len(c.calls), flush=True)
    t_index = time.time() - t0
    linked, unlinked, permits = 0, 0, []
    for loc in locs.values():
        # getLocationModuleProjects returns [] when there are none, so the modules call is skipped
        projs = c.projects(loc["location_id"])
        if not projs:
            continue
        key, city = mygov_addr_key(loc["address"])
        pids = idx.get(key, [])
        link = {"parcel_identifier": pids[0], "method": "exact_situs_address"} if len(pids) == 1 else \
            {"parcel_identifier": None, "reason": "ambiguous_dcad_match" if pids else "no_dcad_match"}
        for p in projs:
            d = c.details(p["id"], loc["location_id"]) if len(permits) < max_details else None
            rec = {"source_system": f"mygov:{slug}", "source_record_key": str(p["id"]),
                   "permit_number": p.get("code_id"), "title": p.get("title"), "status": p.get("status"),
                   "status_type": p.get("status_type"), "description": p.get("description"),
                   "date_started_epoch": p.get("item_date_started"), "date_completed": p.get("date_completed"),
                   "date_archived_epoch": p.get("item_date_archived"), "location": loc, "link": link,
                   "raw_detail_sha256": sha(d) if d else None, "raw_detail": d, "captured_at": time.time()}
            permits.append(rec)
            linked += bool(link["parcel_identifier"])
            unlinked += not link["parcel_identifier"]
    with open(os.path.join(out_dir, "linked-permits.jsonl"), "w") as f:
        for r in permits:
            f.write(json.dumps(r) + "\n")
    lat = collections.defaultdict(list)
    for n, s, _, _ in c.calls:
        lat[n].append(s)
    summary = {"slug": slug, "city_unit": city_code, "streets_probed": max_streets, "locations": len(locs),
               "permits": len(permits), "linked": linked, "unlinked": unlinked,
               "locations_with_permits": len({r["location"]["location_id"] for r in permits}),
               "details_fetched": sum(1 for r in permits if r["raw_detail"]),
               "requests": len(c.calls), "index_wall_s": round(t_index, 1), "wall_s": round(time.time() - t0, 1),
               "requests_by_kind": dict(collections.Counter(n for n, _, _, _ in c.calls)),
               "latency_mean_s": {k: round(sum(v) / len(v), 3) for k, v in lat.items()}}
    json.dump(summary, open(os.path.join(out_dir, "summary.json"), "w"), indent=1)
    print(json.dumps(summary, indent=1))


if __name__ == "__main__":
    if len(sys.argv) == 6 and sys.argv[1] == "probe":
        probe(sys.argv[2], sys.argv[3], int(sys.argv[4]), sys.argv[5])
    else:
        print(__doc__)
