"""Build the v4 Property Improvement group inputs (v3 + McKinney EnerGov list harvested from a US machine): the published appraisal-district (CAD)
permits plus the linked city-portal permits, one ZIP per property (hash input layout).

- Properties already in the CAD group keep every published file unchanged; city permits
  are appended as property_improvement_<n>.json after the CAD ones.
- Properties only in the city data get the five Seed files (property, address, parcel,
  address_has_parcel, Seed root) copied byte-for-byte from the county group's chunk
  archives, so the property CID matches the county group.
- A city permit whose permit number already appears in that parcel's CAD permits is
  dropped (the published CAD record stays).
- Non-improvement records (garage sales, special events, certificates of occupancy, fire
  flow tests, health permits, after-hours inspection fees, sewer tap fees) are dropped.
- Only values the source states are mapped; unknown type/action/status stay null; no
  date is synthesized; dates after the run date are dropped. contractor_type stays null
  (no license record backs a contractor name).

Usage: python3 -I portals/build-pi-v4.py
Writes publish/property_improvement-v4/{inputs/<pid>.zip, build-stats.json}
"""
import collections, datetime, io, json, os, re, sys, tarfile, urllib.parse, zipfile, glob

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
LINKED = os.path.join(ROOT, "run", "data", "permits-portals", "linked.jsonl")
OUT = os.path.join(ROOT, "publish", "property_improvement-v4")
INP = os.path.join(OUT, "inputs")
PI_SCHEMA = "bafkreicyzywzwhmguojpi2otgrwsyi37le3u4lnavljbxu76cnrudxaxfu"
SEED = "bafkreibhurphpjdq33ysit57jtzmdldgngepsdbsw4vm7esawth2ezgaxu"
BASE_FILES = ["address.json", "parcel.json", "property.json", "relationship_address_has_parcel.json", f"{SEED}.json"]
TODAY = "2026-12-02"
FIXED_TIME = (2026, 12, 2, 0, 0, 0)
BULK = os.path.join(ROOT, "run", "data", "permits-bulk", "snapshot")
PLANO_LAYER = "https://maps.planogis.org/arcgiswad/rest/services/OpenData/BuildingInspectionPermits/FeatureServer/0"
ENERGOV = {"allen": "https://cityofallentx-energovweb.tylerhost.net/apps/selfservice",
           "prosper": "https://prospertx-energovweb.tylerhost.net/apps/selfservice",
           "princeton": "https://princetontx-energovweb.tylerhost.net/apps/selfservice",
           "mckinney": "https://egov.mckinneytexas.org/EnerGov_Prod/SelfService"}
MYGOV = {"celina", "melissa", "lavon", "roysecity", "josephine", "nevada"}

EXCLUDE = re.compile(r"garage sale|special event|block party|fire flow test|health permit|after hours|certificate of occupancy|"
                     r"occupancy permit|tap fee|food|solicit|peddl|alcohol|complaint tracking|daycare|day care|clean and show|"
                     r"special vehicle storage|health license|water meter request", re.I)
TYPES = [  # first match wins; None = deliberately unmapped
    (r"electrical and plumbing", None),
    (r"fire ?- ?sprinkler|fire sprinkler|fire suppression|fire alarm|\brfss\b|fire protection", "FireProtectionSystem"),
    (r"right of way|\brow\b", "RightOfWayPermit"),
    (r"demoli", "Demolition"),
    (r"roof", "Roofing"),
    (r"solar|\bpv\b", "Solar"),
    (r"fence", "Fencing"),
    (r"pool|\bspa\b", "PoolSpaInstallation"),
    (r"irrigation|lawn sprinkler", "LandscapeIrrigation"),
    (r"driveway|drive approach", "DrivewayPermit"),
    (r"\bsigns?\b|banner", None),
    (r"electric", "Electrical"),
    (r"plumb|water heater|sewer", "Plumbing"),
    (r"hvac|mechanical", "MechanicalHVAC"),
    (r"\bgas\b", "GasInstallation"),
    (r"window|door", "ExteriorOpeningsAndFinishes"),
    (r"mobile home|manufactured", "MobileHomeRV"),
    (r"new (residential|single family|home|one family)|residential new|single family\s+new construction|"
     r"sfr building permit new|townhome|new building permit|sfr - for rent", "ResidentialConstruction"),
    (r"new (commercial|shell)|commercial \(new|commercial\s+new construction|multi.family.*new|new.*multi.family", "CommercialConstruction"),
    (r"addition", "BuildingAddition"),
    (r"remodel|alteration|renovation|foundation|accessory|arbor|patio|pergola|shade structure|concrete|flatwork|"
     r"retaining|outdoor kitchen|fire ?place|shed|carport|building misc|repair", "GeneralBuilding"),
]
ACTIONS = [(r"demoli", "Remove"), (r"re-?roof|replacement", "Replacement"), (r"repair", "Repair"),
           (r"addition", "Addition"), (r"\bnew\b", "New"), (r"remodel|alteration|renovation", "Alteration")]
