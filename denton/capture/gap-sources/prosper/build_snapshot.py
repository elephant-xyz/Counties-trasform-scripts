"""Prosper (DCAD C48) legacy TRAKiT "PERMITS ISSUED" reports (Jan-May 2023) -> snapshots/prosper-trakit-issue-reports/.

Source: Town of Prosper Archive Center, module "Monthly Permit Activity Report" (AMID 54). Only the five
TRAKiT-era reports are used (ADID 404 Apr, 406 Feb, 407 Jan, 411 May 2023 site report); ADID 408 is the
EnerGov report already covered by the EnerGov harvest and is not parsed. These are the last permits issued
from the retired TRAKiT system (etrakit.prospertx.gov no longer answers), mostly 2022-numbered permits.

Link: Site parcel "D<digits>" -> DCAD pID when that pID is in the nightly roll (exact id). "C<digits>"
= Collin County parcel -> unlinked non_denton_parcel. No parcel -> exact-address candidate only.
Report totals ("N Permits Issued from ...") must equal the parsed count or the build fails.

usage: <python3 with pypdf> -I build_snapshot.py        (e.g. ../../snapshots/.venv/bin/python3)
       python3 -I build_snapshot.py --download          (stdlib only; fetches the PDFs, 1.5 s apart)
"""
import json
import os
import re
import sys
import time
import urllib.request
from datetime import date

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
import gap_lib as G  # noqa: E402

JUR = "prosper-trakit-issue-reports"
CITY = "C48"
BASE = "https://www.prospertx.gov/Archive.aspx?ADID=%d"
REPORTS = {407: "2023-01", 406: "2023-02", 404: "2023-04", 411: "2023-05"}
UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36"
RAW = os.path.join(HERE, "raw", "archive")
PN_RE = re.compile(r"^[A-Z]{1,5}\d{2}-\d{4}\*?$")
DATE_RE = re.compile(r"^(\d{1,2}/\d{1,2}/\d{4})")
PARCEL_RE = re.compile(r"^([CD])(\d{3,8})$")
TOTAL_RE = re.compile(r"(\d+) Permits\s+Issued from")
STATUS = {"ISSUED", "FINALED", "VOID", "APPROVED", "EXPIRED", "CLOSED", "CANCELLED", "ON HOLD"}


def download():
    os.makedirs(RAW, exist_ok=True)
    man = []
    for adid in sorted(REPORTS):
        url = BASE % adid
        req = urllib.request.Request(url, headers={"User-Agent": UA})
        with urllib.request.urlopen(req, timeout=60) as r:
            b = r.read()
        p = os.path.join(RAW, "ADID_%d.pdf" % adid)
        open(p, "wb").write(b)
        man.append({"url": url, "file": os.path.relpath(p, HERE), "bytes": len(b), "sha256": G.sha256_file(p),
                    "fetchedAt": G.utc_now(), "period": REPORTS[adid]})
        time.sleep(1.5)
    with open(os.path.join(HERE, "raw", "manifest.jsonl"), "w") as f:
        for m in man:
            f.write(json.dumps(m) + "\n")


def lines_of(pdf):
    import pypdf
    out = []
    for i, p in enumerate(pypdf.PdfReader(pdf).pages, start=1):
        for ln in (p.extract_text() or "").split("\n"):
            out.append((i, ln.strip()))
    return out


def blocks(lines):
    cur = None
    for pg, ln in lines:
        if PN_RE.match(ln):
            if cur:
                yield cur
            cur = {"pn": ln.rstrip("*"), "page": pg, "lines": []}
        elif cur is not None:
            if TOTAL_RE.search(ln) or ln.startswith("Town of Prosper") or ln.startswith("PERM1"):
                yield cur
                cur = None
            else:
                cur["lines"].append(ln)
    if cur:
        yield cur


def parse_a(b):
    """CRW PERMITS ISSUED (PERM130): no / issued / status / [subtype] / site / [parcel] / owner / contractor / desc."""
    L = b["lines"]
    rec = {"issued_raw": None, "status": None, "subtype": None, "site_line_raw": None, "parcel_raw": None,
           "permit_type": None, "valuation_raw": None, "description": None, "address_reliable": False}
    if L and DATE_RE.match(L[0]):
        rec["issued_raw"] = DATE_RE.match(L[0]).group(1)
    if len(L) > 1 and L[1] in STATUS:
        rec["status"] = L[1]
    pi = next((i for i, x in enumerate(L) if PARCEL_RE.match(x)), None)
    if pi is not None:
        rec["parcel_raw"] = L[pi]
        rec["site_line_raw"] = L[pi - 1] if pi >= 3 else None
        rec["address_reliable"] = pi >= 3
        if pi == 4:
            rec["subtype"] = L[2]
    else:
        rec["site_line_raw"] = " | ".join(L[2:4]) if len(L) > 3 else None
    for x in L:
        m = re.match(r"^\s*([\d,]+\.\d\d)\s+([\d,]+\.\d\d)\s+([\d,]+\.\d\d)(.*)$", x)
        if m:
            rec["valuation_raw"] = m.group(1)
            rec["permit_type"] = m.group(4).strip() or None
    d = [x for x in L if x.endswith("Permit Name:")]
    if d:
        rec["description"] = d[0][: -len("Permit Name:")].strip() or None
    return rec


