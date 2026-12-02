"""Wave-2 permit normalization + linking for Dallas County, TX (new sources only).

Sources (raw captures, never re-fetched here):
  EnerGov CSS list pages      captures/permits/<tenant>/list_full/   (energov_harvest.py)
  MyGov project lists         captures/permits/<tenant>/full/        (mygov_harvest.py)
  CityView locator + status   captures/permits/carrollton/full/      (cityview_harvest.py)
  Vertex Plans project list   captures/permits/glenn-heights/raw/0023_full_*.json
  City of Dallas Nov-2026 delta rows that did not link in wave 1 (stricter normalization)

Linking (published county properties only):
  1. official DCAD account printed by the source (EnerGov MainParcel, MyGov "Parcel #",
     CityView property column) when it is a published DCAD account AND reconciles: the
     permit address either matches that account's situs or matches no other account in the
     city; otherwise unlinked as parcel_address_conflict
  2. exact unique standardized situs (addr_std.std) within the jurisdiction's DCAD city,
     first with unit, then without unit, then without the street suffix
  ambiguous / unmatched / out-of-county permits stay unlinked with a reason.
Dedupe: drop permits already published (same permit number within the same jurisdiction
family: Farmers Branch EnerGov vs open-data CSV, Grand Prairie EnerGov vs legacy report),
and within the wave by (jurisdiction, permit number).
Output: work/wave2/normalized.parquet, work/wave2/linked.parquet, work/wave2/link_summary.json
"""
import json, os, re, glob, sys, collections, urllib.parse, html, datetime
import duckdb

sys.path.insert(0, os.path.dirname(__file__))
from addr_std import std, unit

WD = os.environ["DALLAS_WORKDIR"]
CAP = f"{WD}/captures/permits"
OUT = f"{WD}/work/{os.environ.get('WAVE', 'wave2')}"
os.makedirs(OUT, exist_ok=True)
CT = f"{WD}/out/full/dallas-county-tables"
# dedupe base: the currently published permit tables (wave 1 for wave 2, wave 2 for wave 3)
PIT = os.environ.get("BASE_PI_TABLES", f"{WD}/out/full/dallas-property_improvement-tables")
only = set(sys.argv[1:])

# jurisdiction key -> (capture dir, DCAD CITY_JURIS_DESC values for situs matching)
ENERGOV = {"mesquite": ("mesquite", ["MESQUITE"]), "coppell": ("coppell", ["COPPELL"]),
           "cedar-hill": ("cedar-hill-tx", ["CEDAR HILL"]), "duncanville": ("duncanville-tx", ["DUNCANVILLE"]),
           "addison": ("addison", ["ADDISON"]), "desoto": ("desoto-tx", ["DESOTO"]),
           "farmers-branch": ("farmers-branch-energov", ["FARMERS BRANCH"]),
           "grand-prairie": ("grand-prairie-energov", ["GRAND PRAIRIE"]),
           "dfw-airport": ("dfw-airport", ["DFW AIRPORT", "IRVING", "GRAPEVINE", "COPPELL", "EULESS"])}
MYGOV = {"rowlett": ["ROWLETT"], "university-park": ["UNIVERSITY PARK"], "lancaster": ["LANCASTER"],
         "wilmer": ["WILMER"], "ferris": ["FERRIS"]}
MYGOV_DIR = {"lancaster": "lancaster-tx"}
NON_PROPERTY = re.compile(r"contractor regist|trade contractor|^\s*general contractor|registration|garage sale|estate sale|"
                          r"health|food|restaurant|special event(?! sign)|vendor|solicit|peddler|alarm|liquor|alcohol|"
                          r"massage|taxi|farmers market|rental", re.I)

rows = []


def iso(d):
    return d[:10] if d else None


def valid_date(v):
    """None for placeholder or impossible dates (MyGov prints 0000-00-00 when no date is set)."""
    try:
        return datetime.date.fromisoformat(v[:10]).isoformat() if v and v[:4] > "1800" else None
    except ValueError:
        return None


def add(**k):
    for f in ("issue_date", "apply_date", "final_date"):
        if k.get(f) is not None:
            k[f] = valid_date(k[f])
    for f in ("permit_type", "work_class", "status", "issue_date", "apply_date", "final_date", "description",
              "address", "unit", "acct_hint", "raw_address", "exclude"):
        k.setdefault(f, None)
    rows.append(k)


# ---------------------------------------------------------------- EnerGov list pages
for jur, (d, _) in ENERGOV.items():
    if only and jur not in only:
        continue
    base = f"{CAP}/{d}/list_full"
    if not os.path.exists(f"{base}/receipts.jsonl"):
        continue
    seen = set()
    for ln in (l for rp in sorted(glob.glob(f"{base}/receipts*.jsonl")) for l in open(rp)):
        rc = json.loads(ln)
        if not rc["url"].endswith("/search/search") or rc["http_status"] != 200:
            continue
        res = json.load(open(f"{base}/{rc['file']}")).get("Result") or {}
        req = None
        for x in res.get("EntityResults") or []:
            if x["CaseId"] in seen:
                continue
            seen.add(x["CaseId"])
            if req is None:
                req = {"method": "POST", "url": rc["url"], "json": rc["params"], "headers": {"content-type": "application/json"}}
            a = x.get("Address") or {}
            street = " ".join(v for v in [a.get("AddressLine1"), a.get("PreDirection"), a.get("AddressLine2"),
                                           a.get("StreetTypeName"), a.get("PostDirection")] if v and v.strip())
            par = re.sub(r"\s", "", x.get("MainParcel") or "")
            ct = " ".join(v for v in [x.get("CaseType"), x.get("CaseWorkclass")] if v)
            add(jur=jur, case_id=x["CaseId"], permit_number=x["CaseNumber"], permit_type=x.get("CaseType"),
                work_class=x.get("CaseWorkclass"), status=x.get("CaseStatus"), issue_date=iso(x.get("IssueDate")),
                apply_date=iso(x.get("ApplyDate")), final_date=iso(x.get("FinalDate") or x.get("CompleteDate")),
                description=x.get("Description"), address=std(street), unit=(a.get("UnitOrSuite") or "").strip().lstrip("0") or None,
                raw_address=x.get("AddressDisplay"), city=(a.get("City") or "").upper().strip(),
                acct_hint=par if len(par) == 17 else None,
                exclude="non_property_case_type" if NON_PROPERTY.search(x.get("CaseType") or "") else
                        ("legacy_valuation_subrecord" if jur == "grand-prairie" and re.match(r"VAL[A-Z]-", x["CaseNumber"] or "") else None),
                req=req)
    print(jur, "energov rows", len(seen), flush=True)

