// Harris County, TX (harris-tx): per-parcel County handler for `elephant-cli package` (Transform's elephant engine),
// built from the raw Harris Central Appraisal District (HCAD) files archived in Oracle prepare:
//   s3://elephant-oracle-prepare/prepare/tx/harris/hcad-real-acct-owner/bulk/<captureId>/
//     real_acct.txt.gz                  real_acct.txt of Real_acct_owner.zip: one row per real property account
//     hcad-permits.txt.gz               permits.txt of Real_acct_owner.zip: permits and HCAD field checks per account
//     parcel_tieback.txt.gz             parcel_tieback.txt of Real_acct_owner.zip: account-to-account ties
//     desc_r_12_real_jurisdictions.txt  HCAD's jurisdiction code table (the codes in real_acct `jurs`)
// harris/bulk/split.mjs writes one input zip per account: the Seed (parcel.json, address.json, built by seedFiles
// below, so the split and the handler always agree), captures.json and captures/hcad-real-acct-owner.json holding
// that account's verbatim rows of every file above. No network, no filesystem: the sandbox gives the handler its
// input and the write calls only.
//
// Rules ported from harris/transform/harris-tx/transform.mjs (the converter of the County group published on
// Atlas, PRs 161 and 189; branch harris-oracle-code) and harris/transform/harris-tx-permits/transform.mjs (Permits
// v1, Atlas 165): Seed, property, lot and tax exactly as published; permits as property_improvement with the v1
// rules. Added from the same files: the 2025 values (prior_* columns) as a second tax row, and the account's taxing
// jurisdictions (jurs + desc_r_12) as tax_jurisdiction linked from the 2026 tax row.
// Not in the archived capture, so not written: owners (owners.txt), dated sales and deeds (deeds.txt) and parcel
// polygons (GIS Parcels.zip); see harris/bulk/README.md.
// Then the Seed's unnormalized site address is split by the synced _shared/address-repair rules into a structured
// address_1 linked from property_has_address (the Seed itself is never rewritten).

export const config = { timeoutMs: 60000 };

// === BEGIN GENERATED _shared/address-repair (sync.mjs) ===
// master sha256 dbbdc14fbbde5a8da9fe07a34fef584b78e72992e44372ed4dea4e66f72a5658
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
const STATE_CODES = 'AL|AK|AZ|AR|CA|CO|CT|DE|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY|DC';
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
  // A state's own route ("NC HWY 210", "SC HIGHWAY 72") is a numbered route too, not street NC + unit 210.
  const ROUTE = new RegExp('^((US|STATE|COUNTY|SR|CR|FM|RM|RR|I|INTERSTATE|OLD|' + STATE_CODES + ') )*(HIGHWAY|HWY|ROAD|RD|ROUTE|RTE|FM|SR|CR)\\s+\\d+[A-Z]?$');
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
// === END GENERATED _shared/address-repair ===// === END GENERATED _shared/address-repair ===

export const SOURCE = 'hcad-real-acct-owner';

// ===================================== helpers =====================================
export const str = (v) => (v == null ? null : String(v).replace(/\s+/g, ' ').trim() || null);
export const num = (v) => { const s = str(v); return s == null || !Number.isFinite(Number(s)) ? null : Number(s); };
const bump = (stats, key, n = 1) => { stats[key] = (stats[key] || 0) + n; };

// A static file GET: the URL as recorded in the receipt, no query string (as the published group has it).
export function sourceRequest(url) {
  const u = new URL(url);
  if (u.search) throw new Error(`unexpected query string in ${url}`);
  return { method: 'GET', url: `${u.origin}${u.pathname}` };
}

