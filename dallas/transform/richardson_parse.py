"""Parse City of Richardson "BUILDING PERMITS" monthly reports (PN-RBP4002) into permit rows.

Input : captures/permits/richardson/reports/*.pdf + receipts.jsonl (raw PDFs saved from the
        browser session; www.cor.net returns an Akamai 403 to plain HTTP from this egress).
Output: captures/permits/richardson/parsed.jsonl, one row per PERMIT line:
        application number/type/zoning, location, construction area, valuation, tenant, suite,
        owner, property (subdivision), legal, county, permit type, issued date, status,
        work description, and the report file + URL it came from.

The PDFs print every report line as one text string (newer reports add a second, value-only
copy of each line without labels). Only labeled strings are used, so both layouts parse the
same way. Contractor fields are kept out on purpose: the report is not an official identity
source for companies.

Usage: richardson_parse.py [file ...]     (default: every PDF in the receipts)
"""
import json, os, re, sys, zlib, collections

WD = os.environ["DALLAS_WORKDIR"]
D = f"{WD}/captures/permits/richardson"
STREAM = re.compile(rb"<<([^<>]*?(?:<<[^<>]*>>[^<>]*?)*)>>\s*stream\r?\n")
STR = re.compile(rb"\[((?:[^\]\\]|\\.)*)\]\s*TJ|\(((?:[^()\\]|\\.)*)\)\s*Tj")
LIT = re.compile(rb"\(((?:[^()\\]|\\.)*)\)")


def unesc(b):
    b = re.sub(rb"\\([nrtbf()\\])", lambda m: {b"n": b"\n", b"r": b"\r", b"t": b"\t", b"b": b"", b"f": b""}.get(m.group(1), m.group(1)), b)
    b = re.sub(rb"\\([0-7]{1,3})", lambda m: bytes([int(m.group(1), 8) & 255]), b)
    return b.decode("latin1")


def lines(pdf):
    raw = open(pdf, "rb").read()
    out = []
    for m in STREAM.finditer(raw):
        hdr = m.group(1)
        lm = re.search(rb"/Length\s+(\d+)(?!\s+\d+\s+R)", hdr)
        if not lm or b"FlateDecode" not in hdr:
            continue
        st = m.end()
        try:
            data = zlib.decompress(raw[st:st + int(lm.group(1))])
        except zlib.error:
            continue
        for s in STR.finditer(data):
            out.append("".join(unesc(x.group(1)) for x in LIT.finditer(s.group(1))) if s.group(1) is not None else unesc(s.group(2)))
    return out


LABELS = ("APPLICATION #:", "LOCATION:", "ALT. ADDRESS/TENANT:", "OWNER:", "INFO:", ":", "PERMIT:", "WORK DESC:")
HEADER = re.compile(r"CITY OF RICHARDSON|PN-RBP4002|PERMITS PRINTED")


def sp(s):
    return re.sub(r"\s+", " ", s or "").strip() or None


def parse(pdf, meta):
    rows, app = [], None
    for ln in lines(pdf):
        s = ln.strip()
        if not s or HEADER.search(s):
            continue
        if s.startswith("*****"):
            app = None
            continue
        if not s.startswith(LABELS):
            continue                      # value-only duplicate line (newer layout)
        if s.startswith("APPLICATION #:"):
            m = re.match(r"APPLICATION #:\s*(\S+)\s+TYPE:\s*(.*?)\s{2,}ZONING:\s*(.*)$", s)
            app = {"application": m.group(1) if m else sp(s[14:]), "app_type": sp(m.group(2)) if m else None,
                   "zoning": sp(m.group(3)) if m else None, "county": None, "legal": []}
            continue
        if app is None:
            continue                      # permit lines continued from a block whose header we skipped
        if s.startswith("LOCATION:"):
            m = re.match(r"LOCATION:\s*(.*?)\s{2,}CONSTRUCTION AREA:\s*([\d,]*)\s+VALUATION:\s*([\d,.\-]*)", s)
            if m:
                app.update(location=sp(m.group(1)), area=m.group(2).replace(",", "") or None, valuation=m.group(3).replace(",", "") or None)
            else:
                app["location"] = sp(s[9:].split("  ")[0])
        elif s.startswith("ALT. ADDRESS/TENANT:"):
            m = re.match(r"ALT\. ADDRESS/TENANT:\s*(.*?)\s{2,}SUITE:\s*(.*)$", s)
            if m:
                app.update(tenant=sp(m.group(1)), suite=sp(m.group(2)))
        elif s.startswith("OWNER:"):
            m = re.match(r"OWNER:\s*(.*?)\s{2,}PROPERTY:\s*(.*?)\s{2,}GENERAL:", s)
            if m:
                app.update(owner=sp(m.group(1)), property=sp(m.group(2)))
        elif s.startswith(("INFO:", ":")):
            # three 42-char columns: owner address | property legal/county | contractor
            cols = re.split(r"\s{2,}(?=(?:INFO)?:)", ln.strip())
            mid = cols[1] if len(cols) > 1 else ""
            v = sp(re.sub(r"\s*CONTRACTOR:.*$", "", re.sub(r"^(INFO)?:", "", mid)))
            if v:
                c = re.match(r"(DALLAS|COLLIN) COUNTY$", v)
                if c:
                    app["county"] = c.group(1)
                else:
                    app["legal"].append(v)
        elif s.startswith("PERMIT:"):
            m = re.match(r"PERMIT:\s*(.*?)\s{2,}ISSUED:\s*(\S*)\s+STATUS:\s*(.*?)\s{2,}STRUCTURE", s)
            if m:
                iss = m.group(2)
                y = None
                if re.match(r"\d\d/\d\d/\d\d$", iss):
                    mo, d, yy = iss.split("/"); y = f"20{yy}-{mo}-{d}"
                rows.append({**{k: v for k, v in app.items() if k != "legal"}, "legal": "; ".join(app["legal"]) or None,
                             "permit_type": sp(m.group(1)), "issue_date": y, "status": sp(m.group(3)), "work_desc": None,
                             "file": meta["file"], "url": meta["url"], "report": meta["label"] + " " + meta["year"]})
        elif s.startswith("WORK DESC:") and rows and rows[-1]["application"] == app["application"]:
            m = re.match(r"WORK DESC:\s*(.*?)\s{2,}DESC:\s*(.*)$", s)
            rows[-1]["work_desc"] = sp(m.group(1)) if m else sp(s[10:])
    return rows


def main():
    recs = [json.loads(l) for l in open(f"{D}/receipts.jsonl")]
    want = set(sys.argv[1:])
    allrows, per = [], collections.Counter()
    for r in recs:
        if want and r["file"] not in want:
            continue
        rows = parse(f"{D}/reports/{r['file']}", r)
        allrows += rows; per[r["file"]] = len(rows)
    with open(f"{D}/parsed.jsonl", "w") as f:
        for x in allrows:
            f.write(json.dumps(x) + "\n")
    apps = {(x["application"]) for x in allrows}
    cty = collections.Counter(x["county"] for x in {x["application"]: x for x in allrows}.values())
    print(json.dumps({"files": len(per), "files_with_zero_rows": [k for k, v in per.items() if v == 0],
                      "permit_rows": len(allrows), "applications": len(apps), "applications_by_county": cty,
                      "no_location": sum(1 for x in allrows if not x.get("location")),
                      "no_issue_date": sum(1 for x in allrows if not x["issue_date"])}, default=str))


if __name__ == "__main__":
    main()
