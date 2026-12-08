// Duval County, FL (duval-fl): per-parcel County handler for `elephant-cli package`, from the raw Duval County
// Property Appraiser (DCPAO) files archived in Oracle prepare (see README.md). Self-contained ES module: no network,
// no filesystem, no imports. Never reads a published Atlas group.
//
// Input (one zip per parcel, written by split.mjs):
//   parcel.json, address.json        the Seed (the published Seed when the split had it, else seedFiles below)
//   captures.json                    { captures: [{name, path}], provenance: { <source>: {...} }, property: {...} }
//   captures/appraiser-roll.json     { parcel_identifier, roll_2026: [line], roll_2025: [line] }  (pipe-delimited)
//   captures/appraiser-sales.json    { parcel_identifier, sales: [line] }                         (fixed width)
//
// Rules: Atlas FL/duval (4c04533) was the Florida statewide layer (Atlas #167) with the DCPAO sales file and the
// 2025 / 2026 certified rolls laid over it (duval/transform/rebuild_county.py, bulk/handler.js). The DCPAO roll holds
// the same appraiser data the statewide layer was made from, so the statewide rules (property-use classes, owner
// names, lot) are applied to the roll's own columns; sales, deeds and tax follow rebuild_county.py. Structure,
// utility and layout follow the Duval page handler (duval/scripts), which reads the same data from the DCPAO web page.
export const config = { timeoutMs: 60000 };

