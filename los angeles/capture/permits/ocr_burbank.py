"""Burbank reports whose PDF fonts have no readable text: render, recognise on this Mac, read permit fields by position. Appends to <ndjson>. No owner or contractor is stored."""
import json, os, re, subprocess, sys, collections, tempfile, pdfplumber
src, out = sys.argv[1:3]; D = re.compile(r"\d{2}/\d{2}/\d{4}"); tot = collections.Counter()
here = os.path.dirname(os.path.abspath(__file__))
def iso(s): m, d, y = s.split("/"); return f"{y}-{m}-{d}"
rows = []
TYPES = ["Single-Family Addition / Alteration","Single-Family Repair / Maintenance","Electrical","Electrical Service","Accessory Dwelling Unit","Plumbing","Mechanical","New Single-Family Dwelling","Commercial Tenant Improvement","Multi-Family Repair and Maintenance","Multi-Family Addition and Alteration","Solar","Demolition","Pool/Spa","Commercial Repair and Maintenance","New Commercial Structure","Sign","Single-Family Accessory Building","Sitework","Commercial Addition and Alteration","New Multi-Family Dwelling","MEP Combo","Grading & Shoring","Building Combo","Multi-Family Accessory Building"]
for e in json.load(open(src + "/manifest.json")):
    if not e.get("isPdf") or "_21_" not in e["file"]: continue
    with pdfplumber.open(os.path.join(src, e["file"])) as pdf, tempfile.TemporaryDirectory() as td:
        if "PERMITS" in (pdf.pages[0].extract_text() or ""): continue
        fs = []
        for i, p in enumerate(pdf.pages): f = f"{td}/{i:03d}.png"; p.to_image(resolution=200).save(f); fs.append(f)
        txt = subprocess.run([here + "/ocr/ocr", *fs], capture_output=True, text=True, check=True).stdout
        fin = "FINALED" in txt[:6000].upper(); pages = collections.defaultdict(list); n = lab = 0
        for l in txt.splitlines():
            f, y, x, x2, c, t = l.split("\t", 5); pages[f].append((float(y), float(x), t))
        for f in sorted(pages):
            w = pages[f]; lab += sum("Permit Number" in t for _, _, t in w)
            for y, x, t in w:
                m = re.search(r"(BS|8S|B5)\s?(\d{7})(?!\d)", t)
                if not m or (x < .45 and "Permit Number" not in t): continue
                near = lambda a, b, lo=0, hi=1: " ".join(q[2] for q in sorted((q for q in w if a <= q[0] - y < b and lo <= q[1] < hi), key=lambda q: q[1]))
                r = {"permitNumber": "BS" + m[2], "report": "finaled" if fin else "issued", "sourceUrl": e["url"], "originalUrl": e["originalUrl"], "textRecognition": True}
                d = D.search(near(-.008, .008, .65)); a = re.sub(r"\s+", " ", near(-.031, -.012, .09, .64)).split("Valuation")[0].strip()
                if d: r["issued"] = iso(d[0])
                if re.match(r"^\d+ ", a): r["address"] = a
                k = re.search(r"Permit Type:\s*(.*)", near(-.008, .008, .15, .43))
                if k and k[1]:   # the label overprints the end of a long type: keep it only when one known type starts that way
                    v = re.sub(r"\s*Permit Number.*", "", k[1]).strip()[:24].rstrip(": "); c2 = [q for q in TYPES if q.startswith(v)] or [q for q in TYPES if len(v) > 14 and q.startswith(v[:14])]
                    if len(c2) == 1 or v in c2: r["permitType"] = v if v in c2 else c2[0]
                if fin:
                    z = near(.008, .038, .15); fd = re.search(r"Final Date:\s*(\d{2}/\d{2}/\d{4})", z); s = re.search(r"Permit Status:\s*(.*?)\s*Final Date", z)
                    if fd: r["finaled"] = iso(fd[1])
                    if s and s[1]: r["status"] = s[1]
                rows.append(r); n += 1; tot["rows"] += 1
                for q in ("issued", "address", "permitType", "finaled"): tot[q] += q in r
        print(e["file"][25:45], "pages", len(fs), "rows", n, "labels", lab)
print(dict(tot)); open(out, "w").write("".join(json.dumps(r) + "\n" for r in rows))
