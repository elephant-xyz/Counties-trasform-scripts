import sys, os, re, json, time
sys.path.insert(0, "~/oracle-jobs/tx-denton/permit-portals/denton-city-etrakit/lib")
import etrakit_lib as L
D = "~/oracle-jobs/tx-denton/permit-portals/denton-city-etrakit/probes/captures"
ctx = L.RunContext(os.path.dirname(D), log_name="probe.log")
c = L.Client(L.PORTALS["denton"], ctx)
c.bootstrap()
for v in sys.argv[1:]:
    t=time.time(); url, raw, text = c.detail(v); dt=round(time.time()-t,2)
    open(D+"/detail_%s.html" % L.safe_key(v),"w").write(text)
    p = L.parse_detail(text, v)
    print(v, dt, len(raw), json.dumps(p, indent=0)[:1500] if p else None)
