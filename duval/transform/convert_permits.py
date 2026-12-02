#!/usr/bin/env python3
"""Jacksonville BID "All Permits" pages -> lexicon per-property directories, Property_Improvement group.

One directory per published Duval parcel that has >= 1 permit. Each carries the parcel's published
Seed (exact blocks from the published `county` archive, so the property CID is the same) and one
property_improvement per permit. No contractor / company / person / licence / owner data is written:
the layer prints no state licence number, so there is no DBPR search key (and the team decision of
2026-11-14 in county-repair-job/transforms/permits-common.mjs says the same).

Usage: convert_permits.py <raw-dir (pages/, receipts.jsonl)> <identity.jsonl> <out-dir> <seed-cid> <pi-cid> [--snapshot-date YYYY-MM-DD]
Writes <out-dir>/properties/<parcel>/*.json, <out-dir>/unjoined.ndjson.gz, <out-dir>/convert-summary.json
"""
import collections, datetime, gzip, json, os, re, shutil, sys

raw_dir, identity_path, out_dir, SEED, PI = sys.argv[1:6]
snapshot_date = sys.argv[sys.argv.index("--snapshot-date") + 1] if "--snapshot-date" in sys.argv else datetime.date.today().isoformat()

# ---- source code tables (BID map app: maps.coj.net/bid/default.aspx option lists and js/misc.js getStatus) ----
PERMIT_TYPE = {1: "Building", 2: "Mechanical", 3: "Electrical", 4: "Plumbing", 5: "Sign", 6: "Mobile Home Permit",
               7: "Site Clearing or Tree Removal", 8: "Roofing", 9: "Fire", 10: "Right Of Way Permit"}
STATUS = {36: "Waiting", 157: "Intake", 159: "Agency Review", 161: "Pending Review Payment", 133: "In Review",
          140: "Return For Corrections", 134: "Approved Pending Payment", 158: "Agency Not Approved", 12: "Active",
          136: "Re-Open", 152: "Suspended", 137: "Work Stopped", 21: "Canceled", 23: "Finalized",
          139: "Finalized - NIF", 22: "Expired", 15: "Inspection"}
# source status -> lexicon improvement_status. Absent (Expired, Agency Not Approved, and codes the source
# app does not name: 135, 30, 234, 24, 268, 222, 269, 221, 25) -> null.
STATUS_MAP = {23: "Completed", 139: "Completed", 12: "Permitted", 136: "Permitted", 15: "InProgress",
              36: "Planned", 157: "Planned", 159: "Planned", 161: "Planned", 133: "Planned", 140: "Planned",
              134: "Planned", 152: "OnHold", 137: "OnHold", 21: "Cancelled"}
FINAL = {23, 139}
TRADE_TYPE = {2: "MechanicalHVAC", 3: "Electrical", 4: "Plumbing", 6: "MobileHomeRV", 8: "Roofing",
              9: "FireProtectionSystem", 10: "RightOfWayPermit"}  # 5 Sign: no lexicon value -> null
WORK_TYPE = {"Roof": "Roofing", "Swimming Pool": "PoolSpaInstallation", "Demolition": "Demolition",
             "Swimming Pool Demolition": "Demolition", "Addition": "BuildingAddition",
             "Window/Door Replacement": "ExteriorOpeningsAndFinishes",
             "Siding Installation/Repair": "ExteriorOpeningsAndFinishes", "Solar": "Solar",
             "Move Bldg Within Duval": "StructureMove", "Move Bldg Into Duval": "StructureMove",
             "Move Bldg Out Of Duval": "StructureMove", "Relocate": "StructureMove",
             "Tenant Build-Out": "CommercialConstruction", "Shell Building": "CommercialConstruction",
             "Mobile Home": "MobileHomeRV", "Mobile Home - Replacement": "MobileHomeRV",
             "Mobile Home - New": "MobileHomeRV", "Mobile Home Parks": "MobileHomeRV", "RV Parks &Camps": "MobileHomeRV"}
