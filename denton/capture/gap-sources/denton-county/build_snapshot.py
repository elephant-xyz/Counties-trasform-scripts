"""Denton County (unincorporated, no DCAD city code) net-new permit snapshots. Stdlib only; run with python3 -I.

Sources (anonymous, public):
  monthly  https://www.dentoncounty.gov/2052/Development-Services-Permit-Reports - "permits issued during the month"
           CSV exports from Civic Access (EnerGov), Jan-Oct 2026 (raw/reports, manifest.jsonl).
           Net-new = permit number NOT in the EnerGov Civic Access harvest selection
           (energov/harvest/denton-county/selection.jsonl): CULV / ROW / EXFL / FLSD / SUBP / RWALL types.
  devapp   https://apps.dentoncounty.gov/DevPermit/ (Blazor "Dev Permit Report", legacy 2005-2023 county permit DB,
           56,691 rows vs 56,500 in DEV_Permits/MapServer/0). Net-new = Permit ID not in that layer. Server-generated
           page CSV exports for every page holding a net-new id are kept in raw/devpermit-app/ (see manifest.jsonl there).

Link (kit v0.203.0): printed Parcel Number / Property Account = DCAD pID present in the nightly-20261130 roll ->
linked (exact_source_parcel_id); else gap_lib.CityRoll ADDR-ONE-PID v1 on unincorporated ('' code) with ZIP check;
otherwise candidates (one in-roll match outside the unincorporated set) / unlinked. Dates never synthesized.

usage: python3 -I build_snapshot.py monthly   (devapp: scan found 0 net-new ids, see raw/devpermit-app/scan-summary.json; not built)
"""
import csv
import glob
import json
import os
import re
import sys
from datetime import date

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
import gap_lib as G  # noqa: E402

PP = G.PERMIT_PORTALS
OBSERVED = date(2026, 11, 30)
ZIP_RE = re.compile(r"\b(\d{5})(?:-\d{4})?\s*$")


def existing_county_links():
    out = set()
    for p in (os.path.join(PP, "snapshots", "denton-county-unincorporated", "linked-permits.jsonl"),
              os.path.join(PP, "snapshots", "denton-county-culverts", "linked-permits.jsonl"),
              os.path.join(PP, "energov", "harvest", "snapshot", "denton-county", "linked-permits.jsonl")):
        if os.path.exists(p):
            for line in open(p):
                r = json.loads(line)
                v = r.get("parcel_identifier") or r.get("parcelIdentifier") or r.get("pID")
                if v:
                    out.add(str(v))
    return out


def link(out, roll, parcel_raw, addr, zip5):
    p = (parcel_raw or "").strip()
    if p.isdigit() and str(int(p)) in roll.all_pids:
        out.update(parcel_identifier=str(int(p)), parcel_identifier_kind="dcad_pid", link_rule="exact_source_parcel_id",
                   link_rule_version="exact DCAD pID printed by the source")
        return None
    if p:
        out["parcel_note"] = "printed parcel not a pID in nightly-20261130"
    L = roll.link(addr, "", zip5)
    out.update(address_key=L["key"], candidate_pids=L["pids"])
    if L["status"] == "linked":
        out.update(parcel_identifier=L["pid"], parcel_identifier_kind="dcad_pid", link_rule="address_one_pid",
                   link_rule_version=G.ADDR_ONE_PID)
        return None
    return {"no_address": "address_not_single_house_number", "not_in_roll": "no_unincorporated_situs_match",
            "multiple_pids": "ambiguous_dcad_situs_match", "zip_differs": "zip_differs_from_situs"}[L["status"]]


def emit(jur, rows, summary_extra, roll):
    prior = existing_county_links()
    targets = G.target_pids("")
    targets_all = G.target_pids()
    linked, cands, unl, reasons = [], [], [], {}
    for out, reason in rows:
        if out.get("parcel_identifier"):
            linked.append(out)
        else:
            out["unlinked_reason"] = reason
            out["parcel_identifier"] = None
            reasons[reason] = reasons.get(reason, 0) + 1
            (cands if reason == "ambiguous_dcad_situs_match" else unl).append(out)
    lp = {r["parcel_identifier"] for r in linked}
    iss = [r["issued_date"]["value"] for r in linked + cands + unl if r["issued_date"].get("value")]
    summary = dict(summary_extra)
    summary.update({
        "dcadRoll": {"file": G.NIGHTLY_1130, "sha256": roll.sha256},
        "counts": {"read": len(rows), "linked": len(linked), "candidates": len(cands), "unlinked": len(unl),
                   "unlinked_by_reason": reasons,
                   "linked_by_rule": {k: sum(1 for r in linked if r["link_rule"] == k)
                                      for k in ("exact_source_parcel_id", "address_one_pid")},
                   "linked_pids": len(lp),
                   "targets_gained_unincorporated": len((lp & targets) - prior),
                   "targets_gained_any_city": len((lp & targets_all) - prior)},
        "coverage": {"issued_date": {"first": min(iss), "last": max(iss)} if iss else None},
    })
    d, s = G.write_snapshot(jur, linked, cands, unl, summary)
    print(d, json.dumps(s["counts"]), json.dumps(s["coverage"]))


