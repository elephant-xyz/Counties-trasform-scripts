"""Oracle rulings applied before the last permits build: the cross-method conflict sweep and the shared-campus
(#188) audit and removal.
usage: rulings.py <subcommand> <args>"""
import sys


# ---- cross-method-sweep: was cross_method_sweep_gaps.py
def cmd_cross_method_sweep():
    """Gap staging 2026-12-01 = part 7 sweep + FOR/BH/Converse gap sources (see block below). Part 7 cross-method conflict sweep (Oracle 2026-12-01): a permit two methods link to different parcels is dropped from both
and logged as cross_method_conflict. Namespaces: sa (legacy A/P#), bsa (BuildSA record), lv (Leon Valley number: reports + MGO),
mgo:<city>, converse. Methods = every link source we hold, published or staged. Writes <out>/cross_method_conflicts.jsonl and summary.
usage: cross_method_sweep.py <out dir>"""
    import collections, csv, gzip, json, os, sys
    import pyarrow.parquet as pq
    DATA_DIR = os.environ["BEXAR_DATA_DIR"]
    IN_DIR = os.environ["BEXAR_IN_DIR"]
    WORK_DIR = os.environ["BEXAR_WORK_DIR"]
    H = os.path.expanduser("~"); OUT = sys.argv[1]; os.makedirs(OUT, exist_ok=True)
    N = f"{IN_DIR}/next"; W10 = f"{DATA_DIR}/converted10/_work"; B = f"{N}/bxcomat/corrob-v4"
    links = collections.defaultdict(lambda: collections.defaultdict(set))  # (ns, permit) -> pid -> {methods}
    def add(ns, n, p, m):
        if n and p: links[(ns, str(n).strip())][str(p).strip()].add(m)

    # ---- #236 published ----
    pi = pq.read_table(f"{DATA_DIR}/atlas/pi236/property_improvement.parquet", columns=["permit_number", "request_identifier", "source_http_request", "property_cid"]).to_pydict()
    par = pq.read_table(f"{DATA_DIR}/atlas/pi236/parcel.parquet", columns=["property_cid", "parcel_identifier"]).to_pydict()
    c2p = dict(zip(par["property_cid"], map(str, par["parcel_identifier"])))
    HOST = {"legacypermitdataportal.sanantonio.gov": "sa", "data.sanantonio.gov": "bsa", "aca-prod.accela.com": "bsa",
            "www.leonvalleytexas.gov": "lv", "web.archive.org": "lv", "ci-converse-tx.smartgovcommunity.com": "converse"}
    for n, r, s, pc in zip(*pi.values()):
        ns = next((v for k, v in HOST.items() if k in (s or "")), None)
        if ns == "lv" and "leonvalley" not in (s or "").replace("-", "").lower(): ns = None
        if ns: add(ns, n or r, c2p.get(pc), "published_236")

    # ---- SA legacy ----
    for x in map(json.loads, open(f"{DATA_DIR}/converted/_work/sa-permits/links.jsonl")): add("sa", x["permit_number"], x["pid"], f"sa_linker:{x['basis']}")
    for x in map(json.loads, open(f"{DATA_DIR}/converted9/_work/links-part6-sa.jsonl")): add("sa", x["ap_number"], x["bcad_prop_id"], x["rule"])
    for f in ("sa_legacy_pip_relinks_classA", "sa_legacy_rename_relinks"):
        for x in map(json.loads, open(f"{N}/sa-relink/in/{f}.jsonl")): add("sa", x["permit_number"], x["parcel_identifier"], f)
    for x in map(json.loads, gzip.open(os.environ.get("LEGAL_LINKS", f"{N}/legal-relink-partial/run/stage/links-sa-legacy-legal.jsonl.gz"), "rt")): add("sa", x["ap_number"], x["bcad_prop_id"], "sa-legacy-legal-ncb-blk-lot")
    for x in map(json.loads, open(f"{IN_DIR}/part5/relink/x/relinks.jsonl")):
        if x.get("source") != "demo": add("sa", x.get("ap"), x.get("new_pid"), "retired_relink_part5")
    # ---- BuildSA ----
    for f in (f"{DATA_DIR}/converted3/_work/buildsa-permits/links.jsonl", f"{DATA_DIR}/converted6/_work/buildsa-p5/links.jsonl"):
        for x in map(json.loads, open(f)): add("bsa", x["permit_number"], x["pid"], f"buildsa_linker:{x.get('basis')}")
    for x in map(json.loads, open(f"{WORK_DIR}/cosa-out/links_cosa_permits_issued_xy.jsonl")): add("bsa", x["ap_number"], x["bcad_prop_id"], x["rule"])
    # ---- one-edit (SA + BuildSA) ----
    for s, ns in (("sa", "sa"), ("buildsa", "bsa")):
        for x in map(json.loads, open(f"{W10}/links-part7-{s}.jsonl")): add(ns, x["ap_number"], x["bcad_prop_id"], x["rule"])
    # ---- BxCoMAT v4 candidates (all staged classes) ----
    CITY = {"mgo-leonvalley": "lv"}
    for x in map(json.loads, open(f"{B}/candidates.jsonl")):
        s, n = x["src"], x["permit_number"]; m = f"situs_bxcomat_unique:{x['class']}"
        if s == "sa-legacy": add("sa", n, x["pid"], m)
        elif s == "buildsa": add("bsa", n, x["pid"], m)
        elif s == "lv-report-2021-2024": add("lv", n, x["pid"], m)
        elif s == "converse-smartgov": add("converse", n.removeprefix("CONVERSE-SG-"), x["pid"], m)
        elif s == "hollywood-park-report": add("hp", n, x["pid"], m)
        else:
            c = n.split(":", 2)[1]; add(CITY.get(s, f"mgo:{c.replace('-redo', '')}"), n.split(":", 2)[2], x["pid"], m)
    # ---- MGO sfx links, LV reports, Converse staged-6 ----
    for c in ("liveoak", "alamoheights", "terrellhills", "windcrest", "shavanopark", "olmospark", "olmospark-redo", "hcv", "leonvalley", "cibolo", "helotes"):
        ns = "lv" if c == "leonvalley" else f"mgo:{c.replace('-redo', '')}"
        for x in map(json.loads, open(f"{N}/mgo-{c}/sfx/links.jsonl")):
            if x.get("status_class", "issued") == "issued": add(ns, x["permit_number"], x["bcad_prop_id"], f"mgo:{x['rule']}")
    for r in csv.DictReader(open(f"{N}/lv2124/out/links.csv", encoding="utf-8-sig")): add("lv", r["ap_number"], r["bcad_prop_id"], "lv_report:" + r["rule"])
    for x in map(json.loads, open(f"{DATA_DIR}/converted8/_work/staged-6/links.jsonl")):
        if x["source"] == "converse-smartgov": add("converse", x["key"].removeprefix("CONVERSE-SG-"), x["pid"], "converse:" + x["rule"])
        if x["source"] == "leon-valley-report": add("lv", x["key"], x["pid"], "lv_report:" + x["rule"])

    # ---- Oracle 2026-12-02 (legal relink ruling): every SA publication in #202 and #249, keyed by source + permit number ----
    for v in ("pi202", "pi249"):
        t = pq.read_table(f"{DATA_DIR}/atlas/{v}/property_improvement.parquet", columns=["permit_number", "request_identifier", "source_http_request", "property_cid"]).to_pydict()
        pr = pq.read_table(f"{DATA_DIR}/atlas/{v}/parcel.parquet", columns=["property_cid", "parcel_identifier"]).to_pydict()
        cp = dict(zip(pr["property_cid"], map(str, pr["parcel_identifier"])))
        for n, r, s_, pc in zip(*t.values()):
            s_ = s_ or ""
            ns = "sa" if "legacypermitdataportal.sanantonio.gov" in s_ else "bsa" if ("data.sanantonio.gov" in s_ or "aca-prod.accela.com" in s_) else None
            if ns: add(ns, n or r, cp.get(pc), "published_" + v[2:])

    # ---- v2 rules (Oracle 2026-12-01) ----
    # a) published records copied to a condo unit (part 6 unit rule) stay on the source property too (merge never drops; the tables
    #    export keeps one row per record CID): the #214 property and the copy's unit are both published.
    pi214 = pq.read_table(f"{DATA_DIR}/atlas/pi214/property_improvement.parquet", columns=["permit_number", "property_cid"]).to_pydict()
    par214 = pq.read_table(f"{DATA_DIR}/atlas/pi214/parcel.parquet", columns=["property_cid", "parcel_identifier"]).to_pydict()
    c2p214 = dict(zip(par214["property_cid"], map(str, par214["parcel_identifier"])))
    copied = {x["key"]: x["pid"] for x in map(json.loads, open(f"{DATA_DIR}/converted8/_work/staged-6/links.jsonl")) if x["source"] == "published-copy"}
    for n, pc in zip(*pi214.values()):
        if n in copied: add("sa", n, c2p214.get(pc), "published_236")
    # b) bare-street fix: the old linker's number+directional-only bare links are superseded; moved/dropped published permits
    fixed = {json.loads(l)["permit_number"]: json.loads(l) for l in open(f"{N}/xmethod/bare_dir_fix.jsonl")}
    for n, x in fixed.items():
        d = links[("sa", n)]
        for p in list(d):
            d[p] -= {"published_236", "published_202"} | {m for m in d[p] if m.startswith("sa_linker:bare")}
            if not d[p]: del d[p]
        if x["class"] == "wrong_move": add("sa", n, x["right_pid"], "published_236")
    for l in open(f"{N}/xmethod/drop-published-permits.tsv"):
        p, n = l.rstrip("\n").split("\t")
        if n not in fixed:
            links[("sa", n)].get(p, set()).difference_update({"published_236", "published_202"})
            links[("sa", n)] = collections.defaultdict(set, {q: m for q, m in links[("sa", n)].items() if m})
    # a2) the unit copy is the same record as on its master: not a second parcel claim
    for n, up in copied.items():
        d = links.get(("sa", n))
        if d and up in d and any("published_236" in m for q, m in d.items() if q != up): del d[up]
    # a3) dropped (pid, permit) pairs lose all published evidence, including the published class-A / rename relinks
    for l in open(f"{N}/xmethod/drop-published-permits.tsv"):
        p, n = l.rstrip("\n").split("\t")
        if n not in fixed and p in links.get(("sa", n), {}): del links[("sa", n)][p]
    # a4) Oracle ruling: 541562 dropped from 3b
    for k, d in links.items():
        if "541562" in d:
            d["541562"] = {m for m in d["541562"] if not m.startswith("situs_bxcomat_unique")}
            if not d["541562"]: del d["541562"]
    # c) a link to a parcel that is not in the County group (retired) is no evidence of another parcel
    c7 = set(map(str, pq.read_table(f"{DATA_DIR}/atlas/county7/county_property.parquet", columns=["parcel_identifier"]).column(0).to_pylist()))
    for k, d in links.items():
        for p in [p for p in d if p not in c7 and not any(m.startswith("published_") for m in d[p])]: del d[p]
    # legal-relink candidates that fail their own street check are never in the staged legal links used here (rule: excluded)

    # ---- part 7 staged keys ----
    staged = collections.defaultdict(set)
    for x in map(json.loads, open(f"{W10}/bx7/links-part7-sa-all.jsonl")): staged[("sa", x["ap_number"])].add(x["rule"])
    for x in map(json.loads, open(f"{W10}/bx7/links-part7-buildsa-all.jsonl")): staged[("bsa", x["ap_number"])].add(x["rule"])
    for c in ("leonvalley", "olmospark-redo", "liveoak", "alamoheights", "windcrest", "cibolo", "helotes"):
        f = f"{N}/mgo-{c}/p7/links.jsonl"
        if os.path.exists(f):
            for x in map(json.loads, open(f)): staged[("lv" if c == "leonvalley" else f"mgo:{c.replace('-redo', '')}", x["permit_number"])].add(x["rule"])
    for r in csv.DictReader(open(f"{N}/lv2124/p7/links.csv")): staged[("lv", r["ap_number"])].add(r["rule"])
    for x in map(json.loads, open(f"{N}/converse/p7/links.jsonl")): staged[("converse", x["permit_number"])].add(x["rule"])

    # ---- 2026-12-01 gap staging (Fair Oaks Ranch item 1345, Balcones Heights re-run, Converse 2022..2025-09-08 backfill) ----
    # #249 published evidence for these sources (base is #249, not #236), every link source held for them, and the staged keys.
    GH = os.environ.get("GAPS", f"{N}/gaps2")
    p249 = pq.read_table(f"{DATA_DIR}/converted11/publish/pi-pr7/tables/property_improvement/part-00000.parquet",
                         columns=["permit_number", "request_identifier", "source_http_request", "property_cid"]).to_pydict()
    c2p249 = {}
    for r in csv.reader(open(f"{DATA_DIR}/atlas/county7/situs.tsv"), delimiter="\t"):
        if len(r) >= 4: c2p249[r[3]] = r[2]
    G249 = {"fairoaksranch.gov": "for", "bhtx.gov": "bh", "cloudpermit.com": "bh", "ci-converse-tx.smartgovcommunity.com": "converse"}
    for n, r, s, pc in zip(*p249.values()):
        ns = next((v for k, v in G249.items() if k in (s or "")), None)
        if ns: add(ns, n or r, c2p249.get(pc), "published_249")
    for f in ("bexar-candidate-fair-oaks-ranch.jsonl", "bexar-candidate-fair-oaks-ranch-pass2.jsonl"):
        for x in map(json.loads, open(f"{IN_DIR}/part5/candidate-afc2abf4/{f}")):
            add("for", x["property_improvement"]["permit_number"], x["bcad_prop_id"], "for_candidate:" + x["rule"])
    for x in map(json.loads, open(f"{GH}/for/fair_oaks_ranch_1345.jsonl")):
        add("for", x["property_improvement"]["permit_number"], x["bcad_prop_id"], "for_1345:" + x["rule"]); staged[("for", x["property_improvement"]["permit_number"])].add(x["rule"])
    for x in map(json.loads, open(f"{IN_DIR}/next/suburbs/in/balcones_heights_permits.jsonl")):
        add("bh", x["permit_number"], x["bcad_property_id"], "bh_sender:" + x["link_method"])
    for x in map(json.loads, open(f"{GH}/bh/staged/bh_v3.jsonl")):
        add("bh", x["permit_number"], x["bcad_property_id"], "bh_rerun:" + x["link_method"])
    for x in map(json.loads, open(f"{GH}/bh/staged/bh_gap_new.jsonl")):
        staged[("bh", x["permit_number"])].add(x["link_method"])
    cf = f"{GH}/converse/links.jsonl"
    if os.path.exists(cf):
        for x in map(json.loads, open(cf)):
            add("converse", x["permit_number"], x["pid"], "converse_backfill:" + x["rule"]); staged[("converse", x["permit_number"])].add(x["rule"])

    # ---- 2026-12-01 Helotes (MGO JID 159): one-edit links (sfx and p7 keys are in the city lists above; BxCoMAT gave 0, #249 has none) ----
    for x in map(json.loads, open(f"{N}/mgo-helotes/oneedit/links.jsonl")): add("mgo:helotes", x["permit_number"], x["bcad_prop_id"], "mgo:" + x["rule"])

    conf = []
    for k, d in links.items():
        if len(d) > 1:
            conf.append({"ns": k[0], "permit": k[1], "parcels": {p: sorted(m) for p, m in d.items()}, "staged_part7": k in staged,
                         "staged_rules": sorted(staged.get(k, ())), "published_236": any("published_236" in m for m in d.values()),
                         "reason": "cross_method_conflict"})
    st = collections.Counter((x["ns"].split(":")[0], x["staged_part7"]) for x in conf)
    pairs = collections.Counter(tuple(sorted({m.split(":")[0] for ms in x["parcels"].values() for m in ms})) for x in conf if x["staged_part7"])
    with open(f"{OUT}/cross_method_conflicts.jsonl", "w") as f:
        for x in conf: f.write(json.dumps(x) + "\n")
    pubm = collections.Counter(m for d in links.values() for ms in d.values() for m in ms if m.startswith("published_"))
    rep = {"published_keys": dict(pubm), "keys": len(links), "conflicts": len(conf), "by_ns_staged": {f"{a}|staged={b}": v for (a, b), v in sorted(st.items())},
           "staged_conflict_method_sets": {"+".join(k): v for k, v in pairs.most_common()}}
    json.dump(rep, open(f"{OUT}/summary.json", "w"), indent=1); print(json.dumps(rep, indent=1))


