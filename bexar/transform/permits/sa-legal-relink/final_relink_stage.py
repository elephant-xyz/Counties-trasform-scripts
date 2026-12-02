"""Final SA legal relink staging over the base PR tables (pi-pr7), with Oracle rulings, all staged gap sources,
and the projected Bexar permit % (denominator 752,257 as in the PR bodies).
usage: final_relink_stage.py <run dir>"""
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
