#!/usr/bin/env python3
"""Decision-only candidates (P17 account number in source + P18 archived Wake Tax "Permit Report"): Holly Springs gap
properties whose REID (PARCEL_NUM) appears in an archived Raw_Data tab. Not normal-rule links; NOT for the build unless the
user approves P17/P18. Flags whether the workbook address agrees with the property's own address (address rule key).
Usage: python3 -I p18-candidates.py <wake-nc root>
"""
import csv, json, re, sys, collections as C
from pathlib import Path
ROOT = Path(sys.argv[1]); TE = ROOT / 'track-e'; W = TE / 'gap-v11/holly-springs/work'
_src = (ROOT / 'track-d/scripts/addrkey.py').read_text().split('\ninp, col, outp')[0]; _ns = {}; exec(compile(_src, 'addrkey.py', 'exec'), _ns); addr_key = _ns['key']
def nz(k): return ' '.join([k.split()[0].lstrip('0') or '0'] + k.split()[1:]) if k else k
keys = {}
with open(ROOT / 'track-d/work/county_keys.csv', newline='') as f:
    for c in csv.DictReader(f): keys[c['property_cid']] = c
gap = list(csv.DictReader(open(TE / 'gap-v11/holly-springs-no-permit.csv')))
# county_keys.reid is the PIN for most rows (fallback); map REID -> PIN through the 2019/2023 rolls, then PIN -> gap property.
# A PIN shared by several properties (condo complex) is resolved only when county_keys carries that REID for one unit.
gpin = C.defaultdict(list)
for g in gap: gpin[g['pin']].append(g)
npin = C.Counter(c['pin'] for c in keys.values())
r2p = C.defaultdict(set)
for r in csv.DictReader(open(TE / 'gap-v9/round2/county-inspected/work/roll-pins.csv')): r2p[r['reid']].add(r['pin'])
class ByReid(dict):
    def get(self, reid, default=None):
        res = [g for g in gap if keys[g['property_cid']]['reid'] == reid]
        if res: return res
        for p in r2p.get(reid, ()):
            if p in gpin and npin[p] == 1: res += gpin[p]
        return res
byreid = ByReid()
TP = TE / 'gap-v9/round2/county-inspected/sources/wake-tax-permit-report-wayback'
rec = {json.loads(l)['file']: json.loads(l) for l in open(TP / 'receipts.ndjson')}
WB = {'October_2023': 'raw/October_2023_Permit_Report.xlsx', 'June_2020': 'raw/June_2020.xlsx', 'November_2019': 'raw/November_2019.xlsx'}
out = []
for d, rawf in WB.items():
    rr = list(csv.reader(open(TP / f'parsed/{d}/Raw_Data.csv'))); h = rr[1]; I = {x: i for i, x in enumerate(h)}
    for r in rr[2:]:
        if len(r) < len(h) - 2: continue
        for g in byreid.get(r[I['PARCEL_NUM']], []):
            k = keys[g['property_cid']]; kf, kl, u = addr_key(r[I['LOCATION_ADDRESS']])
            agree = bool(kf) and (nz(kf) == nz(k['k_full']) or nz(kl) == nz(k['k_loose']))
            out.append({'decision': 'P17+P18', 'property_cid': g['property_cid'], 'pin': g['pin'], 'reid': r[I['PARCEL_NUM']], 'segment': g['segment'], 'year_built': g['year_built'],
                        'permit_number': r[I['PERMIT_NUMBER']], 'permit_type': r[I['PERMIT_TYPE']], 'construction_type': r[I['CONSTRUCTION_TYPE']],
                        'issue_date_excel_serial': r[I['PERMIT_ISSUE_DATE']], 'issue_year': r[I['Year']], 'issue_month': r[I['Issue Month']], 'corp_limit': r[I['CORP_LIMIT']],
                        'workbook_address': r[I['LOCATION_ADDRESS']], 'property_address': k['ua'], 'address_agrees': agree,
                        'archive_url': rec.get(rawf, {}).get('url'), 'archive_sha256': rec.get(rawf, {}).get('sha256')})
with open(W.parent / 'decision-candidates-p17-p18.ndjson', 'w') as f:
    for x in out: f.write(json.dumps(x) + '\n')
props = {x['property_cid'] for x in out}; agree = {x['property_cid'] for x in out if x['address_agrees']}
print(json.dumps({'rows': len(out), 'properties': len(props), 'properties_address_agrees': len(agree),
                  'by_segment': C.Counter(next(x['segment'] for x in out if x['property_cid'] == p) for p in props),
                  'by_segment_address_agrees': C.Counter(next(x['segment'] for x in out if x['property_cid'] == p) for p in agree),
                  'by_construction_type': C.Counter(x['construction_type'] for x in out), 'by_issue_year': C.Counter(x['issue_year'] for x in out),
                  'year_built_of_props': C.Counter(next(x['year_built'] for x in out if x['property_cid'] == p) for p in props)}, indent=1, default=dict))
