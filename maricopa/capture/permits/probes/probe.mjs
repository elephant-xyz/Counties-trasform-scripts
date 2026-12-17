// node probe.mjs <url> [label] [--head N] [--post body] : one polite GET with a descriptive user agent; saves body + receipt under source/_probes
import { createHash } from 'node:crypto';
import { writeFileSync, appendFileSync, mkdirSync } from 'node:fs';
const a = process.argv.slice(2); const url = a[0]; const label = (a[1] && !a[1].startsWith('--') ? a[1] : 'probe');
const headN = a.includes('--head') ? +a[a.indexOf('--head') + 1] : 600;
const post = a.includes('--post') ? a[a.indexOf('--post') + 1] : null;
const dirArg = a.includes('--dir') ? a[a.indexOf('--dir') + 1] : '_probes';
const out = `${process.env.PERMITS_WORK_DIR}/source/${dirArg}/`; mkdirSync(out + 'files', { recursive: true });
const UA = 'county-repair-research/1.0 (permit coverage study; one request at a time)';
const t0 = new Date().toISOString(); let rec;
try {
  const res = await fetch(url, { method: post ? 'POST' : 'GET', body: post ?? undefined, headers: { 'user-agent': UA, ...(post ? { 'content-type': post.startsWith('{') ? 'application/json' : 'application/x-www-form-urlencoded' } : {}) }, redirect: 'follow', signal: AbortSignal.timeout(180000) });
  const body = Buffer.from(await res.arrayBuffer()); const sha = createHash('sha256').update(body).digest('hex');
  const file = `files/${sha.slice(0, 10)}_${label.replace(/[^\w.\-]+/g, '_')}`; writeFileSync(out + file, body);
  rec = { url, label, method: post ? 'POST' : 'GET', post_body: post, final_url: res.url, started_at: t0, fetched_at: new Date().toISOString(), status: res.status, content_type: res.headers.get('content-type'), bytes: body.length, sha256: sha, file };
  console.log(`HTTP ${res.status} ${body.length}B ${res.headers.get('content-type')} final=${res.url}\nfile=${out}${file}`);
  if (headN) console.log(body.toString('utf8').slice(0, headN));
} catch (e) { rec = { url, label, started_at: t0, error: String(e.message) + ' ' + String(e.cause?.code ?? '') }; console.log('ERROR', rec.error); }
appendFileSync(out + 'receipts.ndjson', JSON.stringify(rec) + '\n');
