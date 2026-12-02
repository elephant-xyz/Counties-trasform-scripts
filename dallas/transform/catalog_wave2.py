"""Record the wave-2 permit harvest in docs/dallas-sources.yaml (per-jurisdiction `wave2` block:
reported vs captured vs linked, exclusions, dedupe, link basis, status, and why anything is
unfinished, empty or not done). Reads work/wave2/link_summary.json and the harvest captures."""
import json, glob, os, yaml

WD = os.environ["DALLAS_WORKDIR"]
P = f"{WD}/docs/dallas-sources.yaml"
d = yaml.safe_load(open(P))
summ = {r["jur"]: r for r in json.load(open(f"{WD}/work/wave2/link_summary.json"))}
KEY = {"mesquite": "mesquite", "coppell": "coppell", "cedar-hill": "cedar-hill-tx", "duncanville": "duncanville-tx",
       "addison": "addison", "desoto": "desoto-tx", "farmers-branch": "farmers-branch", "grand-prairie": "grand-prairie",
       "dfw-airport": "dfw-airport", "glenn-heights": "glenn-heights", "dallas": "dallas"}
REPORTED = {"mesquite": 129399, "coppell": 85907, "cedar-hill": 53243, "duncanville": 14476, "addison": 18844, "desoto": 3558,
            "farmers-branch": 33653, "grand-prairie": 670841, "dfw-airport": 18408, "glenn-heights": 384, "dallas": 412}
wave = json.load(open(f"{WD}/out/wave2/wave2_publication.json")) if os.path.exists(f"{WD}/out/wave2/wave2_publication.json") else {}
extra = json.load(open(f"{WD}/out/wave2/wave2_notes.json")) if os.path.exists(f"{WD}/out/wave2/wave2_notes.json") else {}
for j in d["permits"]["jurisdictions"]:
    k = j["key"]
    jur = next((a for a, b in KEY.items() if b == k), None)
    blk = None
    if jur in summ:
        s = summ[jur]
        blk = {"harvested": "2026-11-27", "adapter": "scripts/energov_harvest.py" if jur not in ("glenn-heights", "dallas") else "existing capture",
               "reported_count": REPORTED[jur], "captured": s["captured"], "excluded_non_property": s["excluded"],
               "dedup_already_published": s["dup_published"], "linked_new": s["linked"], "linked_properties": s["properties"],
               "linked_by_dcad_account": s["by_account"], "linked_by_unique_situs": s["by_situs"],
               "unlinked": {"parcel_address_conflict": s["conflict"], "ambiguous_situs": s["ambiguous"], "no_match_or_out_of_county": s["unmatched"]},
               "published_in": wave.get("label", "wave 2 property_improvement CAR")}
    if k in extra:
        blk = {**(blk or {}), **extra[k]}
    if blk:
        j["wave2"] = blk
yaml.safe_dump(d, open(P, "w"), sort_keys=False, width=200, allow_unicode=True)
print("updated", sum(1 for j in d["permits"]["jurisdictions"] if "wave2" in j))
