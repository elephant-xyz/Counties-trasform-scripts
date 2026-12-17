"""Count every row the anonymous Corinth eTRAKiT permit search returns (BEGINS WITH A-Z, 0-9)."""
import json, os, sys, collections
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import etrakit_lib as L
G = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
portal = {"url": "https://trakit.cityofcorinth.com/etrakit/Search/permit.aspx"}
ctx = L.RunContext(G, log_name="probe.log")
c = L.Client(portal, ctx)
allrows = {}
os.makedirs(os.path.join(G, "raw", "lists"), exist_ok=True)
manifest = open(os.path.join(G, "raw", "manifest.jsonl"), "a")
for p in "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789":
    rows, pages = c.search("Permit_Main.PERMIT_NO", "BEGINS WITH", p)
    if not rows:
        print(p, 0); continue
    raw = c.export_csv(); recs = L.parse_csv(raw)
    fn = os.path.join(G, "raw", "lists", "prefix_%s.csv" % p)
    open(fn, "wb").write(raw)
    manifest.write(json.dumps({"url": portal["url"], "search": {"by": "Permit_Main.PERMIT_NO", "oper": "BEGINS WITH", "value": p},
        "file": os.path.relpath(fn, G), "sha256": L.sha256_bytes(raw), "bytes": len(raw), "rows": len(recs),
        "fetchedAt": L.iso_pt()}) + "\n"); manifest.flush()
    print(p, len(rows), pages, "export", len(recs))
    for r in recs: allrows[r["Permit Number"]] = r
yrs = collections.Counter((r.get("Application") or "")[-4:] for r in allrows.values())
iss = sum(1 for r in allrows.values() if r.get("Issued"))
print("distinct", len(allrows), "issued_nonblank", iss, sorted(yrs.items()))
