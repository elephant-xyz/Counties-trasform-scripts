"""Scan Wayback-captured Highland Village Archive Center PDFs (ADID/Item 2380-4230, CDX lists in raw/wayback_*.txt) for
retired "Permit Summary Report" scans (Archive module 78 rotated out its pre-Sep-2024 items). Keeps matching PDFs in
raw/wayback/ (manifest.jsonl records every fetch); non-matching bytes are discarded after the check.
usage: python3 -I wayback_scan.py   (needs VISION_PDF)
"""
import json, os, re, subprocess, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
import fetchlib  # noqa: E402
VISION = os.environ.get("VISION_PDF", "/tmp/se/vision_pdf")
OUT = os.path.join(HERE, "raw", "wayback")
best = {}
for fn in os.listdir(os.path.join(HERE, "raw")):
    if not fn.startswith("wayback_") or not fn.endswith(".txt"):
        continue
    for l in open(os.path.join(HERE, "raw", fn)):
        p = l.split()
        if len(p) < 4:
            continue
        m = re.search(r"(?:ADID=|Item/)(\d+)$", p[1])
        if m and 2380 <= int(m.group(1)) <= 4230 and p[3] == "200" and "pdf" in p[2]:
            best.setdefault(int(m.group(1)), (p[0], p[1]))
done = set()
lp = os.path.join(OUT, "scan.jsonl")
if os.path.exists(lp):
    done = {json.loads(l)["id"] for l in open(lp)}
for i in sorted(best):
    if i in done:
        continue
    ts, orig = best[i]
    url = "http://web.archive.org/web/%sid_/%s" % (ts, orig)
    name = "wb_item_%d.pdf" % i
    try:
        m, b = fetchlib.save(OUT, url, name, extra={"waybackTimestamp": ts, "original": orig})
    except Exception as e:
        rec = {"id": i, "error": str(e)}
    else:
        p = os.path.join(OUT, name)
        txt = ""
        if b[:4] == b"%PDF":
            r = subprocess.run([VISION, p, "1", "1"], capture_output=True)
            txt = " ".join(json.loads(x)["text"] for x in r.stdout.decode().splitlines()[:25])
        hit = "PERMIT SUMMARY" in txt.upper()
        rec = {"id": i, "url": url, "sha256": m["sha256"], "hit": hit, "head": txt[:160]}
        if not hit:
            os.remove(p)
    with open(lp, "a") as f:
        f.write(json.dumps(rec) + "\n")
    print(json.dumps(rec)[:200], flush=True)
