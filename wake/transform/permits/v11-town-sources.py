#!/usr/bin/env python3
"""v11 permits by town x source: links (property->permit), distinct properties with >=1 permit from that source.
Reads the v11 tables (work/full-v11/tables, same content as the relex rebuild) -> work/summary-v11/town-sources.json"""
import csv, json, subprocess, sys
from pathlib import Path
TB = Path(__file__).resolve().parent.parent; T = Path(sys.argv[1]) if len(sys.argv) > 1 else TB / 'work/full-v11/tables'
O = TB / 'work/summary-v11'; O.mkdir(exist_ok=True)
city = {}
with open(TB / 'src/hub-parcels/parcels.csv', newline='', encoding='utf-8-sig') as f:
    for r in csv.DictReader(f): city[r['PIN_NUM']] = r['CITY_DECODE'] or 'UNINCORPORATED'
with open(O / 'cid-town.csv', 'w', newline='') as w, open(TB.parent / 'track-d/work/county_keys.csv', newline='') as f:
    o = csv.writer(w); o.writerow(['property_cid', 'town'])
    for c in csv.DictReader(f): o.writerow([c['property_cid'], city.get(c['pin'], 'UNINCORPORATED')])
U = "json_extract_string(i.source_http_request,'$.url')"
SRC = f"""CASE
 WHEN {U} LIKE '%raleighnc-energovpub%' THEN 'Raleigh city EnerGov portal'
 WHEN {U} LIKE '%wakecountync-energovpub%' THEN 'Wake County EnerGov portal'
 WHEN {U} LIKE '%Permits_Other_Than_Buildings%' THEN 'Raleigh trade permits layer'
 WHEN {U} LIKE '%v400IkDOw1ad7Yad%Building_Permits%' THEN 'Raleigh building permits layer'
 WHEN {U} LIKE '%a7CWfuGP5ZnLYE7I%' THEN 'Wake County permits layer'
 WHEN {U} LIKE '%web.archive.org%townofcary%' THEN 'Cary open data (archived snapshots)'
 WHEN {U} LIKE '%townofcary%' THEN 'Cary open data (live + exports)'
 WHEN {U} LIKE '%townofmorrisville%' THEN 'Morrisville open data'
 WHEN {U} LIKE '%CO_Layer%' THEN 'Apex certificates of occupancy layer'
 WHEN {U} LIKE '%apexnc%' THEN 'Apex eSuite'
 WHEN {U} LIKE '%fuquay-varina%' THEN 'Fuquay-Varina eSuite'
 WHEN {U} LIKE '%wakeforestnc%' THEN 'Wake Forest eSuite'
 WHEN {U} LIKE '%smartgovcommunity%' THEN 'Garner SmartGov export'
 WHEN {U} LIKE '%esuite.hollyspringsnc%' THEN 'Holly Springs eSuite'
 WHEN {U} LIKE '%hollyspringsnc.gov%' THEN 'Holly Springs monthly permit files'
 WHEN {U} LIKE '%G5vR3cOjh6g2Ed8E%' THEN 'Durham County inspections layer'
 ELSE 'other' END"""
sql = f"""select t.town, {SRC} src, count(*) links, count(distinct r.property_cid) props
from read_parquet('{T}/property_has_property_improvement/*.parquet') r join read_parquet('{T}/property_improvement/*.parquet') i on i.cid = r.to_cid
join read_csv('{O}/cid-town.csv', all_varchar=true) t on t.property_cid = r.property_cid group by 1,2 order by 1, 3 desc"""
out = subprocess.run(['duckdb', '-json', '-c', sql], capture_output=True, text=True, check=True).stdout
rows = json.loads(out); json.dump(rows, open(O / 'town-sources.json', 'w'), indent=1)
tot = {}
for r in rows: tot[r['src']] = tot.get(r['src'], 0) + r['links']
print(json.dumps(tot, indent=1), sum(tot.values()))
