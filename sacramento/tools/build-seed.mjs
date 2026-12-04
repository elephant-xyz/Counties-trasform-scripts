// county-seed-data for Sacramento: page the Assessor-maintained ACTIVE parcel layer
// (PARCELS/MapServer/8, TAX_ROLL_STATUS='ACTIVE') into the seed CSV.
//
// usage: node build-seed.mjs --out <csv> [--max-pages N] [--page-size 2000] [--delay-ms 1500]
//
// - parcel_id / source_identifier: 14-digit PARCEL_NUMBER as text (what the Assessor API takes)
// - situs_address: "<SITUS_ADD1>, <CITY>, CA <ZIP>" when a street address exists
// - extra columns: apn_dash, apn10, jurisdiction, land_use, parcel_type
// - NO owner / mailing columns (privacy decision pending), no geometry (the API returns it)
// Paging is by OBJECTID order with resultOffset; the run fails loud on a short page before the
// reported count, on a duplicate parcel_id, or on a parcel_id that is not 14 digits.

import { createWriteStream } from "node:fs";
import { parseArgs } from "node:util";

const LAYER = "https://mapservices.gis.saccounty.gov/arcgis/rest/services/PARCELS/MapServer/8/query";
const WHERE = "TAX_ROLL_STATUS='ACTIVE'";
const FIELDS = ["OBJECTID", "PARCEL_NUMBER", "APN_DASH", "APN10", "SITUS_ADD1", "CITY", "SITUS_ZIP", "JURISDICTION", "LANDUSE", "PARCEL_TYPE"];
const UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36";

const { values: args } = parseArgs({
  options: {
    out: { type: "string" }, "max-pages": { type: "string" }, "page-size": { type: "string", default: "2000" },
    "delay-ms": { type: "string", default: "1500" },
  },
});
if (!args.out) throw new Error("--out is required");
const pageSize = Number(args["page-size"]);
const maxPages = args["max-pages"] ? Number(args["max-pages"]) : Infinity;
const delay = Number(args["delay-ms"]);

async function getJson(params) {
  const url = `${LAYER}?${new URLSearchParams({ f: "json", ...params })}`;
  for (let attempt = 1; attempt <= 4; attempt++) {
    try {
      const response = await fetch(url, { headers: { "User-Agent": UA, "Accept-Language": "en-US,en;q=0.9" } });
      const text = await response.text();
      const body = JSON.parse(text);
      if (body.error) throw new Error(`ArcGIS error ${JSON.stringify(body.error)}`);
      return body;
    } catch (error) {
      if (attempt === 4) throw error;
      await new Promise((r) => setTimeout(r, 2000 * attempt));
    }
  }
}

const csvCell = (v) => {
  const s = v === null || v === undefined ? "" : String(v).replace(/\s+/g, " ").trim();
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

const { count } = await getJson({ where: WHERE, returnCountOnly: "true" });
const out = createWriteStream(args.out, { encoding: "utf8" });
out.write("parcel_id,source_identifier,situs_address,apn_dash,apn10,jurisdiction,land_use,parcel_type\n");
const seen = new Set();
let rows = 0;
let page = 0;
for (let offset = 0; offset < count && page < maxPages; offset += pageSize, page++) {
  const body = await getJson({
    where: WHERE, outFields: FIELDS.join(","), orderByFields: "OBJECTID", returnGeometry: "false",
    resultOffset: String(offset), resultRecordCount: String(pageSize),
  });
  const features = body.features ?? [];
  if (features.length === 0 || (features.length < pageSize && offset + features.length < count)) {
    throw new Error(`short page at offset ${offset}: ${features.length} rows, reported count ${count}`);
  }
  for (const { attributes: a } of features) {
    const id = String(a.PARCEL_NUMBER ?? "").trim();
    if (!/^\d{14}$/.test(id)) throw new Error(`OBJECTID ${a.OBJECTID}: PARCEL_NUMBER ${JSON.stringify(a.PARCEL_NUMBER)} is not 14 digits`);
    if (seen.has(id)) throw new Error(`duplicate parcel_id ${id}`);
    seen.add(id);
    const street = String(a.SITUS_ADD1 ?? "").replace(/\s+/g, " ").trim();
    const zip = String(a.SITUS_ZIP ?? "").trim();
    const situs = street && !/^\s*$/.test(street) && /^\d/.test(street)
      ? `${street}, ${String(a.CITY ?? "").trim()}, CA${zip ? ` ${zip}` : ""}`
      : "";
    out.write([id, id, situs, a.APN_DASH, a.APN10, a.JURISDICTION, a.LANDUSE, a.PARCEL_TYPE].map(csvCell).join(",") + "\n");
    rows++;
  }
  process.stderr.write(`page ${page + 1}: ${rows}/${count}\n`);
  await new Promise((r) => setTimeout(r, delay));
}
await new Promise((resolve) => out.end(resolve));
console.log(JSON.stringify({ reported_count: count, rows, pages: page, complete: rows === count, out: args.out, snapshot_at: new Date().toISOString() }));
