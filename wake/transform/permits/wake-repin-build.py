#!/usr/bin/env python3
"""Wake County Building Permits rows whose PIN is NOT a current (published) county parcel (retired or split since the
permit): 21,060 rows of the layer v4 already uses (src/wake-county/rows.ndjson.gz; same records as the team member's
XLSX export BuildingPermits_2497321025437574970.xlsx). v4 skipped them as pin_not_a_wake_county_parcel.
Link under the approved STRICT rule for point sources (D9): address match (one property, or one condo PIN) AND
point-in-polygon (smallest containing current parcel polygon) must give the SAME current PIN. Output:
track-b/wake-county-repin/links.json {permit_number: {pin, method}} + report.json
"""
import csv, gzip, json, subprocess, collections as C
from pathlib import Path
TB = Path(__file__).resolve().parent.parent; O = TB / 'wake-county-repin'; O.mkdir(exist_ok=True); TD = TB.parent / 'track-d'
_src = (TD / 'scripts/addrkey.py').read_text().split('\ninp, col, outp')[0]; _ns = {}; exec(compile(_src, 'addrkey.py', 'exec'), _ns); addr_key = _ns['key']
parcels = set(json.loads(l)['parcel_identifier'] for l in open(TB / 'work/published/county-tables/parcel.ndjson'))
full, loose, cid2pin = C.defaultdict(list), C.defaultdict(list), {}
with open(TD / 'work/county_keys.csv', newline='') as f:
    for c in csv.DictReader(f):
        cid2pin[c['property_cid']] = c['pin']
        if c['k_full']: e = (c['pin'], c['property_cid'], c['zip'] or None); full[c['k_full']].append(e); loose[c['k_loose']].append(e)
def addr_match(street, z):
    kf, kl, _ = addr_key(street) if street else (None, None, None)
    if not kf or kf.split()[0] == '0': return None, 'no_usable_address'
    cand = full.get(kf) or loose.get(kl)
    if not cand: return None, 'no_match'
    if z and any(e[2] == z for e in cand): cand = [e for e in cand if e[2] == z]
    pins = {p for p, _, _ in cand}; props = {pc for _, pc, _ in cand}
    if len(pins) == 1: return next(iter(pins)), ('unique' if len(props) == 1 else 'one_pin_multi_property')
    return None, 'ambiguous_multi_pin'
rows = []
for l in gzip.open(TB / 'src/wake-county/rows.ndjson.gz', 'rt'):
    a = json.loads(l)['attributes']; p = (a['PIN'] or '').strip()
    if p and p not in parcels: rows.append(a)
with open(O / 'points.csv', 'w', newline='') as f:
    w = csv.writer(f); w.writerow(['permit', 'x', 'y'])
    for a in rows:
        if a['X'] and a['Y']: w.writerow([a['PERMIT_NUMBER'].strip(), a['X'], a['Y']])
sql = f"""load spatial; attach '{TD}/work/wake.duckdb' as d (read_only);
create temp table p as select permit, ST_Point(x::double, y::double) g from read_csv('{O}/points.csv', all_varchar=true);
copy (select permit, list(property_cid order by a)[1] property_cid from (select p.permit, q.property_cid, ST_Area(q.g) a from p join d.poly q on ST_Contains(q.g, p.g)) group by permit) to '{O}/pip.csv' (header);"""
subprocess.run(['duckdb', '-c', sql], check=True, capture_output=True, text=True)
pip = {r['permit']: cid2pin.get(r['property_cid']) for r in csv.DictReader(open(O / 'pip.csv'))}
links, v = {}, C.Counter(); dup = C.Counter(a['PERMIT_NUMBER'].strip() for a in rows)
for a in rows:
    n = a['PERMIT_NUMBER'].strip(); z = (str(a.get('MAILING_POSTAL_CODE') or '')[:5]) or None
    apin, acls = addr_match(a['MAILING_ADDRESS'], z); ppin = pip.get(n)
    if dup[n] > 1: v['permit_number_on_several_rows'] += 1; continue
    if apin and ppin and apin == ppin and apin in parcels: v['agree'] += 1; links[n] = {'pin': apin, 'method': f'retired PIN; address+point agree (address {acls}, polygon smallest)', 'retired_pin': a['PIN'].strip()}
    elif apin and ppin: v['address_point_conflict'] += 1
    elif ppin: v[f'point_only (address {acls})'] += 1
    elif apin: v['address_only (no_polygon)'] += 1
    else: v[f'no_match (address {acls}, no_polygon)'] += 1
json.dump(links, open(O / 'links.json', 'w'))
rep = {'rows_pin_not_current_parcel': len(rows), 'linked': len(links), 'verdicts': dict(v.most_common()), 'distinct_retired_pins': len({a['PIN'].strip() for a in rows})}
json.dump(rep, open(O / 'report.json', 'w'), indent=1); print(json.dumps(rep, indent=1))
