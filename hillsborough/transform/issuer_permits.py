"""Issuer permits (Tampa Accela, County Accela, Plant City MaintStar) -> property_improvement records.

Only permits missing from both the HCPA copy and the published Atlas permit group are converted.
Parcel link: the issuer list carries an address, not a parcel; a permit is linked when its address resolves to
exactly one HCPA parcel that is in the published County group (transform/address_match.py). Everything else goes
to the unclear ledger (record pages fetched later), never to a guessed parcel.
Writes full-v3/issuer_additions.ndjson ({strap, rid, record}), full-v3/issuer_unclear.jsonl and full-v3/issuer_summary.json.
Usage: issuer_permits.py <H>
"""
import collections, csv, glob, gzip, json, os, re, sys
from urllib.parse import quote
import pyarrow.parquet as pq

H = os.path.abspath(sys.argv[1]); OUT = f"{H}/full-v3"; os.makedirs(OUT, exist_ok=True)
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from address_match import Index

ix = Index(f"{H}/raw/situs/hcpa_situs.json.gz")
county = set(pq.read_table(f"{H}/published/county_property.parquet", columns=["request_identifier"]).column(0).to_pylist())
for l in open(f"{H}/raw/new_parcels/transformed.ndjson"):
    county.add(json.loads(l)["strap"])

# numbers already present: HCPA copy (any agency) and the published permit group
hcpa = collections.defaultdict(set)
for f in glob.glob(f"{H}/raw/permits/pages/*"):
    for ft in json.loads(gzip.open(f).read())["features"]:
        a = ft["attributes"]
        n = (a.get("PERMIT_NUM") or "").strip().upper()
        if n:
            hcpa[a.get("AGENCY_ID")].add(n)
            m = re.fullmatch(r"(\d{4})(\d{5})-\d{4}", n)  # Plant City HCPA format MMYYNNNNN-MMYY -> MMYY-NNNNN
            if m:
                hcpa[a.get("AGENCY_ID")].add(f"{m.group(1)}-{m.group(2)}")
published = set()
for r in pq.read_table(f"{H}/published/pi_property_improvement.parquet", columns=["request_identifier"]).to_pylist():
    p = r["request_identifier"].split(":")
    published.add((p[0], p[1].upper()))

from issuer_rules import TYPE_RULES, STATUS, SKIP_TYPE, SKIP_PREFIX, classify, status, mdy


def sources():
    for ag, prefix, hcpa_ag in (("TAMPA", "TPA", "A"), ("HCFL", "HC", "U")):
        for p in sorted(glob.glob(f"{H}/raw/{ag.lower()}_accela/export/*.csv")):
            for r in csv.DictReader(open(p)):
                n = (r.get("Record Number") or "").strip().upper()
                yield {"src": ag, "prefix": prefix, "hcpa_ag": hcpa_ag, "number": n, "type": r.get("Record Type"),
                       "address": r.get("Address"), "status": r.get("Status"), "opened": mdy(r.get("Date")),
                       "req": {"method": "GET", "url": f"https://aca-prod.accela.com/{ag}/Cap/GlobalSearchResults.aspx",
                               "multiValueQueryString": {"QueryText": [n]}}}
    for p in sorted(glob.glob(f"{H}/raw/plantcity_maintstar/*.json")):
        for r in json.load(open(p))["items"]:
            if r.get("projectType") != "ProjectType:903" or not r.get("msValue", "").startswith("Project:"):
                continue
            n = (r.get("number") or "").strip().upper()
            yield {"src": "PLANTCITY", "prefix": "PC", "hcpa_ag": "P", "number": n, "type": r.get("type"),
                   "address": r.get("address"), "status": r.get("status"), "opened": (r.get("createdDate") or "")[:10] or None,
                   "req": {"method": "GET", "url": "https://h8.maintstar.co/plantcity/api/Public/Record/Search",
                           "multiValueQueryString": {"query": [n], "skip": ["0"], "take": ["100"]}}}


stats = collections.Counter(); seen = set()
adds = open(f"{OUT}/issuer_additions.ndjson", "w"); unclear = open(f"{OUT}/issuer_unclear.jsonl", "w")
for r in sources():
    k = r["src"]; n = r["number"]
    if not n or "TMP-" in n or n.startswith(SKIP_PREFIX) or SKIP_TYPE.search(r["type"] or ""):
        stats[k + "_not_a_permit"] += 1; continue
    if (r["prefix"], n) in seen:
        stats[k + "_duplicate_row"] += 1; continue
    seen.add((r["prefix"], n))
    if n in hcpa[r["hcpa_ag"]] or (r["prefix"], n) in published:
        stats[k + "_already_held"] += 1; continue
    strap, why = ix.match(r["address"])
    if why == "matched" and strap not in county:
        why = "parcel_not_in_county_group"
    if why != "matched":
        stats[k + "_unclear_" + why] += 1
        unclear.write(json.dumps({"src": k, "number": n, "address": r["address"], "reason": why}) + "\n"); continue
    t, a = classify(r["type"])
    rid = f"{r['prefix']}:{n}"
    rec = {"source_http_request": r["req"], "request_identifier": rid, "permit_number": n,
           "application_received_date": r["opened"], "improvement_type": t, "improvement_action": a,
           "improvement_status": status(r["status"]), "permit_required": True}
    rec.update({"completion_date": None, "contractor_type": None})
    REQUIRED = ("improvement_type", "improvement_status", "completion_date", "contractor_type")  # lexicon: present, may be null
    rec = {k2: v for k2, v in rec.items() if v is not None or k2 in REQUIRED}
    adds.write(json.dumps({"strap": strap, "rid": rid, "record": rec}) + "\n")
    stats[k + "_added"] += 1
    stats[k + "_type_" + (t or "null")] += 1
    stats[k + "_status_" + (rec.get("improvement_status") or "null")] += 1
adds.close(); unclear.close()
json.dump(dict(sorted(stats.items())), open(f"{OUT}/issuer_summary.json", "w"), indent=1)
print(json.dumps({k: v for k, v in sorted(stats.items()) if "_type_" not in k}, indent=1))
