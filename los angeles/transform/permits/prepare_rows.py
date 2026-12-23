#!/usr/bin/env python3
"""LA County (06037) permit downloads -> soofi-xyz-team-kit 0.217.0 prepared rows
(`preparedPermitRowSchema`, src/permits/bulk/snapshot.mjs) + parcel index CSV + plan.json.

Reads only files already on disk. Sends no request.

Classifier rules are carried over from the old runtime mappers:
  runtime/bin/epicla-permit-map.py, runtime/bin/energov-permit-map.py,
  runtime/bin/ladbs-permit-lexicon.py
into each row's `lexicon` field. Hygiene: rows the kit's `notImprovementTerms` filter
(whole words on permitType) would catch are passed through so the kit drops and counts them;
rows only an old SKIP rule catches are dropped here and counted in prep-report.json.

usage: prepare_rows.py <data dir> <out dir> [source ...]
"""
import collections, csv, datetime, glob, gzip, json, os, re, sys

DATA, OUT = sys.argv[1], sys.argv[2]
ONLY = set(sys.argv[3:])
PERMITS = os.path.join(DATA, "artifacts", "permits")
TODAY = datetime.date.today().isoformat()
MIN_DATE = "1900-01-01"

# ---- kit hygiene, mirrored (src/permits/hygiene.mjs, default terms) ---------------------
KIT_TERMS = ["garage sale", "special event", "registration"]


def squash(v):
    return re.sub(r"[^a-z0-9]+", " ", str(v or "").lower()).strip()


def kit_term(permit_type):
    t = f" {squash(permit_type)} "
    for term in KIT_TERMS:
        if f" {squash(term)} " in t:
            return term
    return None


def day(value, counts, name):
    if not value:
        return None
    d = str(value)[:10]
    if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", d) or not (MIN_DATE <= d <= TODAY):
        counts[f"date_quarantined:{name}"] += 1
        return None
    return d


def parcel10(value):
    """Lossless: digits of a printed AIN when they make exactly 10 digits; else the print."""
    raw = re.sub(r"\s+", " ", str(value or "")).strip()
    if not raw:
        return None
    digits = re.sub(r"\D", "", raw)
    return digits if len(digits) == 10 else raw


def energov_street(row):
    a = row.get("Address") or {}
    num, name = (a.get("AddressLine1") or "").strip(), (a.get("AddressLine2") or "").strip()
    if num and name:
        parts = [num, a.get("PreDirection"), name, a.get("StreetTypeName"), a.get("PostDirection")]
        line = " ".join(p.strip() for p in parts if p and p.strip())
        unit = (a.get("UnitOrSuite") or "").strip()
        return (line + (f" UNIT {unit}" if unit else "")), (a.get("PostalCode") or "").strip()[:5] or None
    disp = (row.get("AddressDisplay") or "").strip()
    return (disp or None), None


def compact(d):
    return {k: v for k, v in d.items() if v is not None and v != ""}


# ---- EPIC-LA (runtime/bin/epicla-permit-map.py) -----------------------------------------
EPICLA_DETAIL = ("https://losangelescountyca-energovweb.tylerhost.net/apps/selfservice"
                 "/api/energov/permits/permitdetail")
EPICLA_UI = "https://losangelescountyca-energovweb.tylerhost.net/apps/selfservice#/permit/"
E_SKIP = re.compile(
    r"^(Express Utility Permit|Blanket Utility Permit|Road |Flood |Film|Express Flood Film"
    r"|Construction and Demolition|C&D Final Compliance|Sidewalk Vending|COVID-19|Annual "
    r"|Property Report|Eaton & Palisades Fire Debris|Fire Debris Removal"
    r"|General Occupant Load|Unincorporated Building General - Lot Line Adjustment)")