ENERGOV_STATUS = {
    "Completed": ["completed", "complete", "certificate of occupancy", "conditional final", "inspections complete"],
    "Permitted": ["permit issued", "issued", "approved", "incomplete inspections", "row active project", "restamp", "expiring",
                  "temporary certificate of occupancy", "temporary certificate"],
    "Planned": ["submitted", "submitted - online", "submitted online", "in review", "fees due", "fees paid", "requires resubmittal",
                "pending", "pending payment", "incomplete application", "application completed", "payment pending",
                "revisions necessary", "additional info needed", "submitted - internal", "to be issued", "under review"],
    "Cancelled": ["withdrawn", "void", "abandoned", "denied", "revoked", "revoke", "rejected", "cancelled"],
    "OnHold": ["hold", "on hold", "stop work order", "hold for resubmittal"],
}
ENERGOV_STATUS = {v: k for k, vs in ENERGOV_STATUS.items() for v in vs}


def improvement_type(text):
    for pat, t in TYPES:
        if re.search(pat, text, re.I):
            return t
    return None


def improvement_action(text):
    hits = {a for pat, a in ACTIONS if re.search(pat, text, re.I)}
    return hits.pop() if len(hits) == 1 else None


def day(v):
    """ISO date from a source value, or None. Never invents a date."""
    if not v:
        return None
    s = str(v).strip()
    m = re.match(r"^(\d{4})-(\d{2})-(\d{2})", s)
    if m:
        d = m.group(0)
    else:
        m = re.match(r"^(\d{2})/(\d{2})/(\d{2})$", s)  # Dallas 2018+ set: MM/DD/YY
        if not m:
            return None
        d = f"20{m.group(3)}-{m.group(1)}-{m.group(2)}"
    if d.startswith("0000") or d > TODAY or d < "1900-01-01":
        return None
    try:
        datetime.date.fromisoformat(d)
    except ValueError:
        return None
    return d


def mygov_status(st, title):
    st = (st or "").lower()
    if st == "complete":
        return "Completed"
    if st == "active":
        return "Planned" if title == "In Review" else "Permitted"
    if st in ("cancel", "deny"):
        return "Cancelled"
    if st in ("hold", "suspend"):
        return "OnHold"
    if st in ("request", "incomplete"):
        return "Planned"
    return None  # expired, other, blank