# ---------------------------------------------------------------- MyGov project lists
for jur, cities in MYGOV.items():
    if only and jur not in only:
        continue
    base = f"{CAP}/{MYGOV_DIR.get(jur, jur)}/full"
    if not os.path.exists(f"{base}/locations.json"):
        continue
    locs = json.load(open(f"{base}/locations.json"))
    n = 0
    for ln in open(f"{base}/receipts.jsonl"):
        rc = json.loads(ln)
        if not rc["url"].endswith("/getLocationModuleProjects"):
            continue
        lid = str(rc["params"]["location_id"])
        addr = locs.get(lid)
        req = {"method": "POST", "url": rc["url"], "body": urllib.parse.urlencode(rc["params"]),
               "headers": {"content-type": "application/x-www-form-urlencoded"}}
        for p in (json.load(open(f"{base}/{rc['file']}")) or {}).get("projects") or []:
            if p.get("module") not in (None, "pi"):
                continue
            m = re.search(r"Parcel\s*#\s*:?\s*([0-9A-Z]{17})\b", str(p.get("title") or "") + " " + str(p.get("description") or ""))
            st = (p.get("status") or "").lower()
            add(jur=jur, case_id=str(p["id"]), permit_number=p.get("code_id") or str(p["id"]), permit_type=str(p["title"]) if p.get("title") is not None else None,
                status={"complete": "complete", "expired": "expired"}.get(st), apply_date=iso(p.get("date_created")),
                final_date=iso(p.get("date_completed")) if st == "complete" else None, description=str(p["description"]) if p.get("description") is not None else None,
                address=std(addr), unit=unit(addr), raw_address=addr, city=cities[0], acct_hint=m.group(1) if m else None,
                exclude="non_property_case_type" if NON_PROPERTY.search(str(p.get("title") or "")) else None, req=req)
            n += 1
    print(jur, "mygov rows", n, flush=True)

# ---------------------------------------------------------------- Carrollton CityView status pages
cv = f"{CAP}/carrollton/full"
if (not only or "carrollton" in only) and os.path.exists(f"{cv}/status_parsed.jsonl"):
    n = 0
    for ln in open(f"{cv}/status_parsed.jsonl"):
        r = json.loads(ln)
        add(jur="carrollton", case_id=str(r["permitId"]), permit_number=r["number"], permit_type=r.get("type"),
            work_class=r.get("category"), status=r.get("status"), issue_date=r.get("issued"), apply_date=r.get("applied"),
            final_date=r.get("finaled"), description=r.get("description"), address=std(r.get("address")),
            unit=unit(r.get("address")), raw_address=r.get("address"), city="CARROLLTON",
            acct_hint=r.get("property") if r.get("property") and len(r["property"]) == 17 else None,
            req={"method": "GET", "url": r["url"], "multiValueQueryString": {"permitId": [str(r["permitId"])]}})
        n += 1
    print("carrollton rows", n, flush=True)

# ---------------------------------------------------------------- Glenn Heights (Vertex Plans list)
if not only or "glenn-heights" in only:
    gh = f"{CAP}/glenn-heights"
    rc = [json.loads(l) for l in open(f"{gh}/receipts.jsonl") if "0023_full" in l][0]
    req = {"method": "GET", "url": rc["url"].split("?")[0],
           "multiValueQueryString": {k: v for k, v in urllib.parse.parse_qs(rc["url"].split("?")[1], keep_blank_values=True).items()}}
    for x in json.load(open(f"{gh}/{rc['file']}")):
        county = (x.get("county") or "").strip().upper()
        add(jur="glenn-heights", case_id=str(x["id"]), permit_number=x.get("permit_number") or str(x["id"]),
            permit_type=", ".join(x.get("permit_information") or []) or x.get("name"), work_class=x.get("name"),
            address=std(x.get("street")), unit=(x.get("suite") or "").strip() or None, raw_address=x.get("street"),
            city="GLENN HEIGHTS", exclude="out_of_county" if county.startswith(("ELLIS", "HARRIS")) else None, req=req)
    print("glenn-heights rows", sum(1 for r in rows if r["jur"] == "glenn-heights"), flush=True)

# ---------------------------------------------------------------- City of Dallas delta residuals
if not only or "dallas" in only:
    prev = duckdb.sql(f"select permit_number from '{WD}/work/permits/full_linked.parquet' where jur='dallas' and acct is null").fetchall()
    prev = {r[0] for r in prev}
    rec = json.loads(open(f"{CAP}/dallas-city-delta/receipts.jsonl").readline())
    req = {"method": "GET", "url": rec["url"], "multiValueQueryString": {k: [str(v)] for k, v in rec["params"].items()}}
    for r in json.load(open(f"{CAP}/dallas-city-delta/nov2026.json")):
        if r["permit_number"] not in prev:
            continue
        m, d_, y = r["issued_date"].split("/")
        add(jur="dallas", case_id=r["permit_number"], permit_number=r["permit_number"], permit_type=r.get("permit_type"),
            issue_date=f"20{y[-2:]}-{m}-{d_}", description=r.get("work_description"), address=std(r.get("street_address")),
            unit=unit(r.get("street_address")), raw_address=r.get("street_address"), city="DALLAS", req=req)
    print("dallas residual rows", sum(1 for r in rows if r["jur"] == "dallas"), flush=True)

