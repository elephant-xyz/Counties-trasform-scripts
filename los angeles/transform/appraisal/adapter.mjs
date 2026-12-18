/**
 * Los Angeles County, CA appraisal adapter (job-local, not upstreamed).
 *
 * Source: LA County Assessor parcel-detail JSON API (anonymous, plain HTTP):
 *   GET https://portal.assessor.lacounty.gov/api/parceldetail?ain=<AIN>
 * One request per parcel; the raw body is kept byte-for-byte as `input.json`.
 * The transform is custom code that writes the per-property output contract
 * (entities + relationships + County and Seed data-group roots named by the
 * live manifest CIDs). Unmapped use codes warn and fall back; they never abort.
 *
 * @module counties/los-angeles/adapter
 */
import { structuredAddress } from "./address.mjs";
import { mkdir, writeFile, readFile, readdir, access } from "node:fs/promises";
import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import path from "node:path";
import AdmZipCtor from "adm-zip";

const execFileAsync = promisify(execFile);
export const COUNTY_KEY = "los-angeles";
export const COUNTY_NAME = "Los Angeles";
export const COUNTY_FIPS = "06037";
export const DETAIL_URL = "https://portal.assessor.lacounty.gov/api/parceldetail";
const MANIFEST_URL = "https://lexicon.elephant.xyz/api/manifest";
const USER_AGENT = "Mozilla/5.0 (compatible; oracle-county-ingest/1.0)";
const MIN_INTERVAL_MS = Number(process.env.LA_ASSESSOR_MIN_INTERVAL_MS ?? 400);
const ELEPHANT_CLI = process.env.ELEPHANT_CLI_BIN ?? "/Users/quinlen.schachle/oracle-jobs/tools/elephant-cli-main/node_modules/.bin/elephant-cli";
export const TRANSFORM_VERSION = "la-assessor-v0.4.0";

let lastFetchAt = 0;
let manifestCache = null;

/** @param {string} ain */
export function assertAin(ain) {
  if (typeof ain !== "string" || !/^\d{10}$/.test(ain)) throw new Error(`Invalid AIN "${ain}" (expected 10-digit string)`);
  return ain;
}

/** Lexicon source_http_request for one AIN (no headers; query in multiValueQueryString). */
export function buildSourceHttpRequest(ain) {
  return { method: "GET", url: DETAIL_URL, multiValueQueryString: { ain: [assertAin(ain)] } };
}

async function fetchManifest() {
  if (manifestCache) return manifestCache;
  const r = await fetch(MANIFEST_URL);
  const ct = r.headers.get("content-type") ?? "";
  if (!r.ok || !ct.includes("json")) throw new Error(`Lexicon manifest unavailable (HTTP ${r.status}, ${ct})`);
  manifestCache = await r.json();
  for (const k of ["Seed", "County"]) if (!manifestCache[k]?.ipfsCid) throw new Error(`Manifest lacks data group ${k}`);
  return manifestCache;
}

/** Fetch one parcel detail body (rate-limited, fail-loud on empty/mismatch). */
export async function fetchParcelDetail(ain) {
  const wait = lastFetchAt + MIN_INTERVAL_MS - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastFetchAt = Date.now();
  const url = `${DETAIL_URL}?ain=${encodeURIComponent(assertAin(ain))}`;
  const fetchedAt = new Date().toISOString();
  const response = await fetch(url, { headers: { "User-Agent": USER_AGENT, Accept: "application/json" } });
  const body = Buffer.from(await response.arrayBuffer());
  const contentType = response.headers.get("content-type") ?? "";
  if (!response.ok) throw new Error(`Assessor HTTP ${response.status} for AIN ${ain}`);
  if (!contentType.includes("json")) throw new Error(`Assessor returned non-JSON (${contentType}) for AIN ${ain}; possible block page`);
  const parsed = JSON.parse(body.toString("utf8"));
  if (!parsed?.Parcel || parsed.Parcel.AIN !== ain) throw new Error(`Assessor returned empty or mismatched parcel for AIN ${ain}`);
  return { body, parsed, receipt: { url, method: "GET", status: response.status, contentType, bytes: body.length, sha256: createHash("sha256").update(body).digest("hex"), fetchedAt } };
}

