"""Roanoke (DCAD C17) GovQA monthly permit lists -> snapshots/roanoke-govqa-permit-lists/.

Source: City of Roanoke public records library, https://roanoketx.govqa.us/WEBAPP/_rs/BusinessDirectory.aspx
(categories Residential Construction, Commercial, MEP, Swimming Pool, Demolition, Certificate of Occupancy).
Each file is a CommunityCore-style "Monthly Report" PDF (columns PERMIT NUMBER / TITLE / DESCRIPTION / PROJECT
ADDRESS / CREDENTIAL CONTACTS / DATE STARTED / PERMIT ISSUED DATE TIME / FEES PAID / VALUATION). Harvested by
harvest_govqa.py (raw/govqa/, manifest.jsonl, index.jsonl).

Parser: pypdf layout text; header phrases give column starts per page; each permit block starts at the
"NN-" permit-number fragment in column 1. Each monthly section's printed TOTAL count must equal the parsed
block count (sections that fail are reported in summary.sectionChecks; rows are still kept).
Dates: DATE STARTED -> application_date (label "Date Started"), PERMIT ISSUED DATE -> issued_date; never filled
from each other. Link: no parcel id printed -> ADDR-ONE-PID v1 only (exact address -> one C17 pID, nightly-20261130).

usage: ../../snapshots/.venv/bin/python3 -I build_snapshot.py
"""
import json
import os
import re
import sys
from datetime import date

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
import gap_lib as G  # noqa: E402

JUR = "roanoke-govqa-permit-lists"
CITY = "C17"
RAW = os.path.join(HERE, "raw", "govqa")
PERIOD_RE = re.compile(r"(\d\d/\d\d/\d{4}) - (\d\d/\d\d/\d{4})")
PN_START = re.compile(r"^\d{2}-\d*$")
DATA_ROW = re.compile(r"^\s{2,14}\d{2}-")
DATE_TOK = re.compile(r"\d\d/\d\d/\d{4}")
OBS = date(2026, 11, 30)


def phrases(line):
    """(start, text) runs separated by >= 2 spaces."""
    return [(m.start(), m.group(0)) for m in re.finditer(r"\S+(?: \S+)*", line)]


def page_columns(header_lines):
    starts = []
    for ln in header_lines:
        for x, t in phrases(ln):
            starts.append((x, t))
    starts.sort()
    cols = []
    for x, t in starts:
        if cols and x - cols[-1][0] <= 6:
            cols[-1][1].append(t)
        else:
            cols.append([x, [t]])
    out = []
    for x, words in cols:
        name = " ".join(words).upper()
        if "NUMBER" in name and x < 10:
            key = "number"
        elif "TITLE" in name:
            key = "title"
        elif "DESCRIPTION" in name:
            key = "description"
        elif "ADDRESS" in name:
            key = "address"
        elif "STATUS" in name:
            key = "status_date"
        elif "STARTED" in name:
            key = "started"
        elif "ISSUED" in name:
            key = "issued"
        elif "CREDENTIAL" in name or "CONTACT" in name:
            key = "contacts"
        elif "FEES" in name or "PAID" in name:
            key = "fees"
        elif "VALUATION" in name:
            key = "valuation"
        else:
            key = "col%d" % x
        out.append((x, key, name))
    return out


def assign(line, cols):
    cells = {}
    for x, t in phrases(line):
        key = min(cols, key=lambda c: abs(c[0] - x))[1]
        cells.setdefault(key, []).append(t)
    return cells


