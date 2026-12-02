#!/usr/bin/env python3
import os
"""v11 Morrisville gap: gather EVERY held-row touch for each of the 3,903 target properties (no network).
Held sources (read-only): round-2 pool (tom_permit_data live export + Mar-2025 archive, Wake County Building Permits layer,
Wake County EnerGov portal rows, Cary live/archive applications + inspections, WellSeptic rows) with its point-in-polygon;
Durham County permits + COs (wake-edge pull); Wake Tax "Permit Report" workbooks (Internet Archive copies, P17/P18);
v11 build skipped rows; v11 D34 unit links; v11 Raleigh-portal candidates.
Touch kinds: pin (source PIN = target PIN), reid (Tax report REID = target REID or REID->current PIN), addr (k_full, or
k_loose fallback, = target's), unit (addr + unit = target's own unit), point (smallest containing polygon = target).
Output: work/evidence.ndjson (one line per target with all touches), work/touch-stats.json"""
import csv, json, re, gzip, glob, subprocess, collections as C
from pathlib import Path
W = Path(os.environ['WAKE_WORK_DIR']); TE = W / 'track-e'; TB = W / 'track-b'; TD = W / 'track-d'
O = TE / 'gap-v11/morrisville'; R2 = TE / 'gap-v9/round2/morrisville'; CI = TE / 'gap-v9/round2/county-inspected'
_src = (TD / 'scripts/addrkey.py').read_text().split('\ninp, col, outp')[0]; _ns = {}; exec(compile(_src, 'addrkey.py', 'exec'), _ns); addr_key = _ns['key']
T = {r['property_cid']: r for r in csv.DictReader(open(TE / 'gap-v11/morrisville-no-permit.csv'))}
K = {}; pinprops = C.defaultdict(set); byfull = C.defaultdict(set); byloose = C.defaultdict(set)
for c in csv.DictReader(open(TD / 'work/county_keys.csv', newline='')):
    K[c['property_cid']] = c; pinprops[c['pin']].add(c['property_cid'])
    if c['k_full']: byfull[c['k_full']].add(c['property_cid']); byloose[c['k_loose']].add(c['property_cid'])
def nunit(u):
    if not u: return None
    s = re.sub(r'[^A-Z0-9 #]', ' ', u.upper()).replace('#', ' # ').split()
    if not s or s[0] in ('LOT', 'LIC', 'BLDG', 'BUILDING', 'POOL', 'PH', 'PHASE', 'TRACT', 'PARCEL'): return None
    s = [w for w in s if w not in ('APT', 'UNIT', 'STE', 'SUITE', '#', 'NO', 'RM', 'ROOM')]
    return (s[0].lstrip('0') or '0') if len(s) == 1 else None
tpin = C.defaultdict(set); treid = {}; tfull = C.defaultdict(set); tloose = C.defaultdict(set)
for cid, t in T.items():
    tpin[t['pin']].add(cid); treid[t['reid']] = cid
    k = K.get(cid) or {}
    if k.get('k_full'): tfull[k['k_full']].add(cid); tloose[k['k_loose']].add(cid)
touch = C.defaultdict(list); st = C.Counter()
def add(cid, **kw): touch[cid].append(kw)
def by_addr(street, unit):
    kf, kl, ku = addr_key(street) if street else (None, None, None)
    if not kf: return []
    hits = tfull.get(kf) or tloose.get(kl) or set(); out = []
    u = nunit(unit) or (nunit(ku) if ku else None)
    for cid in hits:
        tu = nunit(K[cid]['unit'])
        out.append((cid, 'unit' if (u and tu and u == tu) else 'addr_full' if kf in tfull else 'addr_loose', u, tu))
    return out
# 1 round-2 pool + its pip
pool = [json.loads(l) for l in open(R2 / 'work/pool.ndjson')]
pip = {int(r['k']): r['property_cid'] for r in csv.DictReader(open(R2 / 'work/pip.csv'))}
for i, r in enumerate(pool):
    base = dict(source=r['source'], number=r['number'], src_pin=r['pin_src'], street=r['street'], unit=r['unit'], ptype=r['ptype'], has_point=bool(r['x']), pip_cid=pip.get(i), pip_pin=K.get(pip.get(i), {}).get('pin'))
    for cid in tpin.get(r['pin_src'] or '', ()): add(cid, kind='pin', **base); st['pool_pin'] += 1
    for cid, how, u, tu in by_addr(r['street'], r['unit']): add(cid, kind=how, **base); st['pool_' + how] += 1
    if pip.get(i) in T: add(pip[i], kind='point', **base); st['pool_point'] += 1
