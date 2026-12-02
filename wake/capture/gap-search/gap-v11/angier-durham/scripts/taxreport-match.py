import os
"""Offline: match the archived Wake Tax 'Permit Report' Raw_Data rows (already held, gap-v9 round2 county-inspected)
to the v11 Angier/Durham gap list. Rule tested: REID printed by the source -> current PIN (r2p, Nov 2026 extract)
== target PIN, AND the source LOCATION_ADDRESS equals the target street address. No network."""
import csv, json, re, collections as C, pathlib, datetime
H = pathlib.Path(os.environ['WAKE_WORK_DIR']) / '.'
R2 = H / 'track-e/gap-v9/round2/county-inspected'
OUT = H / 'track-e/gap-v11/angier-durham'
T = {x['pin']: x for x in csv.DictReader(open(H / 'track-e/gap-v11/angier-durham-no-permit.csv'))}
r2p = {r['reid']: r['pkey'] for r in csv.DictReader(open(R2 / 'work/r2p.csv'))}
pin_reids = C.defaultdict(set)
for k, v in r2p.items(): pin_reids[v].add(k)
rec = {json.loads(l)['file'].split('/')[-1]: json.loads(l) for l in open(R2 / 'sources/wake-tax-permit-report-wayback/receipts.ndjson')}
FILES = {'November_2019': 'November_2019.xlsx', 'June_2020': 'June_2020.xlsx', 'October_2023': 'October_2023_Permit_Report.xlsx'}
def norm(a): return re.sub(r'\s+', ' ', re.sub(r',.*$', '', a or '').upper()).strip()
def xl(d):
    try: return (datetime.date(1899, 12, 30) + datetime.timedelta(days=int(float(d)))).isoformat()
    except: return None
seen = {}; st = C.Counter(); juris = C.Counter()
for m, fn in FILES.items():
    rows = list(csv.reader(open(R2 / f'sources/wake-tax-permit-report-wayback/parsed/{m}/Raw_Data.csv')))
    hdr = rows[1]
    for row in rows[2:]:
        a = dict(zip(hdr, row))
        if not (a.get('PERMIT_NUMBER') or '').strip(): continue
        reid = a['PARCEL_NUM'].strip().zfill(7); cp = r2p.get(reid)
        tgt_addr = {norm(t['address']): p for p, t in T.items()}
        addr_pin = tgt_addr.get(norm(a['LOCATION_ADDRESS']))
        if cp not in T and not addr_pin: continue
        juris[(a['PLANNING_JURISDICTION'], a['CORP_LIMIT'])] += 1
        if cp in T and norm(T[cp]['address']) == norm(a['LOCATION_ADDRESS']): basis = 'reid_in_source_and_address'
        elif cp in T: basis = 'reid_in_source_address_differs'
        else: basis = 'address_only_reid_elsewhere'
        pin = cp if cp in T else addr_pin
        key = (a['PERMIT_NUMBER'].strip(), reid, a['PERMIT_TYPE'], a['PERMIT_ISSUE_DATE'])
        r = rec[fn]
        x = {'status': 'candidate_not_built', 'town': T[pin]['town'], 'target_pin': pin, 'target_property_cid': T[pin]['property_cid'],
             'target_address': T[pin]['address'], 'target_year_built': T[pin]['year_built'], 'match_basis': basis,
             'source': 'wake_tax_permit_report_archive', 'source_role': 'secondary (Wake County Tax Administration copy of town-issued permits)',
             'issuer': 'Town of Angier' if a['CORP_LIMIT'] == 'ANG' else a['CORP_LIMIT'] or a['PLANNING_JURISDICTION'],
             'source_reid': reid, 'reid_current_pin': cp, 'source_address': a['LOCATION_ADDRESS'],
             'permit_number': a['PERMIT_NUMBER'].strip(), 'permit_type': a['PERMIT_TYPE'], 'construction_type': a['CONSTRUCTION_TYPE'],
             'issue_date': xl(a['PERMIT_ISSUE_DATE']), 'construction_cost': a['CONSTRUCTION_COST'], 'valuation_impact': a['VALUATION_IMPACT'],
             'planning_jurisdiction': a['PLANNING_JURISDICTION'], 'corp_limit': a['CORP_LIMIT'],
             'workbook_month': m, 'request': {'method': 'GET', 'url': r['url']}, 'raw_sha256': r['sha256'], 'raw_file': str(R2 / 'sources/wake-tax-permit-report-wayback' / r['file']),
             'decisions_needed': ['P17 (account number/REID printed by the source)', 'P18 (Internet Archive copy while a live workbook exists)', 'secondary-copy role for Angier (issuer portal behind CAPTCHA)']}
        if key in seen: seen[key]['workbook_month'] += ',' + m; st['dup_across_workbooks'] += 1; continue
        seen[key] = x
out = list(seen.values())
with open(OUT / 'candidates.ndjson', 'w') as f:
    for x in out: f.write(json.dumps(x) + '\n')
props = C.defaultdict(set)
for x in out: props[(x['town'], x['match_basis'])].add(x['target_pin'])
strong = C.defaultdict(set)
for x in out:
    if x['match_basis'] == 'reid_in_source_and_address': strong[x['town']].add(x['target_pin'])
stats = {'permit_rows': len(out), 'by_basis_rows': C.Counter(x['match_basis'] for x in out), 'props_by_town_basis': {f'{a}|{b}': len(v) for (a, b), v in props.items()},
         'strong_props_by_town': {k: len(v) for k, v in strong.items()}, 'by_construction_type': C.Counter(x['construction_type'] for x in out),
         'by_workbook': C.Counter(x['workbook_month'] for x in out), 'jurisdiction_codes': {f'{a}|{b}': n for (a, b), n in juris.items()},
         'issue_year': C.Counter((x['issue_date'] or '')[:4] for x in out), **st}
json.dump(stats, open(OUT / 'work/taxreport-match-stats.json', 'w'), indent=1, default=dict); print(json.dumps(stats, indent=1, default=dict))
