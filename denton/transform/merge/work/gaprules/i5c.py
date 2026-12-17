import json,collections,re
M="/tmp/oracle-denton/merge-candrules/"
c=collections.defaultdict(collections.Counter)
for l in open(M+"merged-by-pid.jsonl"):
    r=json.loads(l); ps=r["permits"]
    pd=collections.defaultdict(set)
    for p in ps:
        if p.get("source")!="dcad":
            v=((p.get("dates") or {}).get("issued") or {}).get("value")
            if v: pd[p.get("issuer")].add(v)
    for p in ps:
        b=p.get("dcad_secondary_basis") or ""
        if b!="dcad_fill_unmatched_in_minable_source" or not p.get("permit_number"): continue
        j=p.get("issuer"); v=((p.get("dates") or {}).get("issued") or {}).get("value")
        if v and v in pd.get(j,()): continue
        n=p["permit_number"].upper(); sig=re.sub(r"\d","9",re.match(r"[A-Z]*",n).group(0)+"|"+re.sub(r"^[A-Z]*","",n))
        c[j][re.sub(r"[A-Z]","A",sig.split("|")[1])[:12] if not sig.split("|")[0] else sig.split("|")[0]]+=1
for j in ("C36","C13","C49","C05","C07","C02","C03","C32","C20","G01MP","G01HD","C48"):
    print(j,sum(c[j].values()),c[j].most_common(8))
