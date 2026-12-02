#!/usr/bin/env python3
import os
"""Link candidates from the sources found in round 2 (sources/): Wake County WellSeptic septic centroids (layer 0) and
wells (layer 1), AgWells, OpenSpaceWellsAll (PIN_NUM + PERMIT_NUMBER/PERMITNUM + point), and the Internet Archive copies
of the Wake Tax "Permit Report" workbooks (PARCEL_NUM = REID). Only rows carrying a permit number are permits; inventory
points without one are not written. Rules: a_pin_current / a_pin_retired_reid (as link-candidates.py) with a point check
against the smallest containing current polygon; Tax workbook rows: a_reid_in_source (REID -> current PIN), flagged for
decision (archive copy while a live July-2026 file exists on a host whose robots.txt answered 403).
Dedupe: a number already attached in v9 (exact, or the same digits) or already among the held portal numbers is reported,
not written. Appends to link-candidates.ndjson (rows tagged source_round2=true); stats -> work/new-sources-stats.json"""
import csv, gzip, json, re, subprocess, collections as C
from pathlib import Path
W = Path(os.environ['WAKE_WORK_DIR']) / '.'; R = W / 'track-e/gap-v9/round2/county-inspected'; WK = R / 'work'; S = R / 'sources'; TD = W / 'track-d'
targets = {r['property_cid']: r for r in csv.DictReader(open(W / 'track-e/gap-v9/county-inspected-no-permit.csv'))}
parcels = set(json.loads(l)['parcel_identifier'] for l in open(W / 'track-b/work/published/county-tables/parcel.ndjson'))
pin_cids, cid_pin = C.defaultdict(set), {}
for c in csv.DictReader(open(TD / 'work/county_keys.csv')): pin_cids[c['pin']].add(c['property_cid']); cid_pin[c['property_cid']] = c['pin']
def single_target(pin):
    cs = pin_cids.get(pin, set()); return next(iter(cs)) if len(cs) == 1 and next(iter(cs)) in targets else None
pin2reids = C.defaultdict(set)
for r in csv.DictReader(open(WK / 'roll-pins.csv')): pin2reids[r['pin']].add((r['yr'], r['reid']))
r2p = {r['reid']: r['pkey'] for r in csv.DictReader(open(WK / 'r2p.csv'))}
def trace(pin):
    rs = pin2reids.get(pin)
    if not rs: return None, []
    cur = {r2p.get(reid) for _, reid in rs}
    return (next(iter(cur)) if len(cur) == 1 and None not in cur and next(iter(cur)) in parcels else None), sorted(rs)
digits = lambda s: re.sub(r'\D', '', s or '').lstrip('0')
v9, v9d = C.defaultdict(set), C.defaultdict(set)
for r in csv.DictReader(gzip.open(WK / 'v9-pairs.csv.gz', 'rt')): v9[r['permit_number']].add(r['property_cid']); v9d[digits(r['permit_number'])].add(r['property_cid'])
held = set()
for l in gzip.open(WK / 'held-county.ndjson.gz', 'rt'):
    n = json.loads(l)['number']
    if n: held.add(n)
recs = []
LAYERS = {'wake-wellseptic-septic': ('Wake County WellSeptic: Septic Centroid (layer 0)', 'PERMIT_NUMBER', 'SepticSystem', 'https://services1.arcgis.com/a7CWfuGP5ZnLYE7I/arcgis/rest/services/WellSeptic/FeatureServer/0'),
          'wake-wellseptic-wells': ('Wake County WellSeptic: Wells (layer 1)', 'PERMITNUM', 'Well', 'https://services1.arcgis.com/a7CWfuGP5ZnLYE7I/arcgis/rest/services/WellSeptic/FeatureServer/1'),
          'wake-agwells': ('Wake County AgWells', 'PERMITNUM', 'Well', 'https://services1.arcgis.com/a7CWfuGP5ZnLYE7I/arcgis/rest/services/AgWells/FeatureServer/0'),
          'wake-openspacewells': ('Wake County OpenSpaceWellsAll', 'PERMITNUM', 'Well', 'https://services1.arcgis.com/a7CWfuGP5ZnLYE7I/arcgis/rest/services/OpenSpaceWellsAll/FeatureServer/0')}
for d, (name, fld, kind, url) in LAYERS.items():
    for l in open(S / d / 'features.ndjson'):
        f = json.loads(l); a = f['attributes']; g = f.get('geometry') or {}
        recs.append({'source': name, 'kind': kind, 'number': (a.get(fld) or '').strip(), 'pin': (a.get('PIN_NUM') or '').strip(), 'reid': None,
                     'x': g.get('x'), 'y': g.get('y'), 'attrs': a, 'request': {'method': 'GET', 'url': f"{url}/query?where=OBJECTID%3D{a.get('OBJECTID')}&outFields=*&outSR=4326&f=json"}})
