"""Bartonville (DCAD C31) staff "Monthly Permit Report" pages inside Town Council agenda packets
-> snapshots/bartonville-council-permit-reports/.

Source: Town of Bartonville meeting portal https://bartonville-tx.municodemeetings.com/ (packets are public PDFs on
mccmeetings.blob.core.usgovcloudapi.net/brtnvlletx-pubu/) plus two CivicPlus AgendaCenter packets
(townofbartonville.com/AgendaCenter, ?packet=true). Harvested by harvest_packets.py (raw/packets/manifest.jsonl).
The report page carries the header "Permit # Contact Property Permit Type Issued Date Estimated Value Square Footage
Paid Amount" (Cloudpermit export since ~2025; older system before). Cloudpermit itself requires login.

Parsing: pypdf text of pages containing "Permit #"; a row starts at a permit-number token; continuation lines are
appended. Contact/Property/Type are unlabeled free text in the text layer, so the site address is located by
roll-anchored segmentation: every (house-number token .. 2-6 following tokens) span before the issued date is tried
against the DCAD C31 situs index; the row links only when all spans that resolve point to exactly ONE pID
(ADDR-ONE-PID v1, nightly-20261130). Contractor-registration rows (C-YY-NNN, no property) are not permits and are
counted but not written. Dates are never synthesized.

usage: <python3 with pypdf> -I build_snapshot.py     (e.g. ../../snapshots/.venv/bin/python3)
"""
import json
import os
import re
import sys
from datetime import date

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
import gap_lib as G  # noqa: E402

JUR = "bartonville-council-permit-reports"
CITY = "C31"
RAW = os.path.join(HERE, "raw", "packets")
CACHE = os.path.join(HERE, "text-cache")
OBSERVED = date(2026, 11, 30)
PN_RE = re.compile(r"^(\d{2}-\d{5}-\d{2}|\d{4}-\d{3,5}|\d{2}-\d{3,5}|[A-Z]{1,4}-?\d{2,4}-\d{2,6}|C-\d{2}-\d{3,4})\b")
CONTRACTOR_RE = re.compile(r"^C-\d{2}-\d{3,4}$")
DATE_TOK = re.compile(r"^(\d{1,2})/(\d{1,2})/(\d{2}|\d{4})$")
MONEY = re.compile(r"^\$?[\d,]+\.\d\d$")
HEADER = "Permit # Contact Property Permit Type Issued Date"


def page_texts(pdf, sha):
    os.makedirs(CACHE, exist_ok=True)
    cp = os.path.join(CACHE, "%s.%s.json" % (os.path.basename(pdf), sha[:16]))
    if os.path.exists(cp):
        return json.load(open(cp))
    import pypdf
    out = []
    r = pypdf.PdfReader(pdf)
    for i, p in enumerate(r.pages, start=1):
        try:
            t = p.extract_text() or ""
        except Exception:
            continue
        if "Permit #" in t and "Issued Date" in t:
            out.append({"page": i, "text": t})
    json.dump(out, open(cp, "w"))
    return out


def rows_of(text):
    rows, cur = [], None
    for ln in text.split("\n"):
        s = " ".join(ln.split())
        if not s or s.startswith("Permit #") or "Permit Report" in s or re.match(r"^Page \d+ of \d+$", s) \
                or re.match(r"^\d{1,2}/\d{1,2}/\d{4} \d{1,2}:\d\d:\d\d [AP]M$", s) or re.match(r"^Item [A-Z]\d+\.?$", s) \
                or re.fullmatch(r"\d{1,3}", s):
            if cur and (s.startswith("Page") or "Permit Report" in s):
                rows.append(cur)
                cur = None
            continue
        if PN_RE.match(s):
            if cur:
                rows.append(cur)
            cur = [s]
        elif cur is not None:
            cur.append(s)
    if cur:
        rows.append(cur)
    return rows


def parse_row(lines):
    s = " ".join(lines)
    pn = PN_RE.match(s).group(1)
    s_dates = re.sub(r"\b(\d{1,2})/ ?(\d{1,2})/ ?(\d{2,4})\b", r"\1/\2/\3", s)
    toks = s_dates[len(pn):].split()
    di = next((i for i, t in enumerate(toks) if DATE_TOK.match(t)), None)
    rec = {"pn": pn, "line": s, "issued_raw": toks[di] if di is not None else None, "pre": toks[:di] if di is not None else toks,
           "post": toks[di + 1:] if di is not None else []}
    money = [t for t in rec["post"] if MONEY.match(t)]
    rec["money"] = money
    return rec