def parse_pdf(path):
    import pypdf
    r = pypdf.PdfReader(path)
    sections, cur, blk = [], None, None
    for pno, pg in enumerate(r.pages, start=1):
        lines = pg.extract_text(extraction_mode="layout").split("\n")
        cols = None
        hdr = []
        i = 0
        while i < len(lines):
            ln = lines[i]
            s = ln.strip()
            if not s:
                i += 1
                continue
            pm = PERIOD_RE.search(ln)
            if pm and ("Monthly Report" in ln or "from" in ln or "Report" in ln):
                if cur is None or cur["period"] != pm.groups():
                    if blk:
                        cur["blocks"].append(blk)
                        blk = None
                    cur = {"period": pm.groups(), "blocks": [], "total": None, "pages": [pno], "feed": s}
                    sections.append(cur)
                elif "from" in ln:
                    cur["feed"] = s
                i += 1
                continue
            if cols is None and re.match(r"^\s*PERMIT", ln) and cur is not None:
                hdr = [lines[i - 1]] if i > 0 and "PERMIT" in lines[i - 1] and not PERIOD_RE.search(lines[i - 1]) else []
                while i < len(lines) and not DATA_ROW.match(lines[i]) and not lines[i].strip().startswith(("AVERAGE", "TOTAL")):
                    if lines[i].strip():
                        hdr.append(lines[i])
                    i += 1
                cols = page_columns(hdr)
                kw = [(x, key) for x, key, _ in cols if key in ("started", "issued", "status_date")]
                if pno not in cur["pages"]:
                    cur["pages"].append(pno)
                continue
            if s.startswith("AVERAGE"):
                if blk:
                    cur["blocks"].append(blk)
                    blk = None
                i += 1
                while i < len(lines) and not lines[i].strip().startswith("TOTAL"):
                    i += 1
                continue
            if s.startswith("TOTAL"):
                if blk:
                    cur["blocks"].append(blk)
                    blk = None
                nums = re.findall(r"(?<![\$\d.,])\b(\d+)\b(?![.,]\d)", lines[i + 1] if i + 1 < len(lines) else "")
                if cur is not None:
                    cur["total_line"] = (lines[i + 1] if i + 1 < len(lines) else "").strip()
                    cur["total"] = int(nums[0]) if nums else None
                i += 2
                continue
            if cols is None or cur is None:
                i += 1
                continue
            if re.search(r"Generated by|Page: \d", ln) or (PERIOD_RE.search(ln) and "Monthly Report" in ln):
                i += 1
                continue
            cells = assign(ln, cols)
            first = " ".join(cells.get("number", []))
            if PN_START.match(first):
                if blk:
                    cur["blocks"].append(blk)
                blk = {"page": pno, "cells": {}, "lines": [], "kw": kw, "dates": {},
                       "report_title": cur.get("feed")}
                for mm in DATE_TOK.finditer(ln):
                    cx = mm.start()
                    key = min(kw, key=lambda t: abs(t[0] - cx))[1] if kw else "unknown"
                    blk["dates"].setdefault(key, mm.group(0))
            if blk is None:
                i += 1
                continue
            blk["lines"].append(ln.rstrip())
            for k, v in cells.items():
                blk["cells"].setdefault(k, []).extend(v)
            i += 1
        if blk and cur is not None:
            # block may continue on next page; keep open
            pass
    if blk and cur is not None:
        cur["blocks"].append(blk)
    return sections


EMAIL = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")
PHONE = re.compile(r"\(?\b\d{3}\)?[ .-]?\d{3}[ .-]?\d{4}\b")


def redact(v):
    if v is None:
        return None
    if isinstance(v, list):
        return [redact(x) for x in v]
    return PHONE.sub("[phone]", EMAIL.sub("[email]", v))


def mdy(v):
    m = re.fullmatch(r"(\d\d)/(\d\d)/(\d{4})", v)
    return "%s/%s/%s" % (int(m.group(1)), int(m.group(2)), m.group(3)) if m else v