def map_city(r):
    """-> (record or None, reason)"""
    c, x = r["city"], r["raw"]
    rec = {"application_received_date": None, "permit_issue_date": None, "final_inspection_date": None, "permit_close_date": None}
    if c in ENERGOV:
        text = f"{x.get('CaseType') or ''} {x.get('CaseWorkclass') or ''}"
        req = {"method": "POST", "url": f"{ENERGOV[c]}/api/energov/search/search",
               "headers": {"content-type": "application/json"},
               "json": {"Keyword": x.get("CaseNumber"), "ExactMatch": True, "SearchModule": 1, "FilterModule": 2, "PageNumber": 1, "PageSize": 10}}
        status = ENERGOV_STATUS.get((x.get("CaseStatus") or "").strip().lower())
        rec.update(application_received_date=day(x.get("ApplyDate")), permit_issue_date=day(x.get("IssueDate")),
                   final_inspection_date=day(x.get("FinalDate")))
        num = x.get("CaseNumber")
    elif c in MYGOV:
        text = x.get("title") or ""
        req = {"method": "POST", "url": "https://public.mygov.us/oac/home/getLocationModuleProjects",
               "headers": {"content-type": "application/x-www-form-urlencoded"},
               "body": urllib.parse.urlencode({"module": "pi", "location_id": x["location_id"]})}
        status = mygov_status(x.get("status"), x.get("status_title"))
        rec.update(application_received_date=day(x.get("date_created")),
                   permit_close_date=day(x.get("date_completed")) if (x.get("status") or "").lower() == "complete" else None)
        num = x.get("code_id")
    elif c == "frisco":
        num = x.get("PERMIT NO")
        prefix = re.match(r"^[A-Z]*", num or "").group(0)
        text = {"ROOF": "roof", "ROW": "right of way"}.get(prefix, "")
        req = {"method": "POST", "url": "https://etrakit.friscotexas.gov/etrakit/Search/permit.aspx",
               "headers": {"content-type": "application/x-www-form-urlencoded"},
               "body": urllib.parse.urlencode({"ctl00$cplMain$ddSearchBy": "Permit_Main.PERMIT_NO", "ctl00$cplMain$ddSearchOper": "EQUALS",
                                               "ctl00$cplMain$txtSearchString": num or ""})}
        status = None
    elif c == "dallas":
        text = x.get("permit_type") or ""
        req = {"method": "GET", "url": f"https://www.dallasopendata.com/resource/{x['dataset']}.json",
               "multiValueQueryString": {"permit_number": [x.get("permit_number")]}}
        status = "Permitted"  # the dataset lists issued permits
        rec.update(permit_issue_date=day(x.get("issued_date")))
        num = x.get("permit_number")
    elif c == "weston":
        text = x.get("Permit Type") or ""
        req = {"method": "GET", "url": "https://www.civicgov4.com/tx_weston/portal/index.php",
               "multiValueQueryString": {"r": ["permits/view"], "id": [str(x["portal_id"])]}}
        status = {"Closed": "Completed", "Approved": "Permitted", "Void": "Cancelled", "Pending": "Planned",
                  "Portal Submitted": "Planned"}.get(x.get("Status"))
        rec.update(application_received_date=day(x.get("File Date")), permit_issue_date=day(x.get("Issued Date")))
        num = x.get("Permit #") or x.get("Application #")
    elif c == "plano":
        text = x.get("improvement_type") or ""
        oid = x["sourceRecordId"].removeprefix("oid-")
        req = {"method": "GET", "url": f"{PLANO_LAYER}/query",
               "multiValueQueryString": {"where": [f"OBJECTID={oid}"], "outFields": ["*"], "f": ["json"]}}
        st = (x.get("improvement_status") or "").upper()
        fin = day(x.get("final_inspection_date"))
        status = ("Completed" if st in ("FINALED", "CERTIFICATE ISSUED") or (st == "CLOSED" and fin) else
                  "Permitted" if st in ("ISSUED", "APPROVED") else
                  "Planned" if st in ("PENDING PAYMENT", "UNDER REVIEW", "RECEIVED", "PENDING ADDN INFO", "IN PLAN CHECK", "ONLINE") else
                  "OnHold" if st == "STOP WORK" else None)
        rec.update(application_received_date=day(x.get("application_received_date")), permit_issue_date=day(x.get("permit_issue_date")),
                   final_inspection_date=fin)
        num = x.get("permit_number")
    elif c == "mckinney-archive":
        text = x.get("improvement_type") or ""
        u = urllib.parse.urlsplit(x["sourceUrl"])  # Internet Archive capture of the city's own report
        req = {"method": "GET", "url": urllib.parse.urlunsplit((u.scheme, u.netloc, u.path, "", ""))}
        if u.query:
            req["multiValueQueryString"] = {k: [v] for k, v in urllib.parse.parse_qsl(u.query, keep_blank_values=True)}
        status = "Permitted"  # the report lists approved (issued) building permits
        rec.update(permit_issue_date=day(x.get("permit_issue_date")))
        num = x.get("permit_number")
    else:
        return None, "unknown_city"
    if EXCLUDE.search(text):
        return None, "not_an_improvement"
    prefix = "mckinney" if c == "mckinney-archive" else c  # archive ids keep their v3 form
    rec = {"source_http_request": req, "request_identifier": f"{prefix}:{r['source_key']}",
           "permit_number": str(num).strip() if num else None, **rec,
           "improvement_type": improvement_type(text), "improvement_action": improvement_action(text),
           "improvement_status": status, "completion_date": None, "contractor_type": None}
    return {k: v for k, v in rec.items() if v is not None or k in ("improvement_type", "improvement_status", "completion_date",
                                                                   "contractor_type", "permit_number", "improvement_action")}, "ok"


