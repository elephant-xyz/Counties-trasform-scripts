#!/usr/bin/env python3
import os
"""Assign every v11 Morrisville gap property ONE primary reason (plus secondary flags) from work/evidence.ndjson, and
write normal-rule candidates (not built). Reasons, first match wins:
 C1 d9_candidate_not_built      round-2 strict-D9 candidate (address + smallest polygon agree, PIN retired/missing) absent from v11
 C2 stormwater_type_artifact    own-PIN (sole property) Stormwater NPDES permit dropped only because the build's type filter
                                matched 'TENT' inside deTENTion / bioreTENTion (80 other Stormwater NPDES rows are published)
 S  septic_no_lexicon_type      own-PIN septic permit (P11)
 U* condo unit (PIN shared)     U1 unit-named held permit exists but fails D34 (reason given); U2 only complex-wide permits (D23/P7);
                                U3 complex PIN has no permit in any held source
 P12 source_pin_neighbour       address + polygon name the target but the row's own current PIN is a neighbour (P12)
 F  held_row_fails_rules        address or point touches only, rule (b) not met (polygon differs / no point / ambiguous / PIN current elsewhere)
 X  tax_report_only             only the archived Wake Tax Permit Report (REID in source; P17+P18) names it
 N  non_improvement_only        only sign / event / food-truck / commercial wastewater rows on its own PIN
 H  no_held_row                 no row in any held source; split by year built
"""
import json, re, csv, collections as C
from pathlib import Path
O = Path(os.environ['WAKE_WORK_DIR'] + '/track-e/gap-v11/morrisville'); R2 = O.parent.parent / 'gap-v9/round2/morrisville'
MV_SKIP = re.compile(r'SIGN|TENT|EVENT|FOOD|ZONING|ESO FIRE|FIRE ALARM MONITOR', re.I)
PORTAL_SKIP = re.compile(r'(?i)food|sampling|sample|flood certification|temporary food|tattoo|pool operation|swimming pool operat|lodging|daycare|child care|mosquito|rabies|animal')
def improvement(t):
    p = t.get('ptype') or ''; s = t['source']
    if s.startswith('morrisville') and MV_SKIP.search(p): return 'artifact' if re.search(r'(?i)stormwater', p) else False
    if s == 'wake_county_portal' and (PORTAL_SKIP.search(p) or ('Wastewater' in p and not re.search('Repair|Septic|Abandon|Accessory|Residential', p))): return False
    return True
r2b = {}
for l in open(R2 / 'link-candidates.ndjson'):
    d = json.loads(l)
    if d['rule'] == 'b': r2b.setdefault(d['property_cid'], []).append(d)
p12 = C.defaultdict(list)
for l in open(R2 / 'work/conflict-source-pin-current.ndjson'):
    d = json.loads(l); p12[d['property_cid']].append(d)
