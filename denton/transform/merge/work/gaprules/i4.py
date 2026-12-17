import json,collections,re,os,sys
PP="~/oracle-jobs/tx-denton/permit-portals/"
S="/tmp/scratchpad/a/"
d=json.load(open('/tmp/oracle-denton/merge-candrules/merge-summary.json'))
T=json.load(open(S+"t2000.json"))
CITIES={"C05","C04","C12","C13","C29","C07","C32","C49","C36","C48"}
DIR={"N","S","E","W","NORTH","SOUTH","EAST","WEST"}
def key(num,street):
    w=[x for x in re.sub(r"[^A-Z0-9 ]"," ",street.upper()).split() if x not in DIR]
    return (num.lstrip("0"), w[0] if w else "")
def addr_key(s):
    m=re.match(r"\s*(\d+)[A-Z]?\s+(.*)",s.upper())
    return key(m.group(1),m.group(2)) if m else None
tk=collections.defaultdict(list)
for t in T:
    cu=[u for u in t["taxingUnits"].split(",") if u.startswith("C") and u!="CAD"]
    if cu and cu[0] in CITIES and t["num"]:
        tk[(cu[0],)+key(t["num"],t["street"])].append(t["pid"])
print("targets considered",sum(len(v) for v in tk.values()))
def walk(o,k=""):
    if isinstance(o,dict):
        for kk,v in o.items(): yield from walk(v,kk.lower())
    elif isinstance(o,list):
        for v in o: yield from walk(v,k)
    elif isinstance(o,str) and ("addr" in k or "site" in k or "location" in k or k in("address","situs")): yield o
found=collections.defaultdict(list)
files=[]
for src,v in d["sources"].items():
    iss=v.get("issuer")
    if iss not in CITIES: continue
    p=v.get("path")
    if os.path.isdir(p):
        for fn in ("linked-permits.jsonl","unlinked-permits.jsonl","candidates.jsonl"):
            if os.path.exists(os.path.join(p,fn)): files.append((src,iss,os.path.join(p,fn),fn))
    elif os.path.isfile(p): files.append((src,iss,p,"linked"))
for src,iss,f,fn in files:
    for l in open(f):
        try: r=json.loads(l)
        except: continue
        ks=set()
        for s in walk(r):
            k=addr_key(s)
            if k: ks.add((iss,)+k)
        for k in ks:
            if k in tk:
                pid=r.get("parcel_identifier") or r.get("pID") or r.get("pid")
                found[k].append((src,fn,str(pid) if pid else None,r.get("permit_number_raw") or r.get("permit_number") or r.get("permitNumber"),r.get("unlinked_reason") or r.get("unlinkedReason") or (r.get("link") or {}).get("reason") if isinstance(r.get("link"),dict) else r.get("unlinked_reason")))
res=collections.Counter(); det=[]
tgd={t["pid"]:t for t in T}
for k,pids in tk.items():
    rows=found.get(k,[])
    for pid in pids:
        if not rows: c="not_in_any_harvested_row"
        elif any(fn.startswith("linked") and r and r!=pid for _,fn,r,_,_ in rows): c="in_source_linked_to_other_pid"
        else: c="in_source_unlinked_or_candidate"
        res[(k[0],c)]+=1
        t=tgd[pid]; det.append({"city":k[0],"pid":pid,"addr":f'{t["num"]} {t["prefix"]} {t["street"]} {t["suffix"]}'.replace("  "," "),"yb":t["yearBuilt"],"sc":t["stateCodes"],"geo":t["geoID"],"class":c,"rows":rows[:5]})
for k in sorted(res): print(k,res[k])
json.dump(det,open(S+"i4.json","w"))
