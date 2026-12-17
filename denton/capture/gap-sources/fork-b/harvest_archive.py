"""Download every item of a CivicPlus Archive Center module (anonymous, via fetchlib).
usage: python3 -I harvest_archive.py <base e.g. https://cityofjustin.com> <AMID> <out_dir> <list_html>"""
import html, json, os, re, sys
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import fetchlib as F
base, amid, out, listing = sys.argv[1:5]
t = open(listing, errors="replace").read()
items = []
for m in re.finditer(r'ADID=(\d+)"[^>]*>(.*?)</a>', t, re.S):
    a, title = m.group(1), html.unescape(re.sub("<[^>]+>", "", m.group(2))).strip()
    if a not in [x[0] for x in items]:
        items.append((a, title))
done = set()
mf = os.path.join(out, "manifest.jsonl")
if os.path.exists(mf):
    done = {json.loads(l).get("adid") for l in open(mf)}
for a, title in items:
    if a in done: continue
    m, b = F.save(out, "%s/Archive.aspx?ADID=%s" % (base, a), "ADID_%s.bin" % a, extra={"adid": a, "title": title, "amid": amid})
    ext = ".pdf" if b[:4] == b"%PDF" else ".xlsx" if b[:2] == b"PK" else ".xls" if b[:4] == b"\xd0\xcf\x11\xe0" else ".html"
    os.rename(os.path.join(out, "ADID_%s.bin" % a), os.path.join(out, "ADID_%s%s" % (a, ext)))
    with open(os.path.join(out, "renames.jsonl"), "a") as f:
        f.write(json.dumps({"adid": a, "file": "ADID_%s%s" % (a, ext), "sha256": m["sha256"]}) + "\n")
    print(a, m["status"], m["bytes"], ext, title, flush=True)