# ---------------------------------------------------------------- City of Dallas pre-2018 fiscal-year datasets
# Dallas OpenData FY datasets (Oct 2010 - Sep 2018); only rows with a street_address are captured
# (the rest carry just a MAPSCO grid cell and cannot be linked). Same family as e7gq-4sah, so
# permits already published under the same number are dropped by the family dedupe below.
if not only or "dallas-historical" in only:
    n0 = len(rows)
    for line in open(f"{CAP}/dallas-historical/receipts.jsonl"):
        rec = json.loads(line)
        req = {"method": "GET", "url": rec["url"], "multiValueQueryString": {k: [str(v)] for k, v in rec["params"].items()}}
        for r in json.load(open(f"{CAP}/dallas-historical/{rec['file']}")):
            add(jur="dallas", case_id=r["permit_number"], permit_number=r["permit_number"], permit_type=r.get("permit_type"),
                work_class=r.get("land_use"), issue_date=iso(r.get("issued_date")), description=r.get("work_description"),
                address=std(r.get("street_address")), unit=unit(r.get("street_address")), raw_address=r.get("street_address"),
                city="DALLAS", req=req)
    print("dallas historical rows", len(rows) - n0, flush=True)

# ---------------------------------------------------------------- City of Dallas full 2018+ dataset (e7gq-4sah)
# captures/permits/dallas-city-full/page_NN.json.gz from scripts/dallas_socrata_full.py (gzipped bodies; receipts
# hash the uncompressed body). Rows already published under the same permit number are dropped by the family
# dedupe below, so only the rows wave 1 never linked come through.
if "dallas-full" in only:
    import gzip
    n0 = len(rows)
    for line in open(f"{CAP}/dallas-city-full/receipts.jsonl"):
        rec = json.loads(line)
        req = {"method": "GET", "url": rec["url"], "multiValueQueryString": {k: [str(v)] for k, v in rec["params"].items()}}
        for r in json.loads(gzip.open(f"{CAP}/dallas-city-full/{rec['file']}").read()):
            d = r.get("issued_date")
            m, d_, y = d.split("/") if d and d.count("/") == 2 else (None, None, None)
            add(jur="dallas", case_id=r["permit_number"], permit_number=r["permit_number"], permit_type=r.get("permit_type"),
                work_class=r.get("land_use"), issue_date=f"20{y[-2:]}-{m}-{d_}" if y else None,
                description=r.get("work_description"), address=std(r.get("street_address")),
                unit=unit(r.get("street_address")), raw_address=r.get("street_address"), city="DALLAS", req=req)
    print("dallas full rows", len(rows) - n0, flush=True)

# ---------------------------------------------------------------- Richardson monthly permit reports (PDF)
# captures/permits/richardson/parsed.jsonl from scripts/richardson_parse.py; one row per PERMIT line.
# Collin-County rows are excluded (out_of_county). No DCAD account is printed: situs linking only.
if not only or "richardson" in only:
    n0 = len(rows)
    for r in map(json.loads, open(f"{CAP}/richardson/parsed.jsonl")):
        loc = r.get("location")
        add(jur="richardson", case_id=f"{r['application']}|{r['permit_type']}|{r['issue_date']}",
            permit_number=r["application"], permit_type=r["permit_type"], work_class=r.get("app_type"),
            status=r.get("status"), issue_date=r.get("issue_date"), description=r.get("work_desc"),
            address=std(loc), unit=(r.get("suite") or "").strip() or unit(loc), raw_address=loc, city="RICHARDSON",
            exclude=None if r.get("county") == "DALLAS" else "out_of_county",
            req={"method": "GET", "url": r["url"]})
    print("richardson rows", len(rows) - n0, flush=True)

# ---------------------------------------------------------------- Sachse SmartGov parcel pages
# captures/permits/sachse/full/parsed.jsonl from scripts/smartgov_harvest.py parse. The parcel number is the DCAD
# account the page was found by, so it is the account hint; planning cases (plats, zoning, site plans, right-of-way)
# are not property improvements.
PLANNING = re.compile(r"plat|zoning|site/civil|site plan|variance|annexation|right[- ]of[- ]way|specific use|planned dev", re.I)
if not only or "sachse" in only:
    n0 = len(rows)
    for r in map(json.loads, open(f"{CAP}/sachse/full/parsed.jsonl")):
        add(jur="sachse", case_id=f"{r['number']}|{r['account']}", permit_number=r["number"], permit_type=r["type"],
            status=r.get("status"), issue_date=r.get("issued"), apply_date=r.get("submitted"), final_date=r.get("closed"),
            description=r.get("description"), address=std(r.get("address")), unit=unit(r.get("address")),
            raw_address=r.get("address"), city="SACHSE", acct_hint=r["account"],
            exclude="non_property_case" if PLANNING.search(r["type"] or "") or NON_PROPERTY.search(r["type"] or "") else None,
            req=r["request"])
    print("sachse rows", len(rows) - n0, flush=True)

# ---------------------------------------------------------------- Irving MGO Connect search grid
# captures/permits/irving-mgo/windows/*.json from scripts/mgo_harvest.py (signed-in customer-portal search, 30-day
# windows by Designation, 2015-01..2026-11). Same numbering as the Irving open-data permits already published
# (services3.arcgis.com), so the family dedupe below drops those. Older projects print the DCAD account as the
# parcel number; newer ones carry Irving's own parcel ids (not used). Only a created date is shown (-> apply_date).
# Excluded: Police designation (special events, block parties), non-construction work types, imported fire
# operating permits, certificates of occupancy (occupancy, not work), and projects named "test".
MGO_STATUS = {"project finaled / closed": "finaled", "permit issued": "issued", "application received": "applied",
              "co application received": "applied", "inactive": None}
