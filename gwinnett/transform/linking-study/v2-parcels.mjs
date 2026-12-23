// Distinct parcel_identifier of a published parcel table (v2 baseline for "new parcels"). Usage: node v2-parcels.mjs <tables/parcel dir> <out.txt>
import { DuckDBInstance } from '@duckdb/node-api';
const db = await (await DuckDBInstance.create(':memory:')).connect();
const r = await db.runAndReadAll(`COPY (SELECT DISTINCT parcel_identifier FROM read_parquet('${process.argv[2]}/*.parquet')) TO '${process.argv[3]}' (HEADER false)`);
const c = await db.runAndReadAll(`SELECT count(DISTINCT parcel_identifier) FROM read_parquet('${process.argv[2]}/*.parquet')`); console.log(c.getRows());
