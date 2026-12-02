// Fetch every weekly "Web eReport" (issued building permits) linked from the
// Houston Permitting Center Sold Permits Search page. Resumable: skips files
// whose receipt exists. One connection, >=1.5 s between requests.
// usage: node fetch-houston-ereport.mjs <outdir>
import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto';
const out = process.argv[2]; fs.mkdirSync(path.join(out, 'files'), { recursive: true });
const PAGE = 'https://www.houstonpermittingcenter.org/sold-permits-search';
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function get(url) {
  for (let i = 0; i < 5; i++) {
    const r = await fetch(url, { redirect: 'follow' });
    if (r.status === 429 || r.status >= 500) { await sleep(5000 * 2 ** i); continue; }
    return r;
  }
  throw new Error('retries exhausted ' + url);
}
const pr = await get(PAGE); const html = await pr.text();
fs.writeFileSync(path.join(out, 'sold-permits-search.html'), html);
const urls = new Set();
for (const m of html.matchAll(/https:\/\/www\.houstonpermittingcenter\.org\/sites\/g\/files\/[^"&]+\.xlsx?/g)) urls.add(m[0]);
for (const m of html.matchAll(/src=(http[^&"]+\.xlsx?)/g)) {
  let u = decodeURIComponent(m[1]); u = u.replace(/^http:\/\/hpc\.hpwtech\.acsitefactory\.com/, 'https://www.houstonpermittingcenter.org'); urls.add(u);
}
console.log('links', urls.size);
const index = [];
for (const u of [...urls].sort()) {
  const name = decodeURIComponent(u.split('/files/').pop()).replace(/[\/ ]+/g, '_');
  const f = path.join(out, 'files', name), rc = f + '.receipt.json';
  if (fs.existsSync(rc)) { index.push(JSON.parse(fs.readFileSync(rc))); continue; }
  await sleep(1500);
  const started = new Date().toISOString();
  const r = await get(encodeURI(decodeURI(u)));
  const buf = Buffer.from(await r.arrayBuffer());
  const rec = { url: u, fetched_at: started, http_status: r.status, content_type: r.headers.get('content-type'), bytes: buf.length,
    sha256: crypto.createHash('sha256').update(buf).digest('hex'), file: path.basename(f) };
  if (r.status === 200) fs.writeFileSync(f, buf);
  fs.writeFileSync(rc, JSON.stringify(rec, null, 2)); index.push(rec);
  console.log(r.status, buf.length, name);
}
fs.writeFileSync(path.join(out, 'index.json'), JSON.stringify({ page: PAGE, fetched_at: new Date().toISOString(), files: index }, null, 2));
