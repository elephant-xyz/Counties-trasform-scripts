#!/usr/bin/env python3
"""Henderson / North Las Vegas (Tyler EnerGov) permits -> one <apn>.zip per parcel, every permit on the parcel,
anchored on the County-group property (Som's Clark County group record, copied unchanged minus null optional keys)
via property_has_property_improvement. Same layout as scripts/clark-lv-transform-v3.mjs.
Input: compact scan from clark-energov-scan.py (one permitdetail exchange per case, latest phase wins).
Parcel link: only the issuer-printed MainParcelNumber, exact 11 digits, present in the County property set.
source_http_request: the recorded POST exactly (url, method, headers incl. tenant headers, body string).
No contractors (EnerGov contacts need a login; no NSCB lookup). Only printed fields are mapped.
usage: clark-energov-multi.py <city> <scan.ndjson> <out_dir> <summary.json> [--limit N]"""
import json, os, re, sys, zipfile, collections
from datetime import datetime
from zoneinfo import ZoneInfo
city, scan, out, summ = sys.argv[1:5]
LIMIT = int(sys.argv[sys.argv.index("--limit") + 1]) if "--limit" in sys.argv else None
T = os.path.expanduser("~/oracle-runtime/data/transforms/clark/full-20261128-permits")
PI = "bafkreicyzywzwhmguojpi2otgrwsyi37le3u4lnavljbxu76cnrudxaxfu"
SEED = "bafkreibhurphpjdq33ysit57jtzmdldgngepsdbsw4vm7esawth2ezgaxu"
REQ = {"source_http_request", "request_identifier", "parcel_identifier", "property_legal_description_text", "property_type"}
PT = ZoneInfo("America/Los_Angeles")
J = lambda o: json.dumps(o, separators=(",", ":"))

def day(s):
    if not s: return None
    try: return datetime.fromisoformat(s.replace("Z", "+00:00")).astimezone(PT).date().isoformat() if s.endswith("Z") else s[:10]
    except Exception: return None

STATUS = {  # issuer status -> lexicon improvement_status
    "Issued": "Permitted", "Active - Issued": "Permitted", "Approved": "Planned",
    "Complete": "Completed", "Done": "Completed", "C of O Issued": "Completed",
    "Expired": "Cancelled", "Cancelled": "Cancelled", "Void": "Cancelled", "Denied": "Cancelled", "Plan Approval Expired": "Cancelled",
    "Submitted": "Planned", "Submitted - Online": "Planned", "In Review": "Planned", "Requires Resubmit": "Planned", "Invoiced": "Planned",
    "Pending": "Planned", "Pending - Applied Online": "Planned", "Incomplete Submittal": "Planned", "Awaiting Application": "Planned", "Awaiting Final Review": "Planned",
    "Stop Work Order": "OnHold", "Hold": "OnHold",
    "Inspections": "InProgress", "Awaiting Report/Inspection": "InProgress", "Partially Constructed": "InProgress",
}
TYPE_RULES = [  # (regex on "PermitType | WorkClassName", lexicon improvement_type); first match wins
    (r"code modification|alternate method|certificate of occ|permit extension|request\b", "AdministrativeApproval"),
    (r"traffic control|traffic construction|traffic striping|street construction|right of way|\brow\b|offsite|small cell|cell tower|punchlist|capital improvement", "RightOfWayPermit"),
    (r"dry utility|wet utility|water/sewer service|irrigation meter|\(usiz\)|\(pirr\)", "UtilitiesConnection"),
    (r"pool|spa\b", "PoolSpaInstallation"),
    (r"photovoltaic|solar", "Solar"),
    (r"sprinkler|hydrant|fire alarm|fire protection|suppression|kitchen hood|fire system|fire access|fire construction|misc fire protection|flow test", "FireProtectionSystem"),
    (r"gas (meter )?test|gas test", "GasInstallation"),
    (r"electric|panel|power pole|meter tag|meter panel", "Electrical"),
    (r"plumbing|water heater|water softener|lateral repair|backflow", "Plumbing"),
    (r"mechanical|hvac|appliance", "MechanicalHVAC"),
    (r"roof", "Roofing"),
    (r"fence|wall|retaining|post hole", "Fencing"),
    (r"demo", "Demolition"),
    (r"grading|stockpile|site development", "SiteDevelopment"),
    (r"landscape|irrigation", "LandscapeIrrigation"),
    (r"patio enclosure|screen", "ScreenEnclosure"),
    (r"awning|shutter", "ShutterAwning"),
    (r"trailer|mobile home|house set up", "MobileHomeRV"),
    (r"addition", "BuildingAddition"),
    (r"single family|residential|residence|townhouse|duplex|condo|apartment|multi.?family|custom home|guest house|tracts|model", "ResidentialConstruction"),
    (r"commercial|tenant improvement|hotel|retail|office|public|church|city facility|shell", "CommercialConstruction"),
    (r"building|bldg|misc|accessory|foundation|garage|carport|patio|deck|sign|trash enclosure|structure", "GeneralBuilding"),
]
TYPE_RULES = [(re.compile(p, re.I), t) for p, t in TYPE_RULES]
def itype(r):
    s = f"{r.get('PermitType') or ''} | {r.get('WorkClassName') or ''}"
    for rx, t in TYPE_RULES:
        if rx.search(s): return t
    return None
