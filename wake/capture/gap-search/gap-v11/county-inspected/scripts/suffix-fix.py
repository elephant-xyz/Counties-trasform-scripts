#!/usr/bin/env python3
import os
"""Offline, information only. Address-variant near misses (decision-items P-B/P20) that become exact matches when the
suffix table also maps the legacy abbreviations LA->LN, LD->LNDG, PWY->PKWY, CRSG->XING (as WF agent's P26).
Output: work/suffix-fix.json (counts by town x segment x abbreviation); rows flagged in work/suffix-fix.ndjson."""
import json, re, collections as C
from pathlib import Path
WK = Path(os.environ['WAKE_WORK_DIR']) / './track-e/gap-v11/county-inspected/work'
FIX = {'LA': 'LN', 'LD': 'LNDG', 'PWY': 'PKWY', 'CRSG': 'XING'}
def f(k): t = k.split(); t[-1] = FIX.get(t[-1], t[-1]); return ' '.join(t)
out = []; props = C.defaultdict(set)
for l in open(WK / 'decision-items.ndjson'):
    x = json.loads(l)
    if x['item'] != 'P-B/P20': continue
    a, b = re.match(r"address variant: permit '(.*)' vs property '(.*)'", x['note']).groups()
    if a != b and f(a) == f(b):
        ab = a.split()[-1] if a.split()[-1] in FIX else b.split()[-1]
        x['abbrev'] = ab; out.append(x); props[(x['town'], x['segment'], ab)].add(x['gap_property_cid'])
with open(WK / 'suffix-fix.ndjson', 'w') as fo:
    for x in out: fo.write(json.dumps(x) + '\n')
rep = {'rows': len(out), 'properties': len({x['gap_property_cid'] for x in out}), 'by_town_segment_abbrev': {' | '.join(k): len(v) for k, v in sorted(props.items())}}
json.dump(rep, open(WK / 'suffix-fix.json', 'w'), indent=1); print(json.dumps(rep, indent=1))
