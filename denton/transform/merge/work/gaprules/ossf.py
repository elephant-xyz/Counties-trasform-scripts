import duckdb,json,re,collections,csv,sys
G="~/oracle-jobs/tx-denton/gap-data"; PP="~/oracle-jobs/tx-denton/permit-portals/"; J="~/oracle-jobs/tx-denton/"
k=lambda s: re.sub(r'\s+','',str(s or '')).upper()
CON=duckdb.connect(); o=CON.sql(f"select pid, ossf_permit from '{G}/tables/parcel_ossf.parquet'").fetchall()
pp=collections.defaultdict(set)
for p,n in o: pp[k(n)].add(p)
src=collections.defaultdict(list)
for l in open(PP+"snapshots/denton-county-ossf/unlinked-permits.jsonl"):
    r=json.loads(l); src[k(r["permit_number_raw"])].append(r)
dc=collections.defaultdict(set)
for l in open(J+"downloads/dcad-certified-json/dcad-permits-2026.jsonl"):
    r=json.loads(l)
    if r.get("issuer")=="G01HD": dc[k(r.get("permitNumber"))].add(str(r["pID"]))
city={}
with open(J+"downloads/dcad/nightly-20261130/nightly_appraisals.csv",encoding="utf-8",errors="replace") as f:
    for r in csv.DictReader(f): city[r["pid"]]=r["cityTaxingUnitCode"] or ""
rem=set(json.load(open(PP+"gap-buildings/remaining-after-candrules.json"))["remaining"])
st=collections.Counter(); out=open(sys.argv[1],"w"); tg=set(); dated=0; cityc=collections.Counter()
for n,ps in pp.items():
    rows=src.get(n,[])
    if len(ps)!=1: st["point_in_multiple_parcels_or_dup_number"]+=1; continue
    if len(rows)!=1: st["number_not_unique_in_layer"]+=1; continue
    pid=next(iter(ps))
    if dc.get(n) and pid not in dc[n]: st["dcad_G01HD_on_other_pid"]+=1; continue
    st["link_ok_dcad_agrees" if dc.get(n) else "link_ok_no_dcad_copy"]+=1
    cityc[city.get(pid,"?") or "uninc"]+=1
    if dc.get(n): continue   # already written via DCAD G01HD on same pid
    r=rows[0]; d=r["issued_date"]
    if d.get("evidence_state")=="confirmed_present": dated+=1
    if pid in rem: tg.add(pid)
    out.write(json.dumps({"pID":pid,"permit_number_raw":r["permit_number_raw"],"source_global_id":r.get("source_global_id"),"rule":"OSSF-PIP v1 (candidate)"})+"\n")
print(st); print("new-permit candidates dated",dated,"target pids gained",len(tg)); print("parcel city unit",cityc.most_common(12))
