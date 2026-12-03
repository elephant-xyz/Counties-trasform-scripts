import csv,json,re,collections
rem=set(json.load(open("~/oracle-jobs/tx-denton/permit-portals/gap-buildings/remaining-after-candrules.json"))["remaining"])
SUF={"ST","STREET","DR","DRIVE","LN","LANE","RD","ROAD","CT","COURT","AVE","AVENUE","BLVD","WAY","PL","PLACE","TRL","TRAIL","CIR","CIRCLE","PKWY","LOOP","PATH","RUN","PASS","XING","CV","TER","HWY","ROW","GRV","BND","PT","SQ","WALK","VW","TRCE","HTS","GLN","CRK","RDG","HOLW","PARK","CRES"}
DIR={"N","S","E","W","NE","NW","SE","SW"}
def core(words):
    w=[x for x in words if x not in DIR]
    while w and w[-1] in SUF: w=w[:-1]
    return " ".join(w)
roll=collections.defaultdict(lambda: collections.defaultdict(set)); pz={}
with open("~/oracle-jobs/tx-denton/downloads/dcad/nightly-20261130/nightly_appraisals.csv",encoding="utf-8",errors="replace") as f:
    for r in csv.DictReader(f):
        cu=r["cityTaxingUnitCode"]
        if cu in("C49","C13") and r["situsStreetNumb"]:
            roll[cu][(r["situsStreetNumb"].strip(),core(re.sub(r"[^A-Z0-9 ]"," ",(r["situsStreetName"]+" "+r["situsStreetSuff"]).upper()).split()))].add(r["pid"]); pz[r["pid"]]=r["situsZip"][:5]
OUT=open("/tmp/scratchpad/a/mygov-addrcore-candidates.jsonl","w")
for cu,f in (("C49","~/oracle-jobs/tx-denton/permit-portals/mygov/harvest/snapshot/celina/unlinked-permits.jsonl"),("C13","~/oracle-jobs/tx-denton/permit-portals/mygov/harvest/snapshot/little-elm/unlinked-permits.jsonl")):
    c=collections.Counter(); P=set(); T=set()
    for l in open(f):
        r=json.loads(l); reason=(r.get("link") or {}).get("reason")
        a=((r.get("location") or {}).get("address") or "").upper()
        main=a.split(",")[0]; zm=re.search(r"\b(7\d{4})\b",a); z=zm.group(1) if zm else None
        m=re.search(r"(?:^|\s)(\d{1,6})\s+([A-Z][A-Z0-9 ]*)$",main.strip())
        if not m: c[(reason,"no_parse")]+=1; continue
        k=(m.group(1),core(m.group(2).split())); ps=roll[cu].get(k,set())
        if len(ps)!=1: c[(reason,"roll_%s"%("0" if not ps else "multi"))]+=1; continue
        p=next(iter(ps))
        if z and pz[p] and z!=pz[p]: c[(reason,"zip_differs")]+=1; continue
        c[(reason,"one_pid")]+=1; P.add(p); OUT.write(json.dumps({"pID":p,"issuer":cu,"source_record_key":r.get("source_record_key"),"permit_number":r.get("permit_number"),"rule":"MYGOV-ADDR-CORE v1 (candidate)"})+"\n")
        if p in rem: T.add(p)
    print(cu, sorted(c.items(),key=lambda x:-x[1])[:12], "pids",len(P),"targets",len(T))
