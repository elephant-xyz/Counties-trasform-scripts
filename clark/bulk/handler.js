// Clark County, NV (clark-nv): per-parcel County handler for `elephant-cli package`, from the raw Clark County Assessor
// sources archived in Oracle prepare (see README.md). Self-contained ES module: no network, no filesystem, no imports.
// Never reads a published Atlas group.
//
// Input (one zip per parcel, written by split.mjs):
//   parcel.json, address.json, source_http_request.json   the Seed (the published Seed when the split had it) and its request
//   captures.json   { captures: [{name, path}], provenance: { <source>: {...} }, property: {...} }
//   captures/assessor-parcels-<OID>.json     one polygon row of GISMO/AssessorMapv2 layer 1: { parcel_identifier, request_url, attributes, geometry }
//   captures/assessor-roll-<OBJECTID>.json   one row of Accela/AccelaPoints layer 0:       { parcel_identifier, request_url, attributes }
//   captures/assessor-parcel-page.html       the Assessor's parcel detail page (ParcelDetail.aspx), as served
//
// Rules: the rules Atlas NV/clark was built with (county-repair-job transforms/clark-nv/transform.mjs, the Nov 2026
// publish): property type / usage from the polygon's Label_Class, build status from the roll's improvement value, legal
// description and site address from the roll, lot from ASSR_ACRES, the polygons, land / improvement / exempt values.
// Added: the last sale from the parcel detail page (the only free sale source). Not written: owners and mailing
// addresses (in the roll, held back by decision), building details (on the page; a later step).
export const config = { timeoutMs: 60000 };

// === BEGIN GENERATED _shared/address-repair (sync.mjs) ===
// master sha256 8c3227868600680f828222556345beff7f063a6d61d056121771c8a0a886dd1f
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
// Two-letter county forms (Mecklenburg NC writes "TORRENCE CHAPEL ESTATES CR", "RIVER CROSSING BV", "WYNFIELD CREEK PY").
// They are tried only for a text the rules above cannot parse, so no address that parses today changes ("MOCK CR"
// stays the name MOCK CR), and only as the street's last word, not right after a number, so a county road ("CR 23D",
// "SMITH CR 12", "OAK ST 140 CR") never reads as one, nor one that repeats the suffix before it ("RIFLEMAN TRL TL").
const TWO_LETTER_SUFFIX = new Map([['CR', 'Cir'], ['BV', 'Blvd'], ['PY', 'Pkwy'], ['TL', 'Trl']].filter(([, a]) => ALLOWED_SUFFIX.has(a)));
const suffixAt = (toks, i, twoLetter) => SUFFIX.has(toks[i])
  || (twoLetter && TWO_LETTER_SUFFIX.has(toks[i]) && i === toks.length - 1 && !/^\d+$/.test(toks[i - 1])
    && SUFFIX.get(toks[i - 1]) !== TWO_LETTER_SUFFIX.get(toks[i]));
const suffixOf = (t) => SUFFIX.get(t) ?? TWO_LETTER_SUFFIX.get(t);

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
  const r = parseOne(text, hint, false);
  if (r.status !== 'reason' || r.reason !== 'UNPARSEABLE') return r;
  const again = parseOne(text, hint, true);
  return again.status === 'parsed' ? again : r;
}