def main():
    idx = [json.loads(l) for l in open(os.path.join(RAW, "index.jsonl"))]
    man = {}
    for l in open(os.path.join(RAW, "manifest.jsonl")):
        m = json.loads(l)
        man[m["file"]] = m
    roll = G.CityRoll({CITY})
    dcad = G.dcad_permit_numbers(CITY)
    targets = G.target_pids(CITY)
    recs, checks, read = {}, [], 0
    for row in idx:
        if not row.get("file"):
            continue
        m = man[row["file"]]
        p = os.path.join(RAW, row["file"])
        if m["status"] != 200 or not open(p, "rb").read(5).startswith(b"%PDF"):
            checks.append({"file": row["file"], "label": row["label"], "error": "not a pdf"})
            continue
        if G.sha256_file(p) != m["sha256"]:
            raise SystemExit("sha256 mismatch " + p)
        for sec in parse_pdf(p):
            n = len(sec["blocks"])
            nd = len({" ".join(b["cells"].get("number", [])) for b in sec["blocks"]})
            ni = len({" ".join(b["cells"].get("number", [])) for b in sec["blocks"] if b["dates"].get("issued")})
            status_feed = "Status Date" in (sec.get("feed") or "")
            ok = None if sec["total"] is None else (sec["total"] == (ni if status_feed else nd))
            checks.append({"file": row["file"], "category": row["category"], "label": row["label"],
                           "period": "%s-%s" % sec["period"], "feed": sec.get("feed"), "report_total": sec["total"],
                           "parsed_blocks": n, "parsed_distinct": nd, "parsed_with_issued_date": ni,
                           "check_rule": ("TOTAL = permits with an issued date (status-date feed)" if status_feed
                                          else "TOTAL = distinct permits"),
                           "ok": ok if ok is not None else "no_printed_total"})
            for b in sec["blocks"]:
                read += 1
                c = {k: " ".join(v) for k, v in b["cells"].items()}
                pm_ = re.match(r"(\d{2})-\s*(\d+)", c.get("number", ""))
                pn = ("%s-%s" % pm_.groups()) if pm_ else re.sub(r"\s+", "", c.get("number", "")).upper()
                k = pn
                e = {"c": c, "b": b, "sec": sec, "row": row, "m": m}
                if k in recs:
                    recs[k]["dupes"].append("%s!page%d" % (row["file"], b["page"]))
                    continue
                e["dupes"] = []
                recs[k] = e
    linked, cands, unl, reasons = [], [], [], {}
    iss_vals, st_vals = [], []
    for k, e in recs.items():
        c, row, m = e["c"], e["row"], e["m"]
        bd = e["b"]["dates"]
        dates_started = [bd["started"]] if bd.get("started") else []
        dates_issued = [bd["issued"]] if bd.get("issued") else []
        app = G.date_field(mdy(dates_started[0]) if dates_started else "", "Date Started", OBS)
        iss = G.date_field(mdy(dates_issued[0]) if dates_issued else "", "Permit Issued Date", OBS)
        if not dates_issued:
            iss = {"evidence_state": "unknown", "note": "issued column blank in report", "raw": None,
                   "source_label": "Permit Issued Date", "value": None}
        if iss["value"]:
            iss_vals.append(iss["value"])
        if app["value"]:
            st_vals.append(app["value"])
        money = re.findall(r"\$ ?[\d,]+(?:\.\d\d)?", " ".join(e["b"]["lines"]))
        addr = " ".join(c.get("address", "").split()) or None
        unit = None
        if addr and "," in addr:
            addr, unit = [x.strip() for x in addr.split(",", 1)]
        dm = dcad.get(k)
        out = {
            "jurisdictionKey": JUR, "source_system": "roanoke-govqa-monthly-permit-list",
            "source_url": row["downloadUrl"], "source_page": row["pageUrl"],
            "source_dataset_id": "roanoketx-govqa-did%d-%s" % (row["did"], row["file"].split("_", 1)[1].rsplit(".", 1)[0]),
            "source_fetched_at": m["fetchedAt"], "source_file": os.path.join(RAW, row["file"]),
            "source_file_sha256": m["sha256"], "source_category": row["category"], "source_label": row["label"],
            "source_period": "%s - %s" % e["sec"]["period"],
            "source_row_key": "%s!page%d!%s" % (row["file"], e["b"]["page"], k), "source_lines_raw": redact(e["b"]["lines"]),
            "source_lines_note": "emails and phone numbers redacted; unredacted text is in source_file",
            "status_date_raw": e["b"]["dates"].get("status_date"),
            "report_feed_line": e["sec"].get("feed"),
            "permit_number_raw": c.get("number"), "permit_number_normalized": k,
            "permit_number_normalization": "column-1 fragments joined, whitespace removed",
            "issued_date": iss, "application_date": app,
            "final_date": G.unavailable("not in report"), "expiration_date": G.unavailable("not in report"),
            "status": None, "status_evidence_state": "unavailable",
            "permit_type": c.get("title") or None, "permit_subtype": None, "description": c.get("description") or None,
            "address_raw": c.get("address") or None, "address_street": addr, "address_unit": unit,
            "valuation": money[1] if len(money) > 1 else None,
            "valuation_evidence_state": ("unknown" if len(money) > 1 and re.fullmatch(r"\$ ?0(\.00)?", money[1])
                                         else "confirmed_present" if len(money) > 1 else "unavailable"),
            "fees_paid": money[0] if money else None,
            "contractor_name_raw": redact(c.get("contacts")) or None,
            "contractor_evidence_state": "confirmed_present" if c.get("contacts") else "unknown",
            "contractor_note": "CREDENTIAL CONTACTS as printed (names with role); source-name attribution only",
            "contractor_license": None, "contractor_license_evidence_state": "unavailable",
            "site_parcel_raw": None, "in_dcad_issuer_by_number": bool(dm), "dcad_matches": dm or [],
            "duplicate_in_reports": e["dupes"], "parcel_identifier": None,
            "link_rule_version": G.ADDR_ONE_PID,
        }
        al = roll.link(addr, CITY)
        out["address_key"], out["address_link_status"], out["candidate_pids_in_city"] = al["key"], al["status"], al["pids"]
        if al["status"] == "linked":
            out.update(parcel_identifier=al["pid"], parcel_identifier_kind="dcad_pid", link_rule=G.ADDR_ONE_PID,
                       is_gap_target=al["pid"] in targets)
            linked.append(out)
            continue
        if al["status"] == "not_in_roll":
            sc = roll.street_candidates(addr, CITY)
            out["street_prefix_candidate_pids"] = sc
            reason = "address_only_candidate" if len(sc) == 1 else "no_dcad_situs_match"
        else:
            reason = {"no_address": "address_missing", "multiple_pids": "ambiguous_dcad_situs_match",
                      "zip_differs": "zip_differs"}[al["status"]]
        out["unlinked_reason"] = reason
        reasons[reason] = reasons.get(reason, 0) + 1
        (cands if reason == "address_only_candidate" else unl).append(out)
    gained = sorted({r["parcel_identifier"] for r in linked} & targets, key=int)
    summary = {
        "routeKey": JUR, "adapterKey": "pdf-report-bulk-snapshot", "dcadIssuerCode": CITY,
        "sourceSystem": "roanoke-govqa-monthly-permit-list",
        "sourcePages": ["https://roanoketx.govqa.us/WEBAPP/_rs/BusinessDirectory.aspx"],
        "sectionChecks": checks,
        "sectionChecksFailed": [x for x in checks if x.get("ok") is False],
        "sectionChecksNoTotal": sum(1 for x in checks if x.get("ok") == "no_printed_total"),
        "pdfParser": "pypdf layout text; header phrases -> column starts; report TOTAL must equal parsed count",
        "dedupe": "exact permit number", "linkRule": G.ADDR_ONE_PID,
        "dcadRoll": {"file": G.NIGHTLY_1130, "sha256": roll.sha256},
        "counts": {"read": read, "distinct_permit_numbers": len(recs), "linked": len(linked),
                   "candidates": len(cands), "unlinked": len(unl), "unlinked_by_reason": reasons,
                   "in_dcad_issuer_by_exact_number": sum(1 for x in recs if dcad.get(x)),
                   "gap_targets_in_city": len(targets), "gap_targets_gained": len(gained)},
        "gapTargetsGained": gained,
        "coverage": {"issued_date": {"first": min(iss_vals), "last": max(iss_vals)} if iss_vals else None,
                     "date_started": {"first": min(st_vals), "last": max(st_vals)} if st_vals else None},
        "capability": {"permit_number": "confirmed_present", "application_date": "present (Date Started)",
                       "issued_date": "present when printed (often blank before 2025)", "permit_type": "present (title)",
                       "description": "present", "address": "present (no ZIP)", "valuation": "present (mostly $0 = unknown)",
                       "contractor_name": "present (credential contacts, name strings)", "contractor_license": "unavailable",
                       "parcel_identifier": "unavailable", "status": "unavailable", "final_date": "unavailable",
                       "expiration_date": "unavailable"},
        "knownGaps": ["GovQA lists start 2023-01; earlier Roanoke permits have no public list. "
                      "Some months posted as 'No Responsive Records'."],
    }
    d, s = G.write_snapshot(JUR, linked, cands, unl, summary)
    print(json.dumps(s["counts"]), json.dumps(s["coverage"]))
    print("failed sections:", json.dumps(s["sectionChecksFailed"])[:3000], "no total:", s["sectionChecksNoTotal"],
          "ok:", sum(1 for x in s["sectionChecks"] if x.get("ok") is True))


if __name__ == "__main__":
    main()
