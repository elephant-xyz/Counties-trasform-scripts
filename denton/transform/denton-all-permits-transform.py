#!/usr/bin/env python3
"""Denton County permits from every issuer -> Property Improvement data group (job-local custom code).

Sources of record:
  1. City of Denton open data (CKAN), building-safety-yearly-permits 2020-2026: the rows already read by
     denton-city-permit-transform.py (permits-internal.jsonl), linked by SITE_APN == pID.
  2. DCAD 2026 certified Prodigy JSON export, permits[] of every property: building permits that every
     city, the county and the water districts send DCAD (issuer = DCAD taxing-unit code). Linked by pID
     (the record sits on that property). source_http_request = GET of the certified export zip,
     request_identifier = the permit number (else DCAD buildingPermitID).

Left out: DCAD entries marked as having no building permit (status NBP / NBPE / NBPM / "NO BP"),
entries noted as entered in error, and a DCAD C05 (City of Denton) permit whose number the city's own
2020-2026 data already carries for the same pID (the city's row is kept).
Contractors: names only, no license number -> no company/person written (official-identity rule).
Work action (New/Replacement/Repair/...): only from explicit source text (a new-construction or demolition
permit code, or a word such as REROOF, REPLACE, REPAIR in the note); a bare keyword such as ROOF sets the
improvement type but leaves the action empty (kit permit-evidence rule: no positive classification by guess).

Usage: denton-all-permits-transform.py <ckan permits-internal.jsonl> <dcad-permits.jsonl> <county-group-dir> <out-dir>
"""
import json, os, re, sys, zipfile, urllib.request
from collections import Counter, defaultdict

TRANSFORM_VERSION = "denton-all-permits-v0.3.0"
DCAD_URL = "https://dentoncad.net/data/_uploaded/files/datafiles/2026/CertifiedDataJSON/2026%20CERTIFIED%20DATA%20-%20JSON.zip"
MANIFEST_URL = "https://lexicon.elephant.xyz/api/manifest"
NO_PERMIT = {"NBP", "NBPE", "NBPM", "NO BP"}
CKAN_STATUS = {"FINALED": "Completed", "CLOSED": "Completed", "ISSUED": "Permitted", "ACTIVE": "Permitted",
               "APPROVED": "Permitted", "CANCELLED": "Cancelled", "REVOKED": "Cancelled", "DENIED": "Cancelled",
               "SUBMITTED": "Planned", "PENDING": "Planned", "PENDING REGISTRATION": "Planned",
               "PEND SUB ACCEPTANCE": "Planned", "PENDING REVISIONS": "Planned", "PENDING PAYMENT": "Planned",
               "PENDING INTAKE": "Planned"}
sys.path.insert(0, os.path.dirname(__file__))
import importlib.util
_s = importlib.util.spec_from_file_location("city", os.path.join(os.path.dirname(__file__), "denton-city-permit-transform.py"))
city = importlib.util.module_from_spec(_s); _s.loader.exec_module(city)


def norm_no(s):
    return re.sub(r"[^0-9A-Z]", "", str(s or "").upper())


def date10(v):
    s = str(v or "")[:10]
    return s if re.fullmatch(r"(19[5-9]\d|20[0-2]\d)-\d\d-\d\d", s) else None


ACTION_WORDS = [  # explicit source words -> improvement_action, first match wins
    (r"\bDEMO(LITION|LISH)?\b", "Remove"), (r"\bRE-?ROOF", "Replacement"), (r"\bREPLAC", "Replacement"),
    (r"\bREPAIR", "Repair"), (r"\bADDITION\b", "Addition"), (r"\b(REMODEL|ALTERATION|RENOVAT)", "Alteration"),
    (r"\bNEW\b", "New"),
]


def explicit_action(n):
    for rx, act in ACTION_WORDS:
        if re.search(rx, n or ""): return act
    return None


