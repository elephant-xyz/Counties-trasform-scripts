// Keyset-paged capture of the Collin CAD parcel layer (ArcGIS FeatureServer layer 4) in
// WGS84, ordered by OBJECTID, 2000 features per page. Resumable via checkpoint.
//
// Usage: node run/fetch-gis.mjs [--pages N]
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { politeGet, storePage, readJson, writeJsonAtomic } from "./lib/http.mjs";
import { GIS_URL } from "../adapter/geometry.mjs";

const RUN = path.dirname(fileURLToPath(import.meta.url));
const args = Object.fromEntries(process.argv.slice(2).reduce((a, v, i, arr) => (v.startsWith("--") ? [...a, [v.slice(2), arr[i + 1]]] : a), []));
const maxPages = Number(args.pages ?? Infinity);
const PAGE = 2000;
const DIR = path.join(RUN, "data", "gis");
const CKPT = path.join(DIR, "checkpoint.json");
const RECEIPTS = path.join(DIR, "receipts.jsonl");

export function gisPageRequest(afterObjectId) {
  return {
    method: "GET",
    url: GIS_URL,
    multiValueQueryString: {
      where: [`OBJECTID>${afterObjectId}`],
      outFields: ["OBJECTID,propID"],
      returnGeometry: ["true"],
      outSR: ["4326"],
      orderByFields: ["OBJECTID"],
      resultRecordCount: [String(PAGE)],
      f: ["json"],
    },
  };
}

if (path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const ck = readJson(CKPT, { page: 0, last_objectid: 0, done: false, features: 0 });
  let fetched = 0;
  const t0 = Date.now();
  while (!ck.done && fetched < maxPages) {
    const request = gisPageRequest(ck.last_objectid);
    const res = await politeGet(request, { log: (e) => console.log(JSON.stringify({ track: "gis", page: ck.page + 1, ...e })) });
    const doc = JSON.parse(res.body.toString("utf8"));
    if (doc.error) throw new Error(`GIS error page ${ck.page + 1}: ${doc.error.message}`);
    const feats = doc.features ?? [];
    if (feats.length === 0) { ck.done = true; writeJsonAtomic(CKPT, ck); break; }
    const page = ck.page + 1;
    const stored = storePage(path.join(DIR, "pages"), String(page).padStart(5, "0"), res.body);
    const lastId = feats.at(-1).attributes.OBJECTID;
    fs.appendFileSync(RECEIPTS, JSON.stringify({ page, request, url: res.url, method: "GET", fetched_at: new Date().toISOString(),
      status: res.status, bytes: stored.bytes, sha256: stored.sha256, features: feats.length,
      first_objectid: feats[0].attributes.OBJECTID, last_objectid: lastId, elapsed_ms: res.elapsed_ms, attempts: res.attempts,
      file: path.relative(RUN, stored.file) }) + "\n");
    Object.assign(ck, { page, last_objectid: lastId, features: ck.features + feats.length, done: !doc.exceededTransferLimit && feats.length < PAGE });
    writeJsonAtomic(CKPT, ck);
    fetched++;
    if (page % 20 === 0) console.log(JSON.stringify({ track: "gis", page, total: ck.features, ms: res.elapsed_ms }));
  }
  console.log(JSON.stringify({ track: "gis", fetched_pages: fetched, total_features: ck.features, done: ck.done, seconds: (Date.now() - t0) / 1000 }));
}
