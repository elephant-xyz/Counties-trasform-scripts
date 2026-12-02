#!/usr/bin/env python3
import os
"""Estimate only (not linking): exact normalized street-address match of permit rows to the Fuquay-Varina no-permit target list.
usage: target-hits.py <ndjson>... ; prints hits by segment."""
import csv,json,re,sys,collections
def norm(a):
    a=(a or '').upper().split(',')[0]
    a=re.sub(r'\s+(FUQUAY[ -]VARINA|FUQUAY|WILLOW SPRINGS?|HOLLY SPRINGS|ANGIER|APEX|RALEIGH)(\s+NC.*)?$','',a)
    return ' '.join(a.split())
T=list(csv.DictReader(open(os.environ['WAKE_WORK_DIR'] + '/track-e/gap-v9/fuquay-varina-no-permit.csv')))
idx=collections.defaultdict(list)
for t in T: idx[norm(t['address'])].append(t)
seg=collections.Counter(t['segment'] for t in T); hit={}; rows=0
for f in sys.argv[1:]:
    for l in open(f):
        r=json.loads(l); rows+=1
        a=r.get('address') or ''
        for t in idx.get(norm(a),[]): hit.setdefault(t['pin']+'|'+t['address'],(t,[]))[1].append(r.get('permit_number'))
hs=collections.Counter(v[0]['segment'] for v in hit.values())
print(json.dumps({'rows':rows,'targets_hit':len(hit),'by_segment':{k:f'{hs[k]}/{seg[k]}' for k in seg}}))
yb=collections.Counter()
for t,_ in hit.values():
    y=t['year_built']; yb[(y[:3]+'0s') if y else 'none']+=1
print('hits by build decade',sorted(yb.items()))
