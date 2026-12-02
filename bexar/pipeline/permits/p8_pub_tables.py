"""Part 8: the published PI tables the builds dedupe against = merged #257 (pi-pr7 tables) minus the rows the
Oracle rulings take off (published_remove_shared_campus + published_remove, matched as final_relink_stage.py does:
San Antonio legacy records by (permit number, parcel id)). One row per (property, record) from
property_has_property_improvement, so shared records count on every property.
Writes:
  $BEXAR_DATA_DIR/atlas/pi257/{property_improvement,parcel}.parquet      (staged-sources BEXAR_PUBLISHED_PI_DIR, converse)
  $BEXAR_DATA_DIR/atlas/county8/  = county7 links + pi_property_improvement.parquet (sa-permits dedupe)
  $BEXAR_DATA_DIR/converted12/_work/drop-published-permits.tsv          (finalize --drop-published-permits)
"""
import collections, json, os
import pyarrow as pa, pyarrow.parquet as pq, pyarrow.compute as pc

DATA_DIR = os.environ["BEXAR_DATA_DIR"]
IN_DIR = os.environ["BEXAR_IN_DIR"]
H = os.path.expanduser("~"); N = f"{IN_DIR}/next"; SA = "legacypermitdataportal.sanantonio.gov"
T = f"{DATA_DIR}/converted11/publish/pi-pr7/tables"
R = json.load(open(f"{N}/legal-relink-prov/run/oracle/rulings.json"))
camp = {(x["permit_number"], x["pid"]) for x in R["published_remove_shared_campus"]["rows"]}
prem = {(x["permit"], x["pid"]) for x in R["published_remove"]}
# Oracle ruling 3 (BH): published records that get a final_inspection_date are dropped here and re-added by the
# staged-sources track (prestaged bh-updates) with the date set; matched by number on Balcones Heights packet URLs.
BH = "bhtx.gov/"
replace = {x["permit_number"] for x in map(json.loads, open(f"{N}/gaps4/bh/bh_updates.jsonl")) if x["target"] == "base_257"}

par = pq.read_table(f"{T}/parcel", columns=["property_cid", "parcel_identifier"])
c2p = dict(zip(par["property_cid"].to_pylist(), map(str, par["parcel_identifier"].to_pylist())))
pi = pq.read_table(f"{T}/property_improvement")
idx = {c: i for i, c in enumerate(pi["cid"].to_pylist())}
nums = pi["permit_number"].to_pylist(); rids = pi["request_identifier"].to_pylist(); shr = pi["source_http_request"].to_pylist()
rel = pq.read_table(f"{T}/property_has_property_improvement", columns=["to_cid", "property_cid"]).to_pydict()

take, pcs, drops, removed, replaced = [], [], set(), collections.Counter(), []
for to, prop in zip(rel["to_cid"], rel["property_cid"]):
    i = idx[to]; n = str(nums[i] or rids[i]).strip(); p = c2p[prop]
    if SA in (shr[i] or "") and ((n, p) in camp or (n, p) in prem):
        removed["campus" if (n, p) in camp else "published_remove"] += 1
        drops.add((p, str(nums[i]).strip()))
        continue
    if BH in (shr[i] or "") and n in replace:
        removed["bh_replace"] += 1; drops.add((p, n)); replaced.append({"pid": p, "record": pi.slice(i, 1).to_pylist()[0]})
        continue
    take.append(i); pcs.append(prop)
full = pi.take(pa.array(take)).set_column(pi.schema.get_field_index("property_cid"), "property_cid", pa.array(pcs))
kept_props = set(pcs)

os.makedirs(f"{DATA_DIR}/atlas/pi257", exist_ok=True)
pq.write_table(full.select(["permit_number", "request_identifier", "source_http_request", "permit_issue_date", "property_cid"]),
               f"{DATA_DIR}/atlas/pi257/property_improvement.parquet")
pq.write_table(par.filter(pc.is_in(par["property_cid"], pa.array(sorted(kept_props)))),
               f"{DATA_DIR}/atlas/pi257/parcel.parquet")
C7, C8 = f"{DATA_DIR}/atlas/county7", f"{DATA_DIR}/atlas/county8"
os.makedirs(C8, exist_ok=True)
for f in os.listdir(C7):
    if f != "pi_property_improvement.parquet" and not os.path.exists(f"{C8}/{f}"):
        os.symlink(f"{C7}/{f}", f"{C8}/{f}")
pq.write_table(full, f"{C8}/pi_property_improvement.parquet")
os.makedirs(f"{DATA_DIR}/converted12/_work", exist_ok=True)
with open(f"{DATA_DIR}/converted12/_work/drop-published-permits.tsv", "w") as f:
    for p, n in sorted(drops):
        f.write(f"{p}\t{n}\n")
json.dump(replaced, open(f"{DATA_DIR}/converted12/_work/bh-replaced.json", "w"), indent=1)
print(json.dumps({"rows_in": len(rel["to_cid"]), "rows_kept": len(take), "removed": dict(removed), "drop_lines": len(drops),
                  "properties_before": len(set(rel["property_cid"])), "properties_after": len(kept_props)}))