// === BEGIN GENERATED _shared/address-repair (sync.mjs) ===
// master sha256 2c7b282b1d65401187f6bb5a0a22c86880f90f378f3195276cf004fa0168a789
const { parseAddress, schemaProblem, isHome, unitRequired, repairCounty, REASONS } = (() => {
// Deterministic US site-address repair for Elephant county data.
// Same input -> same output, no network, no model. Every address ends as `repaired` or one reason code.

const enums = {
 "street_suffix_type": [
  "Rds",
  "Blvd",
  "Lk",
  "Pike",
  "Ky",
  "Vw",
  "Curv",
  "Psge",
  "Ldg",
  "Mt",
  "Un",
  "Mdw",
  "Via",
  "Cor",
  "Kys",
  "Vl",
  "Pr",
  "Cv",
  "Isle",
  "Lgt",
  "Hbr",
  "Btm",
  "Hl",
  "Mews",
  "Hls",
  "Pnes",
  "Lgts",
  "Strm",
  "Hwy",
  "Trwy",
  "Skwy",
  "Is",
  "Est",
  "Vws",
  "Ave",
  "Exts",
  "Cvs",
  "Row",
  "Rte",
  "Fall",
  "Gtwy",
  "Wls",
  "Clb",
  "Frk",
  "Cpe",
  "Fwy",
  "Knls",
  "Rdg",
  "Jct",
  "Rst",
  "Spgs",
  "Cir",
  "Crst",
  "Expy",
  "Smt",
  "Trfy",
  "Cors",
  "Land",
  "Uns",
  "Jcts",
  "Ways",
  "Trl",
  "Way",
  "Trlr",
  "Aly",
  "Spg",
  "Pkwy",
  "Cmn",
  "Dr",
  "Grns",
  "Oval",
  "Cirs",
  "Pt",
  "Shls",
  "Vly",
  "Hts",
  "Clf",
  "Flt",
  "Mall",
  "Frds",
  "Cyn",
  "Lndg",
  "Mdws",
  "Rd",
  "Xrds",
  "Ter",
  "Prt",
  "Radl",
  "Grvs",
  "Rdgs",
  "Inlt",
  "Trak",
  "Byu",
  "Vlgs",
  "Ctr",
  "Ml",
  "Cts",
  "Arc",
  "Bnd",
  "Riv",
  "Flds",
  "Mtwy",
  "Msn",
  "Shrs",
  "Rue",
  "Crse",
  "Cres",
  "Anx",
  "Drs",
  "Sts",
  "Holw",
  "Vlg",
  "Prts",
  "Sta",
  "Fld",
  "Xrd",
  "Wall",
  "Tpke",
  "Ft",
  "Bg",
  "Knl",
  "Plz",
  "St",
  "Cswy",
  "Bgs",
  "Rnch",
  "Frks",
  "Ln",
  "Mtn",
  "Ctrs",
  "Orch",
  "Iss",
  "Brks",
  "Br",
  "Fls",
  "Trce",
  "Park",
  "Gdns",
  "Rpds",
  "Shl",
  "Lf",
  "Rpd",
  "Lcks",
  "Gln",
  "Pl",
  "Path",
  "Vis",
  "Lks",
  "Run",
  "Frg",
  "Brg",
  "Sqs",
  "Xing",
  "Pln",
  "Glns",
  "Blfs",
  "Plns",
  "Dl",
  "Clfs",
  "Ext",
  "Pass",
  "Gdn",
  "Brk",
  "Grn",
  "Mnr",
  "Cp",
  "Pne",
  "Spur",
  "Opas",
  "Upas",
  "Tunl",
  "Sq",
  "Lck",
  "Ests",
  "Shr",
  "Dm",
  "Mls",
  "Wl",
  "Mnrs",
  "Stra",
  "Frgs",
  "Frst",
  "Flts",
  "Ct",
  "Mtns",
  "Frd",
  "Nck",
  "Ramp",
  "Vlys",
  "Pts",
  "Bch",
  "Loop",
  "Byp",
  "Cmns",
  "Fry",
  "Walk",
  "Hbrs",
  "Dv",
  "Hvn",
  "Blf",
  "Grv",
  "Crk"
 ],
 "directional": [
  "N",
  "S",
  "E",
  "W",
  "NE",
  "NW",
  "SE",
  "SW"
 ],
 "source": "https://lexicon.elephant.xyz address class bafkreibrkscqlj2ny5yakwhkmtmjdwwuw6xx35fq4ef5jltvkgzbylti74"
};
const ALLOWED_SUFFIX = new Set(enums.street_suffix_type);
const DIRS = new Set(enums.directional);
const DIR_WORDS = { NORTH: 'N', SOUTH: 'S', EAST: 'E', WEST: 'W', NORTHEAST: 'NE', NORTHWEST: 'NW', SOUTHEAST: 'SE', SOUTHWEST: 'SW' };

// USPS Publication 28 street suffixes: common spelling -> standard abbreviation (lexicon casing).
const SUFFIX_FORMS = {
  Aly: ['ALLEY', 'ALLY', 'ALY'], Ave: ['AVENUE', 'AVE', 'AV', 'AVEN', 'AVENU', 'AVN', 'AVNUE'],
  Blvd: ['BOULEVARD', 'BLVD', 'BOUL', 'BOULV'], Bnd: ['BEND', 'BND'], Cir: ['CIRCLE', 'CIR', 'CIRC', 'CIRCL', 'CRCL', 'CRCLE'],
  Cirs: ['CIRCLES', 'CIRS'], Ct: ['COURT', 'CT', 'CRT'], Cts: ['COURTS', 'CTS'], Cv: ['COVE', 'CV'], Cres: ['CRESCENT', 'CRES', 'CRSENT', 'CRSNT'],
  Crk: ['CREEK', 'CRK'], Xing: ['CROSSING', 'XING', 'CRSSNG'], Dr: ['DRIVE', 'DR', 'DRIV', 'DRV'], Drs: ['DRIVES', 'DRS'],
  Expy: ['EXPRESSWAY', 'EXPY', 'EXP', 'EXPR', 'EXPRESS', 'EXPW'], Fwy: ['FREEWAY', 'FWY', 'FREEWY', 'FRWAY', 'FRWY'],
  Gln: ['GLEN', 'GLN'], Grn: ['GREEN', 'GRN'], Grv: ['GROVE', 'GRV', 'GROV'], Hbr: ['HARBOR', 'HBR', 'HARB', 'HARBR', 'HRBOR'],
  Hts: ['HEIGHTS', 'HTS', 'HT'], Hwy: ['HIGHWAY', 'HWY', 'HIGHWY', 'HIWAY', 'HIWY', 'HWAY'], Hl: ['HILL', 'HL'], Hls: ['HILLS', 'HLS'],
  Holw: ['HOLLOW', 'HOLW', 'HLLW', 'HOLLOWS', 'HOLWS'], Is: ['ISLAND', 'IS', 'ISLND'], Jct: ['JUNCTION', 'JCT', 'JCTION', 'JCTN', 'JUNCTN', 'JUNCTON'],
  Knl: ['KNOLL', 'KNL', 'KNOL'], Lk: ['LAKE', 'LK'], Lks: ['LAKES', 'LKS'], Lndg: ['LANDING', 'LNDG', 'LNDNG'], Ln: ['LANE', 'LN'],
  Loop: ['LOOP', 'LOOPS'], Mall: ['MALL'], Mdw: ['MEADOW', 'MDW'], Mdws: ['MEADOWS', 'MDWS', 'MEDOWS'], Mews: ['MEWS'], Ml: ['MILL', 'ML'],
  Mnr: ['MANOR', 'MNR'], Oval: ['OVAL', 'OVL'], Park: ['PARK', 'PRK'], Pkwy: ['PARKWAY', 'PKWY', 'PARKWY', 'PKWAY', 'PKY'],
  Pass: ['PASS'], Path: ['PATH', 'PATHS'], Pike: ['PIKE', 'PIKES'], Pl: ['PLACE', 'PL'], Plz: ['PLAZA', 'PLZ', 'PLZA'], Pt: ['POINT', 'PT'],
  Pnes: ['PINES', 'PNES'], Prt: ['PORT', 'PRT'], Rd: ['ROAD', 'RD'], Rds: ['ROADS', 'RDS'], Rdg: ['RIDGE', 'RDG', 'RDGE'], Riv: ['RIVER', 'RIV', 'RVR', 'RIVR'],
  Row: ['ROW'], Rue: ['RUE'], Run: ['RUN'], Shr: ['SHORE', 'SHR', 'SHOAR'], Shrs: ['SHORES', 'SHRS', 'SHOARS'], Spg: ['SPRING', 'SPG', 'SPNG', 'SPRNG'],
  Spgs: ['SPRINGS', 'SPGS', 'SPNGS', 'SPRNGS'], Sq: ['SQUARE', 'SQ', 'SQR', 'SQRE', 'SQU'], St: ['STREET', 'ST', 'STRT', 'STR'], Sts: ['STREETS', 'STS'],
  Ter: ['TERRACE', 'TER', 'TERR'], Trce: ['TRACE', 'TRCE', 'TRACES'], Trl: ['TRAIL', 'TRL', 'TRAILS', 'TRLS'], Tpke: ['TURNPIKE', 'TPKE', 'TRNPK', 'TURNPK'],
  Vw: ['VIEW', 'VW'], Vis: ['VISTA', 'VIS', 'VIST', 'VST', 'VSTA'], Vlg: ['VILLAGE', 'VLG', 'VILL', 'VILLAG', 'VILLG', 'VILLIAGE'], Vly: ['VALLEY', 'VLY', 'VALLY', 'VLLY'],
  Walk: ['WALK', 'WALKS'], Way: ['WAY', 'WY'], Ways: ['WAYS'], Xrd: ['CROSSROAD', 'XRD'], Cswy: ['CAUSEWAY', 'CSWY', 'CAUSWA'], Ctr: ['CENTER', 'CTR', 'CEN', 'CENT', 'CENTR', 'CNTER', 'CNTR'],
  Est: ['ESTATE', 'EST'], Ests: ['ESTATES', 'ESTS'], Fls: ['FALLS', 'FLS'], Frst: ['FOREST', 'FRST', 'FORESTS'], Gdns: ['GARDENS', 'GDNS', 'GARDNS'], Gdn: ['GARDEN', 'GDN', 'GARDN', 'GRDEN', 'GRDN'],
  Isle: ['ISLE', 'ISLES'], Cyn: ['CANYON', 'CYN', 'CANYN', 'CNYN'], Br: ['BRANCH', 'BR', 'BRNCH'], Brg: ['BRIDGE', 'BRG', 'BRDGE'], Bch: ['BEACH', 'BCH'],
  Cmn: ['COMMON', 'CMN'], Crse: ['COURSE', 'CRSE'], Cor: ['CORNER', 'COR'], Frk: ['FORK', 'FRK'], Byp: ['BYPASS', 'BYP', 'BYPA', 'BYPAS', 'BYPS'], Trak: ['TRACK', 'TRAK', 'TRACKS', 'TRK', 'TRKS'],
};
const SUFFIX = new Map();
for (const [abbr, forms] of Object.entries(SUFFIX_FORMS)) {
  if (!ALLOWED_SUFFIX.has(abbr)) continue; // only values the lexicon accepts
  for (const f of forms) SUFFIX.set(f, abbr);
}

const UNIT_DESIGNATOR = /^(APT|APARTMENT|UNIT|STE|SUITE|#|LOT|LT|TRLR|BLDG|RM|ROOM|SPC|SPACE|FL|FLOOR|PH|DEPT)$/;
// A unit value: one or more letter/digit groups joined by '-' or ' ' ("3B", "K-204", "F-100"). No '&', no lists.
const UNIT_VALUE = /^[A-Z0-9]+(?:[- ][A-Z0-9]+)*$/;
// A unit with no designator, trailing the street: one token with a digit, or a single letter ("1", "202C", "A").
const TRAILING_UNIT = /^(?=[A-Z0-9-]*\d)[A-Z0-9]+(?:-[A-Z0-9]+)*$|^[A-Z]$/;
const STATE_ZIP = /^([A-Z]{2})(?:\s+(\d{5})(?:-?(\d{4}))?)?$/;
const HOUSE = /^(\d+[A-Z]?|\d+-\d+[A-Z]?|[A-Z]?\d+)$/;

const clean = (s) => s.toUpperCase().replace(/[.]/g, '').replace(/\s+/g, ' ').trim();

/** Split "CITY, ST 12345" style tails. Returns { street, city, state, zip, zip4 }. */
function splitLine(text, hint) {
  const parts = clean(text).split(',').map((p) => p.trim()).filter(Boolean);
  const out = { street: parts[0] ?? '', city: null, state: null, zip: null, zip4: null, unit: null };
  // "4080 GLENCOE AVE, 219, MARINA DEL REY 90292": a short numeric segment after the street is a unit.
  if (parts.length >= 3 && /^#?[0-9][0-9A-Z-]{0,5}$/.test(parts[1])) { out.unit = parts[1].replace(/^#/, ''); parts.splice(1, 1); }
  if (parts.length < 2) {
    // Comma-less "15915 BEATTIES FORD RD HUNTERSVILLE NC" when the seed carries city_name and state_code.
    if (hint?.city && hint?.state && out.street) {
      const hc = clean(String(hint.city));
      const hs = clean(String(hint.state));
      if (hc && /^[A-Z]{2}$/.test(hs)) {
        const esc = hc.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const hm = out.street.match(new RegExp(`^(.+?)\\s+${esc}\\s+${hs}(?:\\s+(\\d{5})(?:-?(\\d{4}))?)?$`));
        if (hm) {
          out.street = hm[1].trim();
          out.city = hc;
          out.state = hs;
          out.zip = hm[2] ?? null;
          out.zip4 = hm[3] && hm[3] !== '0000' ? hm[3] : null;
        }
      }
    }
    return out;
  }
  let last = parts[parts.length - 1];
  // "LOS ANGELES 90046-7612": city and ZIP with no state (a city whose last word is two letters is "CITY ST ZIP").
  const cz = last.match(/^([A-Z][A-Z\s\-']*?)\s+(\d{5})(?:-?(\d{4}))?$/);
  if (cz && !/(^|\s)[A-Z]{2}$/.test(cz[1].trim())) {
    out.city = cz[1].trim(); out.zip = cz[2]; out.zip4 = cz[3] && cz[3] !== '0000' ? cz[3] : null;
    return out;
  }
  // "FUQUAY VARINA NC 27526-3703" (city and state in one segment)
  const m = last.match(/^(.*?)\s*\b([A-Z]{2})(?:\s+(\d{5})(?:-?(\d{4}))?)?$/);
  if (m && STATE_ZIP.test(`${m[2]}${m[3] ? ' ' + m[3] : ''}`)) {
    out.state = m[2]; out.zip = m[3] ?? null; out.zip4 = m[4] && m[4] !== '0000' ? m[4] : null;
    if (m[1]) out.city = m[1].trim();
    else if (parts.length >= 3) out.city = parts[parts.length - 2];
  } else if (parts.length >= 2) {
    out.city = last;
  }
  return out;
}

/**
 * Parse one address. Returns { status: 'parsed', fields, unitSource } or { status: 'reason', reason }.
 * fields use Elephant lexicon names.
 */
function parseAddress(text, hint) {
  if (!text || !String(text).trim()) return { status: 'reason', reason: 'NO_ADDRESS_TEXT' };
  // Brackets mean a list of addresses ("472 CANARY LN(472,474,482,484"): not one address.
  if (/[()]/.test(String(text))) return { status: 'reason', reason: 'UNPARSEABLE' };
  const line = splitLine(String(text), hint);
  // USPS Pub 28 drops apostrophes ("HARRY'S PL" -> "HARRYS PL"); a kept "'S" reads as a directional to the lexicon pattern.
  let toks = line.street.replace(/'/g, '').replace(/\bU S\b/g, 'US').split(' ').filter(Boolean);
  if (!toks.length) return { status: 'reason', reason: 'NO_ADDRESS_TEXT' };

  // House number (keep "1/2" with it).
  if (!HOUSE.test(toks[0]) || /^0+$/.test(toks[0])) return { status: 'reason', reason: 'NO_HOUSE_NUMBER' };
  let number = toks.shift();
  if (toks[0] && /^\d\/\d$/.test(toks[0])) number += ' ' + toks.shift();

  // Explicit unit: designator + value, or "#K-204", at the end.
  let unit = line.unit, unitSource = line.unit ? 'segment' : null;
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    if (t.startsWith('#') && t.length > 1) { unit = t.slice(1); toks = toks.slice(0, i); unitSource = 'designator'; break; }
    if (UNIT_DESIGNATOR.test(t) && i + 1 < toks.length && i > 0) {
      unit = toks.slice(i + 1).join(' ').replace(/^#/, ''); toks = toks.slice(0, i); unitSource = 'designator'; break;
    }
  }

  // Pre-directional (only if a name still follows). A spelled-out direction followed directly by the only
  // suffix is the street name itself ("NORTH BLVD W" = name NORTH, suffix Blvd, post W).
  let pre = null;
  const d0 = DIR_WORDS[toks[0]] ?? toks[0];
  const dirIsName = toks[0] in DIR_WORDS && SUFFIX.has(toks[1]) && !toks.slice(2).some((t) => SUFFIX.has(t));
  if (DIRS.has(d0) && toks.length >= 2 && !dirIsName) { pre = d0; toks.shift(); }

  // Numbered routes ("US HIGHWAY 27", "STATE ROAD 50", "FM 1826"): the whole thing is the name.
  const ROUTE = /^((US|STATE|COUNTY|SR|CR|FM|RM|RR|I|INTERSTATE|OLD) )*(HIGHWAY|HWY|ROAD|RD|ROUTE|RTE|FM|SR|CR)\s+\d+[A-Z]?$/;
  const lastTok = DIR_WORDS[toks[toks.length - 1]] ?? toks[toks.length - 1];
  const routeToks = toks.length >= 2 && DIRS.has(lastTok) ? toks.slice(0, -1) : toks;
  const isRoute = ROUTE.test(routeToks.join(' '));

  // Rightmost suffix with a name before it.
  let sIdx = -1;
  if (!isRoute) for (let i = toks.length - 1; i >= 1; i--) if (SUFFIX.has(toks[i])) { sIdx = i; break; }
  let suffix = null, post = null, nameToks = toks;
  if (sIdx >= 1) {
    suffix = SUFFIX.get(toks[sIdx]);
    nameToks = toks.slice(0, sIdx);
    let rest = toks.slice(sIdx + 1);
    const r0 = DIR_WORDS[rest[0]] ?? rest[0];
    if (rest.length && DIRS.has(r0)) { post = r0; rest = rest.slice(1); }
    // City repeated after the street ("8504 HILLCREST DR MACCLENNY, MACCLENNY") or a designator with no value ("APT").
    if (rest.length && line.city && rest.join(' ') === line.city) rest = [];
    if (rest.length === 1 && UNIT_DESIGNATOR.test(rest[0])) rest = [];
    if (rest.length && !unit) {
      // Anything else after the street must look like a unit; "& 41 MCIVER W", "CR 23D", "- CR 23A N" do not.
      if (rest.length !== 1 || !TRAILING_UNIT.test(rest[0])) return { status: 'reason', reason: 'UNPARSEABLE' };
      unit = rest[0]; unitSource = 'trailing';
    }
    else if (rest.length && rest.join(' ') !== unit) return { status: 'reason', reason: 'UNPARSEABLE' };
  } else {
    // No suffix: "BROADWAY", "US HIGHWAY 27 N". A trailing directional is post-directional.
    const last = DIR_WORDS[toks[toks.length - 1]] ?? toks[toks.length - 1];
    if (toks.length >= 2 && DIRS.has(last)) { post = last; nameToks = toks.slice(0, -1); }
  }
  if (!nameToks.length) return { status: 'reason', reason: 'UNPARSEABLE' };
  // Two units or a unit list ("APT 109 & 111", "LOT 2&3") is not one address.
  if (unit != null && !UNIT_VALUE.test(unit)) return { status: 'reason', reason: 'UNPARSEABLE' };
  const name = nameToks.join(' ');

  const fields = {
    street_number: number,
    street_pre_directional_text: pre,
    street_name: name,
    street_suffix_type: suffix,
    street_post_directional_text: post,
    unit_identifier: unit,
    city_name: line.city,
    state_code: line.state,
    postal_code: line.zip,
    plus_four_postal_code: line.zip4,
  };
  const bad = schemaProblem(fields);
  if (bad) return { status: 'reason', reason: 'SCHEMA_PATTERN_FAIL', detail: bad };
  return { status: 'parsed', fields, unitSource };
}

/** Checks the lexicon patterns that the parser can break. Returns the failing field or null. */
function schemaProblem(f) {
  if (/\b(E|N|NE|NW|S|SE|SW|W)\b/.test(f.street_name)) return 'street_name';
  if (f.city_name && !/^[A-Z\s\-']+$/.test(f.city_name)) return 'city_name';
  if (f.state_code && !/^[A-Z]{2}$/.test(f.state_code)) return 'state_code';
  if (f.postal_code && !/^\d{5}$/.test(f.postal_code)) return 'postal_code';
  if (f.plus_four_postal_code && !/^\d{4}$/.test(f.plus_four_postal_code)) return 'plus_four_postal_code';
  return null;
}

const CONDO_TYPES = new Set(['Condominium', 'DetachedCondominium', 'NonWarrantableCondo', 'Cooperative', 'Unit', 'Apartment', 'Timeshare']);
// Land without a home on it. A home and its empty lot often share one situs address; that is not a unit.
const NOT_A_HOME = new Set(['LandParcel', 'VacantLand', 'ResidentialCommonElementsAreas']);
/** A row counts as a home unless its property type says it is land only. Unknown types count as homes. */
const isHome = (r) => !NOT_A_HOME.has(r.propertyType);

/**
 * Decision D3, as agreed Dec 3: a unit is required for condo-like properties, or when two or more
 * HOMES share one street address. Land sharing an address with a home does not make it a unit.
 */
function unitRequired({ propertyType, ownershipEstateType, homesAtStreetAddress, parcelsAtStreetAddress }) {
  const homes = homesAtStreetAddress ?? parcelsAtStreetAddress ?? 1;
  return CONDO_TYPES.has(propertyType) || CONDO_TYPES.has(ownershipEstateType) || homes > 1;
}

const streetKey = (f) => [f.street_number, f.street_pre_directional_text, f.street_name, f.street_suffix_type, f.street_post_directional_text, f.postal_code].join('|');
const fullKey = (f) => streetKey(f) + '|' + (f.unit_identifier ?? '');

/**
 * Repair one county's site addresses.
 * rows: [{ id, parcelId|null, text, propertyType?, ownershipEstateType? }]
 * Returns rows with { status: 'repaired', fields } or { status: 'reason', reason }. Order kept.
 * Sharing is counted within one class (homes with homes, land with land), so a home and its empty
 * lot at one address are each matched to their own parcel.
 */
function repairCounty(rows) {
  const parsed = rows.map((r) => ({ r, p: parseAddress(r.text) }));
  const byStreet = new Map(), byFull = new Map();
  const add = (m, k, v) => { if (!m.has(k)) m.set(k, new Set()); m.get(k).add(v); };
  for (const { r, p } of parsed) {
    if (p.status !== 'parsed' || !r.parcelId) continue;
    const cls = isHome(r) ? 'H' : 'L';
    add(byStreet, cls + streetKey(p.fields), r.parcelId);
    add(byFull, cls + fullKey(p.fields), r.parcelId);
  }
  return parsed.map(({ r, p }) => {
    if (p.status !== 'parsed') return { id: r.id, status: 'reason', reason: p.reason };
    if (!r.parcelId) return { id: r.id, status: 'reason', reason: 'NO_PARCEL_MATCH' };
    const cls = isHome(r) ? 'H' : 'L';
    const homes = cls === 'H' ? byStreet.get('H' + streetKey(p.fields)).size : 1;
    if (unitRequired({ ...r, homesAtStreetAddress: homes }) && !p.fields.unit_identifier)
      return { id: r.id, status: 'reason', reason: 'UNIT_REQUIRED_NOT_FOUND' };
    if (byFull.get(cls + fullKey(p.fields)).size > 1) return { id: r.id, status: 'reason', reason: 'MULTIPLE_PARCEL_MATCH' };
    return { id: r.id, status: 'repaired', fields: p.fields, unitSource: p.unitSource };
  });
}

const REASONS = ['NO_ADDRESS_TEXT', 'NO_HOUSE_NUMBER', 'UNPARSEABLE', 'SCHEMA_PATTERN_FAIL', 'NO_PARCEL_MATCH', 'MULTIPLE_PARCEL_MATCH', 'UNIT_REQUIRED_NOT_FOUND'];
  return { parseAddress, schemaProblem, isHome, unitRequired, repairCounty, REASONS };
})();
// === END GENERATED _shared/address-repair ===

export const COUNTY = 'duval-fl';
export const ROLL = 'appraiser-roll';
export const SALES = 'appraiser-sales';
export const ANCHOR = 'seed-anchor';

// ===================================== small helpers =====================================
const str = (v) => (v == null ? null : String(v).replace(/\s+/g, ' ').trim() || null);
const num = (v) => { const s = str(v); if (s == null || !/^[+-]?(\d+(\.\d*)?|\.\d+)$/.test(s)) return null; const n = Number(s); return Number.isFinite(n) ? n : null; };
const titleCase = (s) => s.toLowerCase().replace(/(^|[ \-',.])([a-z])/g, (_, p, c) => p + c.toUpperCase());
const nulls = (keys) => Object.fromEntries(keys.map((k) => [k, null]));
const bump = (stats, key, n = 1) => { stats[key] = (stats[key] || 0) + n; };
const strip0 = (v) => { const s = str(v); return s ? s.replace(/^0+/, '') || null : null; };

/** A request URL with its query string -> lexicon request form (no query string in `url`). */
export function requestOf(sourceUrl, method = 'GET') {
  const u = new URL(sourceUrl);
  const mv = {};
  for (const [k, v] of u.searchParams) (mv[k] ??= []).push(v);
  return { method, url: `${u.origin}${u.pathname}`, multiValueQueryString: mv };
}

/** M/D/YYYY (or MM/DD/YYYY) -> YYYY-MM-DD, null when not a real date in [1900-01-01, max]. */
export function usDate(v, max) {
  const m = str(v)?.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!m) return null;
  const iso = `${m[3]}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}`;
  const d = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== iso) return null;
  return iso >= '1900-01-01' && (!max || iso <= max) ? iso : null;
}

// ===================================== raw record layouts =====================================
// Certified roll (pipe-delimited, one record per line, field 0 the record type, field 1 the RE number).
// Field numbers are 0-based after splitting on '|'. See README "Layouts" for how each was established.
export const R1 = { // 00001 parcel
  section: 2, township: 3, range: 4, mail1: 7, mail2: 8, mailCity: 9, mailState: 10, mailZip: 11, use: 12,
  subdivision: 14, assessed: 22, building: 23, market: 24, schoolTaxable: 25, taxable: 26, countyTaxable: 26, landSqft: 29, acres: 30,
};
export const R4 = { number: 2, dir: 3, name: 4, type: 5, unit: 6, city: 7, zip: 8, seq: 9 }; // 00004 site address
export const R5 = { bldg: 2, typeCode: 3, typeDesc: 4, yearBuilt: 8, effYear: 9, value: 11, heated: 12 }; // 00005 building
export const R12 = { useCode: 2, useDesc: 3, zoning: 4, value: 10 }; // 00012 land line
export const rollKey = (line) => { const i = line.indexOf('|'); const j = line.indexOf('|', i + 1); return i < 0 || j < 0 ? null : line.slice(i + 1, j).trim() || null; };
export const rollFields = (line) => line.split('|');
const records = (lines, type) => (lines || []).filter((l) => l.startsWith(`${type}|`)).map(rollFields);

// Sales file (fixed width): 00003 = one recorded instrument; columns (0-based, end exclusive) as rebuild_county.py.
export const SALE = { parcel: [5, 17], seq: [17, 22], grantee: [22, 72], book: [72, 80], page: [80, 88], qualCode: [88, 90], vacant: [90, 91], instrument: [91, 93], reason: [93, 95], date: [95, 120], recorded: [120, 145], price: [145, null] };
export const saleField = (line, k) => line.slice(SALE[k][0], SALE[k][1] ?? undefined);
export const salesKey = (line) => line.slice(5, 17).trim() || null;
/**
 * The sales file's records. A few grantee names hold a line break, so their record is archived as two lines; the
 * second does not start with a record type and is joined back onto the first (the columns then line up again).
 */
export function saleRecords(lines) {
  const out = [];
  for (const l of lines ?? []) {
    if (/^\d{5}/.test(l) || !out.length) out.push(l);
    else out[out.length - 1] += l;
  }
  return out;
}
export const SALES_FILE_DATE = '2026-11-02'; // the sales file's own date: later sale dates are not real

// ===================================== Seed =====================================
const zip5 = (v) => { const m = str(v)?.match(/^(\d{5})/); return m && m[1] !== '00000' ? m[1] : null; };
/** The parcel's primary site address record (00004, lowest sequence), as parts. */
export function siteParts(roll) {
  const recs = records(roll, '00004').sort((a, b) => Number(a[R4.seq]) - Number(b[R4.seq]));
  const f = recs[0];
  if (!f) return null;
  const s = (k) => str(f[R4[k]]);
  const zip = str(f[R4.zip])?.replace(/\s+/g, '') ?? null;
  const m = zip?.match(/^(\d{5})-?(\d{4})?$/);
  return {
    number: s('number'), dir: s('dir'), name: s('name'), type: s('type'), unit: s('unit'), city: s('city'),
    zip: m && m[1] !== '00000' ? m[1] : null, plus4: m?.[2] && m[2] !== '0000' ? m[2] : null, count: recs.length,
  };
}
/** One-line site address the way the statewide layer wrote PHY_ADDR1 + city + "FL zip". */
export function siteLine(p) {
  if (!p || !p.name) return null;
  const street = [p.number, p.dir, p.name, p.type, p.unit].filter(Boolean).join(' ');
  return [street, p.city, ['FL', p.zip].filter(Boolean).join(' ')].filter(Boolean).join(', ');
}
/**
 * The Seed written when the published Seed is not available: parcel = the RE number, request = the 2026 roll
 * download, address = the primary 00004 site address with the section / township / range of 00001.
 *   desc = { parcel_identifier, request_identifier, request, roll_2026: [line] }
 */
export function seedFiles(desc) {
  const base = { source_http_request: desc.request, request_identifier: desc.request_identifier };
  const p1 = records(desc.roll_2026, '00001')[0] ?? [];
  const parts = siteParts(desc.roll_2026);
  const sec = str(p1[R1.section]), twp = str(p1[R1.township]), rng = str(p1[R1.range]);
  const twpM = twp?.match(/^(\d{1,2})([NS])$/);
  const address = {
    ...base,
    unnormalized_address: siteLine(parts),
    county_name: 'Duval', state_code: 'FL', country_code: 'US',
    ...(parts?.city && /^[A-Z\s\-']+$/.test(parts.city) ? { city_name: parts.city } : {}),
    ...(parts?.zip ? { postal_code: parts.zip } : {}),
    ...(twpM ? { township: `${twpM[1].padStart(2, '0')}${twpM[2]}` } : {}),
    ...(rng ? { range: rng } : {}),
    ...(sec && /^\d+$/.test(sec) && Number(sec) > 0 ? { section: String(Number(sec)) } : {}),
  };
  return { parcel: { ...base, parcel_identifier: desc.parcel_identifier }, address };
}

// ===================================== classification (statewide DOR use classes) =====================================
// The DCPAO use code is the DOR code times 100 plus a local sub-code (0100, 0414, 4891 ...): its first two digits are
// the DOR code the statewide conversion classified. The maps below are the statewide conversion's (bulk/handler.js).
const TYPE = {
  '00': 'VacantLand', '01': 'SingleFamily', '02': 'ManufacturedHousing', '03': 'MultiFamilyMoreThan10',
  '04': 'Condominium', '05': 'Cooperative', '06': 'Retirement', '07': 'MiscellaneousResidential',
  '08': 'MultiFamilyLessThan10', '09': 'ResidentialCommonElementsAreas',
  '10': 'VacantLand', '40': 'VacantLand', '70': 'VacantLand',
};
const VACANT = new Set(['00', '10', '40', '70']);
const USAGE = {
  '00': 'Residential', '01': 'Residential', '02': 'Residential', '03': 'Residential', '04': 'Residential',
  '05': 'Residential', '06': 'Retirement', '07': 'Residential', '08': 'Residential', '09': 'ResidentialCommonElementsAreas',
  '10': 'Commercial', '11': 'RetailStore', '12': 'Commercial', '13': 'DepartmentStore', '14': 'Supermarket',
  '15': 'ShoppingCenterRegional', '16': 'ShoppingCenterCommunity', '17': 'OfficeBuilding', '18': 'OfficeBuilding',
  '19': 'OfficeBuilding', '20': 'TransportationTerminal', '21': 'Restaurant', '22': 'Restaurant',
  '23': 'FinancialInstitution', '24': 'OfficeBuilding', '25': 'Commercial', '26': 'ServiceStation', '27': 'AutoSalesRepair',
  '28': 'MobileHomePark', '29': 'WholesaleOutlet', '30': 'Commercial', '31': 'Theater', '32': 'Theater',
  '33': 'Entertainment', '34': 'Entertainment', '35': 'Entertainment', '36': 'Recreational', '37': 'RaceTrack', '38': 'GolfCourse',
  '39': 'Hotel', '40': 'Industrial', '41': 'LightManufacturing', '42': 'HeavyManufacturing', '43': 'LumberYard', '44': 'PackingPlant',
  '45': 'Cannery', '47': 'MineralProcessing', '48': 'Warehouse', '49': 'OpenStorage',
  '50': 'Agricultural', '51': 'DrylandCropland', '52': 'CroplandClass2', '53': 'CroplandClass3', '54': 'TimberLand', '55': 'TimberLand',
  '56': 'TimberLand', '57': 'TimberLand', '58': 'TimberLand', '59': 'TimberLand',
  '60': 'GrazingLand', '61': 'GrazingLand', '62': 'GrazingLand', '63': 'GrazingLand', '64': 'GrazingLand',
  '65': 'GrazingLand', '66': 'OrchardGroves', '67': 'Poultry', '68': 'LivestockFacility', '69': 'Ornamentals',
  '71': 'Church', '72': 'PrivateSchool', '73': 'PrivateHospital', '74': 'HomesForAged', '75': 'NonProfitCharity',
  '76': 'MortuaryCemetery', '77': 'ClubsLodges', '78': 'SanitariumConvalescentHome', '79': 'CulturalOrganization',
  '80': 'GovernmentProperty', '81': 'Military', '82': 'ForestParkRecreation', '83': 'PublicSchool',
  '84': 'PublicSchool', '85': 'PublicHospital', '86': 'GovernmentProperty', '87': 'GovernmentProperty',
  '88': 'GovernmentProperty', '89': 'GovernmentProperty', '91': 'Utility', '92': 'MineralProcessing',
  '95': 'RiversLakes', '96': 'SewageDisposal', '97': 'Recreational',
};
const ESTATE = { '04': 'Condominium', '05': 'Cooperative', '93': 'SubsurfaceRights', '94': 'RightOfWay' };
export const dorCode = (v) => { const s = str(v); return s && /^\d{1,3}$/.test(s) && Number(s) < 100 ? String(Number(s)).padStart(2, '0') : null; };

const STRUCTURE_NULLS = ['architectural_style_type', 'attachment_type', 'exterior_wall_material_primary',
  'exterior_wall_material_secondary', 'exterior_wall_condition', 'exterior_wall_insulation_type',
  'flooring_material_primary', 'flooring_material_secondary', 'subfloor_material', 'flooring_condition',
  'interior_wall_structure_material', 'interior_wall_surface_material_primary', 'interior_wall_surface_material_secondary',
  'interior_wall_finish_primary', 'interior_wall_finish_secondary', 'interior_wall_condition', 'roof_covering_material',
  'roof_underlayment_type', 'roof_structure_material', 'roof_design_type', 'roof_condition', 'roof_age_years',
  'gutters_material', 'gutters_condition', 'roof_material_type', 'foundation_type', 'foundation_material',
  'foundation_waterproofing', 'foundation_condition', 'ceiling_structure_material', 'ceiling_surface_material',
  'ceiling_insulation_type', 'ceiling_height_average', 'ceiling_condition', 'exterior_door_material',
  'interior_door_material', 'window_frame_material', 'window_glazing_type', 'window_operation_type',
  'window_screen_material', 'primary_framing_material', 'secondary_framing_material', 'structural_damage_indicators'];

// ===================================== owners (statewide owner(); one owner per DCPAO owner line) =====================================

const MASK_WORD = /\b(CONFIDENTIAL|PROTECTED|REDACTED|WITHHELD)\b/i;
const MASK_ALLOW = /\b(L ?L ?C|INC|CORP|CORPORATION|CO|COMPANY|LTD|L ?P|LLP|TRUST|HOLDINGS?|PROPERT(Y|IES|IE)|STORAGE|HARBOR|ACCOUNTING|ASSOC|ASSOCIATES?|ASSOCIATION|ASSN|SERVICES?|GROUP|PARTNERS|SERIES|BANK|CHURCH|FUND|FOUNDATION)\b|\bA PROTECTED$/i;
export const isMask = (v) => { const t = str(v); return !!t && MASK_WORD.test(t) && !MASK_ALLOW.test(t); };

const ORG = /(^\d)|(^THE\b)|\b(L ?L ?C|L ?L ?L ?P|INC|INCORPORATED|CORP|CORPORATION|CO|COMPANY|L ?P|LLP|LTD|LIMITED|TRUST|TRUSTEES?|TR|TRS|TRE|TTEE|TTEES|BANK|BANCORP|ASSN|ASSOC|ASSOCIATES?|ASSOCIATION|REALTY|HOLDINGS?|PROPERTIES|PROPERTY|PROP|PROPS|DEVELOPMENT|DEV|DEVELOPERS?|MANAGEMENT|MGMT|GROUP|ENTERPRISES?|PARTNERS|PARTNERSHIP|PTNRSHP|CHURCH|TEMPLE|SYNAGOGUE|CONGREGATION|SOCIETY|FOUNDATION|AUTHORITY|DISTRICT|DIST|TOWN|VILLAGE|CITY|COUNTY|CNTY|STATE|SCHOOL|UNIVERSITY|COLLEGE|HOSPITAL|CLUB|FUND|INSTITUTE|CENTER|CENTRE|RAILROAD|RAILWAY|DEPT|DEPARTMENT|ELECTRIC|GAS|WATER|TELEPHONE|CONDO|CONDOMINIUM|HOMEOWNERS|HOA|POA|ESTATE|ESTATES|EST|SERVICES?|SYSTEMS?|NATIONAL|AMERICA|AMERICAN|UNITED|USA|INTERNATIONAL|INTL|MAINTENANCE|CIVIC|COMMUNITY|HOMES|BUILDERS|CONSTRUCTION|INVESTMENTS?|INVESTORS?|CAPITAL|VENTURES?|FUNDING|MINISTRIES|MINISTRY|HEIRS|RENTALS?|LEASING|DST|UNKNOWN|FLORIDA|FL|TIITF|BOARD|BD|COMMISSION|COMMISSIONERS|PLLC|PC|PA|FAMILY|LIVING|REVOCABLE|REV|IRREVOCABLE|IRREV|BAPTIST|METHODIST|CATHOLIC|LUTHERAN|PRESBYTERIAN|EPISCOPAL|ARCHDIOCESE|DIOCESE|CEMETERY|PARK|OWNERS|REAL|LAND|LANDS|RANCH|FARMS?|GROVES?|NURSERY|AUTO|MOTORS|STORAGE|APARTMENTS?|APTS|HUD|SECRETARY|FEDERAL|MORTGAGE|FINANCIAL|FINANCE|CREDIT|UNION|LOAN|SAVINGS|INSURANCE|N ?A|FSB|PLAZA|MALL|SHOPPES?|CENTERS?|RESORT|HOTEL|MOTEL|INN|MARINA|YACHT|GOLF|COUNTRY|VILLAS?|TOWNHOMES?|ASSO|ASSC|SUBDIVISION|UTILITIES|UTILITY|COOPERATIVE|CO-?OP|TRANSPORTATION|HIGHWAY|AIRPORT|PORT|HOUSING|REDEVELOPMENT|AGENCY|GOVERNMENT|GOVT|US|U S A?|STATES|ARMY|NAVY|VETERANS|LODGE|POST|LEGION|ELKS|MOOSE|VFW|FRATERNAL|ORDER|SOLUTIONS|ENERGY|POWER|LIGHT|COMMUNICATIONS|TELECOM|WIRELESS|TOWERS?|PIPELINE|MINING|MATERIALS|INDUSTRIES|INDUSTRIAL|MANUFACTURING|MFG|PRODUCTS|SUPPLY|DISTRIBUTORS?|WHOLESALE|RETAIL|STORES?|MARKETS?|RESTAURANTS?|FOODS?|MEDICAL|HEALTH|HEALTHCARE|CLINIC|DENTAL|PHARMACY|LABORATORIES|LABS|ACADEMY|LEARNING|DAYCARE|CHILDCARE|STUDIOS?|GALLERY|MUSEUM|LIBRARY|THEATRE|THEATER|CINEMA|BROADCASTING|MEDIA|PUBLISHING|PRESS|AIRLINES|AVIATION|MARINE|SHIPPING|LOGISTICS|TRUCKING|FREIGHT|TOWING|PARKING|GARAGE|CAR WASH|LAUNDRY|CLEANERS|SALON|SPA|FITNESS|GYM|ORTHODOX|CHRISTIAN|ASSEMBLY|CHAPEL|FELLOWSHIP|MISSION|TABERNACLE|PENTECOSTAL|ADVENTIST|MOSQUE|ISLAMIC|JEWISH|HEBREW|GOD|CHRIST|PUBLIC)\b/;
const NAME_TOKEN = /^[A-Z]+(['\-][A-Z]+)*$/;
const SUFFIX = { JR: 'Jr.', SR: 'Sr.', II: 'II', III: 'III', IV: 'IV' };
const PARTICLES = ['DE LA', 'DE LOS', 'DE LAS', 'DEL', 'DE', 'VAN DER', 'VAN DEN', 'VAN', 'VON', 'MC', 'ST', 'MAC', 'LA', 'LE', 'DI', 'DA', 'DOS', 'SAN'];
const NOISE = /\b(ET ?AL|ET ?UX|ET ?VIR|H ?\/ ?W|H ?& ?W|W ?\/ ?H|JT ?RS|JTWROS|JTRS|T ?\/ ?E|TBE|TIC|L ?\/ ?E|H ?\/ ?E|LIFE EST(ATE)?)\b\.?|\(.*?\)/g;

// The county's owner-name style, measured over every row of the county (the original's styleEvidence + nameStyle):

export function owner(raw, style = { comma: false, order: 'LAST FIRST' }) {
  const { order } = style;
  const name = str(raw);
  if (!name) return null;
  const up = name.toUpperCase();
  if (/^(UNKNOWN|UNKNOWN OWNER|OWNER UNKNOWN|NONE|N\/A|NA)$/.test(up) || isMask(up)) return null;
  if (ORG.test(up)) return { kind: 'company', name };
  const parts = up.split(/\s*[&;+]\s*|\s+AND\s+/);
  const first = parts[0].replace(NOISE, ' ').replace(/[.]/g, ' ').replace(/\s+/g, ' ').trim();
  // The statewide rows were cut at 33 characters by DOR; DCPAO owner lines are not, so no last token is dropped.
  const cut = false;
  let last = null; let rest;
  if (first.includes(',')) {
    const [l, ...r] = first.split(',');
    if (r.length !== 1) return null;
    last = l.trim(); rest = r[0].trim().split(' ').filter(Boolean);
    if (cut && rest.length > 1) rest.pop(); else if (cut) return null;
    if (rest.length > 1 && rest.at(-1) === 'LE') rest.pop();
  } else {
    if (style.comma) return null;
    let toks = first.split(' ').filter(Boolean);
    if (cut) toks.pop();
    if (toks.length > 2 && toks.at(-1) === 'LE') toks.pop();
    if (toks.length < 2) return null;
    if (order === 'FIRST LAST') {
      let suffix = null;
      if (SUFFIX[toks.at(-1)]) suffix = toks.pop();
      if (toks.length < 2) return null;
      let n = 1;
      for (const p of PARTICLES) { const pt = p.split(' '); if (toks.length > pt.length + 1 && pt.every((x, i) => toks[toks.length - 1 - pt.length + i] === x)) { n = pt.length + 1; break; } }
      last = toks.slice(-n).join(' '); rest = toks.slice(0, -n);
      if (suffix) rest.push(suffix);
    } else {
      for (const p of PARTICLES) {
        const pt = p.split(' ');
        if (toks.length > pt.length + 1 && pt.every((x, i) => toks[i] === x)) { last = toks.slice(0, pt.length + 1).join(' '); toks = toks.slice(pt.length + 1); break; }
      }
      if (!last) { last = toks[0]; toks = toks.slice(1); }
      rest = toks;
    }
  }
  let suffix = null;
  rest = rest.filter((t) => (SUFFIX[t] && !suffix ? ((suffix = SUFFIX[t]), false) : true));
  if (!last || !last.split(' ').every((x) => NAME_TOKEN.test(x))) return null;
  if (!rest.length || rest.length > 4 || !rest.every((x) => NAME_TOKEN.test(x)) || rest[0].length < 2) return null;
  return { kind: 'person', last_name: titleCase(last), first_name: titleCase(rest[0]), middle_name: rest.length > 1 ? titleCase(rest.slice(1).join(' ')) : null, suffix_name: suffix };
}

// ===================================== deeds =====================================
// DCPAO instrument code -> lexicon deed_type: rebuild_county.py's seven, plus the codes whose DCPAO description (roll
// record 00017) names exactly one lexicon deed type. Any other code writes the deed without deed_type (counted).
export const DEED_TYPE = {
  WD: 'Warranty Deed', SW: 'Special Warranty Deed', QC: 'Quitclaim Deed', TD: 'Tax Deed', RW: 'Right of Way Deed', AG: 'Contract for Deed', MS: 'Miscellaneous',
};
export const NOT_A_TRANSFER = new Set(['PB']); // plat book recordings

// ===================================== shapes =====================================
const LOT_NULLS = ['lot_length_feet', 'lot_width_feet', 'landscaping_features', 'view', 'fencing_type', 'fence_height', 'fence_length', 'driveway_material', 'driveway_condition', 'lot_condition_issues'];
const TAX_NULLS = { monthly_tax_amount: null, period_start_date: null, period_end_date: null };

// ===================================== site address (address_1) =====================================
const up = (v) => (v == null ? '' : String(v).toUpperCase().replace(/[.']/g, '').replace(/\s+/g, ' ').trim());
/**
 * The structured site address, from the roll's own site-address parts (00004): the parts joined into one line and
 * split by the shared address-repair rules, so the shared suffix / direction / unit rules apply. Written only when
 * the split gives back the source's own house number, street name and unit (nothing the source states is dropped
 * or moved), and, for a condo-like property, only with its unit.
 */
export function siteAddress(parts, prop, req, requestIdentifier, stats) {
  const line = siteLine(parts);
  if (!line) { bump(stats, 'address_repair_reason_NO_ADDRESS_TEXT'); return null; }
  const parsed = parseAddress(line, { city: parts.city, state: 'FL' });
  let reason = parsed.status === 'parsed' ? null : parsed.reason;
  const needsUnit = unitRequired({ propertyType: prop.property_type, ownershipEstateType: prop.ownership_estate_type, homesAtStreetAddress: 1 });
  if (!reason && needsUnit && !parsed.fields.unit_identifier) reason = 'UNIT_REQUIRED_NOT_FOUND';
  if (reason) { bump(stats, `address_repair_reason_${reason}`); return null; }
  const f = parsed.fields;
  const nameParts = [parts.dir, parts.name, parts.type].filter(Boolean).map(up).join(' ');
  const gotStreet = [f.street_pre_directional_text, f.street_name, f.street_suffix_type, f.street_post_directional_text].filter(Boolean).map(up).join(' ');
  if (up(f.street_number) !== up(parts.number) || (parts.unit && up(f.unit_identifier) !== up(parts.unit)) || !up(gotStreet).includes(up(parts.name))
    || gotStreet.replace(/\s+/g, '').length > nameParts.replace(/\s+/g, '').length + 2) {
    bump(stats, 'address_repair_disagrees_with_source_parts'); return null;
  }
  const out = { ...f };
  if (!out.postal_code && parts.zip) out.postal_code = parts.zip;
  if (!out.plus_four_postal_code && parts.plus4 && !schemaProblem({ ...out, plus_four_postal_code: parts.plus4 })) out.plus_four_postal_code = parts.plus4;
  for (const [k, v] of [['city_name', parts.city], ['state_code', 'FL']]) if (!out[k] && v && !schemaProblem({ ...out, [k]: v })) out[k] = v;
  if (schemaProblem(out)) { bump(stats, 'address_repair_reason_SCHEMA_PATTERN_FAIL'); return null; }
  bump(stats, 'address_repaired');
  return {
    source_http_request: req, request_identifier: requestIdentifier, ...out,
    county_name: 'Duval', country_code: 'US', block: null, lot: null, route_number: null, township: null, range: null, section: null,
  };
}

// ===================================== County group =====================================
/**
 * One parcel's County group from its raw records.
 *  prop   captures.json `property` ({ key, seed: { parcel_identifier, request_identifier, request } })
 *  roll   captures/appraiser-roll.json; sales: captures/appraiser-sales.json
 *  urls   { roll_2026, roll_2025, sales }: each file's download URL (from its capture receipt)
 * Returns { entities: [{name, obj}], relationships: [{type, name, from, to}], stats }. The Seed's entities are
 * "parcel" and "address" (written by the split, linked here, never rewritten).
 */
export function buildGroup(prop, roll, sales, urls, stats = {}) {
  const entities = []; const relationships = []; const rc = {};
  const ent = (name, obj) => { entities.push({ name, obj }); return name; };
  const rel = (type, from, to) => { rc[type] = (rc[type] || 0) + 1; relationships.push({ type, name: `relationship_${type}_${rc[type]}`, from, to }); };
  const id = prop.key;
  const lines = roll?.roll_2026 ?? [];
  const p1 = records(lines, '00001')[0];
  if (!p1) throw new Error(`${id}: no 2026 roll record 00001`);
  const reqOf = (k) => (urls[k] ? requestOf(urls[k]) : null);
  const rollReq = reqOf('roll_2026');
  if (!rollReq) throw new Error(`${id}: no download request for the 2026 roll`);
  const base = { source_http_request: rollReq, request_identifier: id };
  const f1 = (k) => str(p1[R1[k]]);

  // ---------- property ----------
  const use = f1('use');
  const code = use && /^\d{4}$/.test(use) ? use.slice(0, 2) : null;
  if (!code) bump(stats, 'use_code_missing');
  else if (!USAGE[code] && !TYPE[code]) bump(stats, `use_code_unmapped_${use}`);
  const bldgs = records(lines, '00005').sort((a, b) => Number(a[R5.bldg]) - Number(b[R5.bldg]));
  const b1 = bldgs[0];
  const yr = (v) => { const n = num(v); return n != null && Number.isInteger(n) && n >= 1700 && n <= 2027 ? n : null; };
  const yb = b1 ? yr(b1[R5.yearBuilt]) : null, ye = b1 ? yr(b1[R5.effYear]) : null;
  const heated = bldgs.reduce((s, b) => s + (num(b[R5.heated]) ?? 0), 0);
  const units = records(lines, '00007').filter((f) => str(f[3]) === 'RM').reduce((s, f) => s + (num(f[5]) ?? 0), 0);
  const legal = str(records(lines, '00002').sort((a, b) => Number(a[2]) - Number(b[2])).map((f) => f.slice(3).join('|')).join(' '));
  const zoning = records(lines, '00012').map((f) => str(f[R12.zoning])).find(Boolean) ?? null;
  const propObj = {
    ...base, parcel_identifier: prop.seed.parcel_identifier,
    property_type: (code && TYPE[code]) || 'LandParcel',
    property_usage_type: (code && USAGE[code]) ?? null,
    property_legal_description_text: legal,
    ...(code && VACANT.has(code) ? { build_status: 'VacantLand' } : bldgs.length || yb ? { build_status: 'Improved' } : {}),
    ...(code && ESTATE[code] ? { ownership_estate_type: ESTATE[code] } : {}),
    ...(yb ? { property_structure_built_year: yb } : {}),
    ...(ye ? { property_effective_built_year: ye } : {}),
    ...(heated >= 10 ? { livable_floor_area: String(Math.round(heated)) } : {}),
    ...(units > 0 && Number.isInteger(units) ? { number_of_units: units } : {}),
    ...(f1('subdivision') ? { subdivision: f1('subdivision') } : {}),
    ...(zoning ? { zoning } : {}),
  };
  const p = ent('property', propObj);
  rel('property_has_parcel', p, 'parcel');

  // ---------- address_1 (structured site address) ----------
  const parts = siteParts(lines);
  const site = siteAddress(parts, propObj, rollReq, id, stats);
  if (site) rel('property_has_address', p, ent('address_1', site));

  // ---------- lot ----------
  const sqft = num(f1('landSqft'));
  if (sqft != null && Math.round(sqft) >= 1) {
    const acres = Math.round((sqft / 43560) * 1e4) / 1e4;
    rel('property_has_lot', p, ent('lot', { ...base, ...nulls(LOT_NULLS), lot_area_sqft: Math.round(sqft), lot_size_acre: acres, lot_type: acres > 0.25 ? 'GreaterThanOneQuarterAcre' : 'LessThanOrEqualToOneQuarterAcre' }));
  }

  // ---------- tax: one row per certified roll (2025, 2026) ----------
  let tn = 0;
  for (const [year, key] of [[2025, 'roll_2025'], [2026, 'roll_2026']]) {
    const r = records(roll?.[key], '00001')[0];
    if (!r) { bump(stats, `tax_${year}_parcel_not_in_roll`); continue; }
    const v = (k) => num(r[R1[k]]);
    const vals = { assessed: v('assessed'), building: v('building'), market: v('market'), school: v('schoolTaxable'), taxable: v('taxable') };
    if (Object.values(vals).some((x) => x == null)) { bump(stats, `tax_${year}_row_unparseable`); continue; }
    // Land value: the sum of the land lines (00012). An agricultural parcel is valued on its ag lines (00013) instead
    // and has no land line: no land amount is written for it rather than a 0.
    const landLines = records(roll[key], '00012');
    const land = landLines.length ? landLines.reduce((s, f) => s + (num(f[R12.value]) ?? 0), 0) : null;
    rel('property_has_tax', p, ent(`tax_${++tn}`, {
      source_http_request: reqOf(key), request_identifier: id, tax_year: year,
      property_assessed_value_amount: vals.assessed, property_building_amount: vals.building, property_market_value_amount: vals.market,
      school_taxable_value_amount: vals.school, property_taxable_value_amount: vals.taxable, county_taxable_value_amount: vals.taxable,
      ...(land != null ? { property_land_amount: land } : {}), ...TAX_NULLS,
    }));
  }

  // ---------- sales history and deeds (sales file, record 00003) ----------
  const salesReq = reqOf('sales');
  const seen = new Set(); const transfers = [];
  for (const line of saleRecords(sales?.sales)) {
    if (!line.startsWith('00003')) continue;
    const s = (k) => str(saleField(line, k));
    const ins = s('instrument');
    if (ins && NOT_A_TRANSFER.has(ins)) { bump(stats, 'sale_skip_plat_book'); continue; }
    const dk = [s('book'), s('page'), ins, s('date'), s('price')].map((x) => x ?? '').join('|');
    if (seen.has(dk)) { bump(stats, 'sale_skip_duplicate'); continue; }
    seen.add(dk);
    const date = usDate(s('date'), SALES_FILE_DATE);
    const pr = s('price');
    const price = pr && /^[0-9]+$/.test(pr) && Number(pr) > 0 ? Number(pr) : null;
    const book = strip0(s('book')), page = strip0(s('page'));
    const deed = book && page ? { book, page, ...(ins && DEED_TYPE[ins] ? { deed_type: DEED_TYPE[ins] } : {}) } : null;
    if (deed && !deed.deed_type) bump(stats, `deed_type_unmapped_${ins || 'blank'}`);
    if (!date && price == null && !deed) { bump(stats, 'sale_skip_empty'); continue; }
    transfers.push({ date, price, deed });
  }
  const owners = records(lines, '00003').sort((a, b) => Number(a[2]) - Number(b[2])).map((f) => f.slice(3).join('|'));
  const parsed = [];
  for (const raw of owners) {
    const o = owner(raw);
    bump(stats, `owner_${o?.kind ?? (str(raw) ? 'unparsed' : 'none')}`);
    if (o && !parsed.some((x) => JSON.stringify(x) === JSON.stringify(o))) parsed.push(o);
  }
  // The current owners go on the newest dated transfer; with no dated transfer, on one undated transfer (as the
  // statewide conversion did), so that the owners are kept.
  let ownerIdx = -1;
  transfers.forEach((t, i) => { if (t.date && (ownerIdx < 0 || t.date > transfers[ownerIdx].date)) ownerIdx = i; });
  if (ownerIdx < 0 && parsed.length) { transfers.push({ date: null, price: null, deed: null }); ownerIdx = transfers.length - 1; bump(stats, 'owner_on_undated_transfer'); }
  const shNames = transfers.map((t, i) => {
    const sh = ent(`sales_history_${i + 1}`, { source_http_request: salesReq, request_identifier: id, ownership_transfer_date: t.date, ...(t.price != null ? { purchase_price_amount: t.price } : {}) });
    rel('property_has_sales_history', p, sh);
    if (t.deed) rel('sales_history_has_deed', sh, ent(`deed_${i + 1}`, { source_http_request: salesReq, request_identifier: id, ...t.deed }));
    return sh;
  });
  bump(stats, `transfers_${transfers.length > 20 ? '20+' : transfers.length}`);

  // ---------- owners and their mailing address (roll 00003, 00001) ----------
  const mailCity = f1('mailCity')?.toUpperCase() ?? null, mailState = f1('mailState')?.toUpperCase() ?? null;
  const mailStreet = [f1('mail1'), f1('mail2')].filter(Boolean);
  const mail = mailStreet.length ? {
    ...base,
    unnormalized_address: [...mailStreet, mailCity, [mailState, zip5(f1('mailZip'))].filter(Boolean).join(' ')].filter(Boolean).join(', '),
    ...(mailCity && /^[A-Z\s\-']+$/.test(mailCity) ? { city_name: mailCity } : {}),
  } : null;
  let mailName = null; let pn = 0, cn = 0;
  for (const o of parsed) {
    const name = o.kind === 'company' ? `company_${++cn}` : `person_${++pn}`;
    ent(name, o.kind === 'company'
      ? { ...base, name: o.name, sunbiz_document_number: null }
      : { ...base, first_name: o.first_name, last_name: o.last_name, middle_name: o.middle_name, prefix_name: null, suffix_name: o.suffix_name, birth_date: null, us_citizenship_status: null, veteran_status: null });
    rel(`sales_history_has_${o.kind}`, shNames[ownerIdx], name);
    if (mail) { mailName ??= ent('mailing_address_1', mail); rel(`${o.kind}_has_mailing_address`, name, mailName); }
  }

  // ---------- structure ----------
  if (bldgs.length) rel('property_has_structure', p, ent('structure', { ...base, ...nulls(STRUCTURE_NULLS), number_of_buildings: bldgs.length }));
  return { entities, relationships, stats };
}

export async function handler(ctx) {
  const meta = ctx.input.captures || {};
  const listed = (meta.captures || []).map((c) => c.name);
  const prop = meta.property;
  if (!prop || !prop.seed) throw new Error('captures.json has no property description');
  if (prop.seed.request_identifier !== ctx.input.request_identifier) throw new Error(`captures.json is for ${prop.seed.request_identifier}, not ${ctx.input.request_identifier}`);
  const read = async (name) => {
    if (!listed.includes(name)) return null;
    const c = JSON.parse(await ctx.readCapture(name));
    if (c.parcel_identifier !== prop.key) throw new Error(`capture ${name} is for ${c.parcel_identifier}, not ${prop.key}`);
    return c;
  };
  const roll = await read(ROLL);
  const sales = await read(SALES);
  const pv = meta.provenance || {};
  const urls = { roll_2026: pv[ROLL]?.roll_2026?.request_url ?? null, roll_2025: pv[ROLL]?.roll_2025?.request_url ?? null, sales: pv[SALES]?.sales?.request_url ?? null };
  const { entities, relationships, stats } = buildGroup(prop, roll, sales, urls);
  for (const e of entities) await ctx.writeJson(e.name, e.obj);
  for (const r of relationships) await ctx.writeRelationship(r);
  if (ctx.logger && ctx.logger.info) ctx.logger.info(JSON.stringify({ parcel: prop.key, stats }));
}
