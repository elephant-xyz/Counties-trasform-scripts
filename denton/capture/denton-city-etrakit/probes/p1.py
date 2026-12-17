import sys, os, re, json, time
sys.path.insert(0, "~/oracle-jobs/tx-denton/permit-portals/denton-city-etrakit/lib")
import etrakit_lib as L
D = "~/oracle-jobs/tx-denton/permit-portals/denton-city-etrakit/probes/captures"
os.makedirs(D, exist_ok=True)
ctx = L.RunContext(os.path.dirname(D), log_name="probe.log")
c = L.Client(L.PORTALS["denton"], ctx)
t=time.time(); c.bootstrap(); print("boot", round(time.time()-t,2))
open(D+"/bootstrap.html","w").write(c.page)
for sel in ("ddSearchBy","ddSearchOper"):
    m = re.search(r'<select[^>]*name="ctl00\$cplMain\$%s"[^>]*>(.*?)</select>' % sel, c.page, re.S)
    print(sel, re.findall(r'<option[^>]*value="([^"]*)"', m.group(1)) if m else None)
print("export btn", "btnExportToExcel" in c.page, "recaptcha", "recaptcha" in c.page.lower())
