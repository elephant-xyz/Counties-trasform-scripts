"""Justin (C09) and Northlake (C33) Archive Center permit reports -> snapshots (fork B, 2026-11-30).

Sources (anonymous CivicPlus Archive Center, AMID 43 on each site):
  Justin    https://cityofjustin.com/Archive.aspx?AMID=43            "Single-Family Residential Building Permit Reports"
            58 monthly reports 2022-01..2026-10 (XLSX; 2022-01..2023-06 as PDF tables)
  Northlake https://www.town.northlake.tx.us/Archive.aspx?AMID=43    "Commercial & Residential Permits"
            59 monthly reports 2021-12..2026-10 (XLSX/XLS, all permit types)
Link: printed Parcel ID (digits, in DCAD roll) -> exact_source_parcel_id (unless the address resolves to another
single pID); otherwise ADDR-ONE-PID v1 (gap_lib.CityRoll, nightly-20261130). Suffix-less addresses that only
prefix-match DCAD situs keys are candidates, never links. Dates are the printed dates; never derived from numbers.
Phone-number columns are not copied into rows (still in the raw files, sha256-pinned).
usage: snapshots/.venv/bin/python3 -I build_reports.py   (needs openpyxl, xlrd, pypdf)
"""
import datetime as DT, json, os, re, sys
HERE = os.path.dirname(os.path.abspath(__file__))
GS = os.path.dirname(HERE)
sys.path.insert(0, GS)
import gap_lib as G  # noqa
import openpyxl, xlrd, pypdf  # noqa

OBS = DT.date(2026, 11, 30)
SUFX = {"TRAIL", "DRIVE", "DR", "LANE", "LN", "COURT", "CT", "WAY", "ROAD", "RD", "STREET", "ST", "CIRCLE", "CIR",
        "AVENUE", "AVE", "PLACE", "PL", "BOULEVARD", "BLVD", "PARKWAY", "PKWY", "TERRACE", "LOOP", "PATH", "RUN", "BEND", "COVE"}


def manifest(d):
    out = {}
    for l in open(os.path.join(d, "manifest.jsonl")):
        m = json.loads(l); out[m["adid"]] = m
    ren = {}
    for l in open(os.path.join(d, "renames.jsonl")):
        r = json.loads(l); ren[r["adid"]] = r
    return out, ren


def dfield(v, label):
    if v is None or v == "":
        return {"evidence_state": "unknown", "raw": None, "source_label": label, "value": None}
    if isinstance(v, DT.datetime):
        d = v.date()
    elif isinstance(v, float):
        d = (DT.datetime(1899, 12, 30) + DT.timedelta(days=v)).date()
    else:
        s = str(v).strip()
        m = re.match(r"(\d{1,2})/(\d{1,2})/(\d{4})", s)
        if not m:
            return {"evidence_state": "invalid_quarantined", "raw": s, "source_label": label, "value": None, "note": "unparseable"}
        d = DT.date(int(m.group(3)), int(m.group(1)), int(m.group(2)))
    raw = v.isoformat() if isinstance(v, DT.datetime) else v
    if d > OBS or d.year < 1990:
        return {"evidence_state": "invalid_quarantined", "raw": raw, "source_label": label, "value": None, "note": "future_or_too_old"}
    return {"evidence_state": "confirmed_present", "raw": raw, "source_label": label, "value": d.isoformat()}


def xl_rows(path):
    if path.endswith(".xls"):
        s = xlrd.open_workbook(path).sheet_by_index(0)
        return [s.row_values(i) for i in range(s.nrows)], "sheet0"
    ws = openpyxl.load_workbook(path, read_only=True, data_only=True).worksheets[0]
    return [list(r) for r in ws.iter_rows(values_only=True)], ws.title


def table(path):
    rows, sheet = xl_rows(path)
    for i, r in enumerate(rows[:8]):
        cells = [str(c).strip() if c is not None else "" for c in r]
        if any(c in ("Permit #", "Permit Number", "Project Site Address") for c in cells):
            hdr = cells
            for j, rr in enumerate(rows[i + 1:], start=i + 2):
                rec = {}
                for k in range(min(len(hdr), len(rr))):
                    if hdr[k] and hdr[k] not in rec:
                        rec[hdr[k]] = rr[k]
                if any(v not in (None, "") for v in rec.values()):
                    yield "%s!row%d" % (sheet, j), rec
            return


