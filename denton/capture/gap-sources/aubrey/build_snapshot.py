"""Aubrey (DCAD C01) GovQA "Building Permit Monthly List" -> snapshots/aubrey-govqa-permit-lists/.

Source: https://aubreytx.govqa.us/WEBAPP/_rs/BusinessDisplay.aspx?sSessionID=&did=2&cat=0 (anonymous records
library; harvest_govqa.py). Each file is a "PROJECT VALUATION AND FEE REPORT" (issued-date range = one month, 2026).
Rows are fixed-width text: PROJECT, ISSUE DATE, NAME, LOCATION, CONTRACTOR (short code), DESCRIPTION, PROJ TYPE.
Check: "NUMBER OF PROJECTS: N" must equal the parsed rows of that file or the build fails.

Link: no parcel id is printed -> ADDR-ONE-PID v1 (gap_lib.CityRoll, nightly-20261130, issuer C01; no ZIP printed).
An address that resolves to one pID only in the unincorporated roll (Aubrey ETJ/MUD) is a candidate, never a link.

usage: <python3 with pypdf> -I build_snapshot.py      (e.g. ../../snapshots/.venv/bin/python3)
"""
import json
import os
import re
import sys
from datetime import date

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
import gap_lib as G  # noqa: E402

JUR = "aubrey-govqa-permit-lists"
CITY = "C01"
RAW = os.path.join(HERE, "raw", "govqa")
ROW = re.compile(r"^(\d{8}) ")
TOTAL = re.compile(r"NUMBER OF PROJECTS:\s+(\d+)")
COLS = (("project", 0, 12), ("issued", 12, 24), ("name", 24, 53), ("location", 53, 82), ("contractor", 82, 94),
        ("description", 94, 122), ("type", 122, None))


def text_of(pdf):
    import pypdf
    return [(i, p.extract_text() or "") for i, p in enumerate(pypdf.PdfReader(pdf).pages, start=1)]


