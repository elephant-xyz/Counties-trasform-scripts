#!/usr/bin/env python3
"""LA County city permit downloads (los-angeles-cities/, los-angeles-accela/) -> kit prepared rows.
Reads only files on disk. Reuses the type and action rules of prepare_rows.py.
usage: prepare_cities.py <data dir> <out dir> [city ...]   writes <out>/prepared/<sourceKey>.ndjson + prep-cities.json"""
import collections, csv, glob, gzip, json, os, re, sys
from urllib.parse import quote
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import prepare_rows as P   # shares argv: <data> <out>
C = os.path.join(P.PERMITS, "los-angeles-cities"); A = os.path.join(P.PERMITS, "los-angeles-accela")
SKIP = re.compile(r"\b(film|photograph\w*|wedding|special events?|right.of.way|r-o-w|row|public works|after hours|"
                  r"plan check|plan review|screening report|site visit|business|street|parking|moratorium|heavy haul|oversize|"
                  r"encroachment|garage sale|inspection request|code enforcement|code compliance|planning|filming|temporary (tent|stage|use)|conditional use|promotional|assembly event|public improvements)\b|utility \(pw\)|utility company", re.I)
STATUS = [(r"^(final(l?ed)?|completed?|permit complete|permit final|certificate of occupancy|coo$|admin completed|closed.*final|c of o)", "Completed"),
          (r"(withdrawn|void|cancel|expired|denied|revoked|refund)", "Cancelled"), (r"(on )?hold|stop work", "OnHold"),
          (r"^(active|issued|permit issued|inspections?)", "Permitted"),
          (r"(review|submitted|applied|approved|ready to issue|corrections|pending|notify|incomplete)", "Planned")]
MON = {m: i + 1 for i, m in enumerate("JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC".split())}
def ndjson(city, part="list"):
    for f in sorted(glob.glob(os.path.join(C, city, part, "*.ndjson"))):
        for l in open(f):
            if l.strip(): yield json.loads(l)
def monday(v):
    m = re.match(r"([A-Z]{3}) +(\d{1,2}) +(\d{4})$", (v or "").strip())
    return f"{m[3]}-{MON[m[1]]:02d}-{int(m[2]):02d}" if m and m[1] in MON else None
def split_addr(v):
    """'9040 W SUNSET BLVD 212, WEST HOLLYWOOD, CA 90069' -> street, zip"""
    v = re.sub(r"\s+", " ", v or "").strip()
    z = re.search(r"\b(9\d{4})(?:-\d{4})?$", v)
    s = v.split(",")[0].strip()
    if z and "," not in v: s = v[: z.start()].strip()
    return s or None, z[1] if z else None
def row(c, r, url, request=None):
    """r: id,no,type,status,applied,issued,finaled,opened,address,zip,parcel,desc"""
    t = (r.get("type") or "").strip(); c["raw_rows"] += 1
    if not r.get("no"): c["skip_no_permit_number"] += 1; return None
    if SKIP.search(t) or P.G_SKIP.search(t): c["skip_not_improvement"] += 1; c["skip:" + t[:40]] += 1; return None
    st = next((v for p, v in STATUS if re.search(p, r.get("status") or "", re.I)), None)
    if r.get("status") and not st: c["status_null:" + r["status"]] += 1
    if not st and r.get("finaled"): st = "Completed"
    if not st and r.get("issued"): st = "Permitted"
    d = r.get("desc") or ""; r["status"] = (r.get("status") or "").strip() or None
    it = "Roofing" if P.ROOF_TEXT.search(t) else P.first(P.G_TYPE_RULES, t)
    if it in (None, "GeneralBuilding", "ResidentialConstruction"): it = P.first(P.G_DESC_RULES, d) or it
    if not it: it = P.first([(r"window|door|siding|stucco|plaster", "ExteriorOpeningsAndFinishes"), (r"soft.?story|retrofit|abatement|drywall|balcony", "GeneralBuilding"), (r"\bdwy\b|driveway", "DrivewayPermit"), (r"earthwork|sitework", "SiteDevelopment"), (r"\btree\b", "VegetationRemoval"), (r"^single-family|^new single", "ResidentialConstruction")], t)
    if not it and re.search(r"\b(bld|building|b&s)\b", t, re.I): it = "GeneralBuilding"
    if not it:
        for p, v in ((r"^ELE", "Electrical"), (r"^PLM|^PLU", "Plumbing"), (r"^MEC", "MechanicalHVAC"), (r"^GRA", "SiteDevelopment")):
            if re.search(p, t, re.I): it = v
    if not it: c["type_null:" + t[:40]] += 1
    s, z = split_addr(r.get("address"))
    return P.compact({"id": str(r.get("id") or r["no"]), "permitNumber": r["no"].strip(), "permitType": t or None, "status": r.get("status"),
        "issued": P.day(r.get("issued"), c, "issued"), "applied": P.day(r.get("applied"), c, "applied"), "opened": P.day(r.get("opened"), c, "opened"),
        "finaled": P.day(r.get("finaled"), c, "final"), "address": s, "zip": r.get("zip") or z, "parcel": P.parcel10(r.get("parcel")),
        "sourceUrl": url, "request": request,
        "lexicon": {"improvement_type": it, "improvement_action": P.first(P.G_ACTION_RULES, t), "improvement_status": st}})
