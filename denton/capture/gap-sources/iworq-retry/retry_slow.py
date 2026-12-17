"""Slow anonymous retry of the iWorQ public map filters (Krum, Argyle) - 2026-11-30 evening.
>=12 s between requests per host; stop a host at the first non-200, empty body, or x-amzn-waf-action header.
No challenge handling of any kind."""
import json, os, sys, time
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import fetchlib as F
HERE = os.path.dirname(os.path.abspath(__file__))
JOBS = {
 "krum": [("https://krum.portal.iworq.net/KRUM/map/600", "map600.html"),
          ("https://krum.portal.iworq.net/3201/map/advancedArcgisFilter/385584/3709239/19180/600", "aaf_commercial.json"),
          ("https://krum.portal.iworq.net/3201/map/advancedArcgisFilter/385584/3709240/19180/600", "aaf_industrial.json")],
 "argyle": [("https://argyletx.portal.iworq.net/ARGYLETX/map/600", "map600.html"),
            ("https://argyletx.portal.iworq.net/2877/map/advancedFilter/356066/3523468/17788/600", "af_commercial_new.json"),
            ("https://argyletx.portal.iworq.net/2877/map/advancedFilter/356066/3525623/17788/600", "af_commercial_finish.json"),
            ("https://argyletx.portal.iworq.net/2877/map/advancedFilter/356066/3525624/17788/600", "af_commercial_remodel.json")],
}
stopped = {}
order = [(k, i) for i in range(4) for k in JOBS if i < len(JOBS[k])]
for k, i in order:
    if k in stopped: continue
    url, name = JOBS[k][i]
    raw = os.path.join(HERE, k, "raw")
    m, b = F.save(raw, url, name)
    print(k, m["status"], m["bytes"], url, flush=True)
    if m["status"] != 200 or not b:
        stopped[k] = "status %s bytes %s" % (m["status"], m["bytes"]); print("STOP", k, stopped[k], flush=True)
    time.sleep(13)
print("done", json.dumps(stopped))