// MM/DD/YYYY -> YYYY-MM-DD; HCAD's empty date (12/30/1899) and anything unparseable -> null.
export function day(s) {
  const m = str(s) && str(s).match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!m || m[3] === '1899') return null;
  const iso = `${m[3]}-${m[1]}-${m[2]}`;
  const d = new Date(`${iso}T00:00:00Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== iso ? null : iso;
}

// ===================================== Seed =====================================
// The Seed as the published conversion wrote it (engine.mjs propertyCore): the site address is kept only when HCAD
// gives a street number; "0 <STREET>" (no situs number) and blank situs keep a null unnormalized_address. Since
// lexicon #225 the Seed's request is not a field of parcel/address: it is returned as `request`, which the split
// writes as the input's source_http_request.json.
export function seedFiles(a, req) {
  const id = str(a.acct);
  const strNum = str(a.str_num);
  const site1 = str(a.site_addr_1), city = str(a.site_addr_2), zip = str(a.site_addr_3);
  const hasStreet = !!(site1 && strNum && strNum !== '0' && !/^0\b/.test(site1));
  const unit = str(a.str_unit);
  const zip5 = zip && /^\d{5}$/.test(zip) ? zip : null;
  const address = hasStreet ? {
    unnormalized_address: [site1, city, ['TX', zip5].filter(Boolean).join(' ')].filter(Boolean).join(', '),
    ...(city && /^[A-Z\s\-']+$/.test(city) ? { city_name: city } : {}),
    ...(zip5 ? { postal_code: zip5 } : {}),
    state_code: 'TX', country_code: 'US',
    ...(unit ? { unit_identifier: unit } : {}),
  } : { unnormalized_address: null };
  return { parcel: { parcel_identifier: id }, address, hasStreet, request: req };
}

// ===================================== property =====================================
// state_class (HCAD desc_r_01_state_class) -> property fields, as published.
const VACANT = { property_type: 'VacantLand', build_status: 'VacantLand' };
export const STATE_CLASS = {
  A1: { property_type: 'SingleFamily', property_usage_type: 'Residential' }, // Residential, Single-Family
  A2: { property_type: 'MobileHome', property_usage_type: 'Residential', structure_form: 'MobileHome' }, // Mobile Homes
  A3: { property_type: 'MiscellaneousResidential', property_usage_type: 'Residential' }, // Auxiliary Buildings
  A4: { property_type: 'SingleFamily', property_usage_type: 'Residential', structure_form: 'SingleFamilySemiDetached' }, // 1/2 Duplex
  B1: { property_type: 'MultipleFamily', property_usage_type: 'Residential' }, // Multi-Family
  B2: { property_type: 'Duplex', property_usage_type: 'Residential', structure_form: 'Duplex', number_of_units: 2, number_of_units_type: 'Two' },
  B3: { property_type: '3Units', property_usage_type: 'Residential', structure_form: 'Triplex', number_of_units: 3, number_of_units_type: 'Three' },
  B4: { property_type: 'MultipleFamily', property_usage_type: 'Residential' }, // Four- or More-Family
  C1: { ...VACANT }, // Vacant Lots/Tracts (In City)
  C2: { ...VACANT, property_usage_type: 'Commercial' }, // Vacant Commercial
  C3: { ...VACANT }, // Vacant Lots/Tracts (Not in City)
  '1D': { property_type: 'LandParcel', property_usage_type: 'Agricultural' }, // Qualified Agricultural Land
  '1D1': { property_type: 'LandParcel', property_usage_type: 'Agricultural' },
  TMBR: { property_type: 'LandParcel', property_usage_type: 'TimberLand' }, // Qualified Ag (timber)
  D2: { property_type: 'LandParcel', property_usage_type: 'Agricultural' }, // Unqualified Agricultural Land
  E1: { property_type: 'LandParcel', property_usage_type: 'Agricultural' }, // Farm & Ranch Improved
  F1: { property_type: 'LandParcel', property_usage_type: 'Commercial' },
  F2: { property_type: 'LandParcel', property_usage_type: 'Industrial' },
  G1: { property_type: 'LandParcel', ownership_estate_type: 'SubsurfaceRights' }, // Minerals
  G2: { property_type: 'LandParcel', ownership_estate_type: 'SubsurfaceRights' }, // Other Mineral Reserves
  HH: { property_type: 'LandParcel', property_usage_type: 'ReferenceParcel' }, // Subdivision Header
  J1: { property_type: 'LandParcel', property_usage_type: 'Utility' }, // Utility Water Systems
  J2: { property_type: 'LandParcel', property_usage_type: 'Utility' }, // Gas Companies
  J3: { property_type: 'LandParcel', property_usage_type: 'Utility' }, // Electric Companies
  J4: { property_type: 'LandParcel', property_usage_type: 'TelecommunicationsFacility' }, // Telephone Companies
  J5: { property_type: 'LandParcel', property_usage_type: 'Railroad' },
  J6: { property_type: 'LandParcel', property_usage_type: 'Utility' }, // Pipelines
  M3: { property_type: 'MobileHome', property_usage_type: 'Residential', structure_form: 'MobileHome' }, // Personal Prop. Mobile Home
  O1: { ...VACANT, property_usage_type: 'Residential' }, // Inventory Vacant (developer lots)
  O2: { property_type: 'LandParcel', property_usage_type: 'Residential' }, // Inventory Improved
  U0: { property_type: 'LandParcel', property_usage_type: 'Unknown' },
  X1: { property_type: 'LandParcel', property_usage_type: 'GovernmentProperty' }, // Exempt (Government)
  X2: { property_type: 'LandParcel', property_usage_type: 'NonProfitCharity' }, // Exempt (Charitable)
  X3: { property_type: 'LandParcel', property_usage_type: 'Church' }, // Exempt (Religious)
  X4: { property_type: 'LandParcel', property_usage_type: 'MortuaryCemetery' }, // Exempt (Cemetery)
  X7: { property_type: 'LandParcel' }, // Exempt (Historical)
  XG: { property_type: 'LandParcel', property_usage_type: 'NonProfitCharity' }, // Primarily Performing Charitable Functions
  XJ: { property_type: 'LandParcel', property_usage_type: 'PrivateSchool' }, // Private Schools
  XR: { property_type: 'LandParcel', property_usage_type: 'Utility' }, // Nonprofit Water or Wastewater Corporations
  Z0: { ...VACANT, property_type: 'Condominium', ownership_estate_type: 'Condominium' }, // Condo - Without Improvements
  Z1: { property_type: 'Condominium', property_usage_type: 'Residential', ownership_estate_type: 'Condominium' }, // Apartment Conversion
  Z2: { property_type: 'Townhouse', property_usage_type: 'Residential', structure_form: 'TownhouseRowhouse' }, // Fee Simple Townhouse
  Z3: { property_type: 'Townhouse', property_usage_type: 'Residential', structure_form: 'TownhouseRowhouse', ownership_estate_type: 'Condominium' },
  Z4: { property_type: 'Condominium', property_usage_type: 'Residential', structure_form: 'ApartmentUnit', ownership_estate_type: 'Condominium' },
  Z5: { property_type: 'Condominium', property_usage_type: 'Residential', structure_form: 'ApartmentUnit', ownership_estate_type: 'Condominium' },
};
// Other X* exemption classes (XA, XD, XE, XF, XH, XI, XL, XU, XV ...) carry no usage of their own.
const RESIDENTIAL = /^(A|B|Z[1-5]|M3|E1|O2)/;

export function classify(a) {
  const sc = str(a.state_class);
  const m = sc ? STATE_CLASS[sc] : null;
  const out = { property_type: 'LandParcel', property_usage_type: null, ...(m || {}) };
  const improved = num(a.bld_val) > 0 || num(a.bld_ar) > 0;
  if (improved && out.build_status === 'VacantLand') delete out.build_status; // a "vacant" class with a building: say nothing
  else if (improved && !out.build_status) out.build_status = 'Improved';
  return { fields: out, unmapped: sc && !m ? sc : null };
}

const LOT_NULLS = ['lot_length_feet', 'lot_width_feet', 'landscaping_features', 'view', 'fencing_type', 'fence_height', 'fence_length', 'driveway_material', 'driveway_condition', 'lot_condition_issues'];
const nulls = (keys) => Object.fromEntries(keys.map((k) => [k, null]));

// ===================================== tax jurisdictions =====================================
// jurisdiction_type only where the HCAD name says it; anything else (TIRZ, ESD, PID, education department ...) null.
export function jurisdictionType(name) {
  const n = str(name) || '';
  if (/\bC?ISD\b/.test(n)) return 'Independent School District';
  if (/\bMSD\b/.test(n)) return 'School District';
  if (n === 'HARRIS COUNTY') return 'County';
  if (/^CITY OF /.test(n) || / VILLAGE$/.test(n) || n === 'MISSOURI CITY' || n === 'WEST UNIVERSITY PLACE') return 'Municipal';
  if (/\b(HOSP DIST|HOSPITAL DISTRICT)\b/.test(n)) return 'Hospital District';
  if (/\bPORT OF .* AUTHY\b/.test(n)) return 'Port Authority';
  if (/\b(COLLEGE|COM COL)\b/.test(n)) return 'Community College District';
  if (/\b(M ?U ?D|UD|PUD)\b/.test(n)) return 'Utility District';
  if (/\b(WCID|FWSD)\b/.test(n)) return 'Water District';
  if (/\b(ID|LID|MGMT DIST|MGT DIST|MMD)\b/.test(n)) return 'Improvement District';
  return null;
}

// ===================================== permits =====================================
// HCAD work category (desc_r_19_permit_code) -> [improvement_type, improvement_action | null, extra]; Permits v1 rules.
export const CATEGORY = {
  '07': ['GeneralBuilding', null],            // Extra Features (outbuildings and yard items)
  '08': ['MobileHomeRV', null],               // Tangible (PP) Mobile Home
  '10': ['ResidentialConstruction', 'New'],   // New Dwelling - permit
  '11': ['ResidentialConstruction', null],    // Additions or Remodeling
  '12': ['ResidentialConstruction', 'Repair'], // Repairs (Foundation / GM)
  '13': ['Demolition', 'Remove'],             // Residential Demolition
  '14': ['MobileHomeRV', null],               // RP Mobile Home w/ Land
  '15': ['StructureMove', null],              // Relocation / Bldg Move
  '17': ['GeneralBuilding', 'Repair', { is_disaster_recovery: true }], // Disaster Repair
  '20': ['ResidentialConstruction', null],    // New Condominium Unit
  '21': ['ResidentialConstruction', null],    // Condo addt, rmdl, combine
  '30': ['CommercialConstruction', null],     // New Building
  '31': ['CommercialConstruction', null],     // Addtns, Remodels, Lease Space
  '32': ['SiteDevelopment', null],            // Paving, Parking Lot, Slab
  '33': ['Demolition', 'Remove'],             // Commercial Demolition
  '40': ['CommercialConstruction', null],     // New Building
  '41': ['CommercialConstruction', null],     // Rep, Addtn, Rmdl, Fire Dam
  '43': ['Demolition', 'Remove'],             // Demolition
  '84': [null, null],                         // Exempt Property (the account's class, not the work)
};
// HCAD categories that are by their own name not permits, and rows with no issuing agency (HCAD field checks).
export const NOT_A_PERMIT = { '09': 'category_no_permit', '39': 'category_no_permit', '16': 'category_fire_report', '35': 'category_fire_report', '50': 'category_disaster_review', '60': 'category_mailer_field_check' };

/** Why a permits.txt row is not a permit (a reason key), or null when it is one. agencies: Map code -> name. */
export function notAPermit(p, agencies) {
  const agency = str(p.agency_id);
  if (!agency || agency === '000') return 'no_agency';
  if (!agencies.has(agency)) return 'agency_not_in_hcad_table';
  const cat = str(p.permit_type);
  if (NOT_A_PERMIT[cat]) return NOT_A_PERMIT[cat];
  if (!CATEGORY[cat]) return 'category_not_in_table';
  return null;
}

export function permitRecord(p, req) {
  const acct = str(p.acct), id = str(p.id);
  const [type, action, extra] = CATEGORY[str(p.permit_type)];
  const issued = day(p.issue_date);
  return {
    source_http_request: req,
    permit_number: /^\d{6,}$/.test(id) ? id : null,
    improvement_type: type,
    improvement_status: null,
    ...(action ? { improvement_action: action } : {}),
    completion_date: null,
    contractor_type: null,
    permit_required: true,
    ...(extra || {}),
    ...(issued ? { permit_issue_date: issued } : {}),
  };
}

// ===================================== address repair =====================================
// Split the Seed's unnormalized site address into a new structured address_1 linked from property_has_address; the
// Seed's address is never rewritten. An address the rules cannot repair leaves no property_has_address link. address_1
// cites the Seed's request (`req`).
export function repairSiteAddress(seedAddr, prop, stats, req) {
  if (!seedAddr || !seedAddr.unnormalized_address) { bump(stats, 'address_repair_reason_NO_ADDRESS_TEXT'); return null; }
  const parsed = parseAddress(seedAddr.unnormalized_address, { city: seedAddr.city_name, state: seedAddr.state_code });
  if (parsed.status !== 'parsed') { bump(stats, `address_repair_reason_${parsed.reason}`); return null; }
  if (unitRequired({ propertyType: prop.property_type, ownershipEstateType: prop.ownership_estate_type, homesAtStreetAddress: 1 })
    && !parsed.fields.unit_identifier) { bump(stats, 'address_repair_reason_UNIT_REQUIRED_NOT_FOUND'); return null; }
  const f = { ...parsed.fields };
  for (const k of ['city_name', 'state_code', 'postal_code']) {
    if (!f[k] && seedAddr[k] && !schemaProblem({ ...f, [k]: seedAddr[k] })) f[k] = seedAddr[k];
  }
  bump(stats, 'address_repaired');
  return {
    source_http_request: req,
    ...f,
    country_code: seedAddr.country_code || 'US',
    route_number: null, township: null, range: null, section: null, block: null,
  };
}

// ============================ lexicon #225: source_http_request entities ============================
// source_http_request is its own class and request_identifier is gone: no entity carries either field. Each distinct
// request is written once as source_http_request_<n> and linked from every entity that cited it with
// <class>_has_source_http_request. The Seed's entities (written by the split, not here) are linked to the input's
// source_http_request.json: seedLink = {names: ['parcel', 'address', ...], request, requests?: {<name>: request}}
// (`requests`: a Seed entity whose own request is known and is not the input's).
const REQUEST_CLASSES = ['address', 'company', 'deed', 'file', 'flood_storm_information', 'geometry', 'layout', 'lot',
  'parcel', 'person', 'property', 'property_improvement', 'sales_history', 'structure', 'tax', 'tax_exemption',
  'tax_jurisdiction', 'utility', 'work'];
export function requestClassOf(name) {
  if (/(^|_)address(_|$)/.test(name)) return 'address'; // address_1, mailing_address_2
  let best = null;
  for (const c of REQUEST_CLASSES) if ((name === c || name.startsWith(`${c}_`)) && (!best || c.length > best.length)) best = c;
  if (!best) throw new Error(`no lexicon class for entity ${name}`);
  return best;
}
const requestKey = (v) => (v === null || typeof v !== 'object' ? JSON.stringify(v)
  : Array.isArray(v) ? `[${v.map(requestKey).join(',')}]`
    : `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${requestKey(v[k])}`).join(',')}}`);
