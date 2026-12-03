"""Krum (C10) / Argyle (C26) iWorQ public map, non-residential filters fetched by the slow retry (2026-11-30 ~20:00 PT,
>=13 s spacing, no challenge met) -> snapshots/{krum,argyle}-iworq-map-nonres/. See ../iworq_map.py. python3 -I build_snapshots.py"""
import json, os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
import iworq_map as M  # noqa: E402
NOTE = ("Non-residential map filters from the slow anonymous retry (>=13 s apart; no WAF challenge). Residential rows are in "
        "the separate *-iworq-map snapshot; numbers present in both are deduped at merge by exact permit number. No dates on the map.")
d, s = M.build("krum-iworq-map-nonres", "C10", ["KRUM", "DENTON"], os.path.join(HERE, "krum", "raw"),
               [("aaf_commercial.json", "Class = Commercial (advancedArcgisFilter 385584/3709239)"),
                ("aaf_industrial.json", "Class = Industrial (advancedArcgisFilter 385584/3709240)")],
               "https://krum.portal.iworq.net/KRUM/map/600", NOTE)
print("krum", json.dumps(s["counts"]))
d, s = M.build("argyle-iworq-map-nonres", "C26", ["ARGYLE", "DENTON", "BARTONVILLE"], os.path.join(HERE, "argyle", "raw"),
               [("af_commercial_new.json", "Permit Subtype = Commercial-New (advancedFilter 356066/3523468)"),
                ("af_commercial_finish.json", "Permit Subtype = Commercial Finish Out (advancedFilter 356066/3525623)"),
                ("af_commercial_remodel.json", "Permit Subtype = Commercial Remodel (advancedFilter 356066/3525624)")],
               "https://argyletx.portal.iworq.net/ARGYLETX/map/600", NOTE)
print("argyle", json.dumps(s["counts"]))