# ---- audit-amb188: was audit_amb188.py
def cmd_audit_amb188():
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


# ---- remove-amb188: was amb188_remove.py
def cmd_remove_amb188():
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


COMMANDS = {
    'cross-method-sweep': cmd_cross_method_sweep,
    'audit-amb188': cmd_audit_amb188,
    'remove-amb188': cmd_remove_amb188,
}
HELP = {
    'audit-amb188': 'audit-amb188: audit the #188 shared-campus point-in-parcel links',
    'remove-amb188': 'remove-amb188: the published rows to remove after the audit',
}


def _call(name, *args):
    """Run subcommand <name> in this process with <args> as its command line."""
    saved = sys.argv
    sys.argv = [f"{saved[0]} {name}", *map(str, args)]
    try:
        COMMANDS[name]()
    finally:
        sys.argv = saved


def main():
    """Run one subcommand with the arguments the separate script took: <this file> <subcommand> <args...>."""
    if len(sys.argv) < 2 or sys.argv[1] not in COMMANDS:
        print(__doc__.strip() + "\n\nsubcommands:", file=sys.stderr if len(sys.argv) < 2 else sys.stdout)
        for n, f in COMMANDS.items():
            d = (HELP.get(n) or f.__doc__ or "").strip().splitlines()
            print(f"  {n:22s} {d[0] if d else ''}", file=sys.stderr if len(sys.argv) < 2 else sys.stdout)
        sys.exit(0 if len(sys.argv) > 1 and sys.argv[1] in ("-h", "--help") else 2)
    name = sys.argv.pop(1)
    sys.argv[0] = f"{sys.argv[0]} {name}"
    COMMANDS[name]()


if __name__ == "__main__":
    main()
