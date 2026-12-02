#!/usr/bin/env python3
import os
"""One primary reason per Garner gap property (first match wins), the 50-per-segment sample with a per-source check,
and candidates.ndjson (normal-rule candidates only). Report-only, local files only."""
import csv, json, random, collections as C
from pathlib import Path
W = Path(os.environ['WAKE_WORK_DIR']); OUT = W / 'track-e/gap-v11/garner'; R2 = W / 'track-e/gap-v9/round2/garner'
PR = W / 'track-e/gap-v9/round2/county-inspected/sources/wake-tax-permit-report-wayback/parsed'
tr = [json.loads(l) for l in open(OUT / 'work/trace.ndjson')]
reid = {r['property_cid']: r['reid'].lstrip('0') for r in csv.DictReader(open(W / 'track-e/gap-v11/garner-no-permit.csv'))}
d34 = C.defaultdict(list)
for l in open(OUT / 'work/d34-candidates.ndjson'):
    x = json.loads(l); d34[x['property_cid']].append(x)
r2 = C.defaultdict(list)
for l in open(R2 / 'link-candidates.ndjson'):
    x = json.loads(l)
    for pc in x['target_property_cids']: r2[pc].append(x)
ws = {json.loads(l)['pin']: json.loads(l) for l in open(R2 / 'wellseptic-target-hits.ndjson')}
# archived Wake Tax Permit Report rows by REID (P17/P18: decision items, never used as a normal-rule link)
rep = C.defaultdict(list)
for f in sorted(PR.glob('*/Raw_Data.csv')):
    rd = csv.reader(open(f, encoding='utf-8', errors='replace')); next(rd); h = next(rd)
    for row in rd:
        d = dict(zip(h, row)); rep[d['PARCEL_NUM'].lstrip('0')].append((f.parent.name, d['PERMIT_NUMBER'].lstrip('0'), d['PERMIT_TYPE'], d['LOCATION_ADDRESS']))
NONPI = ('case_type_not_a_property_improvement', 'application_not_submitted')
SKIPTYPE = ('sampling', 'sample', 'food', 'institution', 'lodging', 'pool operation')

def band(t):
    y = t['year_built']
    if not y: return 'no_year'
    y = int(y); return '<1980' if y < 1980 else '1980-89' if y < 1990 else '1990-99' if y < 2000 else '2000-04' if y < 2005 else '2005+'

def reason(t):
    pc = t['property_cid']; hs = t['hits']; seg = t['segment']
    if pc in d34 and any(x['rule'].startswith('D34') for x in d34[pc]): return 'A1_candidate_D34_unit_addressed'
    w = ws.get(t['pin'])
    if w and w['layer'] == 'wells' and w.get('permit_number'): return 'A2_candidate_well_permit_PIN_in_source(P5)'
    if pc in r2:
        return 'B1_round2_normalised_address_link_pending_P4_half_address' if all('N8_half_address' in (x.get('normalisations') or []) for x in r2[pc]) else 'B1_round2_normalised_address_link_pending_P3'
    if w and w['layer'] == 'septic' and w.get('permit_number') and seg != 'condo_unit_on_covered_pin': return 'B2_septic_permit_only_lexicon_gap(P6)'
    gh = [h for h in hs if h['src'] == 'garner_smartgov']
    own_pin = [h for h in hs if h['by'] == 'pin' or (h.get('src_pin') == t['pin'])]
    if seg == 'condo_unit_on_covered_pin':
        if any(h.get('fate', '').startswith('written:' + t['pin']) for h in gh) or own_pin: return 'C1_condo_only_complex_wide_or_other_unit_permits(P7)'
        return 'C2_condo_unit_no_record_naming_it_complex_has_permits(P7)'
    fates = {h['fate'].split(':')[0] + ':' + h['fate'].split(':')[1] for h in gh if h.get('fate')}
    if any('ambiguous_multi_pin' in h.get('fate', '') for h in gh): return 'D1_address_in_held_Garner_case_but_matches_several_PINs_no_ZIP(P9)'
    if any(h.get('fate', '').startswith('written:') for h in gh): return 'D2_held_Garner_case_correctly_on_other_direction_parcel'
    if gh and all(any(k in h.get('fate', '') for k in NONPI) for h in gh): return 'D3_only_non_permit_or_unsubmitted_Garner_cases'
    if gh: return 'D4_held_Garner_case_address_variant_no_match(P-B/P9)'
    if own_pin and all(any(k in (h.get('case_type') or '').lower() for k in SKIPTYPE) for h in own_pin): return 'D5_only_well_sampling_or_health_records_on_PIN'
    if hs and all(h.get('src_pin') and h['src_pin'] != t['pin'] for h in hs if h['by'] == 'address'): return 'E1_no_record_for_this_parcel(same_number_and_street_name_only_elsewhere)'
    if hs: return 'E2_no_record_for_this_parcel(namesake_rows_without_PIN_elsewhere)'
    return 'E0_no_record_in_any_held_source'