function parseOne(text, hint, twoLetter) {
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
  const dirIsName = toks[0] in DIR_WORDS && suffixAt(toks, 1, twoLetter) && !toks.slice(2).some((_, j) => suffixAt(toks, j + 2, twoLetter));
  if (DIRS.has(d0) && toks.length >= 2 && !dirIsName) { pre = d0; toks.shift(); }

  // Numbered routes ("US HIGHWAY 27", "STATE ROAD 50", "FM 1826"): the whole thing is the name.
  const ROUTE = /^((US|STATE|COUNTY|SR|CR|FM|RM|RR|I|INTERSTATE|OLD) )*(HIGHWAY|HWY|ROAD|RD|ROUTE|RTE|FM|SR|CR)\s+\d+[A-Z]?$/;
  const lastTok = DIR_WORDS[toks[toks.length - 1]] ?? toks[toks.length - 1];
  const routeToks = toks.length >= 2 && DIRS.has(lastTok) ? toks.slice(0, -1) : toks;
  const isRoute = ROUTE.test(routeToks.join(' '));

  // Rightmost suffix with a name before it.
  let sIdx = -1;
  if (!isRoute) for (let i = toks.length - 1; i >= 1; i--) if (suffixAt(toks, i, twoLetter)) { sIdx = i; break; }
  let suffix = null, post = null, nameToks = toks;
  if (sIdx >= 1) {
    suffix = suffixOf(toks[sIdx]);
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

export const COUNTY = 'clark-nv';
export const PARCELS = 'assessor-parcels';
export const ROLL = 'assessor-roll';
export const PAGE = 'assessor-parcel-page';
export const ANCHOR = 'seed-anchor';

// ===================================== small helpers =====================================
const str = (v) => (v == null ? null : String(v).replace(/\s+/g, ' ').trim() || null);
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const money = (v) => (num(v) != null && v >= 0 ? Math.round(v * 100) / 100 : null);
const nulls = (keys) => Object.fromEntries(keys.map((k) => [k, null]));
const bump = (stats, key, n = 1) => { stats[key] = (stats[key] || 0) + n; };

/** A request URL with its query string -> lexicon request form (no query string in `url`). */
export function requestOf(sourceUrl, method = 'GET') {
  const u = new URL(sourceUrl);
  const mv = {};
  for (const [k, v] of u.searchParams) (mv[k] ??= []).push(v);
  return { method, url: `${u.origin}${u.pathname}`, multiValueQueryString: mv };
}

// ===================================== Seed =====================================
/** ZIP as the published Seed wrote it: 5 digits (or ZIP+4), else none ("0" and other invalid ZIPs dropped). */
const zip5 = (zip) => { const z = str(zip); return z && /^\d{5}(-\d{4})?$/.test(z) ? z.slice(0, 5) : null; };

/** The roll row a parcel is described by when it has several (one per owner row): the primary parcel row first. */
export function primary(rows) {
  if (!rows?.length) return null;
  return rows.find((r) => r.attributes.primaryParcelFlag === 'Y' && r.attributes.isPrimary === 'Y')
    ?? rows.find((r) => r.attributes.primaryParcelFlag === 'Y') ?? rows[0];
}

/** The Seed address the Nov 2026 publish wrote from a roll row (null when the row has no site address). */
export function seedAddress(a) {
  const street = str(a?.address), city = str(a?.city), zip = zip5(a?.zip);
  return {
    unnormalized_address: street ? [street, city, ['NV', zip].filter(Boolean).join(' ')].filter(Boolean).join(', ') : null,
    ...(street ? { state_code: 'NV', country_code: 'US' } : {}),
    ...(street && city && /^[A-Z\s\-']+$/.test(city) ? { city_name: city } : {}),
    ...(street && zip ? { postal_code: zip } : {}),
  };
}

/**
 * The Seed of a parcel with no published Seed (new since the publish): parcel = APN, address from the primary roll row
 * (as published), request = the polygon page (the published Seeds cite the polygon layer for the parcel).
 */
export function seedFiles({ parcel_identifier, polygons, roll }) {
  const first = polygons?.[0];
  if (!first) throw new Error(`${parcel_identifier}: no polygon row`);
  return { parcel: { parcel_identifier }, address: seedAddress(primary(roll)?.attributes), request: requestOf(first.request_url) };
}

// ===================================== property class (Label_Class) =====================================
// Label_Class is the polygon layer's coded-value domain (the 200/800 pairs are the map scale). kind 'platted':
// classified by improvement value; the others carry a fixed type.
export const LABEL = {
  701: { name: 'Acreage', kind: 'platted' },
  702: { name: 'Acreage', kind: 'platted' },
  703: { name: 'Sub/Platted Parcel', kind: 'platted' },
  704: { name: 'Sub/Platted Parcel', kind: 'platted' },
  811: { name: 'Sub/Platted Acreage Parcel', kind: 'platted' },
  812: { name: 'Sub/Platted Acreage Parcel', kind: 'platted' },
  705: { name: 'Residential Condo Boundary', property_type: 'ResidentialCommonElementsAreas', property_usage_type: 'ResidentialCommonElementsAreas' },
  707: { name: 'Residential Condo Unit Parcel', property_type: 'Condominium', property_usage_type: 'Residential' },
  721: { name: 'Common Area Parcel', property_type: 'ResidentialCommonElementsAreas', property_usage_type: 'ResidentialCommonElementsAreas' },
  722: { name: 'Common Area Parcel', property_type: 'ResidentialCommonElementsAreas', property_usage_type: 'ResidentialCommonElementsAreas' },
  801: { name: 'Commercial Air Space', property_type: 'Unit', property_usage_type: 'Commercial' },
  802: { name: 'Commercial Air Space', property_type: 'Unit', property_usage_type: 'Commercial' },
  803: { name: 'Commercial Condo Boundary', property_type: 'LandParcel', property_usage_type: 'Commercial' },
  805: { name: 'Commercial Condo Unit', property_type: 'Unit', property_usage_type: 'Commercial' },
  807: { name: 'Commercial Ground', property_type: 'LandParcel', property_usage_type: 'Commercial' },
  808: { name: 'Commercial Ground', property_type: 'LandParcel', property_usage_type: 'Commercial' },
  723: { name: 'Railroad Parcel', property_type: 'LandParcel', property_usage_type: 'Railroad' },
  724: { name: 'Railroad Parcel', property_type: 'LandParcel', property_usage_type: 'Railroad' },
  713: { name: 'Subsurface', property_type: 'LandParcel' },
  714: { name: 'Subsurface', property_type: 'LandParcel' },
  715: { name: 'Trail Parcel', property_type: 'LandParcel' },
  716: { name: 'Trail Parcel', property_type: 'LandParcel' },
  717: { name: 'Private Drive Parcel', property_type: 'LandParcel' },
  718: { name: 'Private Drive Parcel', property_type: 'LandParcel' },
  719: { name: 'Flood Control Parcel', property_type: 'LandParcel' },
  720: { name: 'Flood Control Parcel', property_type: 'LandParcel' },
  725: { name: 'Road Parcel', property_type: 'LandParcel' },
  726: { name: 'Road Parcel', property_type: 'LandParcel' },
  727: { name: 'Water Parcel', property_type: 'LandParcel' },
  728: { name: 'Water Parcel', property_type: 'LandParcel' },
  813: { name: 'General Use Easement', property_type: 'LandParcel' },
  814: { name: 'General Use Easement', property_type: 'LandParcel' },
};

export function classify(p, a, stats = {}) {
  const code = num(p?.Label_Class);
  const L = LABEL[code];
  if (!L) bump(stats, `label_class_unmapped_${code}`);
  const improved = num(a?.improvedValue);
  const out = { property_type: 'LandParcel' };
  if (L?.property_type) out.property_type = L.property_type;
  if (L?.property_usage_type) out.property_usage_type = L.property_usage_type;
  // The improvement value is the only build signal: > 0 improved, 0 vacant, no roll row: not set.
  if (improved != null) out.build_status = improved > 0 ? 'Improved' : 'VacantLand';
  if (L?.kind === 'platted' && improved === 0) out.property_type = 'VacantLand';
  return out;
}

// ===================================== geometry =====================================
/**
 * The outer rings of an Esri JSON polygon (outSR 4326) as the published geometries: the published group was built
 * from the same layer as GeoJSON, whose outer rings run counter-clockwise; Esri outer rings run clockwise, holes
 * counter-clockwise. So: every clockwise ring, reversed; holes dropped (the publish kept outer rings only).
 */
export function outerRings(geometry) {
  const rings = Array.isArray(geometry?.rings) ? geometry.rings : [];
  const out = [];
  for (const ring of rings) {
    if (!Array.isArray(ring) || ring.length < 3) continue;
    let s = 0;
    for (let i = 0; i < ring.length; i++) { const [x1, y1] = ring[i], [x2, y2] = ring[(i + 1) % ring.length]; s += x1 * y2 - x2 * y1; }
    if (s >= 0) continue; // counter-clockwise in Esri JSON: a hole
    out.push([...ring].reverse().map(([lon, lat]) => ({ latitude: lat, longitude: lon })));
  }
  return out;
}

// ===================================== parcel detail page =====================================
const MONTHS = { JAN: '01', FEB: '02', MAR: '03', APR: '04', MAY: '05', JUN: '06', JUL: '07', AUG: '08', SEP: '09', OCT: '10', NOV: '11', DEC: '12' };
const decode = (s) => s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, ' ');
/** The text of `<span id="<id>">…</span>` on the page, or null. */
export function span(html, id) {
  const m = html.match(new RegExp(`<span id="${id}">([\\s\\S]*?)</span>`));
  return m ? str(decode(m[1].replace(/<[^>]*>/g, ' '))) : null;
}
/** "Oct 16 2015" -> 2015-10-16 (null when not a real date). */
export function pageDate(v) {
  const m = str(v)?.match(/^([A-Za-z]{3})\s+(\d{1,2})\s+(\d{4})$/);
  const mm = m && MONTHS[m[1].toUpperCase()];
  if (!mm) return null;
  const iso = `${m[3]}-${mm}-${m[2].padStart(2, '0')}`;
  const d = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === iso && iso >= '1900-01-01' ? iso : null;
}

/**
 * The last sale on the parcel detail page: price (lblSalePrice), month/year (lblSaleDate), sale type (lblSaleType).
 * The page gives the sale's month and year only; the exact date is the recording date of the current owner's deed
 * (lblRecDate) when it falls in that month (the Assessor's sale date is the recording date), else none. Returns null
 * when the page has no sale, or says "No record found".
 */
export function lastSale(html, stats = {}) {
  if (!html || !/id="lblParcel"/.test(html)) { bump(stats, 'page_no_parcel_record'); return null; }
  const price = str(span(html, 'lblSalePrice'));
  const month = span(html, 'lblSaleDate')?.match(/^(\d{1,2})\/(\d{4})$/);
  const type = span(html, 'lblSaleType');
  const rec = pageDate(span(html, 'lblRecDate'));
  const amount = price && /^\d+(\.\d+)?$/.test(price.replace(/,/g, '')) ? Number(price.replace(/,/g, '')) : null;
  const ym = month ? `${month[2]}-${month[1].padStart(2, '0')}` : null;
  if (!ym && amount == null) { bump(stats, 'page_no_sale'); return null; }
  const date = ym && rec && rec.slice(0, 7) === ym ? rec : null;
  bump(stats, date ? 'sale_date_from_recording' : 'sale_date_month_only');
  return { date, price: amount != null && amount > 0 ? amount : null, type };
}

// ===================================== site address (address_1) =====================================
/**
 * The structured site address of the County group: the Seed's unnormalized address split by the shared
 * _shared/address-repair rules (the Seed's address entity stays as it is, so the property ID does not change), as the
 * generic bulk handler does for today's publish (repairSiteAddress). None when the Seed has no site address, the text
 * does not parse, or a condo-like property's address has no unit. City, state and ZIP come from the Seed when the text
 * has none.
 */
export function siteAddress(seedAddr, prop, request, stats = {}) {
  if (!seedAddr || !seedAddr.unnormalized_address) { bump(stats, 'address_repair_reason_NO_SITE_ADDRESS'); return null; }
  const parsed = parseAddress(seedAddr.unnormalized_address, { city: seedAddr.city_name, state: seedAddr.state_code });
  if (parsed.status !== 'parsed') { bump(stats, `address_repair_reason_${parsed.reason}`); return null; }
  if (unitRequired({ propertyType: prop?.property_type, ownershipEstateType: prop?.ownership_estate_type, homesAtStreetAddress: 1 }) && !parsed.fields.unit_identifier) {
    bump(stats, 'address_repair_reason_UNIT_REQUIRED_NOT_FOUND'); return null;
  }
  const f = { ...parsed.fields };
  for (const k of ['city_name', 'state_code', 'postal_code']) {
    if (!f[k] && seedAddr[k] && !schemaProblem({ ...f, [k]: seedAddr[k] })) f[k] = seedAddr[k];
  }
  bump(stats, 'address_repaired');
  return {
    source_http_request: request, ...f,
    ...(seedAddr.county_name ? { county_name: seedAddr.county_name } : {}),
    ...(seedAddr.municipality_name ? { municipality_name: seedAddr.municipality_name } : {}),
    country_code: seedAddr.country_code || 'US',
    route_number: seedAddr.route_number ?? null, township: seedAddr.township ?? null, range: seedAddr.range ?? null,
    section: seedAddr.section ?? null, block: seedAddr.block ?? null,
  };
}
const propObj = (entities, name) => entities.find((e) => e.name === name)?.obj;

// ===================================== County group =====================================
const LOT_NULLS = ['lot_length_feet', 'lot_width_feet', 'landscaping_features', 'view', 'fencing_type', 'fence_height',
  'fence_length', 'driveway_material', 'driveway_condition', 'lot_condition_issues'];

/**
 * The County group of one parcel. prop: captures.json `property`; polygons / roll: the parcel's capture rows; page: the
 * detail page HTML or null. Entities carry their request as `source_http_request` until linkRequests() turns it into a
 * link. The Seed's own entities are `parcel` and `address`.
 */
export function buildGroup(prop, polygons, roll, page, pageUrl, stats = {}, seedRequest = null, seedAddr = null) {
  const entities = []; const relationships = []; const rc = {};
  const ent = (name, obj) => { entities.push({ name, obj }); return name; };
  const rel = (type, from, to) => { rc[type] = (rc[type] || 0) + 1; relationships.push({ type, name: `relationship_${type}_${rc[type]}`, from, to }); };
  const id = prop.key;
  const poly = polygons?.[0];
  if (!poly) throw new Error(`${id}: no polygon row`);
  if (polygons.length > 1) bump(stats, 'several_polygon_rows');
  const p = poly.attributes;
  const acc = primary(roll);
  const a = acc?.attributes ?? null;
  const gisReq = requestOf(poly.request_url);
  const accReq = acc ? requestOf(acc.request_url) : gisReq;
  bump(stats, a ? (roll.length > 1 ? 'roll_rows_several' : 'roll_row_one') : 'roll_row_none');

  // ---------- property ----------
  const cls = classify(p, a, stats);
  const prp = ent('property', {
    source_http_request: accReq, parcel_identifier: prop.seed.parcel_identifier,
    property_type: cls.property_type,
    property_legal_description_text: str(a?.legalDesc),
    ...(cls.property_usage_type ? { property_usage_type: cls.property_usage_type } : {}),
    ...(cls.build_status ? { build_status: cls.build_status } : {}),
  });
  rel('property_has_parcel', prp, 'parcel');
  // ---------- address_1: the Seed's site address, structured ----------
  const site = siteAddress(seedAddr, propObj(entities, prp), prop.seed.address_request || accReq, stats);
  if (site) rel('property_has_address', prp, ent('address_1', site));

  // ---------- lot: assessor acres (ASSR_ACRES) ----------
  const acres = num(p.ASSR_ACRES) > 0 ? Math.round(p.ASSR_ACRES * 10000) / 10000 : null;
  if (acres === 0) bump(stats, 'lot_sliver_area_null');
  if (acres != null) {
    rel('property_has_lot', prp, ent('lot', {
      // A sliver (e.g. 0.00004 acres) rounds to 0 acres and under 1 sq ft: the area is left null, as published.
      source_http_request: gisReq, ...nulls(LOT_NULLS), lot_size_acre: acres, lot_area_sqft: Math.round(acres * 43560) >= 1 ? Math.round(acres * 43560) : null,
      lot_type: acres > 0.25 ? 'GreaterThanOneQuarterAcre' : 'LessThanOrEqualToOneQuarterAcre',
    }));
  } else bump(stats, 'lot_none');

  // ---------- geometry: the outer rings of every polygon row ----------
  let gn = 0;
  for (const row of polygons) {
    for (const polygon of outerRings(row.geometry)) rel('parcel_has_geometry', 'parcel', ent(`geometry_${++gn}`, { source_http_request: requestOf(row.request_url), polygon }));
  }
  if (!gn) bump(stats, 'geometry_none');

  // ---------- tax: land, improvement, exempt amounts as the roll prints them (year and basis not stated) ----------
  const land = money(a?.landValue), bldg = money(a?.improvedValue), exempt = money(a?.exemptValue);
  if (a && (land != null || bldg != null)) {
    rel('property_has_tax', prp, ent('tax_1', {
      source_http_request: accReq, tax_year: null, property_land_amount: land, property_building_amount: bldg,
      ...(exempt != null && exempt > 0 ? { property_exemption_amount: exempt } : {}),
      monthly_tax_amount: null, period_start_date: null, period_end_date: null,
    }));
  }

  // ---------- last sale (parcel detail page) ----------
  if (page != null) {
    const sale = lastSale(page, stats);
    if (sale && (sale.date || sale.price != null)) {
      rel('property_has_sales_history', prp, ent('sales_history_1', {
        source_http_request: requestOf(pageUrl), ownership_transfer_date: sale.date,
        ...(sale.price != null ? { purchase_price_amount: sale.price } : {}),
      }));
    }
  } else bump(stats, 'page_none');

  return { ...linkRequests({ entities, relationships }, seedRequest || prop.seed.request), stats };
}

// ===================================== source requests (lexicon #225) =====================================
// An entity's request is not one of its fields since lexicon #225: linkRequests() writes each distinct request once
// as source_http_request_<n> and links every entity to its request with <class>_has_source_http_request. The Seed's
// entities (parcel, address) are linked to the Seed's request, the input's source_http_request.json.
const REQUEST_CLASSES = new Set(['address', 'geometry', 'lot', 'parcel', 'property', 'sales_history', 'tax']);
export function requestClassOf(name) {
  const cls = name.replace(/(_\d+)+$/, '');
  if (!REQUEST_CLASSES.has(cls)) throw new Error(`no source_http_request relationship for entity ${name}`);
  return cls;
}
export function linkRequests({ entities, relationships }, seedRequest, seedNames = ['parcel', 'address']) {
  const out = []; const rels = [...relationships]; const ids = new Map(); const requests = []; const rc = {};
  const link = (name, req) => {
    const key = JSON.stringify(req);
    if (!ids.has(key)) { ids.set(key, `source_http_request_${ids.size + 1}`); requests.push({ name: ids.get(key), obj: req }); }
    const type = `${requestClassOf(name)}_has_source_http_request`;
    rc[type] = (rc[type] || 0) + 1;
    rels.push({ type, name: `relationship_${type}_${rc[type]}`, from: name, to: ids.get(key) });
  };
  if (seedRequest) for (const n of seedNames) link(n, seedRequest);
  for (const { name, obj } of entities) {
    if ('request_identifier' in obj) throw new Error(`entity ${name} has a request_identifier`);
    const { source_http_request: req, ...fields } = obj;
    out.push({ name, obj: fields });
    if (req) link(name, req);
  }
  return { entities: [...out, ...requests], relationships: rels };
}

export async function handler(ctx) {
  const meta = ctx.input.captures || {};
  const listed = meta.captures || [];
  const prop = meta.property;
  if (!prop || !prop.seed) throw new Error('captures.json has no property description: this zip was not written by clark/bulk/split.mjs (re-split the parcel before rerunning it)');
  const pid = ctx.input.parcel && ctx.input.parcel.parcel_identifier;
  if (prop.seed.parcel_identifier !== pid) throw new Error(`captures.json is for ${prop.seed.parcel_identifier}, not ${pid}`);
  const rows = async (source) => {
    const out = [];
    for (const c of listed.filter((x) => x.source === source)) {
      const row = JSON.parse(await ctx.readCapture(c.name));
      if (row.parcel_identifier !== prop.key) throw new Error(`capture ${c.name} is for ${row.parcel_identifier}, not ${prop.key}`);
      out.push(row);
    }
    return out;
  };
  const polygons = await rows(PARCELS);
  const roll = await rows(ROLL);
  const pageCap = listed.find((x) => x.source === PAGE);
  const page = pageCap ? await ctx.readCapture(pageCap.name) : null;
  const pageUrl = pageCap ? meta.provenance?.[PAGE]?.request_url ?? null : null;
  if (pageCap && !pageUrl) throw new Error('captures.json has a parcel page but no provenance request_url for it');
  const { entities, relationships, stats } = buildGroup(prop, polygons, roll, page, pageUrl, {}, ctx.input.source_http_request || null, ctx.input.address || null);
  for (const e of entities) await ctx.writeJson(e.name, e.obj);
  for (const r of relationships) await ctx.writeRelationship(r);
  if (ctx.logger && ctx.logger.info) ctx.logger.info(JSON.stringify({ parcel: prop.key, stats }));
}
