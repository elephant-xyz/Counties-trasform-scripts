"""Argyle (DCAD C26) iWorQ public permit map -> snapshots/argyle-iworq-map/. See ../iworq_map.py. python3 -I build_snapshot.py"""
import json, os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
import iworq_map as M  # noqa: E402

d, s = M.build("argyle-iworq-map", "C26", ["ARGYLE", "DENTON", "BARTONVILLE"], os.path.join(HERE, "raw", "probe"),
               [("af_res.json", "Permit Subtype = Residential (advancedFilter 356066/3523469)")],
               "https://argyletx.portal.iworq.net/ARGYLETX/map/600",
               "Only the Permit Subtype=Residential map filter was saved (2,693 permits, numbers 2022-2026); "
               "commercial subtypes not fetched after iWorQ hosts returned an AWS WAF challenge. Permit search page "
               "needs reCAPTCHA. No dates on the map.")
print(json.dumps(s["counts"]))
