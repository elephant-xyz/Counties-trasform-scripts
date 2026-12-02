#!/usr/bin/env python3
import os
"""Round 2 Morrisville: evaluate the pool of HELD permits against the 4,000 target properties under EXISTING rules only.
 (a) pin_in_source: the source PIN is a current published parcel, equals the target's PIN, and that PIN holds only the target property
 (b) strict D9: source PIN missing or not current; address match (k_full, k_loose fallback, zip narrowing, one PIN) and the
     smallest containing published parcel polygon give the SAME current PIN, and that PIN holds only the target property
 (c) unit: the permit's unit (STE/SUITE/APT/UNIT/#) plus street key equals exactly one condo unit's own address (k_full + unit);
     a current source PIN, if any, must be that unit's PIN
 (c-own) condo unit with its own house number (no unit in either address): permit k_full equals the unit's k_full, that
     k_full belongs to exactly one property county-wide, and a current source PIN, if any, equals the unit's PIN. Reported
     separately: it is the exact-own-address idea of (c) without a unit token.
No condo-sharing rule, no address-only rule, no point-only rule. Writes candidates; does NOT build or apply.
Usage: link.py  -> link-candidates.ndjson, work/link-report.json
"""
import csv, json, re, subprocess, collections as C
from pathlib import Path
R2 = Path(__file__).resolve().parent.parent; W = Path(os.environ['WAKE_WORK_DIR']); TB = W / 'track-b'; TD = W / 'track-d'; TE = W / 'track-e'
SCR = Path(os.environ.get('SCRATCH_DIR', '/tmp'))
_src = (TD / 'scripts/addrkey.py').read_text().split('\ninp, col, outp')[0]; _ns = {}; exec(compile(_src, 'addrkey.py', 'exec'), _ns); addr_key = _ns['key']
T = {r['property_cid']: r for r in csv.DictReader(open(TE / 'gap-v9/morrisville-no-permit.csv'))}
parcels = set(json.loads(l)['parcel_identifier'] for l in open(TB / 'work/published/county-tables/parcel.ndjson'))
full, loose, cid2pin, pinprops, kfprops, unitidx, cidinfo = C.defaultdict(list), C.defaultdict(list), {}, C.defaultdict(set), C.defaultdict(set), C.defaultdict(set), {}
def nunit(u):
    if not u: return None
    s = re.sub(r'[^A-Z0-9 #]', ' ', u.upper()).replace('#', ' # ').split()
    if not s or s[0] in ('LOT', 'LIC', 'BLDG', 'BUILDING', 'POOL', 'PH', 'PHASE', 'TRACT', 'PARCEL'): return None
    s = [w for w in s if w not in ('APT', 'UNIT', 'STE', 'SUITE', '#', 'NO', 'RM', 'ROOM')]
    if len(s) != 1: return None
    return s[0].lstrip('0') or '0'
with open(TD / 'work/county_keys.csv', newline='') as f:
    for c in csv.DictReader(f):
        cid2pin[c['property_cid']] = c['pin']; pinprops[c['pin']].add(c['property_cid']); cidinfo[c['property_cid']] = c
        if c['k_full']:
            e = (c['pin'], c['property_cid'], c['zip'] or None); full[c['k_full']].append(e); loose[c['k_loose']].append(e); kfprops[c['k_full']].add(c['property_cid'])
            u = nunit(c['unit'])
            if u: unitidx[(c['k_full'], u)].add(c['property_cid'])
def addr_match(street, z):  # identical to track-b/scripts/archive-build.py
    kf, kl, _ = addr_key(street) if street else (None, None, None)
    if not kf or kf.split()[0] == '0': return None, 'no_usable_address'
    cand = full.get(kf) or loose.get(kl)
    if not cand: return None, 'no_match'
    if z and any(e[2] == z for e in cand): cand = [e for e in cand if e[2] == z]
    pins = {p for p, _, _ in cand}; props = {pc for _, pc, _ in cand}
    if len(pins) == 1: return next(iter(pins)), ('unique' if len(props) == 1 else 'one_pin_multi_property')
    return None, 'ambiguous_multi_pin'