def main():
    idx = [json.loads(l) for l in open(os.path.join(RAW, "index.jsonl"))]
    roll = G.CityRoll({CITY, ""})
    targets = G.target_pids(CITY)
    dcad = G.dcad_permit_numbers(CITY)
    observed = date(2026, 11, 30)
    recs, checks, read = {}, {}, 0
    for m in idx:
        p = os.path.join(RAW, m["file"])
        if G.sha256_file(p) != m["sha256"]:
            raise SystemExit("sha256 mismatch " + p)
        rows, tot = [], None
        for pg, t in text_of(p):
            for ln in t.split("\n"):
                if ROW.match(ln):
                    rows.append((pg, ln.rstrip()))
                mt = TOTAL.search(ln)
                if mt:
                    tot = int(mt.group(1))
        if tot != len(rows):
            raise SystemExit("count check failed %s: report %s parsed %d" % (m["file"], tot, len(rows)))
        checks[m["file"]] = {"period": m["period"], "report_total": tot, "parsed": len(rows)}
        for pg, ln in rows:
            read += 1
            f = {k: ln[a:b].strip() if b else ln[a:].strip() for k, a, b in COLS}
            k = f["project"]
            if k in recs:
                recs[k]["dupes"].append(m["file"])
                continue
            recs[k] = {"f": f, "ln": ln, "pg": pg, "m": m, "dupes": []}
    linked, cands, unl, reasons, issued_vals = [], [], [], {}, []
    gained = set()
    for k, e in recs.items():
        f, m = e["f"], e["m"]
        iss = G.date_field(f["issued"], "ISSUE DATE", observed)
        if iss["value"]:
            issued_vals.append(iss["value"])
        dm = dcad.get(k)
        out = {
            "jurisdictionKey": JUR, "source_system": "aubrey-govqa-project-valuation-fee-report",
            "source_url": m["downloadUrl"], "source_page_url": m["pageUrl"], "source_page_sha256": m["pageSha256"],
            "source_dataset_id": "aubreytx-govqa-did2-%s" % m["file"].rsplit(".", 1)[0],
            "source_fetched_at": m["fetchedAt"], "source_file": os.path.join(RAW, m["file"]),
            "source_file_sha256": m["sha256"], "source_period": m["period"],
            "source_row_key": "%s!page%d!%s" % (m["file"], e["pg"], k), "source_line_raw": e["ln"],
            "permit_number_raw": k, "permit_number_normalized": k, "permit_number_normalization": "none (8-digit project no.)",
            "issued_date": iss,
            "application_date": G.unavailable("report prints issue date only"),
            "final_date": G.unavailable("not in report"), "expiration_date": G.unavailable("not in report"),
            "status": None, "status_evidence_state": "unavailable",
            "permit_type": f["type"] or None, "description": f["description"] or None,
            "address_raw": f["location"] or None,
            "address_note": "LOCATION column is fixed-width (28 chars); long addresses may be truncated",
            "valuation": None, "valuation_evidence_state": "unavailable",
            "contractor_name_raw": f["contractor"] or None,
            "contractor_evidence_state": "present (10-char vendor code, not a legal name)" if f["contractor"] else "unknown",
            "contractor_license": None, "contractor_license_evidence_state": "unavailable",
            "in_dcad_c01_by_number": bool(dm), "dcad_c01_matches": dm or [],
            "duplicate_in_reports": e["dupes"], "parcel_identifier": None, "link_rule_version": G.ADDR_ONE_PID,
        }
        r = roll.link(f["location"], CITY)
        out["address_key"], out["candidate_pids_in_city"] = r["key"], r["pids"]
        reason = None
        if r["status"] == "linked":
            if dm and all(x["pID"] != r["pid"] for x in dm):
                reason = "address_pid_conflicts_with_dcad_permit_pid"
            else:
                out.update(parcel_identifier=r["pid"], parcel_identifier_kind="dcad_pid", link_rule="ADDR-ONE-PID v1")
        elif r["status"] == "not_in_roll":
            u = roll.link(f["location"], "")
            out["candidate_pids_unincorporated"] = u["pids"]
            reason = "address_only_in_unincorporated_roll" if u["status"] == "linked" else "no_dcad_c01_situs_match"
            if reason == "no_dcad_c01_situs_match":
                sc = roll.street_candidates(f["location"], CITY)
                if sc:
                    out["street_prefix_candidate_pids"] = sc[:20]
                    reason = "address_prefix_candidate_only"
        elif r["status"] == "multiple_pids":
            reason = "ambiguous_dcad_situs_match"
        else:
            reason = "address_not_single_house_number"
        if dm and out["parcel_identifier"]:
            out["issued_date_vs_dcad"] = ("agrees" if any(x["issueDate"] == iss["value"] for x in dm) else "conflicting")
        if out["parcel_identifier"]:
            linked.append(out)
            if out["parcel_identifier"] in targets:
                gained.add(out["parcel_identifier"])
        else:
            out["unlinked_reason"] = reason
            reasons[reason] = reasons.get(reason, 0) + 1
            (cands if reason in ("address_only_in_unincorporated_roll", "address_prefix_candidate_only") else unl).append(out)
    summary = {
        "routeKey": JUR, "adapterKey": "pdf-report-bulk-snapshot", "dcadIssuerCode": CITY,
        "sourceSystem": "aubrey-govqa-project-valuation-fee-report",
        "sourcePages": ["https://aubreytx.govqa.us/WEBAPP/_rs/BusinessDisplay.aspx?sSessionID=&did=2&cat=0"],
        "reportChecks": checks, "pdfParser": "pypdf text, fixed-width columns from the report header; NUMBER OF PROJECTS must equal parsed rows",
        "dedupe": "exact project number", "linkRule": G.ADDR_ONE_PID,
        "dcadRoll": {"file": G.NIGHTLY_1130, "sha256": roll.sha256},
        "counts": {"read": read, "distinct_permit_numbers": len(recs), "linked": len(linked), "candidates": len(cands),
                   "unlinked": len(unl), "unlinked_by_reason": reasons,
                   "in_dcad_c01_by_exact_number": sum(1 for k in recs if dcad.get(k)),
                   "targets_in_city": len(targets), "targets_gained": len(gained)},
        "targetsGained": sorted(gained, key=int),
        "coverage": {"issued_date": {"first": min(issued_vals), "last": max(issued_vals)} if issued_vals else None},
        "capability": {"permit_number": "confirmed_present", "issued_date": "confirmed_present", "status": "unavailable",
                       "permit_type": "confirmed_present", "description": "confirmed_present", "valuation": "unavailable (per-row)",
                       "address": "present (fixed-width, may truncate)", "parcel_identifier": "unavailable",
                       "contractor_name": "vendor code only", "contractor_license": "unavailable",
                       "application_date": "unavailable", "final_date": "unavailable", "expiration_date": "unavailable"},
        "knownGaps": ["GovQA library lists 2026 (Jan-Oct) only; earlier Aubrey permits have no anonymous public list"],
    }
    d, s = G.write_snapshot(JUR, linked, cands, unl, summary)
    print(json.dumps(s["counts"]), s["coverage"])


if __name__ == "__main__":
    main()
