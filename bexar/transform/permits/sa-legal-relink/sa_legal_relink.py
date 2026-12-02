"""SA legal-description relink: score the pull, net it over #249, and the final staging.
usage: sa_legal_relink.py <subcommand> <args>"""
import sys
import types


def _ns(d):
    """A library section's names as attributes (what `import <section>` gave before)."""
    return types.SimpleNamespace(**{k: v for k, v in d.items() if not k.startswith('__')})


# ---- analyze (library): was analyze.py
def _lib_analyze():
    """Score the full legal-description pull (sample + full raw files).
Rules: portal legal(s) for the permit's related parcels normalize to exactly one whole-lot
'NCB n BLK b LOT l' key; that key maps to exactly one BCAD PID; and the BCAD situs street matches the
permit street (dirs/suffixes/highway words ignored, spaces collapsed, two documented renames).
A linked address links every pool permit at that address. First permit = PID not in #202 and not in part 5.
Usage: python sa_legal_relink.py analyze --base-dir <dir> [--stage]   (--stage writes <dir>/stage/)"""
    import json, gzip, re, sys, collections, math, random, os, argparse
    sys.path.insert(1, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "..", "capture", "permits", "sa-legal-relink"))
    import legal_pull  # the capture module: its addr and legal_norm sections
    _norm = legal_pull.legal_norm.norm
    C1, C2 = legal_pull.addr.C1, legal_pull.addr.C2
    L = None  # <base>/data/, set in __main__


    def norm(s):
        if not s: return None
        s = re.sub(r'\b(N?CB|BLK|BLOCK|LOT)\s*:', r'\1 ', s.upper())  # 'NCB: 17685 BLK: 35 LOT: 19'
        return _norm(s)


    DROP = set(C2.values()) | {'LOOP', 'INTERSTATE', 'IH', 'HWY', 'HIGHWAY', 'US', 'STATE', 'FM', 'SH', 'HISTORIC',
                               'EXPY', 'FWY', 'PKWY'}
    RENAME = {'ATANDTCENTER': 'FROSTBANKCENTER', 'ATTCENTER': 'FROSTBANKCENTER', 'ENRIQUEMBARRERA': 'OLD90'}


    def street(s):
        """Street name only (no house number): drop directionals and highway words, drop a trailing suffix."""
        t = [x.replace('.', '') for x in (s or '').upper().replace('AT&T', 'ATT').replace(',', ' ').split()]
        t = [x for x in t if x and x not in DROP]
        out = set()
        while t:
            k = ''.join(t).replace('OLDHWY90', 'OLD90'); out.add(RENAME.get(k, k))
            if len(t) > 1 and t[-1] in C1: t = t[:-1]   # also try without trailing suffixes ('MEADOW BEND DR')
            else: break
        return out


    def situs_street(s):
        s = (s or '').split(',')[0]
        s = re.sub(r'^\s*[0-9]+(-[0-9]+)?[A-Z]?\s+', '', s)
        s = re.sub(r'\s+SAN ANTONIO$', '', s.strip())
        s = re.sub(r'\b(%s)\s+[0-9]+[A-Z]?$' % '|'.join(sorted(set(C1.values()) - DROP - {'RTE'})), r'\1', s)  # unit after suffix: 'MILITARY DR 7'
        return street(s)


    def portal_legals(r):
        out = []
        for o in r.get('out', []):
            t = re.sub(r'^.*Notices/Parcel Details\s*', '', o.get('legal', ''))
            t = re.sub(r'\s*Legal Desc\s*$', '', t).strip().lstrip('"').strip()
            if t: out.append(t)
        return out


    def wilson(k, n, z=1.96):
        if not n: return (0, 0)
        p = k / n; d = 1 + z * z / n; c = p + z * z / (2 * n); h = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n))
        return ((c - h) / d, (c + h) / d)


    def main(stage):
        idx = collections.defaultdict(set)
        for l in gzip.open(L + 'bcad_legal.jsonl.gz', 'rt'):
            p, s = json.loads(l)
            k = norm(s) if s and s != '__ERR__' else None
            if k: idx[k].add(p)
        need = set()
        recs = []
        for fn in ['raw.jsonl', 'raw_full.jsonl']:
            if os.path.exists(L + fn):
                for l in open(L + fn): recs.append(json.loads(l))
        # pool rows by address
        by = collections.defaultdict(list); ap_addr = {}; prow = {}
        for l in gzip.open(L + 'pool.jsonl.gz', 'rt'):  # unmatched pool, token and geo links already removed
            r = json.loads(l)
            k = (r['street_key_raw'], r['zip']); by[k].append(r['ap_number']); ap_addr[r['ap_number']] = k; prow[r['ap_number']] = r
        hold = {}
        for fn in ['sample_holdout.jsonl', 'holdout_full.jsonl']:
            if os.path.exists(L + fn):
                for l in open(L + fn): r = json.loads(l); hold[r['ap']] = r['pid']
        cands = []
        for r in recs:
            legs = portal_legals(r)
            keys = {norm(x) for x in legs}
            if not legs or None in keys or len(keys) != 1: continue
            pids = idx.get(next(iter(keys)), set())
            if len(pids) == 1: cands.append((r, legs[0], next(iter(keys)), next(iter(pids)))); need.add(next(iter(pids)))
        situs = {}
        for l in gzip.open(L + 'bcad_situs.jsonl.gz', 'rt'):
            p, s = json.loads(l)
            if p in need: situs[p] = s
        base = set(x.strip() for x in gzip.open(L + 'permit_pids_202.txt.gz', 'rt'))
        part5 = set(x.strip() for x in open(L + 'part5-first-permit-prop-ids.txt'))
        c = {s: collections.Counter() for s in ['pool', 'holdout']}
        for r in recs:
            s = 'holdout' if r['set'] in ('holdout', 'sample_holdout') else 'pool'
            c[s]['done'] += 1
            if r.get('err'): c[s]['err:' + r['err']] += 1
            elif not r.get('out'): c[s]['no_parcel'] += 1
            elif not portal_legals(r): c[s]['parcel_no_legal'] += 1
            else: c[s]['has_legal'] += 1
        links = []; hold_res = []; fp = set(); lk_addr = set()
        for r, leg, key, pid in cands:
            s = 'holdout' if r['set'] in ('holdout', 'sample_holdout') else 'pool'
            c[s]['one_to_one'] += 1
            if s == 'pool':
                pr = prow.get(r['ap'])
                if not pr: c[s]['not_in_pool'] += 1; continue
                ps = street(' '.join(x for x in [pr['predir'], pr['street_name'], pr['suffix'], pr['postdir']] if x))
            else:
                rt = r.get('rowtext', '').split('\t')
                ps = street(' '.join(rt[4:8]) if len(rt) > 8 else '')
            ss = situs_street(situs.get(pid, ''))
            if not (ps & ss): c[s]['street_mismatch'] += 1; continue
            c[s]['linked'] += 1
            if s == 'holdout':
                same = hold.get(r['ap']) == pid; c[s]['hold_same' if same else 'hold_diff'] += 1
                hold_res.append({'ap': r['ap'], 'pid': pid, 'pid188': hold.get(r['ap']), 'same': same, 'legal': leg})
                continue
            addr = ap_addr[r['ap']]
            if addr in lk_addr: continue
            lk_addr.add(addr)
            first = pid not in base and pid not in part5
            if first: fp.add(pid); c[s]['first_permit_addr'] += 1
            for ap in by[addr]:
                links.append({'ap_number': ap, 'bcad_prop_id': pid, 'rule': 'sa-legacy-legal-ncb-blk-lot',
                              'legal': leg, 'key': key, 'permit_address': ' '.join(addr).strip(), 'bcad_situs': situs.get(pid, ''),
                              'probe_ap': r['ap'], 'first_permit': first})
        hs, hn = c['holdout']['hold_same'], c['holdout']['linked']
        res = {'pool': dict(c['pool']), 'holdout': dict(c['holdout']), 'holdout_same_rate': round(hs / hn, 4) if hn else None,
               'holdout_wilson95': [round(x, 4) for x in wilson(hs, hn)], 'linked_addresses': len(lk_addr),
               'linked_permit_rows': len(links), 'first_permit_props_vs_202_and_part5': len(fp),
               'pool_addresses_total': len(by)}
        print(json.dumps(res, indent=1))
        if stage:
            d = os.path.join(os.path.dirname(L.rstrip('/')), 'stage') + '/'; os.makedirs(d, exist_ok=True)
            with gzip.open(d + 'links-sa-legacy-legal.jsonl.gz', 'wt') as f:
                for x in links: f.write(json.dumps(x) + '\n')
            open(d + 'first-permit-prop-ids.txt', 'w').write(''.join(p + '\n' for p in sorted(fp)))
            with open(d + 'holdout.jsonl', 'w') as f:
                for x in hold_res: f.write(json.dumps(x) + '\n')
            json.dump(res, open(d + 'counts.json', 'w'), indent=1)
            fpl = [x for x in links if x['first_permit']]
            seen = set(); uniq = [x for x in fpl if not (x['bcad_prop_id'] in seen or seen.add(x['bcad_prop_id']))]
            rv = random.Random(188).sample(uniq, min(20, len(uniq)))
            with open(d + 'review20.jsonl', 'w') as f:
                for x in rv: f.write(json.dumps(x) + '\n')
        return res


    def _main():
        nonlocal L
        a = argparse.ArgumentParser(); a.add_argument('--base-dir', required=True); a.add_argument('--stage', action='store_true')
        args = a.parse_args()
        L = os.path.join(os.path.abspath(args.base_dir), 'data') + '/'
        main(args.stage)
    return _ns(locals())


