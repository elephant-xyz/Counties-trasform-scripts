import sys, os, re, json, time
sys.path.insert(0, "~/oracle-jobs/tx-denton/permit-portals/denton-city-etrakit/lib")
import etrakit_lib as L
D = "~/oracle-jobs/tx-denton/permit-portals/denton-city-etrakit/probes/captures"
ctx = L.RunContext(os.path.dirname(D), log_name="probe.log")
c = L.Client(L.PORTALS["denton"], ctx)
out = {}
for v in sys.argv[1:]:
    t=time.time(); rows, pages = c.search("Permit_Main.PERMIT_NO", "BEGINS WITH", v)
    out[v] = {"rows": len(rows), "pages": pages, "first": rows[0].get("Permit Number") if rows else None,
              "last": rows[-1].get("Permit Number") if rows else None, "s": round(time.time()-t,2),
              "types": sorted({r.get("Permit Type") for r in rows})}
    print(v, json.dumps(out[v]), flush=True)
json.dump(out, open(D + "/p4_%d.json" % int(time.time()), "w"), indent=1)
