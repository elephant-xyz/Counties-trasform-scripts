// Enumerate Lancaster (Accela, module Permits, no date search) by permit-number prefix.
// A prefix reporting "100+" is split into its ten next digits; any other is read to its last page and
// saved only when the rows read equal the count the portal printed. Anonymous public search, one request
// at a time, 2 s apart. A challenge, login or refusal stops the run (BulkSourceStop). Resumable per prefix.
import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
const KIT = "/Users/quinlen.schachle/oracle-jobs/ca-los-angeles/runtime/data/artifacts/permits/los-angeles-kit0217/kit-0218.1-pr492/src/permits/bulk/";
const { accelaSearchUrl, accelaDetailUrl, parseAccelaForm, parseAccelaGridRows } = await import(KIT + "accela-case-prefix.mjs");
const { createBulkClient, politeFetch, sha256 } = await import(KIT + "polite-fetch.mjs");
const ROOT = "/Users/quinlen.schachle/oracle-jobs/ca-los-angeles/runtime/data/artifacts/permits/los-angeles-accela";
const OUT = ROOT + "/lancaster/prefix";
const agency = { baseUrl: "https://aca-prod.accela.com", agencyCode: "LANCASTER", module: "Permits" };
const URL_ = accelaSearchUrl(agency), origin = new URL(URL_).origin;
const FIELD = "ctl00$PlaceHolderMain$generalSearchForm$txtGSPermitNumber";
const http = createBulkClient({ minimumDelayMs: 2000 });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (o) => { const l = JSON.stringify({ at: new Date().toISOString(), ...o }); console.log(l); appendFileSync(ROOT + "/logs/lancaster.jsonl", l + "\n"); };
let requests = 0;

async function request(body) {
  requests += 1;
  const r = await politeFetch(http, URL_, body
    ? { method: "POST", body: new URLSearchParams(body).toString(), headers: { "content-type": "application/x-www-form-urlencoded", origin, referer: URL_ } }
    : { headers: { referer: URL_ } }, { maxAttempts: 6, sleep });
  if (!r.response.ok) throw new Error("HTTP " + r.response.status);
  const text = r.text();
  if (/Error\.aspx|An error has occurred/i.test(text.slice(0, 3000))) throw new Error("Accela error page");
  return { text, finalUrl: r.finalUrl };
}