const str = (v) => (v === null || v === undefined ? "" : String(v).trim());
const int = (v) => { const n = Number(str(v)); return Number.isFinite(n) && str(v) !== "" ? Math.trunc(n) : null; };
const pos = (v) => { const n = int(v); return n !== null && n >= 1 ? n : null; };
const year = (v) => { const n = int(v); return n !== null && n >= 1000 && n <= 9999 ? n : null; };
const money = (v) => { const n = Number(v); return v === null || v === undefined || str(v) === "" || !Number.isFinite(n) ? null : n; };

/** Improvement totals across SubParts (each SubPart is one building); falls back to Parcel-level fields. */
export function improvementSummary(p) {
  const parts = Array.isArray(p.SubParts) ? p.SubParts.filter((sp) => int(sp.SqftMain) || int(sp.NumOfUnits) || year(sp.YearBuilt)) : [];
  if (parts.length === 0) {
    const sq = int(p.SqftMain);
    return { buildings: sq ? 1 : 0, units: int(p.NumOfUnits), sqft: sq, yearBuilt: year(p.YearBuilt), effectiveYear: year(p.EffectiveYear) };
  }
  const sum = (k) => parts.reduce((a, sp) => a + (int(sp[k]) ?? 0), 0);
  const years = (k) => parts.map((sp) => year(sp[k])).filter(Boolean);
  return {
    buildings: parts.length,
    units: sum("NumOfUnits"),
    sqft: sum("SqftMain") || null,
    yearBuilt: years("YearBuilt").length ? Math.min(...years("YearBuilt")) : null,
    effectiveYear: years("EffectiveYear").length ? Math.max(...years("EffectiveYear")) : null,
  };
}

/**
 * Approved 7xxx/8xxx mapping (user-approved 2026-11-17), keyed on the Assessor's two-digit use
 * descriptions (GIS UseDescription / API UseCode2ndDigit). Unlisted prefixes stay Unknown.
 */
export const USE_7_8_BY_PREFIX = Object.freeze({
  "71": "Church",            // Churches
  "72": "PrivateSchool",     // Schools (Private)
  "73": "PrivateSchool",     // Colleges, Universities (Private) (approved 2026-11-17)
  "74": "HOSPITAL_BY_OWNER", // Hospitals -> Public/PrivateHospital by ParcelType ownership
  "75": "HomesForAged",      // Homes For Aged & Others
  "77": "MortuaryCemetery",  // Cemeteries, Mausoleums, Mortuaries
  "81": "Utility",           // Utility Commercial & Mutual
  "88": "GovernmentProperty",// Government Parcel (incl. 8826 postal facility)
  "87": "RiversLakes",       // Rivers & Lakes (approved 2026-11-17)
});

export function mapInstitutionalMisc(code, p, warnings) {
  const m = USE_7_8_BY_PREFIX[code.slice(0, 2)];
  const desc = [p.UseCode1stDigit, p.UseCode2ndDigit].map(str).filter(Boolean).join(" / ");
  if (!m) { warnings.push(`unmapped use code ${code} (${desc || str(p.UseType)}) -> property_usage_type Unknown (no approved clear match)`); return "Unknown"; }
  if (m !== "HOSPITAL_BY_OWNER") return m;
  const owner = str(p.ParcelType);
  if (/government/i.test(owner)) return "PublicHospital";
  if (owner === "Regular Fee Parcel") return "PrivateHospital";
  warnings.push(`hospital use code ${code} with ownership "${owner}" not clearly public or private -> Unknown`);
  return "Unknown";
}