NEW_BUILDING = {"New Building", "Accessory Dwelling Unit", "Accessory Dwelling Unit - Attached"}
VEGETATION = {"Tree Removal", "Under Brushing", "Pine Harvest"}
# action: only where the source work type states it, and only on the permit types where TypeOfWork
# describes the permitted work itself (on trade permits it describes the building, not the work).
ACTION = {"New Building": "New", "Mobile Home - New": "New", "New Sign": "New", "Accessory Dwelling Unit": "New",
          "Accessory Dwelling Unit - Attached": "New", "Shell Building": "New", "Addition": "Addition",
          "Alterations & Repairs": "Alteration", "Tenant Build-Out": "Alteration", "Converting Use": "Alteration",
          "Window/Door Replacement": "Replacement", "Mobile Home - Replacement": "Replacement",
          "Demolition": "Remove", "Swimming Pool Demolition": "Remove", "Removal": "Remove", "Tree Removal": "Remove",
          "Repair/Maintenance": "Repair", "Rebuild": "Replacement"}
ACTION_TYPES = {1, 5, 6, 7}


def improvement_type(tid, work, use):
    if tid == 1:
        if work in WORK_TYPE:
            return WORK_TYPE[work]
        if work in NEW_BUILDING:
            return {"Residential": "ResidentialConstruction", "Non-Residential": "CommercialConstruction"}.get(use, "GeneralBuilding")
        return "GeneralBuilding"
    if tid == 7:
        return "VegetationRemoval" if work in VEGETATION else "SiteDevelopment"
    if tid == 3 and work == "Solar":
        return "Solar"
    return TRADE_TYPE.get(tid)


EPOCH = datetime.datetime(1970, 1, 1)


def day(ms):
    """ArcGIS epoch ms (wall-clock time stored as UTC) -> ISO date, or None."""
    if ms is None:
        return None
    try:
        return (EPOCH + datetime.timedelta(milliseconds=ms)).date().isoformat()
    except (OverflowError, ValueError):
        return None


stats = collections.Counter()
quarantine = collections.Counter()
BULK_DAYS = {}


def valid_day(d, field):
    if d is None:
        return None
    if d < "1900-01-01" or d > snapshot_date:
        quarantine[field + ":out_of_range"] += 1
        return None
    return d


def build(a, request):
    tid, st, work, use = a.get("PermitTypeID"), a.get("Status"), a.get("TypeOfWork"), a.get("ProposedUseDesc")
    applied = valid_day(day(a.get("DateEntered")), "DateEntered")
    issued = valid_day(day(a.get("PaidDay")), "PaidDay")
    updated = valid_day(day(a.get("DateUpdated")), "DateUpdated")
    insp = valid_day(day(a.get("DateLastInspection")), "DateLastInspection")
    final = st in FINAL
    if final and updated and updated in BULK_DAYS:
        # the record's last-update stamp is a system bulk update (migration), not this permit's close date
        quarantine["DateUpdated:bulk_stamp_day"] += 1; updated = None
    finaled = insp if final else None
    closed = updated if final else None
    completed = (insp or updated) if final else None
    # chronology: a final / close / completion date before the application date is not usable
    if applied:
        if issued and issued < applied:
            quarantine["PaidDay:before_application"] += 1; issued = None
        if finaled and finaled < applied:
            quarantine["DateLastInspection:before_application"] += 1; finaled = None
        if closed and closed < applied:
            quarantine["DateUpdated:before_application"] += 1; closed = None
        if completed and completed < applied:
            completed = closed  # fall back to the close date when it is itself valid, else null
    itype = improvement_type(tid, work, use)
    status = STATUS_MAP.get(st)
    action = ACTION.get(work) if tid in ACTION_TYPES else None
    number = (a.get("FullPermitNumber") or "").strip() or None
    stats["type:" + str(itype)] += 1; stats["status:" + str(status)] += 1; stats["action:" + str(action)] += 1
    if itype is None: stats["unmapped_type_source:%s/%s" % (PERMIT_TYPE.get(tid, tid), work)] += 1
    if status is None: stats["unmapped_status_source:%s" % STATUS.get(st, st)] += 1
    for k, v in (("no_permit_number", number), ("no_application_date", applied), ("no_issue_date", issued),
                 ("no_completion_date", completed)):
        if v is None: stats[k] += 1
    rec = {"source_http_request": request, "request_identifier": str(a["RecordID"]), "permit_number": number,
           "improvement_type": itype, "improvement_status": status}
    if action: rec["improvement_action"] = action
    rec["completion_date"] = completed
    rec["contractor_type"] = None
    rec["permit_required"] = True
    if applied: rec["application_received_date"] = applied
    if issued: rec["permit_issue_date"] = issued
    if finaled: rec["final_inspection_date"] = finaled
    if closed: rec["permit_close_date"] = closed
    return rec, (applied or "", a["RecordID"]), (applied, issued, completed)


