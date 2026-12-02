#!/usr/bin/env python3
"""Hillsborough HCPA layer-4 permits -> lexicon property_improvement (custom-code transform).

Modes:
  reconcile  : full in-memory accounting over every collected row (no per-property output)
  pilot N    : write per-property output dirs for N selected parcels (new permits only)

Rules (session):
  * Jurisdiction prefix from AGENCY: UNINCORPORATED=HC, TAMPA=TPA, PLANT CITY=PC, TEMPLE TERRACE=TT.
    Other AGENCY values (IN OFFICE, FIELD, null) are excluded_nonpermit (kept raw, not converted).
  * Blank PERMIT_NUM -> invalid (kept raw, not converted).
  * Already-published detection: (prefix, permit number) against the published Atlas permit table,
    STRAP-aware for published composite keys "<prefix>:<num>:<STRAP>". PC published numbers are
    MMYY-NNNNN; HCPA PC numbers MMYYNNNNN-MMYY are converted deterministically for matching only.
    TT published numbers are year-less; same-STRAP same-integer matches are reported as candidates.
  * Parcel link: permit STRAP exact against published county parcel identifiers; else FOLIO->STRAP
    through HCPA layer 0; else valid_unlinked (written to the unmatched ledger, never fabricated).
  * CONTRACTOR has no license number: no company/person/license records, no contractor edges.
  * Dates: epoch ms (UTC midnight) -> YYYY-MM-DD. Dates after the snapshot are kept and flagged.
  * Seed/property records are copied from the published county group (dag-json-identical content),
    never re-derived.
"""
import collections, glob, gzip, json, os, re, sys, datetime
import pyarrow.parquet as pq

H = os.path.abspath(sys.argv[1])
MODE = sys.argv[2]
SNAPSHOT = datetime.date(2026, 11, 26)
PREFIX = {"UNINCORPORATED": "HC", "TAMPA": "TPA", "PLANT CITY": "PC", "TEMPLE TERRACE": "TT"}
MANIFEST = json.load(open(f"{H}/probes/lexicon-manifest.json"))
PI_GROUP = MANIFEST["Property_Improvement"]["ipfsCid"]
SEED_GROUP = MANIFEST["Seed"]["ipfsCid"]
META = {"cid", "property_cid", "data_group_cid"}


def d(ms):
    return None if ms is None else datetime.datetime.fromtimestamp(ms / 1000, datetime.timezone.utc).date().isoformat()


# ---------- load source with exact per-page request ----------
req_by_file = {}
for line in open(f"{H}/raw/permits/manifest.jsonl"):
    m = json.loads(line)
    req_by_file[os.path.basename(m["file"])] = m["source_http_request"]
rows = []
for f in sorted(glob.glob(f"{H}/raw/permits/pages/*.json.gz")):
    req = req_by_file[os.path.basename(f)]
    for ft in json.loads(gzip.open(f).read())["features"]:
        a = ft["attributes"]
        a["_req"] = req
        rows.append(a)

folio2strap = {}
for f in glob.glob(f"{H}/raw/parcel_ids/pages/*.json.gz"):
    for ft in json.loads(gzip.open(f).read())["features"]:
        a = ft["attributes"]
        if (a["STRAP"] or "").strip():
            folio2strap[a["FOLIO"]] = a["STRAP"].strip()

county_props = {}
for r in pq.read_table(f"{H}/published/county_property.parquet").to_pylist():
    county_props[r["request_identifier"]] = r
# parcels added to the County group after the DOR roll (HCPA layer 0, team fl-statewide transform)
NEW_PARCELS = {}
if os.path.exists(f"{H}/raw/new_parcels/transformed.ndjson"):
    for _l in open(f"{H}/raw/new_parcels/transformed.ndjson"):
        _r = json.loads(_l)
        NEW_PARCELS[_r["strap"]] = _r["files"]
        county_props[_r["strap"]] = dict(_r["files"]["property.json"])
published_straps = set(county_props)

# ---------- published permit index ----------
pi_prop = {r["property_cid"]: r["request_identifier"] for r in pq.read_table(f"{H}/published/pi_property.parquet", columns=["property_cid", "request_identifier"]).to_pylist()}
pub_by_key = collections.defaultdict(list)   # (prefix, base_num) -> [linked strap]
for r in pq.read_table(f"{H}/published/pi_property_improvement.parquet", columns=["request_identifier", "property_cid"]).to_pylist():
    parts = r["request_identifier"].split(":")
    pub_by_key[(parts[0], parts[1])].append(pi_prop.get(r["property_cid"]))
