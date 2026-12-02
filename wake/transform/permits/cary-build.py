#!/usr/bin/env python3
"""Town of Cary permits added in v5 from the team member's export of the Cary open-data dataset "permit-applications"
(track-b/cary/raw/permit-applications.xlsx, 88,722 rows; profiled to cary/rows.json). Writes cary/candidates.ndjson.

Only permit numbers NOT already in v4 (the published Cary source is the same dataset; its 71,787 permits stay unchanged).
Linking (same rules as the published Cary source and the approved strict rule, D9):
  - PIN present (9 digits, leading zero dropped -> restored to 10): linked when it is a published county parcel.
  - no PIN, with a point: address match (track-d addrkey, full then loose key, ZIP narrows; one property or one PIN shared
    by a condo complex) AND point-in-polygon (smallest containing published parcel polygon) must give the SAME PIN.
  - no PIN, no point: not linked.
Usage: cary-build.py
"""
import csv, json, re, subprocess, collections as C
from pathlib import Path

TB = Path(__file__).resolve().parent.parent; CY = TB / 'cary'; TD = TB.parent / 'track-d'
_src = (TD / 'scripts/addrkey.py').read_text().split('\ninp, col, outp')[0]; _ns = {}; exec(compile(_src, 'addrkey.py', 'exec'), _ns); addr_key = _ns['key']
K = '﻿Permit Number'
pub = set(open(CY / 'published-numbers.txt').read().split())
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


rows = [r for r in json.load(open(CY / 'rows.json')) if r[K] not in pub]
# point-in-polygon for no-PIN rows with a point (smallest containing polygon), in DuckDB spatial over Track D's polygons
pts = [(r[K], float(r['Longitude']), float(r['Latitude'])) for r in rows if not (r['PIN'] or '').strip() and r['Latitude'] and r['Longitude']]
with open(CY / 'nopin-points.csv', 'w', newline='') as f:
    w = csv.writer(f); w.writerow(['permit', 'x', 'y']); w.writerows(pts)
sql = f"""load spatial; attach '{TD}/work/wake.duckdb' as d (read_only);
create temp table p as select permit, ST_Point(x, y) g from read_csv('{CY}/nopin-points.csv', all_varchar=false);
copy (select permit, list(property_cid order by a)[1] property_cid, count(*) n from (
  select p.permit, q.property_cid, ST_Area(q.g) a from p join d.poly q on ST_Contains(q.g, p.g)) group by permit) to '{CY}/nopin-pip.csv' (header);"""
subprocess.run(['duckdb', '-c', sql], check=True, capture_output=True, text=True)
pip = {r['permit']: cid2pin.get(r['property_cid']) for r in csv.DictReader(open(CY / 'nopin-pip.csv'))}

out, t, verdict = [], C.Counter(), C.Counter()
for r in rows:
    n = r[K]; pin = (r['PIN'] or '').strip()
    if pin:
        if not re.fullmatch(r'\d{9,10}', pin): t['malformed_pin'] += 1; continue
        pin = pin.zfill(10)
        if pin not in parcels: t['pin_not_a_wake_parcel'] += 1; continue
        method = 'pin_in_source'; t['linked_by_pin'] += 1
    else:
        if not (r['Latitude'] and r['Longitude']): t['no_pin_no_point'] += 1; continue
        z = (r['Original Zip'] or '')[:5] or None
        apin, acls = addr_match(r['Original Address 1'], z); ppin = pip.get(n)
        if apin and ppin and apin == ppin: v = 'agree'
        elif apin and ppin: v = 'address_point_conflict'
        elif ppin: v = f'point_only (address {acls})'
        elif apin: v = 'address_only (no_polygon)'
        else: v = f'no_match (address {acls}, no_polygon)'
        verdict[v] += 1
        if v != 'agree' or apin not in parcels: t['no_pin_not_linked'] += 1; continue
        pin = apin; method = f'address+point agree (address {acls}, polygon smallest)'; t['linked_by_point_and_address'] += 1
    out.append({'number': n, 'pin': pin, 'method': method, 'row': {k.lstrip('﻿'): r[k] for k in ('Permit Type', 'Permit Type Mapped', 'Permit Class Mapped', 'Work Class Mapped', 'Status Current', 'Applied Date', 'Issue Date', 'Completed Date', K)}})
with open(CY / 'candidates.ndjson', 'w') as f:
    for x in out: f.write(json.dumps(x) + '\n')
rep = {'export_rows': 88722, 'already_published': 88722 - len(rows), 'new_numbers': len(rows), 'written_candidates': len(out), 'tally': dict(t), 'no_pin_point_verdicts': dict(verdict.most_common())}
json.dump(rep, open(CY / 'cary-report.json', 'w'), indent=1); print(json.dumps(rep, indent=1))
