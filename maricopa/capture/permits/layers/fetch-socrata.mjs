// node fetch-socrata.mjs <domain> <id> <outDir>
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync, appendFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
const [dom, id, out] = process.argv.slice(2);
const UA = 'county-repair-research/1.0 (permit coverage study; one request at a time)';
mkdirSync(`${out}/pages`, { recursive: true });
const get = async (url, file) => { const t0 = new Date().toISOString(); const res = await fetch(url, { headers: { 'user-agent': UA } }); const b = Buffer.from(await res.arrayBuffer()); appendFileSync(`${out}/receipts.ndjson`, JSON.stringify({ url, started_at: t0, fetched_at: new Date().toISOString(), status: res.status, bytes: b.length, sha256: createHash('sha256').update(b).digest('hex'), file }) + '\n'); if (res.status !== 200) throw new Error('HTTP ' + res.status); writeFileSync(`${out}/${file}`, b); await new Promise((r) => setTimeout(r, 1500)); return JSON.parse(b); };
await get(`https://${dom}/api/views/${id}.json`, 'view.json');
const rows = [];
for (let off = 0, p = 0; ; off += 20000, p++) {
  const url = `https://${dom}/resource/${id}.json?$order=:id&$limit=20000&$offset=${off}`;
  const j = await get(url, `pages/${String(p).padStart(4, '0')}.json`);
  for (const a of j) rows.push(JSON.stringify({ request_url: url, attributes: a }));
  console.log(p, rows.length); if (j.length < 20000) break;
}
writeFileSync(`${out}/rows.ndjson.gz`, gzipSync(rows.join('\n') + '\n'));
writeFileSync(`${out}/fetch.json`, JSON.stringify({ domain: dom, id, rows: rows.length, finished_at: new Date().toISOString() }, null, 1));
