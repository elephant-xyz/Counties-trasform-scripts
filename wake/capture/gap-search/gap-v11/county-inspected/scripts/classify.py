#!/usr/bin/env python3
import os
"""Offline. Reads work/evidence.ndjson (+ work/pip.csv, v11 pairs, Garner skip reasons) and gives every gap property
ONE primary reason (first match in the order below), plus:
  candidates.ndjson         permits that link under the EXISTING rules (rule a: PIN in source is the gap PIN, one property
                            on the PIN; strict D9: no/retired PIN, address names one property and the layer point lies in it;
                            county-portal address-only rule used by the v11 build; D34 unit-addressed) — candidates only
  work/decision-items.ndjson  rows that would need a user decision (P7, P15, P16, P17/P18, PIN-vs-address, variants)
  work/classified.ndjson    one line per gap property: primary reason, all reasons, flags
  work/classify-stats.json  counts by town x segment x reason
"""
import csv, json, re, collections as C
from pathlib import Path
W = Path(os.environ['WAKE_WORK_DIR']) / '.'; O = W / 'track-e/gap-v11/county-inspected'; WK = O / 'work'; TB = W / 'track-b'; TD = W / 'track-d'
E = [json.loads(l) for l in open(WK / 'evidence.ndjson')]
parcels = set(json.loads(l)['parcel_identifier'] for l in open(TB / 'work/published/county-tables/parcel.ndjson'))
ck = {}; pin_cids = C.defaultdict(set)
for c in csv.DictReader(open(TD / 'work/county_keys.csv', newline='')): ck[c['property_cid']] = c; pin_cids[c['pin']].add(c['property_cid'])
att = C.defaultdict(set)
for r in csv.DictReader(open(WK / 'v11-pairs.csv')): att[r['permit_number']].add(r['property_cid'])
for l in open(TB / 'v11/unit-links.ndjson'):
    u = json.loads(l)
    for n in u['numbers']: att[n].add(u['unit_cid'])
# Raleigh layer numbers attached per PIN (portal numbers embed the 6-digit layer sequence; v11-candidates dedupes on it)
ral_by_pin = C.defaultdict(set)
for n, cs in att.items():
    if re.fullmatch(r'\d{6,7}', n):
        for c in cs:
            if c in ck: ral_by_pin[ck[c]['pin']].add(n)
pip = {r['permit']: r['property_cid'] for r in csv.DictReader(open(WK / 'pip.csv'))}
gskip = {}
for l in open(TB / 'garner/skipped.ndjson'):
    x = json.loads(l); gskip[x['number']] = x['reason']
RSKIP = re.compile(r'(?i)SIGN PERMIT|ZONING|STORMWATER|URBAN FORESTRY|TREE |TEMPORARY STREET|FLOODPLAIN|FEMA|ABC |HOME BASED|VERIFICATION|WATERCOURSE|ASSESS FIRE|FOOD|SPECIAL EVENT|NOISE|ALCOHOL|BUSINESS|SUBDIVISION|SITE PLAN|PLAN REVIEW|ANNEXATION|REZONING|VARIANCE|RIGHT.OF.WAY')
SELF_INSPECT = {'RA': 'Raleigh', 'GA': 'Garner', 'FV': 'Fuquay-Varina', 'AP': 'Apex', 'CA': 'Cary', 'HS': 'Holly Springs', 'WF': 'Wake Forest', 'MO': 'Morrisville'}
ONLINE_FROM = {'Raleigh': 2000, 'Garner': 2005, 'Fuquay-Varina': 2007, 'Apex': 1998, 'Cary': 2013, 'Holly Springs': 2009, 'Wake Forest': 2009, 'Morrisville': 2019}

def is_pi(h):
    if h['src'] == 'raleigh_portal': return not RSKIP.search(h.get('type') or '')
    if h['src'] == 'garner_smartgov': return h['number'] not in gskip
    return not h.get('not_pi')