def pnorm(s):
    return re.sub(r"\s+", "", str(s or "")).upper()


stats = collections.Counter()
city = collections.defaultdict(list)
seen_req = set()
RELINK = os.path.join(ROOT, "run", "data", "permits-bulk", "snapshot-relink")
RELINKED = {"princeton", "prosper"}  # re-linked with the kit's measured parcel/address rules (see PROBE-NOTES)


def relinked_lines():
    raw = {}
    for c in RELINKED:
        for line in open(os.path.join(os.path.dirname(LINKED), c, "permits.jsonl")):
            x = json.loads(line)
            raw[x["CaseId"]] = (c, x)
    for f in sorted(glob.glob(os.path.join(RELINK, "*", "linked-permits.jsonl"))):
        for line in open(f):
            p = json.loads(line)
            c, x = raw[p["sourceRecordId"]]
            yield {"city": c, "pid": p["parcel_identifier"], "source_key": p["sourceRecordId"], "raw": x,
                   "method": "kit_" + p["sourcePayload"]["link"]["rule"]}


def all_linked():
    for line in open(LINKED):
        r = json.loads(line)
        if r["city"] in RELINKED:
            stats["city_replaced_by_relink"] += 1
            continue
        yield r
    yield from relinked_lines()


for r in all_linked():
    rec, why = map_city(r)
    stats[f"city_{why}"] += 1
    if rec is None:
        continue
    if rec["request_identifier"] in seen_req:
        stats["city_duplicate_request_identifier"] += 1
        continue
    seen_req.add(rec["request_identifier"])
    city[r["pid"]].append((r["city"], rec))
# McKinney archived commercial reports are dropped when the EnerGov list holds the same permit number
import gzip
MCK_ENERGOV_NUMS = {pnorm(json.loads(l).get("CaseNumber")) for l in
                    gzip.open(os.path.join(os.path.dirname(LINKED), "mckinney", "permits.jsonl.gz"), "rt")}
for c, d in (("plano", "plano"), ("mckinney-archive", "mckinney")):
    for line in open(os.path.join(BULK, d, "linked-permits.jsonl")):
        x = json.loads(line)
        if c == "mckinney-archive" and pnorm(x.get("permit_number")) in MCK_ENERGOV_NUMS:
            stats["bulk_mckinney_archive_dropped_in_energov"] += 1
            continue
        r = {"city": c, "pid": x["parcel_identifier"], "source_key": x["sourceRecordId"], "raw": x}
        rec, why = map_city(r)
        stats[f"bulk_{c}_{why}"] += 1
        if rec is None:
            continue
        if rec["request_identifier"] in seen_req:
            stats["city_duplicate_request_identifier"] += 1
            continue
        seen_req.add(rec["request_identifier"])
        city[r["pid"]].append((c, rec))
os.makedirs(INP, exist_ok=True)


def write_zip(pid, files):
    target = os.path.join(INP, f"{pid}.zip")
    tmp = target + ".tmp"
    with zipfile.ZipFile(tmp, "w", zipfile.ZIP_DEFLATED, compresslevel=6) as z:
        for name in sorted(files):
            info = zipfile.ZipInfo(name, FIXED_TIME); info.compress_type = zipfile.ZIP_DEFLATED
            z.writestr(info, files[name])
    os.replace(tmp, target)


