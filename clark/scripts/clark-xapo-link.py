#!/usr/bin/env python3
"""Second-pass parcel link for Clark city permits the situs linker left as no_match, using the County's open
Accela address-point layer (ACCELA_XAPO_POINTS, harvested to data/artifacts/addresses/clark/xapo-20261130).
Same normalization and rule as clark-address-link.py: exact street line + city, exactly one parcel for the key,
and that parcel has a County property. No fuzzy match, no geocoding. Basis: candidate:exact-xapo-address-point.
Also links Mesquite/Boulder City rows whose source left the parcel field blank.
usage: clark-xapo-link.py <county_address.parquet> <hnd_scan.ndjson> <nlv_scan.ndjson>"""
import gzip, json, os, re, sys, collections, random
S = os.path.expanduser("~/oracle-runtime/scripts")
src = open(f"{S}/clark-address-link.py").read()
pre = src[:src.index("# ---- County address index ----")]
G = {"__name__": "al"}; exec(pre, G)
key, T, J, UNIT_RX = G["key"], G["T"], G["J"], G["UNIT_RX"]
import pyarrow.parquet as pq
XD = os.path.expanduser("~/oracle-runtime/data/artifacts/addresses/clark/xapo-20261130")
OUT = f"{T}/address-links-xapo"; os.makedirs(OUT, exist_ok=True)
props = set()
for line in open(f"{T}/som-county-property/property.ndjson"):
    i = line.index('"parcel_identifier":"') + 21; props.add(line[i:i + 11])
cidx = collections.defaultdict(set)
for r in pq.read_table(sys.argv[1], columns=["unnormalized_address", "request_identifier"]).to_pylist():
    u = r["unnormalized_address"]
    if not u: continue
    parts = [p.strip() for p in u.split(",")]
    if len(parts) < 3: continue
    k = key(parts[0], parts[1])
    if k: cidx[k].add(r["request_identifier"])
xidx = collections.defaultdict(set); xs = collections.Counter()
for f in sorted(os.listdir(f"{XD}/raw")):
    for ft in json.loads(gzip.open(f"{XD}/raw/{f}").read())["features"]:
        a = ft["attributes"]; xs["points"] += 1
        p = re.sub(r"\D", "", a.get("parcel") or "")
        if len(p) != 11: xs["bad_parcel"] += 1; continue
        street = " ".join(v for v in (a.get("houseNumberStart"), a.get("streetDirection"), a.get("streetName"), a.get("streetSuffix")) if v and str(v).strip())
        k = key(street, a.get("city"))
        if not k: xs["unkeyed"] += 1; continue
        xidx[k].add(p); xs["keyed"] += 1
print(json.dumps({"xapoKeys": len(xidx), **xs}), flush=True)

def xlink(k, use_county=False):
    if not k: return None, "unparseable_address"
    if cidx.get(k):
        if not use_county: return None, "county_situs_has_key"  # handled (linked/ambiguous) by first pass
        s = cidx[k]
        if len(s) > 1: return None, "ambiguous_county_situs"
        p = next(iter(s)); return (p, "linked_county_situs") if p in props else (None, "county_parcel_has_no_county_property")          # handled (linked/ambiguous) by first pass
    s = xidx.get(k)
    if not s: return None, "no_match_xapo"
    if len(s) > 1: return None, "ambiguous_xapo"
    p = next(iter(s))
    return (p, "linked_xapo") if p in props else (None, "xapo_parcel_has_no_county_property")

LV_TAIL = {"BL": ["BLVD"], "LA": ["LN"], "WY": ["WAY"], "CI": ["CIR"], "PK": ["PKWY", "PARK"], "TR": ["TRL"]}
def lv_variants(k):
    """City of Las Vegas legacy suffix codes (BL, LA, WY, CI, PK, TR) never occur as a final token in the County
    index; expand the final token only."""
    if not k: return []
    st, c = k.split("|"); t = st.split()
    if t[-1] not in LV_TAIL: return []
    return [" ".join(t[:-1] + [v]) + "|" + c for v in LV_TAIL[t[-1]]]
def lvlink(k):
    if not k: return None, "unparseable_address"
    if cidx.get(k): return None, "county_situs_has_key"
    vs = lv_variants(k)
    if not vs: return xlink(k)
    cs = set().union(*[cidx.get(v, set()) for v in vs])
    if cs:
        if len(cs) > 1: return None, "ambiguous_county_situs_lvsuffix"
        p = next(iter(cs)); return (p, "linked_county_situs_lvsuffix") if p in props else (None, "county_parcel_has_no_county_property")
    xs_ = set().union(*[xidx.get(v, set()) for v in vs])
    if not xs_: return None, "no_match_xapo"
    if len(xs_) > 1: return None, "ambiguous_xapo"
    p = next(iter(xs_)); return (p, "linked_xapo_lvsuffix") if p in props else (None, "xapo_parcel_has_no_county_property")