MGO_EXCLUDE = re.compile(r"^$|investigation|block party|special event|temporary use|trailer|food truck|pyrotechnic|"
                         r"fire tent|fire \(import\)|fire \(no co\)|certificate of occupancy|miscellaneous permit", re.I)
if not only or "irving-mgo" in only:
    n0 = len(rows)
    for fn in sorted(glob.glob(f"{CAP}/irving-mgo/windows/*.json")):
        w = json.load(open(fn))
        req = {"method": "GET", "url": "https://www.mgoconnect.org/cp/search",
               "multiValueQueryString": {"jurisdiction": ["Irving"], "projectType": ["Permits and Inspections"],
                                         "designation": [w["designation"]], "createdAfter": [w["created_after"]],
                                         "createdBefore": [w["created_before"]]}}
        for r in w["rows"]:
            par = (r.get("parcel_number") or "").strip()
            created = datetime.datetime.strptime(r["created"][:10], "%m/%d/%Y").strftime("%Y-%m-%d") if r.get("created") else None
            st = (r.get("status") or "").strip()
            addr = r.get("address") or None
            add(jur="irving", case_id=r["project_number"], permit_number=r["project_number"], permit_type=r.get("work_type") or None,
                work_class=r.get("designation"), status=MGO_STATUS.get(st.lower(), st) or None, apply_date=created,
                description=r.get("project_name") or None, address=std(addr), unit=(r.get("unit") or "").strip() or unit(addr),
                raw_address=addr, city="IRVING", acct_hint=par if re.fullmatch(r"[0-9A-Z]{17}", par) else None,
                exclude="non_property_case_type" if r.get("designation") == "Police" or MGO_EXCLUDE.search(r.get("work_type") or "")
                        or (r.get("project_name") or "").strip().lower() == "test" else None, req=req)
    print("irving mgo rows", len(rows) - n0, flush=True)

# ---------------------------------------------------------------- Lewisville MGO Connect address searches
# captures/permits/lewisville-mgo/lewisville_mgo_streets.json: the signed-in customer-portal search grid (JID 212),
# one address search per street DCAD lists in the Dallas-County part of Lewisville (18 streets; SH 121 under three
# spellings), read from the result table in the user's Chrome. Most rows are Denton-County addresses: they find no
# DCAD situs and stay unmatched. Parcel numbers are Denton CAD ids (R...) except a few 17-char DCAD accounts.
if "lewisville" in only:
    n0 = len(rows)
    w = json.load(open(f"{CAP}/lewisville-mgo/lewisville_mgo_streets.json"))
    for srch in w["searches"]:
        req = {"method": "GET", "url": w["url"], "multiValueQueryString": {"jurisdiction": ["Lewisville"],
               "projectType": ["Permit / Contractor Registration"], "address": [srch["search_address"]]}}
        for r in srch["rows"]:
            par = (r.get("parcel_number") or "").strip()
            created = datetime.datetime.strptime(r["created"][:10], "%m/%d/%Y").strftime("%Y-%m-%d") if r.get("created") else None
            st = (r.get("status") or "").strip()
            addr = r.get("address") or None
            wt = r.get("work_type") or ""
            # mobile-home park lots: "4000 ACE LN TRLR 342" -> unit 342 (DCAD UNIT_ID = lot number)
            tm = re.search(r"\s+(?:TRLR|TRAILER|LOT|SPC|SPACE)\s*#?\s*0*(\d+)\s*$", addr or "", re.I)
            a2 = addr[:tm.start()] if tm else addr
            add(jur="lewisville", case_id=r["project_number"], permit_number=r["project_number"], permit_type=wt or None,
                work_class=r.get("designation"), status=MGO_STATUS.get(st.lower(), st) or None, apply_date=created,
                description=r.get("project_name") or None, address=std(a2, ("LEWISVILLE",)),
                unit=(tm.group(1) if tm else None) or (r.get("unit") or "").strip() or unit(addr),
                raw_address=addr, city="LEWISVILLE", acct_hint=par if re.fullmatch(r"[0-9A-Z]{17}", par) else None,
                exclude="non_property_case_type" if MGO_EXCLUDE.search(wt) or NON_PROPERTY.search(wt)
                        or re.search(r"contractor registration|garage sale", wt + " " + (r.get("project_name") or ""), re.I)
                        or (r.get("project_name") or "").strip().lower() in ("test", "fence test") else None, req=req)
    print("lewisville mgo rows", len(rows) - n0, flush=True)

# ---------------------------------------------------------------- Sunnyvale iWorQ permit search
# captures/permits/sunnyvale/<screen>/*.json from scripts/iworq_capture.py (result pages read from the browser pane
# after a person ran the reCAPTCHA-protected search; newest manifest line per file wins). Screen 600 = permits before
# 10/07/2024 and prints the DCAD account as "Parcel #"; screen 603 = after, no parcel number (situs only).
# "Date" is the iWorQ permit date (-> issue_date). Certificates of occupancy are occupancy, not work.
if not only or "sunnyvale" in only:
    n0 = len(rows)
    man = {}
    for e in map(json.loads, open(f"{CAP}/sunnyvale/manifest.jsonl")):
        man[e["file"]] = e
    for e in man.values():
        w = json.load(open(f"{CAP}/sunnyvale/{e['file']}"))
        req = {"method": "GET", "url": w["source"],
               "multiValueQueryString": {k: [str(v)] for k, v in w["search"].items() if v not in (None, "")}}
        for r in w["rows"]:
            par = re.sub(r"\s", "", r.get("Parcel #") or "")
            addr = r.get("Parcel Address") or r.get("Site Address")
            d = r.get("Date")
            ptype = r.get("Permit Type")
            add(jur="sunnyvale", case_id=f"{w['screen']}|{r['Permit #']}", permit_number=r["Permit #"], permit_type=ptype,
                work_class=r.get("Project Type") or r.get("Contractor Type"), status=r.get("Status"),
                issue_date=datetime.datetime.strptime(d, "%m/%d/%Y").strftime("%Y-%m-%d") if d else None,
                address=std(addr), unit=unit(addr), raw_address=addr, city="SUNNYVALE",
                acct_hint=par if re.fullmatch(r"[0-9A-Z]{17}", par) else None,
                exclude="non_property_case_type" if re.search(r"^c/?o$|certificate of occupancy", ptype or "", re.I)
                        or NON_PROPERTY.search(ptype or "") or PLANNING.search(ptype or "") else None, req=req)
    print("sunnyvale rows", len(rows) - n0, flush=True)

