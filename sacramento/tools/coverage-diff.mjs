// Field-inventory diff (build-county-transform coverage proof) for Sacramento samples.
// For every raw field that carries a value in a capture, the field map below must say where
// it lands (and the transformed bundle must hold a value there) or why it has no lexicon home.
// Any raw field missing from the map is reported as an unclassified gap (class a/b candidate).
//
// usage: node coverage-diff.mjs --samples <dir of <apn>/{public,values,building}.json> --transformed <dir of <apn>/data>

import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";

// target: "<file-pattern>.<field>" checked in the output; gap: lexicon has no home (class c);
// meta: request/record metadata or placeholders, not property facts.
export const FIELD_MAP = {
  // parcels/public/{apn}
  "public.APN": { target: "property.json.request_identifier" },
  "public.APN_DASH": { target: "property.json.parcel_identifier" },
  "public.APN10": { gap: "10-digit APN alias; parcel class has one identifier (kept in capture)" },
  "public.SitusAddress1": { target: "address.json.unnormalized_address" },
  "public.SitusAddress2": { target: "address.json.unnormalized_address" },
  "public.City": { target: "address.json.city_name" },
  "public.SitusZip": { target: "address.json.postal_code" },
  "public.FullAddress": { meta: "duplicate of SitusAddress1" },
  "public.SubdivisionCode": { gap: "subdivision code; property.subdivision holds the name" },
  "public.SubdivisionName": { target: "property.json.subdivision" },
  "public.LongLegalDescription": { target: "property.json.property_legal_description_text" },
  "public.Block": { target: "address.json.block" },
  "public.Lot": { target: "address.json.lot" },
  "public.Unit": { target: "address.json.unit_identifier", nullValues: ["0"] },
  "public.LandUseCode": { target: "property.json.property_type", note: "also property_usage_type; raw code has no lexicon home" },
  "public.TaxRateAreaCode": { gap: "California tax rate area code; no tax_jurisdiction name in the source" },
  "public.NeighborhoodCode": { gap: "Assessor appraisal neighborhood code" },
  "public.LotSize": { target: "lot.json.lot_area_sqft", nullValues: [0] },
  "public.EventDate": { meta: "same event as DocumentDate" },
  "public.EventPage": { meta: "same event as DocumentPage" },
  "public.DocumentDate": { target: "sales_history_1.json.ownership_transfer_date", onlyIfDeed: true },
  "public.DocumentBook": { target: "deed_1.json.book", onlyIfDeed: true },
  "public.DocumentPage": { target: "deed_1.json.page", onlyIfDeed: true },
  "public.DocumentType": { target: "deed_1.json.request_identifier", onlyIfDeed: true, note: "mapped to deed_type when the code has a lexicon value" },
  "public.DocumentTypeDescription": { meta: "label of DocumentType" },
  "public.DocumentURL": { meta: "placeholder text '(not used in Zone II)'" },
  "public.LegacyVolume": { target: "deed_1.json.volume", onlyIfDeed: true },
  "public.LegacyPage": { gap: "pre-conversion page; deed.page carries the current page" },
  "public.Geometry": { target: "geometry_1.json.polygon" },
  "public.Jurisdiction": { target: "address.json.municipality_name", nullValues: ["UNINCORPORATED"] },
  "public.TaxJurisdiction": { gap: "taxing city label; same as Jurisdiction on samples" },
  "public.AddressOfInterest": { meta: "viewer UI field" },
  "public.ParcelStatus": { meta: "record status (ACTIVE)" },
  "public.LastRollYear": { meta: "roll year; tax.tax_year comes from the values capture" },
  "public.TaxRollStatus": { meta: "record status (ACTIVE)" },
  "public.GISType": { meta: "API record type" },
  "public.GISParcelType": { target: "property.json.property_type" },
  "public.PCNCreatedDate": { meta: "placeholder 1850-09-09 on samples" },
  "public.PCNObsoleteDate": { meta: "placeholder 4000-01-01" },
  "public.PCNCreatedBy": { meta: "internal parcel change number" },
  "public.PCNDeletedBy": { meta: "internal parcel change number" },
  "public.GISPCNStatusCreated": { meta: "internal parcel change status" },
  "public.GISPCNStatusObsoleted": { meta: "internal parcel change status" },
  "public.MailAddress1": { gap: "owner mailing address withheld (privacy decision pending)" },
  "public.MailAddress2": { gap: "owner mailing address withheld (privacy decision pending)" },
  "public.Owner": { gap: "owner name withheld (privacy decision pending)" },
  "public.CareOf": { gap: "owner care-of withheld (privacy decision pending)" },
  "public.OwnerStatus": { gap: "owner status withheld (privacy decision pending)" },
  // parcels/{apn}/assessmentvaluescurrentyear
  "values.ParcelNumber": { target: "tax_2026.json.request_identifier" },
  "values.RollYear": { target: "tax_2026.json.tax_year" },
  "values.RollStatus": { gap: "roll status (Equalized)" },
  "values.Land": { target: "tax_2026.json.property_land_amount" },
  "values.Structure": { target: "tax_2026.json.property_building_amount" },
  "values.PersonalProperty": { gap: "personal property value; no tax field", nullValues: [0] },
  "values.Fixtures": { gap: "fixtures value; no tax field", nullValues: [0] },
  "values.HomeOwnerExemption": { target: "tax_2026.json.property_exemption_amount" },
  "values.OtherExemption": { target: "tax_2026.json.property_exemption_amount" },
  "values.Total": { target: "tax_2026.json.property_taxable_value_amount" },
  "values.RollAsOfDate": { meta: "publication date of the roll values" },
  // parcels/{apn}/buildingcharacteristics
  "building.resChars.GISType": { meta: "API record type" },
  "building.resChars.ID": { meta: "APN echo" },
  "building.resChars.Value": { meta: "APN echo" },
  "building.resChars.TypeDesc": { meta: "API record type" },
  "building.resChars.PARCEL_NUMBER": { meta: "APN echo" },
  "building.resChars.LAND_USE_CODE": { meta: "same as LandUseCode" },
  "building.resChars.AREA_FOR_MOD": { gap: "Assessor modelling area" },
  "building.resChars.GARAGE_AREA": { gap: "garage area: lexicon garage space types require attached/detached, not in source", nullValues: ["0"] },
  "building.resChars.CARPORT_AREA": { target: "layout_carport_1.json.size_square_feet", nullValues: ["0"] },
  "building.resChars.PARKING_SPACES": { gap: "parking space count", nullValues: ["0"] },
  "building.resChars.POOL_YN": { target: "layout_pool_1.json.space_type", nullValues: ["0"] },
  "building.resChars.SPA_HOT_TUB": { target: "layout_spa_1.json.space_type", nullValues: ["0"] },
  "building.resChars.BuildingCharacteristics[].GISType": { meta: "API record type" },
  "building.resChars.BuildingCharacteristics[].ID": { meta: "APN echo" },
  "building.resChars.BuildingCharacteristics[].Value": { meta: "APN echo" },
  "building.resChars.BuildingCharacteristics[].TypeDesc": { meta: "API record type" },
  "building.resChars.BuildingCharacteristics[].PARCEL_NUMBER": { meta: "APN echo" },
  "building.resChars.BuildingCharacteristics[].HOME_INSTANCE": { target: "layout_building_1.json.building_number" },
  "building.resChars.BuildingCharacteristics[].HOME_TYPE_FLAG": { gap: "Assessor home type flag code" },
  "building.resChars.BuildingCharacteristics[].TYPE_OF_HOME": { gap: "Primary / MultiFamily label (drives primary-building choice)" },
  "building.resChars.BuildingCharacteristics[].FIRST_FLR_AREA": { target: "structure.json.finished_base_area", nullValues: ["0"] },
  "building.resChars.BuildingCharacteristics[].SECOND_FLOOR_AREA": { target: "structure.json.finished_upper_story_area", nullValues: ["0"] },
  "building.resChars.BuildingCharacteristics[].FINISHED_BASEMENT_AREA": { target: "structure.json.finished_basement_area", nullValues: ["0"] },
  "building.resChars.BuildingCharacteristics[].TOTAL_LIVING_SQ_FT": { target: "layout_building_1.json.livable_area_sq_ft", nullValues: ["0"] },
  "building.resChars.BuildingCharacteristics[].BEDROOM_COUNT": { target: "layout_building_1_room_1.json.space_type", nullValues: ["0"] },
  "building.resChars.BuildingCharacteristics[].TOTAL_BATH_COUNT": { target: "layout_building_1_room_1.json.space_type", nullValues: ["0", "0.0"] },
  "building.resChars.BuildingCharacteristics[].YEAR_BUILT": { target: "property.json.property_structure_built_year", nullValues: ["0"] },
  "building.resChars.BuildingCharacteristics[].EFFECTIVE_YEAR_BUILT": { target: "property.json.property_effective_built_year" },
  "building.resChars.BuildingCharacteristics[].FLOOR_LEVEL": { gap: "ambiguous (level count vs condo floor); not mapped until confirmed" },
  "building.commChars.GISType": { meta: "API record type" },
  "building.commChars.ID": { meta: "APN echo" },
  "building.commChars.Value": { meta: "APN echo" },
  "building.commChars.TypeDesc": { meta: "API record type" },
  "building.commChars.PARCEL_NUMBER": { meta: "APN echo" },
  "building.commChars.BUILDING_SF": { target: "layout_building_1.json.total_area_sq_ft" },
  "building.commChars.YEAR_BUILT_COMM": { target: "property.json.property_structure_built_year" },
  "building.commChars.EFFECTIVE_YEAR_COMM": { target: "property.json.property_effective_built_year" },
  "building.commChars.NUMBER_OF_STORIES_COMM": { target: "structure.json.number_of_stories" },
  "building.commChars.QUALITY_CLASS": { gap: "Assessor construction quality/class code" },
  "building.commChars.GROUND_FLOOR_GROSS": { target: "structure.json.finished_base_area" },
  "building.commChars.NET_RENTAL": { gap: "net rentable area" },
};