def run(city, items, recs_out=True, use_county=False):
    st = collections.Counter(); by = collections.defaultdict(list); ledger = []; seen = collections.defaultdict(set); nomatch = []
    for street, c, rec, meta in items:
        st["considered"] += 1
        if meta.get("skip"): st[meta["skip"]] += 1; continue
        k = key(street, c); apn, res = lvlink(k) if city == "las-vegas" else xlink(k, use_county); st[res] += 1
        if not apn:
            if res in ("no_match_xapo", "unparseable_address"): nomatch.append({"layer": meta.get("layer"), "request_identifier": rec["request_identifier"], "permit_number": rec.get("permit_number"), "reason": res})
            continue
        b = J(rec)
        if b in seen[apn]: st["duplicate_record_dropped"] += 1; continue
        seen[apn].add(b); by[apn].append(rec)
        ledger.append({"apn": apn, "basis": "candidate:exact-situs-address" if res.startswith("linked_county_situs") else "candidate:exact-xapo-address-point", "matchKey": k, "permitStreet": street, "permitCity": c,
                       "request_identifier": rec["request_identifier"], "permit_number": rec.get("permit_number"), **{kk: v for kk, v in meta.items() if kk != "skip"}})
    if recs_out:
        with open(f"{OUT}/{city}.ndjson", "w") as o:
            for apn in sorted(by): o.write(J({"apn": apn, "basis": "candidate:exact-situs-or-xapo-address (see ledger)", "records": by[apn]}) + "\n")
    with open(f"{OUT}/{city}-unlinked-no-match.ndjson", "w") as o:
        for l in nomatch: o.write(J(l) + "\n")
    with open(f"{OUT}/{city}-ledger.ndjson", "w") as o:
        for l in ledger: o.write(J(l) + "\n")
    random.seed(20261130)
    summ = {"city": city, **st, "parcelsLinked": len(by), "permitsLinked": sum(len(v) for v in by.values()),
            "rule": "exact unique key in ACCELA_XAPO_POINTS (same normalization as clark-address-link.py), only for permits whose key is absent from the County situs index; parcel must have a County property",
            "sample": random.sample(ledger, min(100, len(ledger)))}
    json.dump(summ, open(f"{OUT}/{city}-summary.json", "w"), indent=1)
    print(json.dumps({k: v for k, v in summ.items() if k not in ("sample", "rule")}), flush=True)

# Las Vegas: same item generator as the first pass (already-published singles are skipped there too)
lv_src = src[src.index("# ---- City of Las Vegas ----"):src.index('run("las-vegas", lv_items())')]
H = dict(G); H.update({"props": dict.fromkeys(props, True), "OUT": f"{T}/address-links"}); exec(lv_src, H)
run("las-vegas", H["lv_items"]())
eg_src = src[src.index("# ---- Henderson / North Las Vegas"):src.index('run("henderson", eg_items(sys.argv[2]))')]
exec(eg_src, H)
run("henderson", H["eg_items"](sys.argv[2]))
run("north-las-vegas", H["eg_items"](sys.argv[3]))

# Mesquite: rows with a blank parcel field. A parcel printed in the situs field wins; else XAPO on the situs.
W = os.path.expanduser("~/oracle-runtime/data/artifacts/permits/clark/full-20261128-permits/mesquite/raw/windows-by-month/windows/")
def mq_items():
    for f in sorted(os.listdir(W)):
        doc = json.loads(gzip.open(W + f).read())
        for pi, p in enumerate(doc["pages"]):
            for r in json.loads(p["bodyText"].strip()).get("aaData", []):
                if re.fullmatch(r"\d{11}", re.sub(r"[\s-]", "", str(r[1] or ""))): continue
                a = str(r[6] or r[0] or "").strip()
                rec = {"request_identifier": str(r[16]), "permit_number": str(r[4] or "") or None, "window": f, "page": pi}
                if not a: yield None, None, rec, {"skip": "no_situs_and_no_parcel"}; continue
                m = re.search(r"\(([\d-]+)\)?\s*$", a); d = re.sub(r"-", "", m.group(1)) if m else ""
                if len(d) == 11: yield None, None, rec, {"skip": "printed_parcel_in_situs_field"}; continue
                a = re.sub(r"\s*\([\d-]*\)?\s*$", "", a)
                mm = re.match(r"^(.*?)\s+(Mesquite|Bunkerville|Logandale|Overton)\s+NV\b", a, re.I)
                yield (mm.group(1), mm.group(2), rec, {}) if mm else (a, "MESQUITE", rec, {})
run("mesquite", mq_items(), recs_out=False, use_county=True)