E_TYPE_RULES = [
    (r"Solar", "Solar"),
    (r"^(Express )?Electrical", "Electrical"),
    (r"^(Express )?Mechanical", "MechanicalHVAC"),
    (r"^(Express )?Plumbing|Santa Fe Springs Plumbing", "Plumbing"),
    (r"^(Express )?Sewer", "UtilitiesConnection"),
    (r"^Fire Sprinkler", "FireProtectionSystem"),
    (r"^Fire - Emergency Oak Tree", "VegetationRemoval"),
    (r"^Landscape Water Efficiency", "LandscapeIrrigation"),
    (r"^Retaining Wall or Fence", "Fencing"),
    (r"Pool/Spa", "PoolSpaInstallation"),
    (r"^Demolition", "Demolition"),
    (r"^(Grading|Shoring)", "SiteDevelopment"),
    (r"Express Temporary Housing", "MobileHomeRV"),
    (r"^(Residential|Multifamily|Unincorporated Building Residential)", "ResidentialConstruction"),
    (r"^(Commercial|Hotel/Motel)", "CommercialConstruction"),
    (r"^(Mixed Use|Special Purpose|Sign|County Disaster Recovery)", "GeneralBuilding"),
]
ROOF_TEXT = re.compile(r"\bre-?\s?roof|\broof(?:ing)?\s+(?:covering|replacement|repair)|\broofing\b", re.I)
E_ACTION = {"New": "New", "Tract Home": "New", "New Single Family/Duplex": "New",
            "Demolition": "Remove", "Rebuild Project": "Replacement"}
E_STATUS = {
    "Finaled": "Completed", "Issued": "Permitted",
    "Void": "Cancelled", "Canceled": "Cancelled", "Expired": "Cancelled", "Denied": "Cancelled",
    "In Review": "Planned", "New": "Planned", "New - Online": "Planned",
    "Waiting for Applicant": "Planned", "Approved Pending Clearances": "Planned",
    "Approved Ready for Permit": "Planned", "On Hold": "OnHold",
}


def e_base(case_type):
    return re.split(r"\s+[–-]\s+City of ", case_type or "")[0].strip()


def e_type(row, base, counts):
    if re.match(r"^(Residential|Multifamily|Commercial|Mixed Use|Hotel/Motel)\b.*Repair/Replacement", base) \
            and ROOF_TEXT.search(row.get("Description") or ""):
        return "Roofing"
    for pattern, value in E_TYPE_RULES:
        if re.search(pattern, base):
            return value
    counts["type_null"] += 1
    return None


def epicla(counts):
    job = os.path.join(PERMITS, "los-angeles-epicla", "epicla-full-2026-11")
    for page in sorted(glob.glob(os.path.join(job, "pages", "*.jsonl.gz"))):
        for line in gzip.open(page, "rt"):
            if not line.strip():
                continue
            row = json.loads(line)
            counts["raw_rows"] += 1
            case_type = (row.get("CaseType") or "").strip()
            base = e_base(case_type)
            if not kit_term(case_type) and E_SKIP.match(base):
                counts["prep_skip_old_rule"] += 1
                continue
            status_raw = (row.get("CaseStatus") or "").strip() or None
            status = E_STATUS.get(status_raw or "")
            if status is None:
                counts[f"status_null:{status_raw}"] += 1
            final = day(row.get("FinalDate"), counts, "final") if status_raw == "Finaled" else None
            address, zip5 = energov_street(row)
            number = (row.get("CaseNumber") or "").strip() or None
            yield compact({
                "id": row["CaseId"],
                "permitNumber": number,
                "permitType": case_type or None,
                "status": status_raw,
                "issued": day(row.get("IssueDate"), counts, "issued"),
                "applied": day(row.get("ApplyDate"), counts, "applied"),
                "finaled": final,
                "address": address,
                "zip": zip5,
                "parcel": parcel10(row.get("MainParcel")),
                "sourceUrl": EPICLA_UI + row["CaseId"],
                "request": {"method": "POST", "url": EPICLA_DETAIL,
                            "headers": {"content-type": "application/json"},
                            "json": {"EntityId": row["CaseId"], "ModuleId": 2}},
                "requestIdentifier": number,
                "lexicon": {"improvement_type": e_type(row, base, counts),
                            "improvement_action": E_ACTION.get((row.get("CaseWorkclass") or "").strip()),
                            "improvement_status": status},
            })


