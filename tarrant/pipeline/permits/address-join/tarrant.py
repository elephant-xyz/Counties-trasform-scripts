#!/usr/bin/env python3
"""Measure joins of Fort Worth and Arlington permits to Tarrant Appraisal District accounts (the
County group's id). No conversion.

TAD side (repair/tarrant-tx/source/full/rows.ndjson.gz): situs_num + situs_street_prefx +
situs_street + situs_street_suffix (+ situs_zip) from the TAD appraisal export, city from
situs_city; parcel polygons from the TAD parcel layer (geometries) for point-in-parcel.
  Fort Worth layer: Addr_No + Direction + Street_Name + Street_Suffix (+ Zip_Code). No usable point
    (Location_1 on 1.4% of rows) -> address only.
  Arlington layer: FOLDERNAME address + the layer's point geometry (WGS84) -> address and point,
    cross-checked like San Antonio.
A permit is joined only when its key names exactly one account. False-match checks: the account's
situs city must be the permit's city; Arlington: point vs address agreement.
Writes repair/tarrant-tx-permits/address-join.json.
"""
import gzip, json, sys, collections, random
import os
sys.path.insert(0, __file__.rsplit('/', 1)[0])
from addr import key, split_line, zip5
from geo import ParcelIndex

ROOT = os.environ.get('REPAIR_JOB_ROOT', os.getcwd())  # checkout root; was a fixed machine path
idx = collections.defaultdict(set); nz = collections.defaultdict(set); city = {}; pi = ParcelIndex(); n_acc = 0
for l in gzip.open(f'{ROOT}/repair/tarrant-tx/source/full/rows.ndjson.gz', 'rt'):
    r = json.loads(l); acc = r['account']; n_acc += 1
    f = (r.get('situs') or {}).get('fields') or {}
    street = ' '.join(x for x in (f.get('situs_street_prefx'), f.get('situs_street'), f.get('situs_street_suffix')) if x and x.strip())
    k = key(f.get('situs_num'), street, f.get('situs_zip') or '')
    if k: idx[k].add(acc); nz[k.rsplit('|', 1)[0]].add(acc)
    city[acc] = (f.get('situs_city') or '').strip().upper()
    for g in r.get('geometries') or []:
        rings = g.get('rings') or (g.get('geometry') or {}).get('rings')
        if rings: pi.add(acc, rings)

def by_address(n, st, z):
    h = idx.get(key(n, st, z or ''), set()) if n else set()
    if n and not h: h = nz.get(key(n, st), set())
    return h

out = {'tad_accounts': n_acc, 'tad_address_keys': len(idx)}
# Fort Worth
c = collections.Counter(); cities = collections.Counter(); samples = []
for l in gzip.open(f'{ROOT}/repair/tarrant-tx-permits/source/fortworth/rows.ndjson.gz', 'rt'):
    a = json.loads(l)['attributes']; c['permits'] += 1
    st = ' '.join(x for x in (a.get('Direction'), a.get('Street_Name'), a.get('Street_Suffix')) if x and str(x).strip())
    n = a.get('Addr_No')
    if not n or not st: c['no_address'] += 1; continue
    h = by_address(str(n), st, a.get('Zip_Code'))
    if not h: c['no_account_at_address'] += 1; continue
    if len(h) > 1: c['several_accounts_at_address'] += 1; continue
    c['unique'] += 1; ci = city[next(iter(h))]; cities[ci] += 1
    if len(samples) < 3000: samples.append({'permit': a.get('Permit_No'), 'address': f"{n} {st}", 'zip': a.get('Zip_Code'), 'account': next(iter(h)), 'account_city': ci})
out['fort_worth'] = {'result': dict(c), 'unique_pct': round(100 * c['unique'] / c['permits'], 2), 'unique_by_account_city': dict(cities.most_common(10)),
                     'city_false_match_upper_bound_pct': round(100 * (c['unique'] - cities['FORT WORTH']) / max(1, c['unique']), 3)}
random.seed(20261116); out['fort_worth']['random_unique_matches_for_review'] = random.sample(samples, 25)
# Arlington
c = collections.Counter(); both = collections.Counter(); cities = collections.Counter(); ex = []
for l in gzip.open(f'{ROOT}/repair/tarrant-tx-permits/source/arlington/rows.ndjson.gz', 'rt'):
    r = json.loads(l); a = r['attributes']; c['permits'] += 1
    n, st, _ = split_line(a.get('FOLDERNAME'))
    ha = by_address(n, st, None)
    g = r.get('geometry') or {}
    hp = pi.contains(g['x'], g['y']) if g.get('x') else set()
    c['address_' + ('one' if len(ha) == 1 else 'several' if ha else 'none')] += 1
    c['point_' + ('one' if len(hp) == 1 else 'several' if hp else 'none' if g.get('x') else 'no_point')] += 1
    if len(ha) == 1 or len(hp) == 1: c['either_one'] += 1
    if len(ha) == 1: cities[city[next(iter(ha))]] += 1
    if len(ha) == 1 and len(hp) == 1:
        same = ha == hp; both['same' if same else 'different'] += 1
        if not same and len(ex) < 20: ex.append({'address': a.get('FOLDERNAME'), 'address_account': next(iter(ha)), 'point_account': next(iter(hp))})
out['arlington'] = {'result': dict(c), 'address_one_pct': round(100 * c['address_one'] / c['permits'], 2), 'point_one_pct': round(100 * c['point_one'] / c['permits'], 2),
                    'either_one_pct': round(100 * c['either_one'] / c['permits'], 2), 'both_one': dict(both),
                    'point_vs_address_disagreement_pct': round(100 * both['different'] / max(1, sum(both.values())), 2), 'address_match_account_city': dict(cities.most_common(6)), 'disagreement_examples': ex}
json.dump(out, open(f'{ROOT}/repair/tarrant-tx-permits/address-join.json', 'w'), indent=1)
print(json.dumps({'fort_worth': {k: v for k, v in out['fort_worth'].items() if k != 'random_unique_matches_for_review'}, 'arlington': {k: v for k, v in out['arlington'].items() if k != 'disagreement_examples'}}))