export function linkRequests(entities, relationships, seedLink = null) {
  const out = []; const rels = [...relationships]; const ids = new Map(); const reqs = []; const rc = {};
  const link = (from, req) => {
    const key = requestKey(req);
    let to = ids.get(key);
    if (!to) { to = `source_http_request_${ids.size + 1}`; ids.set(key, to); reqs.push({ name: to, obj: req }); }
    const type = `${requestClassOf(from)}_has_source_http_request`;
    rc[type] = (rc[type] || 0) + 1;
    rels.push({ type, name: `relationship_${type}_${rc[type]}`, from, to });
  };
  for (const n of (seedLink && seedLink.names) || []) {
    const req = (seedLink.requests && seedLink.requests[n]) || seedLink.request;
    if (req) link(n, req);
  }
  for (const { name, obj } of entities) {
    const { source_http_request: req, request_identifier, ...fields } = obj;
    out.push({ name, obj: fields });
    if (req) link(name, req);
  }
  return { entities: [...out, ...reqs], relationships: rels };
}

// ===================================== mapped work =====================================
// map (ctx.map of elephant-cli, when the run records work, `package --record-work`): every field read from the capture
// is recorded once per source value it was read from. An entity's `from` names them per field as [row, column] pairs of
// the parsed capture; recorder() turns a pair into the capture's keys from its root (records.real_acct[0].acct ...)
// and calls map for each field the entity writes a value for (never null). Values are computed as before: map only
// records. Without map (older elephant-cli, the tests) recorder() returns a no-op.
export function recorder(map, capture, name = SOURCE) {
  if (!map) return () => {};
  const origin = new WeakMap(); // each object of the parsed capture -> its keys from the root
  const index = (node, keys) => {
    if (node === null || typeof node !== 'object') return;
    origin.set(node, keys);
    for (const k of Object.keys(node)) index(node[k], keys.concat(Array.isArray(node) ? Number(k) : k));
  };
  index(capture, []);
  return (entity, fields, from) => {
    for (const [field, pairs] of Object.entries(from)) {
      if (fields[field] == null) continue;
      for (const [row, column] of pairs) {
        const keys = row && origin.get(row);
        // a blank or all-space column is no source value
        if (keys && str(row[column]) != null) map(name, keys.concat(column), { entity, field, class: requestClassOf(entity) });
      }
    }
  };
}

