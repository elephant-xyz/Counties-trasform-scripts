"""Burbank monthly PERMITS ISSUED / PERMITS FINALED PDFs -> NDJSON. Owner and contractor blocks are never stored.
Checks the rows read against the printed section totals. usage: parse_burbank_reports.py <dir with manifest.json> <out.ndjson>"""
import collections, json, os, re, sys
import pdfplumber
src, out = sys.argv[1:3]
D = r"\d{1,2}/\d{1,2}/\d{4}"
HEAD = re.compile(r"^Issued Date: Permit Number: Permit Type:\s*(\S+)?\s*$")
tot = collections.Counter(); bad = []
def iso(s):
    m, d, y = s.split("/"); return f"{y}-{int(m):02d}-{int(d):02d}"
with open(out, "w") as o:
    for e in json.load(open(os.path.join(src, "manifest.json"))):
        if not e.get("present"): tot["missing_docs"] += 1; continue
        with pdfplumber.open(os.path.join(src, e["file"])) as pdf:
            lines = [l.strip() for p in pdf.pages for l in (p.extract_text(use_text_flow=True) or "").split("\n") if l.strip()]
        t = "\n".join(lines)   # some finaled reports print each label on its own line
        t = re.sub(r"Issued Date: Permit Number:\nPermit Type:\n", "Issued Date: Permit Number: Permit Type: ", t)
        t = re.sub(r"\nFinal Date:\nPermit Status:", " Final Date: Permit Status:", t); t = re.sub(rf"({D})\n(.* Final Date: Permit Status:)", r"\1 \2", t); lines = t.split("\n")
        kind = "finaled" if any("PERMITS FINALED" in l for l in lines[:12]) else "issued" if any("PERMITS ISSUED" in l for l in lines[:12]) else None
        if not kind: bad.append((e["file"], "unknown layout", lines[:4])); continue
        rows, printed, i = 0, 0, 0; labels = sum(l.count("Permit Number:") for l in lines)
        for i, l in enumerate(lines):
            m = re.match(r"^(\d+)\s.*Total Permits$", l)
            if m: printed += int(m[1])
            h = HEAD.match(l)
            if not h: continue
            rows += 1
            b = []
            for x in lines[i + 1:i + 14]:
                if HEAD.match(x): break
                b.append(x)
                if x.endswith("Valuation:"): break
            di = next((k for k, x in enumerate(b) if re.fullmatch(D, x)), None)
            r = {"permitNumber": h[1], "report": kind, "sourceUrl": e["url"], "originalUrl": e["originalUrl"]}
            if di is None and h[1] and b:   # printed without an issue date
                b = [b[0], None] + b[1:] if re.match(r"^\d+ .*[A-Z]{2}$", b[0]) else b; tot["no_issue_date"] += 1
                r["address"] = b[0]; rest = [x for x in b[1:] if x]
            elif di is None or not h[1]: tot["unreadable_row"] += 1; bad.append((e["file"], h[1], b[:6])); continue
            else:
                r["issued"] = iso(b[di]); r["address"] = " ".join(b[:di] + b[di + 1:di + 2]); rest = b[di + 2:]
            if rest and not rest[0].endswith(":"): r["permitType"] = rest.pop(0)
            st = next((k for k, x in enumerate(rest) if x.endswith("Final Date: Permit Status:")), None)
            if st is not None:
                s = rest[st].replace("Final Date: Permit Status:", "").strip()
                f = re.match(rf"({D})\s*(.*)", s)
                if f: r["finaled"] = iso(f[1]); s = f[2]
                if s: r["status"] = s
                desc = [x for x in rest[st + 1:] if not x.endswith("Valuation:")]
                if desc: r["description"] = " ".join(desc)
            o.write(json.dumps(r) + "\n"); tot[kind] += 1
        tot["docs"] += 1
        if rows != (printed or labels): bad.append((e["file"], f"rows {rows} printed {printed} labels {labels}")); tot["total_mismatch"] += 1
print(dict(tot))
for b in bad: print(b)