def iso_date(raw):
    m = DATE_TOK.match(raw or "")
    if not m:
        return G.date_field(raw, "Issued Date", OBSERVED)
    mo, d, y = m.groups()
    if len(y) == 2:
        out = G.date_field("%s/%s/20%s" % (mo, d, y), "Issued Date", OBSERVED)
        out["raw"] = raw
        out["note"] = "two-digit year printed; read as 20YY (reports are 2022-2026)"
        return out
    return G.date_field(raw, "Issued Date", OBSERVED)


def locate_address(pre, roll):
    """All house-number spans in the pre-date text that resolve in the C31 situs index."""
    hits = {}
    for i, t in enumerate(pre):
        if not re.fullmatch(r"\d+[A-Z]?", t):
            continue
        for n in range(2, 7):
            if i + n > len(pre):
                break
            span = " ".join(pre[i:i + n])
            lk = roll.link(span, CITY)
            if lk["status"] in ("linked", "multiple_pids", "zip_differs"):
                hits[span] = lk
    return hits


def main():
    man = [json.loads(l) for l in open(os.path.join(RAW, "manifest.jsonl"))]
    seen_files = {}
    for m in man:
        seen_files.setdefault(m["file"], m)
    roll = G.CityRoll({CITY})
    targets = G.target_pids(CITY)
    dcad = G.dcad_permit_numbers(CITY)
    recs, read, contractor_regs, per_file = {}, 0, 0, {}
    for fn, m in sorted(seen_files.items()):
        p = os.path.join(RAW, fn)
        if not os.path.exists(p) or m.get("status") != 200:
            continue
        if G.sha256_file(p) != m["sha256"]:
            raise SystemExit("sha256 mismatch " + p)
        pages = page_texts(p, m["sha256"])
        n = 0
        for pg in pages:
            for lines in rows_of(pg["text"]):
                r = parse_row(lines)
                if CONTRACTOR_RE.match(r["pn"]) or "Contractor Registration" in r["line"]:
                    contractor_regs += 1
                    continue
                read += 1
                n += 1
                k = r["pn"]
                if k in recs:
                    recs[k]["dupes"].append("%s!page%d" % (fn, pg["page"]))
                    continue
                recs[k] = {"r": r, "m": m, "page": pg["page"], "dupes": []}
        per_file[fn] = {"meetingDate": m.get("meetingDate"), "reportPages": [x["page"] for x in pages], "permitRows": n}
    linked, cands, unl, reasons, issued_vals = [], [], [], {}, []
    for k, e in recs.items():
        r, m = e["r"], e["m"]
        iss = iso_date(r["issued_raw"])
        if iss["value"]:
            issued_vals.append(iss["value"])
        hits = locate_address(r["pre"], roll)
        pids = sorted({p for h in hits.values() for p in h["pids"]}, key=int)
        lk_spans = {s: h for s, h in hits.items() if h["status"] == "linked"}
        out = {
            "jurisdictionKey": JUR, "source_system": "bartonville-council-packet-permit-report",
            "source_url": m["url"], "source_dataset_id": "bartonville-packet-%s" % m["file"].rsplit(".", 1)[0],
            "source_fetched_at": m["fetchedAt"], "source_file": os.path.join(RAW, m["file"]),
            "source_file_sha256": m["sha256"], "source_period": m.get("meetingDate"),
            "source_meeting_title": m.get("meetingTitle"),
            "source_row_key": "%s!page%d!%s" % (m["file"], e["page"], k), "source_lines_raw": [r["line"]],
            "permit_number_raw": r["pn"], "permit_number_normalized": k,
            "permit_number_normalization": "as printed",
            "issued_date": iss,
            "application_date": G.unavailable("report prints issued date only"),
            "final_date": G.unavailable("not in report"), "expiration_date": G.unavailable("not in report"),
            "status": None, "status_evidence_state": "unavailable",
            "permit_type": None, "permit_type_note": "Contact/Property/Type are unlabeled free text; kept in source_lines_raw",
            "description": None,
            "address_raw": None, "address_spans_resolving": sorted(hits), "valuation": None,
            "money_values_after_date_raw": r["money"],
            "valuation_evidence_state": "unknown",
            "contractor_name_raw": None, "contractor_evidence_state": "unknown",
            "contractor_note": "Contact column (applicant or contractor) not separable from address/type in the text layer",
            "contractor_license": None, "contractor_license_evidence_state": "unavailable",
            "duplicate_in_packets": e["dupes"], "parcel_identifier": None, "link_rule_version": G.ADDR_ONE_PID +
            " with roll-anchored address segmentation",
        }
        dm = dcad.get(k) or []
        out["in_dcad_c31"], out["dcad_c31_matches"] = bool(dm), dm
        reason = None
        if len(pids) == 1 and lk_spans and dm and not any(x["pID"] == pids[0] for x in dm):
            reason = "address_pid_conflicts_with_dcad_permit_pid"
            out["candidate_pids"] = pids
        elif len(pids) == 1 and lk_spans:
            span = min(lk_spans, key=len)
            if dm:
                out["dcad_pid_check"] = "agrees"
            out["address_raw"] = span
            out["address_key"] = lk_spans[span]["key"]
            out["parcel_identifier"] = pids[0]
            out["parcel_identifier_kind"] = "dcad_pid"
            out["link_rule"] = "ADDR-ONE-PID v1"
            out["is_gap_target"] = pids[0] in targets
        elif len(pids) > 1:
            reason = "ambiguous_dcad_situs_match"
            out["candidate_pids"] = pids
        elif r["issued_raw"] is None:
            reason = "row_not_parsed_no_issued_date"
        else:
            # suffix-less street candidates (never links)
            sc = set()
            for i, t in enumerate(r["pre"]):
                if re.fullmatch(r"\d+", t) and i + 1 < len(r["pre"]):
                    for n in (1, 2, 3):
                        if i + 1 + n <= len(r["pre"]):
                            c = roll.street_candidates(" ".join(r["pre"][i:i + 1 + n]), CITY)
                            if c:
                                sc |= set(c)
            out["candidate_pids"] = sorted(sc, key=int)
            reason = ("suffix_missing_single_street_candidate" if len(sc) == 1 else
                      "ambiguous_street_candidates" if sc else "address_not_found_in_dcad_c31_situs")
        if out["parcel_identifier"]:
            linked.append(out)
        else:
            out["unlinked_reason"] = reason
            reasons[reason] = reasons.get(reason, 0) + 1
            (cands if reason == "suffix_missing_single_street_candidate" else unl).append(out)
    gained = sorted({r["parcel_identifier"] for r in linked if r.get("is_gap_target")}, key=int)
    summary = {
        "routeKey": "bartonville-council-packet-permit-reports", "adapterKey": "pdf-report-bulk-snapshot",
        "dcadIssuerCode": CITY, "sourceSystem": "bartonville-council-packet-permit-report",
        "sourcePages": ["https://bartonville-tx.municodemeetings.com/", "https://www.townofbartonville.com/AgendaCenter"],
        "packetFiles": per_file,
        "pdfParser": "pypdf text of pages with the 'Permit # ... Issued Date' header; rows start at permit-number tokens",
        "dedupe": "exact permit number (first packet wins; later repeats listed in duplicate_in_packets)",
        "linkRule": G.ADDR_ONE_PID + " with roll-anchored address segmentation",
        "dcadRoll": {"file": G.NIGHTLY_1130, "sha256": roll.sha256},
        "counts": {"read": read, "distinct_permit_numbers": len(recs), "linked": len(linked),
                   "candidates": len(cands), "unlinked": len(unl), "unlinked_by_reason": reasons,
                   "in_dcad_c31_by_exact_number": sum(1 for k in recs if dcad.get(k)),
                   "contractor_registration_rows_skipped (C-YY-NNN or 'Contractor Registration' type; not permits)": contractor_regs, "linked_gap_targets": len(gained)},
        "gapTargetsGained": gained,
        "coverage": {"issued_date": {"first": min(issued_vals), "last": max(issued_vals)} if issued_vals else None},
        "capability": {"permit_number": "confirmed_present", "issued_date": "confirmed_present",
                       "status": "unavailable", "permit_type": "in raw line (unlabeled)", "address": "roll-anchored",
                       "valuation": "in raw line (unlabeled money columns)", "contractor_name": "in raw line (unlabeled)",
                       "contractor_license": "unavailable", "parcel_identifier": "unavailable",
                       "application_date": "unavailable", "final_date": "unavailable", "expiration_date": "unavailable"},
        "knownGaps": ["Packets on the municode portal start 2022-11; older AgendaCenter items are agendas only "
                      "(no packets), so Bartonville permits before ~2022-10 have no public list",
                      "Cloudpermit portal requires login"],
    }
    d, s = G.write_snapshot(JUR, linked, cands, unl, summary)
    print(json.dumps(s["counts"]), s["coverage"])


if __name__ == "__main__":
    main()
