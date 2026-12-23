/**
 * Cobb County, GA capture plug-in: Schneider qPublic (AppID 1051) parcel
 * report, behind a Cloudflare managed challenge that `elephant-cli prepare`
 * (1.x and 2) cannot pass. User-approved deviation for qPublic only (see
 * `docs/cobb-county-findings.md`).
 *
 * Writes the ZIP `prepare` would have written, the layout the Cobb transform
 * (`Counties-trasform-scripts/cobb`) reads: the four seed files from the
 * CLI's seed-mode transform (`parcel.json`, `address.json`,
 * `property_seed.json`, `unnormalized_address.json`; `source_http_request` =
 * GET of the report URL with `multiValueQueryString`, no headers) plus
 * `<PARID>.html` at the root.
 *
 * `<PARID>.html` is the TRIMMED report: `<!doctype html><html><head>` + the
 * page's `<title>` + `</head><body>` + `main#maincontent` + `</body></html>`.
 * Every report module (`section#ctlBodyPane_ctlNN_mSection`) is inside
 * `main#maincontent`; the rest of the page (scripts, navigation, footer) is
 * ~60% of its bytes and none of the transform's input. The title and main
 * element are byte-for-byte slices of the captured document (htmlparser2
 * source offsets), not a re-serialization, so the trimmed document parses to
 * the same report tree. The full page is kept beside capture.zip as
 * `page.full.html.gz`, outside the ZIP, with its sha256 and the trim rule
 * (selector, input and output bytes) in `capture-receipt.json`. Readiness is
 * decided on the full page before trimming; a full page with no
 * `main#maincontent`, or none of the report modules inside it, is retryable.
 *
 * Browser method (measured 2026-11-25): chrome-headless-shell through
 * playwright-core, Chrome/120 user agent, `navigator.webdriver` hidden,
 * images/CSS/fonts/media/websockets blocked. The first response is a
 * Cloudflare 403 that clears in about 2 s. Cloudflare allows two reports per
 * browser context, so every capture gets a fresh context; one browser is
 * shared per process. Ready ONLY when the title contains `Report: <PARID>`
 * AND the body contains `Assessed Values`.
 *
 * Outcomes: `captured`; `dead` only for an invalid PARID or a ready report
 * with no `Composite Summary` section (qPublic's blank shell for a retired or
 * unknown key); a thrown error (retryable) for every page that never became
 * ready: the challenge never cleared, or the page is still the generic
 * `qPublic - Cobb County, GA - Report` page or a partial report when the ready
 * wait ends (run `full-20261126` filed 298 such slow pages as dead). Attempts
 * use a fresh context each and back off between them; the last not-ready page
 * is kept as `page.not-ready.html.gz` with its outcome in
 * `capture-receipt.json`. The runtime retries the thrown error with backoff
 * and pauses the invocation at its retry limit: never a dead marker.
 *
 * Environment:
 * - `COBB_QPUBLIC_CHROME`: chrome-headless-shell executable (required).
 * - `COBB_PLAYWRIGHT_CORE`: path to the playwright-core package directory or
 *   its `index.mjs`; default `playwright-core` from node resolution.
 * - `ELEPHANT_CLI`: CLI for the seed-mode transform (as the services use).
 */
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";
import { gzipSync } from "node:zlib";

import AdmZip from "adm-zip";
import { load } from "cheerio";

const execFileAsync = promisify(execFile);

export const REPORT_URL = "https://qpublic.schneidercorp.com/Application.aspx";
export const REPORT_QUERY = Object.freeze({ AppID: "1051", LayerID: "23951", PageTypeID: "4", PageID: "9969" });
const USER_AGENT =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36";
const BROWSER_ARGS = ["--no-sandbox", "--disable-web-security", "--disable-features=site-per-process", "--hide-scrollbars"];
const BLOCKED_TYPES = new Set(["image", "stylesheet", "font", "media", "websocket"]);
const SEED_FILES = ["parcel.json", "address.json", "property_seed.json", "unnormalized_address.json"];
const NAVIGATION_TIMEOUT_MS = 30_000;
/**
 * Good reports are ready in 2-3 s; the 298 pages `full-20261126` filed as
 * dead were still loading at 15 s. 45 s per attempt, 3 attempts and the
 * backoff stay well under the runtime's 10-minute capture timeout
 * (worst case 3 x (30 s navigation + 45 s ready) + 20 s backoff).
 */
