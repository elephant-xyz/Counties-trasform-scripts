import json,collections,csv
PP="~/oracle-jobs/tx-denton/permit-portals/"; J="~/oracle-jobs/tx-denton/"; M="/tmp/oracle-denton/merge-candrules/"
rem=set(json.load(open(PP+"gap-buildings/remaining-after-candrules.json"))["remaining"])
H=[json.loads(l) for l in open(M+"held-dcad.jsonl")]
H=[h for h in H if h["pID"] in rem and h["reason"]=="parcel_conflicting_primary_kept"]
need={(p["source"],p["key"],p["pID"]) for h in H for p in h["primary"]}
ppids={x[2] for x in need}
info={}
for l in open(M+"merged-by-pid.jsonl"):
    r=json.loads(l)
    if r["pID"] not in ppids: continue
    for p in r["permits"]:
        kk=(p.get("source"),p.get("source_record_key"),r["pID"])
        if kk in need: info[kk]=p
nt={}
with open(J+"downloads/dcad/nightly-20261130/nightly_appraisals.csv",encoding="utf-8",errors="replace") as f:
    for r in csv.DictReader(f): nt[r["pid"]]=r
dc={}
bp={h["buildingPermitID"] for h in H}
for l in open(J+"downloads/dcad-certified-json/dcad-permits-2026.jsonl"):
    r=json.loads(l)
    if r["buildingPermitID"] in bp: dc[r["buildingPermitID"]]=r
cls=collections.Counter(); out=[]
for h in H:
    d=dc[h["buildingPermitID"]]; t=nt.get(h["pID"],{})
    for p in h["primary"]:
        m=info.get((p["source"],p["key"],p["pID"]),{}); o=nt.get(p["pID"],{})
        dsitus=(str(d.get("situsStreetNum") or "")+" "+str(d.get("situsStreet") or "")).strip().upper()
        rec={"issuer":h.get("issuer_raw"),"num":h["permitNumber"],"date":(h["issueDate"] or "")[:10],"tgt":h["pID"],"tgt_situs":t.get("situs_street_address"),"tgt_yb":t.get("imprvActualYearBuilt"),"tgt_geo":t.get("geoID"),
             "dcad_row_situs":dsitus,"prim_pid":p["pID"],"prim_src":p["source"],"prim_rule":(m.get("link_rule") or "")[:40],"prim_addr":(m.get("address_raw") or m.get("address") or "")[:50] if isinstance(m.get("address_raw") or m.get("address") or "",str) else "",
             "prim_pid_situs":o.get("situs_street_address"),"prim_pid_yb":o.get("imprvActualYearBuilt"),"prim_geo":o.get("geoID"),"prim_type":(m.get("permit_type") or "")[:30]}
        out.append(rec)
        cls[(h.get("issuer_raw"),rec["prim_rule"][:20])]+=1
json.dump(out,open(sys_out:="/tmp/scratchpad/a/i3.json","w"),indent=0)
print(len(H),len({h['pID'] for h in H}),cls.most_common())
