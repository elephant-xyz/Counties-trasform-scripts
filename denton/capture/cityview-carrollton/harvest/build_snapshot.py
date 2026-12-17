#!/usr/bin/env python3
"""Build the kit bulk snapshot for Carrollton from a finished property-page harvest.

Reads   <harvest>/seed.csv, status/<pID>.json, extracted/<pID>.json
Writes  <harvest>/snapshot/carrollton/linked-permits.jsonl
        <harvest>/snapshot/carrollton/summary.json

Rules (kit v0.203.0, county-permit-adapter + permit-evidence-preflight):
  - only parcels with status 'done' contribute linked permits; a permit is linked only
    because it is listed on the requested parcel's own property page (page parcel == pID
    was checked at harvest time and is re-checked here);
  - parcel_mismatch / no_page / failed / missing parcels are counted, never linked;
  - the property page shows only 'Date Issued'. It is parsed strictly (MM/DD/YYYY, real
    calendar day, year >= 1900, not after the capture day). Anything else is kept raw and
    marked invalid_quarantined with issue_date = null. A blank value is 'unknown' (a blank
    listing column is not proof of absence). No date is ever synthesized;
  - fields the property page cannot show (application/final/expiration dates, contractor,
    valuation) are 'unknown' or 'unavailable', never empty.

Usage: python3 -I build_snapshot.py [--harvest DIR] [--require-complete]
"""
import argparse
import collections
import csv
import datetime
import hashlib
import json
import os
import re
import sys

JKEY = "carrollton"