pub_tt = collections.defaultdict(set)         # (strap, int) for TT year-less numbers
for (p, n), straps in pub_by_key.items():
    if p == "TT" and n.isdigit():
        for s in straps:
            pub_tt[(s, int(n))].add(n)


def pc_norm(num):
    m = re.fullmatch(r"(\d{4})(\d{5})-\d{4}", num)
    return f"{m.group(1)}-{m.group(2)}" if m else None


def classify(a):
    agency = a["AGENCY"]
    if agency not in PREFIX:
        return "excluded_nonpermit", None
    num = (a["PERMIT_NUM"] or "").strip()
    if not num:
        return "invalid_blank_permit_num", None
    if (a["PERMIT_TYPE"] or "").strip() in APPRAISER_REVIEW_TYPES:
        return "excluded_appraiser_review", None
    return "normalized", (PREFIX[agency], num)


def resolve_strap(a):
    s = (a["STRAP"] or "").strip()
    if s in published_straps:
        return s, "strap"
    alt = folio2strap.get(a["FOLIO"])
    if alt and alt in published_straps:
        return alt, "folio"
    return None, None


def published_match(prefix, num, strap):
    hits = pub_by_key.get((prefix, num))
    if hits:
        return "exact_same_parcel" if strap in hits else "exact_num_other_parcel"
    if prefix == "PC":
        n2 = pc_norm(num)
        if n2 and pub_by_key.get(("PC", n2)):
            return "pc_normalized_same_parcel" if strap in pub_by_key[("PC", n2)] else "pc_normalized_other_parcel"
    if prefix == "TT":
        m = re.fullmatch(r"TT-\d{2}-(\d+)", num)
        if m and (strap, int(m.group(1))) in pub_tt:
            return "tt_candidate_same_parcel_same_seq"
    return None


def improvement(a, prefix, num, rid):
    rec = {
        "source_http_request": a["_req"],
        "request_identifier": rid,
        "permit_number": num,
        "permit_issue_date": d(a["ISSUE_DATE"]),
        "final_inspection_date": d(a["FINAL_DATE"]),
        "completion_date": None,
        "contractor_type": None,
        "improvement_status": None,
        "improvement_type": None,
        "improvement_action": None,
        "permit_required": True,
    }
    t, act = TYPE_MAP.get((a["PERMIT_TYPE"] or "").strip(), (None, None))
    rec["improvement_type"], rec["improvement_action"] = t, act
    rec["improvement_status"] = STATUS_MAP.get((a["STATUS"] or "").strip())
    return rec


# Inferred code legend (mapping v1, 2026-11-26). HCPA documents neither PERMIT_TYPE nor STATUS
# (checked _Documentation.doc and the layer 4 service metadata). Meanings were inferred from
# DESCRIPTION text across all 1,005,065 rows; operator approved using it. Codes whose rows mix
# several kinds of work keep a null type rather than a guessed one.
TYPE_MAP = {
    "N": ("GeneralBuilding", "New"),          # new construction (SFR, commercial)
    "D": ("Demolition", "Remove"),            # demolition
    "A": ("GeneralBuilding", None),           # additions, alterations, remodels
    "P": ("CommercialConstruction", None),    # commercial: signs, antennas, fire systems
    "I": ("PoolSpaInstallation", None),       # pools, spas, screen enclosures
    "R": ("GeneralBuilding", "Repair"),       # foundation / sinkhole repair
    "Z": (None, None),                        # minor trade work (roof, HVAC, plumbing): mixed, no single type
}
STATUS_MAP = {"C": "Completed", "P": "Permitted"}  # A and M: meaning unclear, left null
APPRAISER_REVIEW_TYPES = {"T"}  # "Review for Sale Purpose", "check condition": appraiser reviews, not permits


