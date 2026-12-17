import json, collections, sys
PP="~/oracle-jobs/tx-denton/permit-portals/"
M="/tmp/oracle-denton/merge-candrules/"
OUT=sys.argv[1]
rem=set(json.load(open(PP+"gap-buildings/remaining-after-candrules.json"))["remaining"])
tg={}
for l in open(PP+"gap-buildings/targets.jsonl"):
    r=json.loads(l); tg[r["pid"]]=r
print("targets",len(tg),"remaining",len(rem),"rem not in targets",len(rem-set(tg)))
remHas=collections.Counter(); unk=collections.Counter(); unkPidHasPrim=collections.Counter()
unk_attr=collections.Counter()
for l in open(M+"merged-by-pid.jsonl"):
    r=json.loads(l); pid=r["pID"]; ps=r["permits"]
    if pid in rem: remHas[len(ps)>0]+=1
    srcs=[p.get("source") for p in ps]
    hasprim=any(s!="dcad" for s in srcs)
    for p in ps:
        if p.get("source")=="dcad" and p.get("dcad_secondary_basis")=="dcad_only_issuer_unknown":
            unk[p.get("issuer_raw")]+=1
            unkPidHasPrim[(p.get("issuer_raw"),hasprim, pid in tg)]+=1
        if p.get("issuer_attribution"): unk_attr[(p.get("issuer_raw"),p.get("issuer"),p.get("dcad_secondary_basis"))]+=1
json.dump({"remHas":{str(k):v for k,v in remHas.items()},"unk":unk,"unkPidHasPrim":{str(k):v for k,v in unkPidHasPrim.items()},"attr":{str(k):v for k,v in unk_attr.items()}},open(OUT,"w"),indent=1)
