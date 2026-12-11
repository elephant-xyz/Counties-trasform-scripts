// Splits an LA County Assessor situs street ("13244 1/2 E 4TH ST W, UNIT 12") into lexicon address fields.
// Returns null when the text cannot be split without changing it; the parcel then keeps only its original text.
import { readFileSync } from "node:fs";
const ENUM = JSON.parse(readFileSync(new URL("./suffixes.json", import.meta.url), "utf8"));
const SUFFIX = new Map(ENUM.map((s) => [s.toUpperCase(), s]));
for (const [long, s] of Object.entries({ STREET: "St", AVENUE: "Ave", AV: "Ave", BOULEVARD: "Blvd", BL: "Blvd", DRIVE: "Dr", ROAD: "Rd", LANE: "Ln", PLACE: "Pl", COURT: "Ct", CIRCLE: "Cir",
  TERRACE: "Ter", TR: "Ter", HIGHWAY: "Hwy", PARKWAY: "Pkwy", TRAIL: "Trl", SQUARE: "Sq", ALLEY: "Aly", CANYON: "Cyn", PLAZA: "Plz", FREEWAY: "Fwy" })) SUFFIX.set(long, s);
SUFFIX.delete("TR");
const DIR = new Set(["N", "S", "E", "W", "NE", "NW", "SE", "SW"]);
const UNIT_WORD = /^(?:NO|UNIT|APT|STE|SUITE|SPC|SPACE|BLDG|#)\.?\s*(?=[#\w])/i;
const clean = (s) => String(s ?? "").replace(/\s+/g, " ").trim();

export function splitStreet(text) {
  let street = clean(clean(text).toUpperCase().replace(/(?<=[A-Z])\.(?=[\s,]|$)/g, "").replace(/,(\s*,)+/g, ",")); let unit = null;
  // "VAC/AVE Q9/VIC 5TH PL EAST": the Assessor's note on where vacant land lies, not an address
  if (/\b(VAC|VACANT|VIC|COR)\b/.test(street) || /[A-Z)]\s*\/|\/\s*[A-Z(]/.test(street)) return null;
  const comma = street.indexOf(",");
  if (comma >= 0) { unit = clean(street.slice(comma + 1)); street = clean(street.slice(0, comma)); }
  else { const m = street.match(/^(.+?)\s+((?:UNIT|APT|STE|SUITE|SPC|SPACE|BLDG|#)\s*#?\s*[\w-]+)$/); if (m && /^\d/.test(m[1])) { street = m[1]; unit = m[2]; } }
  if (unit) { for (let i = 0; i < 3 && UNIT_WORD.test(unit); i += 1) unit = unit.replace(UNIT_WORD, ""); unit = clean(unit.replace(/^#/, "")) || null; }
  let number = null;
  const n = street.match(/^(\d+[A-Z]?(?:-\d+)?(?: \d\/\d)?)\s+(.+)$/);
  if (n && !(/^\d+(?:ST|ND|RD|TH)$/.test(n[1]))) { number = n[1].replace(/^0+$/, "") || null; street = n[2]; }
  const w = street.split(" "); let pre = null, post = null, suffix = null;
  if (w.length > 1 && DIR.has(w[0])) pre = w.shift();
  if (w.length > 2 && DIR.has(w.at(-1)) && SUFFIX.has(w.at(-2)) && !/^AVENUE$/.test(w.at(-2))) post = w.pop();
  if (w.length > 1 && SUFFIX.has(w.at(-1))) suffix = SUFFIX.get(w.pop());
  const name = w.join(" ");
  if (!name || /\b(E|N|NE|NW|S|SE|SW|W)\b/.test(name)) return null; // the lexicon allows no lone direction inside a street name
  return { street_number: number, street_pre_directional_text: pre, street_name: name, street_suffix_type: suffix, street_post_directional_text: post, unit_identifier: unit };
}

/** Structured address fields for the County group, or null with a reason. */
export function structuredAddress(p, property) {
  const s = splitStreet(p.SitusStreet);
  if (!s) return { address: null, reason: "location note, or a street name holding a lone direction letter" };
  if (!s.street_number && property.property_type !== "LandParcel") return { address: null, reason: "no house number" };
  const needsUnit = property.property_type === "Unit" || ["Condominium", "Cooperative", "Timeshare", "NonWarrantableCondo"].includes(property.ownership_estate_type) || ["ApartmentUnit", "Loft"].includes(property.structure_form);
  if (needsUnit && !s.unit_identifier) return { address: null, reason: "condominium without a unit number" };
  const city = clean(p.SitusCity).toUpperCase().replace(/\s+CA$/, ""); const zip = clean(p.SitusZipCode).match(/^(\d{5})(?:-(\d{4}))?$/);
  return { reason: null, address: { ...s, city_name: /^[A-Z\s\-']+$/.test(city) ? city : null, state_code: "CA", country_code: "US",
    postal_code: zip && zip[1] !== "00000" ? zip[1] : null, plus_four_postal_code: zip?.[2] && zip[2] !== "0000" ? zip[2] : null, route_number: null, township: null, range: null, section: null, block: null } };
}
