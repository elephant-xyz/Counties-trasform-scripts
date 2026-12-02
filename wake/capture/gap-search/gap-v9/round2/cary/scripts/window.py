import os
"""Diagnostics for gap properties: does ANY held Cary permit carry the property's own street address? (no candidates)"""
import json,csv,collections as C
from pathlib import Path
W=Path(os.environ['WAKE_WORK_DIR']); TD=W/'track-d'
ns={}; exec((TD/'scripts/addrkey.py').read_text().split('\ninp, col, outp')[0],ns); key=ns['key']
tgt={r['property_cid']:r for r in csv.DictReader(open(W/'track-e/gap-v9/cary-no-permit.csv'))}
ck={c['property_cid']:c for c in csv.DictReader(open(TD/'work/county_keys.csv')) if c['property_cid'] in tgt}
byk=C.defaultdict(set)
for cid,c in ck.items(): byk[(c['k_full'],(c['unit'] or ''))].add(cid)
held=C.defaultdict(set)
for r in csv.DictReader(open('work/v9-cary-permits.csv')): held[r['permit_number']].add(r['property_cid'])
cand={json.loads(l)['property_cid'] for l in open('link-candidates.ndjson')}
hit=C.defaultdict(lambda: C.Counter())
for l in open('work/variants.ndjson'):
    v=json.loads(l)
    if not v['addr1']: continue
    f,_,u=key(v['addr1'])
    if not f: continue
    for cid in byk.get((f,u or ''),()):
        hit[cid]['attached_elsewhere' if v['permit'] in held else 'unattached'] += 1
def band(r):
    y=r['year_built']
    if r['segment'].startswith('condo'): return 'condo'
    if not y: return 'noyear'
    y=int(y); return '2013+' if y>=2013 else '2000-2012' if y>=2000 else '1992-1999' if y>=1992 else 'pre1992'
t=C.Counter()
for cid,r in tgt.items():
    h=hit.get(cid); b=band(r)
    t[(b,'candidate' if cid in cand else ('has_unattached_permit_by_address' if h and h['unattached'] else 'permit_by_address_attached_elsewhere' if h else 'no_held_permit_with_its_address'))]+=1
for k in sorted(t): print(k,t[k])