# ---- EnerGov cities (runtime/bin/energov-permit-map.py) ---------------------------------
G_SKIP = re.compile(
    r"\b(ROW|Encroachment|Utility - |Street Closure|Traffic Flow|Construction Bin|Roll-Off|Parking|"
    r"Garage Sale|Block Party|Special Event|Tent Permit|Sound Amplification|Moving Van|Oversize|"
    r"Address (Assignment|Request)|Records Report|Presale|Business Occupancy|Business License|"
    r"Real Estate Inspection|Change of Contractor|Misc- Renewal|Tobacco|Public Art|Work After Hours|"
    r"Pool Draining|Outdoor (Facilities|Salon)|Certificate of Occupancy|Link Permit|Sandblasting|"
    r"Concrete Pour|Scaffolding|Temporary Fencing|Crane Use|Delivery/Hauling|Storage of Materials|"
    r"Equipment/Material Staging|Over Quantitative Discharge|Pedestrian Canopy|Vehicle on The Strand|"
    r"Excavation|Special Inspection)\b", re.I)
G_UNTYPED = re.compile(r"^(Legacy Permit - Legacy Permit Work Class|Legacy\s*- Legacy|Legacy Permit - Legacy Miscellaneous|"
                       r"Misc Legacy|Investigative Permit|Pre-Existing Records|Miscellaneous Permit|Revision)", re.I)
G_TYPE_RULES = [
    (r"Solar|Photovoltaic", "Solar"),
    (r"Mechanical|HVAC|Fire Hood", "MechanicalHVAC"),
    (r"Roof", "Roofing"),
    (r"Electrical|Temporary Power|Electrical Panel", "Electrical"),
    (r"Plumbing|Water Heater|Sump", "Plumbing"),
    (r"Sewer|Water Service|Backflow", "UtilitiesConnection"),
    (r"Fire", "FireProtectionSystem"),
    (r"Pool|Spa\b", "PoolSpaInstallation"),
    (r"Demo", "Demolition"),
    (r"Grading|Shoring", "SiteDevelopment"),
    (r"Landscape|WELO", "LandscapeIrrigation"),
    (r"Fence|Retaining Wall|Site Wall", "Fencing"),
    (r"Window/Door", "ExteriorOpeningsAndFinishes"),
    (r"Tree Permit", "VegetationRemoval"),
    (r"Mobile Home", "MobileHomeRV"),
    (r"Driveway Approach", "DrivewayPermit"),
    (r"Mixed.Use|MEP|Combo|Combination|Sign|Awning|Banner|Patio|Telecom|Seismic|Foundation Only", "GeneralBuilding"),
    (r"Non-Residential|Commercial|Tenant Improvement|\bTI\b", "CommercialConstruction"),
    (r"Residential|Single Family|\bSF\b|ADU|Multi.?Family|\bMF\b|Dwelling|SB-9|Kitchen|Bathroom", "ResidentialConstruction"),
    (r"Building|Addition|Alteration|Remodel|Repair", "GeneralBuilding"),
]
G_DESC_RULES = [
    (r"\bSOLAR|\bPV\b|PHOTOVOLTAIC", "Solar"),
    (r"\bRE-?\s?ROOF|T/O (COMP|REROOF)|TEAR.?OFF", "Roofing"),
    (r"\bHVAC\b|\bFURNACE|\bA/C\b", "MechanicalHVAC"),
    (r"WATER HEATER", "Plumbing"),
    (r"\bSEWER", "UtilitiesConnection"),
    (r"\bPOOL|\bSPA\b", "PoolSpaInstallation"),
]
G_UNTYPED_SKIP_NUMBER = re.compile(r"^(EST|INSP|PW)\d", re.I)
G_ACTION_RULES = [
    (r"Remove and Reinstall", "Other"),
    (r"Demo", "Remove"),
    (r"Tear-off and Replace|Re-?roof|Change Out|Replace(ment)?\b(?!/)", "Replacement"),
    (r"^(?!.*(Alter|Remodel|Repair)).*\bAddition\b", "Addition"),
    (r"\bNew\b", "New"),
]
G_STATUS = {
    "Complete": "Completed", "Finaled": "Completed", "Final, pending Refund": "Completed",
    "Issued": "Permitted",
    "In Review": "Planned", "Submitted": "Planned", "Submitted - Online": "Planned", "Intake": "Planned",
    "Fees Due": "Planned", "Fees Paid": "Planned", "Partial Fees Paid": "Planned", "Estimate": "Planned",
    "Estimate Only": "Planned", "Approved": "Planned", "Response Required": "Planned",
    "Pending Workflow Requirements": "Planned", "Incomplete": "Planned", "Incomplete Submittal": "Planned",
    "Approval Stamps Completed": "Planned",
    "Expired": "Cancelled", "Void": "Cancelled", "Withdrawn": "Cancelled", "Canceled": "Cancelled",
    "Permit Cancelled": "Cancelled", "Denied": "Cancelled", "Plan Approval Expired": "Cancelled",
    "Plan Check Expired": "Cancelled", "Revoked": "Cancelled", "Refunded": "Cancelled",
    "On Hold": "OnHold", "Stop Work Order": "OnHold",
}