SUFX_RE = "|".join(sorted(SUFX, key=len, reverse=True))
PNUM = re.compile(r"(?<![\d/-])(\d{2}-\d{6}|2\d{5})(?![\d/-])")
DATE1 = re.compile(r"^\s*(\d{1,2}/\d{1,2}/\d{4})")
ADDR = re.compile(r"(?<![\d/.])(\d{1,5}\s+(?:[NSEW]\.?\s+)?[A-Za-z][A-Za-z']*(?:\s+[A-Za-z][A-Za-z']*){0,3}?\s+(?:%s))\b\.?" % SUFX_RE, re.I)


def pdf_rows(path):
    """Generic: each permit number (NN-NNNNNN or 2NNNNN) starts a record that runs to the next number; the first
    date right after the number is the permit date (if printed); the first house-number + street + suffix in the
    record is the site address. Records whose address cannot be found keep address null."""
    txt = "\n".join(p.extract_text() or "" for p in pypdf.PdfReader(path).pages)
    flat = re.sub(r"\s+", " ", txt)
    ms = list(PNUM.finditer(flat))
    for i, m in enumerate(ms):
        seg = flat[m.end(): ms[i + 1].start() if i + 1 < len(ms) else len(flat)]
        d = DATE1.match(seg)
        rest = seg[d.end():] if d else seg
        rest = re.sub(r"^\s*\w+\s+\d{1,2}/\d{1,2}/\d{4}\s+\d{1,2}:\d{2}(?:\s*[AP]M)?", " ", rest)
        rest = re.sub(r"^\s*at\s+[\d:]+\s*[AP]M", " ", rest)
        a = ADDR.search(rest[:200])
        a = a.group(1) if a else None
        if not a:
            b = re.search(r"\(R\):?\s*(\d{1,5}\s[^;]{2,60});", rest[:250])
            a = b.group(1).strip() if b else None
        yield "pdf#%d" % (i + 1), {"Permit #": m.group(1), "Permit Date": d.group(1) if d else None,
                                   "Project Site Address": a,
                                   "_raw_segment": (m.group(1) + seg)[:400]}


def J(x):
    if isinstance(x, dict):
        return {k: J(v) for k, v in x.items()}
    if isinstance(x, list):
        return [J(v) for v in x]
    if isinstance(x, (DT.datetime, DT.date, DT.time)):
        return x.isoformat()
    return x


def g(rec, *keys):
    for k in keys:
        if k in rec and rec[k] not in (None, ""):
            return rec[k]
    return None


