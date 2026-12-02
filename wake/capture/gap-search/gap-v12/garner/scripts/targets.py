#!/usr/bin/env python3
import os
"""Rebuild the v11 E0 list (1,517 Garner properties with no record in any held source) from gap-v11/garner/work/trace.ndjson."""
import json, csv, collections as C
from pathlib import Path
W = Path(os.environ['WAKE_WORK_DIR']); G = W/'track-e/gap-v11/garner'; R2 = W/'track-e/gap-v9/round2/garner'
d34 = {json.loads(l)['property_cid'] for l in open(G/'work/d34-candidates.ndjson') if json.loads(l)['rule'].startswith('D34')}
r2 = set(); [r2.update(json.loads(l)['target_property_cids']) for l in open(R2/'link-candidates.ndjson')]
ws = {json.loads(l)['pin'] for l in open(R2/'wellseptic-target-hits.ndjson')}
reid = {r['property_cid']: r for r in csv.DictReader(open(W/'track-e/gap-v11/garner-no-permit.csv'))}
out = []
for l in open(G/'work/trace.ndjson'):
    t = json.loads(l)
    if t['hits'] or t['property_cid'] in d34 or t['property_cid'] in r2 or t['segment'] == 'condo_unit_on_covered_pin': continue
    if t['pin'] in ws: continue
    r = reid[t['property_cid']]; out.append(dict(pin=t['pin'], reid=r['reid'], property_cid=t['property_cid'], address=t['address'], zip=r['zip'], year_built=t['year_built'], property_type=t['property_type']))
with open(W/'track-e/gap-v12/garner/work/e0-targets.csv', 'w', newline='') as f:
    w = csv.DictWriter(f, fieldnames=list(out[0])); w.writeheader(); w.writerows(out)
print(len(out), C.Counter(o['zip'] for o in out))
