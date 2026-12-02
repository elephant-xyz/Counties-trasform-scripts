#!/usr/bin/env python3
import os
"""Cary v11 gap: for EVERY gap property (9,506) check every permit source we hold (read-only, no network) and
classify why it has no permit. Rules tested are the existing ones only:
  a_pin      PIN printed in the source == the property's current PIN
  b_d9       strict D9: address match (unique PIN, zip-narrowed) AND smallest containing polygon -> same PIN
  c_unit     D34 unit-addressed: permit address names the unit (street key + unit) of exactly one property, or equals
             a unit's own unique street address (no unit) -- permit may be attached elsewhere (D34 adds, never moves)
Outputs (work/): per-target evidence (targets.ndjson), candidates (../candidates.ndjson), stats.json.
"""
import csv, gzip, io, json, re, subprocess, sys, collections as C
from pathlib import Path
W = Path(os.environ['WAKE_WORK_DIR']); TD = W / 'track-d'; OUT = W / 'track-e/gap-v11/cary'; WK = OUT / 'work'
R2 = W / 'track-e/gap-v9/round2'
csv.field_size_limit(10**9)
_src = (TD / 'scripts/addrkey.py').read_text().split('\ninp, col, outp')[0]; _ns = {}; exec(compile(_src, 'addrkey.py', 'exec'), _ns); addr_key = _ns['key']

# ---------- property universe ----------
cid2pin, full, loose, ownaddr, kc = {}, C.defaultdict(list), C.defaultdict(list), C.defaultdict(set), {}
for c in csv.DictReader(open(TD / 'work/county_keys.csv', newline='')):
    cid2pin[c['property_cid']] = c['pin']; kc[c['property_cid']] = c
    if c['k_full']:
        e = (c['pin'], c['property_cid'], c['zip'] or None); full[c['k_full']].append(e); loose[c['k_loose']].append(e)
        ownaddr[(c['k_full'], (c['unit'] or '').strip())].add(c['property_cid'])
pin_props = C.defaultdict(set)
for cid, p in cid2pin.items(): pin_props[p].add(cid)
T = {r['property_cid']: r for r in csv.DictReader(open(W / 'track-e/gap-v11/cary-no-permit.csv'))}
tpins = {r['pin'] for r in T.values()}; treids = {r['reid'] for r in T.values()}

def addr_match(street, z):
    kf, kl, _ = addr_key(street) if street else (None, None, None)
    if not kf or kf.split()[0] == '0': return None, 'no_usable_address', kf
    cand = full.get(kf) or loose.get(kl)
    if not cand: return None, 'no_match', kf
    if z and any(e[2] == z for e in cand): cand = [e for e in cand if e[2] == z]
    pins = {p for p, _, _ in cand}
    if len(pins) == 1: return next(iter(pins)), 'unique', kf
    return None, 'ambiguous_multi_pin', kf

UW = re.compile(r'^(UNIT|APT|STE|SUITE|#|BLDG|NO|RM)\s*', re.I)
def norm_unit(u):
    u = (u or '').upper().strip(); u = re.sub(r'[^A-Z0-9# -]', ' ', u).strip()
    while True:
        v = UW.sub('', u).strip()
        if v == u: break
        u = v
    return re.sub(r'\s+', ' ', u) or None

# ---------- v11 attachments ----------
att = C.defaultdict(set)
for r in csv.DictReader(open(WK / 'v11-attached.csv')): att[r['permit_number']].add(r['property_cid'])
for l in open(W / 'track-b/v11/unit-links.ndjson'):
    d = json.loads(l)
    for n in d['numbers']: att[n].add(d['unit_cid'])
covered = set().union(*att.values())
bad = [c for c in T if c in covered]
print('targets', len(T), 'targets already attached in v11 tables/unit-links (should be 0):', len(bad), file=sys.stderr)
pin_has_permit = {cid2pin.get(c) for c in covered}

# ---------- Cary variants (every held Cary permit row, round 2 collector) + PIP ----------
V = C.defaultdict(list)
for l in open(R2 / 'cary/work/variants.ndjson'):
    v = json.loads(l); V[v['permit']].append(v)
