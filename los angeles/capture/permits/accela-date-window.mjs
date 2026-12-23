import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { gzipSync } from "node:zlib";
import path from "node:path";

import { accelaSearchUrl, parseAccelaForm, parseAccelaGridRows } from "./accela-case-prefix.mjs";
import { createBulkClient, politeFetch, sha256 } from "./polite-fetch.mjs";

/**
 * Enumerate an Accela Citizen Access agency's records by opened-date window.
 *
 * For an agency whose public General Search has a date range: each year is
 * searched as one window and halved until a window reports at most 100 records
 * (the portal prints "100+" above that), then its pages are read to the end.
 * Works for any case-number format and returns every record type in the module.
 *
 * Anonymous public search only, one request at a time (2 s apart by default,
 * never under 1 s). A login redirect, CAPTCHA or challenge stops the run
 * (BulkSourceStop). Fail closed: every row's date must lie inside the window
 * searched, and a window is written only when the rows read equal the count
 * the portal reported.
 *
 * Layout under `outDir`, resumable per window:
 *   windows/<year>/<from>_<to>.ndjson.gz + .receipt.json
 *   windows/<year>/DONE.json
 */
const FORM = "ctl00$PlaceHolderMain$generalSearchForm$";
const SEARCH_BUTTON = "ctl00$PlaceHolderMain$btnNewSearch";
const CAP = 100;
const DAY = 86_400_000;

const iso = (ms) => new Date(ms).toISOString().slice(0, 10);
const us = (date) => `${date.slice(5, 7)}/${date.slice(8, 10)}/${date.slice(0, 4)}`;
const fromUs = (text) => {
  const match = String(text ?? "").match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  return match ? `${match[3]}-${match[1]}-${match[2]}` : null;
};

async function readJson(file) {
  try {
    return JSON.parse(await readFile(file, "utf8"));
  } catch (error) {
    if (error?.code === "ENOENT") return null;
    throw error;
  }
}

