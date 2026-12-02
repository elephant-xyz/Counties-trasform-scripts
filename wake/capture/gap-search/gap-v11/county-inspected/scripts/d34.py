#!/usr/bin/env python3
import os
"""Offline. D34 (unit-addressed permits, approved for ALL towns) for the county-inspected units on a covered PIN.
The v11 unit builder (track-b/scripts/build-units.py) read only the Raleigh, Cary, Wake Forest and Morrisville round-2 files,
so no county-inspected unit was considered. A held permit qualifies when it is attached in v11 to another property on the
SAME PIN (the complex / shared parcel) and its own address names this unit:
  d34_unit_number : permit street key == unit street key AND permit unit == unit's unit (exactly one property has that pair)
  d34_own_address : permit street key == the unit's own street address, which belongs to this one property only
Writes work/d34-candidates.ndjson and work/d34-decisions.ndjson (merged by classify.py); prints stats."""
import csv, gzip, json, re, collections as C
from pathlib import Path
W = Path(os.environ['WAKE_WORK_DIR']) / '.'; O = W / 'track-e/gap-v11/county-inspected'; WK = O / 'work'; TB = W / 'track-b'; TD = W / 'track-d'; R2 = W / 'track-e/gap-v9/round2/county-inspected'
_src = (TD / 'scripts/addrkey.py').read_text().split('\ninp, col, outp')[0]; _ns = {}; exec(compile(_src, 'addrkey.py', 'exec'), _ns); addr_key = _ns['key']
def nu(u): return re.sub(r'^(UNIT|APT|STE|SUITE|#|LOT|SP|SPACE|BLDG)\s*', '', (u or '').upper().replace('#', ' ').strip()).strip().lstrip('0') or None
def k0(k):
    if not k: return None
    t = k.split(); t[0] = t[0].lstrip('0'); return ' '.join(t) if t[0] else None
def pkey(a):
    a = (a or '').upper().split(',')[0].strip()
    a = re.sub(r'\s+(NC\s*)?\d{5}(-\d{4})?\s*$', '', a); a = re.sub(r'\s+NC\s*$', '', a)
    a = re.sub(r'\s+(RALEIGH|GARNER|APEX|CARY|FUQUAY[ -]VARINA|WAKE FOREST|HOLLY SPRINGS|KNIGHTDALE|WENDELL|ZEBULON|ROLESVILLE|MORRISVILLE|WILLOW SPRINGS?|NEW HILL|YOUNGSVILLE|CLAYTON)\s*$', '', a)
    kf, kl, u = addr_key(a); return k0(kf), nu(u)
T = {r['property_cid']: r for r in csv.DictReader(open(W / 'track-e/gap-v11/county-inspected-no-permit.csv')) if r['segment'] == 'condo_unit_on_covered_pin'}
ck = {}; pair = C.defaultdict(set); kf_c = C.defaultdict(set)
for c in csv.DictReader(open(TD / 'work/county_keys.csv', newline='')):
    ck[c['property_cid']] = c; k = k0(c['k_full'])
    if k: kf_c[k].add(c['property_cid']); pair[(k, nu(c['unit']))].add(c['property_cid'])
att = C.defaultdict(set)
for r in csv.DictReader(open(WK / 'v11-pairs.csv')): att[r['permit_number']].add(r['property_cid'])
tpin = C.defaultdict(set)
for c in T: tpin[T[c]['pin']].add(c)
out, st = [], C.Counter(); seen = set()
def consider(src, n, ct, pin, addr, extra):
    if not n or pin not in tpin: return
    k, u = pkey(addr)
    if not k: return
    on = {x for x in att.get(n, ()) if ck.get(x, {}).get('pin') == pin}
    if not on: return
    for c in tpin[pin]:
        if c in att.get(n, ()) or (c, n) in seen: continue
        ku = k0(ck[c]['k_full']); uu = nu(ck[c]['unit'])
        rule = None
        if uu and u and k == ku and u == uu and pair[(k, u)] == {c}: rule = 'd34_unit_number'
        elif not u and k == ku and kf_c[k] == {c}: rule = 'd34_own_address'
        if not rule: continue
        if ck[c]['property_type'] not in ('Condominium', 'Townhouse', 'Unit'): rule += '_non_condo_building'  # outside D34 wording: decision
        seen.add((c, n)); st[rule] += 1
        out.append({'permit_number': n, 'source': src, 'gap_property_cid': c, 'gap_pin': pin, 'town': T[c]['town'], 'segment': T[c]['segment'], 'rule': rule,
                    'why_not_in_v11': 'v11 unit builder read only Raleigh/Cary/Wake Forest/Morrisville round-2 files; county-inspected units never considered',
                    'property_type': ck[c]['property_type'], 'permit_type': ct, 'source_pin': pin, 'also_on_property': sorted(on), 'permit_street_key': k, 'permit_unit': u, **extra})
for l in gzip.open(R2 / 'work/held-county.ndjson.gz', 'rt'):
    x = json.loads(l); consider('county_portal' if x['src'] == 'portal' else 'county_layer', x['number'], x['case_type'], x['pin'], (x['addr'] or '') + (' # ' + x['unit'] if x.get('unit') else ''), {})
for l in gzip.open(W / 'track-e/gap-v11/raleigh/work/raleigh-portal.ndjson.gz', 'rt'):
    x = json.loads(l); a = x.get('full') or x.get('disp') or ''
    consider('raleigh_portal', x['n'], x.get('type'), (x.get('pin') or '').strip(), a + (' # ' + x['unit'] if (x.get('unit') or '').strip() and x['unit'] not in a else ''), {})
with open(WK / 'd34-candidates.ndjson', 'w') as f:
    for o in out:
        if not o['rule'].endswith('_non_condo_building'): f.write(json.dumps(o) + '\n')
with open(WK / 'd34-decisions.ndjson', 'w') as f:
    for o in out:
        if o['rule'].endswith('_non_condo_building'):
            f.write(json.dumps({'item': 'D34-scope', 'gap_property_cid': o['gap_property_cid'], 'gap_pin': o['gap_pin'], 'town': o['town'], 'segment': o['segment'],
                                'permit_number': o['permit_number'], 'source': o['source'], 'note': f"permit address is this {o['property_type']} property's own unique address; permit is on another property of the same PIN (D34 wording covers condo/townhouse units only)"}) + '\n')
print(json.dumps({'rows': len(out), 'properties': len({o['gap_property_cid'] for o in out}), 'by_rule': dict(st),
                  'props_by_rule': {r: len({o['gap_property_cid'] for o in out if o['rule'] == r}) for r in st}, 'by_type': dict(C.Counter(o['property_type'] for o in {o['gap_property_cid']: o for o in out}.values())), 'by_town': dict(C.Counter(o['town'] for o in {o['gap_property_cid']: o for o in out}.values()))}, indent=1))
for o in out[:10]: print(o['gap_pin'], o['rule'], o['permit_number'], o['permit_type'], o['permit_street_key'], o['permit_unit'])
