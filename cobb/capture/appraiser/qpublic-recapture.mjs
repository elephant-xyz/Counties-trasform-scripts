// qPublic (Cobb GA, AppID 1051) recapture on a US desktop (a Mac) with its own Google Chrome.
// Same request and context policy as runtime/src/counties/cobb/capture.mjs (fresh context per
// attempt, webdriver hidden, images/CSS/fonts/media blocked), but readiness also waits for the
// END of the report page, so a page still streaming in after the Cloudflare redirect is not saved.
//
// usage: node qpublic-recapture.mjs <parcel-list.txt> [--out DIR] [--workers N] [--headed] [--ua mac|linux120]
// Writes <out>/<PARID>/page.full.html.gz and <out>/<PARID>/receipt.json; skips parcels whose
// receipt already says "captured" (resume). Prints one JSON line per parcel and a summary.
import { createHash } from "node:crypto";
import { mkdir, readFile, rename, writeFile, access } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { gzipSync } from "node:zlib";
import { chromium } from "playwright-core";

const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : fallback;
};
const listFile = args[0];
const outDir = opt("--out", process.env.COBB_QPUBLIC_OUT_DIR ?? path.resolve("qpublic-recapture-out"));
const workers = Number(opt("--workers", "1"));
const headed = args.includes("--headed");
const uaKind = opt("--ua", "mac");
const CHROME = process.env.CHROME_PATH ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

const QUERY = { AppID: "1051", LayerID: "23951", PageTypeID: "4", PageID: "9969" };
const BASE = "https://qpublic.schneidercorp.com/Application.aspx";
const url = (id) => `${BASE}?${new URLSearchParams({ ...QUERY, KeyValue: id })}`;
const BLOCKED = new Set(["image", "stylesheet", "font", "media", "websocket"]);
const UA = {
  mac: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36",
  linux120: "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36",
}[uaKind];
// The last server-rendered script of a qPublic report page; present only once the whole document
// has been received (see a complete page.full.html.gz: it sits just before </form>).
const END_MARKER = "sethlkLastUpdatedText";

const sha256 = (b) => createHash("sha256").update(b).digest("hex");
const exists = (p) => access(p).then(() => true, () => false);

async function loadOnce(browser, id) {
  const context = await browser.newContext({ userAgent: UA, locale: "en-US", timezoneId: "America/New_York",
    extraHTTPHeaders: { "Accept-Language": "en-US,en;q=0.9" } });
  const started = Date.now();
  try {
    await context.addInitScript(() => Object.defineProperty(navigator, "webdriver", { get: () => undefined }));
    await context.route("**/*", (r) => (BLOCKED.has(r.request().resourceType()) ? r.abort() : r.continue()));
    const page = await context.newPage();
    const resp = await page.goto(url(id), { waitUntil: "domcontentloaded", timeout: 30_000 }).catch(() => null);
    const ready = await page.waitForFunction(
      ([pid, marker]) => document.title.includes(`Report: ${pid}`) && document.readyState !== "loading" &&
        document.body && document.body.innerHTML.includes("Assessed Values") && document.documentElement.outerHTML.includes(marker),
      [id, END_MARKER], { timeout: 30_000, polling: 250 }).then(() => true, () => false);
    const html = await page.content().catch(() => "");
    const title = await page.title().catch(() => "");
    return { ready, html, title, firstStatus: resp ? resp.status() : null, elapsedMs: Date.now() - started };
  } finally {
    await context.close().catch(() => {});
  }
}

function classify(r) {
  if (r.ready) {
    if (!/class="title"[^>]*>\s*Composite Summary\s*</.test(r.html)) return "blank-report";
    if (Buffer.byteLength(r.html) < 20_000) return "too-small";
    return "captured";
  }
  const t = `${r.title}\n${r.html.slice(0, 20_000)}`;
  if (/just a moment|cf-chl|challenge-platform|cf_chl_opt|attention required/i.test(t) && !/qpublic|schneider/i.test(r.title)) return "challenge";
  if (r.title.includes("Report:") && !r.html.includes(END_MARKER)) return "truncated";
  return "not-report";
}

async function one(browser, id) {
  const dir = path.join(outDir, id);
  const receiptFile = path.join(dir, "receipt.json");
  if (await exists(receiptFile)) {
    const prev = JSON.parse(await readFile(receiptFile, "utf8"));
    if (prev.outcome === "captured") return { id, outcome: "captured", resumed: true };
  }
  await mkdir(dir, { recursive: true });
  const attempts = [];
  let r, outcome;
  for (let a = 1; a <= 3; a += 1) {
    r = await loadOnce(browser, id);
    outcome = classify(r);
    attempts.push({ attempt: a, outcome, firstStatus: r.firstStatus, bytes: Buffer.byteLength(r.html), elapsedMs: r.elapsedMs });
    if (outcome === "captured" || outcome === "blank-report" || outcome === "not-report") break;
  }
  const html = Buffer.from(r.html, "utf8");
  const sections = (r.html.match(/<section[^>]+id="ctlBodyPane_ctl\d+_mSection"/g) || []).length;
  const sales = /gvwSales/.test(r.html);
  const noData = r.html.includes("No data available");
  if (html.length) {
    const tmp = path.join(dir, `page.full.html.gz.${process.pid}.tmp`);
    await writeFile(tmp, gzipSync(html, { level: 9 }));
    await rename(tmp, path.join(dir, outcome === "captured" ? "page.full.html.gz" : `page.${outcome}.html.gz`));
  }
  const receipt = { parcel_id: id, outcome, title: r.title.slice(0, 200), request: { method: "GET", url: url(id) },
    attempts, bytes: html.length, sha256: html.length ? sha256(html) : null, modules: sections, hasSalesTable: sales,
    hasNoDataBlock: noData, endMarker: r.html.includes(END_MARKER), browser: `Google Chrome (${headed ? "headed" : "headless"})`,
    userAgent: UA, host: os.hostname(), recordedAt: new Date().toISOString() };
  await writeFile(receiptFile, `${JSON.stringify(receipt, null, 2)}\n`);
  return { id, outcome, attempts: attempts.length, bytes: html.length, modules: sections, sales, ms: attempts.reduce((s, x) => s + x.elapsedMs, 0) };
}

const ids = [...new Set((await readFile(listFile, "utf8")).split(/\s+/).map((s) => s.trim()).filter((s) => /^\d{11}$/.test(s)))];
await mkdir(outDir, { recursive: true });
const browser = await chromium.launch({ executablePath: CHROME, headless: !headed,
  args: ["--disable-blink-features=AutomationControlled", "--no-first-run", "--no-default-browser-check"] });
const counts = {};
let next = 0;
const t0 = Date.now();
async function worker() {
  while (next < ids.length) {
    const id = ids[next++];
    const res = await one(browser, id).catch((e) => ({ id, outcome: "error", error: String(e).slice(0, 200) }));
    counts[res.outcome] = (counts[res.outcome] || 0) + 1;
    console.log(JSON.stringify(res));
  }
}
await Promise.all(Array.from({ length: Math.max(1, workers) }, worker));
await browser.close();
console.log(JSON.stringify({ summary: counts, parcels: ids.length, seconds: Math.round((Date.now() - t0) / 1000) }));
