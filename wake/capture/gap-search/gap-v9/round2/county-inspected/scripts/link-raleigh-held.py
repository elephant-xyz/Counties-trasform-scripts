#!/usr/bin/env python3
import os
"""Same rules as link-candidates.py, applied to the City of Raleigh permits we already hold (trade layer rows and the
team member's Building Permits export), for the county-inspected gap properties (Raleigh ETJ reaches unincorporated
parcels). Rule a only (PIN current / retired PIN traced through the 2019/2023 roll REID). The trade layer also prints
the county account number (cntyacctnum = REID); a REID-in-source link is reported separately as 'a_reid_in_source'
(not one of the approved rules as worded; for the user's decision). Appends nothing to link-candidates.ndjson;
writes link-candidates-raleigh.ndjson + stats."""
import csv, gzip, json, re, collections as C
from pathlib import Path
W = Path(os.environ['WAKE_WORK_DIR']) / '.'; R = W / 'track-e/gap-v9/round2/county-inspected'; WK = R / 'work'; TD = W / 'track-d'
targets = {r['property_cid']: r for r in csv.DictReader(open(W / 'track-e/gap-v9/county-inspected-no-permit.csv'))}
parcels = set(json.loads(l)['parcel_identifier'] for l in open(W / 'track-b/work/published/county-tables/parcel.ndjson'))
pin_cids = C.defaultdict(set)
for c in csv.DictReader(open(TD / 'work/county_keys.csv')): pin_cids[c['pin']].add(c['property_cid'])
def single_target(pin):
    cs = pin_cids.get(pin, set()); return next(iter(cs)) if len(cs) == 1 and next(iter(cs)) in targets else None
pin2reids = C.defaultdict(set)
for r in csv.DictReader(open(WK / 'roll-pins.csv')): pin2reids[r['pin']].add((r['yr'], r['reid']))
r2p = {r['reid']: r['pkey'] for r in csv.DictReader(open(WK / 'r2p.csv'))}
v9 = C.defaultdict(set)
for r in csv.DictReader(open(WK / 'v9-pairs.csv')): v9[r['permit_number']].add(r['property_cid'])
def trace(pin):
    rs = pin2reids.get(pin)
    if not rs: return None, []
    cur = {r2p.get(reid) for _, reid in rs}
    return (next(iter(cur)) if len(cur) == 1 and None not in cur and next(iter(cur)) in parcels else None), sorted(rs)
rows = []
for l in gzip.open(W / 'track-b/src/raleigh-trade/rows.ndjson.gz', 'rt'):
    x = json.loads(l); a = x['attributes']
    rows.append(('Raleigh Permits Other Than Buildings', str(a.get('permitnum') or '').strip(), (a.get('pin') or '').strip(), str(a.get('cntyacctnum') or '').strip(),
                 a.get('originaladdressfull'), a.get('workclass'), x.get('request_url'), a.get('OBJECTID')))
for a in json.load(open(W / 'track-b/raleigh-xlsx/rows.json')):
    rows.append(('Raleigh Building Permits (export)', str(a.get('Permit Number') or '').strip(), (a.get('PIN #') or '').strip(), '',
                 a.get('Original Address 1'), a.get('Work Class'), 'https://services.arcgis.com/v400IkDOw1ad7Yad/arcgis/rest/services/Building_Permits/FeatureServer/0', a.get('OBJECTID')))
out, st = [], C.Counter()
for src, n, pin, reid, addr, wc, url, oid in rows:
    hit = None
    if re.fullmatch(r'\d{10}', pin):
        if pin in parcels:
            cid = single_target(pin)
            if cid: hit = ('a_pin_current', cid, {'source_pin': pin})
        else:
            cp, rs = trace(pin)
            if cp and single_target(cp): hit = ('a_pin_retired_reid', single_target(cp), {'retired_pin': pin, 'roll_reids': [f'{a}:{b}' for a, b in rs], 'current_pin': cp})
    if not hit and reid:
        cp = r2p.get(reid.zfill(7))
        if cp and single_target(cp): hit = ('a_reid_in_source', single_target(cp), {'source_reid': reid.zfill(7), 'source_pin': pin, 'current_pin': cp})
    if not hit: continue
    rule, cid, ev = hit
    if cid in v9.get(n, set()): st['already attached to this property'] += 1; continue
    if v9.get(n): st[f'{rule}: number already attached in v9 to another property'] += 1; continue
    t = targets[cid]
    out.append({'permit_number': n, 'source': src, 'gap_property_cid': cid, 'gap_pin': t['pin'], 'town': t['town'], 'segment': t['segment'],
                'rule': rule, 'evidence': ev, 'permit': {'addr': addr, 'work_class': wc, 'objectid': oid, 'source_http_request': {'method': 'GET', 'url': url}}})
    st[rule] += 1
with open(R / 'link-candidates-raleigh.ndjson', 'w') as f:
    for o in out: f.write(json.dumps(o) + '\n')
rep = {'rows': len(rows), 'tally': dict(st), 'properties': len({o['gap_property_cid'] for o in out}),
       'by_rule_town_segment': dict(C.Counter(f"{o['rule']} | {o['town']} | {o['segment']}" for o in out))}
json.dump(rep, open(R / 'link-candidates-raleigh-stats.json', 'w'), indent=1); print(json.dumps(rep, indent=1))
