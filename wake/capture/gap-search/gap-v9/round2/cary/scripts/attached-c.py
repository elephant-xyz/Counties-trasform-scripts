import os
"""Rule (c) applied to permits ALREADY attached in v9 (mostly to a condo complex PIN): permit address unit (or address2)
== exactly one gap condo unit's own address. Separate file; needs the user's ruling because the permit stays on its
current PIN too. Also lists no-unit condo units whose own street address uniquely equals an attached permit address."""
import json,csv,re,collections as C
from pathlib import Path
W=Path(os.environ['WAKE_WORK_DIR']); TD=W/'track-d'
ns={}; exec((TD/'scripts/addrkey.py').read_text().split('\ninp, col, outp')[0],ns); key=ns['key']
p2c={}
for l in open(W/'track-b/work/published/county-tables/parcel.ndjson'):
    r=json.loads(l); p2c[r['parcel_identifier']]=r['property_cid']
tgt={r['property_cid']:r for r in csv.DictReader(open(W/'track-e/gap-v9/cary-no-permit.csv'))}
condo={cid for cid,r in tgt.items() if p2c.get(r['pin'])!=cid}
own=C.defaultdict(set); full=C.defaultdict(set); cid2pin={}
for c in csv.DictReader(open(TD/'work/county_keys.csv')):
    cid2pin[c['property_cid']]=c['pin']
    if c['k_full']: own[(c['k_full'],(c['unit'] or '').strip())].add(c['property_cid']); full[c['k_full']].add(c['property_cid'])
UW=re.compile(r'^(UNIT|APT|STE|SUITE|#|BLDG|NO|RM)\s*')
def nu(u):
    u=re.sub(r'[^A-Z0-9# -]',' ',(u or '').upper()).strip()
    while True:
        v=UW.sub('',u).strip()
        if v==u: break
        u=v
    return re.sub(r'\s+',' ',u) or None
held=C.defaultdict(set)
for r in csv.DictReader(open('work/v9-cary-permits.csv')): held[r['permit_number']].add(r['property_cid'])
V=C.defaultdict(list)
for l in open('work/variants.ndjson'):
    v=json.loads(l)
    if v['permit'] in held: V[v['permit']].append(v)
outc=[]; outo=[]; st=C.Counter()
for n,vs in V.items():
    hits=C.defaultdict(list); ownh=C.defaultdict(list)
    for v in vs:
        f,_,u1=key(v['addr1']) if v['addr1'] else (None,None,None)
        if not f: continue
        for u in {nu(u1),nu(v['addr2'])}-{None}:
            cs=own.get((f,u),set())
            if len(cs)==1 and next(iter(cs)) in condo: hits[next(iter(cs))].append((v,u))
        if not u1 and not v['addr2']:
            cs=full.get(f,set())
            if len(cs)==1 and next(iter(cs)) in condo: ownh[next(iter(cs))].append(v)
    att=sorted(held[n]); attpins=sorted({cid2pin.get(a) for a in att})
    if len(hits)==1:
        cid,ev=next(iter(hits.items())); t=tgt[cid]; same=attpins==[t['pin']]
        st['c_unit_attached|'+('same_pin' if same else 'other_pin')]+=1
        outc.append({'permit_number':n,'rule':'c_unit','property_cid':cid,'pin':t['pin'],'reid':t['reid'],'segment':t['segment'],
                     'permit_already_attached_to':{'property_cids':att,'pins':attpins,'same_pin_as_unit':same},
                     'evidence':{'address1':sorted({x[0]['addr1'] for x in ev}),'address2':sorted({x[0]['addr2'] for x in ev}-{''}),'unit':sorted({x[1] for x in ev}),'unit_address':t['address'],
                                 'sources':sorted({s for x in ev for s in x[0]['sources']})}})
    elif len(hits)>1: st['c_unit_attached|conflict_multiple_units']+=1
    elif len(ownh)==1:
        cid,ev=next(iter(ownh.items())); t=tgt[cid]
        st['own_address_no_unit']+=1
        outo.append({'permit_number':n,'rule':'NOT_PROPOSED_condo_own_street_address_no_unit','property_cid':cid,'pin':t['pin'],'reid':t['reid'],'segment':t['segment'],
                     'permit_already_attached_to':{'property_cids':att,'pins':attpins,'same_pin_as_unit':attpins==[t['pin']]},
                     'evidence':{'address1':sorted({v['addr1'] for v in ev}),'unit_address':t['address'],'sources':sorted({s for v in ev for s in v['sources']})}})
with open('link-candidates-c-unit-already-attached.ndjson','w') as f:
    for x in outc: f.write(json.dumps(x)+'\n')
with open('not-proposed-condo-own-address.ndjson','w') as f:
    for x in outo: f.write(json.dumps(x)+'\n')
print(dict(st),'units c',len({x['property_cid'] for x in outc}),'units own',len({x['property_cid'] for x in outo}),'union',len({x['property_cid'] for x in outc+outo}))
