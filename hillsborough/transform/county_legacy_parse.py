"""Parse a saved County legacy permit page (raw/county_legacy/permit/<num>.html.gz) into its fields."""
import gzip, html, re


def _f(t, k):
    m = re.search(re.escape(k) + r"\s*(?:</[^>]+>|<[^>]+>|\s)*([^<]*)", t)
    return re.sub(r"\s+", " ", html.unescape(m.group(1))).strip() if m else ""


def parse(path):
    t = gzip.open(path, "rt").read()
    if "Project No.:" not in t:
        return None
    insp = []  # (date, item code, item description, action)
    body = t.split('id="inspections"', 1)[1] if 'id="inspections"' in t else ""
    for row in re.findall(r"<tr[^>]*>(.*?)</tr>", body, re.S):
        c = [re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", x))).strip() for x in re.findall(r"<td[^>]*>(.*?)</td>", row, re.S)]
        if len(c) >= 5 and re.fullmatch(r"\d\d/\d\d/\d{4}", c[0]):
            insp.append((c[0], c[1], c[2], c[4]))
    return {"number": _f(t, "Project No.:"), "description": _f(t, "Description:"), "address": _f(t, "Address:"),
            "city": _f(t, "City:"), "parcel": _f(t, "Parcel:"), "issued": _f(t, "Permit Issue Date:"),
            "status": _f(t, "Permit Status:"), "inspections": insp, "req": t.split("\n", 1)[0]}
