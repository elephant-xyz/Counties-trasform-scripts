#!/usr/bin/env python3
"""City of Raleigh Building Permits added in v5 from the team member's export of the Building_Permits layer
(raleigh-xlsx/raw/Building_Permits_-1765082198332487789.xlsx, 185,261 rows; columns extracted to raleigh-xlsx/rows.json).
Only permit numbers NOT already published (the 154,964 published Raleigh building permits stay unchanged).
Dates: the export prints UTC timestamps; the published transform wrote an epoch value that is exactly UTC midnight as that
date and any other instant as its America/New_York date. Same rule here, verified against every overlapping published permit.
Linking: PIN is a current published parcel -> by PIN; no PIN or retired PIN -> strict rule (D9): address match (one property
or one condo PIN) AND smallest containing parcel polygon give the same current PIN. Output raleigh-xlsx/candidates.ndjson.
"""
import csv, json, subprocess, collections as C
from datetime import datetime, timezone
from zoneinfo import ZoneInfo
from pathlib import Path
TB = Path(__file__).resolve().parent.parent; R = TB / 'raleigh-xlsx'; TD = TB.parent / 'track-d'
NY = ZoneInfo('America/New_York')
_src = (TD / 'scripts/addrkey.py').read_text().split('\ninp, col, outp')[0]; _ns = {}; exec(compile(_src, 'addrkey.py', 'exec'), _ns); addr_key = _ns['key']


def day(s):
    if not s: return None
    s = s.strip(); d, _, t = s.partition(' ')
    if not t or t in ('00:00:00', '00:00:00.000000'): return d
    dt = datetime.fromisoformat(s).replace(tzinfo=timezone.utc)
    return dt.astimezone(NY).date().isoformat()


pub = {r[0]: (r[1] or None, r[2] or None) for r in csv.reader(open(R / 'published.csv'))}
rows = json.load(open(R / 'rows.json'))
chk = C.Counter(); bad = []
for r in rows:
    n = (r['Permit Number'] or '').strip()
    if n in pub:
        for k, i in (('Issued Date', 0), ('Applied Date', 1)):
            if pub[n][i] and r[k]:
                ok = day(r[k]) == pub[n][i]; chk[f'{k} {"same" if ok else "differs"}'] += 1
                if not ok and len(bad) < 5: bad.append((n, k, r[k], pub[n][i]))
print('date rule vs published:', dict(chk), bad)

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


new = [r for r in rows if (r['Permit Number'] or '').strip() not in pub]
dup = C.Counter((r['Permit Number'] or '').strip() for r in new)
need = [r for r in new if not ((r['PIN #'] or '').strip().zfill(10) in parcels and (r['PIN #'] or '').strip())]
with open(R / 'points.csv', 'w', newline='') as f:
    w = csv.writer(f); w.writerow(['oid', 'x', 'y'])
    for r in need:
        if r['Latitude'] and r['Longitude']: w.writerow([r['OBJECTID'], r['Longitude'], r['Latitude']])
sql = f"""load spatial; attach '{TD}/work/wake.duckdb' as d (read_only);
create temp table p as select oid, ST_Point(x::double, y::double) g from read_csv('{R}/points.csv', all_varchar=true);
copy (select oid, list(property_cid order by a)[1] property_cid from (select p.oid, q.property_cid, ST_Area(q.g) a from p join d.poly q on ST_Contains(q.g, p.g)) group by oid) to '{R}/pip.csv' (header);"""
subprocess.run(['duckdb', '-c', sql], check=True, capture_output=True, text=True)
pip = {r['oid']: cid2pin.get(r['property_cid']) for r in csv.DictReader(open(R / 'pip.csv'))}

out, t, v = [], C.Counter(), C.Counter()
for r in new:
    n = (r['Permit Number'] or '').strip(); p = (r['PIN #'] or '').strip()
    if not n: t['no_permit_number'] += 1; continue
    if dup[n] > 1: t['permit_number_on_several_rows'] += 1; continue
    if p and p.zfill(10) in parcels: pin, method = p.zfill(10), 'pin_in_source'; t['linked_by_pin'] += 1
    else:
        kind = 'retired PIN' if p else 'no PIN'
        if not (r['Latitude'] and r['Longitude']): t[f'{kind}: no point'] += 1; continue
        apin, acls = addr_match(r['Original Address 1'], (r['Original Zip'] or '')[:5] or None); ppin = pip.get(r['OBJECTID'])
        if apin and ppin and apin == ppin and apin in parcels: vv = 'agree'
        elif apin and ppin: vv = 'address_point_conflict'
        elif ppin: vv = f'point_only (address {acls})'
        elif apin: vv = 'address_only (no_polygon)'
        else: vv = f'no_match (address {acls}, no_polygon)'
        v[f'{kind}: {vv}'] += 1
        if vv != 'agree': continue
        pin, method = apin, f'{kind}; address+point agree (address {acls}, polygon smallest)'; t[f'linked {kind} by point+address'] += 1
    out.append({'number': n, 'oid': r['OBJECTID'], 'pin': pin, 'method': method, 'type_mapped': r['Permit Type Mapped'], 'workclass': r['Work Class'],
                'class_mapped': r['Permit Class Mapped'], 'status_mapped': r['Current Status Mapped'], 'applied': day(r['Applied Date']), 'issued': day(r['Issued Date']),
                'county': r['County'], 'fee': r['fee']})
with open(R / 'candidates.ndjson', 'w') as f:
    for x in out: f.write(json.dumps(x) + '\n')
rep = {'export_rows': len(rows), 'already_published': len(rows) - len(new), 'new_numbers': len(new), 'candidates': len(out), 'tally': dict(t), 'verdicts': dict(v.most_common()), 'date_check': dict(chk)}
json.dump(rep, open(R / 'raleigh-report.json', 'w'), indent=1); print(json.dumps(rep, indent=1))
