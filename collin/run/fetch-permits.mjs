// Keyset-paged capture of the Collin CAD building-permit feed (data.texas.gov 82ee-gbj5),
// every row, ordered by the Socrata row id (:id), selected with all columns plus :id. Resumable: the checkpoint stores the
// last page number and last propid; a restart continues after the last stored page.
//
// Usage: node run/fetch-permits.mjs [--pages N] [--page-size 5000]
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { politeGet, storePage, readJson, writeJsonAtomic } from "./lib/http.mjs";

const RUN = path.dirname(fileURLToPath(import.meta.url));
const args = Object.fromEntries(process.argv.slice(2).reduce((a, v, i, arr) => (v.startsWith("--") ? [...a, [v.slice(2), arr[i + 1]]] : a), []));
const maxPages = Number(args.pages ?? Infinity);
const pageSize = Number(args["page-size"] ?? 5000);
const DIR = path.join(RUN, "data", "permits");
const CKPT = path.join(DIR, "checkpoint.json");
const RECEIPTS = path.join(DIR, "receipts.jsonl");
const URL = "https://data.texas.gov/resource/82ee-gbj5.json";

export function permitPageRequest(afterRowId, limit) {
  const q = { $select: [":*,*"], $order: [":id"], $limit: [String(limit)] };
  if (afterRowId !== null) q.$where = [`:id > '${afterRowId.replace(/'/g, "''")}'`];
  return { method: "GET", url: URL, multiValueQueryString: q };
}

if (path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const ck = readJson(CKPT, { page: 0, last_propid: null, done: false, rows: 0 });
  let fetched = 0;
  const t0 = Date.now();
  while (!ck.done && fetched < maxPages) {
    const request = permitPageRequest(ck.last_propid, pageSize);
    const res = await politeGet(request, { log: (e) => console.log(JSON.stringify({ track: "permits", page: ck.page + 1, ...e })) });
    const rows = JSON.parse(res.body.toString("utf8"));
    if (!Array.isArray(rows)) throw new Error(`unexpected permit body on page ${ck.page + 1}`);
    if (rows.length === 0) { ck.done = true; writeJsonAtomic(CKPT, ck); break; }
    const page = ck.page + 1;
    const name = String(page).padStart(5, "0");
    const stored = storePage(path.join(DIR, "pages"), name, res.body);
    const receipt = { page, request, url: res.url, method: "GET", fetched_at: new Date().toISOString(), status: res.status,
      bytes: stored.bytes, sha256: stored.sha256, rows: rows.length, first_rowid: rows[0][':id'], last_rowid: rows.at(-1)[':id'],
      elapsed_ms: res.elapsed_ms, attempts: res.attempts, file: path.relative(RUN, stored.file) };
    fs.appendFileSync(RECEIPTS, JSON.stringify(receipt) + "\n");
    Object.assign(ck, { page, last_propid: rows.at(-1)[':id'], rows: ck.rows + rows.length, done: rows.length < pageSize });
    writeJsonAtomic(CKPT, ck);
    fetched++;
    console.log(JSON.stringify({ track: "permits", page, rows: rows.length, total: ck.rows, ms: res.elapsed_ms }));
  }
  console.log(JSON.stringify({ track: "permits", fetched_pages: fetched, total_rows: ck.rows, done: ck.done, seconds: (Date.now() - t0) / 1000 }));
}