rows = []; cnt = C.Counter(); bys = C.defaultdict(C.Counter); byb = C.defaultdict(C.Counter)
for t in tr:
    rs = reason(t); t['reason'] = rs; t['band'] = band(t); cnt[rs] += 1; bys[rs][t['segment']] += 1
    if rs.startswith('E'): byb[t['segment']][t['band']] += 1
    rows.append(t)
json.dump(dict(reasons=cnt, by_segment={k: dict(v) for k, v in bys.items()}, no_record_by_band={k: dict(v) for k, v in byb.items()},
               permit_report_reid_hits={pc: rep[reid[pc]] for pc in reid if reid[pc] in rep}), open(OUT / 'work/classify-summary.json', 'w'), indent=1)
for k, v in sorted(cnt.items()): print(f'{v:5d} {k} {dict(bys[k])}')
print('no-record by band', {k: dict(v) for k, v in byb.items()})
# sample 50 per segment (all of no_year), fixed seed
random.seed(20261129); S = []
for seg in ('built_before_2000', 'built_2000_plus', 'condo_unit_on_covered_pin', 'no_year'):
    pool = [t for t in rows if t['segment'] == seg]; S += random.sample(pool, min(50, len(pool)))
SRC = ('garner_smartgov', 'wake_county_layer', 'county_portal', 'raleigh_portal', 'raleigh_trade')
with open(OUT / 'sample-150.csv', 'w', newline='') as f:
    w = csv.writer(f); w.writerow(['segment', 'pin', 'year_built', 'property_type', 'band', 'reason'] + [f'{s}_hits(pin/addr_this_parcel/addr_elsewhere)' for s in SRC] + ['wellseptic', 'round2_candidate', 'd34_candidate', 'archived_permit_report_reid', 'other_props_on_pin_covered'])
    for t in S:
        def cell(s):
            hs = [h for h in t['hits'] if h['src'] == s]
            return f"{sum(h['by']=='pin' for h in hs)}/{sum(h['by']=='address' and (not h.get('src_pin') or h.get('src_pin')==t['pin']) for h in hs)}/{sum(bool(h['by']=='address' and h.get('src_pin') and h['src_pin']!=t['pin']) for h in hs)}"
        w.writerow([t['segment'], t['pin'], t['year_built'], t['property_type'], t['band'], t['reason']] + [cell(s) for s in SRC] +
                   [ws.get(t['pin'], {}).get('permit_number') or ('point_no_number' if t['pin'] in ws else ''), len(r2.get(t['property_cid'], [])), len(d34.get(t['property_cid'], [])),
                    len(rep.get(reid[t['property_cid']], [])), t['pin_has_other_covered_property']])
sc = C.Counter((t['segment'], t['reason']) for t in S)
for k, v in sorted(sc.items()): print('sample', v, k)
# candidates (normal rules only): D34 unit links, the P5 well (PIN in source). P3/P4 already filed in round 2 -> referenced, not repeated.
with open(OUT / 'candidates.ndjson', 'w') as f:
    for pc, xs in d34.items():
        for x in xs:
            x = dict(x); x['candidate_type'] = 'D34_unit_addressed' if x['rule'].startswith('D34') else 'D34_flagged_not_proposed'
            x['rule_basis'] = 'D34 (2026-11-29): permit already on the complex PIN in v11 whose printed address names this unit; add a link, keep the complex link'
            x['corroborated_by_archived_permit_report_reid'] = any(p[1] == x['permit_number'] for p in rep.get(reid[pc], []))
            f.write(json.dumps(x) + '\n')
    for pin, w in ws.items():
        if w['layer'] == 'wells' and w.get('permit_number'):
            for t in rows:
                if t['pin'] == pin:
                    f.write(json.dumps(dict(candidate_type='well_permit_PIN_in_source', rule_basis='rule (a) PIN in source: current Garner gap PIN; same treatment as the 18 county-inspected wells applied in round 2 (P16); P5 recommends accept',
                                            property_cid=t['property_cid'], pin=pin, target_address=t['address'], segment=t['segment'], permit_number=w['permit_number'], improvement_type='WellPermit',
                                            issue_date=None, source='Wake County WellSeptic FeatureServer layer 1 (secondary GIS copy, "Incomplete and Estimated")', source_url=w['source_url'],
                                            receipt_sha256=w.get('receipt_sha256'), flags=['no_date', 'source_field_ESTIMATED'])) + '\n')