# ---------------------------------------------------------------- Grapevine OpenGov location pages
# captures/permits/grapevine/locations/<locationID>.json from scripts/opengov_capture.py (records the public location
# page loaded, read in the user's Chrome; the portal API refuses scripts). The location's "mbl" is the DCAD account for
# Dallas-County parcels; Tarrant parcels carry Tarrant ids (e.g. 25769A-1-1-10) and are out_of_county. A location with no
# mbl links by situs. Permit number = the original city number (historicalPermitNo, e.g. 17-001349), else the OpenGov
# record number. dateSubmitted is the only record date (-> apply_date). Status codes as the portal shows them:
# 2 Complete, -1 Stopped, 1 active (Active / Inspections / In Construction). Excluded: certificates of occupancy
# (occupancy, not work), planning cases, tent & banner (temporary).
GV_STATUS = {"2": "complete", "-1": "stopped", "1": "active"}
GV_EXCLUDE = re.compile(r"certificate of occupancy|tent & banner", re.I)
if not only or "grapevine" in only:
    n0 = len(rows)
    for fn in sorted(glob.glob(f"{CAP}/grapevine/locations/*.json")):
        w = json.load(open(fn))
        L = w["location"]
        mbl = (L.get("mbl") or "").strip()
        street = re.sub(r"\b(?:N )?(?:SH|STATE) 121(?: HWY)?$", "STATE HWY 121", (L.get("streetName") or "").strip())
        addr = " ".join(v for v in [L.get("streetNo"), street] if v)
        req = {"method": "GET", "url": w["source"]}
        for r in w["records"]:
            ptype = re.sub(r"\s+", " ", (r.get("recordTypeName") or "").lstrip("* ")).strip() or None
            add(jur="grapevine", case_id=r["id"], permit_number=r.get("historicalPermitNo") or r["recordNo"],
                permit_type=re.sub(r"^Historic ", "", ptype) if ptype else None, work_class=r.get("buildingType"),
                status=GV_STATUS.get(str(r.get("status"))), apply_date=iso(r.get("dateSubmitted") or r.get("dateCreated")),
                description=r.get("description"), address=std(addr), unit=(L.get("unit") or "").strip() or None,
                raw_address=" ".join(v.strip() for v in [L.get("streetNo"), L.get("streetName"), L.get("unit") and "Unit " + L["unit"]] if v and v.strip()),
                city="GRAPEVINE", acct_hint=mbl if re.fullmatch(r"[0-9A-Z]{17}", mbl) else None,
                exclude="out_of_county" if mbl and not re.fullmatch(r"[0-9A-Z]{17}", mbl) else
                        ("non_property_case_type" if GV_EXCLUDE.search(ptype or "") or PLANNING.search(ptype or "")
                         or NON_PROPERTY.search(ptype or "") else None), req=req)
    print("grapevine rows", len(rows) - n0, flush=True)

# ---------------------------------------------------------------- Highland Park OpenGov location pages
# captures/permits/highland-park/locations/<locationID>.json from scripts/hp_opengov_capture.py (records each
# location page loaded in the user's Chrome; public search is off, location ids 13000-18700 were swept). Same
# record model as Grapevine. MyGov history (1986-2024) was migrated as generic "MyGov ..." record types; the
# trade is in the number prefix, so the prefix label goes to work_class (only prefixes whose meaning is plain;
# others stay unlabelled). Permit number = the original town number (historicalPermitNo, e.g. PLBG-87-00978),
# else the OpenGov record number (BP-25-1200). Excluded: planning cases (pre-application, board of adjustment,
# platting, zoning), tent/special event, parking and alcohol permits, backflow test reports and addenda.
HP_PREFIX = {"PLBG": "Plumbing", "ELEC": "Electrical", "MECHC": "Mechanical", "MECHR": "Mechanical",
             "FEN": "Fence", "IRR": "Irrigation", "POOL": "Pool/Spa", "NEW": "New construction", "TEAR": "Demolition",
             "TAP": "Water tap", "GEN": "Generator", "SOL": "Solar", "REM": "Remodel", "FIRC": "Fire",
             "FIRR": "Fire", "EXC": "Right of way excavation", "SIGN": "Sign", "DEMO": "Demolition"}
HP_EXCLUDE = re.compile(r"pre-application|board of adjustment|tent & |resident-only parking|temporary parking|"
                        r"alcohol|backflow test|^addendum$", re.I)
if not only or "highland-park" in only:
    n0 = len(rows)
    for fn in sorted(glob.glob(f"{CAP}/highland-park/locations/*.json")):
        w = json.load(open(fn))
        L = w["location"]
        mbl = (L.get("mbl") or "").strip()
        addr = " ".join(v.strip() for v in [L.get("streetNo"), L.get("streetName")] if v and v.strip())
        req = {"method": "GET", "url": w["source"]}
        for r in w["records"]:
            ptype = re.sub(r"\s+", " ", re.sub(r"^MyGov ", "", r.get("recordTypeName") or "")).strip() or None
            pfx = (r.get("prefix") or r.get("recordNo") or "").split("-")[0]
            d = r.get("dateSubmitted") or r.get("dateCreated")
            add(jur="highland-park", case_id=r["id"], permit_number=r.get("historicalPermitNo") or r["recordNo"],
                permit_type=ptype, work_class=HP_PREFIX.get(pfx),
                status=GV_STATUS.get(str(r.get("status"))), apply_date=iso(d) if d and d[:4] >= "1980" else None,
                address=std(addr) if addr else None, unit=(L.get("unit") or "").strip() or None,
                raw_address=L.get("fullAddress") or L.get("locationReportable") or addr or None, city="HIGHLAND PARK",
                acct_hint=mbl if re.fullmatch(r"[0-9A-Z]{17}", mbl) else None,
                exclude="non_property_case_type" if HP_EXCLUDE.search(ptype or "") or PLANNING.search(ptype or "")
                        or NON_PROPERTY.search(ptype or "") else None, req=req)
    print("highland-park rows", len(rows) - n0, flush=True)

