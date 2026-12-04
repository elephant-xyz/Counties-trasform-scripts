#!/usr/bin/env node
// Download every permit search row from a Tyler EnerGov Civic Self Service portal.
// First used for EPIC-LA (LA County Public Works: unincorporated LA County and its contract
// cities), then for EnerGov cities. The public search returns at most 100 pages x 100 rows per query, so the full set is
// read in ApplyDate windows split until each window holds <= 10,000 rows. Every row has
// an ApplyDate (the all-dates total equals the unfiltered total), and day-granular windows
// partition the set exactly. Rows are stored raw; mapping to the lexicon happens later.
//   node bin/energov-permit-download.mjs <key> <selfServiceBaseUrl> <jobId> [--allow-undated N]
// Rerun to resume: finished windows are skipped by checkpoint.
// Writes data/artifacts/permits/los-angeles-energov/<key>/<jobId>/{pages,checkpoints}/ + summary.json
// (EPIC-LA's first run, epicla-full-2026-11, lives under los-angeles-epicla/.)
// --allow-undated N: accept up to N rows that have no ApplyDate (no date window can reach
// them); the count is recorded in summary.json as a known gap.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import path from "node:path";

import puppeteer from "puppeteer-core";

const [key, BASE, jobId] = process.argv.slice(2);
if (!jobId) throw new Error("usage: energov-permit-download.mjs <key> <selfServiceBaseUrl> <jobId> [--allow-undated N]");
const allowIdx = process.argv.indexOf("--allow-undated");
const ALLOW_UNDATED = allowIdx > 0 ? Number(process.argv[allowIdx + 1]) : 0;
const EXPECTED_TENANT = process.env.EXPECTED_TENANT?.trim() || null;
let tenantSeen = null;
const PAGE_SIZE = 100;
const WINDOW_CAP = 100 * PAGE_SIZE;
const DELAY_MS = Number(process.env.EPICLA_DELAY_MS ?? 1000);
const FIRST_DAY = "1900-01-01";
const TODAY = new Date().toISOString().slice(0, 10);
// Stop at yesterday so applications filed during the run cannot shift the final count.
const LAST_DAY = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
const executablePath = process.env.CHROME_EXECUTABLE_PATH?.trim();
if (!executablePath) throw new Error("set CHROME_EXECUTABLE_PATH");

const root = path.resolve("data/artifacts/permits/los-angeles-energov", key, jobId);
for (const dir of ["pages", "checkpoints"]) mkdirSync(path.join(root, dir), { recursive: true });
const writeAtomic = (file, data) => {
  writeFileSync(`${file}.tmp`, data);
  renameSync(`${file}.tmp`, file);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (msg) => console.log(`${new Date().toISOString()} ${msg}`);

let browser = null;
let session = null;
let nextAt = 0;

async function openSession() {
  browser ??= await puppeteer.launch({ executablePath, headless: true });
  const page = await browser.newPage();
  const responseP = page.waitForResponse(
    (r) => /\/api\/energov\/search\/search$/i.test(r.url()) && r.request().method() === "POST",
    { timeout: 60_000 },
  );
  await page.goto(`${BASE}#/search?m=1&fm=1&ps=10&pn=1&em=true&st=__elephant_bootstrap__`, {
    waitUntil: "domcontentloaded",
    timeout: 60_000,
  });
  const response = await responseP;
  if (!response.ok()) throw new Error(`bootstrap HTTP ${response.status()}`);
  const headers = Object.fromEntries(
    Object.entries(response.request().headers()).filter(([k]) => /tenant/i.test(k)),
  );
  if (EXPECTED_TENANT && headers.tenantname !== EXPECTED_TENANT) {
    throw new Error(`unexpected Tyler tenant ${JSON.stringify(headers)}`);
  }
  if (tenantSeen && headers.tenantname !== tenantSeen) throw new Error(`tenant changed to ${headers.tenantname}`);
  tenantSeen = headers.tenantname;
  const api = response.url().replace(/\/api\/energov\/search\/search$/i, "");
  return { page, headers, api, template: JSON.parse(response.request().postData()) };
}

async function search(criteria, pageNumber) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      session ??= await openSession();
      const wait = nextAt - Date.now();
      if (wait > 0) await sleep(wait);
      nextAt = Date.now() + DELAY_MS;
      const body = structuredClone(session.template);
      Object.assign(body, {
        SearchModule: 2, FilterModule: 0, Keyword: "", ExactMatch: true,
        PageNumber: pageNumber, PageSize: PAGE_SIZE, SortBy: "PermitNumber.keyword", SortAscending: true,
      });
      Object.assign(body.PermitCriteria, {
        PermitTypeId: "none", PermitStatusId: "none", ParcelNumber: null,
        PageNumber: pageNumber, PageSize: PAGE_SIZE, SortBy: "PermitNumber.keyword", SortAscending: true,
        ...criteria,
      });
      const r = await session.page.evaluate(
        async ({ url, headers, body }) => {
          const x = await fetch(url, {
            method: "POST",
            headers: { "content-type": "application/json;charset=UTF-8", accept: "application/json", ...headers },
            credentials: "include",
            body: JSON.stringify(body),
            signal: AbortSignal.timeout(60_000),
          });
          return { status: x.status, text: await x.text() };
        },
        { url: `${session.api}/api/energov/search/search`, headers: session.headers, body },
      );
      if (r.status !== 200) throw new Error(`search HTTP ${r.status}`);
      const json = JSON.parse(r.text);
      if (!json.Success || !json.Result) throw new Error(`search not successful: ${r.text.slice(0, 200)}`);
      return json.Result;
    } catch (error) {
      if (attempt >= 6) throw error;
      log(`retry ${attempt}: ${error.message}`);
      await session?.page.close().catch(() => undefined);
      session = null;
      await sleep(5000 * attempt);
    }
  }
}

