// Exit 0 when every row of the exported `properties` table has its own property_cid.
//   node repair/check-ids.mjs repair/<county>/convert-full/tables
import { readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { DuckDBInstance } from '@duckdb/node-api';

const dir = process.argv[2];
const walk = (d) => readdirSync(d).flatMap((f) => { const p = path.join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
const files = walk(dir).filter((f) => f.endsWith('.parquet') && /(^|\/)properties([/._-]|$)/.test(path.relative(dir, f)));
if (!files.length) { console.log(`no properties parquet under ${dir}`); process.exit(2); }
const c = await (await DuckDBInstance.create(':memory:')).connect();
const [r] = (await c.runAndReadAll(`SELECT count(*) AS n, count(DISTINCT property_cid) AS d FROM read_parquet([${files.map((f) => `'${f}'`).join(',')}])`)).getRowObjectsJS();
const n = Number(r.n), d = Number(r.d);
console.log(`${n} property rows, ${d} distinct property IDs${n === d ? '' : `, ${n - d} collapsed`}`);
process.exit(n === d ? 0 : 1);
