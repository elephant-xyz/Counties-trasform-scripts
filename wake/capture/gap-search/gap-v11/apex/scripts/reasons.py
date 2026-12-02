#!/usr/bin/env python3
import os
"""gap-v11 Apex: one reason per gap property (all 1,126) + a 50-per-segment sample with every held source checked.
Read-only. Inputs: apex-no-permit.csv, gap-v9 eSuite address results, this folder's candidates / decision rows / evidence,
v11 permits on the gap PINs. Output: work/reasons-by-property.csv, work/sample-50-per-segment.csv, work/reasons-summary.json"""
import csv, json, random, collections as C
from pathlib import Path
ROOT = Path(os.environ['WAKE_WORK_DIR']) / '.'; OUTD = Path(__file__).resolve().parent.parent; W = OUTD / 'work'
gap = list(csv.DictReader(open(ROOT / 'track-e/gap-v11/apex-no-permit.csv')))
res = {}
for l in open(ROOT / 'track-e/gap-v9/apex/harvest-esuite-address/results.ndjson'):
    d = json.loads(l); res.setdefault(d['pin'] + '|' + d['address'], d)
rck = {}
for l in open(OUTD / 'esuite-recheck/results.ndjson'):
    d = json.loads(l); rck[d['pin']] = d
cand = C.defaultdict(list); dec = C.defaultdict(list)
for l in open(OUTD / 'candidates.ndjson'): x = json.loads(l); cand[x['property_cid']].append(x)
for l in open(W / 'decision-candidates.ndjson'): x = json.loads(l); dec[x['property_cid']].append(x)
ev = {json.loads(l)['property_cid']: json.loads(l)['evidence'] for l in open(W / 'evidence-by-property.ndjson')}
onpin = C.Counter(); onpin_src = C.defaultdict(C.Counter)
for r in csv.DictReader(open(W / 'v11-on-gap-pins.csv')):
    onpin[r['pin']] += 1; h = 'apex_esuite' if 'apexnc' in r['req'] else 'apex_co' if 'arcgis' in r['req'] else 'county_portal' if 'tylerhost' in r['req'] else 'other'; onpin_src[r['pin']][h] += 1
def esuite_state(g):
    d = res.get(g['pin'] + '|' + g['address'])
    if not d: return 'not_searched'
    if not d.get('autocomplete') or not d.get('resolved'):
        r = rck.get(g['pin'])
        if r and r.get('resolved'): return 'recheck_found_%s' % (r.get('found') or 0)
        if r: return 'address_not_in_esuite (rechecked 2026-11-29)'
        return 'address_not_in_esuite' + (' (house number 0)' if g['address'].startswith('0 ') else '')
    if d['found'] == 0: return 'searched_found_0'
    if d.get('exact_rows'): return 'searched_rows_at_this_address'
    return 'searched_rows_only_at_other_units_or_numbers'
rows = []
for g in gap:
    cid = g['property_cid']; es = esuite_state(g); e = ev.get(cid, {}); yb = int(g['year_built']) if g['year_built'] else None
    kinds = sorted({x['kind'] for x in cand[cid]}); dcls = sorted({x['decision_class'] for x in dec[cid]})
    if kinds: reason = 'R0 obtainable now: ' + '+'.join(kinds)
    elif dcls: reason = 'R1 decision only: ' + '+'.join(dcls)
    elif g['segment'] == 'condo_unit_on_covered_pin':
        reason = 'R2 condo unit: complex PIN has permits, none name this unit' + (' (unit address not in eSuite)' if es.startswith('address_not') else '') + ' -> P7'
    elif g['segment'] == 'built_before_2000':
        reason = ('R3 built before 1998 (Apex online records start 1998/99); no permit since in any held source' if yb and yb < 1998 else
                  'R4 built 1998-1999 but eSuite has no permit at this address; no other held source')
    else:
        if es.startswith('address_not'): reason = 'R5 built 2000+: address unknown to eSuite (house number 0 / not in address master)'
        elif es == 'searched_rows_at_this_address': reason = 'R6 built 2000+: shared street address (several new properties on one address); old permit predates them'
        elif 'only_at_other' in es: reason = 'R7 built 2000+: eSuite rows only at other units of the same address (APT/STE/Bldg), not this property'
        else: reason = 'R8 built 2000+: address in eSuite but no permit at it (likely filed under another / lot address); no other held source'
    rows.append({'property_cid': cid, 'pin': g['pin'], 'segment': g['segment'], 'property_type': g['property_type'], 'year_built': g['year_built'],
                 'esuite_address_search': es, 'esuite_slice_rows_naming_it': sum(1 for v in e.get('esuite_slice', []) if 'rule' in v and 'same PIN' not in v),
                 'esuite_rows_on_same_pin': sum(len([v for v in e.get(s, []) if 'same PIN' in v]) for s in ('esuite_slice', 'esuite_reparse', 'esuite_addr')),
                 'apex_co_hits': len(e.get('apex_co', [])), 'wake_layer_hits': len(e.get('wake_layer', [])), 'county_portal_hits': len(e.get('portal', [])),
                 'v11_permits_on_same_pin': onpin[g['pin']], 'v11_same_pin_sources': dict(onpin_src[g['pin']]),
                 'normal_candidates': len(cand[cid]), 'decision_rows': len(dec[cid]), 'reason': reason})
with open(W / 'reasons-by-property.csv', 'w', newline='') as f:
    w = csv.DictWriter(f, fieldnames=list(rows[0])); w.writeheader()
    for r in rows: w.writerow({k: (json.dumps(v) if isinstance(v, dict) else v) for k, v in r.items()})
random.seed(20261129); samp = []
for seg in ('built_before_2000', 'condo_unit_on_covered_pin', 'built_2000_plus'):
    xs = [r for r in rows if r['segment'] == seg]; samp += random.sample(xs, min(50, len(xs)))
with open(W / 'sample-50-per-segment.csv', 'w', newline='') as f:
    w = csv.DictWriter(f, fieldnames=list(rows[0])); w.writeheader()
    for r in samp: w.writerow({k: (json.dumps(v) if isinstance(v, dict) else v) for k, v in r.items()})
summ = {'all': {seg: dict(C.Counter(r['reason'] for r in rows if r['segment'] == seg).most_common()) for seg in ('built_before_2000', 'condo_unit_on_covered_pin', 'built_2000_plus')},
        'sample': {seg: dict(C.Counter(r['reason'] for r in samp if r['segment'] == seg).most_common()) for seg in ('built_before_2000', 'condo_unit_on_covered_pin', 'built_2000_plus')},
        'sample_source_checks': {seg: {k: dict(C.Counter(r[k] for r in samp if r['segment'] == seg)) for k in ('esuite_address_search',)} for seg in ('built_before_2000', 'condo_unit_on_covered_pin', 'built_2000_plus')},
        'sample_any_hit': {seg: {k: sum(1 for r in samp if r['segment'] == seg and r[k]) for k in ('esuite_slice_rows_naming_it', 'apex_co_hits', 'wake_layer_hits', 'county_portal_hits', 'normal_candidates', 'decision_rows')} for seg in ('built_before_2000', 'condo_unit_on_covered_pin', 'built_2000_plus')},
        'pre2000_year_built': dict(C.Counter(('<1960' if int(r['year_built']) < 1960 else f"{int(r['year_built'])//10*10}s" if int(r['year_built']) < 1998 else r['year_built']) for r in rows if r['segment'] == 'built_before_2000' and r['year_built']))}
json.dump(summ, open(W / 'reasons-summary.json', 'w'), indent=1); print(json.dumps(summ, indent=1))
