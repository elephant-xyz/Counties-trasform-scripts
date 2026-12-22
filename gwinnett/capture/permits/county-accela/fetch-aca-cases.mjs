#!/usr/bin/env node
// Gwinnett County Accela Citizen Access (https://aca-prod.accela.com/GWINNETT, module Building): enumerate building
// case numbers year by year with the anonymous General Search "Permit Number" field, which matches by prefix.
// No login, no CAPTCHA, no robots.txt (404). The portal has no date-range search and no export.
//
//   node fetch-aca-cases.mjs <out dir> <plan> [--delay-ms 1000] [--skip-cases <ndjson with case_number>]
//   plan: comma list of steps, e.g. grid:2017,grid:2014,detail:2017,grid:2009
//
// grid:<Y>   searches prefixes BLD<Y>-NNNN (10 case numbers each, one POST; more pages if >10 rows) from 0000 up,
//            and stops the year after 30 consecutive empty prefixes (300 numbers) past the last hit.
//            Writes grid/<Y>/<batch>.ndjson.gz (+ .receipt.json), one batch = 10 prefixes = 100 numbers, then
//            grid/<Y>/DONE.json. Each row: case number, cap ids, date, type, project, status, short note, address.
// detail:<Y> GETs CapDetail.aspx for every grid row of year Y whose status is issued (/Issued|Final/) and whose
//            case number is not in --skip-cases (already in v2). Keeps the page's record section as text
//            (parcel, estimated cost, type of work, census code, use, owner block). Writes detail/<Y>/<batch>.ndjson.gz
//            (+ .receipt.json, 50 records per batch), then detail/<Y>/DONE.json.
// One connection, one request at a time, >= 1 s apart; after any 429/5xx the gap becomes 2 s for the rest of the run
// (each further 429/5xx raises it 1.5x, up to 30 s; 40 clean responses in a row ease it 20% back toward --delay-ms) and Retry-After is honoured (the portal answers 429 with 300 s). Stops on a challenge, CAPTCHA or login page. Resumes from receipts.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, writeFileSync, readFileSync, readdirSync } from 'node:fs';
import { gzipSync, gunzipSync } from 'node:zlib';
import path from 'node:path';

