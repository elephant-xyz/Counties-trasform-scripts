import { DuckDBInstance } from '@duckdb/node-api';
const R = process.env.COUNTY_REPAIR_JOB_DIR;
const c = await (await DuckDBInstance.create(':memory:')).connect();
const q = `with s as (select FolioKey, upper(coalesce(SitusCity,'(none)')) city from read_parquet('${R}/repair/maricopa-az/source/prepared/secured.parquet')),
h as (select distinct parcel_identifier p from read_parquet('${R}/repair/maricopa-az-permits-v4/convert-full/tables/parcel/*.parquet'))
select city, count(*) n, count(h.p) w, round(100.0*count(h.p)/count(*),1) pct, count(*)-count(h.p) missing from s left join h on h.p=s.FolioKey group by city order by missing desc limit 30`;
for (const r of (await c.runAndReadAll(q)).getRowObjectsJS()) console.log(String(r.city).padEnd(22), String(r.n).padStart(8), String(r.w).padStart(8), String(r.pct).padStart(6), String(r.missing).padStart(8));
