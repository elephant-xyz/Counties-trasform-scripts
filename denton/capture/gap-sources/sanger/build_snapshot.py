"""Sanger (DCAD C16) monthly permit reports (2017-01 .. 2026-10) -> snapshots/sanger-monthly-permit-reports/.

Source: https://sangertexas.org/169/Monthly-Reports (DocumentCenter PDFs, one .docx); harvest.py downloads them,
textcache.py writes pypdf text to text-cache/. Each report lists the month's NEW residential, residential remodel /
other and commercial building permits: PERMIT#, DATE, PERMIT TYPE, BUILDER/CONTRACTOR, LOCATION OF WORK, $ columns.
Only building permits appear (no trade/MEP permits). Rows are free text, so:
- permit number: ^NNSAN-NNNN (spaces tolerated) or 2017-era "NN NNN"; normalized NNSAN-NNNN / NN-NNN;
- date: the token after the number (M/D/YY or M/D/YYYY). Two-digit years read as 20YY (noted). Missing -> unknown;
- address: from the last house-number token (digits, optional -digits/letter) that is followed by a word, up to the
  first money / N/A / trailing numeric column. Never edited; the raw row is kept on every line.
Link: no parcel id printed -> ADDR-ONE-PID v1 (gap_lib.CityRoll, nightly-20261130, C16; no ZIP printed).
Suffix-less addresses that prefix-match DCAD situs keys are candidates only.

usage: python3 -I build_snapshot.py   (stdlib; needs text-cache from textcache.py)
"""
import json
import os
import re
import sys
from datetime import date

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
import gap_lib as G  # noqa: E402

JUR = "sanger-monthly-permit-reports"
CITY = "C16"
RAW = os.path.join(HERE, "raw", "reports")
TXT = os.path.join(HERE, "text-cache")
PN = re.compile(r"^\s*(\d{2})\s*SAN\s*-\s*(\d{0,4})\b|^\s*(\d{2}) (\d{3})\b")
DT = re.compile(r"^(\d{1,2})/(\d{1,2})/(\d{2}|\d{4})$")
HOUSE = re.compile(r"^\d+(?:-\d+)?[A-Z]?$")
MONEY = re.compile(r"^(\$.*|N/A|\d[\d,]*\.\d\d|\d[\d,]*)$", re.I)
STOP = re.compile(r"^(PERMIT#|@@PAGE|FISCAL|MONTHLY PERMIT REPORT|\s*$)|\b(BUILDING PERMITS|PERMIT TOTALS)\b", re.I)
SECTION = re.compile(r"\b(?:JANUARY|FEBRUARY|MARCH|APRIL|MAY|JUNE|JULY|AUGUST|SEPTEMBER|OCTOBER|NOVEMBER|DECEMBER)[_ ]+\d{4}\s*[–-]\s*(.+)$", re.I)
MONTHS = {m: i for i, m in enumerate(["JANUARY", "FEBRUARY", "MARCH", "APRIL", "MAY", "JUNE", "JULY", "AUGUST",
                                       "SEPTEMBER", "OCTOBER", "NOVEMBER", "DECEMBER"], start=1)}


def period_of(fn):
    m = re.search(r"(JANUARY|FEBRUARY|MARCH|APRIL|MAY|JUNE|JULY|AUGUST|SEPTEMBER|OCTOBER|NOVEMBER|DECEMBER)[-_]+(?:_?)(\d{2,4})", fn.upper())
    if not m:
        return None
    y = m.group(2)
    y = int(y) if len(y) == 4 else 2000 + int(y)
    return "%04d-%02d" % (y, MONTHS[m.group(1)])


def blocks(text):
    section, cur = None, None
    page = 1
    for ln in text.split("\n"):
        if ln.startswith("@@PAGE"):
            page = int(ln.split()[1])
        s = SECTION.search(ln)
        if s and "TOTAL" not in ln.upper():
            section = s.group(1).strip()
        m = PN.match(ln)
        if m:
            if cur:
                yield cur
            cur = {"m": m, "lines": [ln.strip()], "section": section, "page": page}
        elif cur is not None:
            if STOP.search(ln):
                yield cur
                cur = None
            else:
                cur["lines"].append(ln.strip())
    if cur:
        yield cur


