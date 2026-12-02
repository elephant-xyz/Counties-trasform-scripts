"""Part 8: staged-sources config for the gap sources over merged #257 (Oracle rulings 2026-12-02).
Writes $BEXAR_DATA_DIR/converted12/_work/{staged-sources-8.json, bh_gap_new_p8.jsonl, bh_new_p8.jsonl, bh_3704_p8.jsonl}."""
import hashlib, json, os

DATA_DIR = os.environ["BEXAR_DATA_DIR"]
IN_DIR = os.environ["BEXAR_IN_DIR"]
H = os.path.expanduser("~"); N = f"{IN_DIR}/next"; W = f"{DATA_DIR}/converted12/_work"
sha = lambda p: hashlib.sha256(open(p, "rb").read()).hexdigest()
upd = {x["permit_number"]: x for x in map(json.loads, open(f"{N}/gaps4/bh/bh_updates.jsonl"))}

# BH packets: 3049 (staged gap) gets its printed final inspection date (Oracle: 2017-03-31, 4-24-2017 packet p.195)
n_set = 0
with open(f"{W}/bh_gap_new_p8.jsonl", "w") as f:
    for r in map(json.loads, open(f"{N}/gaps2/bh/staged/bh_gap_new.jsonl")):
        u = upd.get(r["permit_number"])
        if u and u["target"] == "staged_gap":
            r["final_inspection_date"] = u["final_inspection_date"]; n_set += 1
        f.write(json.dumps(r) + "\n")
assert n_set == 1, n_set

# BH new permits (inspection / CO lines): prestaged shape
with open(f"{W}/bh_new_p8.jsonl", "w") as f:
    for r in map(json.loads, open(f"{N}/gaps4/bh/bh_new.jsonl")):
        f.write(json.dumps({"bcad_prop_id": r["bcad_property_id"], "rule": r["link_method"],
                            "property_improvement": {**r["property_improvement"], "permit_required": True}}) + "\n")

# BH 3704 (#257 record): the published record with final_inspection_date set; p8_pub_tables.py drops the original
rep = json.load(open(f"{W}/bh-replaced.json"))
assert len(rep) == 1 and rep[0]["record"]["permit_number"] == "3704"
rec = {k: v for k, v in rep[0]["record"].items() if k not in ("cid", "property_cid", "data_group_cid") and v is not None}
rec["source_http_request"] = json.loads(rec["source_http_request"])
rec["final_inspection_date"] = upd["3704"]["final_inspection_date"]
with open(f"{W}/bh_3704_p8.jsonl", "w") as f:
    f.write(json.dumps({"bcad_prop_id": rep[0]["pid"], "rule": "bh-final-inspection-update", "property_improvement": rec}) + "\n")

# RRC W-1 detail pages: the lexicon url pattern has no query string; the query goes to multiValueQueryString (as Lytle)
import urllib.parse
with open(f"{W}/rrc_p8.jsonl", "w") as f:
    for r in map(json.loads, open(f"{N}/rrc-recent/rrc_recent_staged.jsonl")):
        u = r["property_improvement"]["source_http_request"]["url"]
        base, q = u.split("?", 1)
        r["property_improvement"]["source_http_request"] = {"method": "GET", "url": base,
            "multiValueQueryString": {k: [v] for k, v in urllib.parse.parse_qsl(q, keep_blank_values=True)}}
        f.write(json.dumps(r) + "\n")

pre = [("fair-oaks-ranch-1345", f"{N}/gaps2/for/fair_oaks_ranch_1345.jsonl"),
       ("bexar-ossf-delta-20261202", f"{N}/ossf/delta-20261202/bexar-ossf-ossf_delta.jsonl"),
       ("cosa-demo-permits", f"{N}/gaps3/demo_staged.jsonl"),
       ("tceq-pst", f"{N}/gaps3/pst_staged.jsonl"),
       ("rrc-w1-live", f"{W}/rrc_p8.jsonl"),
       ("balcones-heights-finals", f"{W}/bh_new_p8.jsonl"),
       ("balcones-heights-3704-final", f"{W}/bh_3704_p8.jsonl")]
if os.path.getsize(f"{N}/ossf/daily/ossf_daily_staged.jsonl"):
    pre.append(("bexar-ossf-daily", f"{N}/ossf/daily/ossf_daily_staged.jsonl"))
conv = json.load(open(f"{N}/gaps2/converse/sources.json"))["converse-smartgov"]
conv["published_pi"] = f"{DATA_DIR}/atlas/pi257"
cfg = {
    "prestaged": {"files": [{"source": s, "path": p, "sha256": sha(p)} for s, p in pre]},
    "balcones-heights-packets": {"permits": f"{W}/bh_gap_new_p8.jsonl", "receipts": f"{N}/gaps2/bh/raw/bh/packets/receipts.jsonl"},
    "mgo": {"cities": [{"name": "Helotes", "prefix": "HEL", "links": f"{N}/mgo-helotes/p7/links.jsonl",
                        "receipts": f"{N}/mgo-helotes/x/raw/helotes/receipts-helotes.jsonl", "raw": f"{N}/mgo-helotes/x/raw/helotes"}]},
    "converse-smartgov": conv,
}
json.dump(cfg, open(f"{W}/staged-sources-8.json", "w"), indent=1)
print(json.dumps({k: (v if k != "prestaged" else [x["source"] for x in v["files"]]) for k, v in cfg.items()})[:1500])
