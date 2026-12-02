"""New County-group records for Hillsborough: full sales history (HCPA allsales) and exemptions (HCPA layer 3).

Operator decisions (2026-11-26):
  * Published records stay byte-identical; only new records are added.
  * A published dated sale that matches an allsales row on parcel + year-month + price is the same sale:
    the allsales row is skipped (one allsales row consumed per published match).
  * No person/company records from GRANTOR/GRANTEE (names only, no structured identity).
  * Exemptions: one tax_jurisdiction per parcel (Hillsborough County roll) linked from the existing 2026
    tax record, with one tax_exemption per HCPA exemption row. Codes with no lexicon type keep a null type.
"""
import collections, glob, gzip, json, os, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from dbf import read_dbf

SALES_REQ = {
    "method": "POST",
    "url": "https://downloads.hcpafl.org",
    "headers": {"content-type": "application/x-www-form-urlencoded"},
    "body": "__EVENTTARGET=grdFiles%24ctl00%24ctl04%24ctl00&__EVENTARGUMENT=",
}
DEED_TYPE = {
    "WD": "Warranty Deed", "QC": "Quitclaim Deed", "SD": "Sheriff's Deed", "TD": "Tax Deed",
    "TR": "Trustee's Deed", "PR": "Personal Representative Deed", "ED": "Personal Representative Deed",
    "AD": "Administrator's Deed", "GD": "Guardian's Deed", "AG": "Contract for Deed",
    "AS": "Assignment of Contract", "AA": "Assignment of Contract", "MD": "Special Master’s Deed",
    "CT": "Miscellaneous", "DD": "Miscellaneous", "CD": "Miscellaneous", "FD": "Miscellaneous",
    "FS": "Miscellaneous", "QD": "Miscellaneous",
}
EXEMPTION_TYPE = {
    "HX": "Homestead", "HB": "Homestead", "PI": "Homestead", "H2": "Homestead", "NI": "Homestead",
    "WF": "Wid/Vet/Dis", "WM": "Wid/Vet/Dis", "PD": "Wid/Vet/Dis", "BL": "Wid/Vet/Dis",
    "VW": "Wid/Vet/Dis", "VWS": "Wid/Vet/Dis", "VT": "Wid/Vet/Dis", "VTS": "Wid/Vet/Dis",
    "CV": "Wid/Vet/Dis", "CVS": "Wid/Vet/Dis", "SSV": "Wid/Vet/Dis", "TP": "Wid/Vet/Dis", "QP": "Wid/Vet/Dis",
    "SX": "Senior", "S5": "Senior",
    "LH": "Affordable Housing", "MLH": "Affordable Housing", "LHT": "Affordable Housing",
}
TAX_YEAR = 2026


def sale_type(qu, rea):
    if rea == "2B":
        return "ShortSale"
    if rea == "2A":
        return "ReoPostForeclosureSale"
    if qu == "Q":
        return "TypicallyMotivated"
    return None


def load_sales(H, folio2strap, published_straps, existing_keys):
    """existing_keys: Counter of (strap, 'YYYY-MM', price) for published dated sales."""
    remaining = collections.Counter(existing_keys)
    out = collections.defaultdict(list)
    st = collections.Counter()
    for o in read_dbf(f"{H}/raw/sales/x/allsales.dbf"):
        st["rows"] += 1
        strap = folio2strap.get(o["FOLIO"])
        if not strap:
            st["unlinked_no_strap"] += 1
            continue
        if strap not in published_straps:
            st["unlinked_not_in_county_group"] += 1
            continue
        d = o["S_DATE"]
        date = f"{d[:4]}-{d[4:6]}-{d[6:8]}"
        price = float(o["S_AMT"])
        k = (strap, date[:7], price)
        if remaining[k] > 0:
            remaining[k] -= 1
            st["skipped_already_published"] += 1
            continue
        doc = o["DOC_NUM"] or (f"{o['OR_BK']}-{o['OR_PG']}" if o["OR_BK"] else f"{d}-{int(price)}")
        rid = f"{strap}:{doc}"
        sale = {"request_identifier": rid, "source_http_request": SALES_REQ,
                "ownership_transfer_date": date, "purchase_price_amount": price}
        t = sale_type(o["QU"], o["REA_CD"])
        if t:
            sale["sale_type"] = t
        deed = {"request_identifier": rid, "source_http_request": SALES_REQ}
        if o["OR_BK"]:
            deed["book"] = o["OR_BK"]
        if o["OR_PG"]:
            deed["page"] = o["OR_PG"]
        if o["DOC_NUM"]:
            deed["instrument_number"] = o["DOC_NUM"]
        dt = DEED_TYPE.get(o["S_TYPE"])
        if dt:
            deed["deed_type"] = dt
        has_deed = any(k in deed for k in ("book", "page", "instrument_number", "deed_type"))
        out[strap].append((sale, deed if has_deed else None))
        st["new"] += 1
    st["published_dated_sales_unmatched"] = sum(v for v in remaining.values() if v > 0)
    return out, st


def load_exemptions(H, published_straps):
    req_by_file = {}
    for line in open(f"{H}/raw/exemptions/manifest.jsonl"):
        m = json.loads(line)
        req_by_file[os.path.basename(m["file"])] = m["source_http_request"]
    out = collections.defaultdict(list)
    st = collections.Counter()
    for f in sorted(glob.glob(f"{H}/raw/exemptions/pages/*.json.gz")):
        req = req_by_file[os.path.basename(f)]
        for ft in json.loads(gzip.open(f).read())["features"]:
            a = ft["attributes"]
            st["rows"] += 1
            strap = (a["STRAP"] or "").strip()
            if strap not in published_straps:
                st["unlinked"] += 1
                continue
            code = (a["EX_CODE"] or "").strip()
            ex = {"request_identifier": str(a["OBJECTID"]), "source_http_request": req, "tax_year": TAX_YEAR}
            t = EXEMPTION_TYPE.get(code)
            if t:
                ex["exemption_type"] = t
            else:
                st["type_null"] += 1
            if a["EX_VALUE"] is not None:
                ex["exemption_value"] = a["EX_VALUE"]
            out[strap].append((req, ex))
            st["linked"] += 1
    return out, st


def jurisdiction(strap, req):
    return {"request_identifier": strap, "source_http_request": req,
            "jurisdiction_name": "Hillsborough County", "jurisdiction_type": "County"}