const dayMs = 86_400_000;
const addDays = (day, n) => new Date(Date.parse(`${day}T00:00:00Z`) + n * dayMs).toISOString().slice(0, 10);
const spanDays = (from, to) => (Date.parse(to) - Date.parse(from)) / dayMs + 1;
const windowCriteria = (from, to) => ({ ApplyDateFrom: from, ApplyDateTo: to });

async function total(criteria) {
  return (await search(criteria, 1)).TotalFound;
}

// Split [from, to] until every window is under the cap; returns terminal windows in order.
async function plan(from, to, known = null) {
  const n = known ?? (await total(windowCriteria(from, to)));
  if (n <= WINDOW_CAP) return [{ from, to, expected: n }];
  if (from === to) throw new Error(`one day ${from} holds ${n} rows, over the ${WINDOW_CAP} cap`);
  const mid = addDays(from, Math.floor(spanDays(from, to) / 2) - 1);
  return [...(await plan(from, mid)), ...(await plan(addDays(mid, 1), to))];
}

const started = new Date().toISOString();
const sourceCountStart = await total({});
const appliedAll = await total(windowCriteria(FIRST_DAY, "2100-12-31"));
log(`source total ${sourceCountStart}, ApplyDate-bounded total ${appliedAll}`);
const undated = sourceCountStart - appliedAll;
if (undated > ALLOW_UNDATED) {
  throw new Error(`ApplyDate windows would miss ${undated} rows (allowed ${ALLOW_UNDATED})`);
}

const planFile = path.join(root, "windows.json");
let windows;
if (existsSync(planFile)) {
  windows = JSON.parse(readFileSync(planFile, "utf8"));
} else {
  windows = [];
  for (let year = 1900; year <= Number(LAST_DAY.slice(0, 4)); year += year < 2000 ? 100 : 1) {
    const from = `${year}-01-01`;
    const to = year < 2000 ? "1999-12-31" : year === Number(LAST_DAY.slice(0, 4)) ? LAST_DAY : `${year}-12-31`;
    windows.push(...(await plan(from, to)));
  }
  // Today and any future-dated (data-entry error) applications; this window may grow during the run.
  windows.push({ from: TODAY, to: "2100-12-31", expected: await total(windowCriteria(TODAY, "2100-12-31")), open: true });
  writeAtomic(planFile, JSON.stringify(windows, null, 1));
}
log(`${windows.length} windows planned`);

let received = 0;
let resumed = 0;
for (const w of windows) {
  const key = `apply-${w.from}_${w.to}`;
  const cp = path.join(root, "checkpoints", `${key}.json`);
  if (existsSync(cp)) {
    received += JSON.parse(readFileSync(cp, "utf8")).receivedCount;
    resumed += 1;
    continue;
  }
  const rows = new Map();
  let reported = null;
  let pages = null;
  for (let pageNumber = 1; ; pageNumber += 1) {
    const result = await search(windowCriteria(w.from, w.to), pageNumber);
    reported ??= result.TotalFound;
    pages ??= result.TotalPages;
    if (result.TotalFound !== reported) throw new Error(`${key} total drifted ${reported} -> ${result.TotalFound}`);
    for (const row of result.EntityResults ?? []) {
      const prior = rows.get(row.CaseId);
      if (prior && prior.CaseNumber !== row.CaseNumber) throw new Error(`${key} CaseId reused: ${row.CaseId}`);
      rows.set(row.CaseId, row);
    }
    if (pageNumber >= pages || !(result.EntityResults ?? []).length) break;
  }
  if (rows.size !== reported) throw new Error(`${key} reported ${reported} rows, received ${rows.size} unique`);
  const lines = [...rows.values()].map((r) => JSON.stringify(r)).join("\n");
  writeAtomic(path.join(root, "pages", `${key}.jsonl.gz`), gzipSync(`${lines}\n`));
  writeAtomic(cp, JSON.stringify({ key, ...w, reported, receivedCount: rows.size, pages, at: new Date().toISOString() }));
  received += rows.size;
  log(`${key} rows=${rows.size} (planned ${w.expected}) total=${received}`);
}

const closed = windows.filter((w) => !w.open);
const boundedStart = closed.reduce((t, w) => t + w.expected, 0);
const openReceived = windows.filter((w) => w.open)
  .reduce((t, w) => t + JSON.parse(readFileSync(path.join(root, "checkpoints", `apply-${w.from}_${w.to}.json`), "utf8")).receivedCount, 0);
const boundedEnd = await total(windowCriteria(FIRST_DAY, LAST_DAY));
const sourceCountEnd = await total({});
const summary = {
  key, baseUrl: BASE, api: session?.api, tenant: tenantSeen, jobId, started, finished: new Date().toISOString(),
  undatedRowsNotReachable: undated,
  firstDay: FIRST_DAY, lastDay: LAST_DAY,
  sourceCountStart, sourceCountEnd, boundedStart, boundedEnd, openWindowReceived: openReceived, receivedCount: received,
  windows: windows.length, resumedWindows: resumed,
  status: received - openReceived === boundedEnd && boundedStart === boundedEnd ? "complete" : "mismatch",
};
writeAtomic(path.join(root, "summary.json"), JSON.stringify(summary, null, 2));
log(JSON.stringify(summary));
await browser?.close();
if (summary.status !== "complete") process.exit(2);