def money(v):
    v = (v or "").strip()
    return v or None


def monthly():
    raw = os.path.join(HERE, "raw", "reports")
    man = {json.loads(l)["file"]: json.loads(l) for l in open(os.path.join(raw, "manifest.jsonl"))}
    have = {json.loads(l)["CaseNumber"].strip().upper()
            for l in open(os.path.join(PP, "energov", "harvest", "denton-county", "selection.jsonl"))}
    roll = G.CityRoll({""})
    rows, read, skipped, seen = [], 0, 0, {}
    for fn in sorted(man):
        m = man[fn]
        p = os.path.join(raw, fn)
        if G.sha256_file(p) != m["sha256"]:
            raise SystemExit("sha256 mismatch " + p)
        for i, r in enumerate(csv.DictReader(open(p, encoding="utf-8-sig", newline="")), start=2):
            read += 1
            pn = r["Permit Number"].strip().upper()
            if pn in have:
                skipped += 1
                continue
            if pn in seen:
                seen[pn]["duplicate_in_reports"].append(fn)
                continue
            addr_lines = [x.strip() for x in (r.get("Address") or "").split("\n") if x.strip()]
            site = addr_lines[0] if addr_lines else None
            z = ZIP_RE.search(addr_lines[-1]) if addr_lines else None
            out = {
                "jurisdictionKey": "denton-county-devsvc-monthly-reports", "source_system": "denton-county-civic-access-monthly-csv",
                "source_url": m["url"], "source_page": m.get("page"), "source_dataset_id": "dentoncounty-docctr-%s" % fn,
                "source_fetched_at": m["fetchedAt"], "source_file": p, "source_file_sha256": m["sha256"],
                "source_period": m.get("period"), "source_row_key": "%s!row%d" % (fn, i), "source_row_raw": r,
                "permit_number_raw": r["Permit Number"], "permit_number_normalized": pn,
                "permit_number_normalization": "strip; upper",
                "permit_type": r.get("Permit Type"), "permit_subtype": r.get("Permit Work Class"), "description": None,
                "status": r.get("Permit Status"), "status_evidence_state": "stale",
                "application_date": G.date_field(r.get("Permit Application Date"), "Permit Application Date", OBSERVED),
                "issued_date": G.date_field(r.get("Permit Issue Date"), "Permit Issue Date", OBSERVED),
                "final_date": G.unavailable("monthly CSV has no final date"),
                "expiration_date": G.unavailable("monthly CSV has no expiration date"),
                "address_raw": r.get("Address"), "site_line_raw": site, "site_zip": z.group(1) if z else None,
                "valuation": money(r.get("Permit Valuation")),
                "valuation_evidence_state": "unknown" if money(r.get("Permit Valuation")) in (None, "$0.00") else "confirmed_present",
                "applicant_contact_name_raw": " ".join(x for x in (r.get("Contact First Name"), r.get("Contact Last Name")) if x) or None,
                "contractor_name_raw": None, "contractor_evidence_state": "unavailable",
                "contractor_note": "CSV contact is the permit contact (role not printed); not a contractor attribution",
                "contractor_license": None, "contractor_license_evidence_state": "unavailable",
                "site_parcel_raw": r.get("Parcel Number"), "duplicate_in_reports": [],
                "net_new_basis": "permit number absent from EnerGov Civic Access harvest selection (12,469 numbers)",
            }
            reason = link(out, roll, r.get("Parcel Number"), site, out["site_zip"])
            seen[pn] = out
            rows.append((out, reason))
    emit("denton-county-devsvc-monthly-reports", rows, {
        "routeKey": "denton-county-devsvc-monthly-csv-2026", "adapterKey": "csv-report-bulk-snapshot",
        "dcadIssuerCode": "", "sourceSystem": "denton-county-civic-access-monthly-csv",
        "sourcePages": ["https://www.dentoncounty.gov/2052/Development-Services-Permit-Reports"],
        "netNewRule": "exclude permit numbers already in energov/harvest/denton-county/selection.jsonl",
        "readRows": read, "alreadyInEnerGovHarvest": skipped,
        "knownGaps": ["Page lists only Jan-Oct 2026; earlier monthly CSVs are not linked and the Wayback CDX was offline "
                      "(2026-11-30)"],
    }, roll)


