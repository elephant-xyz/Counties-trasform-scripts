import { DuckDBInstance } from '@duckdb/node-api';
const f = process.argv[2];
const db = await DuckDBInstance.create(':memory:'); const c = await db.connect();
await c.run('LOAD spatial;');
const r = await c.runAndReadAll(`select * exclude (geom), ST_GeometryType(geom) t from ST_Read('${f}') limit 3`);
console.log(JSON.stringify(r.getRowObjectsJS(), (k, v) => typeof v === 'bigint' ? Number(v) : v).slice(0, 3000));
const n = await c.runAndReadAll(`select count(*) n, count(distinct APN) d, sum(case when APN is null then 1 else 0 end) nul from ST_Read('${f}')`);
console.log(JSON.stringify(n.getRowObjectsJS(), (k, v) => typeof v === 'bigint' ? Number(v) : v));