def first(rules, text):
    for pattern, value in rules:
        if re.search(pattern, text, re.I):
            return value
    return None


def energov_city(city):
    def gen(counts):
        job = os.path.join(PERMITS, "los-angeles-energov", city, "energov-2026-12")
        api = json.load(open(os.path.join(job, "summary.json")))["api"].rstrip("/")
        detail = api + "/api/energov/permits/permitdetail"
        for page in sorted(glob.glob(os.path.join(job, "pages", "*.jsonl.gz"))):
            for line in gzip.open(page, "rt"):
                if not line.strip():
                    continue
                row = json.loads(line)
                counts["raw_rows"] += 1
                case_type = re.sub(r"^\s*-\s*", "", row.get("CaseType") or "").strip()
                text = f"{case_type} {row.get('CaseWorkclass') or ''}"
                number = (row.get("CaseNumber") or "").strip() or None
                if not kit_term(case_type):
                    if G_SKIP.search(text):
                        counts["prep_skip_old_rule"] += 1
                        continue
                    if G_UNTYPED.search(case_type) and G_UNTYPED_SKIP_NUMBER.match(number or ""):
                        counts["prep_skip_untyped_estimate_inspection_pw"] += 1
                        continue
                if G_UNTYPED.search(case_type):
                    itype = first(G_DESC_RULES, row.get("Description") or "")
                    counts["untyped_typed_from_description" if itype else "untyped_left_null"] += 1
                else:
                    itype = first(G_TYPE_RULES, text)
                if itype is None:
                    counts["type_null"] += 1
                status_raw = (row.get("CaseStatus") or "").strip() or None
                status = G_STATUS.get(status_raw or "")
                if status is None:
                    counts[f"status_null:{status_raw}"] += 1
                address, zip5 = energov_street(row)
                yield compact({
                    "id": row["CaseId"],
                    "permitNumber": number,
                    "permitType": case_type or None,
                    "status": status_raw,
                    "issued": day(row.get("IssueDate"), counts, "issued"),
                    "applied": day(row.get("ApplyDate"), counts, "applied"),
                    "finaled": day(row.get("FinalDate"), counts, "final") if status == "Completed" else None,
                    "address": address,
                    "zip": zip5,
                    "parcel": parcel10(row.get("MainParcel")),
                    "sourceUrl": f"{api}#/permit/{row['CaseId']}",
                    "request": {"method": "POST", "url": detail,
                                "headers": {"content-type": "application/json"},
                                "json": {"EntityId": row["CaseId"], "ModuleId": 2}},
                    "requestIdentifier": number,
                    "lexicon": {"improvement_type": itype,
                                "improvement_action": first(G_ACTION_RULES, text),
                                "improvement_status": status},
                })
    return gen


# ---- City of LA, LADBS Socrata (runtime/bin/ladbs-permit-lexicon.py) ---------------------
L_TYPE = {
    "Bldg-Addition": "BuildingAddition", "Bldg-Demolition": "Demolition",
    "Nonbldg-Demolition": "Demolition", "Bldg-Relocation": "StructureMove",
    "Grading": "SiteDevelopment", "Swimming-Pool/Spa": "PoolSpaInstallation",
    "Sign": "GeneralBuilding", "Nonbldg-New": "GeneralBuilding",
    "Nonbldg-Alter/Repair": "GeneralBuilding", "Nonbldg-Addition": "GeneralBuilding",
}
L_RES = {"1 or 2 Family Dwelling", "Apartment"}
L_COM = {"Commercial"}
L_ACTION = {"Bldg-New": "New", "Nonbldg-New": "New", "Bldg-Addition": "Addition",
            "Nonbldg-Addition": "Addition", "Bldg-Demolition": "Remove",
            "Nonbldg-Demolition": "Remove", "Bldg-Relocation": "Other"}
