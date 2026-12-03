/**
 * Exact situs-address resolver for unincorporated Clark (CLARKCO) permits.
 * Candidate links only (method "exact-situs-address"), never official identity.
 *
 * Permit address (Accela grid/detail, e.g. "8175 ARVILLE ST 262 LAS VEGAS, NV 89139") is
 * normalized and compared with the open GIS parcel situs (STRNO, STRFRAC, STRDIR, STRNAME,
 * STRTYPE, STRUNIT, STRCITY). A link is made only when exactly one parcel has the same house
 * number, fraction, direction, street name, street type and unit, within the GIS situs-city
 * (township) codes that the permit's postal city covers. The GIS ZIPCODE is the owner's mailing
 * ZIP (not situs), so ZIP is not used for matching. No fuzzy matching:
 * abbreviations are mapped to USPS forms on both sides, whitespace and punctuation collapsed.
 */
export const RESOLVER_VERSION = "clark-situs-exact-v2";
export const METHOD = "exact-situs-address";

const TYPES = { AVENUE: "AVE", AV: "AVE", STREET: "ST", DRIVE: "DR", ROAD: "RD", LANE: "LN", BOULEVARD: "BLVD", COURT: "CT", CIRCLE: "CIR", PLACE: "PL", WAY: "WAY", PARKWAY: "PKWY", HIGHWAY: "HWY", TERRACE: "TER", TRAIL: "TRL", LOOP: "LOOP", PATH: "PATH", PLAZA: "PLZ", POINT: "PT", RIDGE: "RDG", ROW: "ROW", RUN: "RUN", SQUARE: "SQ", VIEW: "VW", WALK: "WALK", CROSSING: "XING", COVE: "CV", CANYON: "CYN", CREST: "CRST", HEIGHTS: "HTS", HILL: "HL", PASS: "PASS", PIKE: "PIKE", ALLEY: "ALY", EXPRESSWAY: "EXPY", FREEWAY: "FWY", CENTER: "CTR", JUNCTION: "JCT", MOUNTAIN: "MTN", RANCH: "RNCH", BEND: "BND", BLUFF: "BLF", BROOK: "BRK", BYPASS: "BYP", CRESCENT: "CRES", CREEK: "CRK", FORK: "FRK", GATE: "GATE", ANNEX: "ANX" };
const TYPE_SET = new Set([...Object.values(TYPES), "ALLY", "HGTS", "PARK", "TRL", "TER", "MALL", "SPUR", "OVAL", "GRN", "GLN", "VIS", "LNDG", "MEWS", "WYND", "CLB", "CMNS", "DL", "ST", "AVE"]);
const DIRS = { NORTH: "N", SOUTH: "S", EAST: "E", WEST: "W", NORTHEAST: "NE", NORTHWEST: "NW", SOUTHEAST: "SE", SOUTHWEST: "SW" };
const DIR_SET = new Set(Object.values(DIRS));
const UNIT_PREFIX = /^(#|APT|APARTMENT|UNIT|STE|SUITE|SPC|SPACE|BLDG|BUILDING|LOT|NO|TRLR)\.?\s*/;

const clean = (s) => String(s ?? "").toUpperCase().replace(/[.,]/g, " ").replace(/\s+/g, " ").trim();
const normType = (t) => TYPES[t] ?? t;
const normDir = (d) => DIRS[d] ?? d;
export const normUnit = (u) => clean(u).replace(UNIT_PREFIX, "").replace(/^#\s*/, "").replace(/^0+(?=\w)/, "");

/** GIS situs row -> canonical key parts. */
export function gisKey(r) {
  if (!r.strno) return null;
  const street = [String(r.strno), r.frac, normDir(clean(r.dir)), clean(r.name), normType(clean(r.type))].filter(Boolean).join(" ");
  return { street, unit: normUnit(r.unit), zip: r.zip || "" };
}

/** Build the reference index: "street|zip" -> [{apn, unit}] */
export function buildIndex(rows) {
  const idx = new Map();
  for (const r of rows) {
    const k = gisKey(r);
    if (!k) continue;
    const key = k.street;
    if (!idx.has(key)) idx.set(key, []);
    idx.get(key).push({ apn: r.apn, unit: k.unit, code: r.city });
  }
  return idx;
}

/** Parse an Accela permit address. Returns {street, unit, zip} or {reason}. */
export function parsePermitAddress(raw) {
  const s = clean(raw);
  if (!s) return { reason: "no_address" };
  if (/\bP\s*O\s*BOX\b|\bPOBOX\b/.test(s)) return { reason: "po_box" };
  const m = s.match(/^(.*)\s(NV|NEVADA)\s(\d{5})(?:-?\d{0,4})?$/);
  if (!m) return { reason: "incomplete_no_zip" };
  const zip = m[3];
  const toks = m[1].split(" ");
  if (!/^\d+$/.test(toks[0])) return { reason: "incomplete_no_house_number" };
  if (Number(toks[0]) === 0) return { reason: "incomplete_no_house_number" };
  let i = 1;
  const parts = [String(Number(toks[0]))];
  if (toks[i] === "1/2") parts.push(toks[i++]);
  if (DIR_SET.has(normDir(toks[i])) && toks.length > i + 2) parts.push(normDir(toks[i++]));
  // street name runs until the LAST street-type token that is followed by unit/city only
  let typeAt = -1;
  for (let j = toks.length - 1; j > i; j -= 1) if (TYPE_SET.has(normType(toks[j]))) { typeAt = j; break; }
  if (typeAt < 0) return { reason: "incomplete_no_street_type" };
  const name = toks.slice(i, typeAt).join(" ");
  if (!name) return { reason: "incomplete_no_street_name" };
  parts.push(name, normType(toks[typeAt]));
  const rest = toks.slice(typeAt + 1); // [unit tokens] + city tokens
  return { street: parts.join(" "), rest, zip };
}

const CITIES = ["LAS VEGAS", "NORTH LAS VEGAS", "HENDERSON", "LAUGHLIN", "MOAPA", "OVERTON", "LOGANDALE", "INDIAN SPRINGS", "MESQUITE", "BUNKERVILLE", "BLUE DIAMOND", "SEARCHLIGHT", "GOODSPRINGS", "SANDY VALLEY", "CAL NEV ARI", "JEAN", "PRIMM", "MOUNT CHARLESTON", "MT CHARLESTON", "NELSON", "COYOTE SPRINGS", "BOULDER CITY", "NELLIS AFB", "ENTERPRISE", "PARADISE", "SPRING VALLEY", "SUNRISE MANOR", "WHITNEY", "WINCHESTER", "MOAPA VALLEY", "GLENDALE", "AMARGOSA VALLEY", "LV", "NLV"].sort((a, b) => b.length - a.length);

/** Resolve one permit address against the index. */
export function resolve(raw, idx) {
  const p = parsePermitAddress(raw);
  if (p.reason) return { linked: false, reason: p.reason };
  let rest = p.rest.join(" ");
  const city = CITIES.find((c) => rest === c || rest.endsWith(" " + c));
  if (city) rest = rest.slice(0, rest.length - city.length).trim();
  else if (rest) return { linked: false, reason: "incomplete_unparsed_city_or_unit", detail: rest };
  if (rest && !/^[#A-Z0-9-]+( [A-Z0-9-]+)?$/.test(rest)) return { linked: false, reason: "unit_ambiguous", detail: rest };
  const unit = normUnit(rest);
  const codes = CITY_CODES[city];
  if (!codes) return { linked: false, reason: "unmapped_city", detail: city };
  const cands = (idx.get(p.street) ?? []).filter((c) => codes.has(c.code));
  if (!cands.length) return { linked: false, reason: "no_match", key: `${p.street}|${city}` };
  const exact = cands.filter((c) => c.unit === unit);
  const apns = [...new Set(exact.map((c) => c.apn))];
  if (apns.length === 1) return { linked: true, apn: apns[0], method: METHOD, resolverVersion: RESOLVER_VERSION, key: `${p.street}|${unit}|${city}`, permitZip: p.zip };
  if (apns.length > 1) return { linked: false, reason: "multiple_parcels", candidates: apns.length };
  return { linked: false, reason: unit ? "unit_not_on_parcel_situs" : "unit_missing_parcels_have_units", candidates: new Set(cands.map((c) => c.apn)).size };
}

// Postal city printed by Accela -> GIS situs-city (township) codes it can contain.
const VALLEY = ["LV", "SPRV", "SUN", "PAR", "SUM", "WHI", "WIN", "CNTY", "ENT"];
const CITY_CODES = Object.fromEntries(Object.entries({
  "LAS VEGAS": VALLEY, LV: VALLEY, HENDERSON: ["HEND", "WHI", "PAR", "CNTY", "SUN", "WIN"], "NORTH LAS VEGAS": ["NLV", "SUN", "LV", "CNTY"], NLV: ["NLV", "SUN", "LV", "CNTY"],
  LAUGHLIN: ["LAUG", "CNTY"], MOAPA: ["MOAP", "MVLY", "CNTY"], "MOAPA VALLEY": ["MVLY", "MOAP", "CNTY"], OVERTON: ["MVLY", "CNTY"], LOGANDALE: ["MVLY", "CNTY"], GLENDALE: ["MVLY", "MOAP", "CNTY"],
  "INDIAN SPRINGS": ["ISPR", "CNTY"], SEARCHLIGHT: ["SRCH", "CNTY"], "CAL NEV ARI": ["SRCH", "CNTY"], NELSON: ["SRCH", "CNTY"], BUNKERVILLE: ["BUNK", "CNTY"],
  "MOUNT CHARLESTON": ["MC", "CNTY"], "MT CHARLESTON": ["MC", "CNTY"], "BOULDER CITY": ["BC", "CNTY"], MESQUITE: ["MES", "BUNK", "CNTY"],
  "BLUE DIAMOND": ["CNTY", "SPRV", "ENT"], GOODSPRINGS: ["CNTY"], "SANDY VALLEY": ["CNTY"], JEAN: ["CNTY"], PRIMM: ["CNTY"], "COYOTE SPRINGS": ["CNTY", "MVLY"],
  ENTERPRISE: VALLEY, PARADISE: VALLEY, "SPRING VALLEY": VALLEY, "SUNRISE MANOR": VALLEY, WHITNEY: VALLEY, WINCHESTER: VALLEY,
}).map(([k, v]) => [k, new Set(v)]));