const a = process.argv.slice(2);
const [OUT, PLAN] = a;
const opt = (k, d) => (a.includes(k) ? a[a.indexOf(k) + 1] : d);
let DELAY = Math.max(1000, Number(opt('--delay-ms', 1000)));
const FLOOR = DELAY; let okRun = 0; // after 40 clean responses in a row the gap eases 20% back toward --delay-ms
const ROOT = 'https://aca-prod.accela.com/GWINNETT';
const BASE = `${ROOT}/Cap/CapHome.aspx?module=Building&TabName=Building`;
const UA = 'county-repair-job/1 (permit mining; one request at a time)';
const PN = 'ctl00$PlaceHolderMain$generalSearchForm$txtGSPermitNumber';
const MISS_STOP = 30; const BATCH = 10; const DBATCH = 50;
const ISSUED = /Issued|Final/i;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sha = (b) => createHash('sha256').update(b).digest('hex');
const log = (...x) => console.log(new Date().toISOString(), ...x);
let cookies = {}; let last = 0; let requests = 0;
const ck = () => Object.entries(cookies).map(([k, v]) => `${k}=${v}`).join('; ');
const save = (res) => { for (const c of res.headers.getSetCookie?.() ?? []) { const [kv] = c.split(';'); const i = kv.indexOf('='); cookies[kv.slice(0, i)] = kv.slice(i + 1); } };
class Stop extends Error {}
async function req(url, body, tries = 6) {
  for (let i = 1; ; i++) {
    const wait = last + DELAY - Date.now(); if (wait > 0) await sleep(wait);
    last = Date.now(); requests++;
    try {
      const res = await fetch(url, { method: body ? 'POST' : 'GET', redirect: 'manual', signal: AbortSignal.timeout(120_000),
        headers: { 'user-agent': UA, cookie: ck(), referer: BASE, ...(body ? { 'content-type': 'application/x-www-form-urlencoded', origin: 'https://aca-prod.accela.com' } : {}) }, body });
      save(res);
      const text = Buffer.from(await res.arrayBuffer()).toString('utf8');
      if (/cf-chl|challenge-platform|g-recaptcha|hcaptcha|Attention Required|Just a moment/i.test(text.slice(0, 20000))) throw new Stop(`challenge/CAPTCHA at ${url}`);
      if (res.status === 302) { const loc = res.headers.get('location') ?? ''; if (/Login\.aspx/i.test(loc)) throw new Stop(`login wall: ${loc}`); return { res, text, location: new URL(loc, ROOT).href }; }
      if (res.status === 429 || res.status >= 500) { okRun = 0; DELAY = Math.min(30000, Math.max(2000, Math.round(DELAY * 1.5))); const ra = Number(res.headers.get('retry-after')); const e = new Error(`HTTP ${res.status}`); e.wait = ra > 0 ? ra * 1000 : 0; throw e; }
      if (res.status !== 200) throw new Error(`HTTP ${res.status}`);
      if (/Error\.aspx|An error has occurred/i.test(text.slice(0, 3000))) throw new Error('ACA error page');
      if (++okRun >= 40 && DELAY > FLOOR) { DELAY = Math.max(FLOOR, Math.round(DELAY * 0.8)); okRun = 0; }
      return { res, text };
    } catch (e) {
      if (e instanceof Stop || i >= tries) throw e;
      const w = Math.max(e.wait ?? 0, DELAY * 2 ** i); log(`retry ${i}: ${e.message}, waiting ${Math.round(w / 1000)} s`); await sleep(w);
    }
  }
}
const dec = (s) => s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ');
function form(html) {
  const o = {};
  for (const m of html.matchAll(/<select[^>]*name="([^"]+)"[^>]*>([\s\S]*?)<\/select>/g)) { const s = m[2].match(/<option[^>]*selected[^>]*value="([^"]*)"/) || m[2].match(/<option[^>]*value="([^"]*)"/); o[dec(m[1])] = s ? dec(s[1]) : ''; }
  for (const m of html.matchAll(/<input[^>]*type="(?:hidden|text)"[^>]*>/g)) { const n = m[0].match(/name="([^"]+)"/)?.[1]; const v = m[0].match(/value="([^"]*)"/)?.[1] ?? ''; if (n) o[dec(n)] = dec(v); }
  return o;
}
const capIds = (href) => { const u = new URL(dec(href), ROOT); return { capID1: u.searchParams.get('capID1'), capID2: u.searchParams.get('capID2'), capID3: u.searchParams.get('capID3') }; };
function gridRows(html) {
  const rows = [];
  for (const r of html.matchAll(/<tr[^>]*ACA_TabRow_(?:Odd|Even)[\s\S]*?<\/tr>/g)) {
    const o = {};
    for (const m of r[0].matchAll(/id="ctl00_PlaceHolderMain_dgvPermitList_gdvPermitList_ctl\d+_(lbl\w+)"[^>]*>([\s\S]*?)<\/span>/g)) { const v = dec(m[2].replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim(); if (v && !(m[1] in o)) o[m[1]] = v; }
    const href = r[0].match(/href="([^"]*CapDetail\.aspx[^"]*)"/)?.[1];
    if (href) Object.assign(o, capIds(href));
    if (o.lblPermitNumber1 || o.lblPermitNumber) rows.push({ case_number: o.lblPermitNumber1 ?? o.lblPermitNumber, date: o.lblUpdatedTime ?? null, record_type: o.lblType ?? null, project: o.lblProjectName ?? null, status: o.lblStatus ?? null, short_note: o.lblShortNote ?? null, address: o.lblPermitAddress ?? null, capID1: o.capID1, capID2: o.capID2, capID3: o.capID3 });
  }
  return rows;
}
const detailUrl = (r) => `${ROOT}/Cap/CapDetail.aspx?Module=Building&TabName=Building&capID1=${r.capID1}&capID2=${r.capID2}&capID3=${r.capID3}&agencyCode=GWINNETT`;
function detailText(html) {
  const num = html.match(/lblPermitNumber"[^>]*>([^<]+)</)?.[1]?.trim() ?? null;
  const t = dec(html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, '').replace(/<br\s*\/?>/gi, ' | ').replace(/<\/(?:div|tr|td|h\d|p|li|span)>/gi, ' | ').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').replace(/(\s*\|\s*)+/g, ' | ');
  const i = t.indexOf('Record Status:'); const j = t.indexOf('Print/View Summary', i);
  return { num, text: t.slice(Math.max(0, i), j > i ? j : i + 8000).slice(0, 12000) };
}

let page = null; // last page carrying the search form
async function freshForm() { page = (await req(BASE)).text; }
async function search(prefix) {
  if (!page) await freshForm();
  for (let attempt = 0; ; attempt++) {
    const f = form(page); f[PN] = prefix;
    const r = await req(BASE, new URLSearchParams({ ...f, __EVENTTARGET: 'ctl00$PlaceHolderMain$btnNewSearch', __EVENTARGUMENT: '' }).toString());
    if (r.location) { // single hit: ACA redirects to the record
      if (!/CapDetail\.aspx/i.test(r.location)) throw new Error(`unexpected redirect ${r.location}`);
      const d = await req(r.location); const { num } = detailText(d.text);
      const st = d.text.match(/id="ctl00_PlaceHolderMain_lblRecordStatus"[^>]*>([^<]*)</)?.[1] ?? dec(d.text.replace(/<[^>]+>/g, ' ')).match(/Record Status:\s*([A-Za-z -]+?)\s{2,}/)?.[1] ?? null;
      const loc = d.text.match(/Project Location:[\s\S]{0,400}?<\/?\w/)?.[0];
      await freshForm();
      return [{ case_number: num, date: null, record_type: null, project: null, status: st?.trim() ?? null, short_note: null, address: loc ? dec(loc.replace(/<[^>]*>?/g, ' ')).replace(/Project Location:|\s+/g, ' ').trim() : null, ...capIds(r.location), via: 'single-hit-redirect' }];
    }
    const t = r.text;
    if (/returned no results/i.test(t)) { page = t; return []; }
    const shown = t.match(/Showing\s+\d+-(\d+)\s+of\s+([\d,]+)(\+?)/);
    if (!shown) { if (attempt >= 1) throw new Error(`no result grid for ${prefix}`); await freshForm(); continue; }
    page = t;
    const rows = gridRows(t); let p = 1; let cur = t;
    while (rows.length < Number(shown[2].replace(/,/g, '')) || shown[3]) {
      const nx = cur.match(/__doPostBack\(&#39;([^&]*gdvPermitList[^&]*)&#39;,&#39;&#39;\)"[^>]*>\s*Next\s*&gt;/i);
      if (!nx || p > 200) break;
      const n = await req(BASE, new URLSearchParams({ ...form(cur), __EVENTTARGET: dec(nx[1]), __EVENTARGUMENT: '' }).toString());
      cur = n.text; p++; const got = gridRows(cur); if (!got.length || got[0].case_number === rows[rows.length - got.length]?.case_number) break;
      rows.push(...got); page = cur;
      const s2 = cur.match(/Showing\s+\d+-(\d+)\s+of\s+([\d,]+)(\+?)/); if (s2 && !s2[3] && Number(s2[1]) >= Number(s2[2].replace(/,/g, ''))) break;
    }
    return rows;
  }
}

function readGz(f) { return gunzipSync(readFileSync(f)).toString('utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)); }
async function gridYear(Y) {
  const dir = path.join(OUT, 'grid', String(Y)); mkdirSync(dir, { recursive: true });
  if (existsSync(path.join(dir, 'DONE.json'))) return log(`grid ${Y} already done`);
  let lastHit = -1; let b = 0; let rowsTotal = 0;
  const receipts = readdirSync(dir).filter((f) => f.endsWith('.receipt.json')).sort();
  for (const f of receipts) { const r = JSON.parse(readFileSync(path.join(dir, f), 'utf8')); if (r.last_hit_block != null) lastHit = Math.max(lastHit, r.last_hit_block); b = Math.max(b, r.batch + 1); rowsTotal += r.rows; }
  for (;; b++) {
    if (b * BATCH - lastHit - 1 >= MISS_STOP) break;
    const out = []; let batchLast = null; const fetchedAt = new Date().toISOString(); const r0 = requests;
    for (let k = b * BATCH; k < (b + 1) * BATCH; k++) {
      const prefix = `BLD${Y}-${String(k).padStart(4, '0')}`;
      const rows = (await search(prefix)).filter((r) => r.case_number?.startsWith(prefix));
      if (rows.length) { batchLast = k; lastHit = k; }
      for (const r of rows) out.push({ search: { method: 'POST', url: BASE, form: { [PN]: prefix } }, fetched_at: new Date().toISOString(), detail_url: detailUrl(r), ...r });
    }
    const body = Buffer.from(out.map((o) => JSON.stringify(o)).join('\n') + (out.length ? '\n' : ''));
    const tag = String(b).padStart(4, '0');
    writeFileSync(path.join(dir, `${tag}.ndjson.gz`), gzipSync(body));
    writeFileSync(path.join(dir, `${tag}.receipt.json`), JSON.stringify({ year: Y, batch: b, prefixes: [`BLD${Y}-${String(b * BATCH).padStart(4, '0')}`, `BLD${Y}-${String(b * BATCH + BATCH - 1).padStart(4, '0')}`], fetched_at: fetchedAt, requests: requests - r0, rows: out.length, issued: out.filter((o) => ISSUED.test(o.status ?? '')).length, last_hit_block: batchLast, bytes: body.length, sha256: sha(body) }, null, 1));
    rowsTotal += out.length;
    log(`grid ${Y} batch ${tag} rows=${out.length} total=${rowsTotal} requests=${requests} delay=${DELAY}`);
  }
  writeFileSync(path.join(dir, 'DONE.json'), JSON.stringify({ year: Y, rows: rowsTotal, last_hit_block: lastHit, stop_rule: `${MISS_STOP} empty 10-number prefixes past the last hit`, finished_at: new Date().toISOString() }, null, 1));
  log(`grid ${Y} done rows=${rowsTotal} last=${lastHit}`);
}

const skip = new Set();
const sk = opt('--skip-cases', null);
if (sk) for (const l of readFileSync(sk, 'utf8').split('\n')) { if (!l) continue; try { const c = JSON.parse(l).case_number; if (c) skip.add(c); } catch {} }
async function detailYear(Y) {
  const gdir = path.join(OUT, 'grid', String(Y)); const dir = path.join(OUT, 'detail', String(Y)); mkdirSync(dir, { recursive: true });
  if (!existsSync(path.join(gdir, 'DONE.json'))) throw new Error(`grid ${Y} not done`);
  if (existsSync(path.join(dir, 'DONE.json'))) return log(`detail ${Y} already done`);
  const seen = new Set(); const todo = [];
  for (const f of readdirSync(gdir).filter((x) => x.endsWith('.ndjson.gz')).sort()) for (const r of readGz(path.join(gdir, f))) {
    if (seen.has(r.case_number)) continue; seen.add(r.case_number);
    if (ISSUED.test(r.status ?? '') && !skip.has(r.case_number)) todo.push(r);
  }
  todo.sort((x, y) => (x.case_number < y.case_number ? -1 : 1));
  log(`detail ${Y}: ${todo.length} issued records not in v2 (${seen.size} grid rows)`);
  for (let b = 0; b * DBATCH < todo.length; b++) {
    const tag = String(b).padStart(4, '0'); if (existsSync(path.join(dir, `${tag}.receipt.json`))) continue;
    const out = []; const r0 = requests; const fetchedAt = new Date().toISOString();
    for (const r of todo.slice(b * DBATCH, (b + 1) * DBATCH)) {
      const url = detailUrl(r); const d = await req(url);
      const { num, text } = detailText(d.text);
      out.push({ case_number: r.case_number, detail_case_number: num, request: { method: 'GET', url }, fetched_at: new Date().toISOString(), page_sha256: sha(d.text), page_bytes: d.text.length, text });
    }
    const body = Buffer.from(out.map((o) => JSON.stringify(o)).join('\n') + '\n');
    writeFileSync(path.join(dir, `${tag}.ndjson.gz`), gzipSync(body));
    writeFileSync(path.join(dir, `${tag}.receipt.json`), JSON.stringify({ year: Y, batch: b, fetched_at: fetchedAt, records: out.length, requests: requests - r0, bytes: body.length, sha256: sha(body) }, null, 1));
    log(`detail ${Y} batch ${tag} ${Math.min((b + 1) * DBATCH, todo.length)}/${todo.length} requests=${requests} delay=${DELAY}`);
  }
  writeFileSync(path.join(dir, 'DONE.json'), JSON.stringify({ year: Y, records: todo.length, finished_at: new Date().toISOString() }, null, 1));
}

log(`start plan=${PLAN} delay=${DELAY} skip=${skip.size}`);
try {
  for (const step of PLAN.split(',')) { const [kind, y] = step.split(':'); if (kind === 'grid') await gridYear(Number(y)); else if (kind === 'detail') await detailYear(Number(y)); else throw new Error(`bad step ${step}`); }
  log(`finished requests=${requests}`);
} catch (e) { log(`STOPPED: ${e instanceof Stop ? 'STOP ' : ''}${e.message}`); process.exit(e instanceof Stop ? 3 : 1); }