def dump(o):
    return (json.dumps(o, indent=2, ensure_ascii=False) + "\n").encode()


def finish(pid, files, cad_count):
    """files: existing per-property files (bytes). Append city permits, rebuild the PI root."""
    cad_nums = set()
    for i in range(1, cad_count + 1):
        cad_nums.add(pnorm(json.loads(files[f"property_improvement_{i}.json"]).get("permit_number")))
    n = cad_count
    rels = [{"/": f"./relationship_property_has_property_improvement_{i}.json"} for i in range(1, cad_count + 1)]
    for c, rec in sorted(city.get(pid, []), key=lambda t: t[1]["request_identifier"]):
        if rec.get("permit_number") and pnorm(rec["permit_number"]) in cad_nums:
            stats["city_dropped_same_permit_as_cad"] += 1
            continue
        n += 1
        files[f"property_improvement_{n}.json"] = dump(rec)
        files[f"relationship_property_has_property_improvement_{n}.json"] = dump(
            {"from": {"/": "./property.json"}, "to": {"/": f"./property_improvement_{n}.json"}})
        rels.append({"/": f"./relationship_property_has_property_improvement_{n}.json"})
        stats[f"written_{c}"] += 1
        stats["city_written"] += 1
    if n == 0:
        stats["properties_skipped_no_permits_left"] += 1
        return
    files[f"{PI_SCHEMA}.json"] = dump({"label": "Property Improvement", "relationships": {"property_has_property_improvement": rels}})
    write_zip(pid, files)
    stats["properties_written"] += 1
    stats["cad_permits_kept"] += cad_count


def stream(archive):
    """yield (pid, {name: bytes}) for each out/<pid>/ in a chunk archive"""
    pid, files = None, {}
    with tarfile.open(archive, "r|gz") as t:
        for m in t:
            if not m.isfile():
                continue
            p = m.name.lstrip("./").split("/")
            if len(p) != 3 or p[0] != "out" or not p[2].endswith(".json") or p[2].startswith("._"):
                continue
            if p[1] != pid:
                if pid is not None:
                    yield pid, files
                pid, files = p[1], {}
            files[p[2]] = t.extractfile(m).read()
    if pid is not None:
        yield pid, files


# 1) properties already in the CAD group
cad_pids = set()
for arc in sorted(glob.glob(os.path.join(ROOT, "run", "archive", "permit-chunk-0*.tar.gz"))):
    for pid, files in stream(arc):
        cad_pids.add(pid)
        k = 0
        while f"property_improvement_{k + 1}.json" in files:
            k += 1
        finish(pid, files, k)
    print(json.dumps({"archive": os.path.basename(arc), "properties_written": stats["properties_written"]}), flush=True)

# 2) properties only in the city data: Seed files from the county group's archives
need = set(city) - cad_pids
stats["city_only_properties"] = len(need)
for arc in sorted(glob.glob(os.path.join(ROOT, "run", "archive", "chunk-0*.tar.gz"))):
    if not need:
        break
    for pid, files in stream(arc):
        if pid in need:
            missing = [f for f in BASE_FILES if f not in files]
            if missing:
                stats["city_only_missing_seed_files"] += 1
                need.discard(pid)
                continue
            finish(pid, {f: files[f] for f in BASE_FILES}, 0)
            need.discard(pid)
    print(json.dumps({"archive": os.path.basename(arc), "properties_written": stats["properties_written"], "city_only_left": len(need)}), flush=True)
stats["city_only_not_found_in_county_group"] = len(need)
json.dump({"built_at": datetime.datetime.now(datetime.timezone.utc).isoformat(), "stats": dict(sorted(stats.items())),
           "not_found_sample": sorted(need)[:20]}, open(os.path.join(OUT, "build-stats.json"), "w"), indent=1)
print(json.dumps(dict(sorted(stats.items())), indent=1))
