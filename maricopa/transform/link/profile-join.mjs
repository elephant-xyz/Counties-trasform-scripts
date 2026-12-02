import { DuckDBInstance } from '@duckdb/node-api';
const [sec, mesa, scot] = process.argv.slice(2);
const c = await (await DuckDBInstance.create(':memory:')).connect();
const q = async (s) => (await c.runAndReadAll(s)).getRowObjectsJS().map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, typeof v === 'bigint' ? Number(v) : v])));
await c.run(`create table sec as select FolioKey k from read_parquet('${sec}')`);
await c.run(`create table m as select attributes->>'parcel_number' p, attributes->>'permit_number' num, attributes->>'permit_type' t, attributes->>'type_of_work' w, attributes->>'status' st, attributes->>'issued_date' d from read_json('${mesa}', format='newline_delimited', columns={attributes:'JSON'})`);
await c.run(`create table s as select attributes->>'APN' p, attributes->>'PermitNumber' num, attributes->>'PermitType' t, attributes->>'PermitStatus' st, attributes->>'IssueDate' d from read_json('${scot}', format='newline_delimited', columns={attributes:'JSON'})`);
for (const [n, norm] of [['m', `upper(replace(replace(trim(p),'-',''),' ',''))`], ['s', `upper(replace(replace(trim(p),'-',''),' ',''))`]]) {
  console.log(n, await q(`select count(*) n_rows, count(*) filter (where p is null or trim(p)='') blank, count(*) filter (where ${norm} in (select k from sec)) joined, count(distinct num) distinct_num from ${n}`));
  console.log(n, 'unjoined examples', await q(`select p, count(*) n from ${n} where not (${norm} in (select k from sec)) group by 1 order by 2 desc limit 8`));
  console.log(n, 'types', await q(`select t, count(*) n from ${n} group by 1 order by 2 desc limit 40`));
  console.log(n, 'status', await q(`select st, count(*) n from ${n} group by 1 order by 2 desc limit 15`));
}
console.log('mesa work', await q(`select w, count(*) n from m group by 1 order by 2 desc limit 60`));