for p in sorted((S / 'wake-tax-permit-report-wayback/parsed').glob('*/Raw_Data.csv')):
    lines = open(p, newline='', encoding='utf-8', errors='replace').read().splitlines()[1:]
    rc = [json.loads(l) for l in open(S / 'wake-tax-permit-report-wayback/receipts.ndjson')]
    src_url = next((r.get('url') for r in rc if p.parent.name.replace('_', '%20') in (r.get('url') or '') or p.parent.name.split('_')[0] in (r.get('url') or '')), None)
    for a in csv.DictReader(lines):
        recs.append({'source': f'Wake Tax Permit Report {p.parent.name} (Internet Archive copy)', 'kind': 'TaxPermitReport', 'number': (a.get('PERMIT_NUMBER') or '').strip(),
                     'pin': '', 'reid': (a.get('PARCEL_NUM') or '').strip().zfill(7), 'x': None, 'y': None, 'attrs': a, 'request': {'method': 'GET', 'url': src_url}})
# point in polygon for layer points
with open(WK / 'new-pts.csv', 'w', newline='') as f:
    w = csv.writer(f); w.writerow(['i', 'x', 'y'])
    for i, r in enumerate(recs):
        if r['x'] and r['y']: w.writerow([i, r['x'], r['y']])
sql = f"""load spatial; attach '{TD}/work/wake.duckdb' as d (read_only);
create temp table p as select i, ST_Point(x::double, y::double) g from read_csv('{WK}/new-pts.csv', all_varchar=true);
copy (select i, list(property_cid order by a)[1] property_cid from (select p.i, q.property_cid, ST_Area(q.g) a from p join d.poly q on ST_Contains(q.g, p.g)) group by i) to '{WK}/new-pip.csv' (header);"""
subprocess.run(['duckdb', '-c', sql], check=True, capture_output=True, text=True)
pip = {int(r['i']): r['property_cid'] for r in csv.DictReader(open(WK / 'new-pip.csv'))}
out, st = [], C.Counter(); seen = set()
for i, r in enumerate(recs):
    hit = None
    if r['reid']:
        cp = r2p.get(r['reid'])
        if cp and single_target(cp): hit = ('a_reid_in_source', single_target(cp), {'source_reid': r['reid'], 'current_pin': cp})
        elif cp in {t['pin'] for t in targets.values()}: st[f"{r['kind']}: REID on gap condo/multi PIN"] += 1
    elif re.fullmatch(r'\d{10}', r['pin']):
        if r['pin'] in parcels:
            cid = single_target(r['pin'])
            if cid: hit = ('a_pin_current', cid, {'source_pin': r['pin']})
        else:
            cp, rs = trace(r['pin'])
            if cp and single_target(cp): hit = ('a_pin_retired_reid', single_target(cp), {'retired_pin': r['pin'], 'roll_reids': [f'{a}:{b}' for a, b in rs], 'current_pin': cp})
    if not hit: continue
    rule, cid, ev = hit; k = r['kind']
    if not r['number'] or not re.search(r'[1-9]', r['number']): st[f'{k}: on a gap PIN but no permit number (inventory point, not written)'] += 1; continue
    if i in pip: ev['point_check'] = 'agrees' if cid_pin.get(pip[i]) == cid_pin.get(cid) else 'differs'
    elif r['x']: ev['point_check'] = 'no_polygon'
    if cid in v9.get(r['number'], set()) or cid in v9d.get(digits(r['number']), set()): st[f'{k}: already attached to this property'] += 1; continue
    if v9.get(r['number']): st[f'{k}: number attached in v9 to another property'] += 1; continue
    if r['number'] in held: ev['also_in_held_portal_rows'] = True
    key = (r['number'], cid)
    if key in seen: st[f'{k}: duplicate row'] += 1; continue
    seen.add(key)
    if rule == 'a_reid_in_source': tier = 'T0_needs_decision (archive copy; REID printed by source)'
    elif ev.get('point_check') == 'differs': tier = 'T3_contradicted (point falls in another current parcel)'
    elif rule == 'a_pin_current' or ev.get('point_check') == 'agrees': tier = 'T1_corroborated (source PIN is the current parcel / point agrees)'
    else: tier = 'T2_retired_pin_trace_only'
    t = targets[cid]
    out.append({'permit_number': r['number'], 'source': r['source'], 'source_round2': True, 'gap_property_cid': cid, 'gap_pin': t['pin'], 'town': t['town'],
                'segment': t['segment'], 'rule': rule, 'tier': tier, 'evidence': ev, 'permit': {'kind': k, 'attributes': r['attrs'], 'x': r['x'], 'y': r['y'], 'source_http_request': r['request']}})
    st[f'{k}: {rule} candidate'] += 1
with open(R / 'link-candidates.ndjson') as f: old = [l for l in f if '"source_round2": true' not in l]
with open(R / 'link-candidates.ndjson', 'w') as f:
    f.writelines(old)
    for o in out: f.write(json.dumps(o) + '\n')
rep = {'records': len(recs), 'candidates': len(out), 'tally': dict(st.most_common()), 'properties': len({o['gap_property_cid'] for o in out}),
       'by_source_tier': dict(C.Counter(f"{o['permit']['kind']} | {o['tier'][:2]}" for o in out)),
       'properties_by_town_segment_tier': dict(C.Counter(f"{targets[c]['town']} | {targets[c]['segment']} | {tr}" for c, tr in {(o['gap_property_cid']): o['tier'][:2] for o in sorted(out, key=lambda o: o['tier'], reverse=True)}.items()))}
json.dump(rep, open(WK / 'new-sources-stats.json', 'w'), indent=1); print(json.dumps(rep, indent=1))