// ===================================== County group =====================================
/**
 * One account's County group from its raw HCAD rows.
 * cap: captures/hcad-real-acct-owner.json { parcel_identifier, source: { request, ... }, records: { real_acct: [row],
 *   permits: [row...], parcel_tieback: [row...], jurisdictions: [row...] } }.
 * Returns { entities: [{name, obj}], relationships: [{type, name, from, to}], stats }; the Seed's entities are
 * "parcel" and "address" (written by the split, linked here, never rewritten). seedLink: {names, request}, the Seed's
 * entities and the input's source_http_request.json (linkRequests). map: ctx.map, to record each written field's
 * source values as mapped work (recorder).
 */
export function buildGroup(cap, pid, stats = {}, seedLink = null, map = null) {
  const recs = cap.records || {};
  const rows = recs.real_acct || [];
  if (rows.length !== 1) throw new Error(`${pid}: ${rows.length} real_acct rows (expected exactly 1)`);
  const a = rows[0];
  const id = str(a.acct);
  if (id !== pid) throw new Error(`real_acct row is for ${id}, not ${pid}`);
  const req = sourceRequest(cap.source.request.url);
  const base = { source_http_request: req };
  const entities = []; const relationships = []; const rc = {};
  const record = recorder(map, cap);
  // from: {field: [[row, column], ...]}, where each field's value was read (mapped work; nothing when map is absent)
  const ent = (name, obj, from = {}) => { entities.push({ name, obj }); record(name, obj, from); return name; };
  const rel = (type, from, to) => { rc[type] = (rc[type] || 0) + 1; relationships.push({ type, name: `relationship_${type}_${rc[type]}`, from, to }); };

  // property (the Seed's parcel and address are the split's, built by seedFiles from the same row)
  const seed = seedFiles(a, req);
  const { fields, unmapped } = classify(a);
  if (unmapped) bump(stats, `unmapped_state_class_${unmapped}`);
  const yr = num(a.yr_impr);
  const bldAr = num(a.bld_ar);
  const sc = str(a.state_class) || '';
  const legal = [a.lgl_1, a.lgl_2, a.lgl_3, a.lgl_4].map(str).filter(Boolean).join(' ') || null;
  const prop = ent('property', {
    ...base, parcel_identifier: id, ...fields,
    property_legal_description_text: legal,
    ...(yr != null && yr >= 1700 && yr <= 2100 ? { property_structure_built_year: yr } : {}),
    ...(bldAr != null && bldAr >= 10 ? { area_under_air: String(Math.round(bldAr)), ...(RESIDENTIAL.test(sc) ? { livable_floor_area: String(Math.round(bldAr)) } : {}) } : {}),
  }, (() => {
    const cls = [[a, 'state_class']];
    return { parcel_identifier: [[a, 'acct']], property_type: cls, property_usage_type: cls, structure_form: cls,
      ownership_estate_type: cls, number_of_units: cls, number_of_units_type: cls,
      build_status: [...cls, [a, 'bld_val'], [a, 'bld_ar']],
      property_legal_description_text: ['lgl_1', 'lgl_2', 'lgl_3', 'lgl_4'].map((k) => [a, k]),
      property_structure_built_year: [[a, 'yr_impr']], area_under_air: [[a, 'bld_ar']], livable_floor_area: [[a, 'bld_ar'], ...cls] };
  })());
  rel('property_has_parcel', prop, 'parcel');
  const site = repairSiteAddress(seed.address, entities[0].obj, stats, seed.request);
  if (site) rel('property_has_address', prop, ent('address_1', site));

  // lot: total land area (sq ft) and acreage
  const sqft = num(a.land_ar), acres = num(a.acreage);
  if ((sqft != null && sqft > 0) || (acres != null && acres > 0)) {
    const ac = acres != null && acres > 0 ? acres : sqft / 43560;
    rel('property_has_lot', prop, ent('lot', {
      ...base, ...nulls(LOT_NULLS),
      lot_area_sqft: sqft != null && sqft > 0 ? Math.round(sqft) : null,
      lot_size_acre: Math.round(ac * 1e6) / 1e6,
      lot_type: ac > 0.25 ? 'GreaterThanOneQuarterAcre' : 'LessThanOrEqualToOneQuarterAcre',
    }, (() => {
      const acre = acres != null && acres > 0 ? [[a, 'acreage']] : [[a, 'land_ar']];
      return { lot_area_sqft: [[a, 'land_ar']], lot_size_acre: acre, lot_type: acre };
    })()));
  }

  // tax: the certified year's values, then the prior year's (prior_* columns of the same row)
  const ty = num(a.yr);
  const land = num(a.land_val), bld = num(a.bld_val), mkt = num(a.tot_mkt_val), asd = num(a.assessed_val), ag = num(a.ag_val), rcn = num(a.tot_rcn_val);
  let tax1 = null;
  if (ty != null && (land != null || bld != null || mkt != null || asd != null)) {
    tax1 = ent('tax_1', {
      ...base, tax_year: ty,
      property_land_amount: land, property_building_amount: bld,
      ...(mkt != null ? { property_market_value_amount: mkt } : {}),
      ...(asd != null ? { property_assessed_value_amount: asd } : {}),
      ...(ag != null && ag > 0 ? { agricultural_valuation_amount: ag } : {}),
      ...(rcn != null && rcn > 0 ? { building_replacement_cost_amount: rcn } : {}),
      monthly_tax_amount: null, period_start_date: null, period_end_date: null,
    }, { tax_year: [[a, 'yr']], property_land_amount: [[a, 'land_val']], property_building_amount: [[a, 'bld_val']],
      property_market_value_amount: [[a, 'tot_mkt_val']], property_assessed_value_amount: [[a, 'assessed_val']],
      agricultural_valuation_amount: [[a, 'ag_val']], building_replacement_cost_amount: [[a, 'tot_rcn_val']] });
    rel('property_has_tax', prop, tax1);
  }
  const pLand = num(a.prior_land_val), pBld = num(a.prior_bld_val), pMkt = num(a.prior_tot_mkt_val), pAg = num(a.prior_ag_val);
  // An account new on the roll carries zeros in every prior column: that is no prior-year record, not a $0 value.
  if (ty != null && [pLand, pBld, pMkt].some((v) => v != null && v > 0)) {
    rel('property_has_tax', prop, ent('tax_2', {
      ...base, tax_year: ty - 1,
      property_land_amount: pLand, property_building_amount: pBld,
      ...(pMkt != null ? { property_market_value_amount: pMkt } : {}),
      ...(pAg != null && pAg > 0 ? { agricultural_valuation_amount: pAg } : {}),
      monthly_tax_amount: null, period_start_date: null, period_end_date: null,
    }, { tax_year: [[a, 'yr']], property_land_amount: [[a, 'prior_land_val']], property_building_amount: [[a, 'prior_bld_val']],
      property_market_value_amount: [[a, 'prior_tot_mkt_val']], agricultural_valuation_amount: [[a, 'prior_ag_val']] }));
    bump(stats, 'prior_year_tax');
  }

  // taxing jurisdictions of the certified year (jurs codes named in HCAD's desc_r_12 table)
  const names = new Map((recs.jurisdictions || []).map((j) => [str(j.Code), str(j.Description)]));
  const jurRows = new Map((recs.jurisdictions || []).map((j) => [str(j.Code), j])); // where each name was read
  const codes = [...new Set((str(a.jurs) || '').split(' ').filter(Boolean))];
  codes.forEach((code, i) => {
    if (!tax1) { bump(stats, 'jurisdiction_without_tax_row'); return; }
    const name = names.get(code);
    if (!name) bump(stats, 'jurisdiction_code_not_in_table');
    const j = ent(`tax_jurisdiction_${i + 1}`, {
      ...base,
      jurisdiction_name: name || null,
      jurisdiction_type: jurisdictionType(name),
    }, (() => {
      const named = [[a, 'jurs'], [jurRows.get(code), 'Description']];
      return { jurisdiction_name: named, jurisdiction_type: named };
    })());
    rel('tax_has_tax_jurisdiction', tax1, j);
  });

  // permits (permits.txt): HCAD's issuing-agency permits; field checks and non-permit categories are not permits
  const agencies = new Map((recs.jurisdictions || []).map((j) => [str(j.Code), str(j.Description)]));
  const permits = (recs.permits || []).filter((p) => {
    if (str(p.acct) !== id) throw new Error(`${pid}: permit row for account ${str(p.acct)}`);
    const why = notAPermit(p, agencies);
    if (why) bump(stats, `permit_not_written_${why}`);
    return !why;
  }).sort((x, y) => (str(x.id).padStart(12, '0') < str(y.id).padStart(12, '0') ? -1 : 1));
  const permitFrom = (p) => {
    const cat = [[p, 'permit_type']];
    return { permit_number: [[p, 'id']], improvement_type: cat, improvement_action: cat, is_disaster_recovery: cat, permit_issue_date: [[p, 'issue_date']] };
  };
  permits.forEach((p, i) => rel('property_has_property_improvement', prop, ent(`property_improvement_${i + 1}`, permitRecord(p, req), permitFrom(p))));
  if (permits.length) bump(stats, 'permits_written', permits.length);

  return { ...linkRequests(entities, relationships, seedLink), stats };
}

export async function handler(ctx) {
  const pid = ctx.input.parcel && ctx.input.parcel.parcel_identifier;
  const listed = ((ctx.input.captures && ctx.input.captures.captures) || []).map((c) => c.name);
  if (!listed.includes(SOURCE)) throw new Error(`captures.json lists no ${SOURCE}`);
  const cap = JSON.parse(await ctx.readCapture(SOURCE));
  if (cap.parcel_identifier !== pid) throw new Error(`capture ${SOURCE} is for ${cap.parcel_identifier}, not ${pid}`);
  const seedLink = { names: ['parcel', ctx.input.address && 'address'].filter(Boolean), request: ctx.input.source_http_request || null };
  const { entities, relationships, stats } = buildGroup(cap, pid, {}, seedLink, ctx.map || null);
  for (const e of entities) await ctx.writeJson(e.name, e.obj);
  for (const r of relationships) await ctx.writeRelationship(r);
  if (ctx.logger && ctx.logger.info) ctx.logger.info(JSON.stringify({ parcel: pid, stats }));
}