async function search(prefix, countOnly = false) {
  const fields = parseAccelaForm((await request()).text);
  if (!(FIELD in fields)) throw new Error("search form has no permit-number field");
  const { text, finalUrl } = await request({ ...fields, [FIELD]: prefix, __EVENTTARGET: "ctl00$PlaceHolderMain$btnNewSearch", __EVENTARGUMENT: "" });
  if (/CapDetail\.aspx/i.test(new URL(finalUrl).pathname)) {
    const u = new URL(finalUrl), pick = (id) => text.match(new RegExp(`id="ctl00_PlaceHolderMain_${id}"[^>]*>([^<]*)<`))?.[1]?.trim() || null;
    const loc = text.match(/Project Location:[\s\S]{0,400}?<\/?\w/)?.[0];
    const row = { caseNumber: pick("lblPermitNumber"), date: null, recordType: pick("lblPermitType"), project: null, status: pick("lblRecordStatus"), shortNote: null,
      address: loc ? loc.replace(/<[^>]*>?/g, " ").replace(/Project Location:|&nbsp;|\s+/g, " ").trim() || null : null,
      capID1: u.searchParams.get("capID1"), capID2: u.searchParams.get("capID2"), capID3: u.searchParams.get("capID3"), via: "single-hit-redirect" };
    if (!row.caseNumber || !row.capID1) throw new Error(prefix + ": unreadable single record page");
    return { total: 1, rows: [row] };
  }
  const shown = text.match(/Showing\s+\d+-(\d+)\s+of\s+([\d,]+)(\+?)/);
  if (!shown) {
    if (/returned no results/i.test(text)) return { total: 0, rows: [] };
    throw new Error(prefix + ": neither a result grid nor no-results");
  }
  const total = Number(shown[2].replace(/,/g, ""));
  if (shown[3] === "+" || total > 100) return { total, capped: true, rows: [] };
  if (countOnly) return { total, rows: [] };
  const rows = parseAccelaGridRows(text, { origin });
  let current = text;
  while (rows.length < total) {
    const next = current.match(/__doPostBack\(&#39;([^&]*gdvPermitList[^&]*)&#39;,&#39;&#39;\)"[^>]*>\s*Next\s*&gt;/i);
    if (!next) break;
    current = (await request({ ...parseAccelaForm(current), __EVENTTARGET: next[1], __EVENTARGUMENT: "" })).text;
    const got = parseAccelaGridRows(current, { origin });
    const start = Number(current.match(/Showing\s+([\d,]+)-/)?.[1]?.replace(/,/g, ""));
    if (!got.length || start !== rows.length + 1) break;
    rows.push(...got);
  }
  if (rows.length !== total) throw new Error(`${prefix}: read ${rows.length} of ${total} rows`);
  return { total, rows };
}

async function attempt(prefix, countOnly) {
  for (let n = 1; ; n += 1) {
    try { return await search(prefix, countOnly); }
    catch (e) {
      log({ prefix, attempt: n, error: e.name + ": " + e.message });
      if (e.name === "BulkSourceStop") process.exit(3);
      if (n === 4) throw e;
      await sleep(30_000 * n);
    }
  }
}

async function walk(prefix, dir, counts) {
  const base = `${dir}/${prefix}`, receipt = base + ".receipt.json";
  const done = existsSync(receipt) ? JSON.parse(readFileSync(receipt, "utf8")) : null;
  if (done && !done.split) { counts.rows += done.rows; return; }
  if (!done) {
    const found = await attempt(prefix);
    if (!found.capped) {
      const bad = found.rows.find((r) => !r.caseNumber.toUpperCase().startsWith(prefix.toUpperCase()));
      if (bad) throw new Error(`${prefix}: row ${bad.caseNumber} does not match`);
      const body = gzipSync(found.rows.map((r) => JSON.stringify({ search: { method: "POST", url: URL_, form: { [FIELD]: prefix } }, fetchedAt: new Date().toISOString(), detailUrl: r.capID1 ? accelaDetailUrl(agency, r) : null, ...r }) + "\n").join(""));
      writeFileSync(base + ".ndjson.gz.tmp", body); renameSync(base + ".ndjson.gz.tmp", base + ".ndjson.gz");
      writeFileSync(receipt, JSON.stringify({ prefix, rows: found.rows.length, bytes: body.length, sha256: sha256(body), fetchedAt: new Date().toISOString() }) + "\n");
      counts.rows += found.rows.length; return;
    }
    if (prefix.length >= 10) throw new Error(prefix + ": still capped at full length");
    writeFileSync(receipt, JSON.stringify({ prefix, split: true }) + "\n");
  }
  for (let d = 0; d < 10; d += 1) await walk(prefix + d, dir, counts);
}

if (process.argv[2] === "survey") {
  for (const p of process.argv.slice(3)) { const r = await attempt(p, true); log({ survey: p, total: r.total, capped: !!r.capped }); }
  process.exit(0);
}
const yy = (y) => String(y % 100).padStart(2, "0");
const roots = [];
for (let y = new Date().getFullYear(); y >= 2016; y -= 1) roots.push(`PMT${yy(y)}-`, `GRA${yy(y)}-`);
for (let y = 2016; y >= 1990; y -= 1) roots.push(`${yy(y)}-`);
let failed = 0;
for (const root of roots) {
  const dir = `${OUT}/${root.replace(/-$/, "")}`; mkdirSync(dir, { recursive: true });
  if (existsSync(dir + "/DONE.json")) continue;
  const counts = { rows: 0 }, before = requests;
  try {
    await walk(root, dir, counts);
    const s = { root, rows: counts.rows, requests: requests - before, finishedAt: new Date().toISOString() };
    if (!new RegExp(`^(PMT|GRA)${yy(new Date().getFullYear())}-$`).test(root)) writeFileSync(dir + "/DONE.json", JSON.stringify(s) + "\n");
    log(s);
  } catch (e) { failed += 1; log({ root, failed: true, error: e.message }); }
}
log({ allDone: failed === 0, failedRoots: failed });