# ---------------------------------------------------------------- Balch Springs CivicGov 4.0 permit pages
# captures/permits/balch-springs/parsed.jsonl from scripts/civicgov_harvest.py (anonymous permits/index list +
# permits/view detail). "Parcel #" is the DCAD account; the system went live in 2026. Permit number = the issued
# permit number, else the application number (unissued applications carry no permit number). File Date ->
# apply_date, Issued Date (else the list's Permit Date when a permit number exists) -> issue_date.
if "balch-springs" in only:
    n0 = len(rows)
    for r in map(json.loads, open(f"{CAP}/balch-springs/parsed.jsonl")):
        d, l = r["detail"], r["list"] or {}
        par = re.sub(r"\s", "", d.get("Parcel #") or l.get("Parcel Number") or "")
        pn = d.get("Permit #") or l.get("Permit Number")
        addr = d.get("Location")
        ptype = d.get("Permit Type")
        add(jur="balch-springs", case_id=str(r["id"]), permit_number=pn or d.get("Application #") or l.get("Application Number"),
            permit_type=ptype, status=d.get("Status"), apply_date=d.get("File Date"),
            issue_date=d.get("Issued Date") or (l.get("Permit Date") if pn else None),
            address=std(addr), unit=unit(addr), raw_address=addr, city="BALCH SPRINGS",
            acct_hint=par if re.fullmatch(r"[0-9A-Z]{17}", par) else None,
            exclude="non_property_case_type" if re.search(r"food|health", ptype or "", re.I) or NON_PROPERTY.search(ptype or "")
                    or PLANNING.search(ptype or "") else None,
            req={"method": "GET", "url": r["req"]["url"], "multiValueQueryString": {k: [str(v)] for k, v in r["req"]["params"].items()}})
    print("balch-springs rows", len(rows) - n0, flush=True)

# ---------------------------------------------------------------- Cockrell Hill iWorQ permit search (screen 600)
# captures/permits/cockrell-hill/bundles/cockrell_hill_iworq_full.json: result pages of Project Address searches a person
# ran in Chrome (reCAPTCHA), pages of each search fetched in-page. The list has no parcel number (situs only); legacy
# permits (pre-2021) carry no type or status. "Date" is the iWorQ permit date (-> issue_date, as for Sunnyvale).
# Addresses are free text: a trailing ", Cockrell Hill, TX 75211" / "Dallas TX" is cut, "COCKRELL HILL" kept when it is
# the street itself. Excluded: garage sales, events, food, alcohol, animal control, fire marshal and CO permits.
CH_EXCLUDE = re.compile(r"garage sale|^events?$|food|alcohol|animal control|fire marshal|certificate of occupancy", re.I)
CH_SFX = r"(?:ST|STREET|AVE|AVENUE|DR|DRIVE|RD|ROAD|BLVD|LN|LANE|CIR|CIRCLE|CT|PL|WAY)"


def ch_addr(a):
    """(street address, unit) from Cockrell Hill free-text addresses."""
    s = re.sub(r"\s+", " ", (a or "").upper().replace("HILLRD", "HILL RD")).strip(" ,.")
    s = re.sub(r"[ ,]*\b(TX|TEXAS)\.?\s*(75\d{3}(-\d{4})?)?$", "", s).strip(" ,.")
    s = re.sub(r"[ ,]*\b75\d{3}$", "", s).strip(" ,.")
    s = re.sub(r"[ ,]+DALLAS$", "", s).strip(" ,.")
    m = re.match(r"^(.*\S)[ ,]+COCKRELL HILL$", s)
    if m and re.search(r"[A-Z]{2,}", re.sub(r"^[\d\s-]+(N|S|E|W)?\.?\s", "", m.group(1) + " ")):
        s = m.group(1).strip(" ,.")  # the city, not the street
    u = unit(s)
    m = re.match(r"^(.*\b" + CH_SFX + r")\.?\s+([0-9]{1,4}[A-Z]?|[A-Z])$", s)  # "COCKRELL HILL RD 201"
    if m and not u:
        s, u = m.group(1), m.group(2)
    s = re.sub(r"\bCOCKRELL HILL(?=$|\s*,|\s*#|\s(?:STE|SUITE|UNIT|APT|BLDG)\b)", "COCKRELL HILL RD", s)  # the street is Cockrell Hill Rd
    s = s.split(",")[0]
    s = re.sub(r"\s*(?:#|\b(?:STE|SUITE|UNIT|APT|BLDG)\b).*$", "", s).strip(" .")
    m = re.match(r"^(\d+)\s+(.+)$", s)
    if m and CH_ALIAS is not None:  # house number + core street name -> the one DCAD street that has it
        full = CH_ALIAS.get((m.group(1), ch_core(m.group(2))))
        if full and len(full) == 1:
            s = m.group(1) + " " + next(iter(full))
    return std(s, ("COCKRELL HILL",) if s.count("COCKRELL HILL") > 1 else ()), u


def ch_core(street):
    """Street name without direction, suffix, punctuation or spaces: 'W. Jefferson Blvd' -> 'JEFFERSON'."""
    t = re.sub(r"[^A-Z0-9 ]", " ", street.upper()).split()
    if t and t[0] in ("N", "S", "E", "W"):
        t = t[1:]
    if len(t) > 1 and t[-1] in __import__("addr_std").SUFFIX:
        t = t[:-1]
    return "".join(t)