cands, decisions, out = [], [], []
d34c = C.defaultdict(list); d34d = C.defaultdict(list)
for l in open(WK / 'd34-candidates.ndjson'): o = json.loads(l); d34c[o['gap_property_cid']].append(o)
for l in open(WK / 'd34-decisions.ndjson'): o = json.loads(l); d34d[o['gap_property_cid']].append(o)
stat = C.Counter(); tseg = C.defaultdict(C.Counter)
def cand(e, h, rule, why, extra=None):
    o = {'permit_number': h['number'], 'source': h['src'], 'gap_property_cid': e['property_cid'], 'gap_pin': e['pin'], 'town': e['town'], 'segment': e['segment'],
         'rule': rule, 'why_not_in_v11': why, 'permit_type': h.get('type'), 'source_pin': h.get('pin'), 'issued': h.get('issued') or h.get('date')}
    if extra: o.update(extra)
    cands.append(o)
def dec(e, item, h, note, extra=None):
    o = {'item': item, 'gap_property_cid': e['property_cid'], 'gap_pin': e['pin'], 'town': e['town'], 'segment': e['segment'], 'permit_number': h.get('number'),
         'source': h.get('src') or h.get('source'), 'note': note}
    if extra: o.update(extra)
    decisions.append(o)

for e in E:
    rs = []; cid = e['property_cid']; single = e['pin_props'] == 1; hub = e['hub'] or {}
    seen_c = set()
    # --- candidates under existing rules -------------------------------------------------------------
    for h in e['pin_hits']:
        if h['attached'] or not is_pi(h): continue
        if h['src'] == 'wellseptic_septic': continue  # P16 below
        if h['src'] == 'raleigh_portal' and set(re.findall(r'\d{6}', h['number'])) & ral_by_pin.get(e['pin'], set()): continue  # same permit already on the PIN via the Raleigh layer
        if not single: continue  # several properties on the PIN: condo rule / D34 territory
        if h['number'] in seen_c: continue
        seen_c.add(h['number'])
        if h['src'] in ('wellseptic_wells', 'agwells'): why = 'well layer not included in the v11 build (round-2 list said applied; build has no WellSeptic/AgWells rows)'
        elif e['pin'] not in parcels: why = "gap PIN is a superset-added parcel missing from the permit transform's parcel table (published/county-tables/parcel.ndjson) -> skipped as pin_not_a_wake_county_parcel"
        else: why = 'not in the v11 candidate snapshot'
        cand(e, h, 'a_pin_in_source', why)
    for h in e['addr_hits']:
        if h['attached'] or not is_pi(h) or h['number'] in seen_c: continue
        src_pin = h.get('pin') or ''
        if src_pin and src_pin in pin_cids and src_pin != e['pin']: continue  # PIN names another current parcel: PIN wins
        if h['addr_pins'] != 1 or h['addr_props'] != 1: continue
        if h['src'] in ('county_layer',) and pip.get(h['number']) == cid:
            seen_c.add(h['number']); cand(e, h, 'b_strict_d9', 'address names one property and the layer point is inside it', {'point_check': 'in gap parcel'}); continue
        if h['src'] == 'county_portal' and (not src_pin or src_pin not in pin_cids):
            pc = pip.get(h['number'])
            if pc and pc != cid: continue
            seen_c.add(h['number']); cand(e, h, 'county_portal_address_only', 'address names one property (rule the v11 build applies to county-portal rows)', {'point_check': 'in gap parcel' if pc == cid else 'no point'}); continue
        if h['src'] in ('esuite_wakeforest', 'esuite_fuquay', 'esuite_apex', 'esuite_hs', 'esuite_fuquay_legacy', 'garner_smartgov'):
            seen_c.add(h['number']); cand(e, h, 'town_address_only', 'address names one property (approved eSuite/Garner address rule)'); continue
    if seen_c: rs.append('CANDIDATE_existing_rule')
    if d34c.get(cid): cands.extend(d34c[cid]); rs.append('CANDIDATE_D34_unit_own_address')
    if d34d.get(cid): decisions.extend(d34d[cid]); rs.append('D34_scope_non_condo_building_own_address')
    # --- decision items ------------------------------------------------------------------------------
    sept = [h for h in e['pin_hits'] if h['src'] == 'wellseptic_septic' and not h['attached']]
    for h in sept: dec(e, 'P16', h, 'WellSeptic septic permit, current PIN = gap PIN (no septic improvement_type; layer "Incomplete and Estimated")')
    if sept: rs.append('P16_septic_permit_only')
    p15 = [r for r in e['round2'] if r['rule'] == 'a_pin_retired_reid' and not r['attached_v11']]
    for r in p15:
        dec(e, 'P15' if r['tier'] in ('T1', 'T2') else 'P15-T3', {'number': r['number'], 'src': r['source']}, f"retired-PIN trace through REID, tier {r['tier']}")
    if any(r['tier'] in ('T1', 'T2') for r in p15): rs.append('P15_retired_pin_reid_trace')
    elif p15: rs.append('P15_T3_contradicted_trace')
    tax = [h for h in e['reid_hits'] if h['src'].startswith('tax_permit_report') and not h['attached']]
    for h in tax: dec(e, 'P17/P18', h, 'archived Tax Permit Report row; PARCEL_NUM = gap REID')
    rt = [h for h in e['reid_hits'] if h['src'] == 'raleigh_trade' and not h['attached']]
    for h in rt: dec(e, 'P17', h, 'Raleigh trade row; cntyacctnum = gap REID')
    if tax or rt: rs.append('P17_P18_reid_in_source')
    # PIN-vs-address conflicts: a permit printing the gap property's own address, linked by its own PIN to another parcel
    pva = []
    for h in e['addr_hits']:
        if not h['attached'] or not is_pi(h): continue
        tgt = att[h['number']]; tpins = {ck[x]['pin'] for x in tgt if x in ck}
        if h.get('pin') and h['pin'] in tpins and e['pin'] not in tpins and h['src'] in ('county_portal', 'county_layer', 'raleigh_portal', 'raleigh_trade'):
            pc = pip.get(h['number'])
            pva.append(h); dec(e, 'PIN-vs-address', h, 'permit prints this property\'s address but its own PIN is another current parcel (linked there; PIN wins)',
                               {'linked_pin': h['pin'], 'point_check': None if not pc else ('in gap parcel' if pc == cid else 'in another parcel')})
    if pva:
        rs.append('PIN_vs_address_conflict_point_agrees' if any(d.get('point_check') == 'in gap parcel' for d in decisions[-len(pva):]) else 'PIN_vs_address_conflict')
    if e['segment'] == 'condo_unit_on_covered_pin': rs.append('P7_condo_unit_complex_permits_only')
    near = [h for h in e['near_hits'] if not h['attached'] and is_pi(h) and not (h.get('src_pin_is_current'))]
    for h in near[:5]: dec(e, 'P-B/P20', h, f"address variant: permit '{h.get('key')}' vs property '{h.get('gap_key')}'")
    if near: rs.append('P-B_address_variant')
    # same house number + street word (spelling variant) AND the permit's own current PIN is another parcel it is linked to
    pvv = []
    for h in e['near_hits']:
        if not h['attached'] or not is_pi(h) or not h.get('src_pin_is_current') or h['src'] not in ('county_portal', 'county_layer', 'raleigh_portal', 'raleigh_trade'): continue
        if (h.get('key') or '').split()[:-1] != (h.get('gap_key') or '').split()[:-1]: continue  # only the street suffix differs
        tp = {ck[x]['pin'] for x in att[h['number']] if x in ck}
        if h.get('pin') in tp and e['pin'] not in tp:
            pvv.append(h); dec(e, 'PIN-vs-address', h, f"variant address '{h.get('key')}' (property '{h.get('gap_key')}'); permit's own PIN is another current parcel (linked there)", {'linked_pin': h['pin'], 'variant': True})
    if pvv and not pva: rs.append('PIN_vs_address_conflict_variant_address')
    amb = [h for h in e['addr_hits'] if not h['attached'] and is_pi(h) and h['addr_pins'] > 1]
    if amb: rs.append('ambiguous_address_several_pins')
    other = [h for h in e['addr_hits'] if not h['attached'] and is_pi(h) and h.get('src_pin_is_current') and not h.get('src_pin_is_gap')]
    if other: rs.append('permit_at_address_belongs_to_other_parcel')
    # --- no usable record ---------------------------------------------------------------------------
    nonpi = [h for h in e['pin_hits'] + e['addr_hits'] if not h['attached'] and not is_pi(h)]
    if nonpi: rs.append('only_non_improvement_records')
    pj = hub.get('PLANNING_JURISDICTION', ''); yb = int(e['year_built']) if (e['year_built'] or '').isdigit() else None
    town = SELF_INSPECT.get(pj)
    if town and e['town'] == 'UNINCORPORATED':
        rs.append(f'ETJ_{town}_records_online_from_{ONLINE_FROM[town]}' if (yb and yb < ONLINE_FROM[town]) else f'ETJ_{town}_no_record')
    if 'wellseptic_septic' in e['inventory']: rs.append('septic_inventory_point_no_permit_number')
    if e['segment'] == 'no_year' and e['pin'] not in parcels: rs.append('superset_added_parcel_not_in_permit_parcel_table')
    rs.append('no_digital_permit_in_any_held_source')
    out.append({'property_cid': cid, 'pin': e['pin'], 'town': e['town'], 'segment': e['segment'], 'year_built': e['year_built'], 'pj': pj,
                'primary': rs[0], 'reasons': rs})
    stat[rs[0]] += 1; tseg[(e['town'], e['segment'])][rs[0]] += 1
