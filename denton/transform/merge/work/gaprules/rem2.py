import json, collections, os
PP="~/oracle-jobs/tx-denton/permit-portals/"; J="~/oracle-jobs/tx-denton/"
M="/tmp/oracle-denton/merge-candrules/"
rem=set(json.load(open(PP+"gap-buildings/remaining-after-candrules.json"))["remaining"])
group={x.strip() for x in open(J+"runs/full-2026-11/group-pids-20261126.txt")}
print("rem with zip",len(rem&group),"without",len(rem-group))
held={}
for l in open(M+"held-dcad.jsonl"):
    r=json.loads(l); held[r["buildingPermitID"]]=r["reason"]
c=collections.Counter(); ex=[]
for l in open(J+"downloads/dcad-certified-json/dcad-permits-2026.jsonl"):
    r=json.loads(l); p=str(r["pID"])
    if p in rem:
        st={str(r.get("permitStatus") or "").upper(),str(r.get("cadStatus") or "").upper()}
        k=("held:"+held[r["buildingPermitID"]]) if r["buildingPermitID"] in held else ("nozip" if p not in group else "nopermit" if st&{"NBP","NBPE","NBPM","NO BP"} or "NO BP REC" in (r.get("projectNotes") or "").upper() else "other")
        c[k]+=1
        if k=="other" and len(ex)<5: ex.append({x:r.get(x) for x in("pID","issuer","permitNumber","issueDate","permitStatus","cadStatus")})
print(c, ex)
