#!/usr/bin/env python3
import os
"""Round 2 Cary: link candidates for gap properties under EXISTING rules only (no build, no apply).
Rules:
  a_pin            PIN printed in the source (zero-padded to 10 when 8-9 digits) == a gap property's current PIN
  b_strict_d9      address match (track-d addrkey, zip-narrowed as archive-build) AND smallest containing parcel polygon
                   give the SAME current PIN, which is a gap PIN
  c_unit           unit number in the permit address (address1 tail or address2) + street key == exactly one condo
                   unit's own address (k_full + unit) on the target list
A permit is a candidate only when every variant that yields a PIN under the rule agrees (else 'conflict').
Inputs: work/variants.ndjson (collect.py), work/v9-cary-permits.csv. Outputs: link-candidates.ndjson, work/link-stats.json."""
import csv, json, re, subprocess, collections as C
from pathlib import Path
W = Path(os.environ['WAKE_WORK_DIR']); TD = W / 'track-d'; R2 = W / 'track-e/gap-v9/round2/cary'; WK = R2 / 'work'
_src = (TD / 'scripts/addrkey.py').read_text().split('\ninp, col, outp')[0]; _ns = {}; exec(compile(_src, 'addrkey.py', 'exec'), _ns); addr_key = _ns['key']
p2c = {}
for l in open(W / 'track-b/work/published/county-tables/parcel.ndjson'):
    r = json.loads(l); p2c[r['parcel_identifier']] = r['property_cid']
parcels = set(p2c)
tgt = {r['property_cid']: r for r in csv.DictReader(open(W / 'track-e/gap-v9/cary-no-permit.csv'))}
gap_pin = {r['pin']: cid for cid, r in tgt.items() if p2c.get(r['pin']) == cid}  # pin-keyed targets (non-condo)
condo = {cid for cid, r in tgt.items() if p2c.get(r['pin']) != cid}
full, loose, cid2pin, unitkey = C.defaultdict(list), C.defaultdict(list), {}, C.defaultdict(set)
ownaddr = C.defaultdict(set)
for c in csv.DictReader(open(TD / 'work/county_keys.csv', newline='')):
    cid2pin[c['property_cid']] = c['pin']
    if c['k_full']:
        e = (c['pin'], c['property_cid'], c['zip'] or None); full[c['k_full']].append(e); loose[c['k_loose']].append(e)
        ownaddr[(c['k_full'], (c['unit'] or '').strip())].add(c['property_cid'])

def addr_match(street, z):
    kf, kl, _ = addr_key(street) if street else (None, None, None)
    if not kf or kf.split()[0] == '0': return None, 'no_usable_address'
    cand = full.get(kf) or loose.get(kl)
    if not cand: return None, 'no_match'
    if z and any(e[2] == z for e in cand): cand = [e for e in cand if e[2] == z]
    pins = {p for p, _, _ in cand}; props = {pc for _, pc, _ in cand}
    if len(pins) == 1: return next(iter(pins)), ('unique' if len(props) == 1 else 'one_pin_multi_property')
    return None, 'ambiguous_multi_pin'

UW = re.compile(r'^(UNIT|APT|STE|SUITE|#|BLDG|NO|RM)\s*', re.I)
def norm_unit(u):
    u = (u or '').upper().strip(); u = re.sub(r'[^A-Z0-9# -]', ' ', u).strip()
    while True:
        v = UW.sub('', u).strip()
        if v == u: break
        u = v
    u = re.sub(r'\s+', ' ', u)
    return u or None

held = set(r['permit_number'] for r in csv.DictReader(open(WK / 'v9-cary-permits.csv')))
held_pin = C.defaultdict(set)
for r in csv.DictReader(open(WK / 'v9-cary-permits.csv')): held_pin[r['permit_number']].add(r['property_cid'])
V = C.defaultdict(list)
for l in open(WK / 'variants.ndjson'):
    v = json.loads(l); V[v['permit']].append(v)
unatt = {n: vs for n, vs in V.items() if n not in held}
print('permits held in files', len(V), 'attached in v9', len(set(V) & held), 'unattached', len(unatt))

# point-in-polygon for every unattached variant with a usable point
pts = []
for n, vs in unatt.items():
    for i, v in enumerate(vs):
        try: y, x = float(v['lat']), float(v['lon'])
        except ValueError: continue
        if 35.4 < y < 36.2 and -79.2 < x < -78.2: pts.append((f'{n}|{i}', x, y))
with open(WK / 'points.csv', 'w', newline='') as f:
    w = csv.writer(f); w.writerow(['k', 'x', 'y']); w.writerows(pts)
sql = f"""load spatial; attach '{TD}/work/wake.duckdb' as d (read_only);
create temp table p as select k, ST_Point(x::double, y::double) g from read_csv('{WK}/points.csv', all_varchar=true);
copy (select k, list(property_cid order by a)[1] property_cid, count(*) n from (select p.k, q.property_cid, ST_Area(q.g) a from p join d.poly q on ST_Contains(q.g, p.g)) group by k) to '{WK}/pip.csv' (header);"""
subprocess.run(['duckdb', '-c', sql], check=True, capture_output=True, text=True)
pip = {r['k']: r['property_cid'] for r in csv.DictReader(open(WK / 'pip.csv'))}
print('points', len(pts), 'in a polygon', len(pip))

