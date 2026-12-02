import os
import csv, json, collections, sys
B=os.environ['WAKE_WORK_DIR'] + '/track-e/gap-v11/'
out=[]
ci={json.loads(l)['property_cid']:json.loads(l) for l in open(B+'county-inspected/work/classified.ndjson')}
want={'ETJ_':'C1','septic_inventory_point_no_permit_number':'C2','no_digital_permit_in_any_held_source':'C4','P15_T3_contradicted_trace':'C0'}
def ccls(p):
    for k,v in want.items():
        if p.startswith(k): return v
for r in csv.DictReader(open(B+'county-inspected-no-permit.csv')):
    c=ci.get(r['property_cid']); 
    if not c: continue
    k=ccls(c['primary'])
    if k: out.append({**r,'cls':k,'why':c['primary']})
fv={json.loads(l)['property_cid'] for l in open(B+'fuquay-varina/work/classified.ndjson') if json.loads(l)['top']=='no_held_permit_names_it'}
ap={r['property_cid'] for r in csv.DictReader(open(B+'apex/work/reasons-by-property.csv')) if r['reason'][:2] in ('R3','R4','R8','R5')}
cand=set()
for l in open(B+'angier-durham/candidates.ndjson'):
    d=json.loads(l); cand.add(d.get('target_property_cid') or d.get('property_cid'))
for f,keep in (('fuquay-varina',fv),('apex',ap)):
    for r in csv.DictReader(open(B+f+'-no-permit.csv')):
        if r['property_cid'] in keep: out.append({**r,'cls':f,'why':''})
for r in csv.DictReader(open(B+'angier-durham-no-permit.csv')):
    if r['property_cid'] not in cand: out.append({**r,'cls':r['town'].lower(),'why':''})
w=csv.DictWriter(open(sys.argv[1],'w'),fieldnames=list(out[0].keys())); w.writeheader(); w.writerows(out)
print(collections.Counter((r['town'],r['cls']) for r in out))
