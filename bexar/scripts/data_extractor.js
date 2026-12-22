// Bexar County, TX — BCAD (Harris Govern HGO public portal) County data-group transform.
//
// Input (Elephant CLI scripts mode, multi-request prepare output):
//   input.json    {detail_<year>: {source_http_request, response}, rate_<year>: {...}, deeds: {...}}
//                 detail = /property-details/property-detail-data?PropertyId=&Year=
//                 rate   = /property-details/property-taxing-jurisdiction-and-rate?PropertyId=&Year=
//                 deeds  = /property-details/property-deed-history?propertyId=
//   parcel.json, address.json   the Seed records (property CID); parcel.json is copied unchanged
// Output: data/*.json — County-group entities and relationship_<key>_<n>.json files.
//
// Lexicon #238 (17 Dec 2026): the County group's addresses are normalized_address (site address_1 and the owners'
// mailing_address: street parts only, no one-line text, no township/range/section/block) and every property needs a
// location (property_has_location). The Seed's address (unnormalized_address) is no class of the County group, so
// data/address.json is not written (the glued handler would link it as property_has_address).
//
// Since lexicon #225 no entity carries request_identifier or source_http_request: the request is its own class,
// linked by <class>_has_source_http_request, and scripts mode (elephant-cli and Transform's glued handler) files
// none of those relationships yet, so base(req) writes nothing. No lexicon class accepts source_payload, so
// unmapped source fields are listed in the findings doc only.
"use strict";
const fs = require("fs");
const path = require("path");
const { parseAddress, schemaProblem } = require("./address-repair"); // generated copy of _shared/address-repair (sync.mjs); never edit

const TAX_YEARS = [2021, 2022, 2023, 2024, 2025, 2026];
const OUT = "data";

// ---------- small helpers ----------
const clean = (s) => (s == null ? null : String(s).replace(/\s+/g, " ").trim() || null);
const num = (v) => (v == null || v === "" || isNaN(Number(v)) ? null : Number(v));
const round2 = (x) => Math.round(x * 100 + 1e-7) / 100;
const warnings = [];
const warn = (m) => warnings.push(m);

// ---------- lexicon #238: normalized_address (site and mailing) ----------
// property_has_address is required, and its relationship schema needs a street_name on every address, a street_number
// unless the property is a LandParcel, and a unit_identifier for units, condos, co-ops, timeshares, apartment units
// and lofts.
const USPS_STATE = { ALABAMA: "AL", ALASKA: "AK", ARIZONA: "AZ", ARKANSAS: "AR", CALIFORNIA: "CA", COLORADO: "CO",
  CONNECTICUT: "CT", DELAWARE: "DE", "DISTRICT OF COLUMBIA": "DC", FLORIDA: "FL", GEORGIA: "GA", HAWAII: "HI", IDAHO: "ID",
  ILLINOIS: "IL", INDIANA: "IN", IOWA: "IA", KANSAS: "KS", KENTUCKY: "KY", LOUISIANA: "LA", MAINE: "ME", MARYLAND: "MD",
  MASSACHUSETTS: "MA", MICHIGAN: "MI", MINNESOTA: "MN", MISSISSIPPI: "MS", MISSOURI: "MO", MONTANA: "MT", NEBRASKA: "NE",
  NEVADA: "NV", "NEW HAMPSHIRE": "NH", "NEW JERSEY": "NJ", "NEW MEXICO": "NM", "NEW YORK": "NY", "NORTH CAROLINA": "NC",
  "NORTH DAKOTA": "ND", OHIO: "OH", OKLAHOMA: "OK", OREGON: "OR", PENNSYLVANIA: "PA", "RHODE ISLAND": "RI",
  "SOUTH CAROLINA": "SC", "SOUTH DAKOTA": "SD", TENNESSEE: "TN", TEXAS: "TX", UTAH: "UT", VERMONT: "VT", VIRGINIA: "VA",
  WASHINGTON: "WA", "WEST VIRGINIA": "WV", WISCONSIN: "WI", WYOMING: "WY", "PUERTO RICO": "PR" };
const USPS_CODES = new Set(Object.values(USPS_STATE));
/** A US state as its USPS code ("TX", "TEXAS" -> "TX"), else null (a foreign or unreadable state). */
function uspsState(v) {
  const t = v == null ? "" : String(v).replace(/[.\s]+/g, " ").trim().toUpperCase();
  return USPS_CODES.has(t) ? t : USPS_STATE[t] || null;
}
/**
 * Option A (18 Dec 2026): a parcel whose site address has no house number is still published with the parts the
 * source gives. The lexicon accepts that only for a LandParcel with a street name, so only that case is written:
 * the shared rules parse the street part (they need a leading house number to split the line, so "1" stands in for the
 * missing one while parsing and is never written), and street_number is null. Returns the parsed fields or null.
 */
function streetWithoutNumber(text, hint) {
  const t = text == null ? "" : String(text).trim().replace(/^0+\s+/, ""); // "0 MAIN ST": a no-number situs
  if (!t || /^\d/.test(t)) return null;
  const p = parseAddress(`1 ${t}`, hint);
  if (p.status !== "parsed" || !p.fields.street_name) return null;
  return { ...p.fields, street_number: null };
}
/**
 * An owner's mailing address as a normalized_address: the street line split by the shared rules, the city, state and
 * ZIP from the source's own fields. null (with the reason) when the line does not parse to a street address (a PO box,
 * a foreign or unreadable address): normalized_address has no field for those.
 */
function mailingNormalized({ street, city, state, zip, zip4 }) {
  const st = uspsState(state);
  const c = city == null ? null : String(city).replace(/\s+/g, " ").trim().toUpperCase() || null;
  const z = zip == null ? "" : String(zip).trim();
  const z5 = /^\d{5}/.test(z) ? z.slice(0, 5) : null;
  const z4 = zip4 != null && /^\d{4}$/.test(String(zip4).trim()) && String(zip4).trim() !== "0000" ? String(zip4).trim()
    : (/^\d{5}-?(\d{4})$/.test(z) && !/0000$/.test(z) ? z.slice(-4) : null);
  if (!street) return { why: "NO_ADDRESS_TEXT" };
  if (!st) return { why: "NOT_US_STATE" };
  const p = parseAddress([String(street).trim(), c, [st, z5].filter(Boolean).join(" ")].filter(Boolean).join(", "), { city: c, state: st });
  if (p.status !== "parsed") return { why: p.reason };
  const f = { ...p.fields };
  if (!f.city_name && c && !schemaProblem({ ...f, city_name: c })) f.city_name = c;
  if (!f.postal_code && z5) f.postal_code = z5;
  if (!f.plus_four_postal_code && z4) f.plus_four_postal_code = z4;
  if (schemaProblem(f)) return { why: "SCHEMA_PATTERN_FAIL" };
  return { fields: { ...f, state_code: f.state_code || st, country_code: "US", route_number: null } };
}

/**
 * The owner's mailing address when no street line splits (a PO box, a foreign or unreadable line): only the parts the
 * source states in their own fields, city (AddressCity), state (AddressState as a USPS code) and ZIP (AddressZip,
 * AddressZip4), each only when the lexicon pattern takes it; the street parts stay null. A foreign address keeps only its
 * city (its postal code is no US ZIP). null when no part is left.
 */
function mailingPartial({ city, state, zip, zip4 }, foreign) {
  const f = { street_number: null, street_pre_directional_text: null, street_name: null, street_suffix_type: null,
    street_post_directional_text: null, unit_identifier: null, city_name: null, state_code: null, postal_code: null,
    plus_four_postal_code: null };
  const add = (k, v) => { if (v && !schemaProblem({ ...f, [k]: v })) f[k] = v; };
  add("city_name", city == null ? null : String(city).replace(/\s+/g, " ").trim().toUpperCase() || null);
  if (!foreign) {
    add("state_code", uspsState(state));
    const z = zip == null ? "" : String(zip).trim();
    if (/^\d{5}(-?\d{4})?$/.test(z)) add("postal_code", z.slice(0, 5));
    const z4 = zip4 != null && /^\d{4}$/.test(String(zip4).trim()) ? String(zip4).trim() : (/^\d{5}-?(\d{4})$/.test(z) ? z.slice(-4) : null);
    if (f.postal_code && z4 && z4 !== "0000") add("plus_four_postal_code", z4);
  }
  if (!f.city_name && !f.state_code && !f.postal_code) return null;
  return { ...f, country_code: f.state_code && f.postal_code ? "US" : null, route_number: null };
}