CH_ALIAS = None


if "cockrell-hill" in only:
    n0 = len(rows)
    CH_ALIAS = collections.defaultdict(set)
    for num, st in duckdb.sql(f"""select trim(i.STREET_NUM), trim(i.FULL_STREET_NAME) from '{WD}/work/dcad/info_2026cur.parquet' i
            join '{WD}/work/dcad/val_2026cur.parquet' v using(ACCOUNT_NUM) where v.CITY_JURIS_DESC='COCKRELL HILL'
            and i.DIVISION_CD<>'BPP'""").fetchall():
        if num and st:
            CH_ALIAS[(num.lstrip("0"), ch_core(st))].add(st)
    w = json.load(open(f"{CAP}/cockrell-hill/bundles/cockrell_hill_iworq_full.json"))
    seen = set()
    for pg in w["pages"]:
        req = {"method": "GET", "url": w["source"], "multiValueQueryString": {
            "searchField": [w["searchField"]], "search": [pg["search"]], "page": [str(pg["page"])]}}
        for r in pg["rows"]:
            pn = r["Permit #"]
            if pn in seen:
                continue
            seen.add(pn)
            raw = r.get("Project Address")
            addr, un = ch_addr(raw)
            ptype = None if r.get("Permit Type") in (None, "", "—") else r["Permit Type"]
            st = None if r.get("Status") in (None, "", "—") else re.sub(r"^\d+:\s*", "", r["Status"])
            d = r.get("Date")
            add(jur="cockrell-hill", case_id=r.get("_view") or pn, permit_number=pn, permit_type=ptype, status=st,
                issue_date=datetime.datetime.strptime(d, "%m/%d/%Y").strftime("%Y-%m-%d") if d and d[-4:] >= "1950" else None,
                address=addr, unit=un, raw_address=raw, city="COCKRELL HILL",
                exclude="non_property_case_type" if ptype and (CH_EXCLUDE.search(ptype) or NON_PROPERTY.search(ptype)) else None,
                req=req)
    print("cockrell-hill rows", len(rows) - n0, flush=True)

# ---------------------------------------------------------------- write normalized
with open(f"{OUT}/normalized.jsonl", "w") as f:
    for r in rows:
        r = dict(r); r["req"] = json.dumps(r["req"], sort_keys=True)
        f.write(json.dumps(r) + "\n")
JUR_CITY = {**{k: v[1] for k, v in ENERGOV.items()}, **MYGOV, "carrollton": ["CARROLLTON"],
            "glenn-heights": ["GLENN HEIGHTS"], "dallas": ["DALLAS"], "richardson": ["RICHARDSON"], "sachse": ["SACHSE"],
            "irving": ["IRVING"], "sunnyvale": ["SUNNYVALE"], "grapevine": ["GRAPEVINE"],
            "highland-park": ["HIGHLAND PARK"], "balch-springs": ["BALCH SPRINGS"], "cockrell-hill": ["COCKRELL HILL"], "lewisville": ["LEWISVILLE"]}

c = duckdb.connect()
c.sql("SET threads=2"); c.sql("SET memory_limit='3GB'")  # 18 GB laptop shared with other sessions
c.create_function("std", lambda s: std(s), return_type="VARCHAR")
c.create_function("nosfx", lambda s: re.sub(r"\s(" + "|".join(sorted(set(__import__('addr_std').SUFFIX.values()))) + r")(\s(N|S|E|W|NE|NW|SE|SW))?$", r"\2", s) if s else None,
                  return_type="VARCHAR")
c.sql(f"""create table situs as select i.ACCOUNT_NUM acct, std(trim(STREET_NUM)||' '||trim(FULL_STREET_NAME)) addr,
   nullif(ltrim(trim(coalesce(UNIT_ID,'')),'0'),'') unit, v.CITY_JURIS_DESC juris
   from '{WD}/work/dcad/info_2026cur.parquet' i join '{WD}/work/dcad/val_2026cur.parquet' v using(ACCOUNT_NUM)
   where i.DIVISION_CD<>'BPP' and i.ACCOUNT_NUM in (select request_identifier from read_parquet('{CT}/property/*.parquet'))""")
c.sql("alter table situs add column addr_ns varchar; update situs set addr_ns = nosfx(addr)")
c.sql("create table jc as select unnest(?) jur, unnest(?) juris", params=[
    [j for j, cs in JUR_CITY.items() for _ in cs], [x for cs in JUR_CITY.values() for x in cs]])
c.sql(f"""create table p as select * from read_json('{OUT}/normalized.jsonl', format='newline_delimited', columns={{jur:'VARCHAR',
   case_id:'VARCHAR',permit_number:'VARCHAR',permit_type:'VARCHAR',work_class:'VARCHAR',status:'VARCHAR',issue_date:'VARCHAR',
   apply_date:'VARCHAR',final_date:'VARCHAR',description:'VARCHAR',address:'VARCHAR',unit:'VARCHAR',raw_address:'VARCHAR',
   city:'VARCHAR',acct_hint:'VARCHAR',exclude:'VARCHAR',req:'VARCHAR'}})""")
c.sql("alter table p add column addr_ns varchar; update p set addr_ns = nosfx(address)")
# candidate counts per key within the jurisdiction's DCAD cities
c.sql("""create table k_unit as select jc.jur, addr, unit, count(distinct acct) n, any_value(acct) acct from situs join jc using(juris) where unit is not null group by all""")
c.sql("""create table k_addr as select jc.jur, addr, count(distinct acct) n, any_value(acct) acct from situs join jc using(juris) group by all""")
c.sql("""create table k_ns as select jc.jur, addr_ns, count(distinct acct) n, any_value(acct) acct from situs join jc using(juris) group by all""")
c.sql("create table hint_ok as select acct, addr hint_addr, juris hint_juris from situs")
c.sql("""create table linked0 as select p.*,
   h.acct is not null hint_known, (h.hint_addr = p.address) hint_addr_agree,
   ku.n un, ku.acct uacct, ka.n an, ka.acct aacct, kn.n nn, kn.acct nacct
   from p left join hint_ok h on h.acct = p.acct_hint
   left join k_unit ku on ku.jur=p.jur and ku.addr=p.address and ku.unit=p.unit
   left join k_addr ka on ka.jur=p.jur and ka.addr=p.address
   left join k_ns kn on kn.jur=p.jur and kn.addr_ns=p.addr_ns""")