def parse_b(b):
    """PERMITS ISSUED (Site) (PERM160): no / [subtype] / site / applicant / iss-finaled date / [parcel] / ... / type."""
    L = b["lines"]
    rec = {"issued_raw": None, "status": None, "subtype": None, "site_line_raw": None, "parcel_raw": None,
           "permit_type": L[-1] if L else None, "valuation_raw": None, "description": None,
           "address_reliable": False, "date_label": "Iss/Finaled"}
    di = next((i for i, x in enumerate(L) if DATE_RE.match(x)), None)
    if di is not None:
        rec["issued_raw"] = DATE_RE.match(L[di]).group(1)
        if di + 1 < len(L) and PARCEL_RE.match(L[di + 1]):
            rec["parcel_raw"] = L[di + 1]
        if di == 3:
            rec["subtype"], rec["site_line_raw"] = L[0], L[1]
            rec["address_reliable"] = True
        elif di == 2:
            rec["site_line_raw"] = L[0]
            rec["address_reliable"] = True
    return rec


def main():
    if "--download" in sys.argv:
        download()
        return
    man = {json.loads(l)["file"]: json.loads(l) for l in open(os.path.join(HERE, "raw", "manifest.jsonl"))}
    roll = G.Roll()
    dcad = G.dcad_permit_numbers(CITY)
    recs = {}
    totals = {}
    read = 0
    for rel, m in sorted(man.items()):
        p = os.path.join(HERE, rel)
        if G.sha256_file(p) != m["sha256"]:
            raise SystemExit("sha256 mismatch " + p)
        lines = lines_of(p)
        fmt = "b" if any("PERMITS ISSUED (Site)" in ln for _, ln in lines) else "a"
        tot = [int(TOTAL_RE.search(ln).group(1)) for _, ln in lines if TOTAL_RE.search(ln)]
        bl = list(blocks(lines))
        if not tot or tot[-1] != len(bl):
            raise SystemExit("count check failed %s: report says %s, parsed %d" % (rel, tot, len(bl)))
        totals[rel] = {"report_total": tot[-1], "parsed": len(bl), "format": fmt}
        for b in bl:
            read += 1
            r = parse_b(b) if fmt == "b" else parse_a(b)
            k = b["pn"].upper()
            if k in recs:
                recs[k]["dupes"].append(rel)
                continue
            recs[k] = {"r": r, "b": b, "m": m, "dupes": []}
    observed = date(2026, 11, 29)
    linked, cands, unl, reasons = [], [], [], {}
    issued_vals = []
    for k, e in recs.items():
        r, m = e["r"], e["m"]
        iss = G.date_field(r["issued_raw"], r.get("date_label", "Issued"), observed)
        if iss["value"]:
            issued_vals.append(iss["value"])
        dm = dcad.get(k)
        out = {
            "jurisdictionKey": JUR, "source_system": "prosper-trakit-crw-report", "source_url": m["url"],
            "source_dataset_id": "prospertx-archive-amid54-%s" % m["file"].split("/")[-1].split(".")[0],
            "source_fetched_at": m["fetchedAt"], "source_file": os.path.join(HERE, m["file"]),
            "source_file_sha256": m["sha256"], "source_period": m["period"],
            "source_row_key": "%s!page%d!%s" % (m["file"], e["b"]["page"], k),
            "source_lines_raw": e["b"]["lines"],
            "permit_number_raw": e["b"]["pn"], "permit_number_normalized": k,
            "permit_number_normalization": "upper; trailing '*' report flag removed",
            "issued_date": iss,
            "application_date": G.unavailable("TRAKiT issue reports carry the issued date only"),
            "final_date": G.unavailable("not in report") if r.get("date_label") is None else
            {"evidence_state": "unknown", "note": "May report prints one Iss/Finaled date", "raw": None,
             "source_label": None, "value": None},
            "expiration_date": G.unavailable("not in report"),
            "status": r["status"], "status_evidence_state": "stale" if r["status"] else "unavailable",
            "permit_type": r["permit_type"], "permit_subtype": r["subtype"], "description": r["description"],
            "address_raw": r["site_line_raw"] if r["address_reliable"] else None,
            "site_line_raw": r["site_line_raw"],
            "valuation": r["valuation_raw"],
            "valuation_evidence_state": ("unknown" if r["valuation_raw"] in ("0.00",) else
                                         "confirmed_present" if r["valuation_raw"] else "unavailable"),
            "contractor_name_raw": None,
            "contractor_evidence_state": "unavailable",
            "contractor_note": "owner and contractor print as unlabeled lines in the PDF text; not split, kept in source_lines_raw only",
            "contractor_license": None, "contractor_license_evidence_state": "unavailable",
            "site_parcel_raw": r["parcel_raw"], "in_dcad_c48": bool(dm), "dcad_c48_matches": dm or [],
            "duplicate_in_reports": e["dupes"], "parcel_identifier": None,
            "link_rule_version": "PRO-TRK v1 (D<pID> exact; C<n> = Collin)",
        }
        if dm:
            same = [x for x in dm if x["issueDate"] == iss["value"]]
            out["dcad_comparison"] = "issued_date_agrees" if same else "issued_date_conflicting"
            if not same:
                out["issued_date"]["conflict"] = {"with": "DCAD C48 permit row", "dcad_issue_dates":
                                                  sorted({x["issueDate"] for x in dm}),
                                                  "rule": "recorded as conflicting, never merged"}
        pm = PARCEL_RE.match(r["parcel_raw"] or "")
        reason = None
        if pm and pm.group(1) == "D":
            pid = str(int(pm.group(2)))
            if pid in roll.pid_city:
                if dm and all(x["pID"] != pid for x in dm):
                    reason = "parcel_conflicts_with_dcad_permit_pid"
                else:
                    out["parcel_identifier"] = pid
                    out["parcel_identifier_kind"] = "dcad_pid"
                    out["link_rule"] = "exact_source_parcel_id"
            else:
                reason = "parcel_pid_not_in_dcad_roll"
        elif pm and pm.group(1) == "C":
            reason = "non_denton_parcel"
        else:
            key, allp, cityp = roll.address_candidates(out["address_raw"], CITY)
            out["address_key"], out["candidate_pids"], out["candidate_pids_in_city"] = key, allp, cityp
            if not out["address_raw"]:
                reason = "address_not_separable_in_pdf_text"
            elif key is None:
                reason = "address_not_single_house_number"
            elif len(cityp) == 1:
                reason = "address_only_candidate"
            elif len(cityp) > 1:
                reason = "ambiguous_dcad_situs_match"
            else:
                reason = "no_dcad_c48_situs_match"
        if out["parcel_identifier"]:
            linked.append(out)
        else:
            out["unlinked_reason"] = reason
            reasons[reason] = reasons.get(reason, 0) + 1
            (cands if reason == "address_only_candidate" else unl).append(out)
    summary = {
        "routeKey": "prosper-trakit-issue-reports-2023", "adapterKey": "pdf-report-bulk-snapshot",
        "dcadIssuerCode": CITY, "sourceSystem": "prosper-trakit-crw-report",
        "sourcePages": ["https://www.prospertx.gov/Archive.aspx?AMID=54"], "reportChecks": totals,
        "pdfParser": "pypdf text, block per permit-number line; report total must equal parsed count",
        "dedupe": "exact permit number", "linkRule": "PRO-TRK v1", "dcadRoll": {"file": G.DCAD_ROLL, "sha256": roll.sha256},
        "counts": {"read": read, "distinct_permit_numbers": len(recs), "linked": len(linked),
                   "candidates": len(cands), "unlinked": len(unl), "unlinked_by_reason": reasons,
                   "in_dcad_c48_by_exact_number": sum(1 for e in recs if dcad.get(e))},
        "coverage": {"issued_date": {"first": min(issued_vals), "last": max(issued_vals)} if issued_vals else None},
        "capability": {"permit_number": "confirmed_present", "issued_date": "confirmed_present",
                       "status": "stale (report time)", "permit_type": "confirmed_present",
                       "description": "confirmed_present (Jan/Feb/Apr)", "valuation": "present (0.00 = unknown)",
                       "address": "present when separable in PDF text", "parcel_identifier": "D<pID>/C<collin>",
                       "contractor_name": "unavailable (unlabeled lines)", "contractor_license": "unavailable",
                       "application_date": "unavailable", "final_date": "unavailable", "expiration_date": "unavailable"},
        "knownGaps": ["Prosper TRAKiT history before 2023 (DCAD 2002-2022) has no public source: "
                      "etrakit.prospertx.gov is offline; 2020-2022 monthly development reports are aggregate "
                      "counts plus a commercial project list without permit numbers; March 2023 TRAKiT report not posted"],
    }
    d, s = G.write_snapshot(JUR, linked, cands, unl, summary)
    print(json.dumps(s["counts"]), s["coverage"], json.dumps(totals))


if __name__ == "__main__":
    main()