def note_type(n):
    """(improvement_type, action) from the appraiser's project note, or (None, None). The action comes
    only from explicit words in the note (explicit_action), never from the keyword that set the type."""
    if not n: return None, None
    a = explicit_action(n)
    if "DEMO" in n: return "Demolition", "Remove"
    if "SOLAR" in n: return "Solar", a
    if "ROOF" in n: return "Roofing", a
    if "POOL" in n or "SPA" in n: return "PoolSpaInstallation", a
    if "FOUNDATION" in n: return "GeneralBuilding", a
    if "HVAC" in n or "A/C" in n: return "MechanicalHVAC", a
    if "WINDOW" in n or "DOOR" in n or "SIDING" in n: return "ExteriorOpeningsAndFinishes", a
    if "FENCE" in n: return "Fencing", a
    if "WATER HEATER" in n or "PLUMB" in n: return "Plumbing", a
    if "SEPTIC" in n: return "Plumbing", a
    if "IRRIGATION" in n: return "LandscapeIrrigation", a
    if "SPRINKLER" in n and "FIRE" in n: return "FireProtectionSystem", a
    if "ELECTR" in n or "GENERATOR" in n: return "Electrical", a
    if "ADDITION" in n or "PATIO COVER" in n: return "BuildingAddition", a or ("Addition" if "ADDITION" in n else None)
    if "MOBILE HOME" in n or "MANUFACTURED HOME" in n: return "MobileHomeRV", a
    if "WELL" in n: return "WellPermit", a
    return None, a


TYPE = {  # DCAD permitType -> (improvement_type, action); None type -> decided by the note
    "RESTH": ("ResidentialConstruction", "New"), "RNTH": ("ResidentialConstruction", "New"),
    "RNCH": ("ResidentialConstruction", "New"), "RESCH": ("ResidentialConstruction", "New"),
    "CNH": ("ResidentialConstruction", "New"), "NEW": ("ResidentialConstruction", "New"),
    "RESP": ("PoolSpaInstallation", None), "RESPL": ("Plumbing", None), "RESAC": ("MechanicalHVAC", None),
    "RESSL": ("Solar", None), "RESRF": ("Roofing", None), "RESFD": ("GeneralBuilding", None),
    "RESWD": ("ExteriorOpeningsAndFinishes", None), "RESDR": ("ExteriorOpeningsAndFinishes", None),
    "RESSE": ("Plumbing", None), "RESSEP": ("Plumbing", None), "RESWW": ("WellPermit", None),
    "RESMH": ("MobileHomeRV", None), "RNMH": ("MobileHomeRV", None), "RESFP": ("GeneralBuilding", None),
    "CNC": ("CommercialConstruction", "New"), "CNO": ("CommercialConstruction", "New"),
    "CNA": ("CommercialConstruction", "New"), "CNR": ("CommercialConstruction", "New"),
    "CNI": ("CommercialConstruction", "New"), "CFO": ("CommercialConstruction", None),
    "CIO": ("CommercialConstruction", None), "CRO": ("CommercialConstruction", None),
    "CD": ("Demolition", "Remove"), "COMM": ("CommercialConstruction", None), "BLDG": ("GeneralBuilding", None),
    "OTH": ("GeneralBuilding", None),
    # mixed codes: the note decides, else the fallback
    "RES": (None, None), "RESMI": (None, None), "RESMISC": (None, None), "RESML": (None, None),
    "CNM": (None, None), "BPP": (None, None),
}
FALLBACK = {"RES": "ResidentialConstruction", "RESMI": "GeneralBuilding", "RESMISC": "GeneralBuilding",
            "RESML": "GeneralBuilding", "CNM": "CommercialConstruction", "BPP": "CommercialConstruction"}


def dcad_type(r):
    t = str(r.get("permitType") or "").upper()
    n = (r.get("projectNotes") or "").split("Assigned appraiser")[0].split("{")[0].upper()
    it, act = TYPE.get(t, (None, None))
    if it is None:
        it, act = note_type(n)
        if it is None: it = FALLBACK.get(t)
    elif it in ("GeneralBuilding", "CommercialConstruction") and act is None:
        nt, na = note_type(n)
        if nt: it, act = nt, na
    if act is None: act = explicit_action(n)
    return it, act


def dcad_status(r):
    if date10(r.get("permitDateCompleted")): return "Completed"
    try:
        if float(r.get("pctComplete") or 0) >= 100: return "Completed"
    except (TypeError, ValueError): pass
    return "Permitted" if date10(r.get("issueDate")) else None