export const READY_TIMEOUT_MS = 45_000;
/** A real report is ~100-400 KB; anything this small is not one. */
const MIN_REPORT_BYTES = 20_000;
export const ATTEMPTS = 3;
/** Wait before attempt 2 and 3 (plus up to 1 s jitter). */
export const RETRY_BACKOFF_MS = Object.freeze([5_000, 15_000]);
/** The element that holds every report module, and the modules inside it. */
export const TRIM_SELECTOR = "main#maincontent";
const MODULE_SELECTOR = 'section[id^="ctlBodyPane_"][id$="_mSection"]';
/** The full page, kept beside capture.zip (not inside it). */
export const FULL_PAGE_FILE = "page.full.html.gz";
/** The last page that never became ready, kept for diagnosis. */
export const NOT_READY_PAGE_FILE = "page.not-ready.html.gz";

export function reportUrl(parid) {
  const query = new URLSearchParams({ ...REPORT_QUERY, KeyValue: parid });
  return `${REPORT_URL}?${query.toString()}`;
}

export function multiValueQueryString(parid) {
  return Object.fromEntries(
    Object.entries({ ...REPORT_QUERY, KeyValue: parid }).map(([key, value]) => [key, [value]]),
  );
}

let browserPromise = null;

async function loadPlaywright() {
  const configured = process.env.COBB_PLAYWRIGHT_CORE?.trim();
  if (!configured) return import("playwright-core");
  const entry = configured.endsWith(".mjs") || configured.endsWith(".js")
    ? configured
    : path.join(configured, "index.mjs");
  return import(pathToFileURL(entry).href);
}

async function browser() {
  if (browserPromise) {
    const existing = await browserPromise.catch(() => null);
    if (existing?.isConnected()) return existing;
    browserPromise = null;
  }
  const executablePath = process.env.COBB_QPUBLIC_CHROME?.trim();
  if (!executablePath) throw new Error("COBB_QPUBLIC_CHROME is not set (chrome-headless-shell path)");
  browserPromise = (async () => {
    const { chromium } = await loadPlaywright();
    return chromium.launch({ executablePath, headless: true, args: BROWSER_ARGS });
  })();
  return browserPromise;
}

/** Close the shared browser (tests and shutdown). */
export async function closeBrowser() {
  const current = browserPromise;
  browserPromise = null;
  const instance = await current?.catch(() => null);
  await instance?.close().catch(() => {});
}

/** A real report has a `Composite Summary` section heading (blank shells do not). */
export function hasSummarySection(html) {
  return /class="title"[^>]*>\s*Composite Summary\s*</.test(html);
}

/**
 * Classify a page that never became ready. Every kind is retryable:
 * - `challenge`: Cloudflare is still challenging;
 * - `partial-report`: the title names a report, but the body is incomplete;
 * - `not-ready`: anything else, such as the generic
 *   `qPublic - Cobb County, GA - Report` page of a report still loading.
 * A retired or unknown key is not among them: qPublic answers it with a ready
 * blank shell, which `capture()` files as dead (`hasSummarySection`).
 */
export function classifyPage({ title, html }) {
  const text = `${title}\n${html.slice(0, 20_000)}`;
  if (/just a moment|cf-chl|challenge-platform|cf_chl_opt|attention required|cloudflare/i.test(text) && !/qpublic|schneider/i.test(title)) {
    return "challenge";
  }
  if (/Report:/.test(title)) return "partial-report";
  return "not-ready";
}

