#!/usr/bin/env node
// Counts links (ndjson.gz with acct) against the v3 parcel set (convert-full/tables/parcel parquet).
// Usage: node new-vs-v3.mjs <v3 parcel parquet glob> <links.ndjson.gz> [...]
import { DuckDBInstance } from '@duckdb/node-api';
import { readFileSync } from 'node:fs'; import { gunzipSync } from 'node:zlib';
const [glob, ...files] = process.argv.slice(2);
const db = await (await DuckDBInstance.create(':memory:')).connect();
const v3 = new Set((await (await db.runAndReadAll(`select distinct parcel_identifier::varchar p from read_parquet('${glob}')`)).getRowObjects()).map((r) => r.p));
const all = new Set(); const res = { v3_parcels: v3.size };
for (const f of files) {
  const links = gunzipSync(readFileSync(f)).toString('utf8').split('\n').filter(Boolean).map(JSON.parse).filter((r) => r.acct);
  const props = new Set(links.map((r) => r.acct)); const nw = [...props].filter((a) => !v3.has(a));
  nw.forEach((a) => all.add(a));
  res[f] = { linked_permits: links.length, linked_properties: props.size, new_properties: nw.length };
}
res.new_properties_all = all.size;
console.log(JSON.stringify(res, null, 1));
