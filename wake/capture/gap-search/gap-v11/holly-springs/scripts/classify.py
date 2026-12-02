#!/usr/bin/env python3
"""Final reason per gap property (all 3,168 and the 200-row sample) + candidates.ndjson.
Priority: D34 unit candidate > eSuite pending-application row > P17/P18 archived tax workbook > multi-address permit >
year/segment reason (with street-level evidence from the held sources).
Usage: python3 -I classify.py <wake-nc root>
"""
import csv, json, sys, collections as C
from pathlib import Path
ROOT = Path(sys.argv[1]); H = ROOT / 'track-e/gap-v11/holly-springs'; W = H / 'work'
diag = {json.loads(l)['property_cid']: json.loads(l) for l in open(W / 'diagnosis-all.ndjson')}
samp = [json.loads(l)['property_cid'] for l in open(W / 'sample-200.ndjson')]
d34 = C.defaultdict(list)
for l in open(W / 'd34-candidates.ndjson'): x = json.loads(l); d34[x['property_cid']].append(x)
pend, multi = C.defaultdict(list), C.defaultdict(list)
for l in open(W / 'held-unlinked-hits.ndjson'):
    x = json.loads(l)
    if x['match_class'] != 'unique': continue
    for c in x['gap_property_cids']:
        (pend if x['source'] == 'esuite_hs_pending_application' else multi if x['source'] == 'hs_monthly_multi_address' else C.defaultdict(list))[c].append(x)
p18 = C.defaultdict(list)
for l in open(H / 'decision-candidates-p17-p18.ndjson'): x = json.loads(l); p18[x['property_cid']].append(x)

def street_evidence(d):
    sy = d['street_years']; es = sorted(k for k in sy if k.startswith('esuite'))
    return {'esuite_rows_on_street': sum(v for k, v in sy.items() if k.startswith('esuite')), 'esuite_years_on_street': sorted({k.split(':')[1] for k in es}),
            'monthly_rows_on_street': sum(v for k, v in sy.items() if k.startswith('hs_')), 'county_rows_on_street': sum(v for k, v in sy.items() if k.startswith('county'))}
def reason(cid):
    d = diag[cid]; yb = int(d['year_built']) if d['year_built'].isdigit() else None
    if cid in d34: return 'A_D34_unit_named_by_permit_on_complex_pin (normal rule; D34 not yet applied to Holly Springs)'
    if cid in pend: return 'B_esuite_pending_application_row_dropped_by_harvester (approved eSuite rule; status Application Created)'
    if cid in p18: return 'C_only_in_archived_wake_tax_permit_report (needs P17+P18)'
    if cid in multi: return 'D_only_on_multi_address_encroachment_permit (needs a new reading)'
    if d['segment'] == 'condo_unit_on_covered_pin': return 'E_condo_unit_complex_wide_permits_only (P7 condo rule, on hold)'
    if d['segment'] == 'no_year': return 'F_no_year_non_residential_or_utility_parcel'
    if yb and 2021 <= yb <= 2023: return 'G_built_2021_2023_permit_issued_jul2021_dec2022 (files deleted; D25)'
    if yb and 2009 <= yb <= 2020: return 'H_built_2009_2020_new_home_permit_not_found_in_esuite'
    if yb and 2000 <= yb <= 2008: return 'I_built_2000_2008_before_esuite_sep2009_no_later_permit'
    if yb and yb < 2000: return 'J_built_before_2000_no_digital_permit_no_later_permit'
    return 'K_other'
rows = []
for cid, d in diag.items():
    r = reason(cid); rows.append({'property_cid': cid, 'pin': d['pin'], 'segment': d['segment'], 'year_built': d['year_built'], 'property_type': d['property_type'], 'reason': r,
                                  'evidence': {**street_evidence(d), 'held_rows_same_address': len(d['held_rows_same_address']), 'held_types_same_address': sorted({h['type'] or '' for h in d['held_rows_same_address']})[:6],
                                               'd34_permits': [x['permit_number'] for x in d34.get(cid, [])], 'pending_applications': [x['permit_number'] for x in pend.get(cid, [])],
                                               'p18_permits': [x['permit_number'] + ' ' + x['construction_type'] + ' ' + x['issue_year'] for x in p18.get(cid, [])], 'multi_address_permits': [x['permit_number'] for x in multi.get(cid, [])]}})
by = {r['property_cid']: r for r in rows}
with open(W / 'reasons-all.ndjson', 'w') as f:
    for r in rows: f.write(json.dumps(r) + '\n')
with open(W / 'reasons-sample-200.ndjson', 'w') as f:
    for c in samp: f.write(json.dumps(by[c]) + '\n')
# candidates.ndjson: normal-rule candidates only (A and B)
gap = {g['property_cid']: g for g in csv.DictReader(open(ROOT / 'track-e/gap-v11/holly-springs-no-permit.csv'))}
with open(H / 'candidates.ndjson', 'w') as f:
    for cid, xs in d34.items():
        for x in xs: f.write(json.dumps({'tier': 'A', 'rule': 'D34 unit-addressed (approved 2026-11-29, all towns)', 'basis': x['basis'], 'property_cid': cid, 'pin': x['pin'], 'segment': gap[cid]['segment'],
                                         'unit_address': x['unit_address'], 'permit_number': x['permit_number'], 'request_identifier': x['request_identifier'], 'source': x['source'], 'source_url': x['source_url'],
                                         'source_addresses': x['source_addresses'], 'complex_property_cid_in_v11': x['complex_property_cid_in_v11'], 'improvement_type_in_v11': x['improvement_type'],
                                         'flag_unit_tag_in_county_address': bool((x['unit_address'].split(',')[0].split()[-1:] or [''])[0] not in ('LOOP', 'DR', 'ST', 'RD', 'CT', 'WAY', 'LN', 'PL', 'AVE', 'CIR', 'TRL', 'PKWY', 'BLVD'))}) + '\n')
    for cid, xs in pend.items():
        for x in xs: f.write(json.dumps({'tier': 'B', 'rule': 'eSuite address-only (D24); row recovered from the saved search page (as D29)', 'property_cid': cid, 'pin': x['pin'], 'segment': gap[cid]['segment'],
                                         'year_built': gap[cid]['year_built'], 'permit_number': x['permit_number'], 'request_identifier': x['request_identifier'], 'type': x['type'], 'status_in_source': x['status'],
                                         'address': x['address'], 'saved_page': x['saved_page'], 'request_url': 'https://esuite.hollyspringsnc.us/eSuite.Permits/AdvancedSearchPage/AdvancedSearch.aspx',
                                         'caveat': 'application created online in eSuite, never processed there (the permit, if issued, was issued in CityView); no issue date'}) + '\n')
tot = C.Counter((r['segment'], r['reason'][:1]) for r in rows); st = C.Counter((by[c]['segment'], by[c]['reason']) for c in samp)
print(json.dumps({'all_by_reason': C.Counter(r['reason'] for r in rows), 'all_seg_reason': {f'{a}|{b}': v for (a, b), v in sorted(tot.items())},
                  'sample_seg_reason': {f'{a}|{b}': v for (a, b), v in sorted(st.items())}, 'candidates_A_units': len(d34), 'candidates_A_permits': sum(len(v) for v in d34.values()),
                  'candidates_B_props': len(pend), 'candidates_B_rows': sum(len(v) for v in pend.values()), 'A_or_B_props': len(set(d34) | set(pend))}, indent=1))
