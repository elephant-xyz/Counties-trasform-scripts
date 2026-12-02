#!/usr/bin/env python3
"""Reconcile collected HCPA layer-4 permit pages and profile fields / published overlap."""
import collections, glob, gzip, json, sys, datetime
import pyarrow.parquet as pq

H = sys.argv[1]
PREFIX = {"UNINCORPORATED": "HC", "TAMPA": "TPA", "PLANT CITY": "PC", "TEMPLE TERRACE": "TT"}

rows = []
oids = set()
for f in sorted(glob.glob(f"{H}/raw/permits/pages/*.json.gz")):
    for ft in json.loads(gzip.open(f).read())["features"]:
        rows.append(ft["attributes"])
        oids.add(ft["attributes"]["OBJECTID"])
man = [json.loads(l) for l in open(f"{H}/raw/permits/manifest.jsonl")]
out = {
    "pages": len(man),
    "rows_received": len(rows),
    "unique_objectids": len(oids),
    "manifest_row_sum": sum(m["row_count"] for m in man),
    "missing_oids_in_1_1005065": 1005065 - len(oids & set(range(1, 1005066))),
    "by_agency": dict(collections.Counter(r["AGENCY"] for r in rows)),
}
ms = lambda x: datetime.datetime.fromtimestamp(x / 1000, datetime.timezone.utc)
out["issue_date_time_of_day"] = dict(collections.Counter(ms(r["ISSUE_DATE"]).strftime("%H:%M") for r in rows if r["ISSUE_DATE"] is not None).most_common(5))
snap = datetime.date(2026, 11, 26)
fut = collections.Counter()
for r in rows:
    for k in ("ISSUE_DATE", "FINAL_DATE", "CO_DATE"):
        if r[k] is not None and ms(r[k]).date() > snap:
            fut[k] += 1
out["future_dates_after_2026-11-26"] = dict(fut)
for k in ("PERMIT_TYPE", "STATUS"):
    out[k] = {a: dict(collections.Counter(r[k] for r in rows if r["AGENCY"] == a).most_common(15)) for a in PREFIX}
out["blank_strap"] = sum(1 for r in rows if not (r["STRAP"] or "").strip())
out["blank_folio"] = sum(1 for r in rows if not (r["FOLIO"] or "").strip())
out["blank_permit_num"] = sum(1 for r in rows if not (r["PERMIT_NUM"] or "").strip())
out["contractor_nonblank"] = sum(1 for r in rows if (r["CONTRACTOR"] or "").strip())

# duplicate (prefix, permit_num) keys
keyc = collections.Counter((PREFIX.get(r["AGENCY"]), (r["PERMIT_NUM"] or "").strip()) for r in rows if r["AGENCY"] in PREFIX)
out["dup_keys"] = {p: sum(1 for (pp, n), c in keyc.items() if pp == p and c > 1) for p in PREFIX.values()}
out["rows_in_dup_keys"] = {p: sum(c for (pp, n), c in keyc.items() if pp == p and c > 1) for p in PREFIX.values()}

# sample permit number shapes
import re
def shape(s):
    return re.sub(r"[A-Z]", "A", re.sub(r"\d", "9", s or ""))
out["num_shapes"] = {a: dict(collections.Counter(shape(r["PERMIT_NUM"]) for r in rows if r["AGENCY"] == a).most_common(8)) for a in PREFIX}

pub = pq.read_table(f"{H}/published/pi_property_improvement.parquet", columns=["request_identifier", "permit_number", "permit_issue_date"]).to_pylist()
pubkeys = collections.defaultdict(set)
for r in pub:
    p, n = r["request_identifier"].split(":", 1)
    pubkeys[p].add(n)
out["published_num_shapes"] = {p: dict(collections.Counter(shape(n) for n in v).most_common(8)) for p, v in pubkeys.items()}
src = collections.defaultdict(set)
for r in rows:
    if r["AGENCY"] in PREFIX:
        src[PREFIX[r["AGENCY"]]].add((r["PERMIT_NUM"] or "").strip())
out["exact_match_published_keys"] = {p: len(pubkeys[p] & src[p]) for p in pubkeys}
out["published_keys"] = {p: len(v) for p, v in pubkeys.items()}
# cross-prefix: published key found under another agency in source
allsrc = set().union(*src.values())
out["published_keys_found_any_agency"] = {p: len(pubkeys[p] & allsrc) for p in pubkeys}
json.dump(out, sys.stdout, indent=1, default=str)
