#!/usr/bin/env node
// Resumable downloader for the weekly "Building Permits Issued" PDFs listed in pdf-links.json
// (built from the county's building-permits-issued page and its 2022-2025 year pages).
// One request at a time, 1.5 s apart; skips files already present with a %PDF header.
// Usage: node fetch-permit-pdfs.mjs <pdf-links.json> <out-dir>
import { existsSync, mkdirSync, writeFileSync, readFileSync, openSync, readSync, closeSync } from 'node:fs';
const [links, out] = process.argv.slice(2); mkdirSync(out, { recursive: true });
const list = JSON.parse(readFileSync(links, 'utf8'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const isPdf = (f) => { if (!existsSync(f)) return false; const b = Buffer.alloc(4); const fd = openSync(f, 'r'); readSync(fd, b, 0, 4, 0); closeSync(fd); return b.toString() === '%PDF'; };
const manifest = [];
for (const l of list) {
  const path = l.url.split('?')[0];
  const url = `https://www.gwinnettcounty.com${path}`;
  const name = path.split('/').pop() + '.pdf';
  const f = `${out}/${name}`;
  if (!isPdf(f)) {
    let ok = false;
    for (let t = 1; t <= 5 && !ok; t++) {
      try {
        const r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (data-research)' } });
        if (r.status === 403 || r.status === 429) { console.log(`HTTP ${r.status} ${url}; stopping`); process.exit(2); }
        const buf = Buffer.from(await r.arrayBuffer());
        // The county CMS prepends a short <script> snippet (~192 bytes) before the PDF bytes;
        // the PDF starts at the first %PDF. Anything without %PDF in the first 2 KB is refused.
        const at = buf.subarray(0, 2048).indexOf('%PDF');
        if (at < 0) { console.log(`not a PDF (${r.status}, ${r.headers.get('content-type')}) ${url}`); break; }
        writeFileSync(f, buf.subarray(at)); ok = true; console.log(`ok ${name} ${buf.length - at} (stripped ${at})`);
      } catch (e) { console.log(`retry ${t} ${url}: ${e.message}`); await sleep(5000 * t); }
    }
    await sleep(1500);
  }
  manifest.push({ url, text: l.text, file: name, present: isPdf(f) });
}
writeFileSync(`${out}/manifest.json`, JSON.stringify(manifest, null, 1));
console.log(`done ${manifest.filter((m) => m.present).length}/${manifest.length}`);