def parse(b):
    m = b["m"]
    if m.group(1):
        raw_pn = m.group(0).strip()
        pn = "%sSAN-%s" % (m.group(1), m.group(2)) if m.group(2) else None
    else:
        raw_pn = m.group(0).strip()
        pn = "%s-%s" % (m.group(3), m.group(4))
    rest = " ".join(b["lines"])[m.end():].strip()
    toks = rest.split()
    date_raw = None
    if toks and DT.match(toks[0]):
        date_raw = toks.pop(0)
    end = len(toks)
    for i, t in enumerate(toks):
        if t.startswith("$") or t.upper() == "N/A":
            end = i
            break
    body = toks[:end]
    while body and MONEY.match(body[-1]):  # trailing numeric columns ($VALUE without '$', SF) are not address
        body.pop()
    hi = None
    for i in range(len(body) - 1, -1, -1):
        if HOUSE.match(body[i]) and i + 1 < len(body) and re.search(r"[A-Za-z]", body[i + 1]):
            hi = i
            break
    addr = " ".join(body[hi:]) if hi is not None else None
    pre = " ".join(body[:hi]) if hi is not None else " ".join(body)
    return {"pn": pn, "raw_pn": raw_pn, "date_raw": date_raw, "address": addr, "type_and_builder_raw": pre or None,
            "money_raw": " ".join(toks[end:]) or None}


def date_of(raw, observed):
    if not raw:
        return {"evidence_state": "unknown", "raw": None, "source_label": "DATE", "value": None}
    m = DT.match(raw)
    mo, d, y = m.groups()
    note = None
    if len(y) == 2:
        y = "20" + y
        note = "two-digit year read as 20YY"
    out = G.date_field("%s/%s/%s" % (mo, d, y), "DATE", observed)
    out["raw"] = raw
    if note:
        out["note"] = note
    return out


