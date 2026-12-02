import { DuckDBInstance } from '@duckdb/node-api'; import { readFileSync, readdirSync } from 'node:fs';
const R = process.env.GWINNETT_REPAIR_DIR;
const src = process.argv[2];
const c = await (await DuckDBInstance.create(':memory:')).connect();
const have = new Set((await c.runAndReadAll(`select distinct parcel_identifier p from read_parquet('${R}/gwinnett-ga-permits-v3/convert-full/tables/parcel/*.parquet')`)).getRowObjectsJS().map((r) => String(r.p)));
const lines = readFileSync(src, 'utf8').split('\n'); const H = lines[0].split('\t'); const iPin = H.indexOf('PIN'), iD = H.indexOf('DISTNUM'), iC = H.indexOf('PROPERTYCLASS') >= 0 ? H.indexOf('PROPERTYCLASS') : H.indexOf('CLASS');
const t = {}; let samp = [...have].slice(0, 3);
for (const l of lines.slice(1)) { const f = l.split('\t'); const pin = f[iPin]?.trim(); if (!pin) continue; const d = (f[iD] ?? '').trim().slice(0, 2); t[d] ??= [0, 0]; t[d][0]++; if (have.has(pin) || have.has(pin.replace(/^R/, ''))) t[d][1]++; }
console.log('sample have', samp, 'header', H.slice(0, 12).join(','));
for (const [d, [n, w]] of Object.entries(t).sort((a, b) => (b[1][0] - b[1][1]) - (a[1][0] - a[1][1])).slice(0, 20)) console.log(d.padEnd(4), String(n).padStart(7), String(w).padStart(7), (100 * w / n).toFixed(1).padStart(6), String(n - w).padStart(7));