analyze = _lib_analyze()


# ---- net249: was legal_prov_net.py
def cmd_net249():
    """SA legal relink net over #249, Oracle ruling 2026-12-02 (T-afc2abf4):
- published = SA legacy publications only (source + permit number) in #202 and #249; another source's same number is a collision
  and does not block the SA link;
- precision gate: legal links vs the latest SA publication of the same permit (#249, else #202), minus permits #249 got from the part 7
  legal relink (> 2% disagreement fails); #202-only and #249-only rates are reported too;
- printed-number rule: a link whose printed house number is not the legal account's situs number is kept only when no county7
  account on the same street (directionals and ZIPs must agree when both have one) holds the printed number (the printed address stays in provenance);
- drop cross-method conflicts and pids not in county7; first permit = pid with no #249 permit, not first in another staged set.
usage: sa_legal_relink.py net249 <run dir> <sweep dir>"""
    import collections, duckdb, gzip, json, os, re, sys
    import pyarrow.parquet as pq
    DATA_DIR = os.environ["BEXAR_DATA_DIR"]
    IN_DIR = os.environ["BEXAR_IN_DIR"]
    H = os.path.expanduser("~"); D, X = sys.argv[1], sys.argv[2]; N = f"{IN_DIR}/next"
    street, situs_street = analyze.street, analyze.situs_street
    links = [json.loads(l) for l in gzip.open(f"{D}/stage/links-sa-legacy-legal.jsonl.gz", "rt")]
    SA = "legacypermitdataportal.sanantonio.gov"


    def sa_pub(v):
        t = pq.read_table(f"{DATA_DIR}/atlas/{v}/property_improvement.parquet", columns=["permit_number", "request_identifier", "source_http_request", "property_cid"]).to_pydict()
        pr = pq.read_table(f"{DATA_DIR}/atlas/{v}/parcel.parquet", columns=["property_cid", "parcel_identifier"]).to_pydict()
        cp = dict(zip(pr["property_cid"], map(str, pr["parcel_identifier"])))
        out = collections.defaultdict(set)
        for n, r, s, pc in zip(*t.values()):
            if SA in (s or ""): out[str(n or r).strip()].add(cp.get(pc))
        return out


    p202, p249 = sa_pub("pi202"), sa_pub("pi249")
    legal7 = {json.loads(l)["ap_number"] for l in open(f"{N}/legal-relink-partial/run/p7/links-legal-partial.jsonl")}
    perm = {r[0] for r in duckdb.connect(f"{N}/gaps2/baseline/base.duckdb", read_only=True).execute("select pid from permitted").fetchall()}
    XC = {c["permit"] for c in map(json.loads, open(f"{X}/cross_method_conflicts.jsonl")) if c["ns"] == "sa"}
    c7 = set(map(str, pq.read_table(f"{DATA_DIR}/atlas/county7/county_property.parquet", columns=["parcel_identifier"]).column(0).to_pylist()))
    other = {"1358979", "1382625", "1382626", "1382627", "1196490", "252369", "254539", "257648",
             "355003", "355021", "355037", "355038", "355075", "358243"}
    other |= {json.loads(l)["bcad_prop_id"] for l in open(f"{N}/mgo-helotes/p7/links.jsonl")}
    # county7 situs index: (house number, street key) -> pids
    DIRS = {"N", "S", "E", "W", "NE", "NW", "SE", "SW"}
    dirs = lambda a: {t.strip(".,") for t in (a or "").upper().split()} & DIRS
    szip = {}; sdir = {}  # pid -> directionals in its situs (a different directional is a different street)
    num_idx = collections.defaultdict(set); NUM = re.compile(r"^\s*([0-9]+)(?:-([0-9]+))?[A-Z]?\s")
    for line in open(f"{DATA_DIR}/atlas/county7/situs.tsv"):
        a, z, p, _ = line.rstrip("\n").split("\t"); m = NUM.match(a + " "); sdir[p] = dirs(a); szip[p] = z
        if m:
            for k in situs_street(a): num_idx[(int(m.group(1)), k)].add(p)


    def num_class(x):
        m = re.match(r"^\s*([0-9]+)\b", x["permit_address"]); s = NUM.match((x["bcad_situs"] or "") + " ")
        if not m: return "printed_no_number"
        n = int(m.group(1))
        if s and int(s.group(1)) <= n <= int(s.group(2) or s.group(1)): return "same_number"
        pst = street(re.sub(r"^\s*[0-9]+[A-Z]?\s+", "", x["permit_address"]).rsplit(" ", 1)[0] if re.search(r" [0-9]{5}$", x["permit_address"]) else re.sub(r"^\s*[0-9]+[A-Z]?\s+", "", x["permit_address"]))
        pd = dirs(x["permit_address"]); pz = (re.search(r" ([0-9]{5})$", x["permit_address"]) or [None, None])[1]
        holders = {h for h in set().union(*(num_idx.get((n, k), set()) for k in pst)) - {x["bcad_prop_id"]} if not (pd and sdir.get(h) and pd != sdir[h]) and not (pz and szip.get(h) and pz != szip[h])}
        return "printed_number_held_elsewhere" if holders else "printed_number_rule"


    prec = {k: collections.Counter() for k in ("vs_202", "vs_249_non_legal", "vs_latest_non_legal")}; disagree = []
    c = collections.Counter(); keep = []; ncls = collections.Counter(); ncls_addr = collections.Counter(); seen_probe = {}
    for x in links:
        n, p = x["ap_number"], x["bcad_prop_id"]
        for k, pub in (("vs_202", p202), ("vs_249_non_legal", p249)):
            if n in pub and not (k == "vs_249_non_legal" and n in legal7):
                ok = p in pub[n]; prec[k]["same" if ok else "diff"] += 1
                if not ok and k == "vs_202": disagree.append({"permit": n, "legal_pid": p, "published_202": sorted(pub[n]), "permit_address": x["permit_address"], "bcad_situs": x["bcad_situs"]})
        if n not in legal7 and (n in p249 or n in p202):
            prec["vs_latest_non_legal"]["same" if p in (p249.get(n) or p202[n]) else "diff"] += 1
        cls = seen_probe.setdefault(x["probe_ap"], num_class(x)); ncls[cls] += 1
        if n in XC: c["cross_method_conflict"] += 1; continue
        if n in p249: c["already_sa_in_249"] += 1; continue
        if p not in c7: c["pid_not_in_county7"] += 1; continue
        if cls == "printed_number_held_elsewhere": c["printed_number_held_elsewhere"] += 1; continue
        keep.append({**x, "number_rule": cls})
    for p, cls in seen_probe.items(): ncls_addr[cls] += 1
    props = {x["bcad_prop_id"] for x in keep}; fp = props - perm; net = fp - other
    rate = lambda k: round(prec[k]["diff"] / max(1, sum(prec[k].values())), 4)
    res = {"counts": dict(c), "kept_permits": len(keep), "properties": len(props), "first_vs_249": len(fp),
           "net_first_after_other_staged": len(net), "precision": {k: dict(v) | {"disagree_rate": rate(k)} for k, v in prec.items()},
           "gate_2pct": "PASS" if rate("vs_latest_non_legal") <= 0.02 else "FAIL",
           "number_class_permit_rows": dict(ncls), "number_class_addresses": dict(ncls_addr),
           "kept_by_number_rule": dict(collections.Counter(x["number_rule"] for x in keep)),
           "kept_printed_number_rule_addresses": len({x["probe_ap"] for x in keep if x["number_rule"] == "printed_number_rule"})}
    print(json.dumps(res, indent=1))
    os.makedirs(f"{D}/net249", exist_ok=True)
    with open(f"{D}/net249/links.jsonl", "w") as f:
        for x in keep: f.write(json.dumps({**x, "first_net": x["bcad_prop_id"] in net}) + "\n")
    with open(f"{D}/net249/disagree_vs_202.jsonl", "w") as f:
        for x in disagree: f.write(json.dumps(x) + "\n")
    open(f"{D}/net249/first_permit_net.txt", "w").write("\n".join(sorted(net, key=int)) + "\n")
    json.dump(res, open(f"{D}/net249/summary.json", "w"), indent=1)


