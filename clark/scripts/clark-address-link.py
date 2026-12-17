#!/usr/bin/env python3
"""Link Clark permits with no usable printed parcel number to a County parcel by EXACT unique situs address.
Address source: the merged Clark County group (Atlas counties/NV/clark.json `county`), tables `address`
(unnormalized_address "NUM [DIR] NAME SUFFIX, CITY, NV ZIP"; request_identifier = APN).
Normalization (both sides, same function): uppercase, punctuation -> space, collapse spaces, directional and
street-suffix words -> USPS abbreviations, unit text removed from the street line. Key = street line + city.
Link only when exactly one County parcel has that key AND it has a County property. No fuzzy, no geocoding.
Basis recorded only in the sidecar ledger: candidate:exact-situs-address.
usage: clark-address-link.py <county_address.parquet> <hnd_scan.ndjson> <nlv_scan.ndjson>"""
import json, os, re, sys, random, collections
import pyarrow.parquet as pq
T = os.path.expanduser("~/oracle-runtime/data/transforms/clark/full-20261128-permits")
OUT = f"{T}/address-links"
J = lambda o: json.dumps(o, separators=(",", ":"))
DIRS = {"NORTH": "N", "SOUTH": "S", "EAST": "E", "WEST": "W", "NORTHEAST": "NE", "NORTHWEST": "NW", "SOUTHEAST": "SE", "SOUTHWEST": "SW"}
SUF = {"AVENUE": "AVE", "AV": "AVE", "STREET": "ST", "DRIVE": "DR", "ROAD": "RD", "BOULEVARD": "BLVD", "LANE": "LN", "COURT": "CT",
       "CIRCLE": "CIR", "PLACE": "PL", "PARKWAY": "PKWY", "PKY": "PKWY", "TERRACE": "TER", "TRAIL": "TRL", "HIGHWAY": "HWY", "EXPRESSWAY": "EXPY",
       "FREEWAY": "FWY", "SQUARE": "SQ", "CROSSING": "XING", "POINT": "PT", "COVE": "CV", "CANYON": "CYN", "RIDGE": "RDG", "VISTA": "VIS",
       "MOUNTAIN": "MTN", "VALLEY": "VLY", "VIEW": "VW", "PASS": "PASS", "PATH": "PATH", "RUN": "RUN", "ALLEY": "ALY", "CENTER": "CTR",
       "HEIGHTS": "HTS", "HILL": "HL", "HILLS": "HLS", "MEADOW": "MDW", "MEADOWS": "MDWS", "PARK": "PARK", "PLAZA": "PLZ", "SPRINGS": "SPGS",
       "STATION": "STA", "TRACE": "TRCE", "WALK": "WALK", "WAY": "WAY", "LOOP": "LOOP", "ROW": "ROW", "GROVE": "GRV", "GLEN": "GLN",
       "HOLLOW": "HOLW", "ISLAND": "IS", "LAKE": "LK", "LANDING": "LNDG", "MANOR": "MNR", "PINES": "PNES", "POINTE": "PTE", "RANCH": "RNCH",
       "SHORES": "SHRS", "SUMMIT": "SMT", "VILLAGE": "VLG", "VILLAS": "VLS", "CREEK": "CRK", "ESTATES": "ESTS", "BEND": "BND", "BLUFF": "BLF",
       "COURTS": "CTS", "DALE": "DL", "FALLS": "FLS", "FIELD": "FLD", "FIELDS": "FLDS", "FOREST": "FRST", "GARDENS": "GDNS", "HARBOR": "HBR",
       "HAVEN": "HVN", "JUNCTION": "JCT", "KNOLL": "KNL", "KNOLLS": "KNLS", "MILL": "ML", "ORCHARD": "ORCH", "OVAL": "OVAL", "PASSAGE": "PSGE",
       "PRAIRIE": "PR", "RIVER": "RIV", "SPUR": "SPUR", "STREAM": "STRM", "TRACK": "TRAK", "TURNPIKE": "TPKE", "UNION": "UN", "WELLS": "WLS"}
CITY = {"NLV": "NORTH LAS VEGAS", "N LAS VEGAS": "NORTH LAS VEGAS", "LV": "LAS VEGAS", "HEND": "HENDERSON"}
UNIT_RX = re.compile(r"\b(UNIT/SUITE|UNIT|SUITE|STE|APT|SPC|SPACE|BLDG)\b.*$")
def norm_street(s):
    s = (s or "").upper()
    s = UNIT_RX.sub("", s.split("#")[0])
    s = re.sub(r"[^A-Z0-9 ]", " ", s); toks = s.split()
    if not toks or not re.fullmatch(r"\d+[A-Z]?", toks[0]): return None
    toks = [DIRS.get(t, SUF.get(t, t)) if i > 0 else t for i, t in enumerate(toks)]
    return " ".join(toks) if len(toks) >= 2 else None
def norm_city(c):
    c = re.sub(r"[^A-Z ]", " ", (c or "").upper()); c = " ".join(c.split()); return CITY.get(c, c) or None
def key(street, city):
    s, c = norm_street(street), norm_city(city)
    return f"{s}|{c}" if s and c else None

# ---- County address index ----
props = {}
for line in open(f"{T}/som-county-property/property.ndjson"):
    i = line.index('"parcel_identifier":"') + 21; props[line[i:i + 11]] = True
idx = collections.defaultdict(set); cst = collections.Counter()
for r in pq.read_table(sys.argv[1], columns=["unnormalized_address", "request_identifier"]).to_pylist():
    u = r["unnormalized_address"]
    if not u: cst["county_no_address"] += 1; continue
    parts = [p.strip() for p in u.split(",")]
    if len(parts) < 3: cst["county_unparsed"] += 1; continue
    k = key(parts[0], parts[1])
    if not k: cst["county_unparsed"] += 1; continue
    idx[k].add(r["request_identifier"]); cst["county_keys"] += 1
