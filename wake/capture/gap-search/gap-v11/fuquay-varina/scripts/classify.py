#!/usr/bin/env python3
import os
"""Classify every gap property from work/hits.ndjson (evidence.py). Offline.
Per hit: is it a property improvement (v11 etype / portal skip list), is it in v11 and where, would an EXISTING rule put it on this property:
  R_pin     source PIN = gap PIN and the PIN has only this property (rule a)
  R_addr    eSuite / portal address rule (address names exactly one property), result = this property
  R_D34     permit address names this unit: unit token equals the unit's own unit, or the address is the unit's own unique street address
Everything else is recorded with the reason it cannot link.
Writes work/classified.ndjson, ../candidates.ndjson (existing rules only), work/decision-candidates.ndjson, work/classify-summary.json"""
import csv, json, re, collections as C
from pathlib import Path
W = Path(os.environ['WAKE_WORK_DIR']) / '.'; TD = W / 'track-d'; OUT = W / 'track-e/gap-v11/fuquay-varina'; WK = OUT / 'work'
_src = (W / 'track-b/scripts/v11-candidates.py').read_text()
ESKIP = re.compile(r'(?i)\bSIGN|TENT|CANOPY|EVENT|FOOD|RESTAURANT|MERCHANT|ANNEX|REZON|SUBD|PLAT|SITE PLAN|ZONING|CHICKEN|RESUBMITTAL|BLASTING|PYRO|'
                   r'STATE REGULATED|PRE-OCCUPANCY|CHANGE OF TENANT|TRAILER|FIRE IMPAIRMENT|EMERGENCY RESPONDER|WIRELESS|TOWER|FLOODPLAIN|FEMA|STORMWATER|CONSTRUCTION PLAN|DEVELOPMENT PERMIT|DRIVEWAY CUT|ENCROACH')  # copied from track-b/scripts/v11-candidates.py
ns = {}; exec(compile((TD / 'scripts/addrkey.py').read_text().split('\ninp, col, outp')[0], 'k', 'exec'), ns); addr_key = ns['key']
NONIMP = re.compile(r'(?i)FOOD|PUSHCART|TRUCK|H&S|CONSULTATION|SWIMMING POOL OPERAT|TATTOO|LODGING|CHILD CARE|SCHOOL|INSTITUTION|ZONING|SIGN|SUBDIVISION|SITE PLAN|PLAN REVIEW|REZON|VARIANCE|FLOOD|STORMWATER|WATERSHED|SEPTIC|WASTEWATER|SOIL|ABANDONMENT|PRE-?OCCUPANCY|TEMPORARY|EVENT|SPECIAL')
gap = {json.loads(l)['property_cid']: json.loads(l) for l in open(WK / 'evidence.ndjson')}
ck = {}; pin_props = C.defaultdict(set); by_full = C.defaultdict(set)
for c in csv.DictReader(open(TD / 'work/county_keys.csv', newline='')):
    pin_props[c['pin']].add(c['property_cid'])
    if c['k_full']: by_full[c['k_full']].add(c['property_cid'])
    if c['property_cid'] in gap: ck[c['property_cid']] = c
v11 = C.defaultdict(set)
for r in csv.DictReader(open(WK / 'v11-rows-for-hits.csv')):
    v11[r['request_identifier']].add(r['property_cid']); v11['#' + r['permit_number']].add(r['property_cid']); v11[r['host'] + '#' + r['permit_number']].add(r['property_cid'])
hits = C.defaultdict(list)
for l in open(WK / 'hits.ndjson'): h = json.loads(l); hits[h['property_cid']].append(h)


def is_imp(h):
    t = h.get('type') or ''
    if h['src'].startswith('esuite'):
        return not (ESKIP.search(t)) or bool(re.match(r'^(BB|MF) - HISTORY', t.upper()))
    if h['src'] == 'wake-wellseptic-septic': return False  # no septic improvement_type (P6/P11/P16)
    return not NONIMP.search(t)


def unit_of(addr):
    a = (addr or '').upper().split(',')[0]
    a = re.sub(r'\s+(FUQUAY[ -]VARINA|HOLLY SPRINGS|WILLOW SPRINGS?|RALEIGH|ANGIER)\b.*$', '', a)
    return (addr_key(a)[2] or '').replace('#', '').strip() or None


