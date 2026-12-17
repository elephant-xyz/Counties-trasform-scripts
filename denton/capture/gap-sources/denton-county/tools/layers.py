import json, sys, os
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."))
import fetchlib as F
RAW = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "raw", "probe")
B = "https://gis.dentoncounty.gov/arcgis/rest/services/"
for svc in sys.argv[1:]:
    m, b = F.save(RAW, B + svc + "?f=json", "svc_" + svc.replace("/", "_") + ".json")
    try:
        d = json.loads(b)
    except Exception:
        print(svc, "NONJSON", m["status"]); continue
    if "error" in d:
        print(svc, "ERR", d["error"]); continue
    for kind in ("layers", "tables"):
        for L in d.get(kind, []) or []:
            if L.get("subLayerIds"):
                continue
            u = B + svc + "/%d/query?where=1%%3D1&returnCountOnly=true&f=json" % L["id"]
            _, cb = F.save(RAW, u, "cnt_%s_%d.json" % (svc.replace("/", "_"), L["id"]))
            try:
                c = json.loads(cb).get("count")
            except Exception:
                c = "?"
            print(svc, kind, L["id"], L["name"], c)
    for s in d.get("services", []) or []:
        print(svc, "SERVICE", s["name"], s["type"])
