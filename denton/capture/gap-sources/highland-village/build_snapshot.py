"""Highland Village (DCAD C08) monthly "Permit Summary Report" scans -> snapshots/highland-village-permit-reports/.

Source: City of Highland Village Archive Center, module "Building Permit Reports" (AMID 78),
https://www.highlandvillage.org/Archive.aspx?AMID=78 (27 items, Sep 2024 - Oct 2026). Each PDF is a scanned image of
the city's Cityworks "Permit Summary Report" (case number, date issued, location, business name, job value, lot, block,
subdivision). The city's Cityworks Public Access portal (maps.highlandvillage.org/OnlinePermits) has allowGuest=false
(login only) and was not used.

Text comes from macOS Vision OCR (ocr/vision_pdf.swift, accurate mode, no language correction), cached per PDF under
ocr-cache/ with the PDF sha256. OCR text is evidence of what the scan prints; rows keep the raw OCR fragments with
positions and confidences. Case numbers must match ^[A-Z]{2,5}\\d{4}-\\d{4,6}; dates must be MM/DD/YYYY.

Link: no parcel id is printed. ADDR-ONE-PID v1 (gap_lib.CityRoll C08) on the location line; anything else is a
candidate (one city pID by street-name prefix, suffix missing) or unlinked with a reason.

usage: python3 -I build_snapshot.py --download     (stdlib; fetch module list + PDFs, 1.5 s per host)
       python3 -I build_snapshot.py                (needs /private/tmp/.../vision_pdf or $VISION_PDF built from ../ocr)
"""
import json
import os
import re
import subprocess
import sys
from datetime import date

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
import gap_lib as G  # noqa: E402

JUR = "highland-village-permit-reports"
CITY = "C08"
RAW = os.path.join(HERE, "raw", "archive")
CACHE = os.path.join(HERE, "ocr-cache")
VISION = os.environ.get("VISION_PDF", "/tmp/se/vision_pdf")
PN_RE = re.compile(r"^([A-Z]{2,5}\d{4}-\d{4,6})")
DATE_RE = re.compile(r"^(\d{2}/\d{2}/\d{4})$")
OBSERVED = date(2026, 11, 30)


def download():
    import fetchlib
    m, b = fetchlib.save(os.path.join(HERE, "raw"), "https://www.highlandvillage.org/Archive.aspx?AMID=78&Type=&ADID=",
                         "AMID_78.html")
    t = b.decode("utf-8", "replace")
    seen = []
    for mm in re.finditer(r'Archive\.aspx\?ADID=(\d+)"[^>]*>\s*([^<]+?)\s*<', t):
        if mm.group(1) not in [s[0] for s in seen]:
            seen.append((mm.group(1), mm.group(2)))
    for adid, title in seen:
        fetchlib.save(RAW, "https://www.highlandvillage.org/Archive.aspx?ADID=%s" % adid, "ADID_%s.pdf" % adid,
                      extra={"title": title, "archiveModule": "AMID 78 Building Permit Reports"})


def ocr(pdf, sha):
    os.makedirs(CACHE, exist_ok=True)
    p = os.path.join(CACHE, "%s.%s.jsonl" % (os.path.basename(pdf), sha[:16]))
    if not os.path.exists(p):
        out = subprocess.run([VISION, pdf], check=True, capture_output=True).stdout
        with open(p + ".tmp", "wb") as f:
            f.write(out)
        os.replace(p + ".tmp", p)
    return [json.loads(l) for l in open(p)], p


HOUSE_RE = re.compile(r"^\d+[A-Z]?\s+\S")
DATE_ANY = re.compile(r"^(\d{2}/\d{2}/\d{2,4}\S*)")


def bounds(fs):
    """Column starts from this page's header fragments (layout shifts between scans); defaults otherwise."""
    b = {"business": 0.385, "value": 0.565, "subdivision": 0.66, "sqft": 0.85}
    for f in fs:
        t = f["text"].upper()
        if t.startswith("BUSINESS"):
            b["business"] = f["x"] - 0.012
        elif t.startswith("JOBVALUE"):
            b["value"] = f["x"] - 0.025
            b["subdivision"] = f["x"] + f["w"] * 0.55
        elif t.startswith("GAR"):
            b["sqft"] = f["x"] - 0.01
    return b


