// SmartGov (Converse, Universal City) browser captures with the approved browser profile.
// usage: node smartgov.mjs enumerate <converse|universal-city> <out-dir>
//        node smartgov.mjs capture <seed.csv> <out-dir> [record-guid ...]
// Called by smartgov.py full.
import { createRequire } from 'module';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import zlib from 'zlib';

// ---- enumerate: was smartgov-enumerate.mjs
async function cmd_enumerate() {
  // Enumerate every Permitting record GUID of one SmartGov jurisdiction (approved browser profile,
  // use-oracle/reference/source-access.md §3, one browser session per jurisdiction).
  //
  //   PLAYWRIGHT_DIR=<dir holding node_modules/playwright> HS=<chrome-headless-shell> \
  //   node smartgov.mjs enumerate <converse|universal-city> <out-dir>
  //
  // Runs the anonymous advanced search (Module = Permitting), then pages with the page's own
  // ApplicationSearchAdvancedResults.gotoPage(n) (0-based, like the pager) and writes <out-dir>/page-NNNNN.json
  // ({page, ids, captured_at}) per results page. Resumable: existing page files are skipped (the
  // session jumps straight to the first missing page). A page is ready when its GUID list is
  // non-empty and differs from the previous page. The last page is the one whose pager offers no
  // higher page; a repeated or empty page is re-checked in up to 3 fresh sessions and, if the pager
  // never ends the list: after 3 fresh-session re-checks the run exits 4 (the caller backs off and
  // resumes). Pages are spaced PAGE_GAP_MS (default 2000 ms). done.json records the end.
  const require = createRequire(path.join(process.env.PLAYWRIGHT_DIR ?? process.cwd(), "node_modules") + "/");
  const { chromium } = require("playwright");
  const UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36";
  const BASES = { converse: "https://ci-converse-tx.smartgovcommunity.com", "universal-city": "https://ci-universalcity-tx.smartgovcommunity.com" };
  const [, , jur, outDir] = process.argv;
  const PAGE_GAP_MS = +(process.env.PAGE_GAP_MS || 2000);  // spacing between result pages
  const base = BASES[jur]; if (!base) throw new Error(`unknown jurisdiction ${jur}`);
  fs.mkdirSync(outDir, { recursive: true });
  if (fs.existsSync(path.join(outDir, "done.json"))) { console.log(JSON.stringify({ jur, already_done: true })); process.exit(0); }
  const pf = (n) => path.join(outDir, `page-${String(n).padStart(5, "0")}.json`);
  const browser = await chromium.launch({ executablePath: process.env.HS, headless: true,
    args: ["--no-sandbox", "--disable-web-security", "--disable-features=site-per-process", "--hide-scrollbars"] });
  async function session() {
    const ctx = await browser.newContext({ userAgent: UA, extraHTTPHeaders: { "Accept-Language": "en-US,en;q=0.9" } });
    await ctx.addInitScript(() => Object.defineProperty(navigator, "webdriver", { get: () => undefined }));
    await ctx.route("**/*", (r) => ["image", "stylesheet", "font", "media", "websocket"].includes(r.request().resourceType()) ? r.abort() : r.continue());
    const p = await ctx.newPage();
    const resp = await p.goto(`${base}/ApplicationPublic/ApplicationSearchAdvanced`, { waitUntil: "domcontentloaded", timeout: 60000 });
    if (resp && resp.status() >= 400) throw new Error(`HTTP ${resp.status()} on search page`);
    await p.selectOption('select[name="Module"]', "Permitting");
    await p.getByRole("button", { name: "Search" }).last().click();
    await p.waitForFunction(() => document.querySelectorAll('[onclick*="Detail/"]').length > 0, null, { timeout: 60000 });
    return { ctx, p };
  }
  const ids = (p) => p.evaluate(() => [...document.querySelectorAll('[onclick*="Detail/"]')].map((e) => e.getAttribute("onclick").match(/Detail\/([0-9a-f-]+)/)[1]));
  const pagerMax = (p) => p.evaluate(() => Math.max(0, ...[...document.querySelectorAll('[onclick*="gotoPage("]')]
    .map((e) => +((e.getAttribute("onclick").match(/gotoPage\((\d+)\)/) || [])[1] || 0))));
  async function load(s, n, before) {
    // page index n (0-based) is gotoPage(n), the pager's own numbering (gotoPage(n + 1) skipped
    // results page 2, observed 2026-11-27 on Converse and Universal City); page 0 is the search result itself
    if (n > 0) {
      await s.p.evaluate((k) => ApplicationSearchAdvancedResults.gotoPage(k), n);
      await s.p.waitForFunction((b) => {
        const x = [...document.querySelectorAll('[onclick*="Detail/"]')].map((e) => (e.getAttribute("onclick").match(/Detail\/([0-9a-f-]+)/) || [])[1]).join(",");
        return x && x !== b;
      }, before, { timeout: 60000 }).catch(() => {});
    }
    return { got: await ids(s.p), max: await pagerMax(s.p) };
  }
  let s = null, prev = null, n = 0, fails = 0, repeats = 0;
  while (fs.existsSync(pf(n))) { prev = JSON.parse(fs.readFileSync(pf(n))).ids; n++; }
  while (true) {
    try {
      if (!s) s = await session();
      const before = (await ids(s.p)).join(",");
      const { got, max } = await load(s, n, before);
      const stale = !got.length || (prev && got.join(",") === prev.join(","));
      if (stale) {
        // A stale or empty page is never the end of the list: the end is only a good page whose pager
        // shows no next page (below). Observed 2026-11-26: after ~85-90 fast pages both SmartGov hosts
        // stopped serving new pages at once (throttle). Re-check in fresh sessions with growing waits,
        // then exit 4 so the caller backs off and resumes from this page.
        repeats++; await s.ctx.close().catch(() => {}); s = null;
        console.log(JSON.stringify({ jur, page: n, stale: true, repeats }));
        if (repeats >= 3) { console.log(JSON.stringify({ jur, page: n, error: "stale page after 3 sessions (throttled?)" })); process.exit(4); }
        await new Promise((r) => setTimeout(r, 60000 * repeats));
        continue;
      }
      repeats = 0;
      fs.writeFileSync(pf(n), JSON.stringify({ page: n, ids: got, pager_max: max, captured_at: new Date().toISOString() }));
      console.log(JSON.stringify({ jur, page: n, ids: got.length, pager_max: max })); prev = got; n++; fails = 0;
      await new Promise((r) => setTimeout(r, PAGE_GAP_MS));
      if (max <= n) {  // gotoPage numbers are 0-based: max <= n means page n was the last
        fs.writeFileSync(path.join(outDir, "done.json"), JSON.stringify({ jur, pages: n, end: "last page in pager", finished_at: new Date().toISOString() }));
        console.log(JSON.stringify({ jur, done: true, pages: n })); break;
      }
    } catch (e) {
      fails++; console.log(JSON.stringify({ jur, page: n, error: e.message.split("\n")[0], fails }));
      if (s) { await s.ctx.close().catch(() => {}); s = null; }
      if (fails >= 6) process.exit(3);
      await new Promise((r) => setTimeout(r, 30000 * fails));
    }
  }
  await browser.close();
}

