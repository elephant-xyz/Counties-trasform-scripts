#!/usr/bin/env node
/**
 * Independent read-back check of the LA reconciliation table against the seed.
 *   node --max-old-space-size=8192 bin/la-reconcile-check.mjs --seed <csv> --table <query-table.parquet> --gaps <known-gap-ains.txt> --out <json>
 */
import { createReadStream } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { createInterface } from "node:readline";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { ParquetReader } = require("@dsnp/parquetjs");

const F = {}; const a = process.argv.slice(2);
for (let i = 0; i < a.length; i += 2) F[a[i].replace(/^--/, "")] = a[i + 1];

const seed = new Set(); let header = true;
for await (const line of createInterface({ input: createReadStream(F.seed), crlfDelay: Infinity })) {
  if (header) { header = false; continue; }
  if (line) seed.add(line.slice(0, line.indexOf(",")));
}
const gaps = new Set((await readFile(F.gaps, "utf8")).split(/\s+/).filter(Boolean));

const reader = await ParquetReader.openFile(F.table);
const cursor = reader.getCursor();
const ids = new Set(); const pids = new Set();
let rows = 0, dupIds = 0, dupPids = 0, notInSeed = 0, idMismatch = 0, badLatLon = 0, nonPositiveAssessed = 0;
const filled = {}; const usage = {}; const city = new Set();
let r;
while ((r = await cursor.next())) {
  rows += 1;
  const id = r.request_identifier;
  if (ids.has(id)) dupIds += 1; else ids.add(id);
  if (pids.has(r.property_id)) dupPids += 1; else pids.add(r.property_id);
  if (!seed.has(id)) notInSeed += 1;
  if (r.parcel_identifier !== id) idMismatch += 1;
  for (const [k, v] of Object.entries(r)) if (v !== null && v !== undefined) filled[k] = (filled[k] ?? 0) + 1;
  usage[r.property_usage_type ?? "null"] = (usage[r.property_usage_type ?? "null"] ?? 0) + 1;
  if (r.address_city) city.add(r.address_city);
  // LA County bounding box (generous): lat 33.2–34.9, lon -118.95 to -117.6 (includes Catalina/San Clemente islands)
  if (r.latitude != null && (r.latitude < 32.7 || r.latitude > 34.9 || r.longitude < -118.95 || r.longitude > -117.6)) badLatLon += 1;
  if (r.assessed_value != null && Number(r.assessed_value) <= 0) nonPositiveAssessed += 1;
}
await reader.close();
let missingFromTable = 0, missingKnownGap = 0;
for (const s of seed) if (!ids.has(s)) { missingFromTable += 1; if (gaps.has(s)) missingKnownGap += 1; }
const pct = (n) => `${((100 * n) / rows).toFixed(2)}%`;
const out = {
  seed: seed.size, rows, distinctRequestIdentifiers: ids.size, duplicateRequestIdentifiers: dupIds, duplicatePropertyIds: dupPids,
  rowsNotInSeed: notInSeed, seedMissingFromTable: missingFromTable, ofWhichKnownCountyGaps: missingKnownGap,
  parcelIdentifierMismatch: idMismatch, latLonOutsideLaCounty: badLatLon, nonPositiveAssessedValue: nonPositiveAssessed,
  distinctCities: city.size,
  fillRate: Object.fromEntries(Object.entries(filled).map(([k, v]) => [k, pct(v)])),
  propertyUsageType: Object.fromEntries(Object.entries(usage).sort((x, y) => y[1] - x[1])),
};
await writeFile(F.out, JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