# non-improvement types (same rules the builds use)
MV_SKIP = re.compile(r'SIGN|TENT|EVENT|FOOD|ZONING|ESO FIRE|FIRE ALARM MONITOR', re.I)
PORTAL_SKIP = re.compile(r'(?i)food|sampling|sample|flood certification|temporary food|tattoo|pool operation|swimming pool operat|lodging|daycare|child care|mosquito|rabies|animal')
def improvement(r):
    p = r['ptype'] or ''
    if r['source'].startswith('morrisville') and MV_SKIP.search(p): return False
    if r['source'] == 'wake_county_portal' and (PORTAL_SKIP.search(p) or ('Wastewater' in p and not re.search('Repair|Septic|Abandon|Accessory|Residential', p))): return False
    return True
pool = [json.loads(l) for l in open(R2 / 'work/pool.ndjson')]
# smallest containing polygon for rows with a point
pts = [(i, r['x'], r['y']) for i, r in enumerate(pool) if r['x'] and r['y']]
with open(R2 / 'work/points.csv', 'w', newline='') as f:
    w = csv.writer(f); w.writerow(['k', 'x', 'y']); w.writerows(pts)
sql = f"""load spatial; attach '{TD}/work/wake.duckdb' as d (read_only);
create temp table p as select k, ST_Point(x::double, y::double) g from read_csv('{R2}/work/points.csv', all_varchar=true);
copy (select k, list(property_cid order by a)[1] property_cid from (select p.k, q.property_cid, ST_Area(q.g) a from p join d.poly q on ST_Contains(q.g, p.g)) group by k) to '{R2}/work/pip.csv' (header);"""
subprocess.run(['duckdb', '-c', sql], check=True, capture_output=True, text=True)
pip = {int(r['k']): r['property_cid'] for r in csv.DictReader(open(R2 / 'work/pip.csv'))}
# v9 permits already built (number -> property)
v9 = C.defaultdict(set)
for r in csv.DictReader(open(SCR / 'v9-permits.csv')): v9[r['permit_number'].strip()].add(r['property_cid'])
t = C.Counter(); cands = []; seen = set(); diag = C.Counter(); tom_retired = C.Counter()
for i, r in enumerate(pool):
    if not improvement(r): t['skip_not_a_property_improvement'] += 1; continue
    pin = r['pin_src'] if r['pin_src'] and re.fullmatch(r'\d{10}', r['pin_src']) else None
    cur = pin if pin in parcels else None
    hit = None
    if r['source'].startswith('morrisville') and not cur: tom_retired['no_pin' if not pin else 'retired_pin'] += 1
    # (a)
    if cur:
        tc = [c for c in pinprops.get(cur, ()) if c in T]
        if tc:
            if len(pinprops[cur]) == 1: hit = ('a', tc[0], 'pin_in_source')
            else: diag['a_target_pin_shared_condo_not_linked'] += 1
    # (b)
    if not hit and not cur and r['x'] and r['street']:
        apin, acls = addr_match(r['street'], r['zip']); pcid = pip.get(i); ppin = cid2pin.get(pcid)
        if apin and ppin and apin == ppin and apin in parcels:
            tc = [c for c in pinprops[apin] if c in T]
            if tc and len(pinprops[apin]) == 1: hit = ('b', tc[0], f'{"retired PIN" if pin else "no PIN"}; address+point agree (address {acls}, polygon smallest)')
            elif tc: diag['b_agree_on_shared_condo_pin_not_linked'] += 1
        elif r['source'].startswith('morrisville') and pin and not cur:
            diag[f'b_retired_pin_tom_not_agree ({acls}, polygon {"yes" if ppin else "none"})'] += 1
    # (c)
    if not hit and r['street']:
        kf, kl, ku = addr_key(r['street'])
        u = nunit(r['unit'])
        if kf and u:
            m = unitidx.get((kf, u), set())
            if len(m) == 1:
                c = next(iter(m))
                if c in T and (not cur or cur == cid2pin[c]): hit = ('c', c, f'unit exact: {kf} #{u}')
                elif c in T: diag['c_unit_match_but_source_pin_differs'] += 1
        elif kf and not u and not (r['unit'] or ku):
            m = kfprops.get(kf, set())
            if len(m) == 1:
                c = next(iter(m))
                if c in T and T[c]['segment'] in ('condo_unit_on_covered_pin', 'no_year') and len(pinprops[cid2pin[c]]) > 1 and (not cur or cur == cid2pin[c]):
                    hit = ('c-own', c, f'condo unit own street address exact: {kf} (one property county-wide)')
    if not hit: t['no_rule'] += 1; continue
    rule, cid, method = hit; key = (r['source'], r['number'], cid)
    if key in seen: t['duplicate_row'] += 1; continue
    seen.add(key)
    already = sorted(v9.get(r['number'], set()))
    req = ({'method': 'GET', 'url': 'https://opendata.townofmorrisville.org/explore/dataset/tom_permit_data/download', 'multiValueQueryString': {'format': ['csv']}} if r['source'] == 'morrisville_live_export'
           else {'method': 'GET', 'url': next(json.loads(x)['url'] for x in open(R2 / 'receipts.ndjson') if json.loads(x)['file'] == r['ref'].split('round2/morrisville/')[-1])} if r['source'].startswith('wake_county_septic')
           else {'method': 'GET', 'url': r['ref']} if str(r['ref']).startswith('http') else None)
    cands.append({'rule': rule, 'request': req, 'property_cid': cid, 'pin': cid2pin[cid], 'segment': T[cid]['segment'], 'property_type': T[cid]['property_type'],
                  'year_built': T[cid]['year_built'], 'source': r['source'], 'number': r['number'], 'source_pin': r['pin_src'], 'permit_type': r['ptype'],
                  'permit_street': r['street'], 'permit_unit': r['unit'], 'method': method, 'already_in_v9_on': already, 'ref': r['ref']})
    t[f'candidate_rule_{rule}'] += 1
