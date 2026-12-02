// node fetch-list.mjs <list.json [[url,label],...]> <outDir> <delayMs>
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync, appendFileSync, existsSync, readFileSync } from 'node:fs';
const [list, out, delay = '10000'] = process.argv.slice(2);
const UA = 'county-repair-research/1.0 (permit coverage study; one request at a time)';
mkdirSync(`${out}/files`, { recursive: true });
const done = new Set(existsSync(`${out}/manifest.ndjson`) ? readFileSync(`${out}/manifest.ndjson`, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l).url) : []);
for (const [url, label] of JSON.parse(readFileSync(list, 'utf8'))) {
  if (done.has(url)) continue;
  const t0 = new Date().toISOString();
  let rec;
  try {
    const res = await fetch(url, { headers: { 'user-agent': UA }, redirect: 'follow', signal: AbortSignal.timeout(300000) });
    const body = Buffer.from(await res.arrayBuffer());
    const cd = res.headers.get('content-disposition') || '';
    const fn = (cd.match(/filename="?([^";]+)/)?.[1] || label).replace(/[^\w.\- ]+/g, '_');
    const sha = createHash('sha256').update(body).digest('hex');
    const file = `files/${sha.slice(0, 8)}_${fn}`;
    if (res.status === 200) writeFileSync(`${out}/${file}`, body);
    rec = { url, label, final_url: res.url, started_at: t0, fetched_at: new Date().toISOString(), status: res.status, content_type: res.headers.get('content-type'), content_disposition: cd, bytes: body.length, sha256: sha, file: res.status === 200 ? file : null };
  } catch (e) { rec = { url, label, started_at: t0, error: e.message }; }
  appendFileSync(`${out}/manifest.ndjson`, JSON.stringify(rec) + '\n');
  console.log(rec.status, rec.bytes, label);
  await new Promise((r) => setTimeout(r, Number(delay)));
}
