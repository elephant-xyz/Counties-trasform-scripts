"""Accela record pages from the second machine ("2b") -> property_improvement additions.

The 2b list (capture/accela-pages-job/records.tsv) holds the Tampa and County Accela permits whose export address
named no single parcel. Each saved record page shows the parcel the issuer recorded. This script reads the pages
where they are (gzipped, never executed or copied) and links each permit to that parcel:

  1. the page's folio ("FOLIO:" on Tampa pages, "Folio Number:" on County pages) mapped to the HCPA STRAP;
  2. else the page's STRAP ("STRAP:" or "Parcel Number:") when it is in the County group;
  3. else, when the page shows no usable parcel, the page's work-location address naming exactly one parcel.
Several parcels, or a parcel outside the County group, goes to the unclear ledger, never to a guessed parcel.

The record itself is built exactly as transform/issuer_permits.py builds issuer permits (same request identifier
<prefix>:<number>, export-row type / status / opened date, issuer_rules.py mapping, search request), so 2b permits
look like the publish-1 issuer permits. Permits whose number is already in the live permits group (any prefix) are
dropped as duplicates.

Writes <OUT>/accela_2b_additions.ndjson ({strap, rid, record}), accela_2b_unclear.jsonl, accela_2b_summary.json.
Usage: accela_2b_permits.py <H> <pages dir with HCFL/ and TAMPA/> <OUT> <live permits property_improvement parquet>
"""
import collections, csv, glob, gzip, html, json, os, re, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pyarrow.parquet as pq
from address_match import Index
from issuer_rules import SKIP_TYPE, SKIP_PREFIX, classify, status, mdy

H, PAGES, OUT, LIVE = (os.path.abspath(a) for a in sys.argv[1:5])
os.makedirs(OUT, exist_ok=True)
AGENCIES = (("TAMPA", "TPA"), ("HCFL", "HC"))

county = set(pq.read_table(f"{H}/published/county_property.parquet", columns=["request_identifier"]).column(0).to_pylist())
for l in open(f"{H}/raw/new_parcels/transformed.ndjson"):
    county.add(json.loads(l)["strap"])
folio_straps = collections.defaultdict(set)
for r in json.load(gzip.open(f"{H}/raw/situs/hcpa_situs.json.gz", "rt")):
    if r.get("FOLIO") and r.get("STRAP"):
        folio_straps[r["FOLIO"]].add(r["STRAP"])
ix = Index(f"{H}/raw/situs/hcpa_situs.json.gz")

live = pq.read_table(LIVE, columns=["request_identifier", "permit_number"])
live_keys = {(rid.split(":")[0], rid.split(":")[1].upper()) for rid in live.column(0).to_pylist()}
live_numbers = {(n or "").upper() for n in live.column(1).to_pylist()}
del live

# export rows, first occurrence per number (as issuer_permits.py)
rows = {}
for ag, prefix in AGENCIES:
    for p in sorted(glob.glob(f"{H}/raw/{ag.lower()}_accela/export/*.csv")):
        for r in csv.DictReader(open(p)):
            n = (r.get("Record Number") or "").strip().upper()
            if n and (ag, n) not in rows:
                rows[(ag, n)] = r


def page_text(path):
    t = gzip.open(path, "rt", errors="replace").read()
    t = re.sub(r"<(script|style)[^>]*>.*?</\1>", "", t, flags=re.S)
    t = re.sub(r"<[^>]+>", " ", t)
    return html.unescape(re.sub(r"\s+", " ", t))


def folio10(f):
    m = re.fullmatch(r"(\d{1,6})\.(\d{4})", f)
    return m.group(1).zfill(6) + m.group(2) if m else None


def link(t):
    folios = {folio10(x) for x in re.findall(r"(?:FOLIO|Folio Number):\s*(\d+\.\d{4})", t)} - {None}
    by_folio = sorted({s for f in folios for s in folio_straps.get(f, ()) if s in county})
    if len(by_folio) == 1:
        return by_folio[0], "page_folio"
    page_straps = set(re.findall(r"(?:STRAP|Parcel Number):\s*([0-9A-Z]{22})\b", t))
    by_strap = sorted(s for s in page_straps if s in county)
    if not by_folio and len(by_strap) == 1:
        return by_strap[0], "page_strap"
    if by_folio or by_strap:
        return None, "several_parcels"
    if folios or page_straps:
        return None, "parcel_not_in_county_group"
    m = re.search(r"Work Location\s+(.*?)\s+(?:SITE ADDRESS ID|\* Record Details|Record Details|\*)", t)
    s, why = ix.match(m.group(1) if m else "")
    if why == "matched" and s in county:
        return s, "page_address"
    return None, "no_parcel_on_page"


stats = collections.Counter()
adds = open(f"{OUT}/accela_2b_additions.ndjson", "w")
unclear = open(f"{OUT}/accela_2b_unclear.jsonl", "w")
for ag, prefix in AGENCIES:
    for f in sorted(os.listdir(f"{PAGES}/{ag}")):
        if not f.endswith(".html.gz"):
            continue
        n = f[:-8].upper()
        t = page_text(f"{PAGES}/{ag}/{f}")
        if n not in t.upper():
            stats[ag + "_page_mismatch"] += 1; continue
        r = rows.get((ag, n))
        if r is None:
            stats[ag + "_not_in_export"] += 1; continue
        if "TMP-" in n or n.startswith(SKIP_PREFIX) or SKIP_TYPE.search(r.get("Record Type") or ""):
            stats[ag + "_not_a_permit"] += 1; continue
        if (prefix, n) in live_keys or n in live_numbers:
            stats[ag + "_already_published"] += 1; continue
        strap, why = link(t)
        if strap is None:
            stats[ag + "_unclear_" + why] += 1
            unclear.write(json.dumps({"src": ag, "number": n, "reason": why}) + "\n"); continue
        t_, a_ = classify(r.get("Record Type"))
        rid = f"{prefix}:{n}"
        rec = {"source_http_request": {"method": "GET", "url": f"https://aca-prod.accela.com/{ag}/Cap/GlobalSearchResults.aspx",
                                       "multiValueQueryString": {"QueryText": [n]}},
               "request_identifier": rid, "permit_number": n, "application_received_date": mdy(r.get("Date")),
               "improvement_type": t_, "improvement_action": a_, "improvement_status": status(r.get("Status")),
               "permit_required": True, "completion_date": None, "contractor_type": None}
        REQUIRED = ("improvement_type", "improvement_status", "completion_date", "contractor_type")
        rec = {k: v for k, v in rec.items() if v is not None or k in REQUIRED}
        adds.write(json.dumps({"strap": strap, "rid": rid, "record": rec}) + "\n")
        stats[ag + "_added"] += 1
        stats[ag + "_link_" + why] += 1
adds.close(); unclear.close()
json.dump(dict(sorted(stats.items())), open(f"{OUT}/accela_2b_summary.json", "w"), indent=1)
print(json.dumps(dict(sorted(stats.items())), indent=1))
