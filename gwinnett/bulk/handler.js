// Gwinnett County, GA: per-parcel County handler for `elephant-cli package` (Transform's elephant engine), built from
// the raw Board of Assessors "Property Ownership Database" (oracle-prepare prepare/ga/gwinnett/tax-digest/): the 2026
// tax digest ownership roll, CamaFull_Improv (buildings) and CamaFull_Land (land, utilities, instrument numbers).
//
// The input zip (gwinnett/bulk/split.mjs) carries captures/tax-digest.json: the parcel's verbatim rows of the three
// files plus the archived capture's provenance. No network, no filesystem, no published Atlas record is read.
//
// Rules: ported from gwinnett/transform/gwinnett-ga/transform.mjs (branch gwinnett-oracle-code), the converter that
// built the published County group (Atlas #169), so every record it published is rebuilt from the raw rows. The
// Seed (parcel.json, address.json) is written by the split with seedOf() below, the same rules as the converter's
// propertyCore, so the property ID equals the published one. Then the Seed's unnormalized site address is split by
// the synced _shared/address-repair rules into a structured address_1 (lexicon normalized_address) linked from
// property_has_address (the Seed is never rewritten; see repairSiteAddress for an address the rules cannot repair), and
// every property gets its location (property_has_location), both required by the County group since lexicon #238.

// === BEGIN GENERATED _shared/address-repair (sync.mjs) ===
// master sha256 f978b74003d83d42a4129ebd93901ff9706720163588ee6cd9d8623311da15ba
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
const STATE_SET = new Set(STATE_CODES.split('|'));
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
// AL (Alley) and RW (Row) are Mecklenburg's codes too ("JAMES WALK AL", "DILWORTH CRESCENT RW").
const TWO_LETTER_SUFFIX = new Map([['CR', 'Cir'], ['BV', 'Blvd'], ['PY', 'Pkwy'], ['TL', 'Trl'], ['AL', 'Aly'], ['RW', 'Row']].filter(([, a]) => ALLOWED_SUFFIX.has(a)));
const suffixAt = (toks, i, twoLetter, more = false) => SUFFIX.has(toks[i]) || (more && MORE_SUFFIX.has(toks[i]))
  || (twoLetter && TWO_LETTER_SUFFIX.has(toks[i]) && i === toks.length - 1 && !/^\d+$/.test(toks[i - 1])
    && SUFFIX.get(toks[i - 1]) !== TWO_LETTER_SUFFIX.get(toks[i]));
const suffixOf = (t) => SUFFIX.get(t) ?? MORE_SUFFIX.get(t) ?? TWO_LETTER_SUFFIX.get(t);

const UNIT_DESIGNATOR = /^(APT|APARTMENT|UNIT|STE|SUITE|#|LOT|LT|TRLR|BLDG|RM|ROOM|SPC|SPACE|FL|FLOOR|PH|DEPT)$/;
// USPS Publication 28 secondary unit designators that take no number (C2): the word itself is the secondary
// identifier ("0 VILLANOVA DR REAR": unit REAR). Used only for a text the rules above cannot parse.
const NO_RANGE_DESIGNATOR = /^(REAR|FRONT|FRNT|SIDE|UPPER|UPPR|LOWER|LOWR|BASEMENT|BSMT|LOBBY|LBBY|OFFICE|OFC)$/;
// County street-type words that are not USPS Publication 28 suffixes and have no lexicon street_suffix_type
// (TR, TRC, PNT, PTE, OVLK/OVRLK/OVERLOOK, POINTE, CRSG, PVT). After a suffix word they stay in the street name with
// it, as a text with no suffix keeps them ("8960 HUNTCLIFF TRC"): "5150 FOREST RUN TRC" is street FOREST RUN TRC,
// suffix none. Never mapped to a suffix, never dropped. Used only for a text the rules above cannot parse.
const NAME_WORDS = new Set(['TR', 'TRC', 'PNT', 'PTE', 'OVLK', 'OVRLK', 'OVERLOOK', 'POINTE', 'CRSG', 'PVT']);
// Last fallback (lexicon #240 rerun): forms the rules above cannot read, tried only for a text still unparseable after
// every other mode, so an address that parses today never changes.
// - USPS Publication 28 standard suffixes the table above lacks: BLUFF/BLF, BLUFFS/BLFS, HAVEN/HVN, STATION/STA.
const MORE_SUFFIX_FORMS = { Blf: ['BLUFF', 'BLF', 'BLUF'], Blfs: ['BLUFFS', 'BLFS'], Hvn: ['HAVEN', 'HVN'], Sta: ['STATION', 'STA', 'STATN', 'STN'] };
const MORE_SUFFIX = new Map();
for (const [abbr, forms] of Object.entries(MORE_SUFFIX_FORMS)) if (ALLOWED_SUFFIX.has(abbr)) for (const f of forms) MORE_SUFFIX.set(f, abbr);
// - County street-type words that are not Publication 28 suffixes (Gwinnett CHS, CLS, COV, PKW, BLV; Fulton CRS; Duval
//   OKWY; WYND): after a suffix word they stay in the street name, as NAME_WORDS do ("BACK CREEK CHS"). Never mapped.
const MORE_NAME_WORDS = new Set([...NAME_WORDS, 'CHS', 'CLS', 'COV', 'PKW', 'BLV', 'CRS', 'OKWY', 'WYND']);
// - Unit designators counties write that Publication 28 spells otherwise: BLD/BLG (building), SU/SUIT (suite). Not UN:
//   Publication 28 reads UN as the suffix Union, so Gwinnett's "UN 2841" stays refused (ambiguous).
const MORE_UNIT_DESIGNATOR = /^(BLD|BLG|SU|SUIT)$/;
// - A trailing bracketed Publication 28 designator that takes no number ("4845 CAMPBELLTON RD SW (REAR)").
const BRACKET_NO_RANGE = /\s*\((REAR|FRONT|SIDE|UPPER|LOWER|BASEMENT|LOBBY|OFFICE)\)\s*$/;
// Words a two-part unit with no designator may not contain: route words, state codes, directions, suffixes, designators.
const ROUTE_WORDS = new Set(['US', 'SR', 'CR', 'FM', 'RM', 'RR', 'HWY', 'STATE', 'COUNTY', 'ROUTE', 'RTE']);
const SUFFIX_WORDS = new Set([...ALLOWED_SUFFIX].map((x) => x.toUpperCase()));
const bareUnitPart = (t) => /^[A-Z0-9]{1,4}$/.test(t) && !DIRS.has(DIR_WORDS[t] ?? t) && !SUFFIX.has(t) && !SUFFIX_WORDS.has(t) && !TWO_LETTER_SUFFIX.has(t)
  && !UNIT_DESIGNATOR.test(t) && !NO_RANGE_DESIGNATOR.test(t) && !ROUTE_WORDS.has(t) && !NAME_WORDS.has(t) && !STATE_SET.has(t);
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
  // "5534 ROSILLO HILL, SAN ANTONIO, 78222" (Bexar TX): a bare ZIP as the last segment, the city before it, no state.
  // The state is taken only when the text has one ("SAN ANTONIO TX, 78222"), never assumed.
  const zipOnly = last.match(/^(\d{5})(?:-?(\d{4}))?$/);
  if (zipOnly && parts.length >= 3) {
    const cs = parts[parts.length - 2].match(new RegExp(`^(?:(.*?)\\s+)?(${STATE_CODES})$`));
    out.city = cs ? (cs[1] || null) : parts[parts.length - 2];
    out.state = cs ? cs[2] : null;
    out.zip = zipOnly[1]; out.zip4 = zipOnly[2] && zipOnly[2] !== '0000' ? zipOnly[2] : null;
    return out;
  }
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
  const r = parseOne(text, hint, {});
  if (r.status !== 'reason' || r.reason !== 'UNPARSEABLE') return r;
  // Fallbacks, tried in order only for a text the rules cannot parse, so an address that parses today never changes.
  for (const mode of [{ twoLetter: true }, { ext: true }, { twoLetter: true, ext: true }, { twoLetter: true, ext: true, more: true }]) {
    const again = parseOne(text, hint, mode);
    if (again.status === 'parsed') return again;
  }
  return r;
}

