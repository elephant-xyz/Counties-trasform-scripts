"""ccsample.py <city> <tenant> <date> [nameFilter]: first council event on/after date with its files."""
import sys, os, json, urllib.parse
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import fetchlib as F
city, ten, d = sys.argv[1:4]
nf = sys.argv[4] if len(sys.argv) > 4 else "Council"
q = "$filter=" + urllib.parse.quote("startDateTime ge %sT00:00:00Z and contains(eventName,'%s')" % (d, nf)) + "&$orderby=startDateTime%20asc&$top=2"
url = "https://%s.api.civicclerk.com/v1/Events?%s" % (ten, q)
m, b = F.save(os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), city, "raw-v2"), url, "cc_q_%s_%s.json" % (nf.replace(" ", ""), d))
for e in json.loads(b)["value"]:
    print(e["startDateTime"][:10], e["eventName"], e.get("agendaId"))
    for pf in e.get("publishedFiles") or []:
        print("   ", pf["type"], pf["fileId"], pf["name"], pf.get("streamUrl") or pf.get("url"))
