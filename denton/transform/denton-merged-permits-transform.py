#!/usr/bin/env python3
"""Denton County merged permits -> Property Improvement data group (job-local custom code), v0.4.0.

Wraps denton-all-permits-transform.py v0.3.0 (imported, not changed) for the merged permit lists written by
permit-portals/merge/merge.py (source-of-record table: permit-portals/merge/coverage.json).

Same output layout, lexicon classes and rules as v0.3.0:
  group/<pID>.zip with data/property.json, address.json, parcel.json, address_has_parcel.json and the Seed root
  copied from the county group zip, property_improvement_<n>.json, relationship_property_has_property_improvement_<n>.json
  and the Property Improvement data-group root.
  - DCAD rows: v0.3.0 dcad_type() for improvement_type/action (explicit text only), status from completion /
    pctComplete / issue date (dates as DATE-Q v1 kept them; a quarantined date never sets a field or a status).
  - City of Denton (CKAN yearly + monthly/weekly history): v0.3.0 / denton-city-permit-transform improvement_type()
    and action() on category/subtype; fee = FEES_CHARGED.
  - Every other portal: TEXT-TYPE v1 below on permit type/subtype (then description) and v0.3.0 explicit_action()
    on the source text (no positive action without an explicit word).
  - STATUS-MAP v1: status only from confirmed_present status evidence; a stale status (report-time snapshot) is
    used only when terminal (Completed / Cancelled); unknown/unavailable -> null.
  - Dates only from DATE-Q v1 confirmed values: issued -> permit_issue_date, application -> application_received_date,
    final (finaled / final inspection) -> final_inspection_date, completion -> completion_date, MyGov project
    completed -> permit_close_date. Nothing is synthesized.
  - REQ-SPLIT v1: a source URL's query string is moved to source_http_request.multiValueQueryString.
  - Contractors: names stay in the merge evidence as source attribution only; no company/person/licence records,
    contractor_type null (official-identity rule).

Usage: denton-merged-permits-transform.py <merged-by-pid.jsonl> <county-group-dir> <out-dir> [--pids <file>]
"""
import collections, importlib.util, json, os, re, sys, urllib.parse, urllib.request, zipfile

TRANSFORM_VERSION = "denton-merged-permits-v0.4.0"
HERE = os.path.dirname(os.path.abspath(__file__))
_s = importlib.util.spec_from_file_location("v3", os.path.join(HERE, "denton-all-permits-transform.py"))
v3 = importlib.util.module_from_spec(_s); _s.loader.exec_module(v3)
city = v3.city

TEXT_TYPE = [  # TEXT-TYPE v1: first match wins; upper-case source text
    (r"\bDEMO", "Demolition"), (r"SOLAR|PHOTOVOLTAIC|\bPV\b", "Solar"), (r"ROOF", "Roofing"),
    (r"\bPOOL|\bSPA\b", "PoolSpaInstallation"), (r"FENCE", "Fencing"),
    (r"IRRIGATION|LAWN SPRINKLER|LANDSCAP", "LandscapeIrrigation"),
    (r"FIRE (SPRINKLER|ALARM|SUPPRESSION|PROTECTION)|FIRE LINE|HOOD SUPPRESSION", "FireProtectionSystem"),
    (r"HVAC|MECHANICAL|\bMECH\b|FURNACE|A/C\b|AIR CONDITION", "MechanicalHVAC"), (r"\bGAS\b", "GasInstallation"),
    (r"ELECTR|GENERATOR", "Electrical"), (r"PLUMB|WATER HEATER|SEWER|SEPTIC|OSSF|BACKFLOW", "Plumbing"),
    (r"RIGHT[ -]OF[ -]WAY|\bROW\b", "RightOfWayPermit"), (r"DRIVEWAY|CULVERT|CURB CUT", "DrivewayPermit"),
    (r"GRADING|CLEAR(ING)?\b|SITE DEV|PAVING|PARKING LOT|FLOODPLAIN|EARTHWORK", "SiteDevelopment"),
    (r"TREE REMOVAL|\bTREE\b", "VegetationRemoval"), (r"\bWATER WELL\b|\bWELL\b", "WellPermit"),
    (r"MOBILE HOME|MANUFACTURED HOME|\bHUD\b", "MobileHomeRV"), (r"ADDITION|PATIO COVER", "BuildingAddition"),
    (r"WINDOW|\bDOOR|SIDING", "ExteriorOpeningsAndFinishes"),
    (r"SINGLE FAMILY|\bSFD\b|\bSFR\b|RESIDENTIAL|\bHOUSE\b|DUPLEX|TOWNHOME|TOWNHOUSE|\(R\)", "ResidentialConstruction"),
    (r"COMMERCIAL|MULTI[ -]?FAMILY|APARTMENT|TENANT FINISH|FINISH OUT|\(C\)", "CommercialConstruction"),
    (r"BUILDING|ACCESSORY|STORAGE|GARAGE|CARPORT|FOUNDATION", "GeneralBuilding"),
]
STATUS = {"Completed": ("COMPLETE", "COMPLETED", "FINALED", "FINAL", "CLOSED", "FINALIZED", "CO ISSUED", "C OF O ISSUED"),
          "Permitted": ("ISSUED", "ACTIVE", "APPROVED", "PERMIT ISSUED"),
          "Planned": ("SUBMITTED", "SUBMITTED - ONLINE", "IN REVIEW", "PENDING", "PENDING PAYMENT", "PENDING REGISTRATION",
                      "PEND SUB ACCEPTANCE", "PENDING REVISIONS", "PENDING INTAKE", "APPLIED", "PAYMENT PAST DUE",
                      "COMMENTS ENTERED - AWAITING RE-SUBMISSION"),
          "Cancelled": ("VOID", "CANCELLED", "CANCELED", "CANCEL", "DENIED", "REVOKED", "WITHDRAWN"),
          "OnHold": ("ON HOLD",)}