L_STATUS = {
    "Permit Finaled": "Completed", "CofO Issued": "Completed", "CofC Issued": "Completed",
    "CofO Corrected": "Completed", "CofC Corrected": "Completed", "CofO Superseded": "Completed",
    "CofO Reactivated": "Completed", "Grading Cert. Issued": "Completed",
    "Issued": "Permitted", "Re-Activate Permit": "Permitted", "Permit Extended": "Permitted",
    "Insp Scheduled": "InProgress", "Partial Inspection": "InProgress", "Partial Approval": "InProgress",
    "CofO in Progress": "InProgress", "OK for CofC": "InProgress", "OK to Issue CofC": "InProgress",
    "Not Ready for Inspection": "InProgress", "TCO Issued": "InProgress", "TCO Renewed": "InProgress",
    "Intent to Correct CofC": "InProgress", "No Progress": "OnHold", "Intent to Revoke": "OnHold",
    "Intent to Revoke CofC": "OnHold", "Order to Comply Issued": "OnHold",
    "Permit Expired": "Cancelled", "Refund in Progress": "Cancelled", "Not Issued": "Cancelled",
    "Application Submittal": "Planned", "PC Approved": "Planned", "PC Extended": "Planned",
    "Ready to Issue": "Planned", "Not Ready to Issue": "Planned",
}


def l_type(row, counts):
    pt = row.get("permit_type")
    if pt in ("Bldg-Alter/Repair", "Nonbldg-Alter/Repair") and ROOF_TEXT.search(row.get("work_desc") or ""):
        return "Roofing"
    if pt in ("Bldg-New", "Bldg-Alter/Repair"):
        use = row.get("permit_sub_type")
        return "ResidentialConstruction" if use in L_RES else "CommercialConstruction" if use in L_COM else "GeneralBuilding"
    v = L_TYPE.get(pt)
    if v is None:
        counts["type_null"] += 1
    return v


def ladbs(counts):
    job = os.path.join(PERMITS, "los-angeles", "ladbs-2026-11-24")
    for page in sorted(glob.glob(os.path.join(job, "pages", "*.jsonl.gz"))):
        for line in gzip.open(page, "rt"):
            if not line.strip():
                continue
            rec = json.loads(line)
            row, ds = rec["sourcePayload"]["row"], rec["sourcePayload"]["dataset"]["id"]
            counts["raw_rows"] += 1
            number = row["permit_nbr"].strip()
            status_raw = (row.get("status_desc") or "").strip() or None
            status = L_STATUS.get(status_raw or "")
            if status is None:
                counts[f"status_null:{status_raw}"] += 1
            yield compact({
                "id": number,
                "permitNumber": number,
                "permitType": row.get("permit_type"),
                "status": status_raw,
                "issued": day(row.get("issue_date"), counts, "issued"),
                "applied": day(row.get("submitted_date"), counts, "applied"),
                "finaled": day(row.get("status_date"), counts, "final") if status_raw == "Permit Finaled" else None,
                "address": (row.get("primary_address") or "").strip() or None,
                "zip": (row.get("zip_code") or "").strip()[:5] or None,
                "parcel": parcel10(row.get("apn")),
                "sourceUrl": f"https://data.lacity.org/resource/{ds}.json?permit_nbr={number}",
                "request": {"method": "GET", "url": f"https://data.lacity.org/resource/{ds}.json",
                            "multiValueQueryString": {"permit_nbr": [number]}},
                "lexicon": {"improvement_type": l_type(row, counts),
                            "improvement_action": L_ACTION.get(row.get("permit_type")),
                            "improvement_status": status},
            })