/** Backoff before attempt `attempt` (2, 3, ...), with up to 1 s jitter. */
export function retryDelayMs(attempt, random = Math.random) {
  const base = RETRY_BACKOFF_MS[Math.min(attempt - 2, RETRY_BACKOFF_MS.length - 1)] ?? 0;
  return base + Math.floor(random() * 1_000);
}

function sleep(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason ?? new Error("capture aborted"));
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal.reason ?? new Error("capture aborted"));
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");

/**
 * Trim a captured report to `<title>` + `main#maincontent`, exactly:
 * `<!doctype html><html><head><title>…</title></head><body><main id="maincontent" …>…</main></body></html>`.
 * The title's content and the whole main element are copied verbatim from
 * `html` (htmlparser2 source offsets; raw-text elements such as `<script>`
 * are tokenized, so a `</main>` inside one cannot end the slice). Returns
 * `{ ok: true, html, sections }` or `{ ok: false, reason }`.
 */
export function trimReport(html) {
  const $ = load(html, { xml: { xmlMode: false, decodeEntities: true, withStartIndices: true, withEndIndices: true } });
  const main = $(TRIM_SELECTOR).first();
  const node = main.get(0);
  if (!node) return { ok: false, reason: `no ${TRIM_SELECTOR}` };
  const sections = main.find(MODULE_SELECTOR).length;
  if (sections === 0) return { ok: false, reason: `${TRIM_SELECTOR} has no ctlBodyPane report modules` };
  if (!Number.isInteger(node.startIndex) || !Number.isInteger(node.endIndex) || !/<\/main\s*>$/i.test(html.slice(node.startIndex, node.endIndex + 1))) {
    return { ok: false, reason: `${TRIM_SELECTOR} is not closed in the captured document` };
  }
  const title = $("title").get(0);
  let titleText = "";
  if (title && title.children.length) {
    const first = title.children[0];
    const last = title.children[title.children.length - 1];
    titleText = html.slice(first.startIndex, last.endIndex + 1);
  }
  const trimmed =
    `<!doctype html><html><head><title>${titleText}</title></head><body>` +
    html.slice(node.startIndex, node.endIndex + 1) +
    "</body></html>";
  return { ok: true, html: trimmed, sections };
}

async function writeAtomic(file, bytes) {
  const temporary = `${file}.${process.pid}.${Date.now()}.tmp`;
  await writeFile(temporary, bytes);
  await rename(temporary, file);
}

async function loadOnce(parid) {
  const instance = await browser();
  const context = await instance.newContext({
    userAgent: USER_AGENT,
    extraHTTPHeaders: { "Accept-Language": "en-US,en;q=0.9" },
  });
  const started = Date.now();
  try {
    await context.addInitScript(() =>
      Object.defineProperty(navigator, "webdriver", { get: () => undefined }),
    );
    await context.route("**/*", (route) =>
      BLOCKED_TYPES.has(route.request().resourceType()) ? route.abort() : route.continue(),
    );
    const page = await context.newPage();
    const response = await page
      .goto(reportUrl(parid), { waitUntil: "domcontentloaded", timeout: NAVIGATION_TIMEOUT_MS })
      .catch(() => null);
    const ready = await page
      .waitForFunction(
        (id) => document.title.includes(`Report: ${id}`) && document.body.innerHTML.includes("Assessed Values"),
        parid,
        { timeout: READY_TIMEOUT_MS },
      )
      .then(() => true)
      .catch(() => false);
    const html = await page.content().catch(() => "");
    const title = await page.title().catch(() => "");
    const finalResponse = await page
      .evaluate(() => performance.getEntriesByType("navigation").at(-1)?.responseStatus ?? null)
      .catch(() => null);
    return {
      ready,
      html,
      title,
      firstStatus: response ? response.status() : null,
      finalStatus: finalResponse,
      elapsedMs: Date.now() - started,
    };
  } finally {
    await context.close().catch(() => {});
  }
}

