// Bounded GIS capture: one GET per transformed propid against the Collin CAD parcel layer
// (ArcGIS FeatureServer layer 4), WGS84 output. The exact request is what the transform
// stamps on geometry records. Parcels with no feature are kept (recorded as no_feature).
import fs from "node:fs"; import path from "node:path"; import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { GIS_URL, gisQuery } from "../adapter/geometry.mjs";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "fixtures", "gis");
fs.mkdirSync(path.join(OUT, "raw"), { recursive: true });
const roll = JSON.parse(fs.readFileSync(path.join(ROOT, "fixtures", "roll", "receipts.json"), "utf8"));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const receipts = [];
for (const r of roll) {
  const row = JSON.parse(fs.readFileSync(path.join(ROOT, "fixtures", "roll", "raw", `${r.propid}.json`), "utf8"))[0];
  if (row.proptype === "Personal" || row.proptype === "Mineral") continue;
  const url = `${GIS_URL}?${new URLSearchParams(Object.fromEntries(Object.entries(gisQuery(r.propid)).map(([k, v]) => [k, v[0]])))}`;
  let res, body, t;
  for (let a = 0; a < 3; a++) {
    t = new Date().toISOString();
    res = await fetch(url, { signal: AbortSignal.timeout(60000) });
    body = Buffer.from(await res.arrayBuffer());
    if (res.ok && !JSON.parse(body.toString()).error) break;
    await sleep(1500 * (a + 1));
  }
  fs.writeFileSync(path.join(OUT, "raw", `${r.propid}.json`), body);
  const features = JSON.parse(body.toString()).features?.length ?? null;
  receipts.push({ propid: r.propid, url, method: "GET", fetched_at: t, status: res.status, bytes: body.length,
    sha256: crypto.createHash("sha256").update(body).digest("hex"), features });
  await sleep(200);
}
fs.writeFileSync(path.join(OUT, "receipts.json"), JSON.stringify(receipts, null, 1));
const c = receipts.reduce((m, x) => ((m[x.features] = (m[x.features] ?? 0) + 1), m), {});
console.log(`gis: ${receipts.length} requests; features per parcel:`, JSON.stringify(c));