E = [json.loads(l) for l in open(O / 'work/evidence.ndjson')]
out, cands = [], []
for e in E:
    ts = e['touches']; held = [t for t in ts if not t['source'].startswith('tax_') and t['kind'] != 'v11_skipped']
    tax = [t for t in ts if t['source'].startswith('tax_')]
    imp = [t for t in held if improvement(t) is True]; art = [t for t in held if improvement(t) == 'artifact']
    flags = []
    if tax: flags.append('tax_report:' + ','.join(sorted({t['ptype'].split(' | ')[0] for t in tax})))
    reason, detail = None, None
    cid = e['property_cid']
    if cid in r2b:
        reason, detail = 'C1_d9_candidate_not_built', [d['number'] for d in r2b[cid]]
        for d in r2b[cid]: cands.append({**d, 'candidate_class': 'C1_d9_not_built_in_v11', 'rule_basis': 'D9 strict (address + smallest polygon agree; source PIN retired or missing)', 'needs_decision': None})
    elif e['pin_props'] == 1 and any(t['kind'] == 'pin' for t in art):
        reason, detail = 'C2_stormwater_type_artifact', sorted({t['number'] for t in art if t['kind'] == 'pin'})
        for t in art:
            if t['kind'] == 'pin':
                cands.append({'rule': 'a', 'candidate_class': 'C2_stormwater_type_filter_artifact', 'rule_basis': 'PIN in source = target PIN, sole property on the PIN',
                              'needs_decision': 'confirm the TENT-substring fix: Stormwater NPDES SCM permits (80 already published as GeneralBuilding) are improvements of this lot',
                              'property_cid': cid, 'pin': e['pin'], 'segment': e['segment'], 'property_type': e['property_type'], 'year_built': e['year_built'],
                              'source': t['source'], 'number': t['number'], 'source_pin': t.get('src_pin'), 'permit_type': t['ptype'], 'permit_street': t.get('street'),
                              'request': {'method': 'GET', 'url': 'https://opendata.townofmorrisville.org/explore/dataset/tom_permit_data/download', 'multiValueQueryString': {'format': ['csv']}},
                              'ref': 'track-e/morrisville-tom-permit-data/manual/tom_permit_data.csv', 'pip_agrees': t.get('pip_pin') == e['pin']})
    elif any(t['source'] == 'wake_county_septic_layer' and t['kind'] == 'pin' for t in held) and e['pin_props'] == 1:
        reason, detail = 'S_septic_no_lexicon_type_P11', [t['number'] for t in held if 'septic' in t['source']]
    elif e['pin_props'] > 1:
        un = [t for t in imp if t['kind'] == 'unit']
        own = [t for t in imp if t['kind'] in ('addr_full', 'addr_loose') and not t.get('unit') and not e.get('unit')]
        bld = [t for t in imp if t['kind'] in ('addr_full', 'addr_loose') and not t.get('unit') and e.get('unit')]
        cx = [t for t in imp if t['kind'] == 'pin']
        if un or own:
            why = set()
            for t in un:
                why.add('names this unit but source PIN is another current parcel' if t.get('src_pin') and t['src_pin'] != e['pin'] else 'names this unit; not in D34 links (check)')
            for t in own:
                why.add('own street address, but source PIN is another current parcel' if t.get('src_pin') and t['src_pin'] != e['pin'] else 'own street address shared by several properties county-wide (D34 needs one)')
            reason, detail = 'U1_unit_named_but_fails_D34', sorted(why)
        elif bld: reason, detail = 'U2_building_or_complex_wide_only_D23_P7', 'building address without unit'
        elif cx: reason, detail = 'U2_building_or_complex_wide_only_D23_P7', len({t['number'] for t in cx})
        else: reason, detail = 'U3_complex_pin_no_held_permit', None
    elif cid in p12:
        reason, detail = 'P12_source_pin_is_neighbour', [d['number'] for d in p12[cid]]
    elif imp:
        why = set()
        for t in imp:
            if t['kind'] == 'pin': why.add('own PIN row (check)')
            elif not t.get('has_point'): why.add('no point (address-only not allowed for this source)')
            elif t.get('pip_pin') and t['pip_pin'] != e['pin']: why.add('point falls in another parcel')
            elif t['kind'] == 'point' and t.get('src_pin') and t['src_pin'] != e['pin']: why.add('point in target but source PIN is a current other parcel / address differs')
            elif t['kind'] == 'point': why.add('point in target but address does not match')
            else: why.add('address matches but rule (b) not met')
        reason, detail = 'F_held_row_fails_rules', sorted(why)
    elif tax: reason, detail = 'X_tax_report_only_P17_P18', sorted({f"{t['number']} {t['ptype']}" for t in tax})
    elif held: reason, detail = 'N_non_improvement_only', sorted({t['ptype'] for t in held})
    else:
        y = int(e['year_built']) if e['year_built'] else None
        reason = 'H_no_held_row_' + ('no_year' if y is None else 'built_before_2000' if y < 2000 else 'built_2000_2018' if y <= 2018 else 'built_2019' if y == 2019 else 'built_2020_plus')
    out.append({'property_cid': cid, 'pin': e['pin'], 'segment': e['segment'], 'property_type': e['property_type'], 'year_built': e['year_built'], 'reason': reason, 'detail': detail, 'flags': flags})
with open(O / 'work/classified.ndjson', 'w') as f:
    for r in out: f.write(json.dumps(r) + '\n')
with open(O / 'candidates.ndjson', 'w') as f:
    for c in cands: f.write(json.dumps(c) + '\n')
tab = C.Counter((r['segment'], r['reason']) for r in out); bys = C.Counter(r['reason'] for r in out)
rep = {'total': len(out), 'by_reason': dict(bys.most_common()), 'by_segment_reason': {f'{a}|{b}': v for (a, b), v in sorted(tab.items())},
       'tax_report_flag_by_reason': dict(C.Counter(r['reason'] for r in out if r['flags'])), 'candidates': len(cands),
       'candidate_properties': dict(C.Counter(c['candidate_class'] for c in {c['property_cid']: c for c in cands}.values()))}
json.dump(rep, open(O / 'work/classified-report.json', 'w'), indent=1); print(json.dumps(rep, indent=1))