// ---- capture: was smartgov-capture.mjs
async function cmd_capture() {
  // SmartGov (Converse, Universal City) permit detail capture with the approved browser
  // profile (use-oracle/reference/source-access.md §3). One worker; the measured safe
  // rate is 4 workers (bexar-sources.yaml), so one worker stays well under it.
  //
  //   PLAYWRIGHT_DIR=<dir holding node_modules/playwright> HS=<chrome-headless-shell> \
  //   node smartgov.mjs capture <seed.csv> <out-dir> [record-guid ...]
  //
  // seed.csv: request_identifier,jurisdiction,record_guid,detail_url (pilot seed format).
  // Writes <out-dir>/<guid>/detail.html.gz (full page) and receipt.json (exact request,
  // status, bytes, sha256 of the page text). Readiness: the page text holds
  // "Record Number" and "Location" and is larger than 20 kB.

  const require = createRequire(path.join(process.env.PLAYWRIGHT_DIR ?? process.cwd(), "node_modules") + "/");
  const { chromium } = require("playwright");
  const UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36";
  const BASES = {
    converse: "https://ci-converse-tx.smartgovcommunity.com",
    "universal-city": "https://ci-universalcity-tx.smartgovcommunity.com",
  };

  const [, , seedCsv, outDir, ...pick] = process.argv;
  // Pacing and refusals (full run, 2026-11-26): SmartGov answered HTTP 405 to GET detail pages after
  // ~3 min at 4 unpaced browsers (a throttle: the same URL returned 200 again minutes later).
  // SG_GAP_MS spaces consecutive records; a 405/429/403 stops this process (exit 5) after writing the
  // receipt, so the caller backs off instead of the browser continuing through the chunk.
  const GAP_MS = +(process.env.SG_GAP_MS || 0);
  const REFUSED = new Set([403, 405, 429]);
  // Egress: SG_PROXY (optional, e.g. socks5://host:port, one of CAPTURE_PROXIES) routes this browser
  // through one SOCKS5 exit; SG_EXIT / SG_EXIT_IP name it. Recorded in every receipt.
  const EGRESS = { exit: process.env.SG_EXIT || "direct", proxy: process.env.SG_PROXY || null, ip: process.env.SG_EXIT_IP || null };
  const rows = fs.readFileSync(seedCsv, "utf8").trim().split(/\r?\n/).slice(1).map((l) => l.split(","));
  const want = pick.length ? rows.filter((r) => pick.includes(r[0])) : rows;

  const browser = await chromium.launch({
    executablePath: process.env.HS,
    headless: true,
    args: ["--no-sandbox", "--disable-web-security", "--disable-features=site-per-process", "--hide-scrollbars"],
    ...(EGRESS.proxy ? { proxy: { server: EGRESS.proxy } } : {}),
  });
  const ctx = await browser.newContext({ userAgent: UA, extraHTTPHeaders: { "Accept-Language": "en-US,en;q=0.9" } });
  await ctx.addInitScript(() => Object.defineProperty(navigator, "webdriver", { get: () => undefined }));
  await ctx.route("**/*", (r) =>
    ["image", "stylesheet", "font", "media", "websocket"].includes(r.request().resourceType()) ? r.abort() : r.continue());
  const page = await ctx.newPage();
  const warmed = new Set();
  for (const [id, jurisdiction] of want) {
    const base = BASES[jurisdiction];
    if (!base) throw new Error(`unknown SmartGov jurisdiction ${jurisdiction}`);
    if (!warmed.has(jurisdiction)) {
      await page.goto(`${base}/Public/Home`, { waitUntil: "domcontentloaded" });
      warmed.add(jurisdiction);
    }
    const url = `${base}/PermittingPublic/PermitLandingPagePublic/Index/${id}`;
    let ready = false, status = null, html = "";
    for (let attempt = 0; attempt < 3 && !ready; attempt++) {
      try {
        status = (await page.goto(`${url}?_conv=1`, { waitUntil: "domcontentloaded", timeout: 30000 }))?.status() ?? null;
        if (REFUSED.has(status)) break;
        await page.waitForFunction(() => /Record Number/.test(document.body?.innerText || "") && /Location/.test(document.body.innerText), null, { timeout: 15000 });
        html = await page.content();
        ready = html.length > 20000;
      } catch (e) {
        console.error(`retry ${id}: ${e.message.split("\n")[0]}`);
      }
    }
    const dir = path.join(outDir, id);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "detail.html.gz"), zlib.gzipSync(html));
    const receipt = {
      request_identifier: id,
      jurisdiction,
      source_http_request: { method: "GET", url, multiValueQueryString: { _conv: ["1"] } },
      http_status: status,
      ready,
      bytes: Buffer.byteLength(html),
      sha256: crypto.createHash("sha256").update(html).digest("hex"),
      captured_at: new Date().toISOString(),
      browser_profile: "use-oracle/reference/source-access.md §3",
      egress: EGRESS,
    };
    fs.writeFileSync(path.join(dir, "receipt.json"), JSON.stringify(receipt, null, 1));
    console.log(id, jurisdiction, status, ready, receipt.bytes);
    if (REFUSED.has(status)) { await browser.close(); process.exit(5); }
    if (GAP_MS) await new Promise((r) => setTimeout(r, GAP_MS));
  }
  await browser.close();
}

const COMMANDS = {
  'enumerate': [cmd_enumerate, '<jurisdiction> <out-dir>: every Permitting record GUID'],
  'capture': [cmd_capture, '<seed.csv> <out-dir> [guid ...]: detail pages'],
};
const SUB = process.argv[2];
if (!COMMANDS[SUB]) {
  console.error(`usage: node ${process.argv[1]} <subcommand> <args>\nsubcommands:\n` +
    Object.entries(COMMANDS).map(([n, [, h]]) => `  ${n.padEnd(18)} ${h}`).join('\n'));
  process.exit(SUB === '--help' || SUB === '-h' ? 0 : 2);
}
process.argv.splice(2, 1);  // the subcommand's body sees the argv its script saw
await COMMANDS[SUB][0]();
