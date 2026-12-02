#!/usr/bin/env node
// SLOW variant for epermits.tempe.gov (v5, 2026-11-30): >= 60 s between requests; on HTTP 429/503 wait Retry-After (at least 10 min)
// and double the gap (cap 5 min); three 429/503 in a row -> write STOPPED-429.txt and exit 4. Copy of v3 fetch-aca.mjs otherwise.
// Accela Citizen Access (ACA) date-window harvester: anonymous General Search by date range, no login, no CAPTCHA.
// One session per agency, one request at a time, >= 2 s between requests (--delay-ms).
//
//   node fetch-aca.mjs <agency> <module> <out dir> <mode> <from YYYY-MM-DD> <to YYYY-MM-DD> [--window month|year|day]
//        [--types "Building Permit,..."] [--delay-ms 2000] [--newest-first]
// mode=export : per window, search then "Download results" (Export2CSV.ashx). The export holds every row of the search
//               (not capped at 100) but has no address or parcel column. Writes export/<from>_<to>.csv.gz + .receipt.json
// mode=grid   : per window (and record type), search then page through the result grid (10 rows a page), keeping
//               each row's record number, type, status, date, description and the hidden site address
//               (lblPermitAddress). Writes grid/<from>_<to>[_<type>].ndjson.gz + .receipt.json
// Resumes: windows with a receipt are skipped. Stops on an HTML challenge, CAPTCHA, login wall or error page.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import path from 'node:path';

