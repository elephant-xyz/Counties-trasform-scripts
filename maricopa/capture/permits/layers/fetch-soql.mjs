// node fetch-soql.mjs <domain> <id> <outDir> <soql query string without $limit/$offset> [pageSize]
// Pages a Socrata SoQL query (public dataset), one request at a time, receipts per page.
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync, appendFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
const [dom, id, out, soql, ps = '50000'] = process.argv.slice(2);
const UA = 'county-repair-research/1.0 (permit coverage study; one request at a time)';
mkdirSync(`${out}/pages`, { recursive: true });
const rows = [];
for (let off = 0, p = 0; ; off += +ps, p++) {
  const url = `https://${dom}/resource/${id}.json?${soql}&$limit=${ps}&$offset=${off}`;
  const t0 = new Date().toISOString(); const res = await fetch(url, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(300000) }); const b = Buffer.from(await res.arrayBuffer());
  const file = `pages/${String(p).padStart(4, '0')}.json`;
  appendFileSync(`${out}/receipts.ndjson`, JSON.stringify({ url, started_at: t0, fetched_at: new Date().toISOString(), status: res.status, bytes: b.length, sha256: createHash('sha256').update(b).digest('hex'), file }) + '\n');
  if (res.status !== 200) throw new Error('HTTP ' + res.status + ' ' + b.toString('utf8').slice(0, 300));
  writeFileSync(`${out}/${file}`, b); const j = JSON.parse(b); for (const a of j) rows.push(JSON.stringify({ request_url: url, attributes: a }));
  console.log(p, rows.length); if (j.length < +ps) break; await new Promise((r) => setTimeout(r, 2000));
}
writeFileSync(`${out}/rows.ndjson.gz`, gzipSync(rows.join('\n') + '\n'));
writeFileSync(`${out}/fetch.json`, JSON.stringify({ domain: dom, id, soql, rows: rows.length, finished_at: new Date().toISOString() }, null, 1));
