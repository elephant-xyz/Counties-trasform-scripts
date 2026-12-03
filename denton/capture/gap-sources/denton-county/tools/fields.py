import json, sys, os
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."))
import fetchlib as F
RAW = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "raw", "probe")
B = "https://gis.dentoncounty.gov/arcgis/rest/services/"
for lay in sys.argv[1:]:
    m, b = F.save(RAW, B + lay + "?f=json", "lyr_" + lay.replace("/", "_") + ".json")
    d = json.loads(b)
    if "error" in d: print(lay, d["error"]); continue
    print(lay, d.get("name"), "|", ", ".join("%s:%s" % (x["name"], x["type"].replace("esriFieldType", "")) for x in d.get("fields") or []))
    u = B + lay + "/query?where=1%3D1&outFields=*&returnGeometry=false&resultRecordCount=3&f=json"
    m, b = F.save(RAW, u, "smp_" + lay.replace("/", "_") + ".json")
    try: print(json.dumps([x["attributes"] for x in json.loads(b).get("features", [])])[:1500])
    except Exception as e: print("sample err", b[:200])