STATUS_OF = {v: k for k, vs in STATUS.items() for v in vs}


def text_type(*parts):
    for part in parts:
        t = (part or "").upper()
        if not t.strip():
            continue
        for rx, it in TEXT_TYPE:
            if re.search(rx, t):
                return it
    return None


def status_of(st):
    v = STATUS_OF.get(str(st.get("value") or "").strip().upper())
    if st.get("state") == "confirmed_present":
        return v
    if st.get("state") == "stale" and v in ("Completed", "Cancelled"):
        return v
    return None


URL_RX = re.compile(r"^https?://[a-zA-Z0-9.-]+(:[0-9]+)?(/[#a-zA-Z0-9._%-]+)*$")


def lexicon_request(req):
    """REQ-SPLIT v1: the lexicon url pattern has no query string, so the query goes to multiValueQueryString
    (every value kept, in order); any other character outside the pattern is percent-encoded."""
    out = dict(req)
    u = urllib.parse.urlsplit(req["url"])
    path = urllib.parse.quote(urllib.parse.unquote(u.path), safe="/#._-")
    # LEW-SLASH v1 (2026-12-01): the lexicon url pattern has no trailing "/". Lewisville's query service returns
    # byte-identical data for /v2 and /v2/ (sha256 checked on issued_20190101_20190131.csv), so /v2 is recorded.
    if u.netloc == "query.cityoflewisville.com" and path == "/v2/":
        path = "/v2"
    out["url"] = f"{u.scheme}://{u.netloc}{path}"
    if u.query:
        q = {}
        for k, v in urllib.parse.parse_qsl(u.query, keep_blank_values=True):
            q.setdefault(k, []).append(v)
        out["multiValueQueryString"] = q
    if not URL_RX.match(out["url"]):
        raise ValueError("url outside lexicon pattern: " + out["url"])
    return out


def dval(m, k):
    return ((m.get("dates") or {}).get(k) or {}).get("value")


def lexicon(m):
    kind = m["kind"]
    if kind == "dcad":
        row = m["dcad"]
        it, act = v3.dcad_type(row)
        comp, iss = dval(m, "completion"), dval(m, "issued")
        try:
            pct = float(row.get("pctComplete") or 0)
        except (TypeError, ValueError):
            pct = 0
        stat = "Completed" if comp or pct >= 100 else ("Permitted" if iss else None)
        rid = m["permit_number"] or f"dcad-building-permit-{row.get('buildingPermitID')}"
    elif kind in ("ckan-yearly", "city-of-denton-history"):
        cat, sub = (m.get("permit_type") or ""), (m.get("permit_subtype") or "")
        it, act, stat = city.improvement_type(cat, sub), city.action(cat, sub), status_of(m["status"])
        rid = str(m["permit_number"] or m["source_record_key"])  # some sources give numbers as integers
    else:
        it = text_type(" ".join(x for x in (m.get("permit_type"), m.get("permit_subtype")) if x), m.get("description"))
        act = v3.explicit_action(" ".join(str(x) for x in (m.get("permit_type"), m.get("permit_subtype"), m.get("description")) if x).upper())
        if it == "Demolition":
            act = "Remove"
        stat = status_of(m["status"])
        rid = str(m["permit_number"] or m["source_record_key"])  # some sources give numbers as integers
    rec = {"source_http_request": lexicon_request(m["source_http_request"]), "request_identifier": rid,
           "permit_number": str(m["permit_number"]) if m["permit_number"] not in (None, "") else None, "improvement_type": it, "improvement_status": stat,
           "improvement_action": act, "completion_date": dval(m, "completion"), "contractor_type": None,
           "permit_issue_date": dval(m, "issued")}
    for lk, mk in (("application_received_date", "application"), ("final_inspection_date", "final"), ("permit_close_date", "close")):
        if dval(m, mk):
            rec[lk] = dval(m, mk)
    if m.get("fee") is not None:
        rec["fee"] = m["fee"]
    return rec