const a = process.argv.slice(2);
const [AG, MOD, OUT, MODE, FROM, TO] = a;
const opt = (k, d) => (a.includes(k) ? a[a.indexOf(k) + 1] : d);
const WINDOW = opt('--window', 'month');
let DELAY = Math.max(60_000, Number(opt('--delay-ms', 60_000))); const GAP_CAP = 300_000; let limited = 0;
const ts = () => new Date().toISOString();
// a 429/503 is honoured: Retry-After (at least 60 s) before the retry; --delay-ms raises the gap for the whole run
const TYPES = opt('--types', null)?.split(',').map((s) => s.trim()).filter(Boolean) ?? [null];
// <agency> is an aca-prod.accela.com agency code (CHANDLER) or a self-hosted ACA root URL (https://devservices.peoriaaz.gov/devservices)
const ROOT = /^https:\/\//.test(AG) ? AG.replace(/\/$/, '') : `https://aca-prod.accela.com/${AG}`;
const ORIGIN = new URL(ROOT).origin;
const BASE = `${ROOT}/Cap/CapHome.aspx?module=${MOD}&TabName=${MOD}`;
const UA = 'oracle-permit-harvest/1 (permit mining; one request at a time)';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let cookies = {}; let last = 0; let requests = 0;
const ck = () => Object.entries(cookies).map(([k, v]) => `${k}=${v}`).join('; ');
const save = (res) => { for (const c of res.headers.getSetCookie?.() ?? []) { const [kv] = c.split(';'); const i = kv.indexOf('='); cookies[kv.slice(0, i)] = kv.slice(i + 1); } };
class Stop extends Error {}
// exit 3 on a challenge / CAPTCHA / login wall (the queue never retries those), 1 on anything else
for (const ev of ["uncaughtException", "unhandledRejection"]) process.on(ev, (e) => { console.error(e?.stack ?? e); if (e instanceof Stop) writeFileSync(path.join(OUT, 'STOPPED-CHALLENGE.txt'), `${new Date().toISOString()} ${e.message}\n`); process.exit(e instanceof Stop ? 3 : 1); });
async function req(url, body, tries = 5) {
  for (let i = 1; ; i++) {
    const wait = last + DELAY - Date.now(); if (wait > 0) await sleep(wait);
    last = Date.now(); requests++;
    try {
      const res = await fetch(url, { method: body ? 'POST' : 'GET', redirect: 'manual', signal: AbortSignal.timeout(180_000),
        headers: { 'user-agent': UA, cookie: ck(), referer: BASE, origin: ORIGIN, ...(body ? { 'content-type': 'application/x-www-form-urlencoded' } : {}) }, body });
      save(res);
      const buf = Buffer.from(await res.arrayBuffer());
      const text = buf.toString('utf8');
      if (/cf-chl|challenge-platform|captcha|Attention Required|Just a moment/i.test(text.slice(0, 5000)) && !/text\/csv/.test(res.headers.get('content-type') ?? '')) throw new Stop(`challenge/CAPTCHA at ${url}`);
      if (res.status === 302) { const loc = res.headers.get('location') ?? ''; if (/Login\.aspx/i.test(loc)) throw new Stop(`login wall: ${loc}`); throw new Error(`redirect ${loc}`); }
      if (res.status === 429 || res.status === 503) { const ra = Number(res.headers.get('retry-after')); const e = new Error(`HTTP ${res.status}`); e.limited = true; e.wait = Math.max(600_000, ra > 0 ? ra * 1000 : 0); throw e; }
      if (res.status !== 200) throw new Error(`HTTP ${res.status}`);
      limited = 0;
      return { res, buf, text };
    } catch (e) {
      if (e instanceof Stop) throw e;
      if (e.limited) { limited++; DELAY = Math.min(GAP_CAP, DELAY * 2);
        if (limited >= 3) { const note = `${ts()} stopped: three HTTP 429/503 answers in a row from ${ORIGIN} (last wait asked ${Math.round(e.wait / 1000)} s). Not restarted. Resume later with the same command.`; writeFileSync(path.join(OUT, 'STOPPED-429.txt'), note + '\n'); console.error(note); process.exit(4); }
        console.error(`${ts()} ${e.message} (#${limited} in a row): waiting ${Math.round(e.wait / 1000)} s, gap now ${DELAY / 1000} s`); await sleep(e.wait); i--; continue; }
      if (i >= tries) throw e;
      const w = DELAY * 2 ** i; console.error(`${ts()} retry ${i}: ${e.message}, waiting ${Math.round(w / 1000)} s`); await sleep(w);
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
const typeOptions = (html) => { const m = html.match(/<select[^>]*name="([^"]*ddlGSPermitType[^"]*)"[^>]*>([\s\S]*?)<\/select>/); if (!m) return null; const opts = {}; for (const o of m[2].matchAll(/<option[^>]*value="([^"]*)"[^>]*>([^<]*)</g)) opts[dec(o[2]).trim()] = dec(o[1]); return { name: dec(m[1]), opts }; };
const us = (d) => `${d.slice(5, 7)}/${d.slice(8, 10)}/${d.slice(0, 4)}`;
const total = (html) => { const m = html.match(/Showing\s+(\d+)-(\d+)\s+of\s+([\d,]+\+?)/); return m ? m[3] : (/no record|returned no results/i.test(html) ? '0' : null); };
function windows() {
  const out = []; let d = new Date(`${FROM}T00:00:00Z`); const end = new Date(`${TO}T00:00:00Z`);
  while (d <= end) {
    const s = new Date(d);
    if (WINDOW === 'year') d = new Date(Date.UTC(d.getUTCFullYear() + 1, 0, 1)); else if (WINDOW === 'day') d = new Date(d.getTime() + 864e5); else d = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1));
    const e = new Date(Math.min(d.getTime() - 864e5, end.getTime()));
    out.push([s.toISOString().slice(0, 10), e.toISOString().slice(0, 10)]);
  }
  return out;
}
function gridRows(html) {
  const rows = [];
  for (const r of html.matchAll(/<tr[^>]*ACA_TabRow_(?:Odd|Even)[\s\S]*?<\/tr>/g)) {
    const o = {};
    for (const m of r[0].matchAll(/id="ctl00_PlaceHolderMain_dgvPermitList_gdvPermitList_ctl\d+_(\w+)"[^>]*>([\s\S]*?)<\/(?:span|a|div)>/g)) { const v = dec(m[2].replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim(); if (!v) continue; const k = /^CB_\d+$/.test(m[1]) || m[1] === 'lblUpdatedTime' ? 'date' : m[1]; if (!(k in o)) o[k] = v; }
    const href = r[0].match(/href="([^"]*CapDetail\.aspx[^"]*)"/)?.[1]; if (href) o.detail_url = new URL(dec(href), BASE).href;
    if (Object.keys(o).length) rows.push(o);
  }
  return rows;
}
const sha = (b) => createHash('sha256').update(b).digest('hex');

mkdirSync(path.join(OUT, MODE), { recursive: true });
let home = await req(BASE);
const T = typeOptions(home.text);
writeFileSync(path.join(OUT, 'record-types.json'), JSON.stringify(T?.opts ?? {}, null, 1));
const summary = { agency: AG, module: MOD, mode: MODE, from: FROM, to: TO, window: WINDOW, search_url: BASE, started_at: new Date().toISOString(), windows: 0, rows: 0 };
const WINS = a.includes('--newest-first') ? windows().reverse() : windows();
for (const [s, e] of WINS) for (const type of TYPES) {
  const tag = `${s}_${e}${type ? '_' + type.replace(/[^A-Za-z0-9]+/g, '-') : ''}`;
  const receiptFile = path.join(OUT, MODE, `${tag}.receipt.json`);
  if (existsSync(receiptFile)) continue;
  home = await req(BASE); // fresh form each window (no stale view state)
  const f = form(home.text);
  f['ctl00$PlaceHolderMain$generalSearchForm$txtGSStartDate'] = us(s);
  f['ctl00$PlaceHolderMain$generalSearchForm$txtGSEndDate'] = us(e);
  if (type) { if (!T || !(type in T.opts)) throw new Stop(`record type not offered: ${type}`); f[T.name] = T.opts[type]; }
  const fetchedAt = new Date().toISOString();
  let r = await req(BASE, new URLSearchParams({ ...f, __EVENTTARGET: 'ctl00$PlaceHolderMain$btnNewSearch', __EVENTARGUMENT: '' }).toString());
  const tot = total(r.text);
  if (tot === null && !/gdvPermitList/.test(r.text)) {
    // a search that lands on one record's detail page (single hit) or an error
    if (/CapDetail/i.test(r.text) && /Record\s+[A-Z0-9-]+/.test(r.text)) console.error(`${tag}: single-record redirect, recorded as 1 hit without grid`);
  }
  const receipt = { agency: AG, module: MOD, window: [s, e], record_type: type, request: { method: 'POST', url: BASE, form: { start_date: us(s), end_date: us(e), record_type: type } }, fetched_at: fetchedAt, reported_total: tot };
  if (MODE === 'export') {
    if (tot === '0') { Object.assign(receipt, { rows: 0, bytes: 0, sha256: null }); writeFileSync(receiptFile, JSON.stringify(receipt, null, 1)); summary.windows++; continue; }
    const f2 = form(r.text);
    await req(BASE, new URLSearchParams({ ...f2, __EVENTTARGET: 'ctl00$PlaceHolderMain$dgvPermitList$gdvPermitList$gdvPermitListtop4btnExport', __EVENTARGUMENT: '' }).toString());
    const csvUrl = `${ROOT}/Export2CSV.ashx?flag=${new Date().getSeconds()}${new Date().getMinutes()}`;
    const x = await req(csvUrl);
    if (!/text\/csv/.test(x.res.headers.get('content-type') ?? '')) throw new Stop(`export did not return CSV (${x.res.headers.get('content-type')})`);
    const rows = x.text.replace(/^﻿/, '').split(/\r?\n/).filter((l) => /^"\d{2}\/\d{2}\/\d{4}"/.test(l)).length;
    writeFileSync(path.join(OUT, MODE, `${tag}.csv.gz`), gzipSync(x.buf));
    Object.assign(receipt, { export_url: csvUrl, rows, bytes: x.buf.length, sha256: sha(x.buf) });
    summary.rows += rows;
  } else {
    const all = []; let page = 1; let prevSig = null;
    for (;;) {
      const got = gridRows(r.text);
      const sig = got.map((o) => o.hlPermitNumber).join('|');
      if (page > 1 && sig === prevSig) { page--; break; } // the last page repeats when "Next" stays a link
      prevSig = sig;
      got.forEach((o, i) => all.push({ ...o, page, row_in_page: i }));
      const shown = r.text.match(/Showing\s+\d+-(\d+)\s+of\s+([\d,]+)(\+?)/);
      if (shown && !shown[3] && Number(shown[1]) >= Number(shown[2].replace(/,/g, ''))) break;
      if (page % 5 === 0) console.error(`${ts()} ${tag} page ${page} rows ${all.length} requests ${requests} gap ${DELAY / 1000}s`);
      const next = r.text.match(/<a[^>]*href="javascript:__doPostBack\(&#39;([^&]*)&#39;,&#39;&#39;\)"[^>]*>\s*Next\s*&gt;/i) || r.text.match(/__doPostBack\(&#39;([^&]*gdvPermitList[^&]*)&#39;,&#39;&#39;\)"[^>]*class="[^"]*"[^>]*>\s*Next/i);
      if (!next || !got.length) break;
      page++;
      r = await req(BASE, new URLSearchParams({ ...form(r.text), __EVENTTARGET: dec(next[1]), __EVENTARGUMENT: '' }).toString());
    }
    const body = Buffer.from(all.map((o) => JSON.stringify({ search: receipt.request, fetched_at: fetchedAt, ...o })).join('\n') + (all.length ? '\n' : ''));
    writeFileSync(path.join(OUT, MODE, `${tag}.ndjson.gz`), gzipSync(body));
    Object.assign(receipt, { pages: page, rows: all.length, bytes: body.length, sha256: sha(body) });
    summary.rows += all.length;
  }
  writeFileSync(receiptFile, JSON.stringify(receipt, null, 1));
  summary.windows++;
  console.log(`${ts()} ${tag} total=${tot} rows=${receipt.rows} requests=${requests} gap=${DELAY / 1000}s`);
}
summary.finished_at = new Date().toISOString(); summary.requests = requests;
writeFileSync(path.join(OUT, `fetch-${MODE}-${FROM}_${TO}.json`), JSON.stringify(summary, null, 1));
console.log(JSON.stringify(summary));