# ---------- full accounting ----------
acct = collections.Counter()
per_j = collections.defaultdict(collections.Counter)
key_rows = collections.defaultdict(list)
for a in rows:
    cls, key = classify(a)
    acct[cls] += 1
    if cls != "normalized":
        per_j[a["AGENCY"] or "null"][cls] += 1
        continue
    prefix, num = key
    strap, via = resolve_strap(a)
    a["_strap"], a["_via"] = strap, via
    pm = published_match(prefix, num, strap)
    if pm in ("exact_num_other_parcel", "pc_normalized_other_parcel"):
        # same number, different parcel: a separate permit record (reused number or multi-parcel
        # permit); its identifier carries the parcel, so it never collides with the published one
        per_j[prefix]["published_number_other_parcel_added"] += 1
        pm = None
    a["_pub"] = pm
    per_j[prefix]["normalized"] += 1
    per_j[prefix]["published_" + (pm or "none")] += 1
    if pm is None:
        per_j[prefix]["new_linked" if strap else "new_unlinked"] += 1
        if via == "folio":
            per_j[prefix]["new_linked_via_folio"] += 1
        key_rows[(prefix, num)].append(a)
        for k in ("ISSUE_DATE", "FINAL_DATE", "CO_DATE"):
            if a[k] is not None and d(a[k]) > SNAPSHOT.isoformat():
                per_j[prefix]["new_future_" + k] += 1

# request_identifier assignment for new permits (published convention: prefix:num, or prefix:num:STRAP when the number spans parcels)
rid_rows = collections.defaultdict(list)
for (prefix, num), lst in key_rows.items():
    pub_taken = (prefix, num) in pub_by_key
    multi = len(lst) > 1 or pub_taken
    for a in lst:
        rid = f"{prefix}:{num}:{(a['_strap'] or (a['STRAP'] or '').strip())}" if multi else f"{prefix}:{num}"
        a["_rid"] = rid
        rid_rows[rid].append(a)
# Operator decision 2026-11-26: a reused number on the same parcel is a different permit.
# Disambiguate by issue date, then by OBJECTID if two still collide. Identical rows stay merged.
def _sig(x):
    return json.dumps({k: v for k, v in x.items() if not k.startswith("_") and k != "OBJECTID"}, sort_keys=True)
for rid in [r for r, l in rid_rows.items() if len(l) > 1 and len({_sig(x) for x in l}) > 1]:
    lst = rid_rows.pop(rid)
    uniq = {}
    for a in lst:
        uniq.setdefault(_sig(a), a)
    by_date = collections.defaultdict(list)
    for a in uniq.values():
        by_date[d(a["ISSUE_DATE"]) if a["ISSUE_DATE"] is not None else "nodate"].append(a)
    for dt, group in by_date.items():
        for a in group:
            # rid is already prefix:num:STRAP here (multi-row keys always carry the parcel)
            nrid = f"{rid}:{dt}" if len(group) == 1 else f"{rid}:{dt}:{a['OBJECTID']}"
            a["_rid"] = nrid
            rid_rows[nrid].append(a)
dups = collections.Counter()
for rid, lst in rid_rows.items():
    p = rid.split(":")[0]
    dups[p + "_unique_logical"] += 1
    if len(lst) > 1:
        sig = {json.dumps({k: v for k, v in x.items() if not k.startswith("_") and k != "OBJECTID"}, sort_keys=True) for x in lst}
        if len(sig) == 1:
            dups[p + "_duplicate_extra_identical"] += len(lst) - 1
        else:
            dups[p + "_conflicting_keys"] += 1
            dups[p + "_rows_in_conflicting_keys"] += len(lst)

report = {"rows": len(rows), "accounting": dict(acct), "per_jurisdiction": {k: dict(v) for k, v in per_j.items()}, "new_key_dedupe": dict(dups)}

if MODE == "reconcile":
    json.dump(report, sys.stdout, indent=1)
    sys.exit(0)