with open(O / 'candidates.ndjson', 'w') as f:
    for o in cands: f.write(json.dumps(o) + '\n')
with open(WK / 'decision-items.ndjson', 'w') as f:
    for o in decisions: f.write(json.dumps(o) + '\n')
with open(WK / 'classified.ndjson', 'w') as f:
    for o in out: f.write(json.dumps(o) + '\n')
allr = C.Counter(r for o in out for r in set(o['reasons']))
rep = {'properties': len(out), 'primary': dict(stat.most_common()), 'any_reason': dict(allr.most_common()),
       'by_town_segment': {' | '.join(k): dict(v.most_common()) for k, v in sorted(tseg.items())},
       'candidates': {'permits': len(cands), 'properties': len({c['gap_property_cid'] for c in cands}),
                      'by_rule_source': dict(C.Counter(f"{c['rule']} | {c['source']}" for c in cands).most_common()),
                      'properties_by_rule': {r: len({c['gap_property_cid'] for c in cands if c['rule'] == r}) for r in {c['rule'] for c in cands}},
                      'properties_by_town_segment': dict(C.Counter(f"{t} | {s}" for t, s in {(c['town'], c['segment'], c['gap_property_cid']) and (c['town'], c['segment']) for c in []}))},
       'decisions': {k: {'rows': v, 'properties': len({d['gap_property_cid'] for d in decisions if d['item'] == k})} for k, v in C.Counter(d['item'] for d in decisions).items()}}
pp = {}
for c in cands: pp[c['gap_property_cid']] = (c['town'], c['segment'])
rep['candidates']['properties_by_town_segment'] = dict(C.Counter(' | '.join(v) for v in pp.values()).most_common())
json.dump(rep, open(WK / 'classify-stats.json', 'w'), indent=1); print(json.dumps(rep, indent=1))
