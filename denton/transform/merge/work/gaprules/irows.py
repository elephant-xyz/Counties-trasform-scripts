import json, collections, csv, importlib.util, sys
PP="~/oracle-jobs/tx-denton/permit-portals/"
J="~/oracle-jobs/tx-denton/"
spec=importlib.util.spec_from_file_location("attr",PP+"cityview-carrollton/attribute_issuers.py")
A=importlib.util.module_from_spec(spec); spec.loader.exec_module(A)
loc={}
with open(J+"downloads/dcad/nightly-20261130/nightly_appraisals.csv",encoding="utf-8",errors="replace") as f:
    for r in csv.DictReader(f): loc[r["pid"]]=(r["cityTaxingUnitCode"] or "")
UNK={"I","BLANK","DCAD","W09","1000","2000","GD01HD","W14","W17","PV","W18","W16","W39","COUNTY"}
sig_named=collections.defaultdict(collections.Counter); sig_yr=collections.defaultdict(lambda: collections.defaultdict(list))
rows=[]; yrs=collections.Counter(); sigs=collections.Counter(); kinds=collections.Counter()
for l in open(J+"downloads/dcad-certified-json/dcad-permits-2026.jsonl"):
    r=json.loads(l); i=A.issuer_key(r); s=A.sig(r.get("permitNumber")); y=(r.get("issueDate") or "")[:4]
    if A.is_named(i):
        sig_named[s][i]+=1
        if y: sig_yr[s][i].append(int(y))
    if i=="I":
        rows.append((str(r["pID"]),r.get("permitNumber"),s,y)); yrs[y[:3]+"x" if y else "none"]+=1; sigs[s]+=1
        pn=r.get("permitNumber")
        kinds["null" if not pn else "date" if A.DATE_RX.match(pn.strip()) else "lettered" if A.lettered(s) else "digits"]+=1
print("I rows",len(rows)); print("decades",sorted(yrs.items())); print("kinds",kinds)
print("top sigs",sigs.most_common(25))
ATT=[];att=collections.Counter(); why=collections.Counter(); cand=collections.Counter()
for pid,pn,s,y in rows:
    if not pn: why["null"]+=1; continue
    if A.DATE_RX.match(pn.strip()): why["date"]+=1; continue
    c=sig_named.get(s)
    if not c: why["no_named_match"]+=1; continue
    tot=sum(c.values()); own,n=c.most_common(1)[0]
    cu=loc.get(pid)
    if cu is None: why["no_parcel"]+=1; continue
    if not A.lettered(s):
        # digit-only: candidate if city of parcel uses sig >=50 in same years
        if cu and c.get(cu,0)>=50 and y and sig_yr[s][cu] and min(sig_yr[s][cu])-1<=int(y)<=max(sig_yr[s][cu])+1: cand[cu]+=1
        why["non_distinctive"]+=1; continue
    if n/tot<0.9 or n<20: why["shared_format"]+=1; continue
    ys=sig_yr[s][own]
    if not y or not ys or not (min(ys)-1<=int(y)<=max(ys)+1): why["year_out"]+=1; continue
    ok=(cu==own) if own.startswith("C") else (cu=="")
    if ok: att[own]+=1; ATT.append((pid,pn,own,y))
    else: why["format_location_conflict"]+=1
print("attributable (format+location)",sum(att.values()),att.most_common())
print("unresolved",why)
print("digit-only candidates (not attributions)",sum(cand.values()),cand.most_common(15))

import re
def k(x): return re.sub(r"\s+","",str(x or "")).upper()
iss={"C32","C36","C07","C21"}; P=collections.defaultdict(set); ANY=collections.defaultdict(set)
for l in open("/tmp/oracle-denton/merge-candrules/merged-by-pid.jsonl"):
    r=json.loads(l)
    for p in r["permits"]:
        if p.get("source")!="dcad" and p.get("issuer") in iss:
            ks={k(p.get("permit_number"))}|{k(x[1]) for x in p.get("pn_keys") or []}
            for kk in ks: P[(p["issuer"],kk)].add(r["pID"])
res=collections.Counter()
for pid,pn,own,y in ATT:
    h=P.get((own,k(pn)),set())
    res[(own,"same_pid" if pid in h else "other_pid" if h else "no_primary_match")]+=1
print("I-row attributable vs primary:",sorted(res.items()))