def build(jur, code, raw_dir, page, cityword, kind):
    man, ren = manifest(raw_dir)
    roll = G.CityRoll({code})
    dcad = G.dcad_permit_numbers(code)
    remaining = set(json.load(open(os.path.join(G.PERMIT_PORTALS, "gap-buildings", "remaining-after-candrules.json")))["remaining"])
    recs, read, nonum, files = {}, 0, [], {}
    for adid, m in man.items():
        fn = ren[adid]["file"]; p = os.path.join(raw_dir, fn)
        if G.sha256_file(p) != m["sha256"]:
            raise SystemExit("sha mismatch " + p)
        it = pdf_rows(p) if fn.endswith(".pdf") else table(p) if fn.endswith((".xlsx", ".xls")) else []
        cnt = 0
        for key, rec in it:
            cnt += 1; read += 1
            num = g(rec, "Permit #", "Permit Number")
            num = str(int(num)) if isinstance(num, float) else (str(num).strip() if num is not None else None)
            e = {"rec": rec, "m": m, "file": fn, "key": key}
            if not num:
                nonum.append(e); continue
            k = re.sub(r"\s+", "", num.upper()).lstrip("$")
            if k in recs:
                recs[k]["dupes"].append("%s:%s" % (fn, key)); continue
            e["dupes"] = []; e["num"] = num; recs[k] = e
        files[fn] = {"adid": adid, "title": m.get("title"), "rows": cnt, "sha256": m["sha256"]}
    linked, cands, unl, reasons = [], [], [], {}
    items = [(k, e) for k, e in recs.items()] + [(None, e) for e in nonum]
    for k, e in items:
        rec, m = e["rec"], e["m"]
        addr_raw = g(rec, "Project Site Address", "Address")
        addr_raw = str(addr_raw).strip() if addr_raw is not None else None
        addr, zip5 = (None, None)
        if addr_raw:
            a = addr_raw
            from iworq_map import split_address
            a, zip5 = split_address(a, [cityword])
            addr = re.split(r"\s+-\s+", a or "")[0].strip() or None
        contractor = g(rec, "Company Name", "Primary Contractor Company Name")
        val = g(rec, "Estimated Job Valuation", "Declared Value")
        parcel = g(rec, "Parcel ID")
        parcel = str(int(parcel)) if isinstance(parcel, float) else (str(parcel).strip() if parcel else None)
        dm = dcad.get(k) if k else None
        keep = {kk: (vv.isoformat() if isinstance(vv, (DT.datetime, DT.date, DT.time)) else vv) for kk, vv in rec.items() if "phone" not in kk.lower()}
        out = {
            "jurisdictionKey": jur, "source_system": "civicplus-archive-center", "source_url": m["url"],
            "source_page": page, "source_title": m.get("title"), "source_dataset_id": "%s-ADID-%s" % (jur, m["adid"]),
            "source_fetched_at": m["fetchedAt"], "source_file": os.path.join(raw_dir, e["file"]),
            "source_file_sha256": m["sha256"], "source_row_key": "%s:%s" % (e["file"], e["key"]),
            "source_row_raw": keep, "source_row_note": "phone columns omitted from this copy",
            "permit_number_raw": e.get("num"), "permit_number_normalized": k or "NONUM:%s:%s" % (e["file"], e["key"]),
            "permit_number_normalization": "strip spaces; upper; leading $ removed",
            "issued_date": dfield(g(rec, "Issued Date", "Permit Date"), "Issued Date" if "Issued Date" in rec else "Permit Date"),
            "application_date": G.unavailable("not printed"), "final_date": G.unavailable("not printed"),
            "expiration_date": G.unavailable("not printed"),
            "status": (lambda v: v.isoformat() if isinstance(v, (DT.datetime, DT.date)) else v)(g(rec, "Main Status", "Permit Status")), "status_evidence_state": "stale" if g(rec, "Main Status", "Permit Status") else "unavailable",
            "permit_type": g(rec, "Permit Type"),
            "status_raw_date": None, "permit_subtype": g(rec, "Permit Subtype"),
            "description": g(rec, "Description of work to be done"),
            "address_raw": addr_raw, "address_street": addr, "address_zip": zip5,
            "legal_description": g(rec, "Legal Description (Subdivision/Block/Lot #)", "Subdivision"),
            "valuation": val, "valuation_evidence_state": "present" if val not in (None, "") else ("unknown" if kind == "justin" else "unavailable"),
            "contractor_name_raw": contractor, "contractor_evidence_state": "source_name_only" if contractor else "unknown",
            "contractor_license": None, "contractor_license_evidence_state": "unavailable",
            "site_parcel_raw": parcel, "in_dcad_issuer_by_number": bool(dm), "dcad_matches": dm or [],
            "duplicate_rows": e.get("dupes", []), "parcel_identifier": None,
        }
        out = J(out)
        al = roll.link(addr, code, zip5)
        out["address_key"], out["address_link_status"], out["candidate_pids_in_city"] = al["key"], al["status"], al["pids"]
        reason = None
        if not k:
            reason = "permit_number_missing"
        elif parcel and parcel.isdigit():
            pid = str(int(parcel))
            if pid not in roll.all_pids:
                reason = "parcel_pid_not_in_dcad_roll"
            elif al["status"] == "linked" and al["pid"] != pid:
                reason = "parcel_address_conflict"
            else:
                out.update(parcel_identifier=pid, link_rule="exact_source_parcel_id")
        elif al["status"] == "linked":
            out.update(parcel_identifier=al["pid"], link_rule=G.ADDR_ONE_PID)
        else:
            sc = roll.street_candidates(addr, code) if al["status"] == "not_in_roll" else []
            if len(sc) == 1:
                reason = "suffix_missing_single_prefix_candidate"; out["candidate_pids_in_city"] = sc
            elif sc:
                reason = "suffix_missing_ambiguous"; out["candidate_pids_in_city"] = sc
            else:
                reason = {"no_address": "address_missing", "not_in_roll": "no_dcad_situs_match",
                          "multiple_pids": "ambiguous_dcad_situs_match", "zip_differs": "zip_differs"}[al["status"]]
        if out["parcel_identifier"]:
            out["parcel_identifier_kind"] = "dcad_pid"
            out["link_rule_version"] = out["link_rule"]
            out["is_gap_target_remaining"] = out["parcel_identifier"] in remaining
            linked.append(out)
        else:
            out["unlinked_reason"] = reason
            reasons[reason] = reasons.get(reason, 0) + 1
            (cands if reason == "suffix_missing_single_prefix_candidate" else unl).append(out)
    dates = sorted(r["issued_date"]["value"] for r in linked + cands + unl if r["issued_date"]["value"])
    gained = sorted({r["parcel_identifier"] for r in linked} & remaining, key=int)
    summary = {
        "routeKey": jur, "adapterKey": "civicplus-archive-permit-reports", "dcadIssuerCode": code,
        "sourceSystem": "civicplus-archive-center", "sourcePages": [page], "sourceFiles": files,
        "dedupe": "exact normalized permit number (first report wins; later copies listed in duplicate_rows)",
        "linkRule": "exact_source_parcel_id (printed Parcel ID) else " + G.ADDR_ONE_PID + "; suffix-less prefix matches = candidates",
        "dcadRoll": {"file": G.NIGHTLY_1130, "sha256": roll.sha256},
        "counts": {"read": read, "distinct_permit_numbers": len(recs), "rows_without_permit_number": len(nonum),
                   "linked": len(linked), "linked_by_parcel_id": sum(1 for r in linked if r["link_rule"] == "exact_source_parcel_id"),
                   "candidates": len(cands), "unlinked": len(unl), "unlinked_by_reason": reasons,
                   "in_dcad_issuer_by_exact_number": sum(1 for r in linked + cands + unl if r["in_dcad_issuer_by_number"]),
                   "remaining_targets_in_city": len(G.target_pids(code) & remaining), "remaining_targets_gained": len(gained)},
        "coverage": {"issued_date": {"first": dates[0] if dates else None, "last": dates[-1] if dates else None}},
        "targets": {"definition": "linked pIDs in gap-buildings/remaining-after-candrules.json", "pidsGained": len(gained)},
        "targetsGained": gained,
        "capability": {"permit_number": "present", "issued_date": "present (printed)", "status": "stale (report time)",
                       "address": "present", "parcel_identifier": "printed Parcel ID (Northlake 2021-12..2022-06, sparse) else address",
                       "valuation": "present (Justin)" if kind == "justin" else "unavailable",
                       "contractor_name": "source name only", "contractor_license": "unavailable",
                       "application_date": "unavailable", "final_date": "unavailable", "expiration_date": "unavailable"},
        "knownGaps": ["Justin lists only new single-family residential permits; 2023-01/02 PDFs are image-only (not OCRed); 2022-10 report says NA" if kind == "justin" else
                      "Northlake reports start 2021-12; earlier months are not in the Archive module"],
    }
    return G.write_snapshot(jur, linked, cands, unl, summary)


if __name__ == "__main__":
    for args in (("justin-archive-permit-reports", "C09", os.path.join(GS, "justin", "raw-v2", "amid43"),
                  "https://cityofjustin.com/Archive.aspx?AMID=43", "Justin", "justin"),
                 ("northlake-archive-permit-reports", "C33", os.path.join(GS, "northlake", "raw-v2", "amid43"),
                  "https://www.town.northlake.tx.us/Archive.aspx?AMID=43", "Northlake", "northlake")):
        d, s = build(*args)
        print(d, json.dumps(s["counts"]), json.dumps(s["coverage"]))