with open(R2 / 'link-candidates.ndjson', 'w') as f:
    for c in cands: f.write(json.dumps(c) + '\n')
fresh = [c for c in cands if not c['already_in_v9_on']]
rep = {'tom_rows_without_current_pin (improvement types)': dict(tom_retired), 'pool_rows': len(pool), 'tally': dict(t), 'diagnostics': dict(diag),
       'candidates': len(cands), 'candidates_new_permits': len(fresh), 'candidates_already_in_v9_elsewhere': len(cands) - len(fresh),
       'by_rule_segment': {f'{k[0]}|{k[1]}': v for k, v in C.Counter((c['rule'], c['segment']) for c in cands).items()},
       'by_rule_source': {f'{k[0]}|{k[1]}': v for k, v in C.Counter((c['rule'], c['source']) for c in cands).items()},
       'targets_covered_by_rule': {k: len({c['property_cid'] for c in cands if c['rule'] == k}) for k in ('a', 'b', 'c', 'c-own')},
       'targets_covered_new_permits_only': {k: len({c['property_cid'] for c in fresh if c['rule'] == k}) for k in ('a', 'b', 'c', 'c-own')},
       'targets_covered_any': len({c['property_cid'] for c in cands}), 'targets_covered_any_new_permits_only': len({c['property_cid'] for c in fresh}),
       'targets_covered_by_segment': dict(C.Counter(T[c]['segment'] for c in {c['property_cid'] for c in cands}))}
json.dump(rep, open(R2 / 'work/link-report.json', 'w'), indent=1); print(json.dumps(rep, indent=1))