def iaction(wc):
    w = (wc or "").strip().lower()
    if not w: return None
    if re.search(r"\bdemo", w): return "Remove"
    if re.search(r"addition", w): return "Addition"
    if re.search(r"replace", w): return "Replacement"
    if re.search(r"repair|retrofit", w): return "Repair"
    if re.search(r"alteration|remodel|tenant improvement|improvement", w): return "Alteration"
    if re.search(r"(^|[^a-z])new([^a-z]|$)", w): return "New"
    return None
def skip_reason(r):
    t = f"{r.get('PermitType') or ''} {r.get('WorkClassName') or ''}"
    if re.search(r"do not use|dont use", t, re.I): return "issuer_marked_do_not_use"
    if (r.get("PermitStatus") or "") == "Template": return "issuer_template_record"
    return None
def request(x):
    # Lexicon form of the recorded POST: JSON body -> `json` (parsed, exact), content-type -> its media type
    # ("application/json;charset=utf-8" -> "application/json"; the enum has no parameters). Tenant headers kept as
    # recorded: the API returns "Cannot find tenant information" without them (lexicon header PR pending).
    q = x["request"]; o = {"method": q["method"], "url": q["url"]}
    h = dict(q.get("headers") or {})
    ct = next((k for k in h if k.lower() == "content-type"), None)
    if ct: v = h.pop(ct); h = {"content-type": v.split(";")[0].strip(), **h}
    if h: o["headers"] = h
    if q.get("body") is not None:
        if h.get("content-type") == "application/json": o["json"] = json.loads(q["body"])
        else: o["body"] = q["body"]
    return o
def addr(s):
    s = re.sub(r"\s*\r?\n\s*", ", ", (s or "").strip()); s = re.sub(r"\s+", " ", s); s = re.sub(r"(\d{5})-$", r"\1", s)
    return s or None

_somseed = None
def somseed(apn):
    global _somseed
    if _somseed is None:
        _somseed = {}
        for line in open(f"{T}/som-county-property/seed.ndjson"):
            _somseed[line[8:19]] = line
    l = _somseed.get(apn); return json.loads(l) if l else None
st = collections.Counter(); unmapped = collections.Counter()
props = {}
for line in open(f"{T}/som-county-property/property.ndjson"):
    i = line.index('"parcel_identifier":"') + 21; props[line[i:i + 11]] = line
by = collections.defaultdict(list)
for line in open(scan):
    x = json.loads(line); r = x["r"]; st["cases"] += 1
    sr = skip_reason(r)
    if sr: st[f"skipped_{sr}"] += 1; continue
    p = (r.get("MainParcelNumber") or "").strip()
    if not (len(p) == 11 and p.isdigit()): st["skipped_no_printed_11digit_apn"] += 1; continue
    if p not in props: st["skipped_apn_not_in_county_property"] += 1; continue
    by[p].append(x)
