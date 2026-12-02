#!/usr/bin/env python3
"""Address-match rate of eSuite pilot rows (rows-*.ndjson) against Wake's county group, Holly Springs strict rule:
normalised address key (track-d addrkey.py), full key then loose key, ZIP narrows when it leaves a candidate; accepted
only when the address names exactly one property, or one PIN shared by several properties (condo). The linked PIN must be
a published county parcel. Also reports the parcel municipality (Wake GIS CITY_DECODE) of matched parcels.
Usage: esuite-match.py <run-dir> [<run-dir> ...]  -> <run-dir>/match.json
"""
import csv, json, re, sys, collections as C
from pathlib import Path

TB = Path(__file__).resolve().parent.parent; TD = TB.parent / 'track-d'
_src = (TD / 'scripts/addrkey.py').read_text().split('\ninp, col, outp')[0]; _ns = {}; exec(compile(_src, 'addrkey.py', 'exec'), _ns); addr_key = _ns['key']
published = set(json.loads(l)['parcel_identifier'] for l in open(TB / 'work/published/county-tables/parcel.ndjson'))
full, loose = C.defaultdict(list), C.defaultdict(list)
with open(TD / 'work/county_keys.csv', newline='') as f:
    for c in csv.DictReader(f):
        if c['k_full']: e = (c['pin'], c['property_cid'], c['zip'] or None); full[c['k_full']].append(e); loose[c['k_loose']].append(e)
city = {}
with open(TB / 'src/hub-parcels/parcels.csv', newline='', encoding='utf-8-sig') as f:
    for r in csv.DictReader(f): city[r['PIN_NUM']] = (r['CITY_DECODE'] or 'UNINCORPORATED', r['PLANNING_JURISDICTION'])
TOWNS = ['FUQUAY VARINA', 'FUQUAY-VARINA', 'HOLLY SPRINGS', 'NEW HILL', 'WAKE FOREST', 'APEX', 'CARY', 'RALEIGH', 'GARNER', 'WILLOW SPRING', 'WILLOW SPRINGS', 'ANGIER', 'MORRISVILLE', 'KNIGHTDALE', 'WENDELL', 'ZEBULON', 'ROLESVILLE', 'DURHAM', 'CLAYTON', 'LILLINGTON', 'VARINA', 'FUQUAY']


def split(a):
    a = ' '.join((a or '').upper().split()); zip_ = None
    m = re.search(r',?\s*NC\s+(\d{5})(?:-\d{4})?$', a)
    if m: zip_ = m.group(1); a = a[:m.start()].rstrip(', ')
    for t in sorted(TOWNS, key=len, reverse=True):
        if a.endswith(' ' + t): a = a[: -len(t)].rstrip(', '); break
    return a or None, zip_


def match(street, zip_):
    kf, kl, _ = addr_key(street) if street else (None, None, None)
    if not kf or kf.split()[0] == '0': return None, 'no_usable_address'
    cand = full.get(kf) or loose.get(kl)
    if not cand: return None, 'no_match'
    if zip_ and any(z == zip_ for _, _, z in cand): cand = [e for e in cand if e[2] == zip_]
    pins = {p for p, _, _ in cand}; props = {pc for _, pc, _ in cand}
    if len(pins) == 1: return next(iter(pins)), 'unique' if len(props) == 1 else 'one_pin_multi_property'
    return None, 'ambiguous_multi_pin'


for d in map(Path, sys.argv[1:]):
    res = {}
    for f in sorted(d.glob('rows-*.ndjson')):
        cls, muni, n = C.Counter(), C.Counter(), 0
        for l in open(f):
            x = json.loads(l); n += 1
            pin, k = match(*split(x['address']))
            if pin and pin not in published: k = 'pin_not_in_published_county_group'; pin = None
            cls[k] += 1
            if pin: muni['/'.join(city.get(pin, ('?', '?')))] += 1
        linked = cls['unique'] + cls['one_pin_multi_property']
        res[f.stem.replace('rows-', '')] = {'rows': n, 'linked': linked, 'match_rate_pct': round(100 * linked / n, 1) if n else None, 'classes': dict(cls), 'linked_parcel_municipality/planning': dict(muni.most_common(8))}
    tot = sum(v['rows'] for v in res.values()); lk = sum(v['linked'] for v in res.values())
    res['_all'] = {'rows': tot, 'linked': lk, 'match_rate_pct': round(100 * lk / tot, 1) if tot else None}
    json.dump(res, open(d / 'match.json', 'w'), indent=1); print(d, json.dumps(res, indent=1))
