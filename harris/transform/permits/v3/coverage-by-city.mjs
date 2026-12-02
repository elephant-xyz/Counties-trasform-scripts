import { DuckDBInstance } from '@duckdb/node-api'; import { readFileSync } from 'node:fs';
const R = process.env.HARRIS_REPAIR_DIR; if (!R) throw new Error('set HARRIS_REPAIR_DIR');
const c = await (await DuckDBInstance.create(':memory:')).connect();
const have = new Set((await c.runAndReadAll(`select distinct parcel_identifier p from read_parquet('${R}/repair/harris-tx-permits-v3/convert-full/tables/parcel/*.parquet')`)).getRowObjectsJS().map((r) => String(r.p).trim()));
const lines = readFileSync(`${R}/repair/harris-tx/source/full/Real_acct_owner/real_acct.txt`, 'latin1').split('\n'); const H = lines[0].split('\t');
const iA = H.indexOf('acct'), iC = H.indexOf('site_addr_2'); const t = {};
for (const l of lines.slice(1)) { const f = l.split('\t'); const a = f[iA]?.trim(); if (!a) continue; const city = (f[iC] ?? '').trim() || '(none)'; t[city] ??= [0, 0]; t[city][0]++; if (have.has(a)) t[city][1]++; }
for (const [d, [n, w]] of Object.entries(t).sort((a, b) => (b[1][0] - b[1][1]) - (a[1][0] - a[1][1])).slice(0, 25)) console.log(d.padEnd(18), String(n).padStart(8), String(w).padStart(8), (100 * w / n).toFixed(1).padStart(6), String(n - w).padStart(8));