# ---- final-stage: was final_relink_stage.py
def cmd_final_stage():
    """Final SA legal relink staging over the base PR tables (pi-pr7), with Oracle rulings, all staged gap sources,
and the projected Bexar permit % (denominator 752,257 as in the PR bodies).
usage: sa_legal_relink.py final-stage <run dir>"""
    import collections, gzip, json, os, sys
    import pyarrow.parquet as pq
    DATA_DIR = os.environ["BEXAR_DATA_DIR"]
    IN_DIR = os.environ["BEXAR_IN_DIR"]
    H = os.path.expanduser("~"); D = sys.argv[1]; N = f"{IN_DIR}/next"
    SA = "legacypermitdataportal.sanantonio.gov"; DEN = 752257
    T = f"{DATA_DIR}/converted11/publish/pi-pr7/tables"
    R = json.load(open(f"{N}/legal-relink-prov/run/oracle/rulings.json"))

    par = pq.read_table(f"{T}/parcel", columns=["property_cid", "parcel_identifier"]).to_pydict()
    c2p = dict(zip(par["property_cid"], map(str, par["parcel_identifier"])))
    # one PI record can serve several properties (shared records), so properties come from property_has_property_improvement
    pi = pq.read_table(f"{T}/property_improvement", columns=["permit_number", "request_identifier", "source_http_request", "cid"]).to_pydict()
    pinfo = {cid: (str(n or r).strip(), SA in (s or "")) for n, r, s, cid in zip(*pi.values())}
    rel = pq.read_table(f"{T}/property_has_property_improvement", columns=["to_cid", "property_cid"]).to_pydict()
    rows_by_pid = collections.Counter(); sa_nums = set()
    camp = {(x["permit_number"], x["pid"]) for x in R["published_remove_shared_campus"]["rows"]}
    prem = {(x["permit"], x["pid"]) for x in R["published_remove"]}
    removed = collections.Counter()
    for to, pc in zip(rel["to_cid"], rel["property_cid"]):
        n, is_sa = pinfo[to]; p = c2p.get(pc); k = (n, p)
        if is_sa and (k in camp or k in prem):
            removed["campus" if k in camp else "published_remove"] += 1; continue
        rows_by_pid[p] += 1
        if is_sa: sa_nums.add(n)
    base_pids = set(c2p.values())
    after_rm = {p for p, c in rows_by_pid.items() if c > 0}
    lost = sorted(base_pids - after_rm, key=int)

    # final relink links
    drop_nums = {n for v in R["new_dropped"].values() for n in v}
    L = [json.loads(l) for l in open(f"{D}/net249/links.jsonl")]
    c = collections.Counter(); keep = []
    for x in L:
        n = x["ap_number"]
        if n in drop_nums: c["oracle_new_dropped"] += 1; continue
        if n in sa_nums: c["already_sa_in_base"] += 1; continue
        keep.append(x)
    relink_pids = {x["bcad_prop_id"] for x in keep}

    # staged gap sources (after the base PR)
    def jl(p): return [json.loads(l) for l in open(p) if l.strip()]
    src = {
        "FOR 1345": [x["pid"] for x in json.load(open(f"{N}/gaps2/for/links.json")) if x.get("pid")],
        "Balcones Heights": [x["bcad_property_id"] for x in jl(f"{N}/gaps2/bh/staged/bh_gap_new.jsonl")],
        "Converse": [x["pid"] for x in jl(f"{N}/gaps2/converse/links.jsonl")],
        "Helotes MGO": [x["bcad_prop_id"] for x in jl(f"{N}/mgo-helotes/p7/links.jsonl")],
        "OSSF delta": [x["bcad_prop_id"] for x in jl(f"{N}/ossf/delta-20261202/bexar-ossf-ossf_delta.jsonl")],
        "COSA Demo_Permits": [x["bcad_prop_id"] for x in jl(f"{N}/gaps3/demo_staged.jsonl")],
        "TCEQ PST": [x["bcad_prop_id"] for x in jl(f"{N}/gaps3/pst_staged.jsonl")],
        # Oracle rulings 2-4 (2026-12-02)
        "BH inspection/fee lines": [x["bcad_property_id"] for x in jl(f"{N}/gaps4/bh/bh_new.jsonl")],
        "RRC live permits": [x["bcad_prop_id"] for x in jl(f"{N}/rrc-recent/rrc_recent_staged.jsonl") if x["bcad_prop_id"]],
        "OSSF daily": [x["bcad_prop_id"] for x in jl(f"{N}/ossf/daily/ossf_daily_staged.jsonl")],
    }
    per = {}; covered = set(after_rm)
    first_relink = relink_pids - covered
    covered |= relink_pids
    for k, v in src.items():
        s = set(map(str, v)); per[k] = {"records": len(v), "properties": len(s), "first_vs_base": len(s - after_rm), "new_in_order": len(s - covered)}
        covered |= s
    gap_first = set().union(*(set(map(str, v)) for v in src.values())) - after_rm
    res = {
        "base": {"properties": len(base_pids), "pct": round(100 * len(base_pids) / DEN, 2)},
        "removals": {"rows": dict(removed), "properties_lost": lost},
        "after_removals": len(after_rm),
        "relink": {"input_links": len(L), "dropped": dict(c), "kept_permits": len(keep), "properties": len(relink_pids),
                   "first_vs_base_after_removals": len(first_relink)},
        "gap_sources": per, "gap_first_vs_base_total": len(gap_first),
        "final_properties": len(covered), "final_pct": round(100 * len(covered) / DEN, 2),
        "net_change": len(covered) - len(base_pids), "denominator": DEN,
    }
    print(json.dumps(res, indent=1))
    os.makedirs(f"{D}/final", exist_ok=True)
    with open(f"{D}/final/links-sa-legacy-legal-final.jsonl", "w") as f:
        for x in keep: f.write(json.dumps({**x, "first_final": x["bcad_prop_id"] in first_relink}) + "\n")
    json.dump(res, open(f"{D}/final/summary.json", "w"), indent=1)


COMMANDS = {
    'analyze': analyze._main,
    'net249': cmd_net249,
    'final-stage': cmd_final_stage,
}
HELP = {
    'analyze': 'analyze --base-dir <dir> [--stage]: score the legal-description pull',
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
