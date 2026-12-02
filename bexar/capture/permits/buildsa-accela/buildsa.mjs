// BuildSA (Accela Citizen Access, COSA) record-search CSV exports with the approved browser profile.
// usage: node buildsa.mjs day <Module> <MM/DD/YYYY start> <end> <outfile>
//        node buildsa.mjs run --out DIR --modules Building,Fire --from 2020-11 --to 2026-11 --unit month|day --workers N [--limit K] [--gap-ms MS]
import { createRequire } from 'module';
import fs from 'fs';
import crypto from 'crypto';
import path from 'path';

// ---- was profile.mjs
// Approved browser profile (source-access.md §3) — copy of the session profile
const require = createRequire(process.env.BEXAR_NODE_MODULES ? process.env.BEXAR_NODE_MODULES.replace(/\/?$/, '/') : import.meta.url);
const { chromium } = require('playwright');
export const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36';
const EXE = process.env.HS || `${process.env.HOME}/Library/Caches/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-mac-arm64/chrome-headless-shell`;
export async function launch() {
  return chromium.launch({ executablePath: EXE, headless: true, args: ['--no-sandbox','--disable-web-security','--disable-features=site-per-process','--hide-scrollbars'], ...(process.env.PROXY ? { proxy: { server: process.env.PROXY } } : {}) });
}
export async function freshContext(browser) {
  const ctx = await browser.newContext({ userAgent: UA, acceptDownloads: true, extraHTTPHeaders: { 'Accept-Language': 'en-US,en;q=0.9' } });
  await ctx.addInitScript(() => Object.defineProperty(navigator, 'webdriver', { get: () => undefined }));
  await ctx.route('**/*', r => ['image','stylesheet','font','media','websocket'].includes(r.request().resourceType()) ? r.abort() : r.continue());
  return ctx;
}

// ---- was aca-day.mjs
// BuildSA (Accela COSA) date-window search -> "Download results" CSV. Usage: node buildsa.mjs day <Module> <MM/DD/YYYY start> <end> <outfile>
export async function searchExport(p, module, start, end, outfile) {
  const r = await p.goto(`https://aca-prod.accela.com/COSA/Cap/CapHome.aspx?module=${module}&TabName=${module}`, { waitUntil: 'domcontentloaded', timeout: 90000 });
  const st = r.status(); const body0 = await p.content();
  if (st >= 400 || (/error code: 1015|Just a moment\.\.\.|cf-chl-|<title>Access denied/i.test(body0) && !/txtGSStartDate/.test(body0))) return { refused: true, status: st };
  await p.evaluate(([s, e]) => { const a = document.querySelector('input[id$="txtGSStartDate"]'), b = document.querySelector('input[id$="txtGSEndDate"]'); a.value = s; b.value = e; a.dispatchEvent(new Event('change')); b.dispatchEvent(new Event('change')); }, [start, end]);
  await p.locator('a[id$="btnNewSearch"]').click();
  await p.waitForFunction(() => /Showing \d|No records found|returned no results|error has occurred|records? found/i.test(document.body.innerText), null, { timeout: 180000 });
  const txt = await p.locator('body').innerText();
  if (/error has occurred/i.test(txt)) return { error: (txt.match(/An error has occurred[^\n]*/) || [''])[0] };
  if (/No records found|returned no results/i.test(txt)) { fs.writeFileSync(outfile, ''); return { rows: 0, shown: 'none' }; }
  const shown = (txt.match(/Showing [\d,]+-[\d,]+ of [\d,+]+/) || [''])[0];
  const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 300000 }), p.locator('a[id$="top4btnExport"]').click()]);
  await dl.saveAs(outfile + '.part'); fs.renameSync(outfile + '.part', outfile);
  const rows = fs.readFileSync(outfile, 'utf8').split('\n').filter(l => /^"\d\d\/\d\d\/\d{4}"/.test(l)).length;
  return { rows, shown };
}
async function cmd_day() {
  const [module, start, end, out] = process.argv.slice(2);
  const b = await launch(); const ctx = await freshContext(b); const p = await ctx.newPage(); const t0 = Date.now();
  console.log(JSON.stringify({ module, start, end, ...(await searchExport(p, module, start, end, out)), secs: (Date.now() - t0) / 1000 }));
  await b.close();
}

