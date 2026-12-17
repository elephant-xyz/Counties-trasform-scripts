"""Corinth eTRAKiT probe: caps, DCAD sample lookups, detail fields. python3 -I probes/probe.py"""
import json, os, sys, time
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import etrakit_lib as L
G = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
portal = {"url": "https://trakit.cityofcorinth.com/etrakit/Search/permit.aspx", "cap": None, "issuer": "C04"}
ctx = L.RunContext(G, log_name="probe.log")
c = L.Client(portal, ctx)
out = {"searches": [], "samples": [], "details": []}
def s(by, oper, val):
    t = time.time()
    rows, pages = c.search(by, oper, val)
    rec = {"by": by, "oper": oper, "value": val, "grid_rows_page1": len(rows), "pages": pages,
           "secs": round(time.time() - t, 2), "first": rows[:2]}
    m = __import__("re").search(r"(\d[\d,]*)\s+(?:records|items|results)", c.page, __import__("re").I)
    rec["count_text"] = m.group(0) if m else None
    print(json.dumps(rec)[:600]); out["searches"].append(rec)
    return rows, pages
for p in ["A", "R", "2", "0", "ROOF2024", "HOME-13", "207"]:
    rows, pages = s("Permit_Main.PERMIT_NO", "BEGINS WITH", p)
    if rows:
        raw = c.export_csv(); recs = L.parse_csv(raw)
        print("  export rows", len(recs), list(recs[0].keys()) if recs else None)
        out["searches"][-1]["export_rows"] = len(recs)
        out["searches"][-1]["export_cols"] = list(recs[0].keys()) if recs else None
for d in ["03/14/2012", "06/21/2013"]:
    s("Permit_Main.ISSUED", "EQUALS", d)
samples = json.load(open(os.path.join(G, "dcad-c04-samples.json")))
for smp in samples[:16]:
    pn = smp["permitNumber"]
    rows, pages = c.search("Permit_Main.PERMIT_NO", "EQUALS", pn)
    out["samples"].append({"dcad": smp, "hits": len(rows), "rows": rows[:2]})
    print("SAMPLE", pn, smp["issueDate"][:10], smp["pID"], "->", len(rows), rows[:1])
for pn in ["PCAR-12-0161", "HOME-15-0509", "NEWCON2018-0042", "ROOF2024-0236"]:
    url, raw, text = c.detail(pn)
    d = L.parse_detail(text, pn)
    out["details"].append({"pn": pn, "parsed": d, "bytes": len(raw)})
    print("DETAIL", pn, json.dumps(d)[:900])
    open(os.path.join(G, "probes", "detail_%s.html" % pn), "w").write(L.redact_detail(text))
json.dump(out, open(os.path.join(G, "probes", "probe-out.json"), "w"), indent=1)
print("requests", ctx.requests, "kinds", ctx.kinds)
