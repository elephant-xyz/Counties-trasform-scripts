#!/usr/bin/env python3
"""Build pID-keyed gap tables (Parquet) from the DCAD extracts. Source values verbatim + the source URL/sha256 of the file
that carried each row. Rerun: gap-data/.venv/bin/python -I gap-data/bin/build_gap_tables.py gap-data"""
import sys, os, json, glob, duckdb
G = sys.argv[1]; D = f"{G}/dcad"; T = f"{G}/tables"; os.makedirs(T, exist_ok=True)
man = {json.loads(l)["relpath"]: json.loads(l) for l in open(f"{D}/manifest.jsonl")}
c = duckdb.connect()
def R(p): return f"read_csv('{p}', all_varchar=true, header=true, quote='\"', escape='\"')"
years = sorted(int(os.path.basename(p)) for p in glob.glob(f"{D}/extract-legacy/*") if os.path.exists(f"{p}/stats.json"))
src = []
for y in years:
    z = json.load(open(f"{D}/extract-legacy/{y}/stats.json"))["zip"]
    m = next(v for k, v in man.items() if k.endswith("/" + z))
    src.append((y, m["url"], m["sha256"]))
j26 = next(v for k, v in man.items() if k.endswith("JSON.zip"))
c.execute("create table src(tax_year int, url varchar, sha256 varchar)")
c.executemany("insert into src values (?,?,?)", src + [(2026, j26["url"], j26["sha256"])])
# 2026 code -> unit type from the certified JSON (applies to all years by code).
c.execute(f"create table unit_type as select taxingUnitCode code, any_value(taxingUnitType) utype, any_value(taxingUnitName) uname from {R(D+'/extract-2026/taxingunit.csv.gz')} group by 1")
CLS = """case when e.code='CAD' then 'cad' when u.utype='County' or e.code='G01' then 'county' when u.utype='City' or e.code like 'C__' then 'city'
  when u.utype='School' or e.code like 'S__' then 'school' when u.utype in ('TIF Zone') or e.code like 'T%' then 'tif'
  else 'special' end"""
parts = []
for y in years:
    p = f"{D}/extract-legacy/{y}"
    c.execute(f"""create or replace table i{y} as select cast(prop_id as bigint) pid, cast(prop_val_yr as int) tax_year,
      sum(cast(market_value as bigint)) market, sum(cast(appraised_val as bigint)) appraised, sum(cast(assessed_val as bigint)) assessed,
      sum(cast(ten_percent_cap as bigint)+cast(nhs_cap_loss as bigint)) cap_loss,
      sum(cast(land_hstd_val as bigint)+cast(land_non_hstd_val as bigint)+cast(ag_market as bigint)+cast(timber_market as bigint)) land,
      sum(cast(imprv_hstd_val as bigint)+cast(imprv_non_hstd_val as bigint)) building,
      sum(cast(ag_use_val as bigint)+cast(timber_use as bigint)) ag_use, max(abs_subdv_cd) abs_subdv_cd
      from {R(p+'/info.csv.gz')} group by 1,2""")
    c.execute(f"""create or replace table e{y} as select cast(prop_id as bigint) pid, entity_cd code, any_value(entity_name) ename, {CLS.replace('e.code','entity_cd')} cls,
      sum(cast(taxable_val as bigint)) taxable, sum(cast(assessed_val as bigint)) assessed_u,
      sum(cast(hs_amt as bigint)) hs_amt, sum(cast(ov65_amt as bigint)) ov65_amt, sum(cast(dp_amt as bigint)) dp_amt,
      sum(cast(dv_amt as bigint)+cast(dvhs_amt as bigint)) dv_amt, sum(cast(ex_amt as bigint)) ex_amt,
      max(cast(freeze_ceiling as bigint))/100.0 freeze_ceiling, max(freeze_yr) freeze_yr
      from {R(p+'/entity.csv.gz')} x left join unit_type u on u.code=x.entity_cd group by 1,2,4""")
    parts.append(y)
# legacy history rows
sel = []
for y in parts:
    sel.append(f"""select i.*, (select sum(taxable) from e{y} e where e.pid=i.pid and e.cls='county') county_taxable,
      (select sum(taxable) from e{y} e where e.pid=i.pid and e.cls='city') city_taxable,
      (select sum(taxable) from e{y} e where e.pid=i.pid and e.cls='school') school_taxable,
      (select case when count(*)=1 then sum(taxable) end from e{y} e where e.pid=i.pid and e.cls='special') special_taxable
      from i{y} i""")
