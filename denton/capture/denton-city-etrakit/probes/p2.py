import sys, os, re, json, time
sys.path.insert(0, "~/oracle-jobs/tx-denton/permit-portals/denton-city-etrakit/lib")
import etrakit_lib as L
D = "~/oracle-jobs/tx-denton/permit-portals/denton-city-etrakit/probes/captures"
ctx = L.RunContext(os.path.dirname(D), log_name="probe.log")
c = L.Client(L.PORTALS["denton"], ctx)
for v in sys.argv[1:]:
    t=time.time(); rows, pages = c.search("Permit_Main.PERMIT_NO", "BEGINS WITH", v)
    print(v, "rows", len(rows), "pages", pages, round(time.time()-t,2))
    open(D+"/search_%s.html" % L.safe_key(v),"w").write(c.page)
    for r in rows[:3]: print("  ", r)
    m = re.search(r"(\d+) items? in (\d+) pages?", c.page); print("  count:", m.group(0) if m else None)
    if rows:
        t=time.time(); raw = c.export_csv(); print("  csv", len(raw), round(time.time()-t,2)); open(D+"/csv_%s.csv"%L.safe_key(v),"wb").write(raw)
        recs=L.parse_csv(raw); print("  csvrows", len(recs), list(recs[0].keys()) if recs else None); print("  ", recs[:2])