pts = []
for n, vs in V.items():
    for i, v in enumerate(vs):
        try: y, x = float(v['lat']), float(v['lon'])
        except ValueError: continue
        if 35.4 < y < 36.2 and -79.2 < x < -78.2: pts.append((f'{n}|{i}', x, y))
with open(WK / 'points.csv', 'w', newline='') as f:
    w = csv.writer(f); w.writerow(['k', 'x', 'y']); w.writerows(pts)
if not (WK / 'pip.csv').exists():
    sql = f"""load spatial; attach '{TD}/work/wake.duckdb' as d (read_only);
create temp table p as select k, ST_Point(x::double, y::double) g from read_csv('{WK}/points.csv', all_varchar=true);
copy (select k, list(property_cid order by a)[1] property_cid from (select p.k, q.property_cid, ST_Area(q.g) a from p join d.poly q on ST_Contains(q.g, p.g)) group by k) to '{WK}/pip.csv' (header);"""
    subprocess.run(['duckdb', '-c', sql], check=True, capture_output=True, text=True)
pip = {r['k']: r['property_cid'] for r in csv.DictReader(open(WK / 'pip.csv'))}
print('cary permits', len(V), 'points', len(pts), 'in polygon', len(pip), file=sys.stderr)

ev = {cid: C.defaultdict(list) for cid in T}   # per target evidence
tpin2cids = C.defaultdict(set)
for cid, r in T.items(): tpin2cids[r['pin']].add(cid)
tk = {}
for cid, r in T.items():
    k = kc[cid]; tk[cid] = (k['k_full'], (k['unit'] or '').strip())
k2t = C.defaultdict(set)
for cid, (kf, u) in tk.items():
    if kf: k2t[kf].add(cid)

cands = []
for n, vs in V.items():
    a_pins, b_pins, b_ok, c_units = set(), set(), {}, C.defaultdict(list)
    yrs = n[:2]
    for i, v in enumerate(vs):
        p = re.sub(r'\D', '', v['pin'])
        pz = p.zfill(10) if re.fullmatch(r'\d{8,10}', p) else None
        if pz: a_pins.add(pz)
        pc = pip.get(f'{n}|{i}'); ppin = cid2pin.get(pc) if pc else None
        apin, acls, kf = addr_match(v['addr1'], v['zip'] or None) if v['addr1'] else (None, 'no_address', None)
        if apin and ppin and apin == ppin: b_pins.add(apin)
        elif ppin: b_pins.add(('x', apin, ppin))  # a point in some parcel that the address does not confirm
        # evidence for targets
        if pz in tpin2cids:
            for t in tpin2cids[pz]: ev[t]['pin'].append((n, i))
        if ppin in tpin2cids:
            for t in tpin2cids[ppin]: ev[t]['point'].append((n, i))
        if kf and kf in k2t:
            for t in k2t[kf]: ev[t]['addr'].append((n, i, acls, apin, ppin))
        # unit rule
        if kf:
            _, _, u1 = addr_key(v['addr1'])
            us = {norm_unit(u1), norm_unit(v['addr2'])} - {None}
            for u in us:
                cs = ownaddr.get((kf, u), set())
                if len(cs) == 1: c_units[next(iter(cs))].append(i)
            if not us:
                cs = ownaddr.get((kf, ''), set())
                if len(cs) == 1 and len({e[1] for e in full.get(kf, [])}) == 1:  # street address names exactly one property (round-2 D32b test)
                    c = next(iter(cs))
                    if cid2pin[c] in pin_props and len(pin_props[cid2pin[c]]) > 1: c_units[c].append(i)  # unit's own street address
    held_on = att.get(n, set())
    # rule a
    a_cur = {p for p in a_pins if p in pin_props}
    if len(a_cur) == 1:
        p = next(iter(a_cur))
        for t in tpin2cids.get(p, ()):
            if len(pin_props[p]) == 1 and t not in held_on:
                cands.append({'permit_number': n, 'rule': 'a_pin', 'property_cid': t, 'pin': p, 'attached_elsewhere_v11': sorted(held_on), 'variants': [vs[i] for i in range(len(vs))]})
    # rule b (all variants that yield a PIN agree, and none disagree)
    good = {x for x in b_pins if isinstance(x, str)}; badv = {x for x in b_pins if not isinstance(x, str)}
    if len(good) == 1:
        p = next(iter(good))
        for t in tpin2cids.get(p, ()):
            if len(pin_props[p]) == 1 and t not in held_on:
                cands.append({'permit_number': n, 'rule': 'b_d9', 'property_cid': t, 'pin': p, 'all_variants_agree': not badv, 'points_in_other_parcels_pins': sorted({x[2] for x in badv} - {p}),
                              'a_pin_in_source': sorted(a_cur), 'attached_elsewhere_v11': sorted(held_on), 'variants': vs})
    # rule c (D34)
    if len(c_units) == 1:
        c, idx = next(iter(c_units.items()))
        if c in T and c not in held_on:
            cands.append({'permit_number': n, 'rule': 'c_unit_d34', 'property_cid': c, 'pin': cid2pin[c], 'attached_elsewhere_v11': sorted(held_on), 'variants': [vs[i] for i in idx]})

