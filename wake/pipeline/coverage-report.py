#!/usr/bin/env python3
"""Coverage report for a built permits version: per town (properties, with a permit, buildings still without one, land
categories without one, coverage of properties that should have permits, expected max) and per data source (permits).
Usage: coverage-report.py <work/full-vN> -> <dir>/coverage-report.json + markdown tables on stdout."""
import csv, json, subprocess, sys, collections as C
from pathlib import Path
TB = Path(__file__).resolve().parent.parent; TD = TB.parent / 'track-d'
W = Path(sys.argv[1]).resolve()
city = {}
with open(TB / 'src/hub-parcels/parcels.csv', newline='', encoding='utf-8-sig') as f:
    for r in csv.DictReader(f): city[r['PIN_NUM']] = r['CITY_DECODE'] or 'UNINCORPORATED'
covered = set(json.loads(l)['property_cid'] for l in open(W / 'manifest.ndjson'))
CAT = {'VacantLand': 'vacant', 'ResidentialCommonElementsAreas': 'shared', 'LandParcel': 'land'}
t = C.defaultdict(C.Counter)
for c in csv.DictReader(open(TD / 'work/county_keys.csv', newline='')):
    k = city.get(c['pin'], 'UNINCORPORATED'); d = t[k]; d['props'] += 1; cat = CAT.get(c['property_type'])
    if c['property_cid'] in covered: d['with'] += 1; d['with_bld'] += cat is None
    elif cat: d['no_' + cat] += 1
    else: d['gap_bld'] += 1
    if cat is None: d['bld'] += 1
SRC = """CASE
 WHEN source_http_request LIKE '%web.archive.org%townofcary%permit-inspections%' OR source_http_request LIKE '%townofcary%permit-inspections%' THEN 'Cary permit-inspections (archive + export)'
 WHEN source_http_request LIKE '%web.archive.org%townofcary%' THEN 'Cary permit-applications (archive)'
 WHEN source_http_request LIKE '%townofcary%' THEN 'Cary permit-applications (open data + exports)'
 WHEN source_http_request LIKE '%townofmorrisville%' THEN 'Morrisville tom_permit_data'
 WHEN source_http_request LIKE '%/Building_Permits/%' OR source_http_request LIKE '%bdfad82b15344d37beb28d7f90b6c4be%' THEN 'Raleigh building'
 WHEN source_http_request LIKE '%Permits_Other_Than_Buildings%' THEN 'Raleigh trade'
 WHEN source_http_request LIKE '%a7CWfuGP5ZnLYE7I%' THEN 'Wake County permit layer'
 WHEN source_http_request LIKE '%energovpub%' THEN 'Wake County EnerGov portal'
 WHEN source_http_request LIKE '%CO_Layer%' THEN 'Apex certificates of occupancy'
 WHEN source_http_request LIKE '%apexnc%' THEN 'Apex eSuite'
 WHEN source_http_request LIKE '%fuquay-varina%' THEN 'Fuquay-Varina eSuite'
 WHEN source_http_request LIKE '%wakeforestnc%' THEN 'Wake Forest eSuite'
 WHEN source_http_request LIKE '%smartgovcommunity%' THEN 'Garner SmartGov'
 WHEN source_http_request LIKE '%hollyspringsnc%' THEN 'Holly Springs monthly reports'
 ELSE 'other' END"""
out = subprocess.run(['duckdb', '-csv', '-noheader', '-c', f"select {SRC} s, count(*) from read_parquet('{W}/tables/property_improvement/*.parquet') group by 1 order by 2 desc"],
                     capture_output=True, text=True, check=True).stdout
src = [(l.rsplit(',', 1)[0].strip('"'), int(l.rsplit(',', 1)[1])) for l in out.strip().splitlines()]
order = sorted(t, key=lambda k: -t[k]['props']); T = C.Counter()
for k in order: T.update(t[k])
rows = []
for k in order + ['TOTAL']:
    x = T if k == 'TOTAL' else t[k]
    if k != 'TOTAL' and x['props'] < 300: continue
    noexp = x['no_vacant'] + x['no_shared'] + x['no_land']
    rows.append({'town': k, 'properties': x['props'], 'with_permit': x['with'], 'coverage_pct': round(100 * x['with'] / x['props'], 1), 'buildings_without': x['gap_bld'],
                 'vacant_without': x['no_vacant'], 'shared_without': x['no_shared'], 'land_without': x['no_land'],
                 'building_coverage_pct': round(100 * x['with_bld'] / x['bld'], 1) if x['bld'] else 0.0, 'expected_max_pct': round(100 * (x['props'] - noexp) / x['props'], 1)})
json.dump({'towns': rows, 'sources': src, 'permits_total': sum(n for _, n in src)}, open(W / 'coverage-report.json', 'w'), indent=1)
print('| Town | Properties | With a permit | Coverage | Buildings without | Vacant (none) | Shared (none) | Other land (none) | Building coverage | Expected max |')
print('|---|---|---|---|---|---|---|---|---|---|')
for r in rows:
    print(f"| {'**Total**' if r['town'] == 'TOTAL' else r['town'].title()} | {r['properties']:,} | {r['with_permit']:,} | **{r['coverage_pct']}%** | {r['buildings_without']:,} | {r['vacant_without']:,} | {r['shared_without']:,} | {r['land_without']:,} | **{r['building_coverage_pct']}%** | {r['expected_max_pct']}% |")
print(); print('| Source | Permits |'); print('|---|---|')
for s, n in src: print(f'| {s} | {n:,} |')
print(f"| **Total** | **{sum(n for _, n in src):,}** |")