def source_request(receipt):
    # The public map proxy takes the target service as a bare query-string key (duval.ashx?<service>/query);
    # the lexicon url pattern has no query string, so it is carried as a key with an empty value.
    base, _, service = receipt["url"].partition("?")
    return {"method": "POST", "url": base, "multiValueQueryString": {service: [""]},
            "headers": {"content-type": "application/x-www-form-urlencoded"}, "body": receipt["body"]}


link = lambda f: {"/": "./" + f}

# ---- identity ----
identity = {}
with open(identity_path) as f:
    for line in f:
        r = json.loads(line)
        identity[r["parcel_identifier"]] = r
print("published parcels", len(identity), flush=True)

# ---- read pages ----
receipts = {}
for line in open(os.path.join(raw_dir, "receipts.jsonl")):
    r = json.loads(line); receipts[r["file"]] = r  # last line wins if a page was re-fetched
# pre-pass: days on which the source stamped DateUpdated on finalized permits in bulk (system migrations).
# A day counts as a bulk-stamp day when it carries more than max(3000, 10 x the median day) finalized permits.
_dayc = collections.Counter()
for name in sorted(receipts):
    for ft in json.load(gzip.open(os.path.join(raw_dir, "pages", name)))["features"]:
        a = ft["attributes"]
        if a.get("Status") in FINAL and a.get("DateUpdated") is not None:
            _dayc[day(a["DateUpdated"])] += 1
