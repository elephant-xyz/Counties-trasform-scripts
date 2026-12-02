// writes work/have-parcels.txt: the parcels published in v3 (convert-full tables)
import { DuckDBInstance } from '@duckdb/node-api'; import { writeFileSync } from 'node:fs';
const R = process.env.GWINNETT_REPAIR_DIR;
const c = await (await DuckDBInstance.create(':memory:')).connect();
const rows = (await c.runAndReadAll(`select distinct parcel_identifier p from read_parquet('${R}/gwinnett-ga-permits-v3/convert-full/tables/parcel/*.parquet')`)).getRowObjectsJS().map((r) => String(r.p));
writeFileSync(`${R}/gwinnett-ga-permits-v4/work/have-parcels.txt`, rows.join('\n') + '\n'); console.log(rows.length, rows.slice(0, 3));