# SEED-OLD v1 (2026-12-02): the pinned CLI (94db3af) validates the Property_Improvement group's Seed against the old Seed
# (address_has_parcel, bafkreidrj3); County properties that carry the new property_has_parcel Seed (lexicon #217, the
# no-address accounts) are left out of this group until the CLI pin moves.
SEED_OLD = "bafkreidrj3bayv35p4fyn6ccazncqdngomt76dvvq3m3r37j7qz3qmtqpq.json"
# SEED-NEW v1 (2026-12-02 PM): with SEED_NEW_OK=1 (built against the published manifest, as County v0.5.3 was), the
# no-address accounts keep their property_has_parcel Seed (bafkreigquj) and its relationship file.
SEED_NEW = "bafkreigquj5dtculoggaejynrbqfoz7hwt4gzf3fkpxzdpipeutgqtxcju.json"
SEED_NEW_OK = os.environ.get("SEED_NEW_OK") == "1"


def main():
    args = sys.argv[1:]
    only = None
    if "--pids" in args:
        i = args.index("--pids"); only = {l.strip() for l in open(args[i + 1]) if l.strip()}; del args[i:i + 2]
    merged, county_group, out = args[:3]
    manifest = None
    for attempt in range(6):  # the manifest endpoint returns transient 502s
        try:
            manifest = json.load(urllib.request.urlopen(v3.MANIFEST_URL, timeout=60)); break
        except Exception as e:  # noqa: BLE001
            print(f"manifest fetch failed ({e}); retry {attempt + 1}", file=sys.stderr); import time; time.sleep(10 * (attempt + 1))
    if manifest is None:
        sys.exit("manifest unavailable")
    pi_cid, seed_cid = manifest["Property_Improvement"]["ipfsCid"], manifest["Seed"]["ipfsCid"]
    st = collections.Counter(); by_src = collections.Counter(); types = collections.Counter()
    os.makedirs(os.path.join(out, "group"), exist_ok=True)
    for line in open(merged):
        x = json.loads(line); pid = x["pID"]
        if only is not None and pid not in only:
            continue
        with zipfile.ZipFile(os.path.join(county_group, f"{pid}.zip")) as cz:
            files = {n[5:]: cz.read(n) for n in cz.namelist()
                     if n[5:] in ("property.json", "address.json", "parcel.json", "address_has_parcel.json", SEED_OLD)
                     or (SEED_NEW_OK and n[5:] in (SEED_NEW, "relationship_property_has_parcel.json"))}
        if SEED_OLD not in files and not (SEED_NEW_OK and SEED_NEW in files):
            st["skipped_seed_property_has_parcel(CLI 94db3af validates the old Seed only)"] += 1; continue
        recs = []
        for m in x["permits"]:
            if not (m.get("source_http_request") or {}).get("url"):
                st["skipped_no_source_url"] += 1; continue
            rec = lexicon(m); recs.append(rec)
            by_src[f"{m['source']}:{m.get('merge_state')}"] += 1
            types["type:" + str(rec["improvement_type"])] += 1; types["action:" + str(rec["improvement_action"])] += 1
            types["status:" + str(rec["improvement_status"])] += 1
        if not recs:
            continue
        recs.sort(key=lambda r: (r["permit_issue_date"] or "", r["request_identifier"]))
        links = []
        for i, rec in enumerate(recs, start=1):
            files[f"property_improvement_{i}.json"] = json.dumps(rec, indent=2).encode() + b"\n"
            files[f"relationship_property_has_property_improvement_{i}.json"] = json.dumps(
                {"from": {"/": "./property.json"}, "to": {"/": f"./property_improvement_{i}.json"}}, indent=2).encode() + b"\n"
            links.append({"/": f"./relationship_property_has_property_improvement_{i}.json"})
        files[f"{pi_cid}.json"] = json.dumps({"label": "Property Improvement", "relationships": {"property_has_property_improvement": links}}, indent=2).encode() + b"\n"
        with zipfile.ZipFile(os.path.join(out, "group", f"{pid}.zip"), "w", zipfile.ZIP_DEFLATED) as z:
            for n in sorted(files):
                z.writestr(f"data/{n}", files[n])
        st["properties"] += 1; st["permits"] += len(recs)
    json.dump({"transformVersion": TRANSFORM_VERSION, "wraps": v3.TRANSFORM_VERSION, "piCid": pi_cid, "input": merged, **st,
               "bySourceAndMergeState": dict(by_src.most_common()), "lexiconValues": dict(sorted(types.items()))},
              open(os.path.join(out, "summary.json"), "w"), indent=1)
    print(json.dumps(st))


if __name__ == "__main__":
    main()
