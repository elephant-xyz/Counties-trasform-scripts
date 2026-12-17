// Duplicate check on exported tables + labels: permits of one property with the same improvement_type + permit_number.
// Counts groups that involve at least one v5 record (must be 0) and, for information, groups among v4 records only.
//   node check-v5-duplicates.mjs <tables dir> <labels.tsv.gz>
import { readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { DuckDBInstance } from '@duckdb/node-api';
const [dir, labels] = process.argv.slice(2);
const walk = (d) => readdirSync(d).flatMap((f) => { const p = path.join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
const pq = (t) => `read_parquet([${walk(path.join(dir, t)).filter((f) => f.endsWith('.parquet')).map((f) => `'${f}'`).join(',')}], union_by_name=true)`;
const c = await (await DuckDBInstance.create(':memory:')).connect();
const q = async (sql) => (await c.runAndReadAll(sql)).getRowObjectsJS();
const cols = (await q(`DESCRIBE SELECT * FROM ${pq('property_improvement')}`)).map((r) => r.column_name);
if (process.argv.includes('--describe')) { console.log(cols.join(',')); process.exit(0); }
await c.run(`CREATE TABLE lab AS SELECT * FROM read_csv('${labels}', delim='\t', header=false, quote='', escape='', columns={'acct':'VARCHAR','n':'INTEGER','rid':'VARCHAR','src':'VARCHAR','rule':'VARCHAR'})`);
await c.run(`CREATE TABLE pi AS SELECT property_cid, request_identifier AS rid, improvement_type AS t, permit_number AS num FROM ${pq('property_improvement')}`);
const out = {};
out.label_rows = Number((await q('SELECT count(*) n FROM lab'))[0].n);
out.table_rows = Number((await q('SELECT count(*) n FROM pi'))[0].n);
out.v5_label_rows = Number((await q(`SELECT count(*) n FROM lab WHERE src LIKE 'v5:%'`))[0].n);
// a request_identifier can repeat across properties (v4 has such); join on rid only where the rid is v5-only or v4-only
await c.run(`CREATE TABLE ridv AS SELECT rid, bool_or(src LIKE 'v5:%') AS has5, bool_or(src NOT LIKE 'v5:%') AS has4, count(*) AS k FROM lab GROUP BY rid`);
out.request_identifiers_on_both_v4_and_v5_records = Number((await q('SELECT count(*) n FROM ridv WHERE has5 AND has4'))[0].n);
out.v5_request_identifiers_used_more_than_once = Number((await q('SELECT count(*) n FROM ridv WHERE has5 AND k > 1'))[0].n);
const g = await q(`WITH x AS (SELECT pi.property_cid, pi.t, pi.num, ridv.has5 FROM pi JOIN ridv USING (rid) WHERE pi.num IS NOT NULL),
  d AS (SELECT property_cid, t, num, count(*) k, bool_or(has5) any5 FROM x GROUP BY ALL HAVING count(*) > 1)
  SELECT count(*) FILTER (WHERE any5) AS with_v5, count(*) FILTER (WHERE NOT any5) AS v4_only, coalesce(sum(k - 1) FILTER (WHERE NOT any5), 0) AS v4_only_extra_rows FROM d`);
out.duplicate_type_number_groups_involving_v5 = Number(g[0].with_v5);
out.duplicate_type_number_groups_v4_only = Number(g[0].v4_only);
out.v4_only_extra_rows = Number(g[0].v4_only_extra_rows);
out.ok = out.duplicate_type_number_groups_involving_v5 === 0 && out.label_rows === out.table_rows;
console.log(JSON.stringify(out)); process.exit(out.ok ? 0 : 1);
