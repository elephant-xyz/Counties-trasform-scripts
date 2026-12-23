// Polite, resumable paged fetching shared by the roll and GIS fetchers.
// - one request at a time, fixed minimum spacing
// - exponential backoff with Retry-After on 429 / 5xx / network errors
// - each page body is stored gzip-compressed; the receipt keeps the digest of the
//   uncompressed body bytes, the exact request, status and timing.
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import crypto from "node:crypto";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function urlFor(request) {
  const qs = new URLSearchParams();
  for (const [k, vs] of Object.entries(request.multiValueQueryString ?? {})) for (const v of vs) qs.append(k, v);
  return `${request.url}?${qs}`;
}

export async function politeGet(request, { minSpacingMs = 400, maxAttempts = 8, timeoutMs = 120000, log = () => {} } = {}) {
  const url = urlFor(request);
  let attempt = 0;
  for (;;) {
    attempt++;
    const started = Date.now();
    try {
      const res = await fetch(url, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(timeoutMs) });
      const body = Buffer.from(await res.arrayBuffer());
      const elapsed = Date.now() - started;
      if (res.status === 429 || res.status >= 500) {
        const ra = Number(res.headers.get("retry-after"));
        const wait = Number.isFinite(ra) && ra > 0 ? ra * 1000 : Math.min(120000, 2000 * 2 ** (attempt - 1));
        log({ event: "backoff", status: res.status, attempt, wait_ms: wait });
        if (attempt >= maxAttempts) throw new Error(`HTTP ${res.status} after ${attempt} attempts: ${url}`);
        await sleep(wait);
        continue;
      }
      await sleep(Math.max(0, minSpacingMs - elapsed));
      return { status: res.status, body, elapsed_ms: elapsed, attempts: attempt, url };
    } catch (err) {
      if (attempt >= maxAttempts) throw err;
      const wait = Math.min(120000, 2000 * 2 ** (attempt - 1));
      log({ event: "backoff", error: String(err?.message ?? err), attempt, wait_ms: wait });
      await sleep(wait);
    }
  }
}

export function storePage(dir, name, body) {
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${name}.json.gz`);
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, zlib.gzipSync(body, { level: 6 }));
  fs.renameSync(tmp, file);
  return { file, sha256: crypto.createHash("sha256").update(body).digest("hex"), bytes: body.length };
}

export function readPage(file) {
  return JSON.parse(zlib.gunzipSync(fs.readFileSync(file)).toString("utf8"));
}

export function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch { return fallback; }
}

export function writeJsonAtomic(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(`${file}.tmp`, JSON.stringify(value, null, 1));
  fs.renameSync(`${file}.tmp`, file);
}