// ---- run: was aca-run.mjs
async function cmd_run() {
  // Resumable BuildSA (Accela COSA) index capture: one CSV per module x window, receipt per file,
  // state in <out>/state.json. Stops the whole source on any refusal (1015 / 403 / challenge).
  // Usage: node buildsa.mjs run --out DIR --modules Building,Fire --from 2020-11 --to 2026-11 --unit month|day --workers N [--limit K] [--gap-ms MS]
  const a = Object.fromEntries(process.argv.slice(2).join(' ').split('--').filter(Boolean).map(s => { const [k, ...v] = s.trim().split(' '); return [k, v.join(' ')]; }));
  const OUT = a.out, mods = a.modules.split(','), W = +(a.workers || 1), unit = a.unit || 'month', LIMIT = +(a.limit || 1e9), GAP = +(a['gap-ms'] || 0);
  fs.mkdirSync(path.join(OUT, 'raw'), { recursive: true });
  const stFile = path.join(OUT, 'state.json');
  const st = fs.existsSync(stFile) ? JSON.parse(fs.readFileSync(stFile)) : { done: {}, failed: {}, refusals: 0 };
  const save = () => { fs.writeFileSync(stFile + '.tmp', JSON.stringify(st)); fs.renameSync(stFile + '.tmp', stFile); };
  const pad = n => String(n).padStart(2, '0'), us = d => `${pad(d.getUTCMonth() + 1)}/${pad(d.getUTCDate())}/${d.getUTCFullYear()}`, iso = d => d.toISOString().slice(0, 10);
  const wins = []; const [fy, fm] = a.from.split('-').map(Number), [ty, tm] = a.to.split('-').map(Number);
  for (let d = new Date(Date.UTC(fy, fm - 1, +(a['from-day'] || 1))); d <= new Date(Date.UTC(ty, tm, 0)); ) {
    const e = unit === 'week' ? new Date(Math.min(d.getTime() + 6 * 86400000, Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0))) : unit === 'day' ? new Date(d) : unit === 'year' ? new Date(Math.min(Date.UTC(d.getUTCFullYear() + (+(a['span-years'] || 1)) - 1, 11, 31), Date.UTC(ty, tm, 0))) : new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0));
    for (const m of mods) wins.push({ m, s: new Date(d), e });
    d = new Date(e.getTime() + 86400000);
  }
  const todo = wins.filter(w => !st.done[`${w.m}|${iso(w.s)}|${iso(w.e)}`]).slice(0, LIMIT);
  console.log(`windows ${wins.length}, todo ${todo.length}, workers ${W}`);
  let stop = false, n = 0; const t0 = Date.now(), log = fs.createWriteStream(path.join(OUT, 'run.log'), { flags: 'a' });
  async function worker(id) {
    const b = await launch(); let ctx = await freshContext(b), p = await ctx.newPage();
    while (!stop && todo.length) {
      const w = todo.shift(), key = `${w.m}|${iso(w.s)}|${iso(w.e)}`, f = path.join(OUT, 'raw', `${w.m}_${iso(w.s)}_${iso(w.e)}.csv`);
      await ctx.close().catch(()=>{}); ctx = await freshContext(b); p = await ctx.newPage();
      const t1 = Date.now(); let r;
      try { r = await searchExport(p, w.m, us(w.s), us(w.e), f); } catch (e) { r = { error: String(e).slice(0, 200) }; }
      const secs = (Date.now() - t1) / 1000;
      if (r.refused) { st.refusals++; stop = true; log.write(JSON.stringify({ t: new Date().toISOString(), key, ...r, note: 'REFUSAL - source stopped' }) + '\n'); break; }
      if (r.error) { st.failed[key] = (st.failed[key] || 0) + 1; todo.push(w); log.write(JSON.stringify({ t: new Date().toISOString(), key, ...r, secs }) + '\n');
        if (st.failed[key] >= 3) { todo.pop(); }
        await ctx.close(); ctx = await freshContext(b); p = await ctx.newPage(); save(); continue; }
      const buf = fs.readFileSync(f);
      const rec = { source: 'BuildSA Accela Citizen Access (City of San Antonio)', request: { method: 'GET+POSTBACK', url: `https://aca-prod.accela.com/COSA/Cap/CapHome.aspx?module=${w.m}&TabName=${w.m}`, form: { txtGSStartDate: us(w.s), txtGSEndDate: us(w.e), action: 'btnNewSearch then top4btnExport (Download results)' } }, captured_at: new Date().toISOString(), bytes: buf.length, sha256: crypto.createHash('sha256').update(buf).digest('hex'), rows: r.rows, shown: r.shown, secs };
      fs.writeFileSync(f + '.receipt.json', JSON.stringify(rec, null, 1));
      st.done[key] = { rows: r.rows, secs }; n++; save();
      log.write(JSON.stringify({ t: rec.captured_at, key, rows: r.rows, secs, worker: id }) + '\n');
      const SLOW = +(a['slow-s'] || 0), COOL = +(a['cool-ms'] || 0);
      if (SLOW && secs > SLOW && COOL) { log.write(JSON.stringify({ t: new Date().toISOString(), note: `slow window ${secs}s > ${SLOW}s, cooling ${COOL / 1000}s` }) + '\n'); await new Promise(z => setTimeout(z, COOL)); }
      else if (GAP) await new Promise(z => setTimeout(z, GAP));
    }
    await b.close();
  }
  await Promise.all(Array.from({ length: W }, (_, i) => worker(i)));
  const el = (Date.now() - t0) / 1000;
  console.log(JSON.stringify({ completed: n, secs: el, s_per_window: +(el / Math.max(n, 1)).toFixed(1), stopped_on_refusal: stop, remaining: todo.length, failed: st.failed }));
}

const COMMANDS = {
  'day': [cmd_day, '<Module> <start> <end> <outfile>: one date-window export'],
  'run': [cmd_run, 'resumable capture, one CSV per module x window'],
};
const SUB = process.argv[2];
if (!COMMANDS[SUB]) {
  console.error(`usage: node ${process.argv[1]} <subcommand> <args>\nsubcommands:\n` +
    Object.entries(COMMANDS).map(([n, [, h]]) => `  ${n.padEnd(18)} ${h}`).join('\n'));
  process.exit(SUB === '--help' || SUB === '-h' ? 0 : 2);
}
process.argv.splice(2, 1);  // the subcommand's body sees the argv its script saw
await COMMANDS[SUB][0]();