async function seedFiles(parid, situsAddress, sourceIdentifier, scratch) {
  const cli = process.env.ELEPHANT_CLI?.trim() || "elephant-cli";
  const header = ["parcel_id", "address", "method", "url", "multiValueQueryString", "source_identifier", "county"];
  const values = [parid, situsAddress ?? "", "GET", REPORT_URL, JSON.stringify(multiValueQueryString(parid)), sourceIdentifier ?? parid, "Cobb"];
  const cell = (value) => (/[",\n\r]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value);
  const input = new AdmZip();
  input.addFile("seed.csv", Buffer.from(`${header.join(",")}\n${values.map(cell).join(",")}\n`));
  const inputZip = path.join(scratch, "seed.zip");
  const outputZip = path.join(scratch, "seed-out.zip");
  input.writeZip(inputZip);
  try {
    await execFileAsync(cli, ["transform", "--input-zip", inputZip, "--output-zip", outputZip], {
      cwd: scratch,
      timeout: 120_000,
      maxBuffer: 8 * 1024 * 1024,
    });
  } catch (error) {
    const message = String(error.stderr || error.message).trim().split("\n").at(-1)?.slice(0, 300);
    throw new Error(`seed-mode transform failed: ${message}`);
  }
  const output = new AdmZip(outputZip);
  const files = {};
  for (const name of SEED_FILES) {
    const entry = output.getEntry(`data/${name}`);
    if (!entry) throw new Error(`seed-mode transform wrote no data/${name}`);
    files[name] = entry.getData();
  }
  return files;
}

/**
 * Capture-plugin contract (services/lib/county-config.ts): write the prepared
 * ZIP to `input.dest`; return `{status: "captured"}` or `{status: "dead", reason}`,
 * or throw (retryable).
 */
export async function capture(input, ctx = {}) {
  return captureWith(input, { signal: ctx?.signal });
}

/**
 * `capture()` with its effects injectable (tests): `loadPage(parid)` returns
 * `{ready, html, title, firstStatus, finalStatus, elapsedMs}`,
 * `sleep(ms, signal)` waits between attempts, `buildSeedFiles(...)` returns the
 * four seed files.
 */
export async function captureWith(input, deps = {}) {
  const loadPage = deps.loadPage ?? loadOnce;
  const wait = deps.sleep ?? sleep;
  const buildSeedFiles = deps.buildSeedFiles ?? seedFiles;
  const signal = deps.signal;
  const parid = String(input.parcel_id ?? "").trim();
  if (!/^\d{11}$/.test(parid)) return { status: "dead", reason: `invalid-parid: not 11 digits` };
  // The runtime does not create the parcel directory before capture.
  await mkdir(input.parcelDir, { recursive: true });
  let result = null;
  const attempts = [];
  for (let attempt = 1; attempt <= ATTEMPTS; attempt += 1) {
    if (attempt > 1) await wait(retryDelayMs(attempt), signal);
    result = await loadPage(parid);
    const entry = {
      attempt,
      firstStatus: result.firstStatus,
      finalStatus: result.finalStatus,
      ready: result.ready,
      elapsedMs: result.elapsedMs,
      bytes: Buffer.byteLength(result.html),
    };
    if (!result.ready) entry.outcome = classifyPage(result);
    attempts.push(entry);
    if (result.ready) break;
  }
  const receiptPath = path.join(input.parcelDir, "capture-receipt.json");
  const receipt = {
    parcel_id: parid,
    source: "qpublic",
    request: { method: "GET", url: REPORT_URL, multiValueQueryString: multiValueQueryString(parid) },
    attempts,
    contextPolicy: "fresh browser context per attempt",
    recordedAt: new Date().toISOString(),
  };
  if (!result.ready) {
    // Never dead: a page that did not become ready is slow, partial or still
    // challenged. Keep it for diagnosis and throw, so the runtime retries.
    const kind = classifyPage(result);
    const page = Buffer.from(result.html, "utf8");
    let notReadyPage = null;
    if (page.length) {
      const gzipped = gzipSync(page, { level: 9 });
      await writeAtomic(path.join(input.parcelDir, NOT_READY_PAGE_FILE), gzipped);
      notReadyPage = { file: NOT_READY_PAGE_FILE, attempt: attempts.length, bytes: page.length, sha256: sha256(page), gzipBytes: gzipped.length };
    }
    await writeFile(
      receiptPath,
      `${JSON.stringify({ ...receipt, outcome: kind, retryable: true, title: result.title.slice(0, 200), notReadyPage }, null, 2)}\n`,
    );
    if (kind === "challenge") {
      throw new Error(`qpublic-challenge-not-cleared after ${ATTEMPTS} fresh contexts (first ${result.firstStatus})`);
    }
    throw new Error(
      `qpublic-${kind}: not ready after ${ATTEMPTS} fresh contexts of ${READY_TIMEOUT_MS / 1000} s ` +
        `(title "${result.title.slice(0, 120) || "untitled page"}", ${page.length} bytes); retryable, not dead`,
    );
  }
  if (!hasSummarySection(result.html)) {
    // qPublic renders a "Report: <PARID>" shell with the Assessed Values
    // heading for any key, including retired or unknown parcels; only a real
    // report has the Composite Summary section the transform reads.
    await writeFile(receiptPath, `${JSON.stringify({ ...receipt, outcome: "blank-report" }, null, 2)}\n`);
    return { status: "dead", reason: "qpublic-blank-report: no Composite Summary section" };
  }
  const html = Buffer.from(result.html, "utf8");
  if (html.length < MIN_REPORT_BYTES) {
    throw new Error(`qpublic report below the ${MIN_REPORT_BYTES}-byte floor (${html.length} bytes)`);
  }
  // Trim only a page that passed every readiness check above. A ready page
  // whose modules are not where the trim rule expects is a layout change or a
  // partial render: retry, and never store a trimmed report that lost them.
  const trim = trimReport(result.html);
  const fullPage = { bytes: html.length, sha256: sha256(html) };
  if (!trim.ok) {
    await writeFile(receiptPath, `${JSON.stringify({ ...receipt, outcome: "trim-failed", reason: trim.reason, fullPage }, null, 2)}\n`);
    throw new Error(`qpublic-trim-failed: ${trim.reason}`);
  }
  const trimmed = Buffer.from(trim.html, "utf8");
  const gzipped = gzipSync(html, { level: 9 });
  await writeAtomic(path.join(input.parcelDir, FULL_PAGE_FILE), gzipped);
  const scratch = await mkdtemp(path.join(input.parcelDir, ".capture-"));
  try {
    const files = await buildSeedFiles(parid, input.situs_address, input.source_identifier, scratch);
    const zip = new AdmZip();
    for (const name of SEED_FILES) zip.addFile(name, files[name]);
    zip.addFile(`${parid}.html`, trimmed);
    zip.writeZip(input.dest);
    await stat(input.dest);
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
  await writeFile(
    receiptPath,
    `${JSON.stringify(
      {
        ...receipt,
        outcome: "captured",
        // `<PARID>.html` in capture.zip: the trimmed report the transform reads.
        html: { file: `${parid}.html`, bytes: trimmed.length, sha256: sha256(trimmed) },
        fullPage: {
          ...fullPage,
          file: FULL_PAGE_FILE,
          gzipBytes: gzipped.length,
          gzipSha256: sha256(gzipped),
        },
        trim: {
          rule: "<title> + main#maincontent, verbatim slices of the captured document",
          selector: TRIM_SELECTOR,
          inputBytes: html.length,
          outputBytes: trimmed.length,
          reportModules: trim.sections,
        },
        captureZipSha256: sha256(await readFile(input.dest)),
      },
      null,
      2,
    )}\n`,
  );
  return { status: "captured" };
}