_vals = sorted(_dayc.values())
_median = _vals[len(_vals) // 2] if _vals else 0
BULK_THRESHOLD = max(3000, 10 * _median)
BULK_DAYS = {d: n for d, n in _dayc.items() if n > BULK_THRESHOLD}
print("bulk-stamp days", BULK_DAYS, "median day", _median, flush=True)
by_parcel = collections.defaultdict(list)
seen = {}
RE_OK = re.compile(r"^\d{6}[ -]?\d{4}$")
os.makedirs(out_dir, exist_ok=True)
unjoined = gzip.open(os.path.join(out_dir, "unjoined.ndjson.gz"), "wt")
dates = {"application": [None, None], "issue": [None, None], "completion": [None, None]}
city = collections.Counter(); updated_days = collections.Counter()
for name in sorted(receipts):
    rc = receipts[name]
    request = source_request(rc)
    doc = json.load(gzip.open(os.path.join(raw_dir, "pages", name)))
    for ft in doc["features"]:
        a = ft["attributes"]; stats["source_records"] += 1
        rid = a.get("RecordID")
        if rid is None:
            stats["dropped_no_record_id"] += 1; continue
        if rid in seen:
            stats["duplicate_record_id"] += 1; continue
        seen[rid] = 1
        re_raw = a.get("RE")
        re_ = (re_raw or "").strip()
        if not re_:
            reason = "no_re_number"
        elif not RE_OK.match(re_):
            reason = "malformed_re_number"
        else:
            pid = re.sub(r"\D", "", re_) + "R"
            reason = None if pid in identity else "re_not_in_published_county_group"
        if reason:
            stats["unjoined:" + reason] += 1
            unjoined.write(json.dumps({"reason": reason, "RecordID": rid, "RE": re_raw,
                                       "FullPermitNumber": a.get("FullPermitNumber"), "page": name}) + "\n")
            continue
        rec, sort, (ap, iss, comp) = build(a, request)
        for k, v in (("application", ap), ("issue", iss), ("completion", comp)):
            if v:
                d = dates[k]
                if d[0] is None or v < d[0]: d[0] = v
                if d[1] is None or v > d[1]: d[1] = v
        if a.get("Status") in FINAL and a.get("DateUpdated") is not None: updated_days[day(a["DateUpdated"])] += 1
        city[a.get("CITY")] += 1
        by_parcel[pid].append((sort, rec))
unjoined.close()
print("source records", stats["source_records"], "parcels with permits", len(by_parcel), flush=True)

# ---- write ----
props = os.path.join(out_dir, "properties")
shutil.rmtree(props, ignore_errors=True); os.makedirs(props)
dump = lambda o: json.dumps(o, separators=(",", ":"), ensure_ascii=False) + "\n"
files = permits = 0; maxp = 0; muni = collections.Counter()
for n_done, pid in enumerate(sorted(by_parcel)):
    idn = identity[pid]; ps = sorted(by_parcel[pid], key=lambda x: x[0])
    d = os.path.join(props, pid); os.mkdir(d)
    out = {"parcel.json": idn["parcel"] + "\n", "address.json": idn["address"] + "\n", "property.json": idn["property"] + "\n",
           "relationship_address_parcel.json": dump({"from": link("address.json"), "to": link("parcel.json")}),
           SEED + ".json": dump({"label": "Seed", "relationships": {"address_has_parcel": link("relationship_address_parcel.json")}})}
    rels = []
    for k, (_, rec) in enumerate(ps, 1):
        out["property_improvement_%d.json" % k] = dump(rec)
        out["relationship_property_property_improvement_%d.json" % k] = dump({"from": link("property.json"), "to": link("property_improvement_%d.json" % k)})
        rels.append(link("relationship_property_property_improvement_%d.json" % k))
    out[PI + ".json"] = dump({"label": "Property Improvement", "relationships": {"property_has_property_improvement": rels}})
    for fn, body in out.items():
        with open(os.path.join(d, fn), "w") as fh:
            fh.write(body)
    files += len(out); permits += len(ps); maxp = max(maxp, len(ps))
    muni[json.loads(idn["address"]).get("city_name")] += len(ps)
    if n_done % 50000 == 0: print("written", n_done, flush=True)

summary = {"snapshot_date": snapshot_date, "source_records": stats["source_records"],
           "duplicate_record_id": stats["duplicate_record_id"], "dropped_no_record_id": stats["dropped_no_record_id"],
           "unjoined": {k[9:]: v for k, v in stats.items() if k.startswith("unjoined:")},
           "permits_written": permits, "properties_written": len(by_parcel), "files_written": files,
           "max_permits_on_a_parcel": maxp, "date_ranges": dates,
           "improvement_type": {k[5:]: v for k, v in stats.items() if k.startswith("type:")},
           "improvement_status": {k[7:]: v for k, v in stats.items() if k.startswith("status:")},
           "improvement_action": {k[7:]: v for k, v in stats.items() if k.startswith("action:")},
           "unmapped_type_source": dict(collections.Counter({k[21:]: v for k, v in stats.items() if k.startswith("unmapped_type_source:")}).most_common()),
           "unmapped_status_source": dict(collections.Counter({k[23:]: v for k, v in stats.items() if k.startswith("unmapped_status_source:")}).most_common()),
           "missing": {k: stats[k] for k in ("no_permit_number", "no_application_date", "no_issue_date", "no_completion_date")},
           "quarantined_dates": dict(quarantine),
           "permits_by_layer_city": dict(city.most_common()), "permits_by_published_situs_city": dict(muni.most_common()),
           "finalized_dateupdated_top_days": updated_days.most_common(15),
           "bulk_stamp_days_quarantined": BULK_DAYS, "bulk_stamp_threshold": BULK_THRESHOLD, "finalized_dateupdated_median_day": _median,
           "seed_group": SEED, "property_improvement_group": PI}
json.dump(summary, open(os.path.join(out_dir, "convert-summary.json"), "w"), indent=1)
print(json.dumps({k: summary[k] for k in ("source_records", "permits_written", "properties_written", "files_written", "unjoined")}))