print(json.dumps({"countyIndex": len(idx), **cst}), flush=True)

def link(k):
    if not k: return None, "unparseable_address"
    s = idx.get(k)
    if not s: return None, "no_match"
    if len(s) > 1: return None, "ambiguous"
    apn = next(iter(s))
    return (apn, "linked") if apn in props else (None, "matched_parcel_has_no_county_property")

def run(city, items):
    """items: (street, city, record_dict, meta) ; writes <city>.ndjson + summary"""
    st = collections.Counter(); by = collections.defaultdict(list); ledger = []; seen = collections.defaultdict(set)
    for street, c, rec, meta in items:
        st["considered"] += 1
        if meta.get("skip"): st[meta["skip"]] += 1; continue
        k = key(street, c); apn, res = link(k); st[res] += 1
        if not apn: continue
        if UNIT_RX.search((street or "").upper()) or "#" in (street or "") or meta.get("unit"): st["linked_with_unit_text"] += 1
        b = J(rec)
        if b in seen[apn]: st["duplicate_record_dropped"] += 1; continue
        seen[apn].add(b); by[apn].append(rec)
        ledger.append({"apn": apn, "basis": "candidate:exact-situs-address", "matchKey": k, "permitStreet": street, "permitCity": c,
                       "request_identifier": rec["request_identifier"], "permit_number": rec.get("permit_number"), **{kk: v for kk, v in meta.items() if kk != "skip"}})
    with open(f"{OUT}/{city}.ndjson", "w") as o:
        for apn in sorted(by): o.write(J({"apn": apn, "basis": "candidate:exact-situs-address", "records": by[apn]}) + "\n")
    with open(f"{OUT}/{city}-ledger.ndjson", "w") as o:
        for l in ledger: o.write(J(l) + "\n")
    random.seed(20261130)
    summ = {"city": city, **st, "parcelsLinked": len(by), "permitsLinked": sum(len(v) for v in by.values()),
            "rule": "exact unique situs: normalized street line (number, directional, name, suffix; unit text removed) + city; one County parcel with a County property",
            "sample": random.sample(ledger, min(200, len(ledger)))}
    json.dump(summ, open(f"{OUT}/{city}-summary.json", "w"), indent=1)
    print(json.dumps({k: v for k, v in summ.items() if k not in ("sample", "rule")}), flush=True)

# ---- City of Las Vegas ----
# already-published single permits (las-vegas-v2 APNs outside the County set): skip their exact permit to avoid a duplicate
v2 = f"{T}/las-vegas-v2"; v2pub = set()
for apn in os.listdir(v2):
    if len(apn) == 11 and apn not in props:
        try: p = json.load(open(f"{v2}/{apn}/property_improvement_1.json")); v2pub.add((apn, p.get("permit_number"), p.get("permit_issue_date")))
        except Exception: pass
def lv_items():
    for line in open(f"{OUT}/las-vegas-unlinked.ndjson"):
        x = json.loads(line); a = x["addr"]; rec = x["rec"]
        if x["printedApn"] and (x["printedApn"], rec.get("permit_number"), rec.get("permit_issue_date")) in v2pub:
            yield None, None, rec, {"skip": "already_published_single_permit"}; continue
        street = " ".join(str(v) for v in (a.get("num"), a.get("predir"), a.get("name"), a.get("suffix"), a.get("postdir")) if v not in (None, "")) if a.get("num") else (a.get("full") or "")
        yield street, "LAS VEGAS", rec, {"layer": x["layer"], "printedApn": x["printedApn"], "apnReason": x["apnReason"], "unit": a.get("unit")}
run("las-vegas", lv_items())

# ---- Henderson / North Las Vegas (EnerGov): reuse the builder's own mapping functions ----
src = open(os.path.expanduser("~/oracle-runtime/scripts/clark-energov-multi.py")).read()
src = src[:src.index("st = collections.Counter(); unmapped")]
argv0 = sys.argv; sys.argv = ["x", "x", "x", "x", "x"]; G = {"__name__": "energov"}; exec(src, G); sys.argv = argv0
def eg_items(scan):
    for line in open(scan):
        x = json.loads(line); r = x["r"]
        sr = G["skip_reason"](r)
        p = (r.get("MainParcelNumber") or "").strip()
        valid = len(p) == 11 and p.isdigit()
        if valid and p in props: continue  # emitted by the *-multi build
        rec = {"source_http_request": G["request"](x), "request_identifier": x["case_id"], "permit_number": r.get("PermitNumber") or None,
               "improvement_type": G["itype"](r), "improvement_status": G["STATUS"].get(r.get("PermitStatus") or ""),
               "improvement_action": G["iaction"](r.get("WorkClassName")), "application_received_date": G["day"](r.get("ApplyDate")),
               "permit_issue_date": G["day"](r.get("IssueDate")), "permit_close_date": G["day"](r.get("FinalizeDate")),
               "completion_date": None, "contractor_type": None, "permit_required": True}
        if sr: yield None, None, rec, {"skip": f"skipped_{sr}"}; continue
        a = G["addr"](r.get("MainAddress")) or ""
        parts = [s.strip() for s in a.split(",")]
        street, cty = (parts[0], parts[1]) if len(parts) >= 2 else (a, None)
        yield street, cty, rec, {"printedApn": p or None, "apnReason": "apn_not_in_county_property" if valid else "no_valid_printed_apn", "unit": "UNIT/SUITE" in a.upper()}
run("henderson", eg_items(sys.argv[2]))
run("north-las-vegas", eg_items(sys.argv[3]))
