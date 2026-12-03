"""Probe unlisted Archive Center item ids (anonymous GET of Archive.aspx?ADID=n); keep only spreadsheet/PDF bodies.
usage: python3 -I scan_adids.py <base> <out_dir> <from> <to>"""
import os, sys, json
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import fetchlib as F
base, out, a, b = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4])
os.makedirs(out, exist_ok=True)
for n in range(a, b + 1):
    st, body, final, hd = F.get("%s/Archive.aspx?ADID=%d" % (base, n))
    kind = "pdf" if body[:4] == b"%PDF" else "xlsx" if body[:2] == b"PK" else "xls" if body[:4] == b"\xd0\xcf\x11\xe0" else "other"
    print(n, st, len(body), kind, hd.get("Content-Disposition", "")[:120], flush=True)
    if kind != "other":
        m, _ = F.save(out, "%s/Archive.aspx?ADID=%d" % (base, n), "ADID_%d.%s" % (n, kind), extra={"adid": str(n), "probe": "unlisted-id-scan"})