# ---------- other held sources, by PIN / REID / address ----------
def other(tag, pin=None, addr=None, zip_=None, reid=None, num=None, extra=None):
    hit = []
    if pin:
        p = re.sub(r'\D', '', str(pin)); p = p.zfill(10) if re.fullmatch(r'\d{8,10}', p) else None
        if p in tpin2cids: hit += [(t, 'pin') for t in tpin2cids[p]]
    if reid:
        rz = reid.strip().zfill(7)
        hit += [(t, 'reid') for t in reid2t.get(rz, ())]
        rp = reid2pin.get(rz)
        if rp in tpin2cids: hit += [(t, 'reid_to_current_pin') for t in tpin2cids[rp] if len(pin_props[rp]) == 1 and t not in reid2t.get(rz, ())]
    if addr:
        kf = addr_key(addr)[0]
        if kf in k2t:
            apin, acls, _ = addr_match(addr, zip_)
            for t in k2t[kf]: hit += [(t, 'addr_' + ('unique_same_pin' if apin == T[t]['pin'] else acls if not apin else 'other_pin'))]
    for t, how in hit: ev[t]['other'].append({'src': tag, 'how': how, 'num': num, **(extra or {})})
reid2t = C.defaultdict(set)
reid2pin = dict(l.rstrip('\n').split('\t')[:2] for l in open(W / 'track-a/source/reid2prop.tsv'))
for t, r in T.items(): reid2t[r['reid']].add(t)

with gzip.open(R2 / 'county-inspected/work/held-county.ndjson.gz', 'rt') as f:
    for l in f:
        d = json.loads(l)
        other('county_' + d['src'], d.get('pin'), d.get('addr'), (d.get('zip') or '')[:5] or None, num=d.get('number'), extra={'type': d.get('case_type'), 'issued': d.get('issued')})
for fn in ('haspin.csv', 'nopin.csv'):
    for r in csv.DictReader(open(TD / 'work' / fn, newline='')):
        if r['source'] == 'wake_county': continue  # same rows as held-county layer
        other('layer_' + r['source'], r.get('pin'), r.get('addr'), (r.get('zip') or '')[:5] or None, num=r['permit'])
for d in ('wake-wellseptic-septic', 'wake-wellseptic-wells', 'wake-openspacewells', 'wake-agwells'):
    for l in open(R2 / 'county-inspected/sources' / d / 'features.ndjson'):
        a = json.loads(l)['attributes']; other(d, a.get('PIN_NUM'), num=a.get('PERMIT_NUMBER') or a.get('PERMITNUM'))
for d in ('June_2020', 'November_2019', 'October_2023'):
    rows = list(csv.reader(open(R2 / f'county-inspected/sources/wake-tax-permit-report-wayback/parsed/{d}/Raw_Data.csv', newline='')))
    h = rows[1]
    for row in rows[2:]:
        r = dict(zip(h, row))
        if not r.get('PARCEL_NUM'): continue
        other('tax_permit_report:' + d, reid=r['PARCEL_NUM'], addr=r.get('LOCATION_ADDRESS'), num=r.get('PERMIT_NUMBER'),
              extra={'type': r.get('PERMIT_TYPE'), 'corp': r.get('CORP_LIMIT'), 'construction': r.get('CONSTRUCTION_TYPE'), 'issue_serial': r.get('PERMIT_ISSUE_DATE'), 'addr': r.get('LOCATION_ADDRESS')})
