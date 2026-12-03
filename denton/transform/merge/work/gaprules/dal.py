import csv,json,collections,re,glob
rem=set(json.load(open("~/oracle-jobs/tx-denton/permit-portals/gap-buildings/remaining-after-candrules.json"))["remaining"])
def norm(a): 
    a=re.sub(r",\s*DALLAS,\s*TX.*$","",a.upper()); return re.sub(r"\s+"," ",a).strip()
roll=collections.defaultdict(set); pz={}
with open("~/oracle-jobs/tx-denton/downloads/dcad/nightly-20261130/nightly_appraisals.csv",encoding="utf-8",errors="replace") as f:
    for r in csv.DictReader(f):
        if r["cityTaxingUnitCode"]=="C20":
            roll[re.sub(r"\s+"," ",r["situs_street_address"].upper()).strip()].add(r["pid"]); pz[r["pid"]]=r["situsZip"][:5]
stz=collections.defaultdict(set)
for f in glob.glob("~/oracle-jobs/tx-denton/permit-portals/opendata-dallas-fortworth/raw/dallas-building-permits-*.csv"):
    for r in csv.DictReader(open(f,encoding="utf-8",errors="replace")):
        a=norm(r["Street Address"]); st=" ".join(a.split()[1:])
        if r["Zip Code"].strip(): stz[st].add(r["Zip Code"][:5])
c=collections.Counter(); tg=set(); allp=set(); OUT=open("/tmp/scratchpad/a/dallas-cityfix-candidates.jsonl","w")
for l in open("~/oracle-jobs/tx-denton/permit-portals/snapshots/dallas-addr-one-pid/unlinked-permits.jsonl"):
    r=json.loads(l)
    if (r.get("addr_one_pid") or {}).get("state")!="not_in_roll": continue
    a=norm(r["address_raw"] or ""); ps=roll.get(a,set())
    if len(ps)!=1: c["roll_%s"%("0" if not ps else "multi")]+=1; continue
    p=next(iter(ps)); st=" ".join(a.split()[1:]); z=stz.get(st,set())
    if z and z<={pz[p]}: c["one_pid_street_zip_agrees"]+=1; OUT.write(json.dumps({"pID":p,"permit_number_raw":r.get("permit_number_raw"),"derivedFrom":r["addr_one_pid"]["derivedFrom"],"rule":"DAL-ADDR-CITYSUFFIX v1 (candidate)"})+"\n"); allp.add(p); tg.add(p) if p in rem else None
    elif not z: c["one_pid_no_street_zip_evidence"]+=1
    else: c["one_pid_street_zip_conflict"]+=1
print(c, "pids",len(allp),"target pids",len(tg))
