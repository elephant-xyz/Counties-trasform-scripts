#!/usr/bin/env python3
"""D34 unit-addressed links (all towns) -> v11/unit-links.ndjson and v11/unit-cache/ (county superset rows per unit).
A unit link = (unit property_cid, REID, complex PIN, permit numbers whose address names that unit). The transform copies the
matching record(s) already written on the complex PIN to the unit's own property (D34; condo rule D23 stays on hold).
Inputs (round-2 agent files): Raleigh rules c1/c2; Cary c_unit + own-street-address (D32); Wake Forest c/d on condo units
(d on non-condo = STMISC reading P22, excluded); Morrisville c / c-own.
Unit cache: parcel, address, address_has_parcel, property, property_has_parcel rows from the county superset tables
(track-a/out3/wake-county-tables), one JSON per unit; the transform rebuilds each block and checks its CID.
"""
import json, csv, subprocess, collections as C
from pathlib import Path
TB = Path(__file__).resolve().parent.parent; R2 = TB.parent / 'track-e/gap-v9/round2'; OT = TB.parent / 'track-a/out3/wake-county-tables'
OUT = TB / 'v11'; (OUT / 'unit-cache').mkdir(parents=True, exist_ok=True)
keys = {}
with open(TB.parent / 'track-d/work/county_keys.csv', newline='') as f:
    for c in csv.DictReader(f): keys[c['property_cid']] = c
links = C.defaultdict(lambda: {'numbers': set(), 'rules': set(), 'towns': set()})
def add(cid, num, rule, town):
    if cid not in keys or not num: return
    k = keys[cid]; L = links[cid]; L['numbers'].add(str(num).strip()); L['rules'].add(rule); L['towns'].add(town); L['pin'] = k['pin']; L['reid'] = k['reid']
t = C.Counter()
for l in open(R2 / 'raleigh/link-candidates.ndjson'):
    r = json.loads(l)
    if r['rule'] in ('c1', 'c2'): add(r['gap_property_cid'], r['permit_number'], 'raleigh_' + r['rule'], 'Raleigh'); t['raleigh'] += 1
for f, rule in (('cary/link-candidates-c-unit-already-attached.ndjson', 'cary_unit_number'), ('cary/not-proposed-condo-own-address.ndjson', 'cary_own_address')):
    for l in open(R2 / f):
        r = json.loads(l); add(r['property_cid'], r['permit_number'], rule, 'Cary'); t['cary'] += 1
for l in open(R2 / 'wake-forest/link-candidates.ndjson'):
    r = json.loads(l)
    if r['segment'] == 'condo_unit_on_covered_pin' and r['rule'] in ('c', 'd', 'a+d'): add(r['property_cid'], r['permit_number'], 'wakeforest_' + r['rule'], 'Wake Forest'); t['wakeforest'] += 1
for l in open(R2 / 'morrisville/link-candidates.ndjson'):
    r = json.loads(l)
    if r['rule'] in ('c', 'c-own'): add(r['property_cid'], r['number'], 'morrisville_' + r['rule'], 'Morrisville'); t['morrisville'] += 1
# unit rows from the county superset tables
cids = list(links); (OUT / 'unit-cids.csv').write_text('property_cid\n' + '\n'.join(cids) + '\n')
sql = f"""create temp table u as select * from read_csv('{OUT}/unit-cids.csv', all_varchar=true);
copy (select p.* from read_parquet('{OT}/parcel/*.parquet') p join u using(property_cid)) to '{OUT}/unit-parcel.ndjson' (format json);
copy (select x.* from read_parquet('{OT}/address_has_parcel/*.parquet') x join u using(property_cid)) to '{OUT}/unit-ahp.ndjson' (format json);
copy (select a.*, x.property_cid as unit_cid from read_parquet('{OT}/address/*.parquet') a join read_parquet('{OT}/address_has_parcel/*.parquet') x on a.cid = x.from_cid join u on u.property_cid = x.property_cid) to '{OUT}/unit-address.ndjson' (format json);
copy (select x.* from read_parquet('{OT}/property_has_parcel/*.parquet') x join u using(property_cid)) to '{OUT}/unit-php.ndjson' (format json);
copy (select pr.*, x.property_cid as unit_cid from read_parquet('{OT}/property/*.parquet') pr join read_parquet('{OT}/property_has_parcel/*.parquet') x on pr.cid = x.from_cid join u on u.property_cid = x.property_cid) to '{OUT}/unit-property.ndjson' (format json);"""
subprocess.run(['duckdb', '-c', sql], check=True)
def load(n, key): return {json.loads(l)[key]: json.loads(l) for l in open(OUT / n)}
par, ahp, adr, php, prp = load('unit-parcel.ndjson', 'property_cid'), load('unit-ahp.ndjson', 'property_cid'), load('unit-address.ndjson', 'unit_cid'), load('unit-php.ndjson', 'property_cid'), load('unit-property.ndjson', 'unit_cid')
n = 0; miss = C.Counter()
with open(OUT / 'unit-links.ndjson', 'w') as f:
    for cid, L in links.items():
        if cid not in par: miss['no_parcel_row'] += 1; continue
        if cid not in adr: miss['no_address_row'] += 1; continue
        (OUT / 'unit-cache' / f'{cid}.json').write_text(json.dumps({'parcel': par[cid], 'ahp': ahp.get(cid), 'address': adr[cid], 'php': php.get(cid), 'property': prp.get(cid)}))
        f.write(json.dumps({'unit_cid': cid, 'reid': L['reid'], 'pin': L['pin'], 'numbers': sorted(L['numbers']), 'rules': sorted(L['rules']), 'towns': sorted(L['towns'])}) + '\n'); n += 1
rep = {'candidate_rows': dict(t), 'units': n, 'by_town': dict(C.Counter(next(iter(L['towns'])) for c, L in links.items() if c in par)), 'missing': dict(miss)}
json.dump(rep, open(OUT / 'unit-links-report.json', 'w'), indent=1); print(json.dumps(rep, indent=1))
