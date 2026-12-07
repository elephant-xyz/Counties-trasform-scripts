"""Build the Oracle seed (one row per parcel, 444,698 for Tax Year 2027) from the clean notice roll.

usage: python -I pima/transform/build_seed.py <Notice27.clean.csv> <seeds/pima.csv>
A parcel with several situs rows keeps the first by street name, number, direction.
"""
import sys

import duckdb

src, out = sys.argv[1], sys.argv[2]
c = duckdb.connect()
c.execute("create table n as select * from read_csv(?, all_varchar=true, header=true, normalize_names=true)", [src])
c.execute(f"""copy (
 with r as (
  select trim(parcel) parcel_id, trim(streetno) no, trim(streetdir) dir, trim(streetname) name,
         nullif(nullif(trim(streetcity),'NULL'),'') city_code, trim(_use) use_code,
         row_number() over (partition by trim(parcel) order by trim(streetname), try_cast(trim(streetno) as bigint), trim(streetdir)) rn,
         count(*) over (partition by trim(parcel)) situs_count
  from n)
 select parcel_id, parcel_id source_identifier,
   case when name in ('','NULL') then null else trim(concat_ws(' ', nullif(nullif(no,'0'),''), nullif(nullif(dir,'NULL'),''), name)) end situs_address,
   city_code situs_city_code, 'AZ' state, 'Pima' county, '04019' county_fips, use_code, situs_count,
   'https://www.asr.pima.gov/Downloads/Data/realprop/2027/noticeval/Notice27.ZIP' source_url_roll, '2026-01-28' source_snapshot_at
 from r where rn=1 order by parcel_id
) to '{out.replace("'", "''")}' (header, delimiter ',')""")
print(c.execute("select count(*), count(distinct parcel_id), count(situs_address) from read_csv(?, all_varchar=true)", [out]).fetchall())
