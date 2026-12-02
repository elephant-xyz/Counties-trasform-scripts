#!/usr/bin/env python3
"""D34 (unit-addressed rule, all towns) for Holly Springs: a permit already written in v11 on a complex PIN whose own source
address names one gap condo/townhouse unit -> candidate link to that unit (permit stays on the complex). Candidates only.
 (a) unit number in the source address = the unit's unit, same street address;  (b) the source address (no unit) equals the
 unit's own street address and names exactly that one property (address rule class 'unique').
Usage: python3 -I d34-candidates.py <wake-nc root>
"""
import csv, json, re, sys, gzip, collections as C
from pathlib import Path
ROOT = Path(sys.argv[1]); TB = ROOT / 'track-b'; TE = ROOT / 'track-e'; OUT = TE / 'gap-v11/holly-springs'; W = OUT / 'work'
_src = (ROOT / 'track-d/scripts/addrkey.py').read_text().split('\ninp, col, outp')[0]; _ns = {}; exec(compile(_src, 'addrkey.py', 'exec'), _ns); addr_key = _ns['key']
sys.path.insert(0, str(OUT / 'scripts'))
def strip_city(a):
    a = ' '.join((a or '').upper().split()); z = None
    m = re.search(r',?\s*NC\s+(\d{5})(-?\d{4})?$', a)
    if m: z = m.group(1); a = a[:m.start()]
    a = re.sub(r'\s+\d{5}(\d{4})?$', '', a).rstrip(', ')
    a = re.sub(r',?\s*(HOLLY SPRINGS|FUQUAY[ -]VARINA|APEX|NEW HILL|WILLOW SPRINGS?|RALEIGH|CARY)$', '', a)
    return a.rstrip(', '), z
def nz(k): return ' '.join([k.split()[0].lstrip('0')] + k.split()[1:]) if k else k
full, loose, keys = C.defaultdict(list), C.defaultdict(list), {}
with open(ROOT / 'track-d/work/county_keys.csv', newline='') as f:
    for c in csv.DictReader(f):
        keys[c['property_cid']] = c
        if c['k_full']: e = (c['pin'], c['property_cid'], c['zip'] or None); full[nz(c['k_full'])].append(e); loose[nz(c['k_loose'])].append(e)
gap = {g['property_cid']: g for g in csv.DictReader(open(TE / 'gap-v11/holly-springs-no-permit.csv')) if g['segment'] == 'condo_unit_on_covered_pin'}
units_by_pin = C.defaultdict(list)
for cid, g in gap.items(): units_by_pin[g['pin']].append(cid)
v11 = list(csv.DictReader(open(W / 'v11-permits-on-gap-pins.csv')))

# source rows by identifier
es = C.defaultdict(list)
for l in open(TE / 'gap-v9/holly-springs/esuite/harvest/rows.ndjson'):
    r = json.loads(l); es[f"{r.get('number')}|{r.get('detail_id')}"].append(r['address']); es[r.get('number')].append(r['address'])
mo = C.defaultdict(list)  # (number, file_id) -> locations
for p in (TB / 'src/holly-springs/rows.ndjson', TB / 'src/holly-springs/solar-rows.ndjson', TB / 'holly-springs/parsed/rows.ndjson', TB / 'holly-springs-v9/parsed/rows.ndjson'):
    for l in open(p):
        r = json.loads(l); row = r['row']; mo[(str(row.get('Permit Number') or ''), str(r.get('file_id')))].append(str(row.get('Location') or ''))
co = C.defaultdict(list)
with gzip.open(TE / 'gap-v9/round2/county-inspected/work/held-county.ndjson.gz', 'rt') as f:
    for l in f:
        r = json.loads(l)
        if r.get('pin') in units_by_pin: co[str(r['number'])].append(((r.get('addr') or '') + (f" UNIT {r['unit']}" if r.get('unit') else ''), r.get('zip')))

out, tally = [], C.Counter()
for p in v11:
    pin, rid, url = p['pin'], p['request_identifier'], p['url'] or ''
    if 'esuite.hollyspringsnc.us' in url: addrs = [(a, None) for a in es.get(rid) or es.get(p['permit_number'], [])]; src = 'esuite_hs'
    elif 'hollyspringsnc.gov/DocumentCenter' in url:
        fid = url.rstrip('/').split('/View/')[1].split('/')[0]; addrs = [(a, None) for a in mo.get((p['permit_number'], fid), [])]; src = 'hs_monthly'
    else: addrs = co.get(p['permit_number'], []); src = 'county'
    addrs = sorted(set(addrs))
    if not addrs: tally['no_source_row_found'] += 1; continue
    named = set(); how = None
    for a, z0 in addrs:
        street, z = strip_city(a); z = z or z0
        kf, kl, unit = addr_key(street) if street else (None, None, None)
        if not kf: continue
        kf, kl = nz(kf), nz(kl)
        for ucid in units_by_pin[pin]:
            k = keys[ucid]; ukf = nz(k['k_full']); uunit = (k['unit'] or '').replace(' ', '')
            if unit and uunit and unit.replace(' ', '').lstrip('0') == uunit.lstrip('0') and kf == ukf: named.add(ucid); how = 'a_unit_number'
        if not unit:
            cand = full.get(kf) or loose.get(kl) or []
            if z and any(e[2] == z for e in cand): cand = [e for e in cand if e[2] == z]
            props = {e[1] for e in cand}
            if len(props) == 1 and next(iter(props)) in units_by_pin[pin]: named.add(next(iter(props))); how = 'b_own_street_address'
    if len(named) != 1: tally['names_no_gap_unit' if not named else 'names_several_units'] += 1; continue
    ucid = next(iter(named)); g = gap[ucid]
    out.append({'rule': 'D34', 'basis': how, 'property_cid': ucid, 'pin': pin, 'unit_address': keys[ucid]['ua'], 'property_type': g['property_type'],
                'permit_number': p['permit_number'], 'request_identifier': rid, 'improvement_type': p['improvement_type'] or None, 'permit_issue_date': p['permit_issue_date'] or None,
                'source': src, 'source_url': url, 'source_addresses': [a for a, _ in addrs], 'complex_property_cid_in_v11': p['property_cid']})
    tally['candidate_' + how] += 1
with open(W / 'd34-candidates.ndjson', 'w') as f:
    for x in out: f.write(json.dumps(x) + '\n')
print(json.dumps({'v11_permits_on_complex_pins': len(v11), **tally, 'units': len({x['property_cid'] for x in out}), 'units_by_basis': dict(C.Counter(x['basis'] for x in {x['property_cid']: x for x in out}.values())),
                  'units_by_type': dict(C.Counter(gap[c]['property_type'] for c in {x['property_cid'] for x in out}))}, indent=1))
