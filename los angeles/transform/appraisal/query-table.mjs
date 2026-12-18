/**
 * Los Angeles internal reconciliation table (query-db-loading-matching stage).
 *
 * Same row shape as the Duval/Pinellas query tables. Differences:
 * - parcels live at <run>/parcels/<AIN[0..4]>/<AIN>/ (parallel-runner layout), with a receipt.json ready marker;
 * - only parcels whose receipt shows a successful transform AND a passing Elephant validation are loaded;
 * - rows are streamed to Parquet (2.2M parcels do not fit in memory as one array);
 * - LA publishes no owner names or sale history and no market value (Prop 13 assessed values only),
 *   so those columns stay NULL rather than implying "none".
 *
 * Internal working store only. Never publish or export public artifacts from it.
 *
 * @module counties/los-angeles/query-table
 */

import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { ParquetSchema, ParquetWriter } from "@dsnp/parquetjs";
import { mintSitusAddressIdentity } from "../../core/address-signature.mjs";
import {
  buildCoverageSnapshot,
  parseUnnormalizedAddress,
  readTransformedZipJsonFiles,
  toInteger,
  toNumber,
  toParquetRecord,
  toText,
} from "../../core/query-table.mjs";
import { QUERY_TABLE_SCHEMA_FIELDS } from "../pinellas/query-table.mjs";
import { roofAgeQueryFields } from "../../roof-age/integration.ts";

export const SOURCE_SYSTEM = "los_angeles_assessor";
export const COUNTY_KEY = "los-angeles";
export const COUNTY_NAME = "Los Angeles";
export const STATE_CODE = "CA";
export const EXPECTED_TRANSFORM_VERSION = "la-assessor-v0.3.2";

/** Stable property id for an LA AIN (sha256, Duval-style bare hex). */
export function laPropertyId(ain) {
  return createHash("sha256").update(`los-angeles:${ain}`).digest("hex").slice(0, 32);
}

/** Directory holding one parcel's artifacts in the parallel-runner layout. */
export function laParcelDir(runDir, ain) {
  return path.join(runDir, "parcels", ain.slice(0, 4), ain);
}

function latestTax(files) {
  let best = null;
  let bestYear = Number.NEGATIVE_INFINITY;
  for (const [name, record] of Object.entries(files)) {
    if (!/^tax_\d{4}\.json$/.test(name)) continue;
    const year = toNumber(record?.tax_year);
    if (year !== null && year >= bestYear) { bestYear = year; best = record; }
  }
  return best ?? {};
}

/**
 * Map one LA transformed output plus its seed row to a query-table row.
 *
 * @param {{ ain: string, files: Record<string, Record<string, unknown>>, seedRow: Record<string, string> | null }} params
 * @returns {Record<string, unknown>}
 */
export function mapLosAngelesRow({ ain, files, seedRow }) {
  const property = files["property.json"] ?? {};
  const address = files["address.json"] ?? {};
  const lot = files["lot.json"] ?? {};
  const tax = latestTax(files);

  const situsText = toText(address.unnormalized_address) ?? toText(seedRow?.situs_address);
  const parsed = { ...parseUnnormalizedAddress(situsText) };
  // LA situs text is "STREET, [UNIT x, ]CITY ST ZIP": keep any middle segment (unit/suite) with the street and the
  // last segment alone as the city (the generic parser would put "UNIT C15, LOS ANGELES" in the city).
  if (parsed.city && parsed.city.includes(",")) {
    const parts = parsed.city.split(",").map((s) => s.trim()).filter(Boolean);
    parsed.city = parts.pop() ?? null;
    parsed.street = [parsed.street, ...parts].filter(Boolean).join(" ");
  }
  const addressZip = parsed.postalCode ?? toText(seedRow?.situs_zip)?.slice(0, 5) ?? null;
  const identity = mintSitusAddressIdentity({ state: STATE_CODE, postalCode: addressZip, street: parsed.street });

  const lotAreaSqft = toNumber(lot.lot_area_sqft);
  return {
    property_id: laPropertyId(ain),
    property_cid: null,
    request_identifier: toText(property.request_identifier) ?? ain,
    parcel_identifier: toText(property.parcel_identifier) ?? ain,
    source_system: SOURCE_SYSTEM,
    county_name: COUNTY_NAME,
    state_code: STATE_CODE,
    address_street: parsed.street,
    address_city: parsed.city ?? toText(seedRow?.situs_city),
    address_zip: addressZip,
    elephant_uuid: identity?.elephantUuid ?? null,
    elephant_token: identity?.elephantToken ?? null,
    latitude: toNumber(address.latitude) ?? toNumber(seedRow?.latitude),
    longitude: toNumber(address.longitude) ?? toNumber(seedRow?.longitude),
    lot_size_acre: lotAreaSqft !== null ? lotAreaSqft / 43_560 : null,
    lot_area_sqft: lotAreaSqft,
    exterior_wall_material: null,
    roof_covering_material: null,
    ...roofAgeQueryFields({}),
    property_type: toText(property.property_type),
    property_usage_type: toText(property.property_usage_type),
    ownership_estate_type: toText(property.ownership_estate_type),
    built_year: toInteger(property.property_structure_built_year),
    livable_floor_area: toNumber(property.livable_floor_area),
    total_area: toNumber(property.total_area),
    assessed_value: toNumber(tax.property_assessed_value_amount),
    market_value: null,
    land_value: toNumber(tax.property_land_amount),
    avm_value: null,
    owner_name: null,
    owners_text: null,
    owner_count: null,
    owner_occupied: null,
    last_sale_date: null,
    last_sale_price: null,
    subdivision: null,
    has_permits: false,
    permit_count: 0,
    has_sunbiz_tenant: false,
    has_bbb_contractor: false,
    hoa_flag: null,
    hoa_cid: null,
    hoa_name: null,
    hoa_sunbiz_document_number: null,
    property_manager_cid: null,
    property_manager_name: null,
    property_manager_sunbiz_document_number: null,
    hoa_pm_status: null,
  };
}