if MODE == "full":
    # Replacement property_improvement group: every published permit unchanged + every new permit.
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    from cidcheck import cid as dagjson_cid
    KEEP_NULL = ("contractor_type", "completion_date", "improvement_status")  # explicit nulls in published records
    import pickle, zipfile
    BUILD = os.environ.get("BUILD", "full")
    out = f"{H}/{BUILD}/output"
    if os.path.exists(out):
        raise SystemExit(f"{out} exists; move it aside first")
    os.makedirs(out)
    # exact property / parcel / seed address records: published County archive, or the new-parcel transform
    _idx = pickle.load(open(f"{H}/published/county-car/index.pkl", "rb")); _fh = open(f"{H}/published/county-car/county.car", "rb")
    def _get(c):
        _, o, l = _idx[c]; _fh.seek(o); return json.loads(_fh.read(l))
    SEEDREC = {}
    _CG, _SG = "bafkreia6tjziby3upxmidymud5iusd32urrztslgrudkwysc7ydmxoekuq", "bafkreibhurphpjdq33ysit57jtzmdldgngepsdbsw4vm7esawth2ezgaxu"
    for _sh in _get("baguqeera3z66vtdvkg7fuvos26qsrcf6yshrxrmnlawncgzxstfkaawg26vq")["shards"]:
        for _p in _get(_sh["/"])["properties"]:
            _seed = _get(_p["data_groups"][_SG]["/"]); _rel = _get(_seed["relationships"]["address_has_parcel"]["/"])
            _addr, _parcel = _get(_rel["from"]["/"]), _get(_rel["to"]["/"])
            _g = _get(_p["data_groups"][_CG]["/"]); _pha = _g["relationships"]["property_has_address"]
            _pc = _pha["from"] if isinstance(_pha, dict) else _pha[0]["from"]
            SEEDREC[_parcel["request_identifier"]] = (_g["entities"][_pc], _parcel, _addr)
    for _s, _f in NEW_PARCELS.items():
        SEEDREC[_s] = (_f["property.json"], _f["parcel.json"], _f["address.json"])
    print(f"seed records {len(SEEDREC)}", file=sys.stderr, flush=True)
    perms = collections.defaultdict(list)  # strap -> [(rid, record)]
    stats = collections.Counter()
    for r in pq.read_table(f"{H}/published/pi_property_improvement.parquet").to_pylist():
        strap = pi_prop[r["property_cid"]]
        o = {k: v for k, v in r.items() if k not in META}
        o["source_http_request"] = json.loads(o["source_http_request"])
        o = {k: v for k, v in o.items() if v is not None or k in KEEP_NULL}
        if dagjson_cid(o) != r["cid"]:
            stats["existing_cid_mismatch"] += 1
        perms[strap].append((o["request_identifier"], o))
        stats["existing_written"] += 1
    unlinked = []
    for rid, lst in rid_rows.items():
        a = lst[0]
        stats["new_identical_rows_merged"] += len(lst) - 1
        prefix, num = rid.split(":")[0], (a["PERMIT_NUM"] or "").strip()
        if not a["_strap"]:
            unlinked.append({"request_identifier": rid, "source_strap": (a["STRAP"] or "").strip(), "folio": a["FOLIO"], "objectid": a["OBJECTID"],
                             "reason": "strap_and_folio_not_in_published_county_group", "source_http_request": a["_req"]})
            stats["new_unlinked_" + prefix] += 1
            continue
        perms[a["_strap"]].append((rid, improvement(a, prefix, num, rid)))
        stats["new_written_" + prefix] += 1
        for k in ("ISSUE_DATE", "FINAL_DATE", "CO_DATE"):
            if a[k] is not None and d(a[k]) > SNAPSHOT.isoformat():
                stats["new_future_" + k] += 1
    # issuer permits (Tampa / County Accela, Plant City MaintStar, County legacy site); see issuer_permits.py, county_legacy_permits.py
    _iss = os.environ.get("ISSUER_ADDITIONS")
    for _f in (_iss.split(",") if _iss else []):  # several files allowed, comma-separated
        for _l in open(_f):
            _x = json.loads(_l)
            if _x["strap"] not in SEEDREC:
                stats["issuer_parcel_not_in_seed"] += 1; continue
            perms[_x["strap"]].append((_x["rid"], _x["record"]))
            stats["issuer_written_" + _x["rid"].split(":")[0]] += 1
    if os.environ.get("ONLY_STRAPS"):  # rehearsal on a sample of parcels
        _keep = {l.strip() for l in open(os.environ["ONLY_STRAPS"]) if l.strip()}
        perms = collections.defaultdict(list, {k: v for k, v in perms.items() if k in _keep})
    rids = collections.Counter(rid for lst in perms.values() for rid, _ in lst)
    stats["duplicate_request_identifiers"] = sum(1 for v in rids.values() if v > 1)
    seed = {}
    for r in pq.read_table(f"{H}/published/county_address.parquet").to_pylist():
        if r["request_identifier"] in perms and r.get("county_name"):
            seed.setdefault(r["request_identifier"], []).append(r)

    def clean(r):
        o = {k: v for k, v in r.items() if k not in META and v is not None}
        if isinstance(o.get("source_http_request"), str):
            o["source_http_request"] = json.loads(o["source_http_request"])
        return o

    def w(path, obj):
        with open(path, "w") as fh:
            json.dump(obj, fh, ensure_ascii=False)

    _Z = {}
    def w(path, obj):
        _Z["z"].writestr(os.path.basename(path), json.dumps(obj, ensure_ascii=False))
    for i_p, (strap, lst) in enumerate(sorted(perms.items())):
        pd = f"{out}/{strap}"
        _Z["z"] = zipfile.ZipFile(f"{pd}.zip", "w", zipfile.ZIP_DEFLATED)
        prop, parcel, addr = SEEDREC[strap]
        w(f"{pd}/property.json", prop)
        w(f"{pd}/parcel.json", parcel)
        w(f"{pd}/address.json", addr)
        w(f"{pd}/relationship_address_parcel.json", {"from": {"/": "./address.json"}, "to": {"/": "./parcel.json"}})
        w(f"{pd}/{SEED_GROUP}.json", {"label": "Seed", "relationships": {"address_has_parcel": {"/": "./relationship_address_parcel.json"}}})
        links = []
        for i, (rid, rec) in enumerate(sorted(lst, key=lambda t: t[0]), 1):
            w(f"{pd}/property_improvement_{i}.json", rec)
            w(f"{pd}/relationship_property_property_improvement_{i}.json", {"from": {"/": "./property.json"}, "to": {"/": f"./property_improvement_{i}.json"}})
            links.append({"/": f"./relationship_property_property_improvement_{i}.json"})
        w(f"{pd}/{PI_GROUP}.json", {"label": "Property Improvement", "relationships": {"property_has_property_improvement": links}})
        _Z["z"].close()
        if i_p % 20000 == 0:
            print(f"parcels written {i_p}", file=sys.stderr, flush=True)
    stats["parcels"] = len(perms)
    stats["permits_total"] = sum(len(v) for v in perms.values())
    os.makedirs(f"{H}/{BUILD}", exist_ok=True)
    with open(f"{H}/{BUILD}/unmatched-ledger.jsonl", "w") as fh:
        for r in unlinked:
            fh.write(json.dumps(r) + "\n")
    json.dump({"stats": dict(stats), "reconcile": report}, open(f"{H}/{BUILD}/full-summary.json", "w"), indent=1)
    print(json.dumps(dict(stats), indent=1))
    sys.exit(0)