export function createAccelaDateWindowCollector({
  baseUrl,
  agencyCode,
  module = "Building",
  outDir,
  minimumDelayMs = 2000,
  today = new Date().toISOString().slice(0, 10),
  fetchImpl,
  client,
  sleep = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds)),
  clock = Date.now,
  log = () => {},
}) {
  if (minimumDelayMs < 1000) {
    throw new Error("Accela date-window enumeration needs at least 1 s between requests");
  }
  const searchUrl = accelaSearchUrl({ baseUrl, agencyCode, module });
  const origin = new URL(searchUrl).origin;
  const http = createBulkClient({ minimumDelayMs, fetchImpl, client });
  let requests = 0;

  async function request(body) {
    requests += 1;
    const result = await politeFetch(
      http,
      searchUrl,
      body
        ? {
            method: "POST",
            body: new URLSearchParams(body).toString(),
            headers: { "content-type": "application/x-www-form-urlencoded", origin, referer: searchUrl },
          }
        : { headers: { referer: searchUrl } },
      { maxAttempts: 6, sleep },
    );
    if (!result.response.ok) throw new Error(`HTTP ${result.response.status} from ${searchUrl}`);
    const text = result.text();
    if (/Error\.aspx|An error has occurred/i.test(text.slice(0, 3000))) {
      throw new Error(`Accela error page at ${result.finalUrl}`);
    }
    return { text, finalUrl: result.finalUrl };
  }

  /** `{ total, capped, rows }`, `{ single: true }` for a redirect to the one record, or no rows. */
  async function search(from, to, { pages }) {
    // a fresh form per window: the session keeps the previous search's values and messages
    const fields = parseAccelaForm((await request()).text);
    if (!(`${FORM}txtGSStartDate` in fields) || !(`${FORM}txtGSEndDate` in fields)) {
      throw new Error(`${agencyCode} ${module}: the general search has no date range; use accela-case-prefix`);
    }
    fields[`${FORM}txtGSPermitNumber`] = "";
    fields[`${FORM}txtGSStartDate`] = us(from);
    fields[`${FORM}txtGSEndDate`] = us(to);
    const { text, finalUrl } = await request({
      ...fields,
      __EVENTTARGET: SEARCH_BUTTON,
      __EVENTARGUMENT: "",
    });
    if (/CapDetail\.aspx/i.test(new URL(finalUrl).pathname)) {
      return { total: 1, capped: false, single: true, finalUrl, text, rows: [] };
    }
    const shown = text.match(/Showing\s+\d+-(\d+)\s+of\s+([\d,]+)(\+?)/);
    if (!shown) {
      if (/returned no results/i.test(text)) return { total: 0, capped: false, rows: [] };
      throw new Error(`${agencyCode} ${from}..${to}: neither a result grid nor "no results"`);
    }
    const total = Number(shown[2].replace(/,/g, ""));
    const capped = shown[3] === "+" || total > CAP;
    const rows = parseAccelaGridRows(text, { origin });
    if (capped && !pages) return { total, capped, rows: [] };
    let current = text;
    while (capped || rows.length < total) {
      const next = current.match(
        /__doPostBack\(&#39;([^&]*gdvPermitList[^&]*)&#39;,&#39;&#39;\)"[^>]*>\s*Next\s*&gt;/i,
      );
      if (!next) break;
      current = (
        await request({
          ...parseAccelaForm(current),
          __EVENTTARGET: next[1].replace(/&amp;/g, "&"),
          __EVENTARGUMENT: "",
        })
      ).text;
      const got = parseAccelaGridRows(current, { origin });
      // A record is listed once per address, so it can repeat across a page break:
      // the printed position, not the first row, says whether the page advanced.
      const start = Number(current.match(/Showing\s+([\d,]+)-/)?.[1]?.replace(/,/g, ""));
      if (!got.length || start !== rows.length + 1) break;
      rows.push(...got);
    }
    if (!capped && rows.length !== total) {
      throw new Error(`${agencyCode} ${from}..${to}: read ${rows.length} of ${total} rows`);
    }
    for (const row of rows) {
      const date = fromUs(row.date);
      if (date && (date < from || date > to)) {
        throw new Error(`${agencyCode} ${from}..${to}: row ${row.caseNumber} is dated ${date}`);
      }
    }
    return { total: capped ? rows.length : total, capped, rows };
  }

  function singleRow({ finalUrl, text }, date) {
    const url = new URL(finalUrl);
    const pick = (id) =>
      text.match(new RegExp(`id="ctl00_PlaceHolderMain_${id}"[^>]*>([^<]*)<`))?.[1]?.replace(/\s+/g, " ").trim() || null;
    const ids = Object.fromEntries(["capID1", "capID2", "capID3"].map((key) => [key, url.searchParams.get(key)]));
    const caseNumber = pick("lblPermitNumber");
    if (!caseNumber || !ids.capID1) throw new Error(`${agencyCode} ${date}: unreadable single record page`);
    return {
      caseNumber, date: us(date), recordType: pick("lblPermitType"), project: null,
      status: pick("lblRecordStatus"), shortNote: null, address: null, ...ids, via: "single-hit-redirect",
    };
  }

  async function window(year, from, to, counts) {
    const dir = path.join(outDir, "windows", String(year));
    const base = path.join(dir, `${from}_${to}`);
    const done = await readJson(`${base}.receipt.json`);
    if (done?.split) {
      for (const [a, b] of done.split) await window(year, a, b, counts);
      return;
    }
    if (done) {
      counts.rows += done.rows;
      return;
    }
    const oneDay = from === to;
    let found = await search(from, to, { pages: oneDay });
    if ((found.capped || found.single) && !oneDay) {
      const a = Date.parse(from);
      const middle = a + Math.floor((Date.parse(to) - a) / DAY / 2) * DAY;
      const split = [[from, iso(middle)], [iso(middle + DAY), to]];
      await writeFile(`${base}.receipt.json`, `${JSON.stringify({ from, to, split, reason: found.single ? "single-hit" : "capped" })}\n`);
      for (const [x, y] of split) await window(year, x, y, counts);
      return;
    }
    const rows = found.single ? [singleRow(found, from)] : found.rows;
    const searched = { method: "POST", url: searchUrl, form: { [`${FORM}txtGSStartDate`]: us(from), [`${FORM}txtGSEndDate`]: us(to) } };
    const body = gzipSync(rows.map((row) => `${JSON.stringify({ search: searched, fetchedAt: new Date(clock()).toISOString(), ...row })}\n`).join(""));
    await writeFile(`${base}.ndjson.gz.tmp`, body);
    await rename(`${base}.ndjson.gz.tmp`, `${base}.ndjson.gz`);
    await writeFile(`${base}.receipt.json`, `${JSON.stringify({ from, to, rows: rows.length, capped: found.capped, bytes: body.length, sha256: sha256(body), fetchedAt: new Date(clock()).toISOString() })}\n`);
    counts.rows += rows.length;
    if (found.capped) counts.cappedDays.push(from);
  }

  /** Every record opened in `year`; a finished year is skipped, the current year is never marked done. */
  async function collectYear(year) {
    const dir = path.join(outDir, "windows", String(year));
    await mkdir(dir, { recursive: true });
    const finished = await readJson(path.join(dir, "DONE.json"));
    if (finished) return { year, resumed: true, rows: finished.rows };
    const counts = { rows: 0, cappedDays: [] };
    const before = requests;
    const started = clock();
    const last = `${year}-12-31` < today ? `${year}-12-31` : today;
    await window(year, `${year}-01-01`, last, counts);
    const summary = { year, through: last, ...counts, requests: requests - before, seconds: Math.round((clock() - started) / 1000) };
    if (last === `${year}-12-31`) await writeFile(path.join(dir, "DONE.json"), `${JSON.stringify(summary)}\n`);
    log({ agency: agencyCode, ...summary });
    return summary;
  }

  return { collectYear };
}
