#!/usr/bin/env python3
"""DERIVED candidate (not an official bill): estimated levy per property/year/unit = DCAD unit taxable value x Comptroller
total rate / 100, 2021-2025. Ignores over-65/disabled tax ceilings (freeze), TIF and late corrections; never map to
tax.yearly_tax_amount without a tax-office source. Rerun: .venv/bin/python -I bin/build_levy_estimate.py gap-data"""
import sys, duckdb
G = sys.argv[1]; D = f"{G}/dcad"; T = f"{G}/tables"
c = duckdb.connect()
R = lambda p: f"read_csv('{p}', all_varchar=true, header=true, quote='\"', escape='\"')"
c.execute(f"create table code_num as select taxingUnitCode code, any_value(taxingUnitNum) unit_num from {R(D+'/extract-2026/taxingunit.csv.gz')} group by 1")
parts = []
for y in range(2021, 2026):
    parts.append(f"""select cast(prop_id as bigint) pid, {y} tax_year, entity_cd code, sum(cast(taxable_val as bigint)) taxable,
      max(cast(freeze_ceiling as bigint))/100.0 freeze_ceiling from {R(f'{D}/extract-legacy/{y}/entity.csv.gz')} group by 1,2,3""")
c.execute("create table ut as " + " union all ".join(parts))
c.execute(f"""create table est as select u.pid, u.tax_year, u.code, n.unit_num, r.unit_name, u.taxable, r.total_rate_per_100,
   round(u.taxable * r.total_rate_per_100 / 100, 2) est_levy, u.freeze_ceiling, r.source_url rate_source_url
   from ut u left join code_num n using (code) left join read_parquet('{T}/tax_rates_comptroller.parquet') r on r.unit_num=n.unit_num and r.tax_year=u.tax_year
   where u.code<>'CAD'""")
c.execute(f"copy est to '{T}/tax_levy_estimate_2021_2025.parquet' (format parquet, compression zstd)")
print(c.execute("select tax_year, count(*), count(total_rate_per_100), count(distinct pid) from est group by 1 order by 1").fetchall())
print(c.execute("select tax_year, count(*) from (select pid,tax_year, bool_and(total_rate_per_100 is not null) ok from est group by 1,2) where ok group by 1 order by 1").fetchall())
