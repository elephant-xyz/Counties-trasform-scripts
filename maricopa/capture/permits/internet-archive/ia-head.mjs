// node ia-head.mjs <cdx file> <out ndjson> : HEAD each Internet Archive capture (id_) to read the original content-disposition filename; 1.5 s apart
import { readFileSync, appendFileSync, existsSync } from 'node:fs';
const [cdx, out] = process.argv.slice(2);
const UA = 'county-repair-research/1.0 (permit coverage study; one request at a time)';
const done = new Set(existsSync(out) ? readFileSync(out, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l).original) : []);
for (const l of readFileSync(cdx, 'utf8').split('\n')) {
  const [original, ts, mime, status, length] = l.split(' '); if (!original || status !== '200' || /html/.test(mime) || done.has(original)) continue;
  const url = `https://web.archive.org/web/${ts}id_/${original}`; let rec;
  try { const r = await fetch(url, { method: 'HEAD', headers: { 'user-agent': UA }, signal: AbortSignal.timeout(60000) });
    rec = { original, ts, mime, length, url, status: r.status, cd: r.headers.get('x-archive-orig-content-disposition') ?? r.headers.get('content-disposition'), at: new Date().toISOString() };
  } catch (e) { rec = { original, ts, url, error: e.message }; }
  appendFileSync(out, JSON.stringify(rec) + '\n'); await new Promise((r) => setTimeout(r, 1500));
}
