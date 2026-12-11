// Collin County, TX appraisal source adapter (scaffold).
//
// Source of record: Collin Central Appraisal District certified roll published on
// data.texas.gov (Socrata dataset 5tkr-3759). Plain HTTP, no browser, no session.
// The interactive esearch.collincad.org site sits behind a Cloudflare managed challenge
// and is deliberately not used.
//
// One parcel = one GET filtered by propid. The same request is stamped on every record
// as source_http_request, so a reviewer can replay exactly what was transformed.

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { SOURCE_URL, sourceRequest } from "./transform.mjs";

export const COUNTY = { slug: "collin", state: "TX", fips: "48085", dataset: "5tkr-3759" };

export function requestUrl(propid) {
  const r = sourceRequest(propid);
  return `${r.url}?${new URLSearchParams({ propid: r.multiValueQueryString.propid[0] })}`;
}

/** Live capture of one account (used by pilot/full runs, not by the offline fixtures run). */
export async function fetchAccount(propid, { timeoutMs = 60000 } = {}) {
  const url = requestUrl(propid);
  const fetchedAt = new Date().toISOString();
  const res = await fetch(url, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(timeoutMs) });
  const body = Buffer.from(await res.arrayBuffer());
  const receipt = {
    propid: String(propid), url, method: "GET", fetched_at: fetchedAt, status: res.status, bytes: body.length,
    sha256: crypto.createHash("sha256").update(body).digest("hex"),
  };
  if (!res.ok) return { ok: false, receipt };
  return { ok: true, body, receipt, rows: parseBody(body, propid) };
}

/** Parse a stored or live body; exactly one row for the requested propid is required. */
export function parseBody(body, propid) {
  const rows = JSON.parse(Buffer.isBuffer(body) ? body.toString("utf8") : body);
  if (!Array.isArray(rows)) throw new Error(`unexpected body for ${propid}`);
  const match = rows.filter((r) => String(r.propid) === String(propid));
  if (match.length !== 1) throw new Error(`expected 1 row for propid ${propid}, got ${match.length}`);
  return match[0];
}

export function readFixture(fixtureDir, propid) {
  return parseBody(fs.readFileSync(path.join(fixtureDir, "raw", `${propid}.json`)), propid);
}

export { SOURCE_URL };