# ---------- pilot ----------
N = int(sys.argv[3])
out = f"{H}/pilot/output"
os.makedirs(out, exist_ok=True)
by_strap = collections.defaultdict(list)
unl_by_strap = collections.defaultdict(list)
for rid, lst in rid_rows.items():
    if len(lst) > 1 and len({json.dumps({k: v for k, v in x.items() if not k.startswith("_") and k != "OBJECTID"}, sort_keys=True) for x in lst}) > 1:
        continue  # conflicting logical key: held out pending operator decision
    a = lst[0]
    (by_strap if a["_strap"] else unl_by_strap)[a["_strap"] or (a["STRAP"] or "").strip()].append((rid, a))

# deterministic, variability-driven selection
want = {"HC": 9, "TPA": 7, "PC": 4, "TT": 3}
chosen = []
seen = set()
def pick(pred, n):
    for s in sorted(by_strap):
        if len([c for c in chosen if pred(c)]) >= n:
            break
        lst = by_strap[s]
        if s in seen:
            continue
        if pred((s, lst)):
            chosen.append((s, lst)); seen.add(s)
fut = lambda c: any(x[1]["ISSUE_DATE"] and d(x[1]["ISSUE_DATE"]) > SNAPSHOT.isoformat() for x in c[1])
pick(fut, 2)
pick(lambda c: any(x[1]["_via"] == "folio" for x in c[1]), 1)
for p, n in want.items():
    pick(lambda c, p=p: c[1][0][0].startswith(p + ":") and len(c[1]) >= 2, n - sum(1 for c in chosen if c[1][0][0].startswith(p + ":")))
