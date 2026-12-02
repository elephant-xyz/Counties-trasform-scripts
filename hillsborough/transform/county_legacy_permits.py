"""County legacy permits (old Building Permit Reports site) -> property_improvement records.

Input: saved permit pages raw/county_legacy/permit/<num>.html.gz (capture/county_legacy_pages.py); only numbers missing
from the HCPA copy, the County Accela export and the published permit group are fetched and converted.
Parcel link: the page's own parcel number (folio) mapped to the HCPA STRAP; when the page has no folio, the address
is matched to exactly one HCPA parcel (transform/address_match.py). Unlinked permits go to the unclear ledger, never
to a guessed parcel. Only parcels in the published County group are used.
Type: the permit-number prefix is the County's permit type (legend inferred from descriptions, below); mixed
prefixes fall back to description keywords; otherwise null. Pages with no description, no issue date
and no inspections (zoning, hearing and board cases) are left out. Status: FINAL/CMPL/COMPLETE or an approved final
inspection -> Completed; CLOSED/CLSD without a final inspection stay null (closed, completion not shown).
Writes full-v4/legacy_additions.ndjson ({strap, rid, record}), legacy_unclear.jsonl, legacy_summary.json.
Usage: county_legacy_permits.py <H> [list file, default raw/county_legacy/missing_permits.txt] [out dir, default full-v4]
"""
import collections, gzip, json, os, re, sys
import pyarrow.parquet as pq

H = os.path.abspath(sys.argv[1])
LIST = sys.argv[2] if len(sys.argv) > 2 else f"{H}/raw/county_legacy/missing_permits.txt"
OUT = os.path.join(H, sys.argv[3] if len(sys.argv) > 3 else "full-v4"); os.makedirs(OUT, exist_ok=True)
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from address_match import Index
from county_legacy_parse import parse

URL = "https://app.hillsboroughcounty.org/DevelopmentServices/PermitReports/Permit/{}/Inspections"
ix = Index(f"{H}/raw/situs/hcpa_situs.json.gz")
strap_of = {r["FOLIO"]: r["STRAP"] for r in json.load(gzip.open(f"{H}/raw/situs/hcpa_situs.json.gz", "rt"))}
county = set(pq.read_table(f"{H}/published/county_property.parquet", columns=["request_identifier"]).column(0).to_pylist())
published = set(r.split(":")[1].upper() for r in pq.read_table(f"{H}/published/pi_property_improvement.parquet",
                columns=["request_identifier"]).column(0).to_pylist() if r.startswith("HC:"))

R, C, RC, G = "ResidentialConstruction", "CommercialConstruction", "Roofing", "GeneralBuilding"
PREFIX = {  # prefix -> (type, action); None = mixed, decided by description
    **dict.fromkeys(["RFG", "ROF"], (RC, None)),
    **dict.fromkeys(["NME", "ME", "NMC"], ("MechanicalHVAC", None)),
    **dict.fromkeys(["SFR", "SF", "FSR", "FR", "RSF", "GFR", "SVA", "SFT", "FST", "MFT", "DUP", "FDP", "MFA", "MF", "FMF", "FCD"], (R, "New")),
    **dict.fromkeys(["NEL", "EL"], ("Electrical", None)),
    **dict.fromkeys(["NPL", "PL", "BFL"], ("Plumbing", None)),
    **dict.fromkeys(["GAS", "G"], ("GasInstallation", None)),
    **dict.fromkeys(["NPO", "PO", "CPO", "RPO"], ("PoolSpaInstallation", None)),
    **dict.fromkeys(["ALU", "PAL", "AL", "GLU"], ("ScreenEnclosure", None)),
    "RWD": ("ExteriorOpeningsAndFinishes", None),
    **dict.fromkeys(["NSG", "SG"], (C, None)),
    **dict.fromkeys(["NMH", "MH", "FMH", "PMH", "FM", "NHM", "FHM"], ("MobileHomeRV", None)),
    "FNC": ("Fencing", None),
    **dict.fromkeys(["PVS", "SPP"], ("Solar", None)),
    **dict.fromkeys(["DEM", "DE"], ("Demolition", "Remove")),
    **dict.fromkeys(["INR", "IR", "INF", "IF"], (G, "Alteration")),
    **dict.fromkeys(["SH", "SHP", "FSH", "FC", "CM", "NCG", "FCG"], (C, None)),
    **dict.fromkeys(["OSP", "OS", "DRV", "ROW"], ("SiteDevelopment", None)),
    **dict.fromkeys(["WW", "WWC"], ("UtilitiesConnection", None)),
    **dict.fromkeys(["AS", "FA"], ("FireProtectionSystem", None)),
}
DESC = [  # description keywords for mixed prefixes; first match wins
    (r"(?<!INT )(?<!INT/)(?<!INTERIOR )DEMO", "Demolition", "Remove"), (r"ROOF", RC, None),
    (r"HVAC|\bA/?C\b|AC CHANGE|HEAT PUMP|CHANGE ?OUT|\bTON\b|DUCT", "MechanicalHVAC", None),
    (r"SOLAR|\bPV\b", "Solar", None), (r"POOL ENCL|SCREEN|ALUM", "ScreenEnclosure", None),
    (r"POOL|\bSPA\b", "PoolSpaInstallation", None), (r"\bGAS\b", "GasInstallation", None),
    (r"ELECT|\bAMP\b|PANEL|WIRE|METER|GENERATOR|CIRCUIT|OUTLET", "Electrical", None),
    (r"PLUMB|WATER HEATER|REPIPE|BACKFLOW|SEWER", "Plumbing", None), (r"FENCE", "Fencing", None),
    (r"DOCK|SEAWALL|BOAT ?LIFT", "DockAndShore", None), (r"FIRE ALARM|SPRINKLER SYS|FIRE SPRINK", "FireProtectionSystem", None),
    (r"WINDOW|DOOR|SHUTTER|SIDING|SOFFIT|SLIDER", "ExteriorOpeningsAndFinishes", None),
    (r"MOBILE HOME|\bMH\b|MODULAR", "MobileHomeRV", None), (r"IRRIGATION", "LandscapeIrrigation", None),
    (r"\bSIGN\b", C, None), (r"\bADD(ITION)?\b", "BuildingAddition", "Addition"),
    (r"REMODEL|ALTERATION|RENOVAT|INT\.? REM|INTERIOR", G, "Alteration"),
    (r"\bSFR\b|\bSFD\b|NEW.*\d ?BR", R, "New"), (r"SHELL|\bCOMM?\b", C, None),
    (r"FOUNDATION|SINK ?HOLE", G, "Repair"), (r"GARAGE|CARPORT|\bSHED\b|BARN|GAZEBO|PERGOLA|SLAB", G, None),
]
DONE = {"FINAL", "CMPL", "COMPLETE", "CMPLOWN", "CMPLFINE", "CAOCMPL"}
CANCEL = {"CANCEL", "CNCL", "WITHDRAW", "PULLED", "VOID"}
OPEN = {"ACTIVE", "ISSUED", "INSP", "OPEN"}
APPLIED = {"PENDING", "APPLIED", "APPLAPPR"}