def main():
    ckan_rows, dcad_rows, county_group, out = sys.argv[1:5]
    manifest = json.load(urllib.request.urlopen(MANIFEST_URL, timeout=60))
    pi_cid, seed_cid = manifest["Property_Improvement"]["ipfsCid"], manifest["Seed"]["ipfsCid"]
    st = Counter(); by_pid = defaultdict(list); city_nos = defaultdict(set); by_issuer = Counter()
    for l in open(ckan_rows):
        x = json.loads(l); st["ckan_read"] += 1
        if not x.get("linked_pid"): st["ckan_unlinked"] += 1; continue
        r = x["row"]; pid = x["linked_pid"]
        cat, sub = r["PERMIT_CATEGORY"].strip(), r["PERMIT_SUBTYPE"].strip()
        rec = {"source_http_request": {"method": "GET", "url": x["source_url"]}, "request_identifier": r["PERMIT_NO"].strip(),
               "permit_number": r["PERMIT_NO"].strip(), "improvement_type": city.improvement_type(cat, sub),
               "improvement_status": CKAN_STATUS.get(r["STATUS"].strip().upper()),
               "improvement_action": city.action(cat, sub), "completion_date": None, "contractor_type": None,
               "permit_issue_date": date10(r["ISSUED_DATE"])}
        fee = city.money(r["FEES_CHARGED"])
        if fee is not None: rec["fee"] = fee
        by_pid[pid].append(rec); city_nos[pid].add(norm_no(r["PERMIT_NO"])); st["ckan_written"] += 1; by_issuer["C05 (city open data)"] += 1
    seen = set()
    for l in open(dcad_rows):
        r = json.loads(l); st["dcad_read"] += 1
        pid = str(r["pID"]); stat = {str(r.get("permitStatus") or "").upper(), str(r.get("cadStatus") or "").upper()}
        note = (r.get("projectNotes") or "").upper()
        if stat & NO_PERMIT or "NO BP REC" in note: st["dcad_skip_no_permit"] += 1; continue
        if "ENTERED HERE IN ERROR" in note: st["dcad_skip_error"] += 1; continue
        pno = str(r.get("permitNumber") or "").strip()
        issuer = str(r.get("issuer") or "")
        if issuer == "C05" and pno and norm_no(pno) in city_nos[pid]: st["dcad_skip_dup_city"] += 1; continue
        key = (pid, issuer, norm_no(pno) or f"id{r.get('buildingPermitID')}")
        if key in seen: st["dcad_skip_dup"] += 1; continue
        seen.add(key)
        if not os.path.exists(os.path.join(county_group, f"{pid}.zip")): st["dcad_unlinked"] += 1; continue
        it, act = dcad_type(r)
        if it is None: st["type_unmapped"] += 1
        rec = {"source_http_request": {"method": "GET", "url": DCAD_URL},
               "request_identifier": pno or f"dcad-building-permit-{r.get('buildingPermitID')}",
               "permit_number": pno or None, "improvement_type": it, "improvement_status": dcad_status(r),
               "improvement_action": act, "completion_date": date10(r.get("permitDateCompleted")),
               "contractor_type": None, "permit_issue_date": date10(r.get("issueDate"))}
        by_pid[pid].append(rec); st["dcad_written"] += 1; by_issuer[issuer or "(none)"] += 1
    os.makedirs(os.path.join(out, "group"), exist_ok=True)
    for pid, recs in by_pid.items():
        with zipfile.ZipFile(os.path.join(county_group, f"{pid}.zip")) as cz:
            files = {n[5:]: cz.read(n) for n in cz.namelist()
                     if n[5:] in ("property.json", "address.json", "parcel.json", "address_has_parcel.json", f"{seed_cid}.json")}
        links = []
        recs.sort(key=lambda x: (x["permit_issue_date"] or "", x["request_identifier"]))
        for i, rec in enumerate(recs, start=1):
            files[f"property_improvement_{i}.json"] = json.dumps(rec, indent=2).encode() + b"\n"
            files[f"relationship_property_has_property_improvement_{i}.json"] = json.dumps(
                {"from": {"/": "./property.json"}, "to": {"/": f"./property_improvement_{i}.json"}}, indent=2).encode() + b"\n"
            links.append({"/": f"./relationship_property_has_property_improvement_{i}.json"})
        files[f"{pi_cid}.json"] = json.dumps({"label": "Property Improvement", "relationships": {"property_has_property_improvement": links}}, indent=2).encode() + b"\n"
        with zipfile.ZipFile(os.path.join(out, "group", f"{pid}.zip"), "w", zipfile.ZIP_DEFLATED) as z:
            for n in sorted(files): z.writestr(f"data/{n}", files[n])
        st["properties"] += 1
    json.dump({"transformVersion": TRANSFORM_VERSION, "piCid": pi_cid, **st, "by_issuer": dict(by_issuer.most_common())},
              open(os.path.join(out, "summary.json"), "w"), indent=1)
    print(json.dumps(st))


if __name__ == "__main__":
    main()