const DEED_CODES = new Set(["GD", "QC", "DE", "WD", "GF", "TCGD", "JTDE", "TDSL", "TD", "TXD", "EXD", "ADMD", "CONS", "DILF", "RTDD"]);

function leaves(value, prefix, out) {
  if (value === null || value === undefined || value === "") return out;
  if (typeof value === "string" && value.trim() === "") return out;
  if (Array.isArray(value)) {
    if (prefix.endsWith(".Geometry")) { out.set(prefix, value); return out; }
    for (const item of value) leaves(item, `${prefix}[]`, out);
    return out;
  }
  if (typeof value === "object") {
    if (prefix.endsWith(".Geometry")) { out.set(prefix, value); return out; }
    for (const [k, v] of Object.entries(value)) leaves(v, `${prefix}.${k}`, out);
    return out;
  }
  out.set(prefix, value);
  return out;
}

const { values: args } = parseArgs({ options: { samples: { type: "string" }, transformed: { type: "string" } } });
const report = [];
let unclassifiedTotal = 0;
for (const apn of readdirSync(args.samples).sort()) {
  const dataDir = path.join(args.transformed, apn, "data");
  if (!existsSync(dataDir)) continue; // dead samples are not transformed
  const out = {};
  for (const f of readdirSync(dataDir)) out[f] = JSON.parse(readFileSync(path.join(dataDir, f), "utf8"));
  const raw = new Map();
  for (const part of ["public", "values", "building"]) {
    leaves(JSON.parse(readFileSync(path.join(args.samples, apn, `${part}.json`), "utf8")), part, raw);
  }
  const isDeed = DEED_CODES.has(String(raw.get("public.DocumentType") ?? ""));
  let mapped = 0, gaps = 0, meta = 0, missing = [], unclassified = [];
  for (const [field, value] of raw) {
    const rule = FIELD_MAP[field];
    if (!rule) { unclassified.push(field); continue; }
    if (rule.nullValues?.some((n) => String(n) === String(value).trim())) { meta++; continue; }
    if (rule.meta) { meta++; continue; }
    if (rule.gap) { gaps++; continue; }
    if (rule.onlyIfDeed && !isDeed) { gaps++; continue; }
    const [file, key] = [rule.target.slice(0, rule.target.lastIndexOf(".json") + 5), rule.target.slice(rule.target.lastIndexOf(".json") + 6)];
    const v = out[file]?.[key];
    if (v === null || v === undefined) missing.push(`${field} -> ${rule.target}`);
    else mapped++;
  }
  unclassifiedTotal += unclassified.length + missing.length;
  report.push({ apn, discoverable: mapped + gaps + missing.length + unclassified.length, extracted: mapped, lexicon_gaps: gaps, metadata: meta, missing, unclassified });
}
for (const r of report) {
  console.log(`${r.apn} extracted ${r.extracted}/${r.extracted + r.missing.length + r.unclassified.length} mappable; lexicon gaps ${r.lexicon_gaps}; metadata ${r.metadata}`);
  for (const m of r.missing) console.log(`   MISSING ${m}`);
  for (const u of r.unclassified) console.log(`   UNCLASSIFIED ${u}`);
}
console.log(unclassifiedTotal === 0 ? "\nno class (a)/(b) gaps: every valued raw field is extracted or a recorded lexicon gap" : `\n${unclassifiedTotal} open gaps`);
process.exitCode = unclassifiedTotal ? 1 : 0;