def arc(layer, field, v): return f"{layer}/query?where={quote(f'{field}={chr(39)}{v}{chr(39)}')}&outFields=*&f=json"
def std(r): return {"id": r.get("id"), "no": r.get("permitNumber"), "type": r.get("permitType"), "desc": r.get("description"), **{k: r.get(k) for k in ("status", "applied", "issued", "finaled", "address", "parcel")}}
def west_hollywood(c):
    for r in ndjson("west-hollywood"): yield row(c, std(r), "https://data.weho.org/resource/646y-yn7s.json?permit_no=" + quote(r["permitNumber"]))
def beverly_hills(c):
    L = "https://services5.arcgis.com/7CXE3aevo18HlHBC/arcgis/rest/services/Permit_Issued_All/FeatureServer/0"; seen = set()
    for r in ndjson("beverly-hills"):   # the layer prints an issued month, not a day: no issue date is stored
        if r["permitNumber"] in seen: c["repeat_of_permit"] += 1; continue
        seen.add(r["permitNumber"]); x = std(r); x["status"] = "Issued"; yield row(c, x, arc(L, "PERMIT_NUMBER", r["permitNumber"]))
def torrance(c):
    L = "https://services1.arcgis.com/38fAqAZVRCrVtPUU/arcgis/rest/services/Quarterly_Permit/FeatureServer/0"; by = {}
    for r in ndjson("torrance"):
        o = by.setdefault(r["permitNumber"], {})
        for k, v in r.items():
            if v not in (None, ""): o.setdefault(k, v)
        o["id"] = r["permitNumber"]; c["phase_rows"] += 1
    for n, r in by.items():
        x = std(r)
        if x["status"] == "Archiving": x["status"] = None
        yield row(c, x, arc(L, "PERMIT_NUM", n))
def pico_rivera(c):
    L = "https://services2.arcgis.com/OCysFFatYM3MITwS/arcgis/rest/services/PicoRiveraBuildingPermits/FeatureServer/0"
    for f in sorted(glob.glob(os.path.join(C, "pico-rivera", "page-*.json"))):
        for a in (x["attributes"] for x in json.load(open(f))["features"]):
            # PrintDate is the issue date: the printed expiration is exactly 180 days after it
            yield row(c, {"id": a["PrmtNumber"] + "|" + (a["PermtCode"] or ""), "no": a["PrmtNumber"], "type": a["PermtCode"] or a["PermtType"], "status": a["Status"],
                "issued": monday(a["PrintDate"]), "finaled": monday(a["CompltDate"]), "address": a["Address"], "parcel": a["ParcelNumb"]}, arc(L, "PrmtNumber", a["PrmtNumber"]))
def pasadena(c):
    B = "https://services2.arcgis.com/zNjnZafDYCAJAbN0/arcgis/rest/services/"
    for a in (x["attributes"] for x in json.load(open(C + "/pasadena-eaton/page-0000000.json"))["features"]):
        yield row(c, {"id": a["PERMIT_NUMBER"], "no": a["PERMIT_NUMBER"], "type": a["PERMIT_TYPE"], "status": a["PERMIT_STATUS"], "desc": a["DESCRIPTION"],
            "address": a["ADDRESS"], "zip": a["ZIPCODE"], "parcel": a["PARCEL_NUMBER"]}, arc(B + "Eaton_Fire_Rebuild_Permits/FeatureServer/0", "PERMIT_NUMBER", a["PERMIT_NUMBER"]))
    for a in (x["attributes"] for x in json.load(open(C + "/pasadena-active/page-0000000.json"))["features"]):
        yield row(c, {"id": a["CASE_NUMBER"], "no": a["CASE_NUMBER"], "type": "Building", "status": "Active", "desc": a["DESCRIPTION"],
            "address": re.sub(r"\s+(SFR|MFR|COM)$", "", a["ADDRESS"] or "")}, arc(B + "Active_Building_Permits_view/FeatureServer/0", "CASE_NUMBER", a["CASE_NUMBER"]))