cls_out = open(WK / 'classified.ndjson', 'w'); cand = open(OUT / 'candidates.ndjson', 'w'); dec = open(WK / 'decision-candidates.ndjson', 'w')
summ = C.Counter(); seg_reason = C.Counter(); ncand = C.Counter(); ndec = C.Counter(); seen_c = set()
for cid, g in gap.items():
    seg = g['segment']; c = ck.get(cid, {}); props_on_pin = pin_props.get(g['pin'], set()); myunit = (c.get('unit') or '').strip() or None
    reasons = C.Counter(); best = None
    for h in hits[cid]:
        if h['src'] == 'esuite_holly_springs': reasons['holly_springs_esuite_same_address_other_town'] += 1; continue
        sp = (h.get('pin') or '').strip()
        if h['how'] != 'pin' and len(sp) == 10 and sp.isdigit() and sp != g['pin']: reasons['address_names_a_different_property(source PIN is another parcel)'] += 1; continue
        if not is_imp(h): reasons['held_only_non_improvement(' + h['src'] + ')'] += 1; continue
        where = v11.get(h['request_identifier']) or (v11.get('#' + h['number']) if not h['src'].startswith('esuite') else v11.get(('esuite.hollyspringsnc.us' if 'holly' in h['src'] else 'esuite.fuquay-varina.org') + '#' + h['number']) if h['src'] in ('esuite_modern', 'esuite_holly_springs') else None) or set()
        if cid in where: reasons['already_on_this_property(bug?)'] += 1; continue
        if h['how'] in ('addr_full', 'addr_loose') and h['rule_pin'] and h['rule_pin'] != g['pin']: reasons['address_names_a_different_property(direction/suffix twin, correctly linked there)'] += 1; continue
        if h['how'] == 'addr_loose' and h['rule_class'] == 'ambiguous_multi_pin' and h.get('pin') != g['pin']: reasons['address_names_a_different_property(direction/suffix twin, several PINs)'] += 1; continue
        if h['how'] == 'addr_full' and h['rule_class'] == 'ambiguous_multi_pin': reasons['street_address_shared_by_several_PINs(no address-only link possible)'] += 1; continue
        if h['src'] == 'wake_tax_permit_report_archive_P18': reasons['only_in_archived_tax_permit_report(P18)'] += 1; dec.write(json.dumps({'decision': 'P18', **h, 'segment': seg}) + '\n'); ndec['P18', cid] += 1; continue
        if h['src'] == 'esuite_holly_springs': reasons['holly_springs_esuite_same_address_other_town'] += 1; continue
        if h['how'] == 'addr_variant_suffix':
            reasons['address_suffix_variant_only(' + h['src'] + ')'] += 1
            dec.write(json.dumps({'decision': 'P24' if 'ATTEND' in (h.get('addr') or '') else 'P-B/P20-variant', **h, 'segment': seg, 'in_v11_on': sorted(where)}) + '\n'); ndec['variant', cid] += 1; continue
        unit = unit_of(h.get('addr'))
        rule = None
        if h['how'] == 'pin' and props_on_pin == {cid}: rule = 'rule_a_pin_in_source'
        elif h['rule_pin'] == g['pin'] and h['rule_class'] == 'unique' and len(props_on_pin) == 1: rule = 'address_rule_unique'
        elif myunit and unit and unit.lstrip('0') == myunit.lstrip('0') and h['how'] in ('addr_full', 'addr_loose') and h['rule_pin'] == g['pin']: rule = 'D34_unit_number'
        elif h['how'] in ('addr_full', 'addr_loose') and h['rule_pin'] == g['pin'] and c.get('k_full') and by_full.get(c['k_full']) == {cid} and not unit and len(props_on_pin) > 1: rule = 'D34_unit_own_address'
        if rule:
            if where and rule.startswith('D34'): pass  # D34 links in addition to the complex copy
            elif where: reasons['in_v11_on_other_property_same_rule(check)'] += 1; continue
            key = (cid, h['request_identifier'])
            if key in seen_c: continue
            seen_c.add(key); ncand[rule, cid] += 1; reasons['CANDIDATE:' + rule] += 1
            cand.write(json.dumps({'property_cid': cid, 'pin': g['pin'], 'reid': g['reid'], 'segment': seg, 'year_built': g['year_built'], 'rule': rule,
                                   'source': h['src'], 'permit_number': h['number'], 'request_identifier': h['request_identifier'], 'permit_type': h.get('type'),
                                   'status': h.get('status'), 'source_address': h.get('addr'), 'source_pin': h.get('pin'), 'address_rule': h['rule_class'],
                                   'already_in_v11_on': sorted(where)}) + '\n')
            continue
        if where: reasons['in_v11_on_complex_or_other(' + ('unit named, no match' if unit else 'no unit in address') + ')'] += 1; continue
        reasons[f"not_linkable:{h['how']}:{h['rule_class']}"] += 1
    if not hits[cid]: reasons['no_held_permit_names_it'] += 1
    PRI = ['CANDIDATE', 'address_suffix_variant', 'only_in_archived', 'in_v11_on_complex', 'in_v11_on_other', 'street_address_shared', 'not_linkable', 'holly_springs', 'held_only_non_improvement', 'address_names_a_different', 'already_on', 'no_held']
    top = next((k for p_ in PRI for k in sorted(reasons, key=lambda x: -reasons[x]) if k.startswith(p_)), 'no_held_permit_names_it')
    summ[seg, top.split('(')[0]] += 1
    cls_out.write(json.dumps({'property_cid': cid, 'pin': g['pin'], 'segment': seg, 'year_built': g['year_built'], 'property_type': g['property_type'], 'top': top, 'reasons': reasons}) + '\n')
s = {'by_segment_top_reason': {f'{a} | {b}': v for (a, b), v in sorted(summ.items())},
     'candidate_permits_by_rule': dict(C.Counter(r for r, _ in ncand.elements())), 'candidate_properties_by_rule': dict(C.Counter(r for r, _ in ncand)),
     'candidate_properties': len({c for _, c in ncand}), 'decision_properties': dict(C.Counter(d for d, _ in ndec)), 'decision_rows': dict(C.Counter(d for d, _ in ndec.elements()))}
json.dump(s, open(WK / 'classify-summary.json', 'w'), indent=1); print(json.dumps(s, indent=1))
