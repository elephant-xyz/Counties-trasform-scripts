import json, collections
PP="~/oracle-jobs/tx-denton/permit-portals/"; J="~/oracle-jobs/tx-denton/"
M="/tmp/oracle-denton/merge-candrules/"
rem=set(json.load(open(PP+"gap-buildings/remaining-after-candrules.json"))["remaining"])
tg={json.loads(l)["pid"] for l in open(PP+"gap-buildings/targets.jsonl")}
c=collections.Counter(); pids=collections.Counter()
for l in open(J+"downloads/dcad-certified-json/dcad-permits-2026.jsonl"):
    r=json.loads(l); p=str(r["pID"])
    if p in tg:
        c[(p in rem, r.get("issuer") or "BLANK")]+=1; pids[p in rem]+=1
print("DCAD rows on targets (inRemaining, issuer):",c.most_common(30)); print("rows on rem/nonrem", pids)
h=collections.Counter(); hp=collections.defaultdict(set)
for l in open(M+"held-dcad.jsonl"):
    r=json.loads(l)
    if r["pID"] in tg:
        h[(r["pID"] in rem, r["reason"], r.get("issuer_raw"))]+=1; hp[(r["pID"] in rem, r["reason"])].add(r["pID"])
print("held on targets", h.most_common()); print({str(k):len(v) for k,v in hp.items()})
