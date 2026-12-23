#!/usr/bin/env python3
"""Map downloaded EPIC-LA (LA County Public Works, Tyler EnerGov) permit rows to Property
Improvement lexicon blocks, one line per permit: {"parcel": <AIN>, "block": {...}}.

usage: epicla-permit-map.py <epicla job dir> <out dir>
Writes <out dir>/mapped.jsonl.gz and <out dir>/epicla-map-report.json.

Scope: building-and-safety work on a property. Road, flood-channel, film, sidewalk-vending,
outdoor-dining, debris-program, recycling-deposit and property-report records are not property
improvements and are skipped (counted in the report). Only rows whose MainParcel is a full
10-digit AIN are linked; the lexicon builder further keeps only published parcels.
Anything not listed in the tables maps to null, never a guess.
"""
import collections, datetime, glob, gzip, json, os, re, sys

DETAIL_URL = ("https://losangelescountyca-energovweb.tylerhost.net/apps/selfservice"
              "/api/energov/permits/permitdetail")

# Case-type families (city suffixes such as "– City of Westlake Village" are stripped first).
SKIP = re.compile(
    r"^(Express Utility Permit|Blanket Utility Permit|Road |Flood |Film|Express Flood Film"
    r"|Construction and Demolition|C&D Final Compliance|Sidewalk Vending|COVID-19|Annual "
    r"|Property Report|Eaton & Palisades Fire Debris|Fire Debris Removal"
    r"|General Occupant Load|Unincorporated Building General - Lot Line Adjustment)")
TYPE_RULES = [  # first match wins, on the base case type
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
# Workclass -> improvement_action; combined classes ("Addition/Alteration", "Repair/Replacement")
# do not say which one, so they stay null.
ACTION = {
    "New": "New", "Tract Home": "New", "New Single Family/Duplex": "New",
    "Demolition": "Remove", "Rebuild Project": "Replacement",
}
STATUS = {
    "Finaled": "Completed", "Issued": "Permitted",
    "Void": "Cancelled", "Canceled": "Cancelled", "Expired": "Cancelled", "Denied": "Cancelled",
    "In Review": "Planned", "New": "Planned", "New - Online": "Planned",
    "Waiting for Applicant": "Planned", "Approved Pending Clearances": "Planned",
    "Approved Ready for Permit": "Planned", "On Hold": "OnHold",
    # "Exempt", "Zoning Cleared": no defensible lexicon status -> null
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


def base_type(case_type):
    return re.split(r"\s+[–-]\s+City of ", case_type or "")[0].strip()


def improvement_type(row, base, counts):
    text = row.get("Description") or ""
    if re.match(r"^(Residential|Multifamily|Commercial|Mixed Use|Hotel/Motel)\b.*Repair/Replacement", base) \
            and ROOF_TEXT.search(text):
        return "Roofing"
    for pattern, value in TYPE_RULES:
        if re.search(pattern, base):
            return value
    counts[f"type_unmapped:{base}"] += 1
    return None


def block(row, base, counts):
    status = STATUS.get(row["CaseStatus"])
    if status is None:
        counts[f"status_null:{row['CaseStatus']}"] += 1
    final = day(row.get("FinalDate"), counts, "final") if row["CaseStatus"] == "Finaled" else None
    if row.get("FinalDate") and row["CaseStatus"] != "Finaled":
        counts["final_date_dropped_not_finaled"] += 1
    b = {
        "source_http_request": {
            "method": "POST",
            "url": DETAIL_URL,
            "headers": {"content-type": "application/json"},
            "json": {"EntityId": row["CaseId"], "ModuleId": 2},
        },
        "request_identifier": row["CaseNumber"],
        "permit_number": row["CaseNumber"],
        "permit_required": True,
        "improvement_type": improvement_type(row, base, counts),
        "improvement_action": ACTION.get((row.get("CaseWorkclass") or "").strip()),
        "improvement_status": status,
        "contractor_type": None,
        "application_received_date": day(row.get("ApplyDate"), counts, "applied"),
        "permit_issue_date": day(row.get("IssueDate"), counts, "issued"),
        "final_inspection_date": final,
        "completion_date": day(row.get("CompleteDate"), counts, "complete"),
        "is_disaster_recovery": True if base.startswith("County Disaster Recovery") else None,
    }
    counts[f"type:{b['improvement_type']}"] += 1
    counts[f"status:{status}"] += 1
    return b


def main():
    job, out = sys.argv[1], sys.argv[2]
    os.makedirs(out, exist_ok=True)
    counts = collections.Counter()
    tmp = os.path.join(out, "mapped.jsonl.gz.tmp")
    with gzip.open(tmp, "wt") as w:
        for page in sorted(glob.glob(os.path.join(job, "pages", "*.jsonl.gz"))):
            for line in gzip.open(page, "rt"):
                row = json.loads(line)
                counts["rows"] += 1
                base = base_type(row.get("CaseType"))
                if SKIP.match(base):
                    counts["skipped_not_property_work"] += 1
                    counts[f"skipped:{base}"] += 1
                    continue
                parcel = re.sub(r"\D", "", row.get("MainParcel") or "")
                if not re.fullmatch(r"\d{10}", parcel) or re.fullmatch(r"0+|9+", parcel):
                    counts["unlinked_no_full_parcel"] += 1
                    continue
                w.write(json.dumps({"parcel": parcel, "block": block(row, base, counts)}) + "\n")
                counts["mapped"] += 1
    os.replace(tmp, os.path.join(out, "mapped.jsonl.gz"))
    report = dict(sorted(counts.items()))
    with open(os.path.join(out, "epicla-map-report.json"), "w") as f:
        json.dump(report, f, indent=1)
    print(json.dumps({k: v for k, v in report.items() if not k.startswith("skipped:")}, indent=1))


if __name__ == "__main__":
    main()
