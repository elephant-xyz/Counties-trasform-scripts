#!/usr/bin/env python3
"""Map an EnerGov city download (energov-permit-download.mjs) to Property Improvement lexicon
blocks, one line per permit: {"parcel": <AIN>, "block": {...}}. Shared rules for LA County
EnerGov cities; EPIC-LA keeps its own mapper (epicla-permit-map.py).

usage: energov-permit-map.py <job dir> <out dir>
Writes <out dir>/mapped.jsonl.gz and <out dir>/map-report.json.

Scope: work on a property. Right-of-way, street-use, parking, event, business-license, address
and records-report cases are skipped. Only full 10-digit, non-placeholder MainParcel values link.
Types or statuses the source does not state (e.g. untyped legacy imports, "History") map to
null, never a guess.
"""
import collections, datetime, glob, gzip, json, os, re, sys

SKIP = re.compile(
    r"\b(ROW|Encroachment|Utility - |Street Closure|Traffic Flow|Construction Bin|Roll-Off|Parking|"
    r"Garage Sale|Block Party|Special Event|Tent Permit|Sound Amplification|Moving Van|Oversize|"
    r"Address (Assignment|Request)|Records Report|Presale|Business Occupancy|Business License|"
    r"Real Estate Inspection|Change of Contractor|Misc- Renewal|Tobacco|Public Art|Work After Hours|"
    r"Pool Draining|Outdoor (Facilities|Salon)|Certificate of Occupancy|Link Permit|Sandblasting|"
    r"Concrete Pour|Scaffolding|Temporary Fencing|Crane Use|Delivery/Hauling|Storage of Materials|"
    r"Equipment/Material Staging|Over Quantitative Discharge|Pedestrian Canopy|Vehicle on The Strand|"
    r"Excavation|Special Inspection)\b", re.I)
UNTYPED = re.compile(r"^(Legacy Permit - Legacy Permit Work Class|Legacy\s*- Legacy|Legacy Permit - Legacy Miscellaneous|"
                     r"Misc Legacy|Investigative Permit|Pre-Existing Records|Miscellaneous Permit|Revision)", re.I)
TYPE_RULES = [  # first match wins, on "<case type> <workclass>"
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
# Untyped legacy rows: only explicit description wording sets a type.
DESC_RULES = [
    (r"\bSOLAR|\bPV\b|PHOTOVOLTAIC", "Solar"),
    (r"\bRE-?\s?ROOF|T/O (COMP|REROOF)|TEAR.?OFF", "Roofing"),
    (r"\bHVAC\b|\bFURNACE|\bA/C\b", "MechanicalHVAC"),
    (r"WATER HEATER", "Plumbing"),
    (r"\bSEWER", "UtilitiesConnection"),
    (r"\bPOOL|\bSPA\b", "PoolSpaInstallation"),
]
# Untyped legacy numbers that are not permits: estimates, inspection requests, public-works jobs.
UNTYPED_SKIP_NUMBER = re.compile(r"^(EST|INSP|PW)\d", re.I)
ACTION_RULES = [
    (r"Remove and Reinstall", "Other"),
    (r"Demo", "Remove"),
    (r"Tear-off and Replace|Re-?roof|Change Out|Replace(ment)?\b(?!/)", "Replacement"),
    (r"^(?!.*(Alter|Remodel|Repair)).*\bAddition\b", "Addition"),
    (r"\bNew\b", "New"),
]
STATUS = {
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
    # "History" (imported legacy rows), "Closed": the source does not say how they ended -> null
}
MIN_DATE, MAX_DATE = "1900-01-01", datetime.date.today().isoformat()


def day(value, counts, name):
    if not value:
        return None
    d = value[:10]
    if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", d) or not (MIN_DATE <= d <= MAX_DATE):
        counts[f"date_quarantined:{name}"] += 1
        return None
    return d


def first(rules, text):
    for pattern, value in rules:
        if re.search(pattern, text, re.I):
            return value
    return None


def main():
    job, out = sys.argv[1], sys.argv[2]
    summary = json.load(open(os.path.join(job, "summary.json")))
    detail_url = summary["api"].rstrip("/") + "/api/energov/permits/permitdetail"
    os.makedirs(out, exist_ok=True)
    counts = collections.Counter()
    tmp = os.path.join(out, "mapped.jsonl.gz.tmp")
    with gzip.open(tmp, "wt") as w:
        for page in sorted(glob.glob(os.path.join(job, "pages", "*.jsonl.gz"))):
            for line in gzip.open(page, "rt"):
                if not line.strip():
                    continue
                row = json.loads(line)
                counts["rows"] += 1
                case_type = re.sub(r"^\s*-\s*", "", row.get("CaseType") or "").strip()
                text = f"{case_type} {row.get('CaseWorkclass') or ''}"
                if SKIP.search(text):
                    counts["skipped_not_property_work"] += 1
                    counts[f"skipped:{case_type}"] += 1
                    continue
                parcel = re.sub(r"\D", "", row.get("MainParcel") or "")
                if not re.fullmatch(r"\d{10}", parcel) or re.fullmatch(r"0+|9+", parcel):
                    counts["unlinked_no_full_parcel"] += 1
                    continue
                if UNTYPED.search(case_type):
                    if UNTYPED_SKIP_NUMBER.match(row["CaseNumber"].strip()):
                        counts["skipped_untyped_estimate_inspection_pw"] += 1
                        continue
                    itype = first(DESC_RULES, row.get("Description") or "")
                    counts["untyped_typed_from_description" if itype else "untyped_left_null"] += 1
                else:
                    itype = first(TYPE_RULES, text)
                if itype is None:
                    counts[f"type_null:{case_type}"] += 1
                status = STATUS.get((row.get("CaseStatus") or "").strip())
                if status is None:
                    counts[f"status_null:{row.get('CaseStatus')}"] += 1
                block = {
                    "source_http_request": {
                        "method": "POST", "url": detail_url,
                        "headers": {"content-type": "application/json"},
                        "json": {"EntityId": row["CaseId"], "ModuleId": 2},
                    },
                    "request_identifier": row["CaseNumber"].strip(),
                    "permit_number": row["CaseNumber"].strip(),
                    "permit_required": True,
                    "improvement_type": itype,
                    "improvement_action": first(ACTION_RULES, text),
                    "improvement_status": status,
                    "contractor_type": None,
                    "application_received_date": day(row.get("ApplyDate"), counts, "applied"),
                    "permit_issue_date": day(row.get("IssueDate"), counts, "issued"),
                    "final_inspection_date": day(row.get("FinalDate"), counts, "final") if status == "Completed" else None,
                    "completion_date": day(row.get("CompleteDate"), counts, "complete"),
                }
                counts[f"type:{itype}"] += 1
                counts[f"status:{status}"] += 1
                w.write(json.dumps({"parcel": parcel, "block": block}) + "\n")
                counts["mapped"] += 1
    os.replace(tmp, os.path.join(out, "mapped.jsonl.gz"))
    report = dict(sorted(counts.items()))
    with open(os.path.join(out, "map-report.json"), "w") as f:
        json.dump(report, f, indent=1)
    print(json.dumps({k: v for k, v in report.items() if not k.startswith(("skipped:", "type_null:"))}, indent=1))
    print("type_null:", sorted(((v, k) for k, v in report.items() if k.startswith("type_null:")), reverse=True)[:12])


if __name__ == "__main__":
    main()
