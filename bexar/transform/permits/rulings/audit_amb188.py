import json,gzip,os,collections,pyarrow.parquet as pq
DATA_DIR = os.environ["BEXAR_DATA_DIR"]
IN_DIR = os.environ["BEXAR_IN_DIR"]
WORK_DIR = os.environ["BEXAR_WORK_DIR"]
H=os.path.expanduser("~")
geo=[json.loads(l) for l in gzip.open(f"{IN_DIR}/part5/sa-legacy-geo/links-sa-legacy-geo.jsonl.gz","rt")]
geo=[g for g in geo if g["bucket"]=="ambiguous_in_188"]
amb={}
for fn in ("sa-permits-v1","sa-permits"):
  for l in open(f"{DATA_DIR}/converted/_work/{fn}/unlinked.jsonl"):
    r=json.loads(l)
    if str(r.get("reason","")).startswith("ambiguous") and r.get("candidates"): amb[r["permit_number"]]=r
# published #257 legacy rows: permit -> pid
pr=pq.read_table(f"{DATA_DIR}/atlas/pi249/parcel.parquet",columns=["property_cid","parcel_identifier"]).to_pydict()
c2p=dict(zip(pr["property_cid"],map(str,pr["parcel_identifier"])))
t=pq.read_table(f"{DATA_DIR}/converted11/publish/pi-pr7/tables/property_improvement/part-00000.parquet",columns=["permit_number","source_http_request","property_cid"]).to_pydict()
leg=collections.defaultdict(set); other=collections.defaultdict(set)
for n,s,pc in zip(*t.values()):
    u=json.loads(s).get("url","")
    if "legacypermitdataportal" in u: leg[str(n)].add(c2p.get(pc))
    elif "services.arcgis.com/g1frt" in u.lower(): other[str(n)].add((u.split("/services/")[1].split("/")[0] if "/services/" in u else u, c2p.get(pc)))
pub=[g for g in geo if g["bcad_prop_id"] in leg.get(g["ap_number"],())]
print("bucket links",len(geo),"published in #257 on same pid",len(pub),"missing amb record",sum(g["ap_number"] not in amb for g in geo))
# 1) campus pattern
grp=collections.defaultdict(list)
for g in pub:
    a=amb.get(g["ap_number"]); 
    if not a: continue
    grp[(a["key"],a.get("zip"),g["bcad_prop_id"])].append(g["ap_number"])
pat={k:v for k,v in grp.items() if len(amb[v[0]]["candidates"])>=3 and len(v)>=20}
pat_aps={ap:k for k,v in pat.items() for ap in v}
print("pattern1 addresses",len(pat),"permits",len(pat_aps))
top=sorted(pat.items(),key=lambda kv:-len(kv[1]))
# 2) independent keys
demo={}
for l in gzip.open(f"{WORK_DIR}/bexar-gaps-stage_demo.jsonl.gz","rt"):
    x=json.loads(l); demo[str(x["property_improvement"]["permit_number"]).strip()]=str(x["link_evidence"]["PropID"])
lpar={}
for l in open("/tmp/legacy_parcel.tsv"):
    p=l.rstrip("\n").split("\t")
    if p[0]!="#ERR" and len(p)>1: lpar[p[0]]=p[1]
def cmp(rows,label):
    res=collections.Counter(); dis=[]
    for g in rows:
        ap,pid=g["ap_number"],g["bcad_prop_id"]
        for src,ind in (("demo_propid",demo.get(ap)),("legacy_parcel_col",lpar.get(ap))):
            if ind: 
                ok=ind==pid; res[(src,ok)]+=1
                if not ok: dis.append((src,ap,pid,ind))
        for lay,ip in other.get(ap,()):
            if ip: ok=ip==pid; res[("agol:"+lay,ok)]+=1; (dis.append(("agol:"+lay,ap,pid,ip)) if not ok else None)
    print(label,dict(res)); return res,dis
r_all,d_all=cmp(pub,"bucket")
r_pat,d_pat=cmp([g for g in pub if g["ap_number"] in pat_aps],"pattern1")
out={"bucket_links":len(geo),"published":len(pub),"pattern1_addresses":len(pat),"pattern1_permits":len(pat_aps),
 "top20":[{"key":k[0],"zip":k[1],"pid":k[2],"accounts_sharing_situs":len(amb[v[0]]["candidates"]),"permits":len(v)} for k,v in top[:20]],
 "pattern1_list":[{"key":k[0],"zip":k[1],"pid":k[2],"accounts":len(amb[v[0]]["candidates"]),"permits":len(v)} for k,v in top],
 "agree_bucket":{f"{a}|{b}":n for (a,b),n in r_all.items()},"agree_pattern1":{f"{a}|{b}":n for (a,b),n in r_pat.items()},
 "disagree_bucket":d_all,"disagree_pattern1":d_pat}
os.makedirs(f"{IN_DIR}/next/amb188-audit",exist_ok=True)
json.dump(out,open(f"{IN_DIR}/next/amb188-audit/audit.json","w"),indent=1)
for x in out["top20"]: print(x)