def iso(s):
    m = re.fullmatch(r"(\d{1,2})/(\d{1,2})/(\d{4})", (s or "").strip())
    return f"{m.group(3)}-{int(m.group(1)):02d}-{int(m.group(2)):02d}" if m and "1900" < m.group(3) < "2027" else None


def classify(num, desc):
    p = re.match(r"[A-Z]*", num).group(0)
    if PREFIX.get(p):
        return PREFIX[p]
    for pat, t, a in DESC:
        if re.search(pat, desc or "", re.I):
            return t, a
    return None, None


def status(st, final_ok):
    if st in CANCEL:
        return "Cancelled"
    if st in DONE or final_ok:
        return "Completed"
    return "Permitted" if st in OPEN else "InProgress" if st in APPLIED else None


stats = collections.Counter()
adds = open(f"{OUT}/legacy_additions.ndjson", "w"); unclear = open(f"{OUT}/legacy_unclear.jsonl", "w")
for num in (l.strip() for l in open(LIST) if l.strip()):
    path = f"{H}/raw/county_legacy/permit/{num.replace('/', '_')}.html.gz"
    if not os.path.exists(path):
        stats["not_fetched_yet"] += 1; continue
    p = parse(path)
    if not p:
        stats["page_without_permit"] += 1; continue
    n = p["number"].upper() or num
    if p["description"] in ("", "Address:") and not iso(p["issued"]) and not p["inspections"]:
        stats["no_permit_evidence"] += 1; continue  # blank zoning / hearing / board case pages (BA, Z, H, ROWV ...): not shown to be permits
    if n in published:
        stats["already_published"] += 1; continue
    folio = re.sub(r"\D", "", p["parcel"])
    strap, how = strap_of.get(folio), "folio"
    if not strap:
        z = re.search(r"\b(\d{5})\b", p["city"])
        strap, why = ix.match(f"{p['address']} {z.group(1) if z else ''}".strip())
        how = "address" if why == "matched" else why
        if why != "matched":
            strap = None
    if strap and strap not in county:
        how, strap = "parcel_not_in_county_group", None
    if not strap:
        stats["unclear_" + how] += 1
        unclear.write(json.dumps({"number": n, "parcel": p["parcel"], "address": p["address"], "city": p["city"], "reason": how}) + "\n")
        continue
    finals = sorted(iso(d) for d, _, item, act in p["inspections"] if "FINAL" in item.upper() and act in ("AP", "APPR") and iso(d))
    t, a = classify(n, p["description"])
    rid = f"HC:{n}"
    rec = {"source_http_request": {"method": "GET", "url": URL.format(n)}, "request_identifier": rid, "permit_number": n,
           "permit_issue_date": iso(p["issued"]), "final_inspection_date": finals[-1] if finals else None,
           "improvement_type": t, "improvement_action": a, "improvement_status": status(p["status"].upper(), bool(finals)),
           "permit_required": True, "completion_date": None, "contractor_type": None}
    REQUIRED = ("improvement_type", "improvement_status", "completion_date", "contractor_type")  # lexicon: present, may be null
    rec = {k: v for k, v in rec.items() if v is not None or k in REQUIRED}
    adds.write(json.dumps({"strap": strap, "rid": rid, "record": rec}) + "\n")
    for k in ("added", "linked_" + how, "type_" + (t or "null"), "status_" + (rec["improvement_status"] or "null"),
              "issue_date_" + ("yes" if rec.get("permit_issue_date") else "no")):
        stats[k] += 1
adds.close(); unclear.close()
json.dump(dict(sorted(stats.items())), open(f"{OUT}/legacy_summary.json", "w"), indent=1)
print(json.dumps(dict(sorted(stats.items())), indent=1))