def col(x, b):
    if x < 0.06:
        return "left"
    if x < 0.12:
        return "case"
    if x < 0.19:
        return "date"
    if x < b["business"]:
        return "location"
    if x < b["value"]:
        return "business"
    if x < b["subdivision"]:
        return "value_lot"
    if x < b["sqft"]:
        return "subdivision"
    return "sqft"


def parse(frags):
    """-> list of permit dicts per PDF. Rows anchored on case-number fragments (which OCR may merge with date/location)."""
    out = []
    for pg in sorted({f["page"] for f in frags}):
        fs = sorted([f for f in frags if f["page"] == pg], key=lambda f: (f["y"], f["x"]))
        b = bounds(fs)
        anchors = [f for f in fs if f["x"] < 0.06 and PN_RE.match(f["text"].strip())]
        headers = [f for f in fs if f["x"] < 0.06 and not PN_RE.match(f["text"].strip())
                   and not f["text"].upper().startswith("CASE")]
        stops = [f["y"] for f in fs if re.match(r"^(FEE.DESC|QUANTITY|AMOUNT)", f["text"].strip().upper())]
        for i, a in enumerate(anchors):
            y0 = a["y"]
            nxt = min([y for y in stops if y > y0 + 0.005] + [anchors[i + 1]["y"] if i + 1 < len(anchors) else 1.0])
            block = [f for f in fs if y0 - 0.012 <= f["y"] < nxt - 0.003 and f is not a]
            same = [f for f in block if abs(f["y"] - y0) <= 0.012]
            hdr = [h for h in headers if h["y"] < y0]
            at = a["text"].strip()
            case = PN_RE.match(at).group(1)
            rest = at[len(case):].strip()
            r = {"page": pg, "case_raw": a["text"], "case": case, "permit_type": hdr[-1]["text"].strip() if hdr else None,
                 "date_raw": None, "location_line": None, "location_more": [], "business": [], "value_lot": [],
                 "subdivision": [], "sqft": [], "frags": [{"text": f["text"], "x": round(f["x"], 4), "y": round(f["y"], 4),
                                                         "w": round(f["w"], 4), "conf": round(f["conf"], 3)}
                                                        for f in [a] + block]}
            # anchor-merged date / location ("POL2024-27671 01/23/2025 644 DOUBLETREE DR")
            m = DATE_ANY.match(rest)
            if m:
                r["date_raw"] = m.group(1)
                rest = rest[len(m.group(1)):].strip()
            if rest and HOUSE_RE.match(rest):
                r["location_line"] = rest
            for f in block:
                t = f["text"].strip()
                c = col(f["x"], b)
                if c in ("date", "case") and abs(f["y"] - y0) <= 0.012 and DATE_ANY.match(t) and r["date_raw"] is None:
                    r["date_raw"] = t
                    t2 = t[len(DATE_ANY.match(t).group(1)):].strip()
                    if t2 and HOUSE_RE.match(t2) and r["location_line"] is None:
                        r["location_line"] = t2
                elif c == "location":
                    if f in same and r["location_line"] is None:
                        r["location_line"] = t
                    else:
                        r["location_more"].append(t)
                elif c in ("business", "value_lot", "subdivision", "sqft"):
                    r[c].append(t)
            r["min_conf"] = min([a["conf"]] + [f["conf"] for f in same])
            out.append(r)
    return out