for p in ("PC", "TT", "TPA", "HC"):  # top up to N-2 matched parcels, preferring under-filled small jurisdictions
    pick(lambda c, p=p: all(r.startswith(p + ":") for r, _ in c[1]), want[p])
pick(lambda c: True, N - 2)
# two unmatched parcels
unmatched = sorted(unl_by_strap)[:2]

addr_by_strap = collections.defaultdict(list)
pilot_straps = {s for s, _ in chosen}
for r in pq.read_table(f"{H}/published/county_address.parquet").to_pylist():
    if r["request_identifier"] in pilot_straps:
        addr_by_strap[r["request_identifier"]].append(r)


def clean(r):
    o = {k: v for k, v in r.items() if k not in META and v is not None}
    if isinstance(o.get("source_http_request"), str):
        o["source_http_request"] = json.loads(o["source_http_request"])
    return o


def w(path, obj):
    with open(path, "w") as fh:
        json.dump(obj, fh, indent=1, ensure_ascii=False)


summary = {"parcels": [], "unmatched_ledger": []}
for strap, lst in chosen:
    pd = f"{out}/{strap}"  # elephant-cli expects the data-group files directly in the property folder
    os.makedirs(pd, exist_ok=True)
    prop = clean(county_props[strap])
    w(f"{pd}/property.json", prop)
    w(f"{pd}/parcel.json", {"parcel_identifier": strap, "request_identifier": strap, "source_http_request": prop["source_http_request"]})
    seeds = [x for x in addr_by_strap[strap] if x.get("county_name")]
    if len(seeds) != 1:
        raise SystemExit(f"seed address not unique for {strap}: {len(seeds)}")
    w(f"{pd}/address.json", clean(seeds[0]))
    w(f"{pd}/relationship_address_parcel.json", {"from": {"/": "./address.json"}, "to": {"/": "./parcel.json"}})
    w(f"{pd}/{SEED_GROUP}.json", {"label": "Seed", "relationships": {"address_has_parcel": {"/": "./relationship_address_parcel.json"}}})
    links, flags = [], []
    for i, (rid, a) in enumerate(sorted(lst, key=lambda t: t[0]), 1):
        prefix, num = rid.split(":")[0], (a["PERMIT_NUM"] or "").strip()
        w(f"{pd}/property_improvement_{i}.json", improvement(a, prefix, num, rid))
        w(f"{pd}/relationship_property_property_improvement_{i}.json", {"from": {"/": "./property.json"}, "to": {"/": f"./property_improvement_{i}.json"}})
        links.append({"/": f"./relationship_property_property_improvement_{i}.json"})
        for k in ("ISSUE_DATE", "FINAL_DATE", "CO_DATE"):
            if a[k] is not None and d(a[k]) > SNAPSHOT.isoformat():
                flags.append({"request_identifier": rid, "field": k, "value": d(a[k]), "flag": "future_date_kept"})
    w(f"{pd}/{PI_GROUP}.json", {"label": "Property Improvement", "relationships": {"property_has_property_improvement": links}})
    summary["parcels"].append({"strap": strap, "permits": len(lst), "prefixes": sorted({r.split(":")[0] for r, _ in lst}), "linked_via": sorted({a["_via"] for _, a in lst}), "flags": flags,
                               "lexicon_gaps_kept_raw": ["DESCRIPTION", "EST_VALUE", "CO_DATE", "PERMIT_TYPE", "STATUS", "AGENCY_ID", "CONTRACTOR(no license; not persisted)"]})
for s in unmatched:
    for rid, a in unl_by_strap[s]:
        summary["unmatched_ledger"].append({"request_identifier": rid, "source_strap": s, "folio": a["FOLIO"], "objectid": a["OBJECTID"], "reason": "strap_and_folio_not_in_published_county_group", "source_http_request": a["_req"]})
w(f"{H}/pilot/pilot-summary.json", {**summary, "reconcile": report})
with open(f"{H}/pilot/unmatched-ledger.jsonl", "w") as fh:
    for r in summary["unmatched_ledger"]:
        fh.write(json.dumps(r) + "\n")
print(json.dumps({"pilot_parcels_written": len(chosen), "pilot_permits": sum(len(l) for _, l in chosen), "unmatched_parcels": len(unmatched), "unmatched_permits": len(summary["unmatched_ledger"])}))
