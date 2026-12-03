"""Tiny end-to-end eTRAKiT harvest slice: window search -> CSV export -> per-record detail -> normalized,
linked records in the bulk-snapshot shape (linked-permits.jsonl rows). NOT a full harvest.

usage:
  python3 harvest_probe.py flower_mound APPLIED_DAY 11/18/2026
  python3 harvest_probe.py frisco PREFIX B24-0482
  python3 harvest_probe.py the_colony PREFIX 2611-02 --no-detail
writes ../captures/slice_<portal>_<value>.jsonl

Rules applied (permit-evidence preflight):
- dates are copied only from labelled detail fields; never derived from permit number/RECORDID;
- parcel link only from an exact official identifier: Flower Mound "Parcel ID: R<digits>",
  Frisco "Property Type PARCEL APN: D<digits>" -> DCAD pID <digits>; anything else stays unlinked
  (address kept as a match key, no guess);
- contractor kept as raw source-name attribution with role; no license is inferred.
"""
import csv
import hashlib
import io
import json
import os
import re
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from etrakit_client import ETrakit, PORTALS, MIN_DELAY, clean  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
CAPS = {"flower_mound": 100, "frisco": 1000, "the_colony": 300}
FIELD = r"(?:Type|Subtype|Short Description|Status|Applied Date|Approved Date|Issued Date|Finaled Date|Expiration Date|Notes|Linked Activities)"


def export_csv(c):
    data = dict(c.state); data.update(c.form)
    data.update({"ctl00$cplMain$btnExportToExcel": "", "__EVENTTARGET": "", "__EVENTARGUMENT": ""})
    wait = MIN_DELAY - (time.time() - c.last)
    if wait > 0:
        time.sleep(wait)
    r = c.s.post(c.url, data=data, timeout=120)
    c.last = time.time()
    if "csv" not in r.headers.get("content-type", ""):
        raise RuntimeError("export did not return CSV")
    return list(csv.DictReader(io.StringIO(r.content.decode("utf-8-sig"))))


def grab(text, label):
    m = re.search(re.escape(label) + r":\s*(.*?)(?=\s" + FIELD + r":|\sLinked Activities|\sParcel Info|$)", text)
    v = m.group(1).strip() if m else None
    return v or None


def mdy(v):
    m = re.fullmatch(r"(\d{1,2})/(\d{1,2})/(\d{4})", v or "")
    if not m:
        return None
    mo, d, y = map(int, m.groups())
    if y < 1950:  # e.g. 12/30/1899 placeholder -> invalid_quarantined, raw kept
        return None
    return f"{y:04d}-{mo:02d}-{d:02d}"


def parse_detail(key, html):
    t = clean(re.sub(r"<script.*?</script>|<style.*?</style>", " ", html, flags=re.S))
    i = t.find("Permit Info Type:")
    t = t[i:] if i >= 0 else ""
    rec = {"raw_fields": {}}
    for lab in ("Type", "Subtype", "Short Description", "Status", "Applied Date", "Approved Date",
                "Issued Date", "Finaled Date", "Expiration Date"):
        rec["raw_fields"][lab] = grab(t, lab)
    for lab, out in (("Applied Date", "applied_date"), ("Issued Date", "issued_date"),
                     ("Finaled Date", "finaled_date")):
        raw = rec["raw_fields"][lab]
        rec[out] = mdy(raw)
        rec[out + "_state"] = ("confirmed_present" if rec[out] else
                               "invalid_quarantined" if raw else "confirmed_empty" if t else "unknown")
    m = re.search(r"Address:\s*(.*?)\s+City/State/Zip:\s*(.*?)\s+Property Type\s*(\w*)\s+(?:Parcel ID|APN):\s*(\S+)", t)
    rec["site_address"], rec["site_csz"], rec["property_type"], rec["source_parcel_id"] = (m.groups() if m else (None,) * 4)
    pid = None
    if rec["source_parcel_id"]:
        if key == "flower_mound" and re.fullmatch(r"R\d+", rec["source_parcel_id"]):
            pid = str(int(rec["source_parcel_id"][1:]))
        if key == "frisco" and rec["property_type"] in ("PARCEL", "") and re.fullmatch(r"D\d+", rec["source_parcel_id"]):
            pid = str(int(rec["source_parcel_id"][1:]))
    rec["dcad_pid"] = pid
    rec["link_basis"] = "exact_source_parcel_id" if pid else "unlinked_address_only"
    contacts = []
    cm = re.search(r"Contact Type Name Phone E-mail Address City/State/Zip (.*?) Description Amount", t)
    if cm:
        for m2 in re.finditer(r"\b(APPLICANT|OWNER|CONTRACTOR|[A-Z]{2,6}\. CTR\.)\s+(.+?)\s+\((?:\d{3})?\)", cm.group(1)):
            if m2.group(1) not in ("OWNER", "APPLICANT"):  # owner/applicant are personal data: not retained
                contacts.append({"role": m2.group(1), "name_raw": m2.group(2).strip(), "license": None,
                                 "license_state": "unavailable"})
    rec["contacts"] = contacts
    insp = re.findall(r"([A-Z][A-Z .&/-]+?) (APPROVED|FAILED|PASSED|CANCELLED|PARTIAL|NOT READY|COMM FAILED)\s+(\d{1,2}/\d{1,2}/\d{4})", t)
    rec["inspection_count_parsed"] = len(insp)
    return rec


def main():
    key, mode, value = sys.argv[1], sys.argv[2], sys.argv[3]
    want_detail = "--no-detail" not in sys.argv
    c = ETrakit(PORTALS[key]); c.open()
    by = {"APPLIED_DAY": ("Permit_Main.APPLIED", "EQUALS"), "PREFIX": ("Permit_Main.PERMIT_NO", "BEGINS WITH")}[mode]
    c.search(by[0], by[1], value)
    _, grid = c.grid()
    rows = export_csv(c) if grid else []
    terminal = len(rows) < CAPS[key]
    out_path = os.path.join(HERE, "..", "captures", f"slice_{key}_{re.sub('[^A-Za-z0-9-]', '_', value)}.jsonl")
    n_linked = 0
    with open(out_path, "w") as f:
        for r in rows:
            pn = r.get("Permit Number") or r.get("PERMIT NO")
            rec = {"jurisdiction": key, "permit_number": pn, "record_id": r.get("RECORDID"),
                   "list_row": r, "window": [by[0], by[1], value], "window_terminal": terminal}
            if want_detail:
                d = ETrakit(PORTALS[key] + "?activityNo=" + pn, log=c.log); d.s = c.s; d.last = c.last
                st, html = d._req("GET", "detail_get"); c.last = d.last
                rec["source_http_request"] = {"method": "GET", "url": d.url}
                rec["detail_sha256"] = hashlib.sha256(html.encode()).hexdigest()
                rec.update(parse_detail(key, html))
                n_linked += bool(rec.get("dcad_pid"))
            rec["parcel_identifier"] = rec.get("dcad_pid")
            f.write(json.dumps(rec) + "\n")
    print(json.dumps({"portal": key, "window": value, "rows": len(rows), "terminal": terminal,
                      "linked": n_linked, "requests": len(c.log),
                      "errors": sum(1 for x in c.log if x["error"] or (x["status"] or 0) >= 400),
                      "out": os.path.abspath(out_path)}))


if __name__ == "__main__":
    main()
