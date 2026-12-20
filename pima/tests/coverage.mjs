// Field-inventory diff for the Pima transform (build-county-transform coverage proof).
// usage: node pima/tests/coverage.mjs <capture.zip>...
// Runs ../transform/data_extractor.js on each capture, then classifies every non-empty
// response leaf: found in the output, used to derive an output value, or a lexicon gap.
// Anything else is an extractor bug and fails the run. Unmapped codes come from the
// transform's "unmapped <field> <value>" stderr lines.
import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import AdmZip from "adm-zip";

const here = path.dirname(fileURLToPath(import.meta.url));
const extractor = path.join(here, "..", "transform", "data_extractor.js");

// Response fields the transform reads to derive a value rather than copy it.
const DERIVED = [
  /^PropertyInfo\.(ParcelUse|ParcelUseDesc|Range|RangeDir|Block|Lot|LandUnit|LandMeasure)$/, /^SITUS\[0\]\./,
  /^SalesInfo\[\]\.(FeeKey|DeedType|SaleMonth|SaleYear)$/, /^RecordingInfo\[\]\.RecordType$/,
  /^ResidentialChar\.(WALLS|ROOF|HEAT|COOL|GARAGE|PATIO|PATIONUMBER|POOL|POOLAREA|PropertyType)$/,
  /^PermitInfo\[\]\.(Construction|Status)$/, /^Mailing\.(Zip|Zip4|Mail2)$/,
];
// Response fields with no home in the lexicon (class c). Kept in the raw capture.
const GAPS = [
  [/^SITUS\[[1-9]\d*\]\./, "property_has_address holds one address; further situs addresses have no home"],
  [/^NoticedValuationData\[\]\.(LegalClass|ClassDesc|Ratio|CurrentLimit|ValuationId|TaxArea|ParcelUse|UseCodeDesc)$/,
    "tax: no legal class, assessment ratio, limited property value, valuation id, tax area or per-year use code"],
  [/^PropertyInfo\.(Publication|TaxYear|Docket|Page|Sequence|Map|Plat|Tract|Census|GroupCode|FileID|LastChange|SectionMod)$/,
    "property/parcel: no map/plat/tract, census tract, publication, record bookkeeping"],
  [/^SalesInfo\[\]\.(ParcelCount|PropertyType|TimeAdjustedValue|Cash|ValidationCode|ValidationId)$/,
    "sales_history: no parcel count, sale property type, time-adjusted value, cash flag or sale validation code"],
  [/^Mailing\.ParcelOwner$/, "owner with no mailing address and no transfer: the lexicon links owners only through those"],
  [/^RecordingInfo\[\]\.Vesting$/, "deed: no vesting flag"],
  [/^RecordingInfo\[\]\./, "recordings that are not deeds (deed of trust, affidavit, scrivener) have no class"],
  [/^ValuationArea\.(DorMarket|X|Y|Elevation|TaxArea|SubID|LandSubArea|Nbhd|EcoDistrict|District|DistrictSupervisor|ObliqueMapLink|PimaMapLink)$/,
    "no market area, state-plane X/Y, elevation, neighborhood, supervisor district or map links"],
  [/^Appraiser\./, "no assessor appraiser contact"],
  [/^ResidentialChar\.(SFRCONDO|COMPLEXID|INSPECTION|CLASS|ROOMS|QUALITY|CONDITION|GARAGECAPACITY|MAIN|CONTROL|ACTUAL|LASTACTION|VALUATIONCODE|APPLICATION|ENHANCEMENT|ADJUSTMENT|CountyWideParcelFactor|Age)$/,
    "structure: no room count, quality grade, overall condition, garage capacity, cost-model values, inspection dates"],
  [/^ResidentialAddition\[\]\./, "no class for residential additions"],
  [/^PermitInfo\[\]\.(City|Value|SqFt|SubDivision|FirstInspectionDate|LastInspectionDate|ProcessedDate|PercentComplete|Description)$/,
    "property_improvement: no issuing jurisdiction code, valuation, area, inspection dates, percent complete or description"],
  [/^PermitInfo\[\]\./, "assessor work items (SPEC, PET, SALE) are not improvements"],
  [/^Notes\[\]\./, "no class for assessor notes"],
  [/^AppealsClaims\[\]\./, "no class for appeals"],
  [/^PrevNext\./, "neighbouring parcel ids: navigation, not property data"],
  [/^MobileHome\[\]\.(AffixYear|Length|MakeModel|Parcel|Recording|RemoveYear|Serial|Width)$/,
    "no manufactured-home make, serial, dimensions, affix or remove year"],
  [/^Tyler(Commercial|Residential)(Detail|ComponentDetail|Summary)|^TylerYardCard/,
    "cost-approach cards (RCN, RCNLD, depreciation, sections, components, yard items) have no class"],
  [/^(IsUnitary|NovReturned|CommercialSummary)$/, "assessor processing flags"],
];

