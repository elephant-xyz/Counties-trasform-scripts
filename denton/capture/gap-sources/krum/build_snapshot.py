"""Krum (DCAD C10) iWorQ public permit map -> snapshots/krum-iworq-map/. See ../iworq_map.py. python3 -I build_snapshot.py"""
import json, os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
import iworq_map as M  # noqa: E402

d, s = M.build("krum-iworq-map", "C10", ["KRUM", "DENTON"], os.path.join(HERE, "raw", "probe"),
               [("aaf_res.json", "Class = Residential (advancedArcgisFilter 385584/3709241)")],
               "https://krum.portal.iworq.net/KRUM/map/600",
               "Only the Class=Residential map filter was saved (800 permits, numbers 2024-2026) before the host "
               "returned an AWS WAF challenge; Commercial/Industrial classes and Project Type filters not fetched. "
               "Permit search page needs reCAPTCHA. No dates on the map.")
print(json.dumps(s["counts"]))