/**
 * Stream the LA reconciliation table from a finished parallel run.
 *
 * @param {{ outputDir: string, seedRows: Iterable<Record<string, string>> | AsyncIterable<Record<string, string>>, workingDir: string, allowEmpty?: boolean }} run
 */
export async function buildLosAngelesReconciliationArtifacts({ outputDir, seedRows, workingDir, allowEmpty = false }) {
  await mkdir(workingDir, { recursive: true });
  const parquetPath = path.join(workingDir, "query-table.parquet");
  const coveragePath = path.join(workingDir, "dataset-coverage.json");
  const manifestPath = path.join(workingDir, "manifest.json");
  const notLoadedPath = path.join(workingDir, "not-loaded.jsonl");

  let expectedCount = 0;
  const seenIds = new Set();
  const notLoaded = [];
  const tally = { loaded: 0, noReceipt: 0, notReady: 0, unreadable: 0, noProperty: 0, duplicate: 0 };
  const writer = await ParquetWriter.openFile(new ParquetSchema(structuredClone(QUERY_TABLE_SCHEMA_FIELDS)), parquetPath, { rowGroupSize: 50_000 });
  const started = Date.now();
  try {
    for await (const row of seedRows) {
      expectedCount += 1;
      const ain = row.parcel_id;
      const dir = laParcelDir(outputDir, ain);
      const receiptPath = path.join(dir, "receipt.json");
      if (!existsSync(receiptPath)) { tally.noReceipt += 1; notLoaded.push({ ain, reason: "no_receipt" }); continue; }
      let receipt;
      try { receipt = JSON.parse(readFileSync(receiptPath, "utf8")); } catch { tally.unreadable += 1; notLoaded.push({ ain, reason: "unreadable_receipt" }); continue; }
      // Ready gate: successful transform at the expected version AND a passing Elephant validation.
      if (receipt.transform !== "ok" || receipt.transformVersion !== EXPECTED_TRANSFORM_VERSION || receipt.validation?.ok !== true) {
        tally.notReady += 1; notLoaded.push({ ain, reason: "not_ready" }); continue;
      }
      let files;
      try { files = readTransformedZipJsonFiles(path.join(dir, "transformed.zip")); } catch { tally.unreadable += 1; notLoaded.push({ ain, reason: "unreadable_output" }); continue; }
      if (files["property.json"] === undefined) { tally.noProperty += 1; notLoaded.push({ ain, reason: "no_property" }); continue; }
      const mapped = mapLosAngelesRow({ ain, files, seedRow: row });
      if (seenIds.has(mapped.request_identifier)) { tally.duplicate += 1; continue; }
      seenIds.add(mapped.request_identifier);
      await writer.appendRow(toParquetRecord(mapped));
      tally.loaded += 1;
      if (tally.loaded % 100_000 === 0) {
        console.error(JSON.stringify({ event: "la_reconcile_progress", loaded: tally.loaded, elapsedS: Math.round((Date.now() - started) / 1000) }));
      }
    }
  } finally {
    await writer.close();
  }
  if (tally.duplicate > 0) throw new Error(`Query table would contain ${tally.duplicate} duplicate request_identifier values`);
  if (expectedCount > 0 && tally.loaded === 0 && allowEmpty !== true) {
    throw new Error(`Refusing an empty LA reconciliation table: 0 of ${expectedCount} seed rows loadable (pass --allow-empty to override)`);
  }

  const exportedAt = new Date().toISOString();
  const coverage = buildCoverageSnapshot({ county: COUNTY_KEY, source: "appraisal", ingestedCount: tally.loaded, expectedCount, exportedAt });
  await writeFile(coveragePath, `${JSON.stringify(coverage, null, 2)}\n`, "utf8");
  await writeFile(notLoadedPath, notLoaded.map((r) => JSON.stringify(r)).join("\n") + (notLoaded.length ? "\n" : ""), "utf8");
  const artifacts = { county: COUNTY_KEY, parquetPath, coveragePath, manifestPath, notLoadedPath, rowCount: tally.loaded, expectedCount, tally, exportedAt };
  await writeFile(manifestPath, `${JSON.stringify(artifacts, null, 2)}\n`, "utf8");
  return artifacts;
}