/** Map LA use code / type to lexicon property fields; warn (never throw) on unknown or conflicting codes. */
export function mapUse(p, imp, warnings) {
  const code = str(p.UseCode).toUpperCase();
  const type = str(p.UseType);
  const improved = (imp.sqft ?? 0) > 0 || imp.yearBuilt !== null;
  let vacant = /V$/.test(code) || type === "Vacant Land";
  if (vacant && improved) { warnings.push(`use code ${code} says vacant but ${imp.sqft ?? 0} sqft / built ${imp.yearBuilt} recorded; treated as improved`); vacant = false; }
  const condo = type === "Condominium" || /^0[0-9]{2}C$/.test(code);
  const first = code.charAt(0);
  const usageByDigit = { "0": "Residential", "1": "Commercial", "2": "Commercial", "3": "Industrial", "4": "Agricultural", "5": "Agricultural", "6": "Recreational" };
  let usage = usageByDigit[first] ?? null;
  if (!usage && (first === "7" || first === "8")) usage = mapInstitutionalMisc(code, p, warnings);
  if (!usage) { usage = "Unknown"; warnings.push(`unmapped use code ${code || "<empty>"} (${type || "no type"}) -> property_usage_type Unknown`); }
  let structureForm = null;
  if (!vacant && first === "0" && !condo) {
    const units = imp.units ?? 0;
    const implied = { "01": 1, "02": 2, "03": 3, "04": 4 }[code.slice(0, 2)];
    if (imp.buildings > 1) warnings.push(`${imp.buildings} buildings on parcel (code ${code}); structure_form left null (per-building forms need structure entities)`);
    else if (implied !== undefined && units !== implied) warnings.push(`use code ${code} implies ${implied} unit(s) but ${units} recorded; structure_form left null`);
    else structureForm = { 1: "SingleFamilyDetached", 2: "Duplex", 3: "Triplex", 4: "Quadplex" }[implied] ?? (code.startsWith("05") ? (units > 10 ? "MultiFamilyMoreThan10" : "MultiFamily5Plus") : null);
    if (!structureForm && imp.buildings <= 1 && implied === undefined && !code.startsWith("05")) warnings.push(`no structure_form mapping for residential code ${code}`);
  }
  return {
    property_type: vacant ? "LandParcel" : condo ? "Unit" : "Building",
    property_usage_type: usage,
    build_status: vacant ? "VacantLand" : "Improved",
    structure_form: structureForm,
    ownership_estate_type: condo ? "Condominium" : str(p.ParcelType) === "Regular Fee Parcel" ? "FeeSimple" : null,
  };
}

