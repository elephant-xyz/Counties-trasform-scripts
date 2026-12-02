/**
 * Exact situs matching on house number + street name + street type.
 *
 * Used only where a source prints no parcel (or prints conflicting parcels)
 * and an address is the remaining target evidence. The match is exact on the
 * three components after canonicalizing the street type (LANE -> LN). A
 * trailing directional (NW, SW, ...) on either side is not one of the three
 * components and is ignored, but a key that then names more than one seed
 * parcel is ambiguous and never links.
 */

const STREET_TYPES = Object.freeze({
  ALLEY: "ALY", ALY: "ALY",
  AVENUE: "AVE", AVE: "AVE",
  BEND: "BND", BND: "BND",
  BLUFF: "BLF", BLF: "BLF",
  BOULEVARD: "BLVD", BLVD: "BLVD",
  CHASE: "CHSE", CHSE: "CHSE",
  CIRCLE: "CIR", CIR: "CIR",
  CLOSE: "CLSE", CLSE: "CLSE",
  COMMONS: "CMNS", CMNS: "CMNS",
  COURT: "CT", CT: "CT",
  COVE: "CV", CV: "CV",
  CROSSING: "XING", XING: "XING",
  DRIVE: "DR", DR: "DR",
  GLEN: "GLN", GLN: "GLN",
  HIGHWAY: "HWY", HWY: "HWY",
  LANDING: "LNDG", LNDG: "LNDG",
  LANE: "LN", LN: "LN",
  OVERLOOK: "OVRLK", OVRLK: "OVRLK",
  PARKWAY: "PKWY", PKWY: "PKWY",
  PASS: "PASS",
  PATH: "PATH",
  PLACE: "PL", PL: "PL",
  POINT: "PT", PT: "PT",
  POINTE: "PTE", PTE: "PTE",
  RIDGE: "RDG", RDG: "RDG",
  ROAD: "RD", RD: "RD",
  RUN: "RUN",
  SQUARE: "SQ", SQ: "SQ",
  STREET: "ST", ST: "ST",
  TERRACE: "TER", TER: "TER",
  TRACE: "TRCE", TRCE: "TRCE",
  TRAIL: "TRL", TRL: "TRL",
  VIEW: "VW", VW: "VW",
  WALK: "WALK",
  WAY: "WAY",
});
const DIRECTIONALS = new Set(["N", "S", "E", "W", "NE", "NW", "SE", "SW"]);

/**
 * Parse a one-line situs ("4087 HILLMONT LN SW") into components. Text after
 * a unit/lot marker, a comma or " - " is dropped before parsing.
 */
export function parseSitus(value) {
  const cleaned = String(value ?? "")
    .toUpperCase()
    .replace(/[.]/g, "")
    .split(/,|#|\s-\s|\s+-|\b(?:UNIT|APT|STE|SUITE|LOT|BLDG)\b/)[0]
    .replace(/\s+/g, " ")
    .replace(/[\s-]+$/, "")
    .trim();
  const tokens = cleaned.split(" ").filter(Boolean);
  if (tokens.length < 2 || !/^\d+[A-Z]?$/.test(tokens[0])) return null;
  const number = tokens.shift().replace(/^0+(?=\d)/, "");
  if (number === "0") return null;
  let directional = null;
  if (tokens.length > 1 && DIRECTIONALS.has(tokens.at(-1))) directional = tokens.pop();
  let type = null;
  if (tokens.length > 1 && STREET_TYPES[tokens.at(-1)]) type = STREET_TYPES[tokens.pop()];
  if (tokens.length === 0) return null;
  return { number, name: tokens.join(" "), type, directional };
}

/** Parse split address fields (house number, street name, street type). */
export function parseSitusParts({ number, name, type }) {
  const house = Number(number);
  if (!Number.isFinite(house) || house <= 0) return null;
  return parseSitus(`${house} ${name ?? ""} ${type ?? ""}`);
}

export function situsKey(parsed) {
  return parsed ? `${parsed.number}|${parsed.name}|${parsed.type ?? ""}` : null;
}

/** Index seed rows by situs key; values are the parcel ids sharing the key. */
export function buildSitusIndex(rows, { parcelOf, addressOf }) {
  const index = new Map();
  for (const row of rows) {
    const key = situsKey(parseSitus(addressOf(row)));
    if (!key) continue;
    const parcels = index.get(key) ?? new Set();
    parcels.add(parcelOf(row));
    index.set(key, parcels);
  }
  return index;
}

/**
 * Same house number and street name, and the same type when both print one.
 * Used to confirm that two printed addresses name the same place.
 */
export function sameSitus(left, right) {
  if (!left || !right) return false;
  if (left.number !== right.number || left.name !== right.name) return false;
  return !left.type || !right.type || left.type === right.type;
}