def devapp():
    raw = os.path.join(HERE, "raw", "devpermit-app")
    man = [json.loads(l) for l in open(os.path.join(raw, "manifest.jsonl"))]
    roll = G.CityRoll({""})
    rows, seen = [], {}
    for m in man:
        p = os.path.join(raw, m["file"])
        if G.sha256_file(p) != m["sha256"]:
            raise SystemExit("sha256 mismatch " + p)
        new_ids = set(m["netNewIds"])
        for i, r in enumerate(csv.DictReader(open(p, encoding="utf-8-sig", newline="")), start=2):
            pid_raw = (r.get("Permit ID") or "").strip()
            if pid_raw not in new_ids:
                continue
            key = pid_raw.upper() or "BLANK-%s-%d" % (m["file"], i)
            if key in seen:
                seen[key]["duplicate_rows"].append("%s!row%d" % (m["file"], i))
                continue
            def d(label):
                v = (r.get(label) or "").strip()
                v = re.sub(r"\s+12:00:00 AM$", "", v)
                f = G.date_field(v, label, OBSERVED)
                f["raw"] = r.get(label) or None
                return f
            site = (r.get("Property Situs Address") or "").strip() or None
            out = {
                "jurisdictionKey": "denton-county-devpermit-app", "source_system": "denton-county-devpermit-blazor-app",
                "source_url": "https://apps.dentoncounty.gov/DevPermit/", "source_dataset_id": "devpermit-app-grid-export",
                "source_fetched_at": m["fetchedAt"], "source_file": p, "source_file_sha256": m["sha256"],
                "source_grid_page": m["gridPage"], "source_row_key": "%s!row%d" % (m["file"], i), "source_row_raw": r,
                "permit_number_raw": pid_raw, "permit_number_normalized": key,
                "permit_number_normalization": "strip; upper", "duplicate_rows": [],
                "permit_type": r.get("Permit Type"), "permit_subtype": None, "description": r.get("Comments") or None,
                "status": r.get("Permit Status"), "status_evidence_state": "stale",
                "application_date": d("Date Received"), "issued_date": d("Date Approved"),
                "final_date": {"evidence_state": "unknown", "note": "only a Yes/No 'Final' flag", "raw": r.get("Final"),
                               "source_label": "Final", "value": None},
                "expiration_date": G.unavailable("no expiration field"),
                "address_raw": site, "site_line_raw": site,
                "applicant_name_raw": r.get("Applicant Name") or None, "applicant_company_raw": r.get("Applicant Company") or None,
                "contractor_name_raw": None, "contractor_evidence_state": "unavailable",
                "contractor_note": "applicant only; no contractor role", "contractor_license": None,
                "contractor_license_evidence_state": "unavailable",
                "site_parcel_raw": r.get("Property Account"), "valuation": None, "valuation_evidence_state": "unavailable",
                "net_new_basis": "Permit ID absent from DEV_Permits/MapServer/0 (snapshots/raw/denton-county-dev-permits)",
            }
            reason = link(out, roll, r.get("Property Account"), site, None)
            seen[key] = out
            rows.append((out, reason))
    emit("denton-county-devpermit-app", rows, {
        "routeKey": "denton-county-devpermit-app", "adapterKey": "grid-export-bulk-snapshot", "dcadIssuerCode": "",
        "sourceSystem": "denton-county-devpermit-blazor-app", "sourcePages": ["https://apps.dentoncounty.gov/DevPermit/"],
        "netNewRule": "Permit ID not present in DEV_Permits/MapServer/0 harvest",
        "gridScan": json.load(open(os.path.join(raw, "scan-summary.json"))),
    }, roll)


if __name__ == "__main__":
    {"monthly": monthly, "devapp": devapp}[sys.argv[1]]()