/** Pure transform: assessor JSON + seed row -> { files, warnings } per the output contract. */
export function transformParcel({ parsed, seedRow, manifest }) {
  const p = parsed.Parcel;
  const ain = assertAin(seedRow.parcel_id);
  if (p.AIN !== ain) throw new Error(`AIN mismatch: seed ${ain} vs source ${p.AIN}`);
  const req = buildSourceHttpRequest(ain);
  const base = { source_http_request: req, request_identifier: ain };
  const warnings = [];
  const legal = str(p.LegalDescription).replace(/\s+/g, " ");
  if (!legal) warnings.push("empty LegalDescription");
  const imp = improvementSummary(p);
  const use = mapUse(p, imp, warnings);
  const sqft = imp.sqft;
  const situs = [str(p.SitusStreet), [str(p.SitusCity), str(p.SitusZipCode)].filter(Boolean).join(" ")].filter(Boolean).join(", ");
  const hasSitus = Boolean(str(p.SitusStreet));
  const files = {};
  files["property.json"] = {
    ...base,
    parcel_identifier: ain,
    property_legal_description_text: legal || null,
    property_type: use.property_type,
    property_usage_type: use.property_usage_type,
    build_status: use.build_status,
    structure_form: use.structure_form,
    ownership_estate_type: use.ownership_estate_type,
    number_of_units: imp.units,
    property_structure_built_year: imp.yearBuilt,
    property_effective_built_year: imp.effectiveYear,
    livable_floor_area: sqft && sqft >= 10 ? String(sqft) : null,
    zoning: str(p.ZoningPDB) || null,
  };
  // The Seed keeps the source text (it is the property's identity). County carries the split address the lexicon
  // requires since 2026-12-04 (lexicon #221). A parcel with no street address is identified by its parcel (lexicon #217).
  const coordinates = { latitude: money(p.Latitude), longitude: money(p.Longitude) };
  if (hasSitus) files["address.json"] = { ...base, unnormalized_address: situs, county_name: COUNTY_NAME, ...coordinates };
  const split = hasSitus ? structuredAddress(p, files["property.json"]) : { address: null, reason: "no situs address" };
  if (split.address) files["address_structured.json"] = { ...base, ...split.address, county_name: COUNTY_NAME, ...coordinates };
  else {
    warnings.push(`County address omitted: ${split.reason}`);
    if (coordinates.latitude !== null && coordinates.longitude !== null) files["geometry.json"] = { ...base, ...coordinates };
  }
  files["parcel.json"] = { ...base, parcel_identifier: ain };
  files["lot.json"] = {
    ...base,
    lot_type: null, lot_length_feet: pos(p.LandDepth), lot_width_feet: pos(p.LandWidth), lot_area_sqft: pos(p.SqftLot),
    lot_size_acre: money(p.LandAcres) || null, landscaping_features: null, view: null, fencing_type: null, fence_height: null,
    fence_length: null, driveway_material: null, driveway_condition: null, lot_condition_issues: null,
  };
  const relationships = {
    ...(split.address ? { property_has_address: { "/": "./relationship_property_has_address.json" } } : {}),
    ...(files["geometry.json"] ? { parcel_has_geometry: [{ "/": "./relationship_parcel_has_geometry.json" }] } : {}),
    property_has_parcel: [{ "/": "./relationship_property_has_parcel.json" }],
    property_has_lot: { "/": "./relationship_property_has_lot.json" },
  };
  if (split.address) files["relationship_property_has_address.json"] = { from: { "/": "./property.json" }, to: { "/": "./address_structured.json" } };
  if (files["geometry.json"]) files["relationship_parcel_has_geometry.json"] = { from: { "/": "./parcel.json" }, to: { "/": "./geometry.json" } };
  files["relationship_property_has_parcel.json"] = { from: { "/": "./property.json" }, to: { "/": "./parcel.json" } };
  files["relationship_property_has_lot.json"] = { from: { "/": "./property.json" }, to: { "/": "./lot.json" } };
  const taxYear = year(p.CurrentRoll_BaseYear);
  const land = money(p.CurrentRoll_LandValue);
  const impValue = money(p.CurrentRoll_ImpValue);
  if (taxYear && (land !== null || impValue !== null)) {
    const name = `tax_${taxYear}.json`;
    files[name] = {
      ...base, tax_year: taxYear, property_land_amount: land, property_building_amount: impValue,
      property_assessed_value_amount: (land ?? 0) + (impValue ?? 0), monthly_tax_amount: null, period_start_date: null, period_end_date: null,
    };
    files[`relationship_property_has_tax_${taxYear}.json`] = { from: { "/": "./property.json" }, to: { "/": `./${name}` } };
    relationships.property_has_tax = [{ "/": `./relationship_property_has_tax_${taxYear}.json` }];
  } else warnings.push("no current-roll values; tax entity omitted");
  // Per-building layouts (one "Building" space per Assessor SubPart) with bedroom spaces from the recorded count.
  const NULL_LAYOUT = {
    flooring_material_type: null, size_square_feet: null, has_windows: null, window_design_type: null, window_material_type: null,
    window_treatment_type: null, furnished: null, paint_condition: null, flooring_wear: null, clutter_level: null, visible_damage: null,
    countertop_material: null, cabinet_style: null, fixture_finish_quality: null, design_style: null, natural_light_quality: null,
    decor_elements: null, pool_type: null, pool_equipment: null, spa_type: null, safety_features: null, view_type: null,
    lighting_features: null, condition_issues: null, pool_condition: null, pool_surface_type: null, pool_water_quality: null,
  };
  const parts = (Array.isArray(p.SubParts) ? p.SubParts : []).filter((sp) => int(sp.SqftMain) || int(sp.NumOfUnits) || year(sp.YearBuilt));
  const layoutLinks = []; const layoutLayoutLinks = [];
  parts.forEach((sp, i) => {
    const b = i + 1; const lname = `layout_building_${b}.json`;
    const sq = int(sp.SqftMain);
    files[lname] = { ...base, ...NULL_LAYOUT, space_type: "Building", space_type_index: String(b), building_number: b,
      built_year: year(sp.YearBuilt), livable_area_sq_ft: sq && sq > 0 ? sq : null, is_finished: true, is_exterior: false };
    files[`relationship_property_has_layout_building_${b}.json`] = { from: { "/": "./property.json" }, to: { "/": `./${lname}` } };
    layoutLinks.push({ "/": `./relationship_property_has_layout_building_${b}.json` });
    const beds = int(sp.NumOfBeds) ?? 0;
    for (let r = 1; r <= beds; r += 1) {
      const rname = `layout_building_${b}_bedroom_${r}.json`;
      files[rname] = { ...base, ...NULL_LAYOUT, space_type: "Bedroom", space_type_index: `${b}.${r}`, building_number: b, is_finished: true, is_exterior: false };
      files[`relationship_layout_building_${b}_has_bedroom_${r}.json`] = { from: { "/": `./${lname}` }, to: { "/": `./${rname}` } };
      layoutLayoutLinks.push({ "/": `./relationship_layout_building_${b}_has_bedroom_${r}.json` });
    }
    if (int(sp.NumOfBaths)) warnings.push(`building ${b}: ${int(sp.NumOfBaths)} bath(s) not mapped (lexicon needs full/half/three-quarter type; source gives a count only)`);
  });
  if (layoutLinks.length) relationships.property_has_layout = layoutLinks;
  if (layoutLayoutLinks.length) relationships.layout_has_layout = layoutLayoutLinks;
  // Assessing jurisdiction + exemptions (only the CA Homeowners' Exemption has a clean lexicon type: Homestead).
  if (relationships.property_has_tax) {
    const ex = str(p.Exemption).replace(/[\u2019']/g, "'");
    files["tax_jurisdiction_county.json"] = { ...base, jurisdiction_name: "Los Angeles County", jurisdiction_type: "County" };
    files[`relationship_tax_${taxYear}_has_tax_jurisdiction_county.json`] = { from: { "/": `./tax_${taxYear}.json` }, to: { "/": "./tax_jurisdiction_county.json" } };
    relationships.tax_has_tax_jurisdiction = [{ "/": `./relationship_tax_${taxYear}_has_tax_jurisdiction_county.json` }];
    if (/^homeowners'?$/i.test(ex)) {
      files["tax_exemption_homeowners.json"] = { ...base, exemption_type: "Homestead", tax_year: taxYear };
      files["relationship_tax_jurisdiction_county_has_tax_exemption_homeowners.json"] = { from: { "/": "./tax_jurisdiction_county.json" }, to: { "/": "./tax_exemption_homeowners.json" } };
      relationships.tax_jurisdiction_has_tax_exemption = [{ "/": "./relationship_tax_jurisdiction_county_has_tax_exemption_homeowners.json" }];
    } else if (ex && ex.toLowerCase() !== "none") warnings.push(`exemption "${ex}" has no clean lexicon exemption_type; not mapped`);
  }
  files[`${manifest.County.ipfsCid}.json`] = { label: "County", relationships };
  if (hasSitus) files["address_has_parcel.json"] = { from: { "/": "./address.json" }, to: { "/": "./parcel.json" } };
  files[`${manifest.Seed.ipfsCid}.json`] = { label: "Seed", relationships: hasSitus
    ? { address_has_parcel: { "/": "./address_has_parcel.json" } }
    : { property_has_parcel: { "/": "./relationship_property_has_parcel.json" } } };
  return { files, warnings };
}

async function exists(p) { try { await access(p); return true; } catch { return false; } }

/** Capture (fixture or explicit live fetch) + transform each seed row into `<out>/<AIN>/data/` and `transformed.zip`. */
export async function captureAndTransform({ seedRows, htmlDir, outputDir, liveFetch = false, asOfDate = new Date().toISOString().slice(0, 10) }) {
  if (!path.isAbsolute(outputDir)) throw new Error(`--output must be absolute (got ${outputDir})`);
  await mkdir(outputDir, { recursive: true });
  const manifest = await fetchManifest();
  const results = [];
  for (const row of seedRows) {
    const ain = row.parcel_id;
    const parcelDir = path.join(outputDir, String(ain));
    try {
      assertAin(ain);
      if (!str(row.situs_address)) throw new Error("seed row has no situs address; excluded");
      await mkdir(path.join(parcelDir, "data"), { recursive: true });
      const fixture = path.join(htmlDir ?? "", `${ain}.json`);
      let body; let receipt;
      if (htmlDir && (await exists(fixture))) { body = await readFile(fixture); receipt = { replay: fixture, sha256: createHash("sha256").update(body).digest("hex"), bytes: body.length }; }
      else if (liveFetch === true) ({ body, receipt } = await fetchParcelDetail(ain));
      else throw new Error(`No local capture for AIN ${ain} at ${fixture} and --live-fetch was not supplied; refusing to contact the Assessor.`);
      let sourceAin = null;
      try { sourceAin = JSON.parse(body.toString("utf8"))?.Parcel?.AIN ?? null; } catch { sourceAin = null; }
      if (sourceAin !== ain) {
        await writeFile(path.join(parcelDir, "rejected-input.json"), body);
        throw new Error(`AIN mismatch: seed ${ain} vs source ${sourceAin}; capture quarantined as rejected-input.json, not transformed`);
      }
      await writeFile(path.join(parcelDir, "input.json"), body);
      await writeFile(path.join(parcelDir, "receipt.json"), `${JSON.stringify({ ain, transformVersion: TRANSFORM_VERSION, asOfDate, ...receipt }, null, 2)}\n`);
      const { files, warnings } = transformParcel({ parsed: JSON.parse(body.toString("utf8")), seedRow: row, manifest });
      for (const [name, content] of Object.entries(files)) await writeFile(path.join(parcelDir, "data", name), `${JSON.stringify(content, null, 2)}\n`);
      const zip = new AdmZipCtor();
      for (const name of (await readdir(path.join(parcelDir, "data"))).sort()) zip.addLocalFile(path.join(parcelDir, "data", name), "data");
      zip.writeZip(path.join(parcelDir, "transformed.zip"));
      results.push({ parcelId: ain, transformSuccess: true, propertyUsageType: files["property.json"].property_usage_type, warnings, error: null });
    } catch (error) {
      results.push({ parcelId: String(ain), transformSuccess: false, propertyUsageType: null, warnings: [], error: error instanceof Error ? error.message : String(error) });
    }
  }
  const manifestOut = { county: COUNTY_KEY, outputDir, asOfDate, transformVersion: TRANSFORM_VERSION, results };
  await writeFile(path.join(outputDir, "manifest.json"), `${JSON.stringify(manifestOut, null, 2)}\n`);
  return manifestOut;
}

/** Validate each successful parcel's data dir with the live-lexicon elephant-cli validate. */
export async function validateRun(manifest, { allowEmpty = false } = {}) {
  const issues = [];
  let checked = 0;
  for (const r of manifest.results) {
    if (!r.transformSuccess) { issues.push({ parcelId: r.parcelId, reason: r.error }); continue; }
    checked += 1;
    const dir = path.join(manifest.outputDir, r.parcelId);
    const csv = path.join(dir, "validate-errors.csv");
    try {
      await execFileAsync(ELEPHANT_CLI, ["validate", path.join(dir, "transformed.zip"), "--output-csv", csv], { maxBuffer: 32 << 20 });
    } catch (error) {
      let detail = "";
      try { detail = (await readFile(csv, "utf8")).split("\n").slice(1, 6).join(" | "); } catch {}
      issues.push({ parcelId: r.parcelId, reason: `elephant-cli validate failed: ${detail || (error.stderr ?? error.message).toString().slice(0, 500)}` });
    }
  }
  if (checked === 0 && !allowEmpty) issues.push({ parcelId: "*", reason: "no parcel transformed" });
  return { valid: issues.length === 0, checked, issues };
}

export async function buildReconciliationArtifacts(run) {
  const { buildLosAngelesReconciliationArtifacts } = await import("./query-table.mjs");
  return buildLosAngelesReconciliationArtifacts(run);
}

export const losAngelesAdapter = {
  key: COUNTY_KEY,
  countyName: COUNTY_NAME,
  buildSeed: async () => { throw new Error("los-angeles: seed is built by probes/build-seed.mjs + derive step"); },
  captureAndTransform,
  validateRun,
  buildReconciliationArtifacts,
};
