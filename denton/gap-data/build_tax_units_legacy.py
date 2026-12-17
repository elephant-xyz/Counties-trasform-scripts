#!/usr/bin/env python3
"""Per property/year/taxing unit rows from the DCAD corrected rolls (APPRAISAL_ENTITY_INFO), 2015-2025, with the 2026 DCAD
taxing-unit type for the same unit code (null when the code is not in the 2026 export) and the roll ZIP URL.
Rerun: gap-data/.venv/bin/python -I gap-data/bin/build_tax_units_legacy.py gap-data"""
import sys, os, json, glob, duckdb
G = sys.argv[1]; D = f"{G}/dcad"; T = f"{G}/tables"
man = {json.loads(l)["relpath"]: json.loads(l) for l in open(f"{D}/manifest.jsonl")}
R = lambda p: f"read_csv('{p}', all_varchar=true, header=true, quote='\"', escape='\"')"
c = duckdb.connect()
c.execute(f"create table ut as select taxingUnitCode code, any_value(taxingUnitType) utype from {R(D+'/extract-2026/taxingunit.csv.gz')} group by 1")
parts = []
for p in sorted(glob.glob(f"{D}/extract-legacy/*/stats.json")):
    y = int(p.split("/")[-2]); z = json.load(open(p))["zip"]
    m = next(v for k, v in man.items() if k.endswith("/" + z))
    parts.append(f"""select cast(cast(prop_id as bigint) as varchar) pid, {y} tax_year, entity_cd code, any_value(entity_name) unit_name,
      sum(cast(taxable_val as bigint)) taxable, sum(cast(hs_amt as bigint)) hs_amt, sum(cast(ov65_amt as bigint)) ov65_amt,
      sum(cast(dp_amt as bigint)) dp_amt, sum(cast(dv_amt as bigint)+cast(dvhs_amt as bigint)) dv_amt,
      '{m['url']}' source_url from {R(os.path.dirname(p)+'/entity.csv.gz')} group by 1,2,3""")
c.execute("create table u as " + " union all ".join(parts))
c.execute(f"copy (select u.*, t.utype from u left join ut t using (code) order by pid, tax_year, code) to '{T}/tax_unit_legacy.parquet' (format parquet, compression zstd)")
print(c.execute("select tax_year, count(*), count(utype) from u left join ut t using (code) group by 1 order by 1").fetchall())
