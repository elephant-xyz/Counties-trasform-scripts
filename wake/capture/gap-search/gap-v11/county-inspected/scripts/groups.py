#!/usr/bin/env python3
import os
"""Offline: group primary reasons into report buckets, by town and by segment -> work/groups.json"""
import json, collections as C
from pathlib import Path
WK = Path(os.environ['WAKE_WORK_DIR']) / './track-e/gap-v11/county-inspected/work'
def g(p):
    if p == 'CANDIDATE_existing_rule': return 'A1 candidate: rule (a) PIN in source'
    if p == 'CANDIDATE_D34_unit_own_address': return 'A2 candidate: D34 unit own address'
    if p.startswith('PIN_vs_address'): return 'B1 decision: permit at own address, linked by its PIN to another parcel (P12-type)'
    if p.startswith('P7'): return 'B2 decision: P7 condo rule'
    if p.startswith('P16'): return 'B3 decision: P16 septic'
    if p == 'P15_retired_pin_reid_trace': return 'B4 decision: P15 REID trace (T1/T2)'
    if p.startswith('P-B'): return 'B5 decision: P-B/P20 address variant'
    if p.startswith('P17'): return 'B6 decision: P17/P18 REID in archived Tax report'
    if p.startswith('D34_scope'): return 'B7 decision: D34 scope to non-condo buildings'
    if p == 'ambiguous_address_several_pins': return 'B8 decision: ambiguous legacy address (P9-type)'
    if p == 'P15_T3_contradicted_trace': return 'C0 no usable permit: only a contradicted REID trace (T3)'
    if p.startswith('ETJ_'): return 'C1 no digital permit: town ETJ, town records not online for the build era'
    if p.startswith('septic_inventory'): return 'C2 no digital permit: septic system on file without a permit number'
    if p == 'only_non_improvement_records': return 'C3 no digital permit: only non-improvement county records'
    return 'C4 no digital permit: no record in any held source'
K = [json.loads(l) for l in open(WK / 'classified.ndjson')]
bt = C.defaultdict(C.Counter); bs = C.defaultdict(C.Counter); tot = C.Counter()
for k in K: G = g(k['primary']); bt[G][k['town']] += 1; bs[G][k['segment']] += 1; tot[G] += 1
json.dump({'total': dict(sorted(tot.items())), 'by_town': {a: dict(b) for a, b in sorted(bt.items())}, 'by_segment': {a: dict(b) for a, b in sorted(bs.items())}}, open(WK / 'groups.json', 'w'), indent=1)
towns = ['UNINCORPORATED', 'WENDELL', 'KNIGHTDALE', 'ROLESVILLE', 'ZEBULON']; segs = ['built_before_2000', 'built_2000_plus', 'condo_unit_on_covered_pin', 'no_year']
print('| Reason | ' + ' | '.join(towns) + ' | Total | ' + ' | '.join(segs) + ' |')
for G in sorted(tot): print(f'| {G} | ' + ' | '.join(str(bt[G].get(t, 0)) for t in towns) + f' | {tot[G]} | ' + ' | '.join(str(bs[G].get(s, 0)) for s in segs) + ' |')
print('| Total | ' + ' | '.join(str(sum(bt[G].get(t, 0) for G in tot)) for t in towns) + f' | {sum(tot.values())} | ' + ' | '.join(str(sum(bs[G].get(s, 0) for G in tot)) for s in segs) + ' |')
