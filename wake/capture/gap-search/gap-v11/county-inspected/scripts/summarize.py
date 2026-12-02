#!/usr/bin/env python3
import os
"""Offline: tallies over work/evidence.ndjson (which sources touch which gap properties, and how)."""
import json, collections as C, sys
from pathlib import Path
WK = Path(os.environ['WAKE_WORK_DIR']) / './track-e/gap-v11/county-inspected/work'
E = [json.loads(l) for l in open(WK / 'evidence.ndjson')]
c = C.Counter(); props = C.defaultdict(set)
for e in E:
    for h in e['pin_hits']:
        st = 'attached_elsewhere' if h['attached'] else ('not_pi' if h['not_pi'] else 'UNATTACHED_PI')
        props[('pin', h['src'], st)].add(e['property_cid'])
    for h in e['addr_hits']:
        if h['attached']: st = 'attached_elsewhere'
        elif h['not_pi']: st = 'not_pi'
        elif h.get('src_pin_is_current') and not h.get('src_pin_is_gap'): st = 'src_pin_other_current_parcel'
        elif h['addr_pins'] > 1: st = 'address_on_several_pins'
        else: st = 'UNATTACHED_PI_unique'
        props[('addr', h['src'], st)].add(e['property_cid'])
    for h in e['near_hits']:
        st = 'attached_elsewhere' if h['attached'] else ('not_pi' if h['not_pi'] else ('src_pin_other_current' if h['src_pin_is_current'] else 'unattached'))
        props[('near', h['src'], st)].add(e['property_cid'])
    for h in e['reid_hits']:
        props[('reid', h['src'], 'attached_elsewhere' if h['attached'] else 'unattached')].add(e['property_cid'])
    for i in set(e['inventory']): props[('inventory', i, '-')].add(e['property_cid'])
    for r in e['round2']: props[('round2', r['source'][:40], r['rule'] + ' ' + r['tier'] + (' attached' if r['attached_v11'] else ''))].add(e['property_cid'])
for k in sorted(props, key=lambda k: (k[0], -len(props[k]))): print(len(props[k]), ' | '.join(k))