# 2 Durham permits + COs (points only; no Wake PIN, no site address)
dpts = []
for name in ('durham-all-building-permits-wake-edge', 'durham-certificates-of-occupancy-wake-edge'):
    for l in open(TE / name / 'records.ndjson'):
        d = json.loads(l); g = d.get('geometry') or {}; a = d['attributes']
        x, y = g.get('x'), g.get('y')
        if x is None and g.get('rings'): xs = [p[0] for p in g['rings'][0]]; ys = [p[1] for p in g['rings'][0]]; x, y = sum(xs) / len(xs), sum(ys) / len(ys)
        if x is not None and -78.92 <= x <= -78.74 and 35.77 <= y <= 35.90: dpts.append((len(dpts), x, y, name, a.get('PermitNum'), a.get('BLDB_ACTIVITY') or 'CO'))
with open(O / 'work/durham-pts.csv', 'w', newline='') as f:
    w = csv.writer(f); w.writerow(['k', 'x', 'y']); w.writerows([(k, x, y) for k, x, y, *_ in dpts])
sql = f"""load spatial; attach '{TD}/work/wake.duckdb' as d (read_only);
create temp table p as select k, ST_Point(x::double, y::double) g from read_csv('{O}/work/durham-pts.csv', all_varchar=true);
copy (select k, list(property_cid order by a)[1] property_cid from (select p.k, q.property_cid, ST_Area(q.g) a from p join d.poly q on ST_Contains(q.g, p.g)) group by k) to '{O}/work/durham-pip.csv' (header);"""
subprocess.run(['duckdb', '-c', sql], check=True, capture_output=True, text=True)
st['durham_points_in_envelope'] = len(dpts)
for r in csv.DictReader(open(O / 'work/durham-pip.csv')):
    k, x, y, name, num, act = dpts[int(r['k'])]
    if r['property_cid'] in T: add(r['property_cid'], kind='point', source=name, number=num, ptype=act, has_point=True); st['durham_point'] += 1
# 3 Wake Tax Permit Report workbooks (Internet Archive copies) -- REID in source (P17/P18)
r2p = {r['reid']: r['pkey'] for r in csv.DictReader(open(CI / 'work/r2p.csv'))}
mor_rows = C.Counter()
for p in sorted((CI / 'sources/wake-tax-permit-report-wayback/parsed').glob('*/Raw_Data.csv')):
    for a in csv.DictReader(open(p, newline='', encoding='utf-8', errors='replace').read().splitlines()[1:]):
        reid = (a.get('PARCEL_NUM') or '').strip().zfill(7); num = (a.get('PERMIT_NUMBER') or '').strip().lstrip('0')
        if (a.get('CORP_LIMIT') or '').strip() == 'MOR': mor_rows[p.parent.name] += 1
        base = dict(source=f'tax_permit_report_{p.parent.name}', number=num, src_reid=reid, street=a.get('LOCATION_ADDRESS'), ptype=f"{a.get('CONSTRUCTION_TYPE')} | {a.get('PERMIT_TYPE')}",
                    issue_serial=a.get('PERMIT_ISSUE_DATE'), corp=a.get('CORP_LIMIT'), has_point=False)
        hit = set()
        if reid in treid: hit.add(treid[reid]); add(treid[reid], kind='reid_exact', **base); st['tax_reid_exact'] += 1
        pk = r2p.get(reid)
        for cid in tpin.get(pk or '', ()):
            if cid not in hit: hit.add(cid); add(cid, kind='reid_to_pin', **base); st['tax_reid_to_pin'] += 1
        for cid, how, u, tu in by_addr(a.get('LOCATION_ADDRESS'), None):
            if cid not in hit: add(cid, kind='tax_' + how, **base); st['tax_' + how] += 1
st['tax_report_morrisville_rows'] = dict(mor_rows)
# 4 v11 skipped rows on target PINs
with gzip.open(TB / 'work/full-v11/skipped.ndjson.gz', 'rt') as f:
    for l in f:
        d = json.loads(l)
        for cid in tpin.get(d.get('pin') or '', ()): add(cid, kind='v11_skipped', source=d['source'], number=d.get('permit'), reason=d.get('reason')); st['v11_skipped'] += 1
# 5 v11 Raleigh portal candidates on target PINs (expect none)
for l in open(TB / 'v11/candidates-raleigh_portal.ndjson'):
    d = json.loads(l)
    for cid in tpin.get(d.get('pin') or '', ()): add(cid, kind='pin', source='raleigh_portal_v11', number=d['number']); st['raleigh_portal'] += 1
with open(O / 'work/evidence.ndjson', 'w') as f:
    for cid, t in T.items():
        f.write(json.dumps({'property_cid': cid, 'pin': t['pin'], 'reid': t['reid'], 'segment': t['segment'], 'property_type': t['property_type'], 'year_built': t['year_built'],
                            'k_full': (K.get(cid) or {}).get('k_full'), 'unit': (K.get(cid) or {}).get('unit'), 'pin_props': len(pinprops[t['pin']]), 'touches': touch.get(cid, [])}) + '\n')
st['targets_with_any_touch'] = sum(1 for c in T if touch.get(c)); json.dump(st, open(O / 'work/touch-stats.json', 'w'), indent=1); print(json.dumps(st, indent=1))
