import json,collections,os,glob
PP="~/oracle-jobs/tx-denton/permit-portals/"
rem=set(json.load(open(PP+"gap-buildings/remaining-after-candrules.json"))["remaining"])
d=json.load(open('/tmp/oracle-denton/merge-candrules/merge-summary.json'))
hits=collections.defaultdict(set); keys=collections.Counter(); rows=collections.defaultdict(list)
def walk(o,path=""):
    if isinstance(o,dict):
        for k,v in o.items(): yield from walk(v,path+"."+k)
    elif isinstance(o,list):
        for v in o: yield from walk(v,path+"[]")
    else: yield path,o
for src,v in d["sources"].items():
    p=v.get("path")
    if not p or not os.path.isdir(p): continue
    for fn in ("candidates.jsonl","unlinked-permits.jsonl"):
        f=os.path.join(p,fn)
        if not os.path.exists(f): continue
        for l in open(f):
            r=json.loads(l)
            for path,val in walk(r):
                if isinstance(val,(str,int)) and str(val) in rem and ("pid" in path.lower() or "cand" in path.lower() or "parcel" in path.lower()):
                    hits[(src,fn,path)].add(str(val)); rows[str(val)].append((src,fn,path,r.get("permit_number_raw") or r.get("permit_number") or r.get("permitNumber"),r.get("address_raw") or r.get("address"), (r.get("issued_date") or {}).get("value") if isinstance(r.get("issued_date"),dict) else None, r.get("unlinked_reason") or r.get("unlinkedReason"), r.get("candidate_zip_agrees"), len(r.get("candidate_pids") or [])))
allp=set().union(*hits.values()) if hits else set()
print("target pids found",len(allp))
for k,v in sorted(hits.items(),key=lambda x:-len(x[1])): print(k,len(v))
json.dump(rows,open("/tmp/scratchpad/a/cand.json","w"))