function parseOne(text, hint, { twoLetter = false, ext = false, more = false }) {
  if (!text || !String(text).trim()) return { status: 'reason', reason: 'NO_ADDRESS_TEXT' };
  // Last fallback: a trailing bracketed designator that takes no number is that designator ("RD SW (REAR)": unit REAR).
  if (more) text = String(text).toUpperCase().replace(BRACKET_NO_RANGE, ' $1');
  // Brackets mean a list of addresses ("472 CANARY LN(472,474,482,484"): not one address.
  if (/[()]/.test(String(text))) return { status: 'reason', reason: 'UNPARSEABLE' };
  const line = splitLine(String(text), hint);
  // USPS Pub 28 drops apostrophes ("HARRY'S PL" -> "HARRYS PL"); a kept "'S" reads as a directional to the lexicon pattern.
  // A backtick is a mistyped apostrophe and is dropped the same way (Denton TX writes suffix "BLVD`"), so it cannot hide a suffix.
  // Last fallback: a doubled number sign is one ("WALKER ST SW # # A": unit A).
  const street = more ? line.street.replace(/#(\s*#)+/g, '#') : line.street;
  let toks = street.replace(/['`]/g, '').replace(/\bU S\b/g, 'US').split(' ').filter(Boolean);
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
    // A designator word followed only by a street suffix, with no suffix before it, is part of the street name
    // ("TACK ROOM RD" is street TACK ROOM, suffix Rd; not street TACK, unit RD).
    if (UNIT_DESIGNATOR.test(t) && i + 2 === toks.length && i > 0 && SUFFIX.has(toks[i + 1]) && !toks.slice(0, i).some((x) => SUFFIX.has(x))) continue;
    if ((UNIT_DESIGNATOR.test(t) || (more && MORE_UNIT_DESIGNATOR.test(t))) && i + 1 < toks.length && i > 0) {
      unit = toks.slice(i + 1).join(' ').replace(/^#/, ''); toks = toks.slice(0, i); unitSource = 'designator'; break;
    }
  }

  // Pre-directional (only if a name still follows). A spelled-out direction followed directly by the only
  // suffix is the street name itself ("NORTH BLVD W" = name NORTH, suffix Blvd, post W).
  let pre = null;
  const d0 = DIR_WORDS[toks[0]] ?? toks[0];
  const dirIsName = toks[0] in DIR_WORDS && suffixAt(toks, 1, twoLetter, more) && !toks.slice(2).some((_, j) => suffixAt(toks, j + 2, twoLetter, more));
  if (DIRS.has(d0) && toks.length >= 2 && !dirIsName) { pre = d0; toks.shift(); }

  // Numbered routes ("US HIGHWAY 27", "STATE ROAD 50", "FM 1826"): the whole thing is the name.
  // A state's own route ("NC HWY 210", "SC HIGHWAY 72") is a numbered route too, not street NC + unit 210.
  const ROUTE = new RegExp('^((US|STATE|COUNTY|SR|CR|FM|RM|RR|I|INTERSTATE|OLD|' + STATE_CODES + ') )*(HIGHWAY|HWY|ROAD|RD|ROUTE|RTE|FM|SR|CR)\\s+\\d+[A-Z]?$');
  const lastTok = DIR_WORDS[toks[toks.length - 1]] ?? toks[toks.length - 1];
  const routeToks = toks.length >= 2 && DIRS.has(lastTok) ? toks.slice(0, -1) : toks;
  const isRoute = ROUTE.test(routeToks.join(' '));

  // Rightmost suffix with a name before it.
  let sIdx = -1;
  if (!isRoute) for (let i = toks.length - 1; i >= 1; i--) if (suffixAt(toks, i, twoLetter, more)) { sIdx = i; break; }
  let suffix = null, post = null, nameToks = toks;
  if (sIdx >= 1) {
    suffix = suffixOf(toks[sIdx]);
    nameToks = toks.slice(0, sIdx);
    let rest = toks.slice(sIdx + 1);
    // Fallback: county street-type words after the suffix word are part of the street name ("FOREST RUN TRC").
    if (ext) {
      let j = 0;
      const nameWords = more ? MORE_NAME_WORDS : NAME_WORDS;
      while (j < rest.length && nameWords.has(rest[j])) j++;
      if (j) { nameToks = toks.slice(0, sIdx + 1 + j); suffix = null; rest = rest.slice(j); }
    }
    const r0 = DIR_WORDS[rest[0]] ?? rest[0];
    if (rest.length && DIRS.has(r0)) { post = r0; rest = rest.slice(1); }
    // City repeated after the street ("8504 HILLCREST DR MACCLENNY, MACCLENNY") or a designator with no value ("APT").
    if (rest.length && line.city && rest.join(' ') === line.city) rest = [];
    if (rest.length === 1 && UNIT_DESIGNATOR.test(rest[0])) rest = [];
    if (rest.length && !unit) {
      // Anything else after the street must look like a unit; "& 41 MCIVER W", "CR 23D", "- CR 23A N" do not.
      if (rest.length === 1 && TRAILING_UNIT.test(rest[0])) { unit = rest[0]; unitSource = 'trailing'; }
      // Fallback: a USPS designator that takes no number ("REAR"), or a two-part unit with no designator that has a
      // digit, a number or letter then a number, letter or both ("PEACHTREE RD NE B 3", "PHARR RD NW 302 F",
      // "FOURTEENTH ST T S4"): the unit as the text writes it. Words ("PMB 3070", "BOX 9", "2ND FLR") and a repeated
      // part ("38A6 38A6") are not read as a unit.
      else if (ext && rest.length === 1 && NO_RANGE_DESIGNATOR.test(rest[0])) { unit = rest[0]; unitSource = 'designator'; }
      else if (ext && rest.length === 2 && rest.every(bareUnitPart) && rest.some((t) => /\d/.test(t)) && rest[0] !== rest[1]
        && /^(\d{1,4}|[A-Z])$/.test(rest[0]) && /^(\d{1,4}|[A-Z]|[A-Z]\d{1,3}|\d{1,3}[A-Z])$/.test(rest[1])) { unit = rest.join(' '); unitSource = 'trailing'; }
      else return { status: 'reason', reason: 'UNPARSEABLE' };
    }
    else if (rest.length && rest.join(' ') !== unit) return { status: 'reason', reason: 'UNPARSEABLE' };
  } else {
    // No suffix: "BROADWAY", "US HIGHWAY 27 N". A trailing directional is post-directional.
    const last = DIR_WORDS[toks[toks.length - 1]] ?? toks[toks.length - 1];
    if (toks.length >= 2 && DIRS.has(last)) { post = last; nameToks = toks.slice(0, -1); }
  }
  if (!nameToks.length) return { status: 'reason', reason: 'UNPARSEABLE' };
  // "2211 THE CIRCLE" (Wake; the roll's street name is THE CIRCLE): an article alone is not a street name, so the
  // suffix word is part of the name and there is no suffix.
  if (suffix && nameToks.length === 1 && nameToks[0] === 'THE') { nameToks = ['THE', toks[sIdx]]; suffix = null; }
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
  // lexicon #240 normalized_address.street_name: a lone N/S/E/W only as an initial inside the name
  if (f.street_name && !/^(?!.*\b(?:NE|NW|SE|SW)\b)(?!(?:E|N|S|W)\b(?! [A-Z]\b))(?!(?:N|S) (?:E|W)\b)(?!.*\b(?:E|N|S|W)$).*$/.test(f.street_name)) return 'street_name';
  // A direction joined to the next token by a hyphen (KENNEDY W-1H) is a unit or designator, not part of the name.
  if (f.street_name && /\b(?:E|N|S|W)-/.test(f.street_name)) return 'street_name';
  if (f.city_name && !/^[A-Z\s\-']+$/.test(f.city_name)) return 'city_name';
  if (f.state_code && !/^[A-Z]{2}$/.test(f.state_code)) return 'state_code';
  if (f.postal_code && !/^\d{5}$/.test(f.postal_code)) return 'postal_code';
  if (f.plus_four_postal_code && !/^\d{4}$/.test(f.plus_four_postal_code)) return 'plus_four_postal_code';
  return null;
}

// Exactly the lexicon's property_has_address rule (property_to_normalized_address): a unit_identifier is required for
// property_type Unit, ownership_estate_type Condominium/Cooperative/Timeshare/NonWarrantableCondo, or structure_form
// ApartmentUnit/Loft. A whole apartment complex (property_type Apartment, structure_form MultiFamily5Plus) needs none.
const UNIT_PROPERTY_TYPES = new Set(['Unit']);
const UNIT_ESTATES = new Set(['Condominium', 'Cooperative', 'Timeshare', 'NonWarrantableCondo']);
const UNIT_FORMS = new Set(['ApartmentUnit', 'Loft']);
// Land without a home on it. A home and its empty lot often share one situs address; that is not a unit.
const NOT_A_HOME = new Set(['LandParcel', 'VacantLand', 'ResidentialCommonElementsAreas']);
/** A row counts as a home unless its property type says it is land only. Unknown types count as homes. */
const isHome = (r) => !NOT_A_HOME.has(r.propertyType);

/**
 * Decision D3 (Dec 3), with the property kinds taken exactly from the lexicon rule above: a unit is required for a
 * unit-type property, or when two or more HOMES share one street address. Land sharing an address with a home does
 * not make it a unit. Pass structureForm when the property has one.
 */
function unitRequired({ propertyType, ownershipEstateType, structureForm, homesAtStreetAddress, parcelsAtStreetAddress }) {
  const homes = homesAtStreetAddress ?? parcelsAtStreetAddress ?? 1;
  return UNIT_PROPERTY_TYPES.has(propertyType) || UNIT_ESTATES.has(ownershipEstateType) || UNIT_FORMS.has(structureForm) || homes > 1;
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

// ===================================== helpers =====================================
const str = (v) => (v == null ? null : String(v).replace(/\s+/g, ' ').trim() || null);
const num = (v) => (v == null || String(v).trim() === '' || !Number.isFinite(Number(v)) ? null : Number(v));
const pos = (v) => (num(v) != null && num(v) > 0 ? num(v) : null);
const posInt = (v) => (pos(v) != null && Number.isInteger(num(v)) ? num(v) : null);
const year = (v) => { const n = num(v); return Number.isInteger(n) && n >= 1700 && n <= 2100 ? n : null; };
const nulls = (keys) => Object.fromEntries(keys.map((k) => [k, null]));
const titleCase = (s) => s.toLowerCase().replace(/(^|[ \-',.])([a-z])/g, (_, p, c) => p + c.toUpperCase());
const link = (f) => ({ '/': `./${f}` });
const bump = (stats, key, n = 1) => { stats[key] = (stats[key] || 0) + n; };
const isList = (v) => Array.isArray(v) && (v.length === 0 || Array.isArray(v[0]));
const pairsOf = (v) => (v === undefined ? [] : isList(v) ? v : [v]);

// Excel date serial (1900 system, as the workbooks hold dates) -> YYYY-MM-DD.
export const excelDate = (v) => {
  const n = num(v);
  if (n == null || n < 1 || n > 80000) return null;
  return new Date(Date.UTC(1899, 11, 30) + Math.round(n) * 86400000).toISOString().slice(0, 10);
};

// The archived capture's request (receipt.json `request`) -> lexicon source_http_request
export function sourceRequest(request) {
  if (!request || !request.url) throw new Error('the tax-digest capture carries no request');
  const u = new URL(request.url);
  const mv = {};
  for (const [k, v] of u.searchParams) (mv[k] = mv[k] || []).push(v);
  return { method: request.method || 'GET', url: `${u.origin}${u.pathname}`, multiValueQueryString: mv };
}

// The three files of the tax digest capture, by the `table` each record carries
export const TABLES = { ownership: '2026 Property Ownership.tsv', improvement: 'CamaFull_Improv.tsv', land: 'CamaFull_Land.tsv' };

// ---- property type / usage from the 2026 property class code (PROPCLAS) ----------------------
// [property_type, property_usage_type]. Unlisted codes: type from the class description (vacant -> VacantLand, else
// LandParcel), usage null.
const CLASS = {
  100: ['VacantLand', 'Residential'], 101: ['SingleFamily', 'Residential'], 102: ['Duplex', 'Residential'],
  103: ['3Units', 'Residential'], 105: ['LandParcel', 'Residential'], 106: ['Condominium', 'Residential'],
  107: ['Townhouse', 'Residential'], 108: ['MobileHome', 'Residential'], 109: ['LandParcel', 'Residential'],
  110: ['LandParcel', 'Residential'], 111: ['MobileHome', 'Residential'], 112: ['LandParcel', 'Conservation'],
  113: ['VacantLand', 'Conservation'], 115: ['VacantLand', 'Conservation'], 117: ['LandParcel', 'Conservation'],
  119: ['ResidentialCommonElementsAreas', 'ResidentialCommonElementsAreas'], 120: ['ResidentialCommonElementsAreas', 'ResidentialCommonElementsAreas'],
  122: ['ResidentialCommonElementsAreas', 'ResidentialCommonElementsAreas'], 123: ['VacantLand', 'Residential'],
  124: ['VacantLand', 'Agricultural'], 125: ['LandParcel', 'Agricultural'], 140: ['LandParcel', 'Residential'],
  141: ['LandParcel', 'Residential'], 150: ['VacantLand', 'Residential'], 151: ['LandParcel', 'Residential'],
  197: ['LandParcel', 'Residential'], 198: ['LandParcel', 'Residential'], 199: ['LandParcel', 'Residential'],
  202: ['Duplex', 'Residential'], 203: ['3Units', 'Residential'], 204: ['4Units', 'Residential'],
  211: ['Apartment', 'Residential'], 212: ['Apartment', 'Residential'], 213: ['LandParcel', 'MobileHomePark'],
  214: ['Apartment', 'Residential'], 252: ['LandParcel', 'Hotel'], 253: ['LandParcel', 'Hotel'], 254: ['LandParcel', 'Hotel'],
  255: ['LandParcel', 'Hotel'], 256: ['LandParcel', 'Hotel'], 257: ['LandParcel', 'Hotel'], 299: ['LandParcel', 'Commercial'],
  300: ['VacantLand', 'Commercial'], 301: ['LandParcel', 'Commercial'], 303: ['LandParcel', 'Entertainment'],
  316: ['LandParcel', 'HomesForAged'], 320: ['LandParcel', 'Commercial'], 321: ['LandParcel', 'Restaurant'],
  322: ['LandParcel', 'Commercial'], 325: ['LandParcel', 'Restaurant'], 329: ['LandParcel', 'AutoSalesRepair'],
  331: ['LandParcel', 'AutoSalesRepair'], 332: ['LandParcel', 'AutoSalesRepair'], 336: ['LandParcel', 'AutoSalesRepair'],
  337: ['LandParcel', 'AutoSalesRepair'], 340: ['LandParcel', 'ShoppingCenterRegional'], 341: ['LandParcel', 'ShoppingCenterRegional'],
  342: ['LandParcel', 'ShoppingCenterCommunity'], 343: ['LandParcel', 'ShoppingCenterCommunity'], 344: ['LandParcel', 'ShoppingCenterCommunity'],
  345: ['LandParcel', 'DepartmentStore'], 346: ['LandParcel', 'DepartmentStore'], 347: ['LandParcel', 'Supermarket'],
  348: ['LandParcel', 'ServiceStation'], 349: ['LandParcel', 'MedicalOffice'], 351: ['LandParcel', 'FinancialInstitution'],
  353: ['LandParcel', 'OfficeBuilding'], 354: ['LandParcel', 'OfficeBuilding'], 355: ['Unit', 'OfficeBuilding'],
  356: ['Unit', 'RetailStore'], 357: ['Unit', 'Warehouse'], 361: ['LandParcel', 'MortuaryCemetery'], 362: ['LandParcel', 'Commercial'],
  365: ['LandParcel', 'Theater'], 367: ['LandParcel', 'ClubsLodges'], 368: ['LandParcel', 'TransportationTerminal'],
  369: ['LandParcel', 'Commercial'], 370: ['LandParcel', 'NurseryGreenhouse'], 371: ['LandParcel', 'RetailStore'],
  373: ['LandParcel', 'RetailStore'], 374: ['LandParcel', 'RetailStore'], 375: ['LandParcel', 'ServiceStation'],
  381: ['LandParcel', 'Entertainment'], 382: ['LandParcel', 'Entertainment'], 383: ['LandParcel', 'Recreational'],
  385: ['LandParcel', 'Recreational'], 387: ['LandParcel', 'GolfCourse'], 388: ['LandParcel', 'ClubsLodges'],
  390: ['LandParcel', 'Entertainment'], 391: ['LandParcel', 'DataCenter'], 392: ['LandParcel', 'LumberYard'],
  395: ['LandParcel', 'TransportationTerminal'], 396: ['LandParcel', 'Warehouse'], 397: ['LandParcel', 'Warehouse'],
  398: ['LandParcel', 'Warehouse'], 399: ['LandParcel', 'Warehouse'], 401: ['LandParcel', 'Industrial'],
  412: ['LandParcel', 'PrivateHospital'], 459: ['LandParcel', 'MineralProcessing'], 500: ['VacantLand', 'Commercial'],
  501: ['LandParcel', 'SewageDisposal'], 506: ['LandParcel', 'SewageDisposal'], 520: ['LandParcel', 'Commercial'],
  600: ['VacantLand', null], 601: ['LandParcel', 'MortuaryCemetery'], 605: ['LandParcel', 'Residential'],
  610: ['LandParcel', 'Recreational'], 611: ['LandParcel', 'CulturalOrganization'], 612: ['LandParcel', 'PublicSchool'],
  613: ['LandParcel', 'PrivateSchool'], 615: ['LandParcel', null], 620: ['LandParcel', 'Church'], 621: ['SingleFamily', 'Church'],
  626: ['LandParcel', 'GovernmentProperty'], 630: ['LandParcel', 'NonProfitCharity'], 634: ['LandParcel', 'HomesForAged'],
  637: ['LandParcel', 'ClubsLodges'], 640: ['LandParcel', 'PublicHospital'],
  650: ['VacantLand', 'GovernmentProperty'], 651: ['LandParcel', 'GovernmentProperty'], 654: ['LandParcel', 'GovernmentProperty'],
  655: ['LandParcel', 'ForestParkRecreation'], 657: ['LandParcel', 'GovernmentProperty'], 658: ['LandParcel', 'GovernmentProperty'],
  659: ['LandParcel', 'GovernmentProperty'], 660: ['LandParcel', 'GovernmentProperty'], 661: ['LandParcel', 'GovernmentProperty'],
  662: ['LandParcel', 'GovernmentProperty'], 663: ['LandParcel', 'TransportationTerminal'], 664: ['LandParcel', 'TransportationTerminal'],
  665: ['LandParcel', 'Utility'], 670: ['LandParcel', 'GovernmentProperty'],
  671: ['LandParcel', 'GovernmentProperty'], 673: ['LandParcel', 'GovernmentProperty'], 674: ['LandParcel', 'GovernmentProperty'],
  675: ['LandParcel', 'GovernmentProperty'], 676: ['LandParcel', 'GovernmentProperty'], 677: ['LandParcel', 'GovernmentProperty'],
  678: ['LandParcel', 'GovernmentProperty'], 679: ['LandParcel', 'GovernmentProperty'], 681: ['LandParcel', 'GovernmentProperty'],
  682: ['LandParcel', 'GovernmentProperty'], 683: ['LandParcel', 'GovernmentProperty'], 684: ['LandParcel', 'GovernmentProperty'],
  685: ['LandParcel', 'GovernmentProperty'], 686: ['LandParcel', 'GovernmentProperty'], 690: ['LandParcel', 'GovernmentProperty'],
  691: ['LandParcel', 'GovernmentProperty'], 699: ['LandParcel', null],
  700: ['VacantLand', 'Utility'], 701: ['LandParcel', 'Railroad'], 702: ['LandParcel', 'Utility'], 703: ['LandParcel', 'Utility'],
  706: ['LandParcel', 'Utility'], 710: ['LandParcel', 'TelecommunicationsFacility'], 711: ['LandParcel', 'TelecommunicationsFacility'],
  799: ['LandParcel', 'Utility'],
};
const CONDO = new Set([106, 122, 322, 355, 356, 357]);
export function classOf(code, desc, stats = {}) {
  const m = CLASS[num(code)];
  if (m) return { type: m[0], usage: m[1] };
  bump(stats, 'property_class_unmapped');
  return { type: /vacant/i.test(desc ?? '') ? 'VacantLand' : 'LandParcel', usage: null };
}

// ---- building codes (CamaFull_Improv) ------------------------------------------------------
const EXTWALL = {
  'Wood siding': 'Wood Siding', 'Wood siding-economy': 'Wood Siding', Brick: 'Brick', 'Brick veneer': 'Brick',
  'Vinyl siding': 'Vinyl Siding', Stucco: 'Stucco', Metal: 'Metal Siding', 'Hardi-Plank Lap Siding': 'Fiber Cement Siding',
  Stone: 'Natural Stone', 'Log rustic': 'Log', 'Conc block 12': 'Concrete Block', 'Dryvit (EIFS)': 'EIFS',
};
// Roof material: composition shingle (240-260 lb) -> roof_material_type Composition only (3-tab vs architectural is
// not stated).
const ROOFMAT = {
  'Comp sh 240-260#': { roof_material_type: 'Composition' }, 'Asphalt shingles': { roof_material_type: 'Shingle' },
  Metal: { roof_material_type: 'Metal' }, 'Metal stand seam': { roof_material_type: 'Metal', roof_covering_material: 'Metal Standing Seam' },
  'Metal flat seam': { roof_material_type: 'Metal' }, 'Aluminum sheet': { roof_material_type: 'Metal' },
  'Clay tile': { roof_material_type: 'Tile', roof_covering_material: 'Clay Tile' }, 'Shake shingles-med': { roof_material_type: 'Wood', roof_covering_material: 'Wood Shake' },
};
const ROOFDESIGN = { 'Gable-Hip': 'Combination', Gable: 'Gable', Gambrel: 'Gambrel', Complex: 'Combination' };
// Foundation: share of the footprint over basement / crawl space.
function foundationOf(raw) {
  const v = str(raw);
  if (!v || v === 'None') return null;
  if (/^Full Bsmt$/.test(v)) return 'Full Basement';
  if (/Bsmt/.test(v)) return 'Partial Basement';
  if (/Crawl/.test(v)) return 'Crawl Space';
  return null;
}
const FRAME = {
  'Wood frame': 'Wood Frame', 'Wood Frame': 'Wood Frame', 'Wood 2x4 stud 24"oc': 'Wood Frame', 'Reinforced Concrete': 'Poured Concrete',
  'Fireproof Steel': 'Steel Frame', Steel: 'Steel Frame', 'Metal stud': 'Steel Frame', Masonry: 'Masonry', 'Concrete block': 'Concrete Block',
  'Custom log other': 'Log Construction', 'Kit Log 8"': 'Log Construction',
};
const STYLE = { Ranch: 'Ranch', Colonial: 'Colonial' };
const BLDG = {
  Townhouse: { attach: 'Attached', form: 'TownhouseRowhouse' }, Duplex: { attach: 'Attached', form: 'Duplex' },
  'Mobile Home': { form: 'MobileHome' }, Condominium: { form: 'ApartmentUnit' },
};
// CAMA BldgType "Condominium" is also used on non-condo classes (351 class 107 Townhome parcels, a few 101/197/677).
// ApartmentUnit only when the property class is a condo class; otherwise use the class's own form (107 -> townhouse).
const CLASS_SHAPE = { 107: BLDG.Townhouse };
function shapeOf(bldgType, propclas) {
  const shape = BLDG[str(bldgType)] ?? null;
  if (shape?.form !== 'ApartmentUnit' || CONDO.has(num(propclas))) return shape;
  return CLASS_SHAPE[num(propclas)] ?? null;
}
const mapped = (table, raw) => { const v = str(raw); return v ? table[v] ?? null : null; };
const stories = (v) => { const s = str(v); if (!s) return null; const n = Number(s); return Number.isFinite(n) && n > 0 && n <= 60 ? n : null; };

const STRUCTURE_REQUIRED = [
  'architectural_style_type', 'attachment_type', 'exterior_wall_material_primary', 'exterior_wall_material_secondary',
  'exterior_wall_condition', 'exterior_wall_insulation_type', 'flooring_material_primary', 'flooring_material_secondary',
  'subfloor_material', 'flooring_condition', 'interior_wall_structure_material', 'interior_wall_surface_material_primary',
  'interior_wall_surface_material_secondary', 'interior_wall_finish_primary', 'interior_wall_finish_secondary',
  'interior_wall_condition', 'roof_covering_material', 'roof_underlayment_type', 'roof_structure_material', 'roof_design_type',
  'roof_condition', 'roof_age_years', 'gutters_material', 'gutters_condition', 'roof_material_type', 'foundation_type',
  'foundation_material', 'foundation_waterproofing', 'foundation_condition', 'ceiling_structure_material',
  'ceiling_surface_material', 'ceiling_insulation_type', 'ceiling_height_average', 'ceiling_condition', 'exterior_door_material',
  'interior_door_material', 'window_frame_material', 'window_glazing_type', 'window_operation_type', 'window_screen_material',
  'primary_framing_material', 'secondary_framing_material', 'structural_damage_indicators',
];
const UTILITY_REQUIRED = [
  'cooling_system_type', 'heating_system_type', 'public_utility_type', 'sewer_type', 'water_source_type', 'plumbing_system_type',
  'plumbing_system_type_other_description', 'electrical_panel_capacity', 'electrical_wiring_type', 'hvac_condensing_unit_present',
  'electrical_wiring_type_other_description', 'solar_panel_type', 'solar_panel_type_other_description', 'smart_home_features',
  'smart_home_features_other_description', 'hvac_unit_condition', 'hvac_unit_issues',
];
const LAYOUT_REQUIRED = [
  'flooring_material_type', 'size_square_feet', 'has_windows', 'window_design_type', 'window_material_type',
  'window_treatment_type', 'furnished', 'paint_condition', 'flooring_wear', 'clutter_level', 'visible_damage',
  'countertop_material', 'cabinet_style', 'fixture_finish_quality', 'design_style', 'natural_light_quality', 'decor_elements',
  'pool_type', 'pool_equipment', 'spa_type', 'safety_features', 'view_type', 'lighting_features', 'condition_issues',
  'pool_condition', 'pool_surface_type', 'pool_water_quality',
];
const LOT_REQUIRED = ['lot_length_feet', 'lot_width_feet', 'landscaping_features', 'view', 'fencing_type', 'fence_height',
  'fence_length', 'driveway_material', 'driveway_condition', 'lot_condition_issues'];

function structureOf(b, base, propclas) {
  const shape = shapeOf(b.BldgType, propclas);
  const fin = posInt(b.BsmtFin), area = posInt(b.BsmtArea);
  const s = {
    architectural_style_type: STYLE[str(b.BldgType)] ?? null,
    attachment_type: shape?.attach ?? null,
    exterior_wall_material_primary: mapped(EXTWALL, b.ExtDesc1),
    roof_design_type: mapped(ROOFDESIGN, b.RoofDesc),
    foundation_type: foundationOf(b.Foundat),
    primary_framing_material: mapped(FRAME, b.ConstFr),
    roof_covering_material: null,
    roof_material_type: null,
  };
  const rm = mapped(ROOFMAT, b.RoofMatD);
  if (rm) Object.assign(s, rm);
  const st = stories(b.Stories);
  const extra = {
    ...(st != null ? { number_of_stories: st } : {}),
    ...(fin != null ? { finished_basement_area: fin } : {}),
    ...(area != null && (fin ?? 0) <= area ? { unfinished_basement_area: area - (fin ?? 0) } : {}),
  };
  if (!Object.values(s).some((v) => v != null) && !Object.keys(extra).length) return null;
  return { ...base, ...nulls(STRUCTURE_REQUIRED), ...s, ...extra };
}
// Heating from the improvement record; cooling from the central-AC flag; public water / sewer from the land record's
// utility flags (Y = the utility serves the parcel; blank = not recorded).
const HEAT = { 'Forced hot air-gas': 'GasFurnace', 'Forced hot air-elec': 'ElectricFurnace', 'Forced hot air': 'Central', 'Central Warm Air': 'Central', 'Heat pump': 'HeatPump' };
function utilityOf(b, land, base) {
  const heat = str(b?.HeatDesc);
  const hs = heat && HEAT[heat] ? HEAT[heat] : null;
  const cool = str(b?.CentrlAC) === 'Y' ? 'CentralAir' : null;
  const water = str(land?.Water) === 'Y' ? 'Public' : null;
  const sewer = str(land?.Sewer) === 'Y' ? 'Public' : null;
  if (!hs && !cool && !water && !sewer) return null;
  return { ...base, ...nulls(UTILITY_REQUIRED), heating_system_type: hs, cooling_system_type: cool, water_source_type: water, sewer_type: sewer };
}
// Rooms: bedrooms; 2-fixture baths = half baths; 3-, 4- and 5-fixture baths = full baths. A count of 100 or more is
// not a room count (the CAMA field holds a code there) and gives no rooms.
// [{ type, key }]: each room and the improvement column (key) its count was read from
function roomsOf(b) {
  const out = [];
  const add = (key, type) => { const k = posInt(b[key]); for (let i = 0; i < (k && k < 100 ? k : 0); i++) out.push({ type, key }); };
  add('NumBdRms', 'Bedroom'); add('Num3Baths', 'Full Bathroom'); add('Num4Baths', 'Full Bathroom'); add('Num5Baths', 'Full Bathroom');
  add('Num2Baths', 'Half Bathroom / Powder Room');
  return out;
}
// where each filled field of structureOf / utilityOf was read: [row, column] pairs
const structureFrom = (b, r) => ({
  architectural_style_type: [[b, 'BldgType']], attachment_type: [[b, 'BldgType'], [r, 'PROPCLAS']], exterior_wall_material_primary: [[b, 'ExtDesc1']],
  roof_design_type: [[b, 'RoofDesc']], foundation_type: [[b, 'Foundat']], primary_framing_material: [[b, 'ConstFr']],
  roof_covering_material: [[b, 'RoofMatD']], roof_material_type: [[b, 'RoofMatD']], number_of_stories: [[b, 'Stories']],
  finished_basement_area: [[b, 'BsmtFin']], unfinished_basement_area: [[b, 'BsmtArea'], [b, 'BsmtFin']],
});
const utilityFrom = (b, land) => ({ heating_system_type: b ? [[b, 'HeatDesc']] : [], cooling_system_type: b ? [[b, 'CentrlAC']] : [],
  water_source_type: land ? [[land, 'Water']] : [], sewer_type: land ? [[land, 'Sewer']] : [] });

// ---- owners -------------------------------------------------------------------------------
// The roll prints each owner as one string, "LAST FIRST [MIDDLE]" for people. A name that is neither an organization
// nor a clean 2-4 token person name is not written (never guessed).
const ORG = /(^\d)|\b(L ?L ?C|INC|CORP|CORPORATION|CO|COMPANY|L ?P|LLP|LLLP|LTD|TRUST|TRUSTEES?|TR|TRS|BANK|ASSN|ASSOC|ASSOCIATES?|ASSOCIATION|REALTY|HOLDINGS?|PROPERTIES|PROPERTY|DEVELOPMENT|DEV|MANAGEMENT|MGMT|GROUP|ENTERPRISES?|PARTNERS|PARTNERSHIP|CHURCH|MINISTRIES|TEMPLE|CONGREGATION|SOCIETY|FOUNDATION|AUTHORITY|DISTRICT|TOWN|CITY|COUNTY|STATE|SCHOOL|UNIVERSITY|COLLEGE|HOSPITAL|CLUB|FUND|INSTITUTE|CENTER|RAILROAD|RAILWAY|DEPT|DEPARTMENT|ELECTRIC|GEORGIA|GWINNETT|HOMES|HOMEOWNERS|HOA|ESTATE|ESTATES|SERVICES?|SYSTEMS?|NATIONAL|AMERICA|AMERICAN|UNITED|USA|INTERNATIONAL|COMMUNITY|BOARD|COMMISSION|CONDOMINIUM|VENTURES?|INVESTMENTS?|CAPITAL|FUNDING|LENDING|MORTGAGE|BORROWER|OWNER|LIVING|REVOCABLE|IRREVOCABLE|FAMILY|PLLC|PC|PA|SFR|RESIDENTIAL|RENTAL|RENTALS|LEASING|LANDCO|FINANCE)\b/;
const CARE_OF = /^(C\/O\b|ATTN\b|%)/i;
const NAME_TOKEN = /^[A-Z]+(['\-][A-Z]+)*$/;
const SUFFIX = { JR: 'Jr.', SR: 'Sr.', II: 'II', III: 'III', IV: 'IV' };
export function owner(raw) {
  const name = str(raw);
  if (!name || CARE_OF.test(name)) return null;
  const up = name.toUpperCase();
  if (ORG.test(up)) return { kind: 'company', name };
  let suffix = null;
  const t = up.split('&')[0].replace(/[,.]/g, ' ').trim().split(/\s+/)
    .filter((x) => (SUFFIX[x] && !suffix ? ((suffix = SUFFIX[x]), false) : true));
  if (t.length < 2 || t.length > 4 || !t.every((x) => NAME_TOKEN.test(x))) return null;
  return { kind: 'person', last_name: titleCase(t[0]), first_name: titleCase(t[1]), middle_name: t.length > 2 ? titleCase(t.slice(2).join(' ')) : null, suffix_name: suffix };
}

// Deed reference "56311 18" (book page). "00000 00000" / "0 0" are placeholders, not a deed.
function deedRef(raw) {
  const v = str(raw);
  if (!v) return null;
  const [book, page, ...rest] = v.split(' ');
  if (rest.length || !/^\d+$/.test(book ?? '')) return { ref: v, book: null, page: null };
  if (/^0+$/.test(book) && (!page || /^0+$/.test(page))) return null;
  return { ref: v, book: String(Number(book)), page: page && /^\d+$/.test(page) && !/^0+$/.test(page) ? String(Number(page)) : null };
}
const instrument = (raw) => { const v = str(raw); return v && v !== '0' ? v : null; };

// ===================================== Seed =====================================
// The parcel's rows of a tax-digest capture: { roll, imps (in record order), land }
export function rowsOf(cap) {
  const recs = (cap && cap.records) || [];
  const pick = (t) => recs.filter((r) => r.table === t).map((r) => r.row);
  const roll = pick('ownership');
  const land = pick('land');
  if (roll.length !== 1) throw new Error(`expected one ownership roll row for ${cap && cap.parcel_identifier}, got ${roll.length}`);
  if (land.length > 1) throw new Error(`expected at most one land row for ${cap.parcel_identifier}, got ${land.length}`);
  return { roll: roll[0], imps: pick('improvement'), land: land[0] ?? null };
}

// Seed: parcel.json and address.json (the converter's propertyCore), and the Seed's request (lexicon #225: not a field
// of parcel/address; the split writes it as source_http_request.json). Site line "STREET, CITY, GA ZIP"; city only when
// it is a plain name; municipality from the tax district when it is a city (district 2 and up, not a CID/TAD).
export function seedOf(roll, request) {
  const pin = str(roll.PIN);
  if (!pin) throw new Error('roll row without PIN');
  const situs = str(roll.PROPERTYSTREET);
  const city = str(roll.PROPERTYCity);
  const zip = str(roll.PROPERTYZip)?.match(/^(\d{5})/)?.[1] ?? null;
  const cityOk = city && /^[A-Za-z][A-Za-z \-']+$/.test(city) && city.toUpperCase() !== 'COUNTY' ? city.toUpperCase() : null;
  const line = situs ? [situs, cityOk, ['GA', zip].filter(Boolean).join(' ')].filter(Boolean).join(', ') : null;
  const dist = str(roll.DISTNUM_DESC);
  const muniNum = num(roll.DISTNUM);
  const muni = Number.isInteger(muniNum) && muniNum >= 2 && dist && !/CID|TAD/.test(dist) ? titleCase(dist) : null;
  return {
    parcel: { parcel_identifier: pin },
    address: {
      unnormalized_address: line,
      ...(line && cityOk ? { city_name: cityOk } : {}),
      ...(line ? { state_code: 'GA', country_code: 'US' } : {}),
      ...(line && zip ? { postal_code: zip } : {}),
      ...(line && muni ? { municipality_name: muni } : {}),
    },
    request: sourceRequest(request),
  };
}

// ===================================== County group =====================================
// One property from its roll row, improvement rows and land row -> { files, cty, from } (file names -> entities /
// relationship files, County root). The Seed's parcel.json and address.json are included so the group can link them.
// from: per entity file and field, the [row, column] pairs its value was read from (see recordMapped).
export function transformParcel({ roll: r, imps, land }, request, stats = {}) {
  const seed = seedOf(r, request);
  const pin = seed.parcel.parcel_identifier;
  const base = { source_http_request: seed.request };
  const files = {}; const cty = {}; const from = {};
  const R = (...keys) => keys.map((k) => [r, k]);
  const rel = (name, from, to) => { files[name] = { from: link(from), to: link(to) }; return link(name); };

  const cls = classOf(r.PROPCLAS, r.PCDESC, stats);
  const dwellings = imps.filter((b) => str(b.ImprType) === 'DWELLING');
  const first = dwellings[0] ?? imps[0] ?? null;
  const bt = first ? shapeOf(first.BldgType, r.PROPCLAS) : null;
  const heatedRow = imps.length === 1 ? imps[0] : (dwellings.length === 1 ? dwellings[0] : null);
  const heated = heatedRow ? posInt(heatedRow.FinSize) : null;
  const built = year(first?.YrBuilt);
  const vacant = cls.type === 'VacantLand' || (!imps.length && /vacant/i.test(str(r.PCDESC) ?? ''));
  // Unimproved vacant land and common areas (no CAMA building, no dwelling or other improvement value) are land
  // parcels: lexicon #238 deprecated the property_type values VacantLand and ResidentialCommonElementsAreas (current:
  // LandParcel / Building / Unit / ManufacturedHome), and its property_has_address rule lets only a LandParcel carry a
  // street with no house number (Option A). Nothing is lost: build_status keeps VacantLand and property_usage_type the
  // use (ResidentialCommonElementsAreas for a common area). A parcel of those classes with an improvement keeps its type.
  const landRetyped = (cls.type === 'VacantLand' || cls.type === 'ResidentialCommonElementsAreas') &&
    !imps.length && !(num(r.DWLGVAL1) > 0) && !(num(r.OTHVAL1) > 0);
  if (landRetyped) bump(stats, 'property_type_land_parcel_unimproved');

  files['parcel.json'] = seed.parcel;
  files['address.json'] = seed.address;
  files['property.json'] = {
    ...base, parcel_identifier: pin,
    property_type: landRetyped ? 'LandParcel' : cls.type,
    property_usage_type: cls.usage,
    property_legal_description_text: str(r.LEGAL1),
    ...(imps.length ? { build_status: 'Improved' } : vacant ? { build_status: 'VacantLand' } : {}),
    ...(num(r.PROPCLAS) === 199 || num(r.PROPCLAS) === 198 ? { build_status: 'UnderConstruction' } : {}),
    ...(heated != null && heated >= 10 ? { livable_floor_area: String(heated) } : {}),
    ...(built ? { property_structure_built_year: built } : {}),
    ...(bt?.form ? { structure_form: bt.form } : {}),
    ...(CONDO.has(num(r.PROPCLAS)) ? { ownership_estate_type: 'Condominium' } : {}),
    ...(str(r.ZONEDESC) ? { zoning: str(r.ZONEDESC) } : {}),
  };
  const firstAt = (k) => (first ? [[first, k]] : []);
  from['property.json'] = {
    parcel_identifier: R('PIN'),
    property_type: landRetyped ? R('PROPCLAS', 'PCDESC', 'DWLGVAL1', 'OTHVAL1') : R('PROPCLAS', 'PCDESC'), property_usage_type: R('PROPCLAS'), property_legal_description_text: R('LEGAL1'),
    build_status: R('PROPCLAS', 'PCDESC'), livable_floor_area: heatedRow ? [[heatedRow, 'FinSize']] : [],
    property_structure_built_year: firstAt('YrBuilt'), structure_form: [...firstAt('BldgType'), ...R('PROPCLAS')],
    ownership_estate_type: R('PROPCLAS'), zoning: R('ZONEDESC'),
  };
  cty.property_has_parcel = [rel('relationship_property_parcel.json', 'property.json', 'parcel.json')];
  cty.property_has_address = rel('relationship_property_address.json', 'property.json', 'address.json');
  // lexicon #238 moved township, range, section and block from the address to location; the tax digest gives none of
  // them (nor a point), so they are null. Cites the Seed's request, as the site address does.
  files['location.json'] = { source_http_request: seed.request, township: null, range: null, section: null, block: null };
  cty.property_has_location = rel('relationship_property_location.json', 'property.json', 'location.json');

  // lot: land record size (square feet / acres), else the roll's legal acreage.
  const sqft = posInt(land?.SqFt), acres = pos(land?.Acres) ?? pos(r.LEGALAC);
  if (sqft || acres) {
    const ac = acres ? Math.round(acres * 10000) / 10000 : Math.round((sqft / 43560) * 10000) / 10000;
    const sf = sqft ?? (acres ? Math.round(acres * 43560) : null);
    files['lot.json'] = { ...base, ...nulls(LOT_REQUIRED), lot_area_sqft: sf > 0 ? sf : null, lot_size_acre: ac > 0 ? ac : null,
      lot_type: ac > 0 ? (ac > 0.25 ? 'GreaterThanOneQuarterAcre' : 'LessThanOrEqualToOneQuarterAcre') : null };
    const acAt = pos(land?.Acres) != null ? [[land, 'Acres']] : acres ? R('LEGALAC') : [[land, 'SqFt']];
    const sfAt = sqft ? [[land, 'SqFt']] : acAt;
    from['lot.json'] = { lot_area_sqft: sfAt, lot_size_acre: acAt, lot_type: acAt };
    cty.property_has_lot = rel('relationship_property_lot.json', 'property.json', 'lot.json');
  }

  // tax: the digest year. Appraised (fair market) land / building (+ other improvements) / total and the 40% assessed.
  const taxYear = Number(excelDate(r.ASSMNT1D)?.slice(0, 4)) || 2026;
  const land$ = num(r.LANDVAL1), bldg$ = num(r.DWLGVAL1), oth$ = num(r.OTHVAL1), total$ = num(r.TOTVAL1), assessed$ = num(r.TAXTOT1);
  if ([land$, bldg$, total$, assessed$].some((v) => v != null)) {
    files['tax_1.json'] = {
      ...base, tax_year: taxYear,
      property_building_amount: bldg$ != null ? bldg$ + (oth$ ?? 0) : null, monthly_tax_amount: null, period_start_date: null, period_end_date: null,
      ...(land$ != null ? { property_land_amount: land$ } : {}),
      ...(total$ != null ? { property_market_value_amount: total$ } : {}),
      ...(assessed$ != null ? { property_assessed_value_amount: assessed$ } : {}),
    };
    from['tax_1.json'] = { tax_year: excelDate(r.ASSMNT1D) ? R('ASSMNT1D') : [], property_building_amount: R('DWLGVAL1', 'OTHVAL1'),
      property_land_amount: R('LANDVAL1'), property_market_value_amount: R('TOTVAL1'), property_assessed_value_amount: R('TAXTOT1') };
    cty.property_has_tax = [rel('relationship_property_tax_1.json', 'property.json', 'tax_1.json')];
  }

  // sales 1..3 (most recent first): date, price, deed book/page and the land record's instrument number (only when
  // the land record carries the same deed reference and date in that slot). The roll repeats one transfer across
  // slots: an exact repeat is one sale.
  const sales = [];
  for (const i of [1, 2, 3]) {
    const date = excelDate(r[`SALE${i}D`]);
    const amt = pos(r[`SALE${i}AMT`]);
    const deed = deedRef(r[`DOC${i}REF`]);
    const landSame = land && str(land[`Doc${i}Ref`]) === str(r[`DOC${i}REF`]) && excelDate(land[`Sale${i}D`]) === date;
    const inst = landSame ? instrument(land[`Doc${i}Num`]) : null;
    if (!date && !amt && !deed && !inst) continue;
    const key = JSON.stringify([date, amt, deed?.ref, inst]);
    if (sales.some((s) => s.key === key)) continue;
    sales.push({ key, date, amt, deed, inst, i });
  }
  sales.forEach((s, k) => {
    const n = k + 1;
    files[`sales_history_${n}.json`] = { ...base, ownership_transfer_date: s.date, ...(s.amt ? { purchase_price_amount: s.amt } : {}) };
    from[`sales_history_${n}.json`] = { ownership_transfer_date: R(`SALE${s.i}D`), purchase_price_amount: R(`SALE${s.i}AMT`) };
    (cty.property_has_sales_history ??= []).push(rel(`relationship_property_sales_history_${n}.json`, 'property.json', `sales_history_${n}.json`));
    if (s.deed?.book || s.deed?.page || s.inst) {
      files[`deed_${n}.json`] = { ...base, ...(s.deed?.book ? { book: s.deed.book } : {}), ...(s.deed?.page ? { page: s.deed.page } : {}), ...(s.inst ? { instrument_number: s.inst } : {}) };
      from[`deed_${n}.json`] = { book: R(`DOC${s.i}REF`), page: R(`DOC${s.i}REF`), instrument_number: land ? [[land, `Doc${s.i}Num`]] : [] };
      (cty.sales_history_has_deed ??= []).push(rel(`relationship_sales_history_${n}_deed_${n}.json`, `sales_history_${n}.json`, `deed_${n}.json`));
    }
  });
  bump(stats, 'sales', sales.length);

  // current owners of record: buyers on the most recent sale (an undated sale when the roll has none), with the
  // roll's mailing address.
  const owners = [owner(r.OWNERNAME1), owner(r.OWNERNAME2)];
  for (const raw of [r.OWNERNAME1, r.OWNERNAME2]) if (str(raw) && !owner(raw)) bump(stats, CARE_OF.test(str(raw)) ? 'owner_care_of' : 'owner_unparsed');
  if (owners.some(Boolean)) {
    if (!sales.length) {
      files['sales_history_1.json'] = { ...base, ownership_transfer_date: null };
      cty.property_has_sales_history = [rel('relationship_property_sales_history_1.json', 'property.json', 'sales_history_1.json')];
    }
    const mailStreet = str(r.OWNERADDRESS1), mailCity = str(r.OWNERCITY);
    const n = { person: 0, company: 0 }; const seen = new Set(); let mailWritten = false;
    for (const [j, o] of owners.entries()) {
      if (!o) continue;
      const k = JSON.stringify(o); if (seen.has(k)) continue; seen.add(k);
      const i = ++n[o.kind]; const f = `${o.kind}_${i}.json`;
      const by = R(`OWNERNAME${j + 1}`);
      from[f] = { name: by, first_name: by, last_name: by, middle_name: by, suffix_name: by };
      files[f] = o.kind === 'company'
        ? { ...base, name: o.name, sunbiz_document_number: null }
        : { ...base, first_name: o.first_name, last_name: o.last_name, middle_name: o.middle_name, prefix_name: null,
            suffix_name: o.suffix_name, birth_date: null, us_citizenship_status: null, veteran_status: null };
      (cty[`sales_history_has_${o.kind}`] ??= []).push(rel(`relationship_sales_history_${o.kind}_${i}.json`, 'sales_history_1.json', f));
      if (mailStreet || mailCity) {
        if (!mailWritten) { files['address_2.json'] = { ...base, ...mailingAddress(r, stats) }; mailWritten = true; from['address_2.json'] = mailingFrom(R); }
        (cty[`${o.kind}_has_mailing_address`] ??= []).push(rel(`relationship_${o.kind}_mailing_address_${i}.json`, f, 'address_2.json'));
      }
    }
  }

  // buildings. One improvement: property -> structure, room layouts. Several: property -> Building layout i ->
  // structure i and room layouts. Utility from the first dwelling (or first improvement) and the land record.
  bump(stats, 'buildings', imps.length);
  const u = utilityOf(first, land, base);
  if (u) { files['utility.json'] = u; from['utility.json'] = utilityFrom(first, land); cty.property_has_utility = rel('relationship_property_utility.json', 'property.json', 'utility.json'); }
  const layoutBase = (extra) => ({ ...base, ...nulls(LAYOUT_REQUIRED), is_finished: true, is_exterior: false, ...extra });
  let li = 0;
  const addRooms = (b, parentFile, relKey, building) => {
    const counter = {};
    for (const { type: t, key } of roomsOf(b)) {
      counter[t] = (counter[t] ?? 0) + 1;
      const f = `layout_${++li}.json`;
      files[f] = layoutBase({ space_type: t, space_type_index: building ? `${building}.${counter[t]}` : String(counter[t]) });
      from[f] = { space_type: [[b, key]], space_type_index: [[b, key]] };
      (cty[relKey] ??= []).push(rel(`relationship_${parentFile.replace('.json', '')}_layout_${li}.json`, parentFile, f));
    }
  };
  if (imps.length === 1) {
    const s = structureOf(imps[0], base, r.PROPCLAS);
    if (s) { files['structure.json'] = { ...s, number_of_buildings: 1 }; from['structure.json'] = structureFrom(imps[0], r); cty.property_has_structure = rel('relationship_property_structure.json', 'property.json', 'structure.json'); }
    addRooms(imps[0], 'property.json', 'property_has_layout');
  } else if (imps.length > 1) {
    imps.forEach((b, i) => {
      const n = i + 1; const f = `layout_${++li}.json`;
      files[f] = layoutBase({
        space_type: 'Building', space_type_index: String(n), building_number: n,
        ...(year(b.YrBuilt) ? { built_year: year(b.YrBuilt) } : {}),
        ...(posInt(b.FinSize) ? { livable_area_sq_ft: posInt(b.FinSize) } : {}),
      });
      from[f] = { built_year: [[b, 'YrBuilt']], livable_area_sq_ft: [[b, 'FinSize']] };
      (cty.property_has_layout ??= []).push(rel(`relationship_property_layout_${li}.json`, 'property.json', f));
      const s = structureOf(b, base, r.PROPCLAS);
      if (s) {
        files[`structure_${n}.json`] = s; from[`structure_${n}.json`] = structureFrom(b, r);
        (cty.layout_has_structure ??= []).push(rel(`relationship_layout_${li}_structure_${n}.json`, f, `structure_${n}.json`));
      }
      addRooms(b, f, 'layout_has_layout', n);
    });
  }
  return { files, cty, from };
}

// files + County root -> the group form (keys are the file names without .json)
function filesToGroup(files, cty) {
  const stem = (l) => l['/'].replace(/^\.\//, '').replace(/\.json$/, '');
  const relationships = {};
  for (const [t, v] of Object.entries(cty)) {
    const pair = (l) => { const r = files[`${stem(l)}.json`]; return [stem(r.from), stem(r.to)]; };
    relationships[t] = Array.isArray(v) ? v.map(pair) : pair(v);
  }
  const entities = {};
  for (const [f, v] of Object.entries(files)) if (!(v && v.from && v.to)) entities[f.replace(/\.json$/, '')] = v;
  return { entities, relationships, seed: { address: 'address', parcel: 'parcel' } };
}

// Which class each entity is, from the relationship types that link it (mailing_address is an address).
function classes(group) {
  const cls = {};
  for (const [t, v] of Object.entries(group.relationships)) {
    const [a, b0] = t.split('_has_'); const b = b0 === 'mailing_address' ? 'address' : b0;
    for (const [fr, to] of pairsOf(v)) { cls[fr] = a; cls[to] = b; }
  }
  return cls;
}

// The Seed's unnormalized site address -> a new structured address (lexicon normalized_address) linked from
// property_has_address (bulk/handler.js repairSiteAddress, plus the structure_form check below). The Seed's address
// entity stays untouched so the property ID never changes, and is not linked (no class of the County group since #238).
// An address the rules cannot repair (counted as address_repair_reason_<code>): decision of 18 Dec, option A, as far
// as the live schema allows it. property_to_normalized_address requires a street name on every address, a street
// number unless the property is a LandParcel, and a unit for a Unit, a condo-like estate or an ApartmentUnit/Loft. So a
// LandParcel whose street is known without its number ("0 SAMPLE RD") gets its address with street_number null
// (address_partial); any other such property gets no address and no property_has_address (address_not_written_<code>).
// Nothing is invented.
const UNIT_FORMS = new Set(['ApartmentUnit', 'Loft']);
const HELD_ESTATES = new Set(['Condominium', 'Cooperative', 'Timeshare', 'NonWarrantableCondo']);
function repairSiteAddress(group, seedRequest, stats) {
  const seedKey = group.seed.address;
  const seedAddr = group.entities[seedKey];
  const cur = pairsOf(group.relationships.property_has_address);
  if (!cur.length || !cur.some(([, to]) => to === seedKey)) return;
  delete group.relationships.property_has_address;
  const propKey = cur[0][0];
  const prop = group.entities[propKey];
  const text = seedAddr && !seedAddr.street_name ? seedAddr.unnormalized_address : null;
  const { fields, reason } = streetParts(text, { city: seedAddr && seedAddr.city_name, state: seedAddr && seedAddr.state_code });
  const unitNeeded = unitRequired({ propertyType: prop?.property_type, ownershipEstateType: prop?.ownership_estate_type, homesAtStreetAddress: 1 })
    || UNIT_FORMS.has(prop?.structure_form);
  if (reason) {
    bump(stats, `address_repair_reason_${reason}`);
    if (!(prop?.property_type === 'LandParcel' && fields.street_name && !unitNeeded)) { bump(stats, `address_not_written_${reason}`); return; }
    bump(stats, 'address_partial');
  } else if (unitNeeded && !fields.unit_identifier && prop?.property_type === 'Unit') {
    // A property_type Unit (an office or warehouse condo) needs its unit whatever the estate: no address without one.
    // The lexicon's property_to_normalized_address also needs a unit for structure_form ApartmentUnit/Loft (a CAMA
    // "Condominium" building on a non-condo class); unitRequired does not check structure_form.
    bump(stats, 'address_repair_reason_UNIT_REQUIRED_NOT_FOUND');
    bump(stats, 'address_not_written_UNIT_REQUIRED_NOT_FOUND');
    return;
  } else if (unitNeeded && !fields.unit_identifier) {
    // A condo whose situs (the roll's PROPERTYSTREET, the postal address) has no unit, e.g. a townhouse condo with its
    // own house number: decision of 22 Dec, as Clark (#997) and Cobb (#1009). The address is written without a unit and
    // the condo markers the lexicon ties to a unit are held: ownership_estate_type Condominium (and the like) and the
    // ApartmentUnit / Loft structure_form Gwinnett derives from the CAMA building type "Condominium". property_type
    // and usage stay as the roll says. Counted as condo_estate_held_no_unit. The legal description's unit is never taken.
    if (HELD_ESTATES.has(prop.ownership_estate_type)) prop.ownership_estate_type = null;
    if (UNIT_FORMS.has(prop.structure_form)) prop.structure_form = null;
    bump(stats, 'condo_estate_held_no_unit');
    bump(stats, 'address_repaired');
  } else bump(stats, 'address_repaired');
  const f = { ...ADDRESS_NULLS, ...fields };
  for (const k of ['city_name', 'state_code', 'postal_code']) {
    if (!f[k] && seedAddr && seedAddr[k]) {
      const cand = { ...f, [k]: seedAddr[k] };
      if (!schemaProblem(cand)) f[k] = seedAddr[k];
    }
  }
  const siteKey = '+site_address';
  group.entities[siteKey] = {
    source_http_request: seedRequest,
    ...f,
    county_name: 'Gwinnett',
    ...(seedAddr.municipality_name ? { municipality_name: seedAddr.municipality_name } : {}),
    country_code: seedAddr.country_code || 'US',
  };
  group.relationships.property_has_address = [propKey, siteKey];
}

// Every field normalized_address requires, null until known.
const ADDRESS_NULLS = Object.fromEntries(['street_number', 'street_pre_directional_text', 'street_name', 'street_suffix_type',
  'street_post_directional_text', 'unit_identifier', 'city_name', 'state_code', 'postal_code', 'plus_four_postal_code',
  'route_number'].map((k) => [k, null]));
// The street parts of an address text: parseAddress's fields when it parses ({ fields, reason: null }); otherwise
// { fields, reason } with the parts still known. A street with no house number ("0 SAMPLE RD", or no number at all) is
// split by the same rules after a stand-in number that is dropped again, so street_number stays null. Any other
// reason keeps no street part.
export function streetParts(text, hint) {
  const p = parseAddress(text, hint);
  if (p.status === 'parsed') return { fields: p.fields, reason: null };
  let fields = {};
  if (p.reason === 'NO_HOUSE_NUMBER') {
    const [street0, ...rest] = String(text).split(',');
    const toks = street0.trim().split(/\s+/);
    const street = /^0+$/.test(toks[0]) ? toks.slice(1) : /\d/.test(toks[0]) ? null : toks;
    const q = street && street.length ? parseAddress([`1 ${street.join(' ')}`, ...rest].join(','), hint) : null;
    if (q && q.status === 'parsed') fields = { ...q.fields, street_number: null };
  }
  return { fields, reason: p.reason };
}

// The owners' mailing address (lexicon #238: a normalized_address) from the roll's OWNERADDRESS1, OWNERCITY,
// OWNERSTATE and OWNERZIP: the street split by the shared rules when they parse it (a PO box or a foreign line keeps no
// street part), the city, state and ZIP from their own columns when the lexicon patterns take them. Nothing invented.
function mailingAddress(r, stats) {
  const street = str(r.OWNERADDRESS1);
  const city = str(r.OWNERCITY) && str(r.OWNERCITY).toUpperCase();
  const state = str(r.OWNERSTATE) && str(r.OWNERSTATE).toUpperCase();
  const zipM = (str(r.OWNERZIP) || '').match(/^(\d{5})(?:-?(\d{4}))?$/);
  const p = street ? parseAddress(street, { city: null, state: null }) : { status: 'reason', reason: 'NO_ADDRESS_TEXT' };
  const f = { ...ADDRESS_NULLS, ...(p.status === 'parsed' ? p.fields : {}) };
  bump(stats, p.status === 'parsed' ? 'mailing_address_street_split' : `mailing_address_street_${p.reason}`);
  const add = (k, v) => { if (!f[k] && v && !schemaProblem({ ...f, [k]: v })) f[k] = v; };
  add('city_name', city); add('state_code', state);
  if (zipM) { add('postal_code', zipM[1]); if (zipM[2] && zipM[2] !== '0000') add('plus_four_postal_code', zipM[2]); }
  // a two-letter state with a US ZIP is a US address; anything else (a foreign line) has no country we know
  f.country_code = f.state_code && f.postal_code ? 'US' : null;
  return f;
}
const mailingFrom = (R) => ({
  ...Object.fromEntries(['street_number', 'street_pre_directional_text', 'street_name', 'street_suffix_type',
    'street_post_directional_text', 'unit_identifier'].map((k) => [k, R('OWNERADDRESS1')])),
  city_name: R('OWNERCITY'), state_code: R('OWNERSTATE'), postal_code: R('OWNERZIP'), plus_four_postal_code: R('OWNERZIP'),
});

// ===================================== driver =====================================
// The County group for one parcel's tax-digest capture: entities [{name, obj}] (not the Seed's address and parcel)
// and relationships [{type, name, from, to}]. seedRequest: the input's source_http_request.json (the Seed's request);
// without one, the request the split writes there. map: ctx.map of elephant-cli (or null), to record what each filled
// field was read from (recordMapped).
export function buildGroup(cap, pid, stats = {}, seedRequest = null, map = null) {
  if (!cap) throw new Error(`no tax-digest capture for ${pid}`);
  if (cap.parcel_identifier !== pid) throw new Error(`capture tax-digest is for ${cap.parcel_identifier}, not ${pid}`);
  const rows = rowsOf(cap);
  if (str(rows.roll.PIN) !== pid) throw new Error(`roll row ${rows.roll.PIN} is not ${pid}`);
  const { files, cty, from } = transformParcel(rows, cap.source && cap.source.request, stats);
  const group = filesToGroup(files, cty);
  const cls0 = classes(group);
  const seedReq = seedRequest || sourceRequest(cap.source && cap.source.request);
  repairSiteAddress(group, seedReq, stats);
  group.entities.location.source_http_request = seedReq; // the location cites the Seed's request, as address_1 does
  const cls = { ...cls0, ...classes(group) };
  const name = {}; const counters = {}; const entities = [];
  for (const [k, e] of Object.entries(group.entities)) {
    if (k === group.seed.parcel) { name[k] = 'parcel'; continue; }
    if (k === group.seed.address) { name[k] = 'address'; continue; }
    if (k === '+site_address') { name[k] = 'address_1'; entities.push({ name: 'address_1', obj: e }); continue; }
    if (!cls[k]) throw new Error(`entity ${k} without relationship in ${pid}`);
    counters[cls[k]] = (counters[cls[k]] || 0) + 1;
    const n = `${cls[k] === 'address' ? 'mailing_' : ''}${cls[k]}_${counters[cls[k]]}`;
    name[k] = n; entities.push({ name: n, obj: e });
  }
  const relationships = []; const rc = {};
  for (const [t, v] of Object.entries(group.relationships)) {
    for (const [fr, to] of pairsOf(v)) {
      rc[t] = (rc[t] || 0) + 1;
      relationships.push({ type: t, name: `relationship_${t}_${rc[t]}`, from: name[fr], to: name[to] });
    }
  }
  const out = linkRequests({ entities, relationships }, seedReq);
  if (map) {
    const byName = new Map(Object.entries(from).map(([f, src]) => [name[f.replace(/\.json$/, '')], src]));
    // address_1 is split from the Seed's site line, which seedOf makes of the roll's PROPERTYSTREET, PROPERTYCity,
    // PROPERTYZip and (municipality) DISTNUM / DISTNUM_DESC
    const at = (...keys) => keys.map((k) => [rows.roll, k]);
    byName.set('address_1', { ...Object.fromEntries(['street_number', 'street_pre_directional_text', 'street_name', 'street_suffix_type',
      'street_post_directional_text', 'unit_identifier'].map((k) => [k, at('PROPERTYSTREET')])),
    // the Seed line is "<street>, <city>, GA <zip>" (seedOf): the parser takes the city and ZIP from the segments of
    // their own columns, and from the street column's text only when seedOf left them out
    ...(() => { const s = seedOf(rows.roll, cap.source && cap.source.request).address;
      const zip = s.postal_code ? at('PROPERTYZip') : at('PROPERTYSTREET');
      return { city_name: s.city_name ? at('PROPERTYCity') : at('PROPERTYSTREET'), postal_code: zip, plus_four_postal_code: zip }; })(),
    municipality_name: at('DISTNUM', 'DISTNUM_DESC') });
    recordMapped(map, out.entities, byName, { 'tax-digest': cap });
  }
  return { ...out, stats };
}

// ===================================== mapped work (elephant-cli map) =====================================
/**
 * Records, through elephant-cli's ctx.map, the capture values each filled field was read from (with
 * `package --record-work`, one `work` record per JSONPath and field). `from` holds, per entity name and field, the
 * [row, column] pairs of the parsed capture; recordMapped finds each row's keys from its capture's root. A field left
 * null records nothing, and neither does a column that the row does not have (it is skipped). map only records here: its return value is not used,
 * so every value written is the one buildGroup computed.
 */
export function recordMapped(map, entities, from, captures) {
  const origin = new WeakMap();
  const index = (capture, node, keys) => {
    if (node === null || typeof node !== 'object') return;
    origin.set(node, { capture, keys });
    for (const k of Object.keys(node)) index(capture, node[k], keys.concat(Array.isArray(node) ? Number(k) : k));
  };
  for (const [name, c] of Object.entries(captures)) if (c) index(name, c, []);
  for (const { name, obj } of entities) {
    const src = from.get(name);
    if (!src) continue;
    for (const [field, pairs] of Object.entries(src)) {
      if (obj[field] == null) continue;
      for (const [node, key] of pairs) {
        const at = origin.get(node);
        if (at && Object.prototype.hasOwnProperty.call(node, key)) map(at.capture, at.keys.concat(key), { entity: name, field, class: requestClassOf(name) });
      }
    }
  }
}

// ===================================== source requests (lexicon #225) =====================================
// An entity's request is not one of its fields since lexicon #225: linkRequests() writes each distinct request once
// as source_http_request_<n> and links every entity to its request with <class>_has_source_http_request. The Seed's
// parcel is linked to the Seed's request, the input's source_http_request.json. The Seed's address (an
// unnormalized_address) is no class of the County group since lexicon #238, so it is not linked.
const REQUEST_CLASSES = new Set(['company', 'deed', 'geometry', 'layout', 'location', 'lot', 'normalized_address', 'parcel', 'person', 'property',
  'sales_history', 'structure', 'tax', 'utility']);
export function requestClassOf(name) {
  const base = name.replace(/(_\d+)+$/, '');
  // address_1, mailing_address_2: lexicon #238 replaced the address class with normalized_address
  const cls = /address/.test(base) ? 'normalized_address' : base.replace(/^(geometry|company|person)_.*$/, '$1');
  if (!REQUEST_CLASSES.has(cls)) throw new Error(`no source_http_request relationship for entity ${name}`);
  return cls;
}
export function linkRequests({ entities, relationships }, seedRequest, seedNames = ['parcel']) {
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
  if (!ctx.input.parcel || !ctx.input.parcel.parcel_identifier) throw new Error('input has no parcel.json with a parcel_identifier');
  const pid = ctx.input.parcel && ctx.input.parcel.parcel_identifier;
  const listed = ((ctx.input.captures && ctx.input.captures.captures) || []).map((c) => c.name);
  if (!listed.includes('tax-digest')) throw new Error('captures.json lists no tax-digest capture');
  const cap = JSON.parse(await ctx.readCapture('tax-digest'));
  const map = typeof ctx.map === 'function' ? ctx.map : null;
  const { entities, relationships, stats } = buildGroup(cap, pid, {}, ctx.input.source_http_request || null, map);
  // `elephant-cli transform` stages no Seed: the handler writes the parcel entity the group links (the input's parcel.json,
  // unchanged), so every parcel_identifier in the group is the input's.
  await ctx.writeJson('parcel', ctx.input.parcel);
  for (const e of entities) await ctx.writeJson(e.name, e.obj);
  for (const r of relationships) await ctx.writeRelationship(r);
  if (ctx.logger && ctx.logger.info) ctx.logger.info(JSON.stringify({ parcel: pid, stats }));
}