def utcnow():
    return datetime.datetime.now(datetime.timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def parse_issue(raw, captured_at):
    if raw is None or not raw.strip():
        return None, "unknown", None
    v = raw.strip()
    m = re.fullmatch(r"(\d{1,2})/(\d{1,2})/(\d{4})", v)
    if not m:
        return None, "invalid_quarantined", "unparseable date format"
    mo, d, y = int(m.group(1)), int(m.group(2)), int(m.group(3))
    try:
        dt = datetime.date(y, mo, d)
    except ValueError:
        return None, "invalid_quarantined", "not a calendar date"
    if y < 1900:
        return None, "invalid_quarantined", "year before 1900"
    cap = datetime.date.fromisoformat(captured_at[:10])
    if dt > cap:
        return None, "invalid_quarantined", "after capture date"
    return dt.isoformat(), "confirmed_present", None


def blank(v):
    return v is None or not str(v).strip()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--harvest", default=os.path.dirname(os.path.abspath(__file__)))
    ap.add_argument("--require-complete", action="store_true")
    a = ap.parse_args()
    H = os.path.abspath(a.harvest)
    with open(os.path.join(H, "seed.csv"), newline="") as f:
        seed = [r["pID"].strip() for r in csv.DictReader(f)]
    seed = sorted(set(seed), key=int)
    out_dir = os.path.join(H, "snapshot", JKEY)
    os.makedirs(out_dir, exist_ok=True)
    by_status = collections.Counter()
    unlinked = []
    states = collections.defaultdict(collections.Counter)
    quarantined = []
    counts = collections.Counter()
    last_capture = None
    tmp = os.path.join(out_dir, "linked-permits.jsonl.tmp")
    h = hashlib.sha256()
    with open(tmp, "w", encoding="utf-8") as out:
        for pid in seed:
            sp = os.path.join(H, "status", pid + ".json")
            if not os.path.exists(sp):
                by_status["not_harvested"] += 1
                continue
            st = json.load(open(sp))
            s = st.get("status")
            by_status[s] += 1
            if st.get("capturedAt") and (last_capture is None or st["capturedAt"] > last_capture):
                last_capture = st["capturedAt"]
            if s != "done":
                unlinked.append({"pID": pid, "status": s, "reason": st.get("reason"),
                                 "permitCount": st.get("permitCount", 0), "rawSha256": st.get("rawSha256")})
                if s == "parcel_mismatch":
                    counts["unlinkedPermits"] += st.get("permitCount", 0)
                continue
            ex = json.load(open(os.path.join(H, "extracted", pid + ".json")))
            if ex.get("parcelNumber") != pid or ex.get("rawSha256") != st.get("rawSha256"):
                by_status["done"] -= 1
                by_status["inconsistent"] += 1
                unlinked.append({"pID": pid, "status": "inconsistent", "reason": "extracted/status disagree on parcel or raw hash"})
                continue
            counts["parcelsWithPermits"] += 1 if ex["permits"] else 0
            seen_num = collections.Counter()
            for p in ex["permits"]:
                num = p.get("permitNumber")
                seen_num[num] += 1
                key = "%s:%s:%s" % (JKEY, pid, num) + ("#%d" % seen_num[num] if seen_num[num] > 1 else "")
                iso, ist, why = parse_issue(p.get("dateIssuedRaw"), ex["capturedAt"])
                ev = {
                    "permit_number": "confirmed_present" if not blank(num) else "unknown",
                    "permit_type": "confirmed_present" if not blank(p.get("type")) else "unknown",
                    "work_class": "confirmed_present" if not blank(p.get("workClass")) else "unknown",
                    "permit_status": "confirmed_present" if not blank(p.get("status")) else "unknown",
                    "sub_type": "confirmed_present" if not blank(p.get("subType")) else "unknown",
                    "description": "confirmed_present" if not blank(p.get("description")) else "unknown",
                    "issue_date": ist,
                    "application_date": "unknown",
                    "final_date": "unknown",
                    "expiration_date": "unknown",
                    "contractor": "unavailable",
                    "valuation": "unavailable",
                }
                for k, v in ev.items():
                    states[k][v] += 1
                rec = {
                    "record_key": key,
                    "jurisdiction_key": JKEY,
                    "parcel_identifier": pid,
                    "permit_number": num,
                    "permit_type": p.get("type") or None,
                    "work_class": p.get("workClass") or None,
                    "permit_status": p.get("status") or None,
                    "sub_type": p.get("subType") or None,
                    "description": p.get("description") or None,
                    "issue_date": iso,
                    "issue_date_raw": p.get("dateIssuedRaw"),
                    "issue_date_label": "Date Issued",
                    "issue_date_quarantine_reason": why,
                    "evidence_states": ev,
                    "link_state": "linked",
                    "link_evidence": "listed on the requested parcel's own CityView property page (page parcel == pID)",
                    "source_url": ex["sourceUrl"],
                    "detail_url": ("https://cityserve.cityofcarrollton.com" + p["detailPath"]) if p.get("detailPath") else None,
                    "raw_sha256": ex["rawSha256"],
                    "captured_at": ex["capturedAt"],
                    "row_index": p.get("rowIndex"),
                    "parser_version": ex.get("parserVersion"),
                    "source_cells": p.get("cells"),
                    "source_details": p.get("details"),
                }
                if ist == "invalid_quarantined":
                    quarantined.append({"record_key": key, "raw": p.get("dateIssuedRaw"), "reason": why})
                line = json.dumps(rec, ensure_ascii=False, sort_keys=True) + "\n"
                b = line.encode("utf-8")
                h.update(b)
                out.write(line)
                counts["linkedPermits"] += 1
    final = os.path.join(out_dir, "linked-permits.jsonl")
    os.replace(tmp, final)
    pending = by_status["not_harvested"] + by_status["failed"]
    complete = pending == 0
    summary = {
        "jurisdictionKey": JKEY,
        "routeKey": "cityview/property-review",
        "adapterKey": "cityview",
        "county": "denton-tx",
        "countyFips": "48121",
        "snapshotSha256": h.hexdigest(),
        "completedAt": utcnow(),
        "lastCaptureAt": last_capture,
        "harvestComplete": complete,
        "counts": {
            "seedParcels": len(seed),
            "parcelsByStatus": dict(by_status),
            "parcelsWithPermits": counts["parcelsWithPermits"],
            "linkedPermits": counts["linkedPermits"],
            "unlinkedPermitsOnMismatchedPages": counts["unlinkedPermits"],
            "issueDateQuarantined": len(quarantined),
        },
        "evidenceStateCounts": {k: dict(v) for k, v in states.items()},
        "quarantinedIssueDates": quarantined[:1000],
        "unlinkedParcels": unlinked,
        "notes": [
            "Property-page pass only; detail pages were not fetched.",
            "Contractor/licence and valuation are not shown anonymously (unavailable); no contractor, company or licence edges.",
        ],
    }
    with open(os.path.join(out_dir, "summary.json.tmp"), "w") as f:
        json.dump(summary, f, indent=1)
    os.replace(os.path.join(out_dir, "summary.json.tmp"), os.path.join(out_dir, "summary.json"))
    print(json.dumps({k: summary[k] for k in ("snapshotSha256", "completedAt", "harvestComplete", "counts")}))
    if a.require_complete and not complete:
        print("harvest incomplete: %d parcels pending (failed or not harvested)" % pending, file=sys.stderr)
        sys.exit(2)


if __name__ == "__main__":
    main()
