import json,gzip,os,collections,pyarrow.parquet as pq
DATA_DIR = os.environ["BEXAR_DATA_DIR"]
IN_DIR = os.environ["BEXAR_IN_DIR"]
H=os.path.expanduser("~"); A=f"{IN_DIR}/next/amb188-audit"
au=json.load(open(f"{A}/audit.json"))
keep={("4301 BROADWAY","78209","100800")}
sel={(x["key"],x["zip"],x["pid"]) for x in au["pattern1_list"]} - keep
assert len(sel)==19
amb={}
for fn in ("sa-permits-v1","sa-permits"):
  for l in open(f"{DATA_DIR}/converted/_work/{fn}/unlinked.jsonl"):
    r=json.loads(l)
    if str(r.get("reason","")).startswith("ambiguous") and r.get("candidates"): amb[r["permit_number"]]=r
rm=set()
for l in gzip.open(f"{IN_DIR}/part5/sa-legacy-geo/links-sa-legacy-geo.jsonl.gz","rt"):
    g=json.loads(l)
    if g["bucket"]!="ambiguous_in_188": continue
    a=amb[g["ap_number"]]
    if (a["key"],a.get("zip"),g["bcad_prop_id"]) in sel: rm.add((g["ap_number"],g["bcad_prop_id"]))
pr=pq.read_table(f"{DATA_DIR}/atlas/pi249/parcel.parquet",columns=["property_cid","parcel_identifier"]).to_pydict()
c2p=dict(zip(pr["property_cid"],map(str,pr["parcel_identifier"])))
t=pq.read_table(f"{DATA_DIR}/converted11/publish/pi-pr7/tables/property_improvement/part-00000.parquet",columns=["permit_number","source_http_request","property_cid","cid"]).to_pydict()
rows_by_pid=collections.Counter(); rmrows=[]
for n,s,pc,cid in zip(*t.values()):
    p=c2p.get(pc); rows_by_pid[p]+=1
    if "legacypermitdataportal" in s and (str(n),p) in rm: rmrows.append({"permit_number":str(n),"pid":p,"cid":cid})
per=collections.Counter(r["pid"] for r in rmrows)
print("selected links",len(rm),"published rows removed",len(rmrows),"permits",len({(r['permit_number'],r['pid']) for r in rmrows}))
pearl=sum(1 for r in rmrows if r["pid"]=="1138124"); print("pearl rows",pearl,"beyond pearl",len(rmrows)-pearl)
for p,k in sorted(per.items(),key=lambda x:-x[1]): print(p,"removed",k,"left",rows_by_pid[p]-k)
print("pids to zero",[p for p in per if rows_by_pid[p]-per[p]==0])
# below-cutoff same-shape addresses (>=3 accounts, <20 permits on one pid): count only
grp=collections.Counter()
for l in gzip.open(f"{IN_DIR}/part5/sa-legacy-geo/links-sa-legacy-geo.jsonl.gz","rt"):
    g=json.loads(l)
    if g["bucket"]!="ambiguous_in_188": continue
    a=amb[g["ap_number"]]
    if len(a["candidates"])>=3: grp[(a["key"],a.get("zip"),g["bcad_prop_id"])]+=1
below=[k for k,v in grp.items() if v<20]
print("below cutoff (>=3 accts, <20 permits):",len(below),"addresses",sum(grp[k] for k in below),"permits")
json.dump({"remove_rows":rmrows,"selected":sorted(map(list,sel))},open(f"{A}/remove_ii.json","w"),indent=1)