c.sql("""create table linked1 as select *,
  case when exclude is not null then null
       when hint_known and (hint_addr_agree or address is null or coalesce(an,0)=0 or (an=1 and aacct=acct_hint) or (un=1 and uacct=acct_hint)) then acct_hint
       when hint_known then null
       when un=1 then uacct when coalesce(un,0)=0 and an=1 then aacct
       when coalesce(un,0)=0 and coalesce(an,0)=0 and nn=1 then nacct end acct,
  case when exclude is not null then exclude
       when hint_known and (hint_addr_agree or address is null or coalesce(an,0)=0 or (an=1 and aacct=acct_hint) or (un=1 and uacct=acct_hint)) then 'dcad_account'
       when hint_known then 'parcel_address_conflict'
       when un=1 then 'exact_unique_situs_unit' when coalesce(un,0)=0 and an=1 then 'exact_unique_situs_std'
       when coalesce(un,0)=0 and coalesce(an,0)=0 and nn=1 then 'exact_unique_situs_nosuffix'
       when acct_hint is not null and not hint_known and coalesce(an,0)=0 then 'parcel_not_in_dcad'
       when address is null then 'no_address'
       when coalesce(un,an,nn,0)>1 then 'ambiguous_situs' else 'no_situs_match' end link_basis
  from linked0""")
# dedupe against published permits of the same jurisdiction family
c.sql(f"""create table pub as select permit_number, split_part(json_extract_string(source_http_request,'$.url'),'/',3) host,
   pi.property_cid from read_parquet('{PIT}/property_improvement/*.parquet') pi
   join read_parquet('{PIT}/property_has_property_improvement/*.parquet') r on r.to_cid=pi.cid""")
c.sql(f"create table pubacct as select r.property_cid, p.request_identifier acct from read_parquet('{CT}/property/*.parquet') p join (select distinct property_cid from pub) r using(property_cid)")
FAMILY = {"farmers-branch": "farmersbranchtxprod.ogopendata.com", "grand-prairie": "ravingfans.gptx.org", "dallas": "www.dallasopendata.com",
          "irving": "services3.arcgis.com"}
c.sql("create table fam as select unnest(?) jur, unnest(?) host", params=[list(FAMILY), list(FAMILY.values())])
# GP legacy numbers are YY-NNNNNNNN; EnerGov migrated cases are PFX-YYYY-NNNNN-x-x-x / YYYY-NNNNN
c.sql(f"""create table pubday as select a.acct, pi.permit_issue_date d from read_parquet('{PIT}/property_improvement/*.parquet') pi
   join read_parquet('{PIT}/property_has_property_improvement/*.parquet') r on r.to_cid=pi.cid join pubacct a on a.property_cid=r.property_cid
   where pi.source_http_request like '%ravingfans.gptx.org%' and pi.permit_issue_date is not null group by all""")
c.sql("""create table pubkey as select f.jur, pub.permit_number, a.acct,
   case when f.jur='grand-prairie' then substr(pub.permit_number,1,2)||'-'||cast(try_cast(split_part(pub.permit_number,'-',2) as int) as varchar) end gpkey
   from pub join fam f using(host) left join pubacct a using(property_cid)""")
c.sql("""create table linked as select l.*,
   case when exists (select 1 from pubkey k where k.jur=l.jur and k.permit_number=l.permit_number) then 'already_published_same_number'
        when l.jur='grand-prairie' and l.acct is not null and exists (select 1 from pubkey k where k.jur='grand-prairie' and k.acct=l.acct and k.gpkey =
             substr(regexp_extract(l.permit_number,'(\\d{4})-(\\d+)',1),3,2)||'-'||cast(try_cast(regexp_extract(l.permit_number,'(\\d{4})-(\\d+)',2) as int) as varchar))
           then 'already_published_legacy_number'
        when l.jur='grand-prairie' and l.acct is not null and exists (select 1 from pubday k where k.acct=l.acct and k.d=l.issue_date)
           then 'already_published_legacy_same_day' end dup
   from linked1 l""")
# within-wave duplicates: same jurisdiction + source case id (MyGov projects repeat across location ids)
c.sql("""create or replace table linked as select * exclude(rn) from (select *, row_number() over (partition by jur, case_id order by case when acct is null then 1 else 0 end, case_id) rn from linked)
   where rn=1 or permit_number is null""")
c.sql(f"copy linked to '{OUT}/linked.parquet'")
summary = c.sql("""select jur, count(*) captured, count(*) filter (where exclude is not null) excluded,
   count(*) filter (where dup is not null) dup_published,
   count(*) filter (where acct is not null and dup is null) linked, count(distinct acct) filter (where dup is null) properties,
   count(*) filter (where link_basis='dcad_account' and dup is null) by_account,
   count(*) filter (where link_basis like 'exact_unique%' and dup is null) by_situs,
   count(*) filter (where link_basis='parcel_address_conflict') conflict,
   count(*) filter (where link_basis='ambiguous_situs') ambiguous,
   count(*) filter (where link_basis in ('no_situs_match','no_address','parcel_not_in_dcad')) unmatched
   from linked group by 1 order by 1""")
print(summary)
cols = [d[0] for d in summary.description]
json.dump([dict(zip(cols, r)) for r in summary.fetchall()], open(f"{OUT}/link_summary.json", "w"), indent=1)