SOURCES = [
    # sourceKey, sourceSystem, jurisdictionKey, generator
    ("los-angeles-open-data", "City of Los Angeles LADBS (Socrata open data)", "city-of-los-angeles", ladbs),
    ("los-angeles-county-epicla", "LA County Public Works EPIC-LA (Tyler EnerGov)", "unincorporated-los-angeles", epicla),
    ("los-angeles-arcadia-tyler-energov", "City of Arcadia (Tyler EnerGov)", "arcadia", energov_city("arcadia")),
    ("los-angeles-glendora-tyler-energov", "City of Glendora (Tyler EnerGov)", "glendora", energov_city("glendora")),
    ("los-angeles-manhattan-beach-tyler-energov", "City of Manhattan Beach (Tyler EnerGov)", "manhattan-beach", energov_city("manhattan-beach")),
    ("los-angeles-el-monte-tyler-energov", "City of El Monte (Tyler EnerGov)", "el-monte", energov_city("el-monte")),
]


def scope_key(tax_rate_city):
    c = (tax_rate_city or "").strip()
    if not c:
        return ""
    if c.upper() == "LOS ANGELES":
        return "city-of-los-angeles"
    if c.lower() == "unincorporated":
        return "unincorporated-los-angeles"
    return re.sub(r"[^a-z0-9]+", "-", c.lower()).strip("-")


def parcel_index(path, counts):
    seed = os.path.join(DATA, "seeds", "los-angeles.csv")
    with open(seed, newline="") as f, open(path + ".tmp", "w", newline="") as w:
        r = csv.DictReader(f)
        out = csv.writer(w)
        out.writerow(["parcel_id", "address", "zip", "scope"])
        for row in r:
            addr = (row["situs_address"] or "").strip()
            city = (row["situs_city"] or "").strip()
            zip5 = (row["situs_zip"] or "").strip()[:5]
            street = addr
            if city:
                m = re.match(r"^(.*?)\s+" + re.escape(city) + r"(?:\s+\d{5}(?:-\d{4})?)?$", addr)
                if m:
                    street = m.group(1)
                    counts["address_city_stripped"] += 1
                else:
                    counts["address_city_not_stripped"] += 1
            scope = scope_key(row["tax_rate_city"])
            counts["scope:" + (scope or "(none)")] += 1
            counts["parcels"] += 1
            out.writerow([row["parcel_id"], street, zip5, scope])
    os.replace(path + ".tmp", path)


def main():
    os.makedirs(os.path.join(OUT, "prepared"), exist_ok=True)
    report = {"generatedAt": datetime.datetime.utcnow().isoformat() + "Z", "kitTerms": KIT_TERMS, "sources": {}}
    if not ONLY or "parcel-index" in ONLY:
        c = collections.Counter()
        parcel_index(os.path.join(OUT, "parcel-index.csv"), c)
        report["parcelIndex"] = dict(sorted(c.items()))
    plan_sources = []
    for key, system, juris, gen in SOURCES:
        rel = f"prepared/{key}.ndjson"
        plan_sources.append({"sourceKey": key, "sourceSystem": system, "jurisdictionKey": juris, "rows": rel})
        if ONLY and key not in ONLY:
            continue
        c = collections.Counter()
        path = os.path.join(OUT, rel)
        with open(path + ".tmp", "w") as w:
            for row in gen(c):
                w.write(json.dumps(row, separators=(",", ":"), ensure_ascii=False) + "\n")
                c["prepared_rows"] += 1
                if not row.get("parcel"):
                    c["prepared_no_parcel"] += 1
                if row.get("lexicon", {}).get("improvement_type") is None:
                    c["lexicon_type_null"] += 1
        os.replace(path + ".tmp", path)
        c["bytes"] = os.path.getsize(path)
        report["sources"][key] = dict(sorted(c.items()))
        print(key, json.dumps({k: v for k, v in c.items() if not k.startswith("status_null")}), flush=True)
    plan = {
        "countyKey": "los-angeles",
        "countyName": "Los Angeles",
        "parcelIndex": "parcel-index.csv",
        "linkRules": ["parcel"],
        "notImprovementTerms": KIT_TERMS,
        "zipPrefix": "9",
        "sources": plan_sources,
    }
    with open(os.path.join(OUT, "plan.json"), "w") as f:
        json.dump(plan, f, indent=2)
    name = "prep-report.json" if not ONLY else f"prep-report-{'-'.join(sorted(ONLY))[:80]}.json"
    with open(os.path.join(OUT, name), "w") as f:
        json.dump(report, f, indent=1)


if __name__ == "__main__":
    main()