def santa_monica(c):
    U = os.environ.get("SM_URL", "https://data.santamonica.gov/dataset/active-building-permits")
    for a in csv.DictReader(open(C + "/santa-monica/active-permits.csv", newline="")):
        d = lambda v: None if not v or v.startswith("1900") else v[:10]
        yield row(c, {"id": a["permit_number"], "no": a["permit_number"], "type": a["permit_sub_type"] or a["permit_type_desc"] or a["permit_type"], "status": a["status"],
            "issued": d(a["date_issued"]), "applied": d(a["date_entered"]), "finaled": d(a["date_completed"]), "desc": a["description"],
            "address": re.sub(r"\s+SANTA MONICA,.*$", "", a["address"], flags=re.I), "parcel": a["parcel_no"]}, U)
def temple_city(c):
    for r in ndjson("temple-city"):
        m = re.match(r"^([A-Z]{1,3}\d{2}-\d+|\d{4,})\b", r.get("permitNumber") or "")
        x = std(r); x["no"] = m[1] if m else None; x["id"] = str(r["id"])  # listDate is the filing date, often a later year than the permit number: not stored
       
        x["desc"] = (r.get("permitNumber") or "")[len(m[1]):] if m else None
        yield row(c, x, r["sourceUrl"])
def report(city):
    def g(c):
        by = {}
        for l in open(f"{C}/archived-reports/{city}.ndjson"):
            r = json.loads(l); o = by.setdefault(r["permitNumber"], {})
            for k, v in r.items():   # a finaled report adds its date and status to the issued row
                if r["report"] == "finaled" or k not in o: o[k] = v
        for n, r in by.items():
            x = {**std(r), "id": n}; x["desc"] = f"{r.get('workclass') or ''} {r.get('description') or ''}".strip()
            # the pre-2022 Glendale report lists building permits only and prints no type
            if r["report"] == "catalog": x["type"] = "Building"
            yield row(c, x, r["sourceUrl"])
    return g
SOURCES = {"west-hollywood": ("los-angeles-west-hollywood-trakit", "City of West Hollywood open data", west_hollywood),
  "beverly-hills": ("los-angeles-beverly-hills-permits", "City of Beverly Hills open data", beverly_hills),
  "torrance": ("los-angeles-torrance-permits", "City of Torrance open data", torrance),
  "pico-rivera": ("los-angeles-pico-rivera-nextgen311", "City of Pico Rivera open data", pico_rivera),
  "pasadena": ("los-angeles-pasadena-tyler-energov", "City of Pasadena open data", pasadena),
  "santa-monica": ("los-angeles-santa-monica-ckan-open-data", "City of Santa Monica open data", santa_monica),
  "temple-city": ("los-angeles-temple-city-laserfiche", "City of Temple City permit file index", temple_city),
  "burbank": ("los-angeles-burbank-permits", "City of Burbank monthly permit reports", report("burbank")),
  "glendale": ("los-angeles-glendale-permits", "City of Glendale monthly permit reports", report("glendale"))}
if __name__ == "__main__":
    rep = json.load(open(P.OUT + "/prep-cities.json")) if os.path.exists(P.OUT + "/prep-cities.json") else {}; os.makedirs(P.OUT + "/prepared", exist_ok=True)
    for city in (sys.argv[3:] or SOURCES):
        key, system, gen = SOURCES[city]; c = collections.Counter()
        with open(f"{P.OUT}/prepared/{key}.ndjson", "w") as o:
            for r in gen(c):
                if r: o.write(json.dumps(r, ensure_ascii=False) + "\n"); c["written"] += 1; c["with_parcel"] += "parcel" in r; c["with_date"] += any(k in r for k in ("issued", "applied", "opened", "finaled"))
        rep[city] = {"sourceKey": key, "sourceSystem": system, "jurisdictionKey": city, "counts": dict(c.most_common())}
        print(city, {k: v for k, v in c.most_common(22)})
    json.dump(rep, open(P.OUT + "/prep-cities.json", "w"), indent=1)