for fp in [W / 'track-b/cary/candidates.ndjson', W / 'track-b/energov/candidates-v9.ndjson', W / 'track-b/v11/candidates-raleigh_portal.ndjson',
           W / 'track-b/v10/candidates-raleigh_portal.ndjson', W / 'track-b/esuite/candidates-v8.ndjson', W / 'track-b/v11/candidates-esuite_apex.ndjson',
           W / 'track-b/v11/candidates-esuite_fuquay.ndjson', W / 'track-b/v10/candidates-durham.ndjson', W / 'track-b/v10/candidates-esuite_hs.ndjson',
           W / 'track-e/v9/candidates-morrisville.ndjson', W / 'track-e/v9/candidates-cary_archive.ndjson', W / 'track-e/v9/candidates-cary_inspections.ndjson']:
    for l in open(fp):
        d = json.loads(l); other('cand:' + fp.parent.name + '/' + fp.name, d.get('pin'), num=d.get('number'))

# ---------- classify ----------
cand_t = C.defaultdict(list)
for c in cands: cand_t[c['property_cid']].append(c)
def yb(r):
    try: return int(r['year_built'])
    except ValueError: return None
rows = []
for t, r in T.items():
    e = ev[t]; y = yb(r); condo = r['segment'] == 'condo_unit_on_covered_pin'
    nums = lambda key: sorted({x[0] for x in e[key]})
    addr_same = [x for x in e['addr'] if (not condo or tk[t][1] == '')]
    reason = None
    if cand_t[t]: reason = 'candidate_existing_rule'
    elif condo:
        unit_named = [x for x in e['addr'] if tk[t][1]]
        reason = 'condo_complex_permits_only_no_unit_named' if tk[t][1] else 'condo_complex_permits_only_unit_has_no_own_address_permit'
    else:
        if e['addr']:
            cls = {x[2] for x in e['addr']}
            if any(x[3] == r['pin'] and x[4] and x[4] != r['pin'] for x in e['addr']): reason = 'held_permit_address_matches_point_in_other_parcel'
            elif any(x[3] == r['pin'] and not x[4] for x in e['addr']): reason = 'held_permit_address_matches_no_point'
            elif cls & {'ambiguous_multi_pin'}: reason = 'held_permit_address_ambiguous'
            else: reason = 'held_permit_address_matches_other'
        elif e['pin'] or e['point']: reason = 'held_permit_pin_or_point_only'
        elif y is None: reason = 'no_held_record_no_year'
        elif y < 2013: reason = 'no_held_record_built_before_2013_window'
        else: reason = 'no_held_record_built_2013_plus'
    oth = e['other']
    rows.append({'property_cid': t, 'pin': r['pin'], 'reid': r['reid'], 'segment': r['segment'], 'type': r['property_type'], 'year_built': y,
                 'reason': reason, 'cary_pin_hits': nums('pin'), 'cary_point_hits': nums('point'), 'cary_addr_hits': nums('addr'),
                 'cary_addr_detail': [x[2:] for x in e['addr']][:20], 'other_hits': oth, 'n_other': len(oth),
                 'complex_pin_has_permit': r['pin'] in pin_has_permit, 'candidates': [c['permit_number'] + ':' + c['rule'] for c in cand_t[t]]})
with open(WK / 'targets.ndjson', 'w') as f:
    for x in rows: f.write(json.dumps(x) + '\n')
with open(WK / 'cands-raw.ndjson', 'w') as f:
    for c in cands: f.write(json.dumps(c) + '\n')
st = C.Counter((x['segment'], x['reason']) for x in rows)
oth = C.Counter((x['segment'], h['src'].split(':')[0], h['how']) for x in rows for h in x['other_hits'])
json.dump({'by_segment_reason': {f'{a}|{b}': v for (a, b), v in sorted(st.items())}, 'other_hits': {'|'.join(k): v for k, v in sorted(oth.items())},
           'candidates': C.Counter(c['rule'] for c in cands)}, open(WK / 'stats.json', 'w'), indent=1)
print(open(WK / 'stats.json').read())