st = C.Counter(); seg = C.Counter(); out = []; why = C.Counter(); nongap = C.Counter()
for n, vs in unatt.items():
    # rule a
    a_hits = {}; a_all = set(); padded = False
    for v in vs:
        p = re.sub(r'\D', '', v['pin'])
        if re.fullmatch(r'\d{8,10}', p):
            pz = p.zfill(10)
            if pz in parcels: a_all.add(pz);
            if pz in gap_pin: a_hits.setdefault(pz, []).append(v); padded |= len(p) < 10
    # rule b
    b_hits = {}; b_all = set(); b_diag = []
    for i, v in enumerate(vs):
        if not v['addr1']: continue
        apin, acls = addr_match(v['addr1'], v['zip'] or None)
        pc = pip.get(f'{n}|{i}'); ppin = cid2pin.get(pc) if pc else None
        if apin and ppin and apin == ppin and apin in parcels:
            b_all.add(apin)
            if apin in gap_pin: b_hits.setdefault(apin, []).append((v, acls, pc))
        b_diag.append((acls, apin, ppin))
    # rule c
    c_hits = {}
    for i, v in enumerate(vs):
        kf, _, u1 = addr_key(v['addr1']) if v['addr1'] else (None, None, None)
        if not kf: continue
        for u in {norm_unit(u1), norm_unit(v['addr2'])} - {None}:
            cids = ownaddr.get((kf, u), set())
            if len(cids) == 1:
                cid = next(iter(cids))
                if cid in condo: c_hits.setdefault(cid, []).append((v, u, pip.get(f'{n}|{i}')))
    def emit(rule, key, ev, conflict_set):
        cid = gap_pin.get(key) if rule != 'c_unit' else key
        t = tgt[cid]
        out.append({'permit_number': n, 'rule': rule, 'property_cid': cid, 'pin': t['pin'], 'reid': t['reid'], 'segment': t['segment'], **ev})
        st[rule] += 1; seg[(rule, t['segment'])] += 1
    if a_hits:
        if len(a_all) == 1:
            pz = next(iter(a_all)); ev = a_hits[pz]
            emit('a_pin', pz, {'evidence': {'pin_in_source': sorted({v['pin'] for v in ev}), 'zero_padded': padded, 'sources': sorted({s for v in ev for s in v['sources']})}}, a_all)
        else: why['a_conflict_multiple_pins'] += 1
    elif b_hits:
        if len(b_all) == 1:
            pz = next(iter(b_all)); ev = b_hits[pz]
            other = sorted({cid2pin.get(pip.get(f'{n}|{i}')) for i, v in enumerate(vs) if pip.get(f'{n}|{i}')} - {pz, None})
            emit('b_strict_d9', pz, {'all_points_agree': not other, 'evidence': {'points_in_other_parcels_pins': other, 'address': sorted({x[0]['addr1'] for x in ev}), 'address_match': sorted({x[1] for x in ev}), 'smallest_polygon_property_cid': sorted({x[2] for x in ev}),
                                                    'points': sorted({(x[0]['lat'], x[0]['lon']) for x in ev}), 'sources': sorted({s for x in ev for s in x[0]['sources']})}}, b_all)
        else: why['b_conflict_multiple_pins'] += 1
    elif c_hits:
        if len(c_hits) == 1:
            cid, ev = next(iter(c_hits.items()))
            pc = {x[2] for x in ev} - {None}
            emit('c_unit', cid, {'evidence': {'address1': sorted({x[0]['addr1'] for x in ev}), 'address2': sorted({x[0]['addr2'] for x in ev} - {''}), 'unit': sorted({x[1] for x in ev}),
                                                'unit_address': tgt[cid]['address'], 'smallest_polygon_property_cid': sorted(pc), 'point_in_unit_complex_polygon': bool(pc) and all(cid2pin.get(p) == tgt[cid]['pin'] for p in pc),
                                                'sources': sorted({s for x in ev for s in x[0]['sources']})}}, None)
        else: why['c_conflict_multiple_units'] += 1
    else:
        if a_all: nongap['a_pin_links_nongap_parcel'] += 1
        elif b_all: nongap['b_links_nongap_parcel'] += 1
        else:
            if not any(v['addr1'] for v in vs): why['no_address'] += 1
            elif not any(d[0] in ('unique', 'one_pin_multi_property') for d in b_diag): why['address_' + (b_diag[0][0] if b_diag else 'none')] += 1
            elif not any(d[2] for d in b_diag): why['address_ok_no_point_in_polygon'] += 1
            else: why['address_and_polygon_disagree'] += 1
with open(R2 / 'link-candidates.ndjson', 'w') as f:
    for x in out: f.write(json.dumps(x) + '\n')
cov = C.Counter(); covered = C.defaultdict(set)
for x in out: covered[x['segment']].add(x['property_cid'])
stats = {'unattached_permits': len(unatt), 'candidates_by_rule': dict(st), 'by_rule_segment': {f'{a}|{b}': v for (a, b), v in sorted(seg.items())},
         'target_properties_covered': {k: len(v) for k, v in covered.items()}, 'target_properties_covered_total': len(set().union(*covered.values())) if covered else 0,
         'unattached_linking_to_non_gap_parcels': dict(nongap), 'unattached_not_linked_reason': dict(why)}
json.dump(stats, open(WK / 'link-stats.json', 'w'), indent=1); print(json.dumps(stats, indent=1))