def main():
    man = {}
    for l in open(os.path.join(RAW, "manifest.jsonl")):
        x = json.loads(l)
        if x["status"] == 200:
            man[x["file"]] = x
    roll = G.CityRoll({CITY, ""})
    targets = G.target_pids(CITY)
    dcad = G.dcad_permit_numbers(CITY)
    observed = date(2026, 11, 30)
    recs, read, per_file, no_pn = {}, 0, {}, []
    for fn, mm in sorted(man.items()):
        if G.sha256_file(os.path.join(RAW, fn)) != mm["sha256"]:
            raise SystemExit("sha256 mismatch " + fn)
        text = open(os.path.join(TXT, fn + ".txt")).read()
        n = 0
        for b in blocks(text):
            read += 1
            n += 1
            r = parse(b)
            r.update(file=fn, page=b["page"], section=b["section"], lines=b["lines"], m=mm)
            if not r["pn"]:
                no_pn.append(r)
                continue
            k = r["pn"]
            if k in recs:
                recs[k]["dupes"].append({"file": fn, "date_raw": r["date_raw"], "address": r["address"]})
                continue
            r["dupes"] = []
            recs[k] = r
        per_file[fn] = {"period": period_of(fn), "rows": n}
    linked, cands, unl, reasons, issued = [], [], [], {}, []
    gained = set()

    def row(r, k):
        mm = r["m"]
        iss = date_of(r["date_raw"], observed)
        if iss.get("value"):
            p = per_file[r["file"]]["period"]
            issued.append(iss["value"])
            if p and iss["value"][:7] > p:
                iss["note"] = (iss.get("note", "") + "; after report month").strip("; ")
        dm = dcad.get(k.replace(" ", "")) if k else None
        return {
            "jurisdictionKey": JUR, "source_system": "sanger-monthly-permit-report", "source_url": mm["url"],
            "source_page_url": "https://sangertexas.org/169/Monthly-Reports",
            "source_dataset_id": "sangertexas-documentcenter-%s" % r["file"].split("_")[1],
            "source_fetched_at": mm["fetchedAt"], "source_file": os.path.join(RAW, r["file"]),
            "source_file_sha256": mm["sha256"], "source_period": per_file[r["file"]]["period"],
            "source_section": r["section"],
            "source_row_key": "%s!page%d!%s" % (r["file"], r["page"], k or r["raw_pn"]),
            "source_lines_raw": r["lines"],
            "permit_number_raw": r["raw_pn"], "permit_number_normalized": k or ("UNNUMBERED:" + r["raw_pn"]),
            "permit_number_normalization": "spaces removed; NNSAN-NNNN; 2017 'NN NNN' -> NN-NNN",
            "issued_date": iss, "issued_date_label_note": "report column 'DATE' (permit issued in report month)",
            "application_date": G.unavailable("not in report"), "final_date": G.unavailable("not in report"),
            "expiration_date": G.unavailable("not in report"),
            "status": None, "status_evidence_state": "unavailable",
            "permit_type_and_builder_raw": r["type_and_builder_raw"],
            "permit_type_note": "permit type and builder print run together; not split",
            "money_columns_raw": r["money_raw"],
            "address_raw": r["address"],
            "contractor_name_raw": None, "contractor_evidence_state": "present in permit_type_and_builder_raw (unsplit)",
            "contractor_license": None, "contractor_license_evidence_state": "unavailable",
            "in_dcad_c16_by_number": bool(dm), "dcad_c16_matches": dm or [],
            "duplicate_in_reports": r.get("dupes", []), "parcel_identifier": None,
            "link_rule_version": G.ADDR_ONE_PID,
        }

    allrows = [(k, r) for k, r in recs.items()] + [(None, r) for r in no_pn]
    for k, r in allrows:
        out = row(r, k)
        reason = None
        lk = roll.link(r["address"], CITY)
        out["address_key"], out["candidate_pids_in_city"] = lk["key"], lk["pids"]
        dm = out["dcad_c16_matches"]
        if not k:
            reason = "permit_number_incomplete_in_report"
        if lk["status"] == "linked" and not reason:
            if dm and all(x["pID"] != lk["pid"] for x in dm):
                reason = "address_pid_conflicts_with_dcad_permit_pid"
            else:
                out.update(parcel_identifier=lk["pid"], parcel_identifier_kind="dcad_pid", link_rule="ADDR-ONE-PID v1")
                if dm:
                    out["issued_date_vs_dcad"] = "agrees" if any(x["issueDate"] == out["issued_date"].get("value") for x in dm) else "conflicting"
        elif lk["status"] == "linked":
            out["address_single_pid"] = lk["pid"]
        elif lk["status"] == "not_in_roll":
            sc = roll.street_candidates(r["address"], CITY)
            u = roll.link(r["address"], "")
            out["street_prefix_candidate_pids"] = sc[:20]
            out["candidate_pids_unincorporated"] = u["pids"]
            if len(sc) == 1:
                reason = reason or "suffix_missing_single_prefix_candidate"
            elif len(sc) > 1:
                reason = reason or "suffix_missing_ambiguous"
            elif u["status"] == "linked":
                reason = reason or "address_only_in_unincorporated_roll"
            else:
                reason = reason or "no_dcad_c16_situs_match"
        elif lk["status"] == "multiple_pids":
            reason = reason or "ambiguous_dcad_situs_match"
        else:
            reason = reason or "address_not_single_house_number"
        if out["parcel_identifier"]:
            linked.append(out)
            if out["parcel_identifier"] in targets:
                gained.add(out["parcel_identifier"])
        else:
            out["unlinked_reason"] = reason
            reasons[reason] = reasons.get(reason, 0) + 1
            (cands if reason in ("suffix_missing_single_prefix_candidate", "address_only_in_unincorporated_roll") else unl).append(out)
    cand_targets = {p for c in cands for p in (c.get("street_prefix_candidate_pids") or []) + (c.get("candidate_pids_unincorporated") or [])}
    summary = {
        "routeKey": JUR, "adapterKey": "pdf-report-bulk-snapshot", "dcadIssuerCode": CITY,
        "sourceSystem": "sanger-monthly-permit-report", "sourcePages": ["https://sangertexas.org/169/Monthly-Reports"],
        "reportFiles": per_file,
        "pdfParser": "pypdf text (docx via word/document.xml); block per permit-number line; reports print no per-list totals, so no count check",
        "dedupe": "exact normalized permit number (first report wins; later appearances kept in duplicate_in_reports)",
        "linkRule": G.ADDR_ONE_PID, "dcadRoll": {"file": G.NIGHTLY_1130, "sha256": roll.sha256},
        "counts": {"read": read, "distinct_permit_numbers": len(recs), "rows_without_full_number": len(no_pn),
                   "linked": len(linked), "candidates": len(cands), "unlinked": len(unl), "unlinked_by_reason": reasons,
                   "in_dcad_c16_by_exact_number": sum(1 for k in recs if dcad.get(k)),
                   "targets_in_city": len(targets), "targets_gained": len(gained),
                   "candidate_pids_in_targets": len(cand_targets & (targets | G.target_pids("")))},
        "targetsGained": sorted(gained, key=int),
        "coverage": {"issued_date": {"first": min(issued), "last": max(issued)} if issued else None},
        "capability": {"permit_number": "confirmed_present", "issued_date": "confirmed_present (2-digit years 2017-2023)",
                       "status": "unavailable", "permit_type": "present (unsplit from builder)", "description": "unavailable",
                       "valuation": "present in money_columns_raw (column set varies by year)", "address": "present (often no street suffix)",
                       "parcel_identifier": "unavailable", "contractor_name": "present (unsplit)", "contractor_license": "unavailable",
                       "application_date": "unavailable", "final_date": "unavailable", "expiration_date": "unavailable"},
        "knownGaps": ["Reports start 2017-01; only building permits (new residential, remodel/other, commercial), no MEP/trade permits",
                      "Many addresses omit the street suffix, so they stay candidates under ADDR-ONE-PID v1"],
    }
    d, s = G.write_snapshot(JUR, linked, cands, unl, summary)
    print(json.dumps(s["counts"]), s["coverage"])


if __name__ == "__main__":
    main()
