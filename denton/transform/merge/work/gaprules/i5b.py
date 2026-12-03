import json,collections
M="/tmp/oracle-denton/merge-candrules/"
c=collections.Counter(); yr=collections.defaultdict(collections.Counter); ex=collections.defaultdict(list)
for l in open(M+"merged-by-pid.jsonl"):
    r=json.loads(l); ps=r["permits"]
    pd=collections.defaultdict(set)
    for p in ps:
        if p.get("source")!="dcad":
            v=((p.get("dates") or {}).get("issued") or {}).get("value")
            if v: pd[p.get("issuer")].add(v)
    for p in ps:
        b=p.get("dcad_secondary_basis") or ""
        if not b.startswith("dcad_fill"): continue
        j=p.get("issuer"); v=((p.get("dates") or {}).get("issued") or {}).get("value")
        same= bool(v and v in pd.get(j,()))
        near= bool(v and any(abs((int(v[:4])*372+int(v[5:7])*31+int(v[8:10]))-(int(x[:4])*372+int(x[5:7])*31+int(x[8:10])))<=3 for x in pd.get(j,())))
        k=(j,"same/near" if (same or near) else "none", "nonum" if not p.get("permit_number") else "num")
        c[k]+=1; yr[j][(v or "none")[:4]]+=1
        if len(ex[k])<3: ex[k].append((r["pID"],p.get("permit_number"),v,(p.get("dcad") or {}).get("permitType")))
T=collections.Counter()
for k in sorted(c): print(k,c[k]); T[k[1:]]+=c[k]
print(T)

