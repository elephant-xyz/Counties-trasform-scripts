#!/usr/bin/env python3
"""Filter candidates-all-raw.ndjson -> candidates.ndjson (existing rules only; report-only, nothing built).
Kept: improvement types (building/trade under the v11 typing; well permits). Left out: septic (no lexicon type, P14/P16),
site/zoning/utility and v11-skipped types, and any permit whose number/same-permit copy is on another current PIN.
Each kept line gets 'basis':
  D34-copy        c1/c2; the permit record already sits on the complex PIN in v11 (copy to the named unit, as D34 did)
  D9-then-D34     c1/c2 from a Raleigh trade/building row whose source PIN is retired; D9 (address+point) puts it on the
                  complex PIN, then D34 names the unit. v11 never placed these on the complex (round-2 trade D9 re-links, v12)
  D9              rule b on a single-property gap parcel (same round-2 re-link set)
  PIN             rule a: the PIN printed in the source is the gap parcel (well permits)
  D34-new         c1/c2 permit that is not in v11 at all
'pin_basis' = how the complex PIN was found: a (PIN in source), b (D9), v11addr (the address rule v11 used for portal rows)."""
import json, collections as C
from pathlib import Path
O = Path(__file__).resolve().parent.parent
keep, drop, xpin, cross = [], C.Counter(), [], []
for l in open(O / 'candidates-all-raw.ndjson'):
    x = json.loads(l)
    if x['type_class'] == 'septic/well' and x['source'] == 'wake_septic': drop['septic (no lexicon type)'] += 1; continue
    if x['type_class'] == 'not_improvement(v11 typing)': drop[x['type_class']] += 1; continue
    # site/zoning/utility rows are kept because v11 publishes these types from the same sources (trade layer ZONING/SIGN/ROW,
    # portal Right of Way / utility / driveway); they are marked so a build can leave them out
    x['type_note'] = 'non-building type (v11 publishes it)' if x['type_class'] == 'site/zoning/utility' else None
    if x['flags'] and set(x['flags']) - {'unit_leading_zero'}: drop['conflict: ' + ','.join(sorted(set(x['flags']) - {'unit_leading_zero'}))] += 1; continue
    r = x['rule']; pb = x['evidence'].get('pin_rule')
    if r == 'xpin': xpin.append(x); continue
    if r == 'c3': cross.append(x); continue
    if r in ('c1', 'c2'):
        x['basis'] = 'D34-copy' if x['on_complex_pin_in_v11'] else ('D9-then-D34' if pb == 'b' else 'D34-new')
    else:
        x['basis'] = {'a': 'PIN', 'b': 'D9', 'v11addr': 'v11addr'}[r]
    x['pin_basis'] = pb or r
    keep.append(x)
with open(O / 'candidates.ndjson', 'w') as f:
    for x in keep: f.write(json.dumps(x) + '\n')
props = C.defaultdict(set); seg = C.defaultdict(set)
for x in keep: props[(x['basis'], x['pin_basis'])].add(x['gap_property_cid']); seg[x['segment']].add(x['gap_property_cid'])
# property counted once, by best basis
order = ['PIN', 'D9', 'D34-copy', 'D34-new', 'D9-then-D34', 'D34-cross-PIN']
with open(O / 'work/needs-decision-xpin.ndjson', 'w') as f:
    for x in xpin: f.write(json.dumps(x) + '\n')
with open(O / 'work/needs-decision-d34-cross-pin.ndjson', 'w') as f:
    for x in cross: f.write(json.dumps(x) + '\n')
best = {}
for x in keep:
    c = x['gap_property_cid']; k = (x['basis'], x['pin_basis'])
    if c not in best or (order.index(k[0]), k[1] != 'a') < (order.index(best[c][0]), best[c][1] != 'a'): best[c] = k
rep = {'kept_lines': len(keep), 'dropped_lines': dict(drop),
       'lines_by_basis': {f'{a}|{b}': n for (a, b), n in C.Counter((x['basis'], x['pin_basis']) for x in keep).most_common()},
       'properties_any_basis': {f'{a}|{b}': len(v) for (a, b), v in props.items()},
       'properties_best_basis': {f'{a}|{b}': n for (a, b), n in C.Counter(best.values()).most_common()},
       'properties_by_segment': {k: len(v) for k, v in seg.items()}, 'properties': len(best),
       'properties_excluding_v11addr_only': len([c for c, k in best.items() if k[1] != 'v11addr']),
       'permits_distinct': len({x['request_identifier'] for x in keep}),
       'xpin_needs_decision': {'lines': len(xpin), 'properties': len({x['gap_property_cid'] for x in xpin}), 'by_segment': dict(C.Counter(sg for _, sg in {(x['gap_property_cid'], x['segment']) for x in xpin})),
                               'by_type_class': dict(C.Counter(tc for _, tc in {(x['gap_property_cid'], x['type_class']) for x in xpin}))},
       'segment_by_best_basis': {f'{a}|{b}': dict(C.Counter(sg for c, sg in {(x['gap_property_cid'], x['segment']) for x in keep} if best[c] == (a, b))) for (a, b) in set(best.values())},
       'd34_cross_pin_needs_decision': {'lines': len(cross), 'properties': len({x['gap_property_cid'] for x in cross}),
                                         'by_segment': dict(C.Counter(sg for _, sg in {(x['gap_property_cid'], x['segment']) for x in cross})),
                                         'properties_placed_on_single_property_pin': len({x['gap_property_cid'] for x in cross if x['evidence']['placed_pin_properties'] == 1})},
       'properties_building_trade_only': len({x['gap_property_cid'] for x in keep if x['type_class'] != 'site/zoning/utility'}),
       'leading_zero_unit_lines': sum('unit_leading_zero' in x['flags'] for x in keep)}
json.dump(rep, open(O / 'work/candidates-summary.json', 'w'), indent=1); print(json.dumps(rep, indent=1))
