#!/usr/bin/env python3
"""Fort Worth and Arlington permit rows -> source/joined.ndjson.gz, each with the TAD account it joins
to and how (decision 2026-11-16). No permit content is changed; owner / business names are not copied.

  Fort Worth (source/fortworth/rows.ndjson.gz): ADDRESS ONLY. Addr_No + Direction + Street_Name +
    Street_Suffix (+ Zip_Code; without ZIP when the permit has none or no account has that ZIP) equal
    to exactly one TAD situs key -> join_method 'address'. A match whose account situs city is not
    FORT WORTH is rejected (reason account_not_in_fort_worth; 'TARRANT COUNTY' = unincorporated / ETJ).
  Arlington (source/arlington/rows.ndjson.gz): FOLDERNAME address naming exactly one account ->
    'address'; else the layer's point inside exactly one TAD parcel polygon -> 'point' (measured
    1.46% neighbouring-lot disagreement); points in no parcel or several are rejected.
Writes source/joined.summary.json with per-source counts.
"""
import gzip, json, sys, collections
import os
ROOT = os.environ.get('REPAIR_JOB_ROOT', os.getcwd())  # checkout root; was a fixed machine path
sys.path.insert(0, f'{ROOT}/repair/permits/address-join')
from addr import key, split_line
from geo import ParcelIndex

idx = collections.defaultdict(set); nz = collections.defaultdict(set); city = {}; pi = ParcelIndex()
for l in gzip.open(f'{ROOT}/repair/tarrant-tx/source/full/rows.ndjson.gz', 'rt'):
    r = json.loads(l); acc = r['account']; f = (r.get('situs') or {}).get('fields') or {}
    st = ' '.join(x for x in (f.get('situs_street_prefx'), f.get('situs_street'), f.get('situs_street_suffix')) if x and x.strip())
    k = key(f.get('situs_num'), st, f.get('situs_zip') or '')
    if k: idx[k].add(acc); nz[k.rsplit('|', 1)[0]].add(acc)
    city[acc] = (f.get('situs_city') or '').strip().upper()
    for g in r.get('geometries') or []:
        if g.get('rings'): pi.add(acc, g['rings'])

def by_address(n, st, z):
    h = idx.get(key(n, st, z or ''), set()) if n else set()
    if n and not h: h = nz.get(key(n, st), set())
    return h

counts = {'fortworth': collections.Counter(), 'arlington': collections.Counter()}
DROP_FW = ('Owner_Full_Name',); DROP_AR = ('NameofBusiness',)
with gzip.open(f'{ROOT}/repair/tarrant-tx-permits/source/joined.ndjson.gz', 'wt') as w:
    for l in gzip.open(f'{ROOT}/repair/tarrant-tx-permits/source/fortworth/rows.ndjson.gz', 'rt'):
        r = json.loads(l); a = r['attributes']; c = counts['fortworth']
        row = {'source': 'fortworth', 'request_url': r['request_url'], 'attributes': {k: v for k, v in a.items() if k not in DROP_FW}}
        st = ' '.join(x for x in (a.get('Direction'), a.get('Street_Name'), a.get('Street_Suffix')) if x and str(x).strip())
        n = a.get('Addr_No')
        h = by_address(str(n), st, a.get('Zip_Code')) if n and st else set()
        if not (n and st): row['unjoined_reason'] = 'no_address'
        elif not h: row['unjoined_reason'] = 'no_account_at_address'
        elif len(h) > 1: row['unjoined_reason'] = 'several_accounts_at_address'
        elif city[next(iter(h))] != 'FORT WORTH': row['unjoined_reason'] = 'account_not_in_fort_worth'
        else: row.update(account=next(iter(h)), join_method='address')
        c[row.get('join_method') or row['unjoined_reason']] += 1
        w.write(json.dumps(row) + '\n')
    for l in gzip.open(f'{ROOT}/repair/tarrant-tx-permits/source/arlington/rows.ndjson.gz', 'rt'):
        r = json.loads(l); a = r['attributes']; c = counts['arlington']
        row = {'source': 'arlington', 'request_url': r['request_url'], 'attributes': {k: v for k, v in a.items() if k not in DROP_AR}}
        n, st, _ = split_line(a.get('FOLDERNAME'))
        ha = by_address(n, st, None)
        if len(ha) == 1: row.update(account=next(iter(ha)), join_method='address')
        else:
            g = r.get('geometry') or {}
            hp = pi.contains(g['x'], g['y']) if g.get('x') is not None else set()
            if len(hp) == 1: row.update(account=next(iter(hp)), join_method='point')
            else: row['unjoined_reason'] = ('address_names_several_accounts_and_' if ha else 'no_unique_address_and_') + ('no_point' if g.get('x') is None else 'point_in_no_parcel' if not hp else 'point_in_several_parcels')
        c[row.get('join_method') or row['unjoined_reason']] += 1
        w.write(json.dumps(row) + '\n')
summary = {k: dict(v) for k, v in counts.items()}
summary['point_only_error_estimate'] = 'Arlington: 1.46% neighbouring-lot disagreement where address and point both named one account (address-join.json)'
json.dump(summary, open(f'{ROOT}/repair/tarrant-tx-permits/source/joined.summary.json', 'w'), indent=1)
print(json.dumps(summary))
