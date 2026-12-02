load spatial;
create or replace table ck as select property_cid, pin, reid, property_type, k_full, k_loose, nullif(zip,'') zip from read_csv('county_keys.csv', all_varchar=true, quote='"', escape='"') where k_full is not null;
create or replace table pm as
  select source, permit, oid, null::varchar truth_pin, addr, nullif(left(zip,5),'') zip, try_cast(x as double) x, try_cast(y as double) y, k_full, k_loose, 'nopin' cohort from read_csv('nopin_keys.csv', all_varchar=true, quote='"', escape='"')
  union all
  select source, permit, oid, pin, addr, nullif(left(zip,5),''), try_cast(x as double), try_cast(y as double), k_full, k_loose, 'haspin' from read_csv('haspin_keys.csv', all_varchar=true, quote='"', escape='"')
  union all
  select source, permit, oid, null, addr, null, try_cast(x as double), try_cast(y as double), k_full, k_loose, 'nopin' from read_csv('apex_co_keys.csv', all_varchar=true, quote='"', escape='"');
-- Raleigh trade geometry (fetched by OBJECTID today): no-pin rows all, has-pin calibration sample only
create or replace table rg as select oid::varchar oid, x, y from read_csv('raleigh_geom.csv') union all select oid::varchar, x, y from read_csv('raleigh_cal_geom.csv');
update pm set x = rg.x, y = rg.y from rg where pm.source='raleigh_trade' and pm.oid = rg.oid;
create or replace table ralcal as select oid::varchar oid from read_csv('raleigh_cal_geom.csv');
-- address candidates: k_full first, k_loose fallback; zip narrows when it leaves >=1
create or replace table am as
with f as (select p.source, p.permit, p.cohort, c.pin, c.property_cid, c.property_type, (p.zip is not null and c.zip = p.zip) zok, 'full' how from pm p join ck c on c.k_full = p.k_full),
l as (select p.source, p.permit, p.cohort, c.pin, c.property_cid, c.property_type, (p.zip is not null and c.zip = p.zip) zok, 'loose' how from pm p join ck c on c.k_loose = p.k_loose
      where not exists (select 1 from f where f.source=p.source and f.permit=p.permit and f.cohort=p.cohort)),
u as (select * from f union all select * from l),
z as (select *, bool_or(zok) over (partition by source, permit, cohort) anyz from u)
select source, permit, cohort, any_value(how) how, list(distinct pin) pins, count(distinct property_cid) nprop, list(distinct property_type) ptypes
from z where zok or not anyz group by all;