c.execute("create table hist as " + " union all ".join(sel))
# 2026 from certified JSON (owner sums; per-unit taxable)
X = D + "/extract-2026"
c.execute(f"""create table ut26 as select cast(t.pID as bigint) pid, tu.taxingUnitCode code, tu.taxingUnitName ename, tu.taxingUnitType utype,
   sum(cast(t.taxableValue as double)) taxable from {R(X+'/unit_taxable.csv.gz')} t
   join {R(X+'/taxingunit.csv.gz')} tu on tu.pID=t.pID and tu.taxingUnitID=t.taxingUnitID group by 1,2,3,4""")
c.execute(f"""create table h26 as select cast(pID as bigint) pid, 2026 tax_year, sum(cast(ownerMarketValue as double)) market,
   sum(cast(ownerAppraisedValue as double)) appraised, sum(cast(ownerNetAppraisedValue as double)) assessed,
   sum(cast(ownerTaxLimitationValue as double)) cap_loss, sum(cast(ownerLandValue as double)) land,
   sum(cast(ownerImprovementValue as double)) building, sum(cast(ownerSUValue as double)) ag_use from {R(X+'/owner_value.csv.gz')} group by 1""")
c.execute("""create table hist26 as select h.*, null abs_subdv_cd,
   (select sum(taxable) from ut26 u where u.pid=h.pid and u.utype='County') county_taxable,
   (select sum(taxable) from ut26 u where u.pid=h.pid and u.utype='City') city_taxable,
   (select sum(taxable) from ut26 u where u.pid=h.pid and u.utype='School') school_taxable,
   (select case when count(*)=1 then sum(taxable) end from ut26 u where u.pid=h.pid and u.utype not in ('County','City','School','TIF Zone','Appraisal District')) special_taxable
   from h26 h""")
c.execute(f"copy (select h.*, s.url source_url, s.sha256 source_sha256 from (select * from hist union all by name select * from hist26) h join src s using (tax_year) order by pid, tax_year) to '{T}/tax_history.parquet' (format parquet, compression zstd)")
# exemptions per unit: 2026 (JSON, exemption codes) + legacy (amount columns)
c.execute(f"""copy (select cast(x.pID as bigint) pid, 2026 tax_year, tu.taxingUnitCode code, tu.taxingUnitName unit_name, tu.taxingUnitType unit_type,
   x.exemptionCode, x.calculationType, sum(cast(x.totalExemptionAmount as double)) exemption_amount,
   (select sum(taxable) from ut26 u where u.pid=cast(x.pID as bigint) and u.code=tu.taxingUnitCode) unit_taxable
   from {R(X+'/unit_exemption.csv.gz')} x join {R(X+'/taxingunit.csv.gz')} tu on tu.pID=x.pID and tu.taxingUnitID=x.taxingUnitID
   group by 1,2,3,4,5,6,7) to '{T}/tax_exemption_2026.parquet' (format parquet, compression zstd)""")
ex = []
for y in parts:
    for col, code in (("hs_amt", "HS"), ("ov65_amt", "OV65"), ("dp_amt", "DP"), ("dv_amt", "DV"), ("ex_amt", "EX")):
        ex.append(f"select pid, {y} tax_year, code, ename unit_name, cls unit_class, '{code}' exemptionCode, {col} exemption_amount, taxable unit_taxable, freeze_ceiling, freeze_yr from e{y} where {col}>0")
c.execute(f"copy ({' union all '.join(ex)}) to '{T}/tax_exemption_legacy.parquet' (format parquet, compression zstd)")
# subdivision names (abstract/subdivision code table of the newest legacy roll) keyed by 2026 asCode
ly = max(parts)
c.execute(f"""copy (select cast(p.pID as bigint) pid, p.asCode, a.abs_subdv_desc subdivision from {R(X+'/prop.csv.gz')} p
   left join {R(D+f'/extract-legacy/{ly}/abstract_subdv.csv.gz')} a on a.abs_subdv_cd=p.asCode) to '{T}/subdivision_2026.parquet' (format parquet, compression zstd)""")
for t in ("owner_mail", "imprv_feature", "improvement", "imprv_detail", "land", "sale", "deed", "owner_exemption", "prop"):
    c.execute(f"copy (select * from {R(X+'/'+t+'.csv.gz')}) to '{T}/dcad2026_{t}.parquet' (format parquet, compression zstd)")
for f in sorted(glob.glob(T + "/*.parquet")):
    print(os.path.basename(f), c.execute(f"select count(*) from read_parquet('{f}')").fetchone()[0])