os.makedirs(out, exist_ok=True)
apns = sorted(by)[:LIMIT] if LIMIT else sorted(by)
for apn in apns:
    xs = sorted(by[apn], key=lambda x: (x["r"].get("IssueDate") or x["r"].get("ApplyDate") or "", x["case_id"]))
    seedx = next((x for x in reversed(xs) if addr(x["r"].get("MainAddress"))), None)
    if seedx:
        rq = request(seedx); rid = seedx["case_id"]; a = addr(seedx["r"]["MainAddress"])
    if not seedx:  # no permit prints an address: use the County group's own parcel + address records (copied unchanged)
        sd = somseed(apn)
        if not sd: st["parcels_skipped_no_printed_address"] += 1; st["permits_on_skipped_parcels"] += len(xs); continue
        st["parcels_county_seed"] += 1
        files = {"parcel.json": sd["parcel"], "address.json": sd["address"],
                 "address_has_parcel.json": {"from": {"/": "./address.json"}, "to": {"/": "./parcel.json"}},
                 f"{SEED}.json": {"label": "Seed", "relationships": {"address_has_parcel": {"/": "./address_has_parcel.json"}}}}
    else: files = {
        "parcel.json": {"source_http_request": rq, "request_identifier": rid, "parcel_identifier": apn},
        "property_seed.json": {"source_http_request": rq, "request_identifier": rid, "parcel_id": apn},
        "address.json": {"source_http_request": rq, "request_identifier": rid, "unnormalized_address": a, "longitude": None, "latitude": None},
        "unnormalized_address.json": {"source_http_request": rq, "request_identifier": rid, "full_address": a, "county_jurisdiction": "Clark"},
        "address_has_parcel.json": {"from": {"/": "./address.json"}, "to": {"/": "./parcel.json"}},
        f"{SEED}.json": {"label": "Seed", "relationships": {"address_has_parcel": {"/": "./address_has_parcel.json"}}},
    }
    pr = {k: v for k, v in json.loads(props[apn]).items() if v is not None or k in REQ}
    files["property.json"] = pr
    has, seen, n = [], set(), 0
    for x in xs:
        r = x["r"]; t = itype(r)
        if t is None: unmapped[f"{r.get('PermitType')} | {r.get('WorkClassName')}"] += 1
        stt = STATUS.get(r.get("PermitStatus") or "")
        if stt is None and r.get("PermitStatus"): unmapped[f"status:{r.get('PermitStatus')}"] += 1
        rec = {"source_http_request": request(x), "request_identifier": x["case_id"], "permit_number": r.get("PermitNumber") or None,
               "improvement_type": t, "improvement_status": stt, "improvement_action": iaction(r.get("WorkClassName")),
               "application_received_date": day(r.get("ApplyDate")), "permit_issue_date": day(r.get("IssueDate")),
               "permit_close_date": day(r.get("FinalizeDate")), "completion_date": None, "contractor_type": None, "permit_required": True}
        b = J(rec)
        if b in seen: st["duplicate_records_dropped"] += 1; continue
        seen.add(b); n += 1
        files[f"property_improvement_{n}.json"] = rec
        files[f"relationship_property_property_improvement_{n}.json"] = {"from": {"/": "./property.json"}, "to": {"/": f"./property_improvement_{n}.json"}}
        has.append({"/": f"./relationship_property_property_improvement_{n}.json"})
    files[f"{PI}.json"] = {"label": "Property Improvement", "relationships": {"property_has_property_improvement": has}}
    dst = f"{out}/{apn}.zip"
    with zipfile.ZipFile(dst + ".tmp", "w", zipfile.ZIP_DEFLATED) as z:
        for k in sorted(files): z.writestr(zipfile.ZipInfo(k, (1980, 1, 1, 0, 0, 0)), J(files[k]), zipfile.ZIP_DEFLATED)
    os.replace(dst + ".tmp", dst)
    st["parcels"] += 1; st["permits"] += n
res = {"city": city, **st, "unmapped_top": unmapped.most_common(40), "builtAt": datetime.now(PT).isoformat()}
json.dump(res, open(summ, "w"), indent=1); print(json.dumps({k: v for k, v in res.items() if k != "unmapped_top"}))
print("unmapped:", unmapped.most_common(15))
