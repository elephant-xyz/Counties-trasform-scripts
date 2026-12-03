// Situs-address index for unincorporated Clark parcels, from the open county GIS parcel layer
// (CC_PARCELS_SHP/FeatureServer/1). Situs fields + APN only; owner/mailing fields are not requested.
// Raw pages (gzip) + receipts kept; resumable per page. Used as the reference for exact address
// matching of CLARKCO permits (candidate links, not official identity). Parcels are not re-mined.
// Usage: node --env-file=.env scripts/clark-situs-index.mjs
import { mkdir, writeFile, readFile, stat } from "node:fs/promises";
import { gzipSync, gunzipSync } from "node:zlib";
import { createHash } from "node:crypto";
import path from "node:path";

const LAYER = "https://services1.arcgis.com/F1v0ufATbBQScMtY/ArcGIS/rest/services/CC_PARCELS_SHP/FeatureServer/1/query";
const FIELDS = "OBJECTID_1,PARCEL,PARCELTYPE,STRNO,STRFRAC,STRDIR,STRNAME,STRTYPE,STRUNIT,STRCITY,ZIPCODE";
const BASE = path.join(process.env.DATA_DIR, "artifacts/permits/clark/full-20261128-permits/clark-unincorporated");
const OUT = path.join(BASE, "situs");
const HI = 840683, PAGE = 2000, WORKERS = 4;

await mkdir(path.join(OUT, "raw"), { recursive: true });
const pages = [];
for (let lo = 1; lo <= HI; lo += PAGE) pages.push([lo, Math.min(HI, lo + PAGE - 1)]);
let next = 0, requests = 0, retries = 0;
async function getPage([lo, hi]) {
  const file = path.join(OUT, "raw", `p${String(lo).padStart(7, "0")}.json.gz`);
  try { await stat(file); return; } catch {}
  const where = `OBJECTID_1 >= ${lo} AND OBJECTID_1 <= ${hi}`;
  const url = `${LAYER}?${new URLSearchParams({ where, outFields: FIELDS, returnGeometry: "false", orderByFields: "OBJECTID_1", resultRecordCount: String(PAGE), f: "json" })}`;
  for (let a = 0; ; a += 1) {
    const t = Date.now();
    const res = await fetch(url).catch((e) => ({ status: 0, text: async () => String(e) }));
    const text = await res.text(); requests += 1;
    if (res.status === 200 && text.startsWith("{") && !text.includes('"error"')) {
      await writeFile(file, gzipSync(JSON.stringify({ request: { method: "GET", url }, response: { status: 200, bytes: Buffer.byteLength(text), sha256: createHash("sha256").update(text).digest("hex"), elapsedMs: Date.now() - t }, fetchedAt: new Date(t).toISOString(), bodyText: text })));
      return;
    }
    retries += 1; if (a >= 5) throw new Error(`page ${lo}: HTTP ${res.status}`);
    await new Promise((r) => setTimeout(r, 5000 * 2 ** a));
  }
}
await Promise.all(Array.from({ length: WORKERS }, async () => { while (next < pages.length) await getPage(pages[next++]); }));

const uninc = new Set((await readFile(path.join(BASE, "seed-parcels", "apns.txt"), "utf8")).split("\n").map((s) => s.trim()).filter(Boolean));
const t = (v) => String(v ?? "").trim();
const lines = []; let gis = 0;
for (const [lo] of pages) {
  const r = JSON.parse(gunzipSync(await readFile(path.join(OUT, "raw", `p${String(lo).padStart(7, "0")}.json.gz`))).toString());
  for (const f of JSON.parse(r.bodyText).features ?? []) {
    gis += 1;
    const a = f.attributes; const apn = t(a.PARCEL);
    if (!uninc.has(apn)) continue;
    const zip = Number(a.ZIPCODE) ? String(a.ZIPCODE).padStart(9, "0").slice(0, 5) : "";
    lines.push(JSON.stringify({ apn, objectId: a.OBJECTID_1, parcelType: a.PARCELTYPE, strno: Number(a.STRNO) || null, frac: t(a.STRFRAC), dir: t(a.STRDIR), name: t(a.STRNAME), type: t(a.STRTYPE), unit: t(a.STRUNIT), city: t(a.STRCITY), zip }));
  }
}
await writeFile(path.join(OUT, "situs-index.ndjson"), lines.join("\n") + "\n");
const withAddr = lines.filter((l) => JSON.parse(l).strno).length;
await writeFile(path.join(OUT, "summary.json"), JSON.stringify({ source: LAYER, fields: FIELDS, builtAt: new Date().toISOString(), pages: pages.length, requests, retries, gisRows: gis, unincorporatedRows: lines.length, withSitusNumber: withAddr }, null, 1));
console.log(JSON.stringify({ pages: pages.length, requests, retries, gisRows: gis, unincorporatedRows: lines.length, withSitusNumber: withAddr }));
