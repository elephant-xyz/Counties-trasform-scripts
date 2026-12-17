import sys, os, re, json, time
sys.path.insert(0, "~/oracle-jobs/tx-denton/permit-portals/denton-city-etrakit/lib")
import etrakit_lib as L
D = "~/oracle-jobs/tx-denton/permit-portals/denton-city-etrakit/probes/captures"
ctx = L.RunContext(os.path.dirname(D), log_name="probe.log")
c = L.Client(L.PORTALS["denton"], ctx)
for oper, v in [a.split(":",1) for a in sys.argv[1:]]:
    t=time.time(); rows, pages = c.search("Permit_Main.PERMIT_NO", oper, v); s1=time.time()-t
    raw = c.export_csv() if rows else b""
    recs = L.parse_csv(raw) if rows else []
    open(D+"/csv_%s_%s.csv"%(oper.replace(" ","_"),L.safe_key(v)),"wb").write(raw)
    pns=[x['Permit Number'] for x in recs]
    print(oper, v, "grid", len(rows), pages, "csv", len(recs), round(s1,2), round(time.time()-t,2), pns[:3], pns[-3:], "sorted", pns==sorted(pns))