function isoDate(mdY) {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(clean(mdY) || "");
  return m ? `${m[3]}-${m[1]}-${m[2]}` : null;
}

function titleWord(w) {
  return w
    .toLowerCase()
    .replace(/(^|[-'])([a-z])/g, (_, p, c) => p + c.toUpperCase());
}

// ---------- mapped work (elephant-cli package --record-work) ----------
// The glued county handler (prismteam-ai/county-pipeline-configuration) offers elephant-cli's map, bound to the page
// capture (input.json), as require("elephant-map"): map(keys, { entity, field, class }), keys from the page's root.
// Elsewhere (elephant-cli scripts mode, node) there is none and nothing is recorded. map only records; every value is
// computed as before. recordMapped(name, obj, src) maps each field of obj that has a value from the page paths in
// src[field]. Fixed values, the Seed (parcel, address), the published boundaries (registered_geometry) and computed
// counters (indexes, periods, tax years) are not mapped.
let elephantMap = null;
try {
  const offered = require("elephant-map");
  if (typeof offered === "function") elephantMap = offered;
} catch (e) {
  elephantMap = null; // not offered: nothing is recorded
}
const classOfOutput = (name) => (/(^|_)address(_|$)/.test(name) ? "normalized_address" : /^tax_exemption_/.test(name) ? "tax_exemption" : null);
function recordMapped(name, obj, src) {
  if (!elephantMap || name === "address" || name === "parcel") return;
  const cls = classOfOutput(name);
  Object.keys(src).forEach((field) => {
    const v = obj[field];
    if (v == null || v === "") return;
    const seen = new Set();
    (src[field] || []).forEach((keys) => {
      const k = JSON.stringify(keys);
      if (!keys || seen.has(k)) return;
      seen.add(k);
      elephantMap(keys, cls ? { entity: name, field, class: cls } : { entity: name, field });
    });
  });
}

// ---------- output ----------
fs.mkdirSync(OUT, { recursive: true });
const relCount = {};
const exemptionNames = new Set(); // tax_exemption_<year>_<unit>: a second one would overwrite the first
function write(name, obj) {
  fs.writeFileSync(path.join(OUT, `${name}.json`), JSON.stringify(obj, null, 2));
}
function rel(key, from, to) {
  relCount[key] = (relCount[key] || 0) + 1;
  write(`relationship_${key}_${relCount[key]}`, { from: { "/": `./${from}.json` }, to: { "/": `./${to}.json` } });
}

// ---------- input ----------
const input = JSON.parse(fs.readFileSync("input.json", "utf8"));
const parcel = JSON.parse(fs.readFileSync("parcel.json", "utf8"));
const seedAddress = JSON.parse(fs.readFileSync("address.json", "utf8"));

const detailYears = Object.keys(input)
  .filter((k) => /^detail_\d{4}$/.test(k))
  .map((k) => Number(k.slice(7)))
  .sort();
if (!detailYears.length) throw new Error(`no detail capture for ${parcel.parcel_identifier}`);
// Property facts come from the certified 2026 roll, or 2027 for accounts created after it.
const currentYear = detailYears.includes(2026) ? 2026 : Math.max(...detailYears);
const cur = input[`detail_${currentYear}`];
const D = cur.response;
const P = (...keys) => [`detail_${currentYear}`, "response", ...keys]; // a path in the current detail
// The account is parcel_identifier.
const account = String(parcel.parcel_identifier);
if (String(D.PropertyId) !== account) throw new Error(`detail PropertyId ${D.PropertyId} != account ${account}`);
// The request each entity came from (req) is kept at every call so the link can be written here once scripts mode
// files <class>_has_source_http_request (lexicon #225); until then nothing is stamped.
const base = () => ({});

// Seed parcel unchanged: it fixes the property CID.
write("parcel", parcel);

// Published parcel boundaries, carried over byte for byte (BCAD pages have none): the re-prepared zip
// (bexar/registered-seeds/reseed.mjs --geometry registered_geometry) adds the published geometry records to the page
// under registered_geometry. Each is written as published, without request_identifier and source_http_request
// (lexicon #225), and linked from the Seed parcel.
((input.registered_geometry || {}).geometry || []).forEach(({ source_http_request, request_identifier, ...g }, i) => {
  write(`geometry_${i + 1}`, g);
  rel("parcel_has_geometry", "parcel", `geometry_${i + 1}`);
});

// ---------- classification ----------
const improvements = D.Improvements || [];
const land = D.Land || [];
const mainImp = improvements.find((i) => (i.Details || []).some((d) => d.IsMainArea)) || improvements[0] || null;
const stateCode = clean(
  (mainImp && mainImp.ImprvStateCode && mainImp.ImprvStateCode.Code) ||
    (land[0] && land[0].StateCode) ||
    (D.Values && D.Values.StateCode)
);
const mainAt = improvements.indexOf(mainImp);
// where the state code was read (the same order as above)
const stateCodePath = mainImp && mainImp.ImprvStateCode && mainImp.ImprvStateCode.Code ? P("Improvements", mainAt, "ImprvStateCode", "Code")
  : land[0] && land[0].StateCode ? P("Land", 0, "StateCode") : P("Values", "StateCode");
const mainDetailPaths = (pred, ...keys) => (mainImp ? (mainImp.Details || []).map((d, j) => (pred(d) ? P("Improvements", mainAt, "Details", j, ...keys) : null)).filter(Boolean) : []);
const useCode = clean(D.Values && D.Values.PropertyUseCode && D.Values.PropertyUseCode.Code);
const improved = improvements.length > 0;

// C1 (vacant lots and tracts) and O1 (residential inventory, vacant) are land while unimproved: LandParcel, the lexicon's
// land type (lexicon #238 lists VacantLand among property_type's deprecated values), as D1/D2 and unimproved E/F/J are.
// That also lets Option A keep a vacant lot's situs that has a street but no house number.
function propertyType(sc) {
  const t = {
    A1: "SingleFamily",
    A2: "MobileHome",
    B1: "MultipleFamily",
    B2: "MultipleFamily",
    C1: "LandParcel",
    O1: "LandParcel",
    D1: "LandParcel",
    D2: "LandParcel",
  }[sc];
  if (t) return (sc === "C1" || sc === "O1") && improved ? "Building" : t;
  if (/^E/.test(sc || "")) return mainImp && /^LA/.test(mainCode(mainImp)) ? "SingleFamily" : "LandParcel";
  if (/^[FJ]/.test(sc || "")) return improved ? "Building" : "LandParcel";
  warn(`unmapped state code ${sc} for property_type`);
  // An unimproved parcel with no mapped state code (none, X exempt, G3, bare C) is land: LandParcel, as above
  // (VacantLand is deprecated in lexicon #238 and keeps Option A from applying to a street-only situs).
  return improved ? "Building" : "LandParcel";
}
function mainCode(imp) {
  const d = (imp.Details || []).find((x) => x.IsMainArea);
  return (d && d.ImprvDetTypeCode && d.ImprvDetTypeCode.Code) || "";
}
function usageType(sc) {
  const byUse = { "5600": "Church", "350": "AutoSalesRepair" }[useCode];
  if (byUse) return byUse;
  if (/^[ABEO]/.test(sc || "")) return "Residential";
  if (/^D/.test(sc || "")) return "Agricultural";
  if (sc === "C1") return /^COM/.test(D.Values.RollCode || "") ? "Commercial" : "Residential";
  if (sc === "F1") return "Commercial";
  if (sc === "F2") return "Industrial";
  if (/^J/.test(sc || "")) return "Utility";
  warn(`unmapped state code ${sc} / use ${useCode} for property_usage_type`);
  return "Unknown";
}
const structureForm = { A1: "SingleFamilyDetached", A2: "ManufacturedHomeOnLand" }[stateCode] || null;

function subdivision() {
  const d = clean(D.Values.AbsSubdvCode && D.Values.AbsSubdvCode.Description);
  const m = d && /\(([^)]+)\)/.exec(d);
  return m ? m[1].trim() : null;
}

function builtYear() {
  if (!mainImp) return null;
  const ys = (mainImp.Details || []).filter((d) => d.IsMainArea && d.YearBuilt > 0).map((d) => d.YearBuilt);
  return ys.length ? Math.min(...ys) : null;
}

// ---------- property ----------
const legal = clean([D.Values.LegalDescription, D.Values.LegalDescription2].filter(Boolean).join(" "));
const propertyObj = {
  ...base(cur.source_http_request),
  parcel_identifier: account,
  property_legal_description_text: legal,
  property_type: propertyType(stateCode),
  property_usage_type: usageType(stateCode),
  build_status: improved ? "Improved" : "VacantLand",
  structure_form: structureForm,
  property_structure_built_year: builtYear(),
  subdivision: subdivision(),
  zoning: clean(D.ZoningCode),
  // BCAD subset "HIST|Historic" marks properties in a designated historic district
  ...(/^HIST\|/.test(D.Values.SubsetCode || "") ? { historic_designation: true } : {}),
};
write("property", propertyObj);
recordMapped("property", propertyObj, {
  property_legal_description_text: [P("Values", "LegalDescription"), P("Values", "LegalDescription2")],
  property_type: [stateCodePath, ...(/^E/.test(stateCode || "") ? mainDetailPaths((d) => d.IsMainArea, "ImprvDetTypeCode", "Code") : [])],
  property_usage_type: [stateCodePath, P("Values", "PropertyUseCode", "Code"), ...(stateCode === "C1" ? [P("Values", "RollCode")] : [])],
  build_status: improvements.map((imp, i) => P("Improvements", i, "ImprvId")), // improved: the page lists improvements
  structure_form: [stateCodePath],
  property_structure_built_year: mainDetailPaths((d) => d.IsMainArea && d.YearBuilt > 0, "YearBuilt"),
  subdivision: [P("Values", "AbsSubdvCode", "Description")],
  zoning: [P("ZoningCode")],
  historic_designation: [P("Values", "SubsetCode")],
});
// property_has_address/lot/layout/sales_history/tax are written by the CLI's scripts-mode
// root builder (relationship_property_<entity>.json); property_has_parcel and
// person|company_has_property are not in its key list, so they are not emitted (findings: gaps).

// ---------- structured site address (normalized_address) ----------
// The lexicon wants a structured site address. The Seed's address.json stays unnormalized and unchanged (it fixes the
// property CID) and is not written to data/ (no class of the County group since lexicon #238); the structured address
// is a new normalized_address, address_1, that only the County group links. BCAD prints the situs on two lines
// ("21826 DOLOMITE DR" / "SAN ANTONIO, TX 78259") and the Seed joins them with a space, which leaves no comma between
// street and city. When the detail's own lines give exactly the Seed's text, the shared rules read the lines with a
// comma between them. Option A (18 Dec 2026): a LandParcel whose situs has a street but no house number keeps its
// address with street_number null. Any other situs the rules cannot repair (no house number, unparseable) leaves no
// property_has_address; its reason is in the warnings (address_repair_reason_<reason>).
{
  const seedText = clean(seedAddress.unnormalized_address);
  const lines = String((D.Location || {}).FullAddress || "").split(/\r?\n/).map(clean).filter(Boolean);
  // The Seed joins the two lines with a space (page captures) or with ", " (Transform's bulk split zips): both are
  // the page's own lines.
  // A registered Seed with no address (unnormalized_address null) leaves the page's own situs lines as the only text.
  const fromPage = lines.length >= 2 && (lines.join(" ") === seedText || lines.join(", ") === seedText || !seedText);
  // BCAD prints the unit (Location.UnitNumber) after the street with no designator ("9342 SE LOOP 410 A9", "100 BOERNE
  // STAGE AIRFIELD 7"): with no street type before it the rules would read it as part of the street name. When the
  // street line ends with exactly that unit, it is given the designator UNIT so the rules split it as the unit.
  const unitNo = clean(String((D.Location || {}).UnitNumber || "").replace(/^\s*#\s*/, ""));
  const streetLine = fromPage && unitNo && !/(^|\s)(UNIT|APT|STE|SUITE|#)\s*#?\s*\S+$/i.test(lines[0])
    && lines[0].toUpperCase().endsWith(` ${unitNo.toUpperCase()}`) ? `${lines[0].slice(0, -unitNo.length - 1)} UNIT ${unitNo}` : null;
  const situsText = fromPage ? [streetLine || lines[0], ...lines.slice(1)].join(", ") : seedText;
  let parsed = parseAddress(situsText);
  let optionA = false;
  if (parsed.status !== "parsed" && parsed.reason === "NO_HOUSE_NUMBER" && propertyObj.property_type === "LandParcel") {
    const fields = streetWithoutNumber(situsText);
    if (fields) { parsed = { status: "parsed", fields }; optionA = true; }
  }
  if (parsed.status === "parsed") {
    const a1 = { ...parsed.fields, country_code: "US", route_number: null };
    write("address_1", a1);
    // read from the page's situs lines only when they gave the text (otherwise it is the Seed's text)
    if (fromPage) recordMapped("address_1", a1, Object.fromEntries(Object.keys(parsed.fields).map((k) => [k, [P("Location", "FullAddress")]])));
    write("relationship_property_address_1", { from: { "/": "./property.json" }, to: { "/": "./address_1.json" } });
    if (optionA) warn("address_option_a_land_no_house_number");
    if (streetLine) warn("address_unit_number_given_designator");
  } else warn(`address_repair_reason_${parsed.reason}`);
}

// ---------- location ----------
// Lexicon #238 moved township, range, section and block from the address to the location class, and the County group
// requires property_has_location (the glued handler links location.json from property.json). They stay null, as they
// were on the address.
write("location", { ...base(cur.source_http_request), township: null, range: null, section: null, block: null });

// ---------- lot ----------
if (land.length) {
  const sqft = land.reduce((s, l) => s + (num(l.SizeSquareFeet) || 0), 0);
  const acres = land.reduce((s, l) => s + (num(l.SizeAcres) || 0), 0);
  const lotObj = {
    ...base(cur.source_http_request),
    lot_type: acres > 0 ? (acres > 0.25 ? "GreaterThanOneQuarterAcre" : "LessThanOrEqualToOneQuarterAcre") : null,
    // BCAD effective frontage/depth; only for a single land segment, where it describes the lot
    lot_length_feet: land.length === 1 && Math.round(num(land[0].EffectiveDepth)) >= 1 ? Math.round(num(land[0].EffectiveDepth)) : null,
    // a frontage under half a foot (e.g. 0.11 on a 0.22-acre lot) is not a lot width in feet; like 0, it is left null
    lot_width_feet: land.length === 1 && Math.round(num(land[0].EffectiveFront)) >= 1 ? Math.round(num(land[0].EffectiveFront)) : null,
    lot_area_sqft: sqft > 0 ? Math.round(sqft) : null,
    lot_size_acre: acres > 0 ? Math.round(acres * 10000) / 10000 : null,
    landscaping_features: null,
    view: null,
    fencing_type: null,
    fence_height: null,
    fence_length: null,
    driveway_material: null,
    driveway_condition: null,
    lot_condition_issues: null,
    ...paving(),
  };
  write("lot", lotObj);
  const pavingRows = [];
  improvements.forEach((imp, i) => (imp.Details || []).forEach((d, j) => {
    if (d.ImprvDetTypeCode.Code === "ASP" || d.ImprvDetTypeCode.Code === "CON") pavingRows.push(P("Improvements", i, "Details", j));
  }));
  recordMapped("lot", lotObj, {
    lot_type: land.map((l, i) => P("Land", i, "SizeAcres")),
    lot_length_feet: [P("Land", 0, "EffectiveDepth")],
    lot_width_feet: [P("Land", 0, "EffectiveFront")],
    lot_area_sqft: land.map((l, i) => P("Land", i, "SizeSquareFeet")),
    lot_size_acre: land.map((l, i) => P("Land", i, "SizeAcres")),
    paving_area_sqft: pavingRows.map((r) => [...r, "ImprvDetArea"]),
    paving_type: pavingRows.map((r) => [...r, "ImprvDetTypeCode", "Code"]),
  });
}
function paving() {
  const p = { ASP: "Asphalt", CON: "Concrete" };
  const rows = [];
  improvements.forEach((i) => (i.Details || []).forEach((d) => p[d.ImprvDetTypeCode.Code] && rows.push(d)));
  if (!rows.length) return {};
  const types = [...new Set(rows.map((d) => p[d.ImprvDetTypeCode.Code]))];
  const out = { paving_area_sqft: rows.reduce((s, d) => s + (num(d.ImprvDetArea) || 0), 0) };
  if (types.length === 1) out.paving_type = types[0];
  return out;
}

// ---------- structure + layouts ----------
const LIVING = { LA: "1st Floor", LA2: "2nd Floor", LA3: "3rd Floor" };
const SPACE = {
  LA: ["Living Area", true, false],
  LA2: ["Living Area", true, false],
  LA3: ["Living Area", true, false],
  AG: ["Attached Garage", false, false],
  GAR: ["Detached Garage", false, false],
  CP: ["Attached Carport", false, true],
  CPT: ["Detached Carport", false, true],
  OP: ["Open Porch", false, true],
  OPP: ["Open Porch", false, true],
  PA: ["Patio", false, true],
  PAC: ["Terrace", false, true],
  DCK: ["Deck", false, true],
  RSW: ["Outdoor Pool", false, true],
  SPA: ["Hot Tub / Spa Area", false, true],
  RSH: ["Shed", false, true],
  RMS: ["Shed", false, true],
  SH1: ["Shed", false, true],
};
const LAYOUT_NULLS = [
  "flooring_material_type", "has_windows", "window_design_type", "window_material_type",
  "window_treatment_type", "furnished", "paint_condition", "flooring_wear", "clutter_level",
  "visible_damage", "countertop_material", "cabinet_style", "fixture_finish_quality", "design_style",
  "natural_light_quality", "decor_elements", "pool_type", "pool_equipment", "spa_type",
  "safety_features", "view_type", "lighting_features", "condition_issues", "pool_condition",
  "pool_surface_type", "pool_water_quality",
];
function layout(name, fields, src = {}) {
  const o = { ...base(cur.source_http_request) };
  LAYOUT_NULLS.forEach((k) => (o[k] = null));
  write(name, Object.assign(o, fields));
  recordMapped(name, o, src);
}

const isResidentialMethod = (d) => /^(R|M|MF|A|ADD|DET)/.test((d.ImprvDetMethCode && d.ImprvDetMethCode.Code) || "");
let buildingNo = 0;
let topIndex = 0;
const unmappedDetail = new Set();
improvements.forEach((imp, i) => {
  const details = imp.Details || [];
  const DP = (j, ...keys) => P("Improvements", i, "Details", j, ...keys);
  const detailPaths = (pred, ...keys) => details.map((d, j) => (pred(d) ? DP(j, ...keys) : null)).filter(Boolean);
  const hasMain = details.some((d) => d.IsMainArea);
  let parent = null;
  let child = 0;
  if (hasMain) {
    buildingNo += 1;
    topIndex += 1;
    parent = `layout_${topIndex}`;
    const main = details.filter((d) => d.IsMainArea);
    const living = details.filter((d) => LIVING[d.ImprvDetTypeCode.Code] && isResidentialMethod(d));
    const years = main.filter((d) => d.YearBuilt > 0).map((d) => d.YearBuilt);
    const livable = living.reduce((s, d) => s + (num(d.ImprvDetArea) || 0), 0);
    layout(parent, {
      space_type: "Building",
      space_type_index: String(topIndex),
      size_square_feet: main.reduce((s, d) => s + (num(d.ImprvDetArea) || 0), 0) || null,
      is_finished: livable > 0,
      is_exterior: false,
      building_number: buildingNo,
      built_year: years.length ? Math.min(...years) : null,
      livable_area_sq_ft: livable > 0 ? Math.round(livable) : null,
      total_area_sq_ft: Math.round(details.reduce((s, d) => s + (num(d.ImprvDetArea) || 0), 0)) || null,
    }, (() => {
      const isLiving = (d) => LIVING[d.ImprvDetTypeCode.Code] && isResidentialMethod(d);
      const livingSrc = [...detailPaths(isLiving, "ImprvDetArea"), ...detailPaths(isLiving, "ImprvDetTypeCode", "Code"),
        ...detailPaths(isLiving, "ImprvDetMethCode", "Code")];
      return {
        size_square_feet: detailPaths((d) => d.IsMainArea, "ImprvDetArea"),
        is_finished: livingSrc,
        built_year: detailPaths((d) => d.IsMainArea && d.YearBuilt > 0, "YearBuilt"),
        livable_area_sq_ft: livingSrc,
        total_area_sq_ft: detailPaths(() => true, "ImprvDetArea"),
      };
    })());
  }
  details.forEach((d, j) => {
    const code = d.ImprvDetTypeCode.Code;
    const m = SPACE[code];
    if (!m) {
      if (!d.IsMainArea && !{ ASP: 1, CON: 1 }[code]) unmappedDetail.add(`${code}|${d.ImprvDetTypeCode.Description}`);
      return;
    }
    let name;
    let index;
    if (parent) {
      child += 1;
      name = `${parent}_${child}`;
      index = `${topIndex}.${child}`;
    } else {
      topIndex += 1;
      name = `layout_${topIndex}`;
      index = String(topIndex);
    }
    const area = num(d.ImprvDetArea);
    layout(name, {
      space_type: m[0],
      space_type_index: index,
      size_square_feet: area && area > 1 ? area : null,
      is_finished: m[1],
      is_exterior: m[2],
      floor_level: LIVING[code] || null,
      built_year: d.YearBuilt > 0 ? d.YearBuilt : null,
      livable_area_sq_ft: m[0] === "Living Area" && area > 1 ? Math.round(area) : null,
    }, {
      space_type: [DP(j, "ImprvDetTypeCode", "Code")],
      is_finished: [DP(j, "ImprvDetTypeCode", "Code")],
      is_exterior: [DP(j, "ImprvDetTypeCode", "Code")],
      floor_level: [DP(j, "ImprvDetTypeCode", "Code")],
      size_square_feet: [DP(j, "ImprvDetArea")],
      built_year: [DP(j, "YearBuilt")],
      livable_area_sq_ft: [DP(j, "ImprvDetArea"), DP(j, "ImprvDetTypeCode", "Code")],
    });
    if (parent) rel("layout_has_layout", parent, name);
  });
});
if (unmappedDetail.size) warn(`improvement detail codes without a layout space type: ${[...unmappedDetail].join(", ")}`);

if (improved) {
  const mainDetails = mainImp ? mainImp.Details || [] : [];
  const area = (codes) =>
    mainDetails.filter((d) => codes.includes(d.ImprvDetTypeCode.Code) && isResidentialMethod(d))
      .reduce((s, d) => s + (num(d.ImprvDetArea) || 0), 0);
  const base1 = area(["LA"]);
  const upper = area(["LA2", "LA3"]);
  const s = { ...base(cur.source_http_request) };
  [
    "architectural_style_type", "attachment_type", "exterior_wall_material_primary",
    "exterior_wall_material_secondary", "exterior_wall_condition", "exterior_wall_insulation_type",
    "flooring_material_primary", "flooring_material_secondary", "subfloor_material", "flooring_condition",
    "interior_wall_structure_material", "interior_wall_surface_material_primary",
    "interior_wall_surface_material_secondary", "interior_wall_finish_primary",
    "interior_wall_finish_secondary", "interior_wall_condition", "roof_covering_material",
    "roof_underlayment_type", "roof_structure_material", "roof_design_type", "roof_condition",
    "roof_age_years", "gutters_material", "gutters_condition", "roof_material_type", "foundation_type",
    "foundation_material", "foundation_waterproofing", "foundation_condition", "ceiling_structure_material",
    "ceiling_surface_material", "ceiling_insulation_type", "ceiling_height_average", "ceiling_condition",
    "exterior_door_material", "interior_door_material", "window_frame_material", "window_glazing_type",
    "window_operation_type", "window_screen_material", "primary_framing_material",
    "secondary_framing_material", "structural_damage_indicators",
  ].forEach((k) => (s[k] = null));
  s.number_of_buildings = buildingNo || null;
  const stories = mainImp ? num(mainImp.Stories) : null;
  s.number_of_stories = stories && stories > 0 ? stories : null;
  s.finished_base_area = base1 > 0 ? Math.round(base1) : null;
  s.finished_upper_story_area = upper > 0 ? Math.round(upper) : null;
  write("structure", s);
  const areaPaths = (codes) => mainDetailPaths((d) => codes.includes(d.ImprvDetTypeCode.Code) && isResidentialMethod(d), "ImprvDetArea");
  recordMapped("structure", s, {
    // a building is an improvement with a main area
    number_of_buildings: improvements.flatMap((imp, i) => (imp.Details || []).map((d, j) => (d.IsMainArea ? P("Improvements", i, "Details", j, "IsMainArea") : null)).filter(Boolean)),
    number_of_stories: mainImp ? [P("Improvements", mainAt, "Stories")] : [],
    finished_base_area: areaPaths(["LA"]),
    finished_upper_story_area: areaPaths(["LA2", "LA3"]),
  });
  rel("property_has_structure", "property", "structure"); // not auto-linked by the CLI
}

// ---------- parties ----------
const COMPANY = /\b(L ?L ?C|INC|INCORPORATED|CORP|CORPORATION|CO|COMPANY|L ?P|LTD|LLP|PLLC|TRUST|TRUSTEES?|TR|ESTATE|EST|BANK|ASSN|ASSOCIATION|ASSOC|CHURCH|IGLESIA|IGLECIA|MINISTRIES|MINISTRY|CITY|COUNTY|STATE|ISD|DISTRICT|AUTHORITY|HOMES|PROPERTIES|PROPERTY|INVESTMENTS?|HOLDINGS?|PARTNERS|PARTNERSHIP|VENTURES?|GROUP|FOUNDATION|SOCIETY|UNIVERSITY|COLLEGE|SCHOOL|HOSPITAL|FUND|LIVING|SERVICES|ENTERPRISES|DEVELOPMENT|BUILDERS|REALTY|MANAGEMENT|CAPITAL|FEDERAL|NATIONAL|USA|HOA|OWNERS|BLT|BOTTLING|BEVERAGES|JV|PC|PTSHP|LLLP|LLLC|FSB|TRST|TRSTE|MGMT|SVCS|CTR|INTL|CHRCH)\b/;
// Conversion-run change: JV, PC, PTSHP, LLLP, LLLC, FSB, TRST, TRSTE, MGMT, SVCS, CTR, INTL and
// CHRCH added (whole words; see CHANGES.md). Not added: PA, LC (initials in captured person
// names), NA, DEV (name parts), DBA (a person doing business as), ETAL (stripped as a suffix).
const SUFFIX = { JR: "Jr.", SR: "Sr.", II: "II", III: "III", IV: "IV" };
const NAME_RE = /^[A-Z][a-z]*([ \-',.][A-Za-z][a-z]*)*$/;
// Conversion-run change: the lexicon pattern of person.middle_name.
const MIDDLE_RE = /^[A-Z][a-zA-Z\s\-',.]*$/;

// Conversion-run change: a party's name text before it is split into name tokens. Removes
// control characters, parenthetical notes ("(MINOR)", "(DECD)", "(NEE GUTIERREZ)", "(EDDIE)")
// and an unclosed "(" with everything after it in this party, then collapses spaces.
// Used for person parsing only; a party kept as a company keeps its text unchanged.
function personText(part) {
  let t = String(part).replace(/[\u0000-\u001f\u007f-\u009f]/g, " ");
  let prev;
  do { prev = t; t = t.replace(/\([^()]*\)/g, " "); } while (t !== prev);
  t = t.replace(/\(.*$/, " ").replace(/\)/g, " ");
  return t.replace(/\s+/g, " ").trim();
}

// explicitLast: the surname printed before a comma ("SMITH, J ROBERT"); tokens are then the
// given names only. Returns the person plus rawLast, the surname token it chose.
function personFrom(tokens, sharedLast, explicitLast) {
  let suffix = null;
  tokens = tokens.filter((t) => {
    if (SUFFIX[t] && !suffix) { suffix = SUFFIX[t]; return false; }
    return true;
  });
  const initial = (t) => /^[A-Z]\.?$/.test(t || "");
  let last, given;
  if (sharedLast) { last = sharedLast; given = tokens; }
  else if (explicitLast) { last = explicitLast; given = tokens; }
  // "FIRST M LAST" (some deed rows) vs BCAD's usual "LAST FIRST M"
  else if (tokens.length === 3 && initial(tokens[1]) && !initial(tokens[2])) { last = tokens[2]; given = tokens.slice(0, 2); }
  else { last = tokens[0]; given = tokens.slice(1); }
  if (!last || !given.length) return null;
  // Conversion-run change: ownership designations printed after a name ("L/E" life estate,
  // "C/S", ...) are not name parts; keep them out of middle_name (the lexicon pattern rejects "/").
  given = [given[0], ...given.slice(1).filter((t) => !t.includes("/"))];
  const p = {
    first_name: titleWord(given[0]),
    last_name: last.split(" ").map(titleWord).join(" "),
    middle_name: given.length > 1 ? given.slice(1).map(titleWord).join(" ") : null,
    suffix_name: suffix,
  };
  const rawLast = last;
  if (!NAME_RE.test(p.first_name) || !NAME_RE.test(p.last_name)) return null;
  // Conversion-run change: a middle name that is empty or still fails the lexicon pattern is
  // left out (null); the person is kept.
  if (p.middle_name !== null && !MIDDLE_RE.test(p.middle_name)) {
    warn(`middle name left out (fails the lexicon pattern): ${JSON.stringify(p.middle_name)}`);
    p.middle_name = null;
  }
  return { person: p, rawLast };
}

// "LAST, FIRST M & FIRST2 M2", "LAST FIRST M & LAST2 FIRST2 M2", "NAME &" (truncated)
function parseParties(raw) {
  let s = clean(raw);
  if (!s) return [];
  s = s.replace(/\s+(ET\s?AL|ET\s?UX|ET\s?VIR)\b\.?/g, "").replace(/[&\-,]\s*$/, "").trim();
  if (!s) return [];
  if (COMPANY.test(s) || /\d/.test(s)) return [{ kind: "company", name: s }];
  const parts = s.split(/\s*&\s*/).filter(Boolean);
  const out = [];
  let firstLast = null;
  parts.forEach((part, idx) => {
    let tokens;
    let shared = null;
    let explicitLast = null;
    const text = personText(part);
    // A party that is only a note ("SMITH JOHN & (DECD)") has no name left after cleanup.
    if (!text) { warn(`party with no name after cleanup, skipped: ${part}`); return; }
    if (text.includes(",")) {
      const [l, g] = text.split(/\s*,\s*/, 2);
      explicitLast = l;
      tokens = (g || "").split(" ").filter(Boolean);
    } else {
      tokens = text.split(" ").filter(Boolean);
      // after "&": 1-2 tokens are given names sharing the first party's surname
      // unless the part's first token carries the surname itself ("SMITH-JONES MARY")
      if (idx > 0 && firstLast && tokens.length <= 2 && !tokens[0].split("-").includes(firstLast)) shared = firstLast;
    }
    const r = personFrom(tokens, shared, explicitLast);
    if (r) {
      // the surname personFrom chose ("LEE Q SMITH" -> SMITH), shared by later given-name-only parties
      if (idx === 0) firstLast = r.rawLast;
      out.push({ kind: "person", ...r.person });
    } else {
      out.push({ kind: "company", name: part });
      warn(`name not parsable as a person, kept as company: ${part}`);
    }
  });
  return out;
}

const partyFiles = {};
let personN = 0;
let companyN = 0;
// from: the page paths the party's name was read from (mapped work); a party read twice is mapped from both
function partyFile(party, req, from = []) {
  const f = partyFileOnce(party, req);
  const nameFields = party.kind === "person" ? ["first_name", "last_name", "middle_name", "suffix_name"] : ["name"];
  recordMapped(f.name, partyObjects[f.name], Object.fromEntries(nameFields.map((k) => [k, from])));
  return f;
}
const partyObjects = {};
function partyFileOnce(party, req) {
  const key = party.kind === "person"
    ? `p|${party.first_name}|${party.middle_name || ""}|${party.last_name}|${party.suffix_name || ""}`
    : `c|${party.name}`;
  if (partyFiles[key]) return partyFiles[key];
  let name;
  if (party.kind === "person") {
    name = `person_${++personN}`;
    write(name, partyObjects[name] = {
      ...base(req),
      birth_date: null,
      first_name: party.first_name,
      last_name: party.last_name,
      middle_name: party.middle_name,
      prefix_name: null,
      suffix_name: party.suffix_name,
      us_citizenship_status: null,
      veteran_status: null,
    });
  } else {
    name = `company_${++companyN}`;
    write(name, partyObjects[name] = { ...base(req), name: party.name, sunbiz_document_number: null });
  }
  partyFiles[key] = { name, kind: party.kind };
  return partyFiles[key];
}

// Current owner of record (skipped when BCAD marks the owner confidential, Tax Code 25.025).
const O = D.Owner || {};
const confidential = O.ConfidentialFlag === "T" || O.WebSuppression === "Y";
if (!confidential && clean(O.FullName)) {
  let names = clean(O.FullName);
  let namesFrom = [P("Owner", "FullName")];
  const lines = [O.AddressLine1, O.AddressLine2, O.AddressLine3].map(clean);
  // BCAD continues a joint owner name on AddressLine1 when FullName ends with "&".
  if (/&$/.test(names) && lines[0] && !/\d/.test(lines[0])) {
    names = `${names} ${lines[0]}`;
    lines[0] = null;
    namesFrom = [P("Owner", "FullName"), P("Owner", "AddressLine1")];
  }
  const ownerFrom = [];
  const owners = Array.isArray(D.UdiOwners) && D.UdiOwners.length
    ? D.UdiOwners.flatMap((u, i) => parseParties(u.FullName || u.OwnerName).map((p) => { ownerFrom.push([P("UdiOwners", i, u.FullName ? "FullName" : "OwnerName")]); return p; }))
    : parseParties(names).map((p) => { ownerFrom.push(namesFrom); return p; });
  // Lexicon #238: the mailing address is a normalized_address: the street line (AddressLine1..3; of several lines, such
  // as a care-of line and a street, the one line that the shared rules split) with AddressCity, AddressState and
  // AddressZip. When no line splits into street parts (a PO box, a foreign or unreadable line) the address keeps the
  // parts the source states on their own (city, state, ZIP) with no street parts, so the owner stays linked
  // (mailing_address_street_not_split_<reason> in the warnings). Nothing is invented.
  const streetLines = ["AddressLine1", "AddressLine2", "AddressLine3"].map((k, i) => ({ k, text: lines[i] })).filter((l) => l.text);
  const streetKeys = streetLines.map((l) => l.k);
  const country = clean(O.CountryCode);
  let mailing = null;
  let mailingKeys = streetKeys;
  let why = null;
  if (streetLines.length || clean(O.AddressCity)) { // else the owner has no mailing address at all
    const parts = { city: clean(O.AddressCity), state: clean(O.AddressState), zip: clean(O.AddressZip), zip4: clean(O.AddressZip4) };
    const foreign = !!(country && country !== "US");
    if (foreign) why = "NOT_US_STATE";
    else {
      const tried = (streetLines.length ? streetLines : [{ k: null, text: null }])
        .map((l) => ({ l, m: mailingNormalized({ street: l.text, ...parts }) }));
      const ok = tried.filter((t) => t.m.fields);
      if (ok.length === 1) { mailing = { ...base(cur.source_http_request), ...ok[0].m.fields }; mailingKeys = ok[0].l.k ? [ok[0].l.k] : []; }
      else why = ok.length > 1 ? "SEVERAL_LINES" : tried[0].m.why;
    }
    if (!mailing) {
      const f = mailingPartial(parts, foreign);
      if (f) { mailing = { ...base(cur.source_http_request), ...f }; mailingKeys = []; }
    }
  }
  if (why) warn(`mailing_address_street_not_split_${why}`);
  if (why && !mailing) warn(`mailing_address_not_written_${why}`);
  // The owner's only County-group edge here is its mailing address (person|company_has_property
  // is not expressible in scripts mode), so an owner without one is not written: a file no
  // relationship reaches fails validation. Owners that are also deed grantees are written there.
  const ownerFiles = mailing ? owners.map((p, i) => partyFile(p, cur.source_http_request, ownerFrom[i])) : [];
  if (!mailing && owners.length) warn(`owner_not_written_no_mailing_address ${owners.length}`);
  if (ownerFiles.length) {
    write("mailing_address", mailing);
    const street = mailingKeys.map((k) => P("Owner", k));
    recordMapped("mailing_address", mailing, {
      street_number: street, street_pre_directional_text: street, street_name: street, street_suffix_type: street,
      street_post_directional_text: street, unit_identifier: street,
      city_name: [P("Owner", "AddressCity")],
      state_code: [P("Owner", "AddressState")],
      postal_code: [P("Owner", "AddressZip")],
      plus_four_postal_code: [P("Owner", clean(O.AddressZip4) ? "AddressZip4" : "AddressZip")],
    });
    ownerFiles.forEach((f) => rel(`${f.kind}_has_mailing_address`, f.name, "mailing_address"));
  }
}

// ---------- sales history from BCAD deed history ----------
const DEED_TYPE = {
  WD: "Warranty Deed", GWD: "Warranty Deed", SWD: "Special Warranty Deed", QC: "Quitclaim Deed",
  QCD: "Quitclaim Deed", STD: "Trustee's Deed", TD: "Trustee's Deed", TRD: "Trustee's Deed",
  SHD: "Sheriff's Deed", CD: "Correction Deed", GD: "Gift Deed", TOD: "Transfer on Death Deed",
  DIL: "Deed in Lieu of Foreclosure", EXD: "Personal Representative Deed",
};
const SALE_TYPE = {
  STD: "TrusteeNonJudicialForeclosureSale", TD: "TrusteeNonJudicialForeclosureSale",
  TRD: "TrusteeNonJudicialForeclosureSale", SHD: "TrusteeJudicialForeclosureSale", EXD: "ProbateSale",
};
const deedsCap = input.deeds;
const deeds = (deedsCap && Array.isArray(deedsCap.response) ? deedsCap.response : [])
  .slice()
  .sort((a, b) => (b.seq_num || 0) - (a.seq_num || 0)); // seq_num 0 is the most recent
const unmappedDeed = new Set();
deeds.forEach((d, i) => {
  const n = i + 1;
  const DD = (k) => ["deeds", "response", deedsCap.response.indexOf(d), k]; // the row's place on the page
  const code = clean(d.deed_type_cd) || "";
  const req = deedsCap.source_http_request;
  const sh = { ...base(req), ownership_transfer_date: isoDate(d.deed_dt) };
  if (SALE_TYPE[code]) sh.sale_type = SALE_TYPE[code];
  write(`sales_history_${n}`, sh);
  const deed = { ...base(req) };
  if (DEED_TYPE[code]) deed.deed_type = DEED_TYPE[code];
  else if (code) unmappedDeed.add(`${code}|${clean(d.deed_type_desc)}`);
  const book = clean(d.deed_book_id);
  const page = clean(d.deed_book_page);
  const inst = clean(d.deed_num);
  if (book) deed.book = book;
  if (page) deed.page = page;
  if (inst && inst !== "0") deed.instrument_number = inst;
  write(`deed_${n}`, deed);
  recordMapped(`sales_history_${n}`, sh, { ownership_transfer_date: [DD("deed_dt")], sale_type: [DD("deed_type_cd")] });
  recordMapped(`deed_${n}`, deed, { deed_type: [DD("deed_type_cd")], book: [DD("deed_book_id")], page: [DD("deed_book_page")], instrument_number: [DD("deed_num")] });
  rel("sales_history_has_deed", `sales_history_${n}`, `deed_${n}`);
  parseParties(d.grantee).forEach((p) => {
    const f = partyFile(p, req, [DD("grantee")]);
    rel(`sales_history_has_${f.kind}`, `sales_history_${n}`, f.name);
  });
});
if (unmappedDeed.size) warn(`deed type codes without a lexicon deed_type: ${[...unmappedDeed].join(", ")}`);

// ---------- tax per year (2021-2026) ----------
function jurisdictionType(name) {
  const n = (name || "").toUpperCase();
  if (n === "BEXAR COUNTY" || /^BEXAR CO RD/.test(n)) return "County";
  if (/^(CITY|TOWN|VILLAGE) OF\b/.test(n)) return "Municipal";
  if (/\bISD\b/.test(n)) return "Independent School District";
  if (/COLLEGE/.test(n)) return "Community College District";
  if (/UNIVERSITY HEALTH|HOSPITAL/.test(n)) return "Hospital District";
  if (/RIVER AUTH|WATER|WCID/.test(n)) return "Water District";
  if (/EMERG(ENCY)? DIST|\bESD\b/.test(n)) return "Fire District";
  if (/\bMUD\b|UTILITY/.test(n)) return "Utility District";
  if (/TIF|TIRZ|IMPROVEMENT DISTRICT|\bPID\b/.test(n)) return "Improvement District";
  warn(`unmapped taxing entity type: ${name}`);
  return null;
}
const EXEMPTION_TYPE = { HS: "Homestead", OV65: "Senior", OV65S: "Senior", DP: "Wid/Vet/Dis", DPS: "Wid/Vet/Dis" };
// Tax Office levy pages use their own codes for the same exemptions. CAP (homestead cap) and
// NCAP (non-homestead cap) are value limits, not exemptions, and are left out.
// VTX and DRH are read from side-by-side years (BCAD DVHS <-> VTX, DP <-> DRH on the same
// account and year, 2026-11-26 parity set); DEF is a tax deferral.
const TAX_OFFICE_TYPE = { HOM: "Homestead", O65: "Senior", DIS: "Wid/Vet/Dis", DP: "Wid/Vet/Dis", VET: "Wid/Vet/Dis",
  VTX: "Wid/Vet/Dis", DRH: "Wid/Vet/Dis" };
const TAX_OFFICE_NOT_EXEMPTION = new Set(["CAP", "NCAP", "DEF"]);
const exemptionType = (c) => EXEMPTION_TYPE[c] || TAX_OFFICE_TYPE[c] || (/^DV/.test(c) ? "Wid/Vet/Dis" : null);
const juris = {};
let jurisN = 0;
const unmappedExempt = new Set();
// Tax Office levy page (attached before transform by attach_taxoffice.py, when that track has
// it): per year the Exemptions cell lists the exemption codes the Tax Office applied.
// Conversion-run change (2026-11-27, approved): taxoffice_levy may instead carry
// {source_http_request, page_sha256, levy_text}, where levy_text is the page already stripped and
// sliced exactly as below (extracted on the laptop from every READY page; the raw pages are 11 GB).
// It is used in place of the stripped page; the slice and everything after it are unchanged, and
// re-slicing an already sliced text yields the same text.
function taxOfficeCodes() {
  const lv = input.taxoffice_levy;
  let t;
  if (lv && typeof lv.levy_text === "string") t = lv.levy_text;
  else {
    const page = lv && lv.response;
    if (typeof page !== "string") return {};
    t = page.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, "");
    t = t.replace(/<[^>]+>/g, "|").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").replace(/\|[\s|]*\|/g, "|");
  }
  const a = t.search(/\|\s*Year\s*\|\s*Market Value\s*\|/);
  const b = t.search(/\|\s*Roll Year\s*\|/);
  const block = t.slice(a < 0 ? 0 : a, b < 0 ? undefined : b);
  const out = {};
  const re = /\|\s*(\d{4})\s*\|\s*(\$[\d,.]+)\s*\|(?:\s*([^|$]*?)\s*\|)?\s*(\$[\d,.]+)\s*\|/g;
  let m;
  while ((m = re.exec(block))) {
    out[Number(m[1])] = (m[3] || "").split(/[\s,/]+/).map((c) => c.trim()).filter((c) => c && !TAX_OFFICE_NOT_EXEMPTION.has(c));
  }
  return out;
}
const TAX_OFFICE = taxOfficeCodes();
const rollHistory = {};
(D.RollHistory || []).forEach((h) => { rollHistory[h.Year] = h; });
let lightYearsWithoutCodes = 0;

// One view per tax year. full: that year's detail (Values, TaxingJurisdictions, Exemptions).
// light: values from the current detail's RollHistory (not its TaxableValue, a sum over all
// units), per-unit rows (taxable value, rate, freeze) from property-taxing-jurisdiction-and-rate,
// exemption codes from the Tax Office levy page for that year if attached, otherwise none.
function yearView(y) {
  const d = input[`detail_${y}`];
  if (d) {
    const r = d.response;
    const v = r.Values || {};
    if (v.Year !== y || v.Market == null) { warn(`detail_${y} carries no roll values`); return null; }
    return {
      req: d.source_http_request, market: num(v.Market), assessed: num(v.AssessedValue),
      land: (num(v.LandHstdValue) || 0) + (num(v.LandNonHstdValue) || 0),
      building: (num(v.ImprvHstdValue) || 0) + (num(v.ImprvNonHstdValue) || 0),
      capLoss: num(v.HsCapLoss), ag: num(v.AgMarket) > 0 ? num(v.AgUseValue) : undefined,
      rows: (r.TaxingJurisdictions || {}).Details || [],
      codes: [...new Set((r.Exemptions || []).map((e) => clean(e.ExemptionTypeCode)).filter(Boolean))],
      // where each value sits on the page (mapped work)
      src: (() => {
        const V = (k) => [`detail_${y}`, "response", "Values", k];
        return {
          market: [V("Market")], assessed: [V("AssessedValue")], land: [V("LandHstdValue"), V("LandNonHstdValue")],
          building: [V("ImprvHstdValue"), V("ImprvNonHstdValue")], capLoss: [V("HsCapLoss")], ag: [V("AgMarket"), V("AgUseValue")],
          rows: [`detail_${y}`, "response", "TaxingJurisdictions", "Details"],
          codes: (r.Exemptions || []).map((e, i) => (clean(e.ExemptionTypeCode) ? [`detail_${y}`, "response", "Exemptions", i, "ExemptionTypeCode"] : null)).filter(Boolean),
        };
      })(),
    };
  }
  const l = input[`rate_${y}`];
  const h = rollHistory[y];
  if (!l || !Array.isArray(l.response)) return null;
  if (!h || h.MarketValue == null) { warn(`rate_${y} without a RollHistory entry for ${y}`); return null; }
  const codes = TAX_OFFICE[y];
  if (!codes) lightYearsWithoutCodes += 1;
  return {
    req: l.source_http_request, market: num(h.MarketValue), assessed: num(h.AssessedValue),
    land: num(h.LandValue) || 0, building: num(h.ImprovementValue) || 0,
    capLoss: num(h.HomesteadCap), ag: num(h.AgUseValue) > 0 ? num(h.AgUseValue) : undefined,
    rows: l.response, codes: codes || [],
    src: (() => {
      const H = (k) => P("RollHistory", (D.RollHistory || []).indexOf(h), k);
      const lv = input.taxoffice_levy;
      return {
        market: [H("MarketValue")], assessed: [H("AssessedValue")], land: [H("LandValue")], building: [H("ImprovementValue")],
        capLoss: [H("HomesteadCap")], ag: [H("AgUseValue")], rows: [`rate_${y}`, "response"],
        codes: codes && codes.length ? [["taxoffice_levy", lv && typeof lv.levy_text === "string" ? "levy_text" : "response"]] : [],
      };
    })(),
  };
}

TAX_YEARS.forEach((y) => {
  const view = yearView(y);
  if (!view) return;
  const cap = { source_http_request: view.req };
  const rows = view.rows.filter((t) => num(t.tax_rate) > 0);
  let yearly = 0;
  const lines = rows.map((t) => {
    const raw = round2((num(t.taxable_val) || 0) * num(t.tax_rate) / 100);
    // cap only when the ceiling is a number; a blank or non-numeric ceiling leaves the levy uncapped
    const ceiling = t.use_freeze === "T" ? num(t.freeze_ceiling) : null;
    const frozen = ceiling != null ? Math.min(raw, ceiling) : raw;
    yearly += frozen;
    return { t, type: jurisdictionType(t.entity_file_as_name) };
  });
  const one = (pred) => {
    const m = lines.filter(pred);
    return m.length === 1 ? num(m[0].t.taxable_val) : undefined;
  };
  const county = lines.find((l) => clean(l.t.entity_file_as_name) === "BEXAR COUNTY");
  const tax = {
    ...base(cap.source_http_request),
    tax_year: y,
    period_start_date: `${y}-01-01`,
    period_end_date: `${y}-12-31`,
    property_market_value_amount: view.market,
    property_assessed_value_amount: view.assessed,
    property_land_amount: view.land,
    property_building_amount: view.building,
    monthly_tax_amount: null,
    yearly_tax_amount: rows.length ? round2(yearly) : null,
    millage_rate: rows.length ? Math.round(rows.reduce((s, t) => s + num(t.tax_rate) * 10, 0) * 1e6) / 1e6 : null,
  };
  if (view.capLoss != null) tax.homestead_cap_loss_amount = view.capLoss;
  if (view.ag !== undefined) tax.agricultural_valuation_amount = view.ag;
  if (county) {
    tax.property_taxable_value_amount = num(county.t.taxable_val);
    tax.county_taxable_value_amount = num(county.t.taxable_val);
    tax.property_exemption_amount = Math.max(0, (num(county.t.assessed_val) || 0) - (num(county.t.taxable_val) || 0));
  }
  const add = (k, val) => { if (val !== undefined && val !== null) tax[k] = val; };
  add("city_taxable_value_amount", one((l) => l.type === "Municipal"));
  add("school_taxable_value_amount", one((l) => l.type === "Independent School District"));
  add("college_taxable_value_amount", one((l) => l.type === "Community College District"));
  add("hospital_taxable_value_amount", one((l) => l.type === "Hospital District"));
  write(`tax_${y}`, tax);
  const R = (t, k) => [...view.src.rows, view.rows.indexOf(t), k]; // a taxing-unit row's value
  const oneRow = (type) => { const m = lines.filter((l) => l.type === type); return m.length === 1 ? [R(m[0].t, "taxable_val"), R(m[0].t, "entity_file_as_name")] : []; };
  recordMapped(`tax_${y}`, tax, {
    property_market_value_amount: view.src.market, property_assessed_value_amount: view.src.assessed,
    property_land_amount: view.src.land, property_building_amount: view.src.building,
    homestead_cap_loss_amount: view.src.capLoss, agricultural_valuation_amount: view.src.ag,
    yearly_tax_amount: rows.flatMap((t) => [R(t, "taxable_val"), R(t, "tax_rate"), ...(t.use_freeze === "T" ? [R(t, "use_freeze"), R(t, "freeze_ceiling")] : [])]),
    millage_rate: rows.map((t) => R(t, "tax_rate")),
    property_taxable_value_amount: county ? [R(county.t, "taxable_val")] : [],
    county_taxable_value_amount: county ? [R(county.t, "taxable_val")] : [],
    property_exemption_amount: county ? [R(county.t, "assessed_val"), R(county.t, "taxable_val")] : [],
    city_taxable_value_amount: oneRow("Municipal"),
    school_taxable_value_amount: oneRow("Independent School District"),
    college_taxable_value_amount: oneRow("Community College District"),
    hospital_taxable_value_amount: oneRow("Hospital District"),
  });

  const codes = view.codes;
  codes.filter((c) => !exemptionType(c)).forEach((c) => unmappedExempt.add(c));
  const mapped = [...new Set(codes.map(exemptionType).filter(Boolean))];
  // A taxing unit repeats once per owner on undivided-interest accounts (same unit, other owner_id): one exemption
  // line per owner then, named by the owner, so none overwrites another.
  const perUnit = {};
  lines.forEach(({ t }) => { const k = clean(t.entity_cd); perUnit[k] = (perUnit[k] || 0) + 1; });
  lines.forEach(({ t, type }) => {
    const cd = clean(t.entity_cd);
    if (!juris[cd]) {
      juris[cd] = `tax_jurisdiction_${++jurisN}`;
      const j = { ...base(cap.source_http_request), jurisdiction_name: clean(t.entity_file_as_name), jurisdiction_type: type };
      write(juris[cd], j);
      recordMapped(juris[cd], j, { jurisdiction_name: [R(t, "entity_file_as_name")], jurisdiction_type: [R(t, "entity_file_as_name")] });
    }
    rel("tax_has_tax_jurisdiction", `tax_${y}`, juris[cd]);
    const exempt = Math.max(0, (num(t.assessed_val) || 0) - (num(t.taxable_val) || 0));
    const owner = perUnit[cd] > 1 ? `_owner_${clean(t.owner_id)}` : "";
    const line = `tax_exemption_${y}_${cd.replace(/[^A-Za-z0-9]/g, "_")}${owner}`.toLowerCase(); // output names must be snake_case
    if (exemptionNames.has(line)) throw new Error(`two tax exemption lines named ${line} (taxing unit ${cd}, ${y})`);
    exemptionNames.add(line);
    const ex = {
      ...base(cap.source_http_request),
      tax_year: y,
      tax_rate: num(t.tax_rate),
      taxable_value_amount: num(t.taxable_val),
      exemption_value: exempt,
      exemption_type: exempt > 0 && mapped.length === 1 ? mapped[0] : null,
    };
    write(line, ex);
    recordMapped(line, ex, {
      tax_rate: [R(t, "tax_rate")], taxable_value_amount: [R(t, "taxable_val")],
      exemption_value: [R(t, "assessed_val"), R(t, "taxable_val")],
      exemption_type: [...view.src.codes, R(t, "assessed_val"), R(t, "taxable_val")],
    });
    rel("tax_jurisdiction_has_tax_exemption", juris[cd], line);
  });
});
if (lightYearsWithoutCodes) warn(`light tax years without exemption codes (no Tax Office levy row): ${lightYearsWithoutCodes}`);
if (unmappedExempt.size) warn(`exemption codes without a lexicon exemption_type: ${[...unmappedExempt].join(", ")}`);

if (warnings.length) console.error(`[bexar-bcad ${account}] ${warnings.join(" | ")}`);