const leaves = (value, at, out) => {
  if (Array.isArray(value)) value.forEach((item, i) => leaves(item, `${at}[${at === "SITUS" ? i : ""}]`, out));
  else if (value && typeof value === "object") for (const [k, v] of Object.entries(value)) leaves(v, at ? `${at}.${k}` : k, out);
  else if (value !== null && value !== undefined && String(value).trim() !== "") out.push([at, value]);
  return out;
};
const norm = (value) => String(value).trim().toUpperCase().replace(/^(\d{4}-\d{2}-\d{2})T[\d:.]+$/, "$1")
  .replace(/^0+(?=\d)/, "");

let failed = false;
for (const capture of process.argv.slice(2)) {
  const dir = mkdtempSync(path.join(os.tmpdir(), "pima-coverage-"));
  new AdmZip(capture).extractAllTo(dir, true);
  const json = readdirSync(dir).find((n) => /^[0-9A-Z]+\.json$/.test(n) && n !== "property_seed.json");
  const input = readFileSync(path.join(dir, json));
  rmSync(path.join(dir, json));
  writeFileSync(path.join(dir, "input.json"), input); // what the CLI hands the scripts
  const run = spawnSync(process.execPath, [extractor], { cwd: dir, encoding: "utf8" });
  if (run.status !== 0) throw new Error(`${capture}: transform failed\n${run.stderr}`);
  const stderr = run.stderr;
  const outputs = readdirSync(path.join(dir, "data")).filter((n) => !n.startsWith("relationship_"))
    .map((n) => JSON.parse(readFileSync(path.join(dir, "data", n), "utf8")));
  const found = new Set();
  const collect = (v) => (v && typeof v === "object" ? Object.values(v).forEach(collect) : v != null && found.add(norm(v)));
  outputs.forEach((o) => { const { source_http_request, ...rest } = o; collect(rest); });
  const haystack = [...found].join("\n");
  const response = JSON.parse(input).ParcelDetails.response;
  const counts = { found: 0, derived: 0, gap: 0, bug: 0 };
  const bugs = [];
  const gaps = new Map();
  for (const [field, value] of leaves(response, "", [])) {
    const v = norm(value);
    const owner = field === "Mailing.ParcelOwner" && outputs.some((o) => "last_name" in o || "sunbiz_document_number" in o);
    if (found.has(v) || (v.length > 2 && haystack.includes(v))) counts.found += 1;
    else if (owner) counts.derived += 1; // parsed into person/company records
    else if (DERIVED.some((re) => re.test(field))) counts.derived += 1;
    else {
      const gap = GAPS.find(([re]) => re.test(field));
      if (gap) { counts.gap += 1; gaps.set(field.replace(/\[\d+\]/, "[n]"), gap[1]); }
      else { counts.bug += 1; bugs.push(`${field}=${JSON.stringify(value)}`); }
    }
  }
  const total = counts.found + counts.derived + counts.gap + counts.bug;
  const unmapped = [...new Set(stderr.split("\n").filter((l) => l.startsWith("unmapped ")))];
  console.log(JSON.stringify({ capture: path.basename(path.dirname(capture)) || capture, total, ...counts,
    extracted: `${counts.found + counts.derived}/${total}`, bugs, unmapped, gaps: [...gaps.keys()] }));
  if (bugs.length) failed = true;
  rmSync(dir, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);