def main():
    if "--download" in sys.argv:
        download()
        return
    man = {}
    for l in open(os.path.join(RAW, "manifest.jsonl")):
        m = json.loads(l)
        man[m["file"]] = m
    roll = G.CityRoll({CITY})
    targets = G.target_pids(CITY)
    dcad = G.dcad_permit_numbers(CITY)
    recs, read, per_file = {}, 0, {}
    for fn, m in sorted(man.items()):
        p = os.path.join(RAW, fn)
        if G.sha256_file(p) != m["sha256"]:
            raise SystemExit("sha256 mismatch " + p)
        frags, cache = ocr(p, m["sha256"])
        rows = parse(frags)
        per_file[fn] = {"title": m.get("title"), "rows": len(rows), "ocr_cache": os.path.relpath(cache, HERE)}
        for r in rows:
            read += 1
            k = r["case"]
            if k in recs:
                recs[k]["dupes"].append(fn)
                continue
            recs[k] = {"r": r, "m": m, "dupes": []}
    linked, cands, unl, reasons = [], [], [], {}
    issued_vals = []
    for k, e in recs.items():
        r, m = e["r"], e["m"]
        if r["date_raw"] and not DATE_RE.match(r["date_raw"]):
            iss = {"evidence_state": "invalid_quarantined", "raw": r["date_raw"], "source_label": "DATE ISSUED (OCR)",
                   "value": None, "note": "ocr_garbled (scan highlight over the year); never completed"}
        else:
            iss = G.date_field(r["date_raw"], "DATE ISSUED (OCR)", OBSERVED)
        if iss["value"]:
            issued_vals.append(iss["value"])
        addr = r["location_line"]
        out = {
            "jurisdictionKey": JUR, "source_system": "highland-village-cityworks-permit-summary-scan",
            "source_url": m["url"], "source_final_url": m.get("finalUrl"),
            "source_dataset_id": "highlandvillage-archive-amid78-%s" % m["file"].split(".")[0],
            "source_fetched_at": m["fetchedAt"], "source_file": os.path.join(RAW, m["file"]),
            "source_file_sha256": m["sha256"], "source_period": m.get("title"),
            "source_row_key": "%s!page%d!%s" % (m["file"], r["page"], k),
            "source_lines_raw": r["frags"], "extraction": "macOS Vision OCR of scanned PDF (accurate, no language correction)",
            "ocr_min_confidence": r["min_conf"],
            "permit_number_raw": r["case_raw"], "permit_number_normalized": k,
            "permit_number_normalization": "regex ^[A-Z]{2,5}\\d{4}-\\d{4,6} prefix of the OCR token",
            "issued_date": iss,
            "application_date": G.unavailable("report prints issue date only"),
            "final_date": G.unavailable("not in report"), "expiration_date": G.unavailable("not in report"),
            "status": None, "status_evidence_state": "unavailable",
            "permit_type": r["permit_type"], "permit_subtype": None, "description": None,
            "address_raw": addr, "address_continuation_raw": r["location_more"] or None,
            "valuation": next((re.match(r"(\$[\d,]+\.\d\d)", v).group(1) for v in r["value_lot"]
                               if re.match(r"\$[\d,]+\.\d\d", v)), None),
            "contractor_name_raw": " ".join(r["business"]) or None,
            "contractor_evidence_state": "confirmed_present" if r["business"] else "unknown",
            "contractor_note": "BUSINESS NAME column (OCR); source-name attribution only, no license",
            "contractor_license": None, "contractor_license_evidence_state": "unavailable",
            "subdivision_raw": " ".join(r["subdivision"]) or None,
            "duplicate_in_reports": e["dupes"], "parcel_identifier": None,
            "link_rule_version": G.ADDR_ONE_PID,
        }
        dm = dcad.get(k) or []
        out["in_dcad_c08"], out["dcad_c08_matches"] = bool(dm), dm
        if dm:
            out["dcad_comparison"] = ("issued_date_agrees" if any(x["issueDate"] == iss["value"] for x in dm)
                                      else "issued_date_differs_or_unknown")
        out["valuation_evidence_state"] = "confirmed_present" if out["valuation"] else "unavailable"
        lk = roll.link(addr, CITY) if addr else {"status": "no_address", "pid": None, "key": None, "pids": []}
        out["address_key"], out["address_match_pids"] = lk["key"], lk["pids"]
        reason = None
        if lk["status"] == "linked":
            out["parcel_identifier"] = lk["pid"]
            out["parcel_identifier_kind"] = "dcad_pid"
            out["link_rule"] = "ADDR-ONE-PID v1"
            out["is_gap_target"] = lk["pid"] in targets
            if dm:
                out["dcad_pid_check"] = "agrees" if any(x["pID"] == lk["pid"] for x in dm) else "conflicts"
                if out["dcad_pid_check"] == "conflicts":
                    out["parcel_identifier"] = None
                    out.pop("parcel_identifier_kind"); out.pop("link_rule")
                    lk = {"status": "dcad_pid_conflict", "pids": lk["pids"]}
        elif lk["status"] == "dcad_pid_conflict":
            reason = "address_pid_conflicts_with_dcad_permit_pid"
        elif lk["status"] == "no_address":
            reason = "address_missing_or_not_single_house_number"
        elif lk["status"] == "multiple_pids":
            reason = "ambiguous_dcad_situs_match"
            out["candidate_pids"] = lk["pids"]
        else:
            sc = roll.street_candidates(addr, CITY)
            out["candidate_pids"] = sc
            reason = "suffix_missing_single_street_candidate" if len(sc) == 1 else \
                ("ambiguous_street_candidates" if sc else "no_dcad_c08_situs_match")
        if out["parcel_identifier"]:
            linked.append(out)
        else:
            out["unlinked_reason"] = reason
            reasons[reason] = reasons.get(reason, 0) + 1
            (cands if reason in ("suffix_missing_single_street_candidate",) else unl).append(out)
    gained = sorted({r["parcel_identifier"] for r in linked if r.get("is_gap_target")}, key=int)
    summary = {
        "routeKey": "highland-village-permit-summary-reports", "adapterKey": "scanned-pdf-report-ocr-snapshot",
        "dcadIssuerCode": CITY, "sourceSystem": "highland-village-cityworks-permit-summary-scan",
        "sourcePages": ["https://www.highlandvillage.org/Archive.aspx?AMID=78"], "reportFiles": per_file,
        "pdfParser": "macOS Vision OCR (gap-sources/ocr/vision_pdf.swift); rows anchored on case-number tokens, columns by x",
        "dedupe": "exact case number", "linkRule": G.ADDR_ONE_PID,
        "dcadRoll": {"file": G.NIGHTLY_1130, "sha256": roll.sha256},
        "counts": {"read": read, "distinct_permit_numbers": len(recs), "linked": len(linked),
                   "candidates": len(cands), "unlinked": len(unl), "unlinked_by_reason": reasons,
                   "linked_gap_targets": len(gained),
                   "in_dcad_c08_by_exact_number": sum(1 for k in recs if dcad.get(k)),
                   "linked_dcad_pid_agrees": sum(1 for r in linked if r.get("dcad_pid_check") == "agrees")},
        "gapTargetsGained": gained,
        "coverage": {"issued_date": {"first": min(issued_vals), "last": max(issued_vals)} if issued_vals else None},
        "capability": {"permit_number": "confirmed_present (OCR)", "issued_date": "confirmed_present (OCR)",
                       "status": "unavailable", "permit_type": "section header", "description": "unavailable",
                       "valuation": "present (JobValue)", "address": "present (location line)",
                       "parcel_identifier": "unavailable (lot/block/subdivision only)",
                       "contractor_name": "present (business name)", "contractor_license": "unavailable",
                       "application_date": "unavailable", "final_date": "unavailable", "expiration_date": "unavailable"},
        "knownGaps": ["Reports posted only from Sep 2024; earlier HV permits have no anonymous public source "
                      "(Cityworks Public Access requires login)",
                      "Reports appear to list building-type permits (addition/new/commercial), not every trade permit"],
    }
    d, s = G.write_snapshot(JUR, linked, cands, unl, summary)
    print(json.dumps(s["counts"]), s["coverage"])


if __name__ == "__main__":
    main()
