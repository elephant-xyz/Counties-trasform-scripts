#!/usr/bin/env node
// City of Houston weekly "Web eReport" (issued building permits) history from the Internet Archive.
// The city's own archive (houstontx.gov/planning/DevelopRegs/docs_pdfs/Permit_eReport/) now returns 404 and the
// Houston Permitting Center page links only the current year; the archived captures are the city's own files,
// fetched byte-for-byte in id_ (raw) mode, as for Gwinnett (repair/gwinnett-ga-permits-v2/scripts/fetch-wayback-bld.mjs).
//
// 1. CDX listing of each prefix below (saved verbatim with a receipt), waiting out "Temporarily Offline" / 5xx
//    (backoff 2 -> 30 min, up to --max-wait-h hours, default 12).
// 2. One capture per original URL (the latest with status 200) for report files (.docx/.doc/.xls/.xlsx/.pdf/.csv/.txt);
//    fetched one at a time, >= 3 s apart, backoff on 429/5xx; file kept only if its magic bytes match the type.
// Writes <out>/cdx/*.json(+.receipt.json), <out>/files/<name>, <out>/manifest.json. Resumable.
// Usage: node fetch-wayback-houston.mjs <out-dir> [--max-wait-h 12] [--free-gb-stop 90]
import { mkdirSync, writeFileSync, readFileSync, existsSync, statfsSync } from 'node:fs';
import { createHash } from 'node:crypto';
const out = process.argv[2]; if (!out) { console.error('usage: fetch-wayback-houston.mjs <out-dir>'); process.exit(1); }
const opt = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? Number(process.argv[i + 1]) : d; };
const MAX_WAIT_MS = opt('--max-wait-h', 12) * 3600e3; const FREE_STOP = opt('--free-gb-stop', 90);
const UA = 'county-permit-research/1.0 (public-records research; one request at a time)';
mkdirSync(`${out}/cdx`, { recursive: true }); mkdirSync(`${out}/files`, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(new Date().toISOString(), ...a);
const PREFIXES = [
  'houstontx.gov/planning/DevelopRegs/docs_pdfs/Permit_eReport/',
  'houstontx.gov/planning/DevelopRegs/docs_pdfs/',
  'houstontx.gov/planning/Publications/',
  'houstonpermittingcenter.org/sites/g/files/nwywnm431/files/',
  'houstontx.gov/pwe/permits/',
];
const freeGb = () => { const s = statfsSync(out); return (s.bavail * s.bsize) / 2 ** 30; };
const t0 = Date.now();
async function getText(url) { // waits out IA outages
  for (let a = 0; ; a++) {
    let st = null, body = '';
    try { const r = await fetch(url, { headers: { 'User-Agent': UA } }); st = r.status; body = await r.text(); } catch (e) { st = String(e); }
    if (st === 200 && !/Temporarily Offline/.test(body.slice(0, 400))) return body;
    if (Date.now() - t0 > MAX_WAIT_MS) throw new Error(`gave up after waiting: ${st} ${url}`);
    const w = Math.min(30 * 60e3, 120e3 * 2 ** Math.min(a, 4)); log('wait', st, Math.round(w / 1000), 's', url); await sleep(w);
  }
}
const ext = (u) => (u.toLowerCase().split('?')[0].match(/\.(xlsx|xls|docx|doc|pdf|csv|txt)$/) ?? [])[1];
const MAGIC = { docx: (b) => b[0] === 0x50 && b[1] === 0x4b, doc: (b) => (b[0] === 0xd0 && b[1] === 0xcf) || (b[0] === 0x50 && b[1] === 0x4b), xlsx: (b) => b[0] === 0x50 && b[1] === 0x4b, xls: (b) => (b[0] === 0xd0 && b[1] === 0xcf) || (b[0] === 0x50 && b[1] === 0x4b), pdf: (b) => b.subarray(0, 5).toString() === '%PDF-', csv: (b) => !/^\s*<(!doctype|html)/i.test(b.subarray(0, 200).toString()), txt: (b) => !/^\s*<(!doctype|html)/i.test(b.subarray(0, 200).toString()) };

// 1. CDX
const caps = new Map(); // original -> [ts, digest, mimetype]
for (const [i, p] of PREFIXES.entries()) {
  const f = `${out}/cdx/cdx-${i}.json`;
  const url = `https://web.archive.org/cdx/search/cdx?url=${encodeURIComponent(p)}&matchType=prefix&output=json&fl=original,timestamp,statuscode,mimetype,length,digest&filter=statuscode:200`;
  let txt;
  if (existsSync(f)) txt = readFileSync(f, 'utf8');
  else {
    const fetched_at = new Date().toISOString(); txt = await getText(url); writeFileSync(f, txt);
    writeFileSync(`${f}.receipt.json`, JSON.stringify({ url, fetched_at, bytes: Buffer.byteLength(txt), sha256: createHash('sha256').update(txt).digest('hex') }, null, 1));
    await sleep(5000);
  }
  const rows = txt.trim() ? JSON.parse(txt).slice(1) : [];
  log('cdx', p, rows.length, 'captures');
  for (const [orig, ts, , mime, , digest] of rows) {
    const x = ext(orig); if (!x) continue;
    // only permit reports: the eReport folder, permit-named files, and spreadsheets on the Permitting Center site
    if (!(/Permit_eReport\//i.test(orig) || /e-?report|permit|sold/i.test(orig.split('/').pop()) || (/houstonpermittingcenter/i.test(orig) && /^xlsx?$/.test(x)))) continue;
    const key = orig.replace(/^https?:\/\/(www\.)?/i, '').replace(/:80\//, '/');
    const cur = caps.get(key); if (!cur || ts > cur[1]) caps.set(key, [orig, ts, digest, mime]);
  }
}
log('report files', caps.size);
// 2. fetch
const mPath = `${out}/manifest.json`;
const manifest = existsSync(mPath) ? JSON.parse(readFileSync(mPath, 'utf8')) : [];
const done = new Set(manifest.filter((m) => m.present || m.permanent_fail).map((m) => m.key));
for (const [key, [orig, ts, digest, mime]] of [...caps].sort()) {
  if (done.has(key)) continue;
  if (freeGb() < FREE_STOP) { log('STOP: free disk below', FREE_STOP, 'GB'); break; }
  const e = ext(orig); const file = key.replace(/[^A-Za-z0-9._-]+/g, '_').slice(-180);
  const url = `https://web.archive.org/web/${ts}id_/${orig}`;
  let ok = false, buf = null, status = null;
  for (let a = 0; a < 6 && !ok; a++) {
    try { const r = await fetch(url, { headers: { 'User-Agent': UA } }); status = r.status; buf = Buffer.from(await r.arrayBuffer()); ok = r.ok && MAGIC[e](buf); } catch (er) { status = String(er); }
    if (ok || status === 404 || (status === 200 && !ok)) break;
    const w = status === 429 ? 60e3 * (a + 1) : 10e3 * 2 ** a; log('retry', status, url, w / 1000, 's'); await sleep(w);
  }
  const rec = { key, url, original_url: orig, wayback_timestamp: ts, cdx_digest: digest, cdx_mimetype: mime, file, present: ok, http_status: status, fetched_at: new Date().toISOString(), permanent_fail: !ok && (status === 404 || status === 200) };
  if (ok) { writeFileSync(`${out}/files/${file}`, buf); rec.bytes = buf.length; rec.sha256 = createHash('sha256').update(buf).digest('hex'); }
  const j = manifest.findIndex((m) => m.key === key); if (j >= 0) manifest[j] = rec; else manifest.push(rec);
  writeFileSync(mPath, JSON.stringify(manifest, null, 1));
  log(ok ? 'ok' : 'FAIL', status, file, rec.bytes ?? '');
  await sleep(3000);
}
log('done', manifest.filter((m) => m.present).length, '/', caps.size);
