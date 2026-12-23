// Denton County, TX (DCAD) per-parcel County handler for `elephant-cli package` (Transform's elephant engine).
// Self-contained: no network, no filesystem, no imports. It reads one parcel's raw official records, which
// denton/bulk/split.mjs put in the input zip, and writes the County data group:
//
//   captures/cama.json            the parcel's record from DCAD's 2026 certified Prodigy JSON export, verbatim
//                                 (2026%20CERTIFIED%20DATA%20-%20JSON.zip): property, lot, structure, layouts,
//                                 utility, 2026 tax with taxing units and exemptions, sales, deeds, owners
//   captures/cama-roll-<yyyy>.json  the parcel's lines from that year's DCAD certified/corrected Legacy 8.0.x roll
//                                 (APPRAISAL_INFO.TXT and APPRAISAL_ENTITY_INFO.TXT, fixed width, verbatim):
//                                 the year's tax row, its taxing units and their exemption amounts
//   captures/gis-parcels.json     the parcel's features from DCAD's nightly_geodatabase.gdb.zip layer
//                                 Parcels_Certified_2026 (attributes and the shape in EPSG:2276, as stored):
//                                 the parcel polygon
//
// The rules are those of denton/transform/denton-dcad-transform.py (v0.4.1, the County base Atlas published)
// and denton/gap-data/denton-dcad-transform-v052.py (its gap fill), read here from the raw records instead of
// the job's intermediate tables. Differences are listed in denton/bulk/README.md. Nothing is invented: a value
// the source does not carry is null or left out, and every record the source has is written.
//
// The Seed (parcel.json, address.json) is written by the split with seedFromRecord below (the same rule the
// published Seed used), so the property CID is the published one. The Seed's unnormalized site address is then
// split by the synced _shared/address-repair rules into a structured address_1 linked from property_has_address.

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
// === END GENERATED _shared/address-repair ===// === END GENERATED _shared/address-repair ===

// ============================ lexicon #238: normalized_address (site and mailing) ============================
// Since lexicon #238 (17 Dec 2026) the County group's addresses are normalized_address: street parts only, no
// unnormalized text, no township/range/section/block (they moved to location). property_has_address is required, and
// its relationship schema needs a street_name on every address, a street_number unless the property is a
// LandParcel, and a unit_identifier for units, condos, co-ops, timeshares, apartment units and lofts.
const USPS_STATE = { ALABAMA: 'AL', ALASKA: 'AK', ARIZONA: 'AZ', ARKANSAS: 'AR', CALIFORNIA: 'CA', COLORADO: 'CO',
  CONNECTICUT: 'CT', DELAWARE: 'DE', 'DISTRICT OF COLUMBIA': 'DC', FLORIDA: 'FL', GEORGIA: 'GA', HAWAII: 'HI', IDAHO: 'ID',
  ILLINOIS: 'IL', INDIANA: 'IN', IOWA: 'IA', KANSAS: 'KS', KENTUCKY: 'KY', LOUISIANA: 'LA', MAINE: 'ME', MARYLAND: 'MD',
  MASSACHUSETTS: 'MA', MICHIGAN: 'MI', MINNESOTA: 'MN', MISSISSIPPI: 'MS', MISSOURI: 'MO', MONTANA: 'MT', NEBRASKA: 'NE',
  NEVADA: 'NV', 'NEW HAMPSHIRE': 'NH', 'NEW JERSEY': 'NJ', 'NEW MEXICO': 'NM', 'NEW YORK': 'NY', 'NORTH CAROLINA': 'NC',
  'NORTH DAKOTA': 'ND', OHIO: 'OH', OKLAHOMA: 'OK', OREGON: 'OR', PENNSYLVANIA: 'PA', 'RHODE ISLAND': 'RI',
  'SOUTH CAROLINA': 'SC', 'SOUTH DAKOTA': 'SD', TENNESSEE: 'TN', TEXAS: 'TX', UTAH: 'UT', VERMONT: 'VT', VIRGINIA: 'VA',
  WASHINGTON: 'WA', 'WEST VIRGINIA': 'WV', WISCONSIN: 'WI', WYOMING: 'WY', 'PUERTO RICO': 'PR' };
const USPS_CODES = new Set(Object.values(USPS_STATE));
/** A US state as its USPS code ("TX", "TEXAS" -> "TX"), else null (a foreign or unreadable state). */
export function uspsState(v) {
  const t = v == null ? '' : String(v).replace(/[.\s]+/g, ' ').trim().toUpperCase();
  return USPS_CODES.has(t) ? t : USPS_STATE[t] || null;
}

/**
 * Option A (Mykyta, 18 Dec 2026): a parcel whose site address has no house number is still published with the parts
 * the source gives. The lexicon accepts that only for a LandParcel with a street name, so only that case is written:
 * the shared rules parse the street part (they need a leading house number to split the line, so "1" stands in for the
 * missing one while parsing and is never written), and street_number is null. Returns the parsed fields or null.
 */
export function streetWithoutNumber(text, hint) {
  const t = text == null ? '' : String(text).trim().replace(/^0+\s+/, ''); // "0 MAIN ST": a no-number situs
  // a leading digit is a house number, except an ordinal street name ("6TH ST", "1ST ST"): that is the street itself
  // (not two streets: "2ND & 3RD ST" stays unwritten)
  const ordinal = /^\d{1,3}(ST|ND|RD|TH)\s/i.test(t) && !/[&/]/.test(t.split(',')[0]);
  if (!t || (/^\d/.test(t) && !ordinal)) return null;
  // the first segment must be a street: not the city or "ST 12345" of a text with no street ("DALLAS, TX 75201")
  const head = t.split(',')[0].trim().toUpperCase();
  if (hint && hint.city && head === String(hint.city).trim().toUpperCase()) return null;
  if (/^[A-Z]{2}(\s+\d{5}(-?\d{4})?)?$/.test(head)) return null;
  const p = parseAddress(`1 ${t}`, hint);
  if (p.status !== 'parsed' || !p.fields.street_name) return null;
  return { ...p.fields, street_number: null };
}

/**
 * An owner's mailing address as a normalized_address: the street line split by the shared rules, the city, state and
 * ZIP from the source's own columns. null when the line does not parse to a street address (a PO box, a foreign or
 * unreadable address): normalized_address has no field for those, so they are not written.
 */
export function mailingNormalized({ street, city, state, zip, zip4 }, stats) {
  const st = uspsState(state);
  const c = city == null ? null : String(city).replace(/\s+/g, ' ').trim().toUpperCase() || null;
  const z = zip == null ? '' : String(zip).trim();
  const z5 = /^\d{5}/.test(z) ? z.slice(0, 5) : null;
  const z4 = zip4 != null && /^\d{4}$/.test(String(zip4).trim()) && String(zip4).trim() !== '0000' ? String(zip4).trim()
    : (/^\d{5}-?(\d{4})$/.test(z) && !/0000$/.test(z) ? z.slice(-4) : null);
  const why = !street ? 'NO_ADDRESS_TEXT' : !st ? 'NOT_US_STATE' : null;
  if (why) { stats[`mailing_address_not_written_${why}`] = (stats[`mailing_address_not_written_${why}`] || 0) + 1; return null; }
  const p = parseAddress([String(street).trim(), c, [st, z5].filter(Boolean).join(' ')].filter(Boolean).join(', '), { city: c, state: st });
  if (p.status !== 'parsed') { stats[`mailing_address_not_written_${p.reason}`] = (stats[`mailing_address_not_written_${p.reason}`] || 0) + 1; return null; }
  const f = { ...p.fields };
  if (!f.city_name && c && !schemaProblem({ ...f, city_name: c })) f.city_name = c;
  if (!f.postal_code && z5) f.postal_code = z5;
  if (!f.plus_four_postal_code && z4) f.plus_four_postal_code = z4;
  if (schemaProblem(f)) { stats.mailing_address_not_written_SCHEMA_PATTERN_FAIL = (stats.mailing_address_not_written_SCHEMA_PATTERN_FAIL || 0) + 1; return null; }
  stats.mailing_address_written = (stats.mailing_address_written || 0) + 1;
  return { ...f, state_code: f.state_code || st, country_code: 'US', route_number: null };
}

// ===================================== helpers =====================================
const s = (v) => (v == null ? '' : String(v).trim());
const num = (v) => {
  if (v == null || (typeof v === 'string' && !v.trim())) return null;
  const x = Number(v);
  return Number.isFinite(x) ? x : null;
};
const intval = (v) => { const x = num(v); return x == null ? null : Math.trunc(x); };
const yearval = (v) => { const x = intval(v); return x != null && x >= 1700 && x <= 2030 ? x : null; };
const first = (l) => (Array.isArray(l) && l.length && l[0]) || {};
const bump = (stats, k, n = 1) => { stats[k] = (stats[k] || 0) + n; };
const nulls = (keys) => Object.fromEntries(keys.map((k) => [k, null]));

// A receipt's request -> lexicon source_http_request (the query, if any, as multiValueQueryString)
export function requestOf(req) {
  const u = new URL(req.url);
  if (!u.search) return { method: req.method || 'GET', url: req.url };
  const mv = {};
  for (const [k, v] of u.searchParams) (mv[k] = mv[k] || []).push(v);
  return { method: req.method || 'GET', url: `${u.origin}${u.pathname}`, multiValueQueryString: mv };
}

// DATE-Q v1 (v0.4.1): only real calendar dates with a year in 1800..2030; anything else is dropped, not repaired
export function date10(v) {
  const t = s(v);
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(t);
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  return y >= 1800 && y <= 2030 ? t.slice(0, 10) : null;
}

// ===================================== Seed =====================================
// The published Seed (v0.4.1): parcel_identifier = DCAD pID; unnormalized_address = primary situs
// "<num> <prefix> <street> <suffix>[ <secondary>], <city>, <state or TX> <zip>"; latitude/longitude = the
// record's geometry point when it lies inside Denton County, else null.
const BOUNDS = { latMin: 32.5, latMax: 33.7, lonMin: -97.7, lonMax: -96.6 };
export function pointOf(rec) {
  let g;
  try { g = JSON.parse(rec.geometry ?? 'null'); } catch { return { lat: null, lon: null, why: 'unparseable' }; }
  if (!Array.isArray(g) || g.length !== 2) return { lat: null, lon: null, why: 'none' };
  const lat = Number(g[0]); const lon = Number(g[1]);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return { lat: null, lon: null, why: 'unparseable' };
  if (!(lat > BOUNDS.latMin && lat < BOUNDS.latMax && lon > BOUNDS.lonMin && lon < BOUNDS.lonMax)) return { lat: null, lon: null, why: 'out_of_county' };
  return { lat, lon, why: null };
}
export function situsOf(rec) {
  const list = rec.situses || [];
  const situs = list.find((x) => x && x.primarySitus) || first(list);
  if (!s(situs.streetName) && !s(situs.city)) return null;
  const street = [s(situs.streetNum), s(situs.streetPrefix), s(situs.streetName), s(situs.streetSuffix)].filter(Boolean).join(' ');
  const unit = s(situs.streetSecondary);
  const stateZip = [s(situs.state) || 'TX', s(situs.zip)].filter(Boolean).join(' ');
  return [street + (unit ? ` ${unit}` : ''), s(situs.city), stateZip].filter(Boolean).join(', ');
}
// {parcel, address, request} for the Seed; address is null for an account with no situs street or city (DCAD has
// none). Since lexicon #225 the Seed's request is not a field of parcel/address: the split writes it as the input's
// source_http_request.json.
export function seedFromRecord(rec, request) {
  const pid = s(rec.pID);
  if (!/^\d+$/.test(pid)) throw new Error(`invalid pID ${pid}`);
  const req = requestOf(request);
  const parcel = { parcel_identifier: pid };
  const unnorm = situsOf(rec);
  if (unnorm == null) return { parcel, address: null, request: req };
  const { lat, lon } = pointOf(rec);
  return { parcel, address: { unnormalized_address: unnorm, latitude: lat, longitude: lon }, request: req };
}

// ===================================== NIGHTLY-NEW (denton-dcad-nightly-new.py) =====================================
// An account created after certification has no certified record: its row of DCAD's nightly appraisal roll is reshaped
// into the certified-record fields the rules read (record() of denton/gap-data/denton-dcad-nightly-new.py). No tax (the
// nightly roll carries next year's preliminary values), no taxing units, no point; one deed (the roll's latest
// conveyance) without a price. The owner's mailing address is the roll's delivery line, city, state and zip.
const nv = (v) => { const t = v == null ? '' : String(v).trim(); return t || null; };
// the .xlsx holds dates as day serials (1900 date system); the roll's text form is kept as it is
function sheetDate(v) {
  const t = nv(v);
  if (t == null || !/^\d+(\.\d+)?$/.test(t)) return t;
  const d = new Date(Date.UTC(1899, 11, 30) + Math.floor(Number(t)) * 86400000);
  return d.toISOString().slice(0, 10);
}
// The nightly roll lists an account once per owner and once per situs (and per polygon part): the property columns
// repeat on every row; the owner, situs, owner value split and shape columns differ. The account is all of its rows:
// the first row is the base (the row split.mjs builds the Seed from), each further distinct owner is an owner and each
// further distinct situs a secondary situs. Rows whose property columns differ are not one account: throw.
const NIGHTLY_PROPERTY_COLUMNS = ['pid', 'propType', 'stateCodes', 'legalDescription', 'legalAcreage', 'geoID', 'cad_zoning',
  'imprvActualYearBuilt', 'imprvEffYearBuilt', 'imprvMainArea', 'imprvTotalArea', 'landTotalSqft',
  'deedID', 'deedType', 'deedDt', 'volume', 'page', 'instrumentNum'];
export function nightlyAccount(rows) {
  if (!Array.isArray(rows) || !rows.length) throw new Error('no nightly roll row');
  const [first, ...more] = rows;
  for (const r of more) {
    for (const k of NIGHTLY_PROPERTY_COLUMNS) {
      if (nv(r[k]) !== nv(first[k])) throw new Error(`nightly roll rows of ${nv(first.pid)} differ in ${k}`);
    }
  }
  const rec = nightlyRecord(first);
  const situsKey = ({ primarySitus, ...x }) => JSON.stringify(x);
  const situsKeys = new Set(rec.situses.map(situsKey));
  const ownerKeys = new Set(rec.owners.map((x) => JSON.stringify(x)));
  for (const r of more) {
    const o = nightlyRecord(r);
    for (const x of o.situses) {
      const k = situsKey(x);
      if (situsKeys.has(k)) continue;
      situsKeys.add(k); rec.situses.push(fromRow(NIGHTLY_COLUMNS.get(x).row, { ...x, primarySitus: 0 }, NIGHTLY_COLUMNS.get(x).columns));
    }
    for (const x of o.owners) {
      const k = JSON.stringify(x);
      if (!ownerKeys.has(k)) { ownerKeys.add(k); rec.owners.push(x); }
    }
  }
  return rec;
}
// A synthesized record's objects -> the nightly row and the row column each of their keys was read from, so the
// fields built from them are recorded as mapped from that column (see Group.add)
const NIGHTLY_COLUMNS = new WeakMap();
const fromRow = (row, obj, columns) => { NIGHTLY_COLUMNS.set(obj, { row, columns }); return obj; };
const sameColumns = (...keys) => Object.fromEntries(keys.map((k) => [k, k]));
export function nightlyRecord(r) {
  const codes = (r.stateCodes || '').split(',').filter((c) => c.trim());
  const acres = nv(r.legalAcreage);
  const hasSitus = nv(r.situsStreetName) || nv(r.situsCity);
  return nightlyColumns(r, {
    pID: Number(r.pid), pYear: null, propType: 'R',
    propertyLegalDescription: [{ legalDescription: nv(r.legalDescription), legalAcreage: acres }],
    propertyIdentification: [{ geoID: nv(r.geoID) }],
    propertyCharacteristics: [{ zoning: nv(r.cad_zoning) }],
    propertyProfile: [{ stateCd: codes.length ? codes[0].trim() : null, stateCodes: r.stateCodes,
      imprvActualYearBuilt: nv(r.imprvActualYearBuilt), imprvEffYearBuilt: nv(r.imprvEffYearBuilt),
      imprvMainArea: nv(r.imprvMainArea), imprvTotalArea: nv(r.imprvTotalArea),
      landTotalSqft: nv(r.landTotalSqft), landTotalAcres: acres }],
    situses: hasSitus ? [{ primarySitus: 1, streetNum: nv(r.situsStreetNumb), streetPrefix: nv(r.situsStreetPrefix),
      streetName: nv(r.situsStreetName), streetSuffix: nv(r.situsStreetSuff), streetSecondary: null, city: nv(r.situsCity),
      state: nv(r.situsState), zip: nv(r.situsZip) }] : [],
    owners: nv(r.name) ? [{ name: nv(r.name), addrDeliveryLine: nv(r.addrDeliveryLine), addrUnitDesignator: nv(r.addrUnitDesignator),
      addrCity: nv(r.addrCity), addrState: nv(r.addrState), addrZip: nv(r.addrZip) }] : [],
    deeds: nv(r.deedDt) ? [{ deedID: nv(r.deedID), deedType: nv(r.deedType), deedDt: sheetDate(r.deedDt), volume: nv(r.volume),
      page: nv(r.page), instrumentNum: nv(r.instrumentNum) }] : [],
    sales: [], valuations: [], taxingunits: [], geometry: null,
  });
}
function nightlyColumns(r, rec) {
  fromRow(r, rec, { pID: 'pid' });
  fromRow(r, rec.propertyLegalDescription[0], sameColumns('legalDescription', 'legalAcreage'));
  fromRow(r, rec.propertyIdentification[0], sameColumns('geoID'));
  fromRow(r, rec.propertyCharacteristics[0], { zoning: 'cad_zoning' });
  fromRow(r, rec.propertyProfile[0], { stateCd: 'stateCodes', stateCodes: 'stateCodes', landTotalAcres: 'legalAcreage',
    ...sameColumns('imprvActualYearBuilt', 'imprvEffYearBuilt', 'imprvMainArea', 'imprvTotalArea', 'landTotalSqft') });
  for (const x of rec.situses) fromRow(r, x, { streetNum: 'situsStreetNumb', streetPrefix: 'situsStreetPrefix', streetName: 'situsStreetName',
    streetSuffix: 'situsStreetSuff', city: 'situsCity', state: 'situsState', zip: 'situsZip' });
  for (const x of rec.owners) fromRow(r, x, sameColumns('name', 'addrDeliveryLine', 'addrUnitDesignator', 'addrCity', 'addrState', 'addrZip'));
  for (const x of rec.deeds) fromRow(r, x, sameColumns('deedID', 'deedType', 'deedDt', 'volume', 'page', 'instrumentNum'));
  return rec;
}

// ===================================== owners (v0.4.1 rules) =====================================
const NAME_RE = /^[A-Z][a-z]*([ \-',.][A-Za-z][a-z]*)*$/;
const MIDDLE_RE = /^[A-Z][a-zA-Z\s\-',.]*$/;
const BUSINESS_RE = new RegExp('\\b(LLC|L\\.L\\.C|INC|INCORPORATED|CORP|CORPORATION|CO|COMPANY|LP|L\\.P|LTD|LLP|PLLC|PC|TRUST|TRS|TRSTS|TRTS|TRUSTEE|TRUSTEES|'
  + 'ESTATE|EST|BANK|CHURCH|MINISTRIES|ISD|SCHOOL|DISTRICT|CITY|COUNTY|STATE|TEXAS|AUTHORITY|ASSOCIATION|ASSN|HOA|'
  + 'PARTNERS|PARTNERSHIP|HOLDINGS|PROPERTIES|INVESTMENTS|VENTURES|GROUP|FUND|FOUNDATION|UNIVERSITY|COLLEGE|'
  + 'HOMES|HOMEBUILDERS|BUILDERS|DEVELOPMENT|REALTY|RENTALS?|CAPITAL|MANAGEMENT|SERVICES|ENTERPRISES|AMERICAN|'
  + 'NATIONAL|FEDERAL|UNITED|DEPT|DEPARTMENT|SOCIETY|CLUB|LEAGUE|MUD|FWSD|SUD|WSC|UTILITY|UTILITIES|RAILROAD|'
  + 'PIPELINE|ELECTRIC|ENERGY|OIL|GAS|BORROWER|SERIES|REIT|ACQUISITIONS?|OWNER|LENDING|MORTGAGE|SFR|'
  + 'COMMUNITY|DBA|ET\\s+AL|ETAL|ATTN|C/O|LIVING|REVOCABLE|IRREVOCABLE|FAMILY)\\b');
const SUFFIXES = { JR: 'Jr.', SR: 'Sr.', II: 'II', III: 'III', IV: 'IV' };
const cap1 = (p) => p.slice(0, 1).toUpperCase() + p.slice(1).toLowerCase();
const titleToken = (t) => t.split('-').map((seg) => seg.split("'").map(cap1).join("'")).join('-');
function personFrom(last, given, warn) {
  const toks = given.trim().split(/\s+/).filter(Boolean);
  let suffix = null;
  if (toks.length && SUFFIXES[toks[toks.length - 1].replace(/\.+$/, '')]) suffix = SUFFIXES[toks.pop().replace(/\.+$/, '')];
  if (!toks.length || !last.trim()) return null;
  const firstName = titleToken(toks[0]);
  const middle = toks.slice(1).map(titleToken).join(' ') || null;
  const lastName = last.trim().split(/\s+/).map(titleToken).join(' ');
  if (!NAME_RE.test(firstName) || !NAME_RE.test(lastName) || (middle && !MIDDLE_RE.test(middle))) { warn('owner_name_not_lexicon_pattern'); return null; }
  return { first_name: firstName, last_name: lastName, middle_name: middle, suffix_name: suffix };
}
// ['company', name] | ['persons', [..]] | [null, null]; anything unclear is not written (and counted)
export function parseOwner(name, warn = () => {}) {
  const n = s(name).toUpperCase().replace(/\s+/g, ' ');
  if (!n) return [null, null];
  if (BUSINESS_RE.test(n) || !n.includes(',')) return ['company', s(name).replace(/\s+/g, ' ')];
  const people = []; let last = null;
  for (const seg of n.split('&').map((x) => x.trim()).filter(Boolean)) {
    let given;
    if (seg.includes(',')) {
      if (seg.split(',').length !== 2) { warn('owner_name_multiple_commas'); return [null, null]; }
      [last, given] = seg.split(',').map((x) => x.trim());
    } else {
      given = seg;
      if (last == null || given.split(/\s+/).length > 3) { warn('owner_name_no_clear_surname'); return [null, null]; }
    }
    const p = personFrom(last, given, warn);
    if (!p) return [null, null];
    people.push(p);
  }
  return people.length ? ['persons', people] : [null, null];
}
// The owner's mailing address as a normalized_address (lexicon #238), from DCAD's free-form lines when any is filled:
// joined ("1 TEST RD, NOWHERE, TX 75000") and split by the shared rules, which must find a US state; else the delivery
// line (with its unit) split by the shared rules, with addrCity, addrState and addrZip. A PO box, a foreign address or
// a line the rules cannot parse is not written (counted in the stats).
export function mailingAddressOf(o, stats = {}) {
  const free = [o.addrFreeForm1, o.addrFreeForm2, o.addrFreeForm3].map(s).filter(Boolean);
  if (!free.length) {
    const line = s(o.addrDeliveryLine);
    return mailingNormalized({ street: line ? line + (s(o.addrUnitDesignator) ? ` ${s(o.addrUnitDesignator)}` : '') : null,
      city: s(o.addrCity), state: s(o.addrState), zip: s(o.addrZip) }, stats);
  }
  const p = parseAddress(free.join(', '), {});
  const why = p.status !== 'parsed' ? p.reason : !uspsState(p.fields.state_code) ? 'NOT_US_STATE' : null;
  if (why) { bump(stats, `mailing_address_not_written_${why}`); return null; }
  bump(stats, 'mailing_address_written');
  return { ...p.fields, country_code: 'US', route_number: null };
}
// The columns mailingAddressOf reads: the free-form lines when any is filled, else the structured ones
export function mailingColumns(o) {
  const free = ['addrFreeForm1', 'addrFreeForm2', 'addrFreeForm3'].filter((k) => s(o[k]));
  return free.length ? free : ['addrDeliveryLine', 'addrUnitDesignator', 'addrCity', 'addrState', 'addrZip'].filter((k) => s(o[k]));
}

// ===================================== property use (v0.4.1) =====================================
// DCAD state code -> [property_type, property_usage_type, build_status, structure_form, ownership_estate_type]
// (https://dentoncad.net/data/_uploaded/files/datafiles/gis/StateCodeDesc.pdf)
const STATE_CODE_MAP = {
  A1: ['SingleFamily', 'Residential', 'Improved', null, null],
  A2: ['ManufacturedHome', 'Residential', 'Improved', 'ManufacturedHomeOnLand', null],
  A3: ['SingleFamily', 'Residential', 'Improved', null, null],
  A4: ['Condominium', 'Residential', 'Improved', null, 'Condominium'],
  A5: ['Townhouse', 'Residential', 'Improved', 'TownhouseRowhouse', null],
  A6: ['SingleFamily', 'Residential', 'Improved', null, null],
  B1: ['MultipleFamily', 'Residential', 'Improved', null, null],
  B2: ['Duplex', 'Residential', 'Improved', 'Duplex', null],
  C1: ['VacantLand', 'Residential', 'VacantLand', null, null],
  C2: ['VacantLand', 'Commercial', 'VacantLand', null, null],
  C3: ['VacantLand', 'Unknown', 'VacantLand', null, null],
  C5: ['VacantLand', 'Residential', 'VacantLand', null, null],
  D1: ['LandParcel', 'Agricultural', null, null, null],
  D2: ['Building', 'Agricultural', 'Improved', null, null],
  D3: ['LandParcel', 'Agricultural', null, null, null],
  D4: ['LandParcel', 'Unknown', null, null, null],
  D5: ['LandParcel', 'Conservation', null, null, null],
  E1: ['SingleFamily', 'Residential', 'Improved', null, null],
  E3: ['MobileHome', 'Residential', 'Improved', 'ManufacturedHomeOnLand', null],
  E4: ['VacantLand', 'Unknown', 'VacantLand', null, null],
  F1: ['Building', 'Commercial', 'Improved', null, null],
  F2: ['Building', 'Industrial', 'Improved', null, null],
  F3: ['LandParcel', 'MobileHomePark', 'Improved', null, null],
  F4: ['Unit', 'OfficeBuilding', 'Improved', null, 'Condominium'],
  J1: ['LandParcel', 'Utility', null, null, null], J2: ['LandParcel', 'Utility', null, null, null],
  J3: ['LandParcel', 'Utility', null, null, null], J4: ['LandParcel', 'TelecommunicationsFacility', null, null, null],
  J5: ['LandParcel', 'Railroad', null, null, null], J6: ['LandParcel', 'Utility', null, null, null],
  J7: ['LandParcel', 'TelecommunicationsFacility', null, null, null], J8: ['LandParcel', 'Utility', null, null, null],
  OA1: ['VacantLand', 'Residential', 'VacantLand', null, null],
  OA2: ['SingleFamily', 'Residential', 'Improved', null, null],
  OA3: ['SingleFamily', 'Residential', 'Improved', null, null],
  OA4: ['Condominium', 'Residential', 'Improved', null, 'Condominium'],
  OA5: ['Townhouse', 'Residential', 'Improved', 'TownhouseRowhouse', null],
  OB2: ['Duplex', 'Residential', 'Improved', 'Duplex', null],
  OC1: ['VacantLand', 'Residential', 'VacantLand', null, null],
  OC2: ['VacantLand', 'Commercial', 'VacantLand', null, null],
  OC3: ['VacantLand', 'Unknown', 'VacantLand', null, null],
  OC5: ['VacantLand', 'Residential', 'VacantLand', null, null],
  OD1: ['LandParcel', 'Agricultural', null, null, null],
  OA6: ['SingleFamily', 'Residential', 'Improved', null, null],
  M1: ['MobileHome', 'Residential', 'Improved', 'MobileHome', null],
  J3A: ['LandParcel', 'Utility', null, null, null],
};
// DCAD builder home plan reference accounts (state code PLAN, A0x, B0x, F0x): reference only, not real parcels
export const REFERENCE_PLAN_RE = /^(PLAN|[AB]0\d+|F0\d+)$/;
export function mapUse(prof, warn) {
  const codes = s(prof.stateCodes || prof.stateCd).split(',').map((c) => c.trim()).filter(Boolean);
  const primary = s(prof.stateCd) || codes[0] || '';
  let m = STATE_CODE_MAP[primary] || STATE_CODE_MAP[primary.slice(0, 2)];
  const improved = (num(prof.imprvMainArea) || 0) > 0;
  if (!m) {
    warn('unmapped_state_code');
    m = [improved ? 'Building' : 'LandParcel', 'Unknown', improved ? 'Improved' : null, null, null];
  }
  let [ptype, usage, build, form, estate] = m;
  if (build === 'VacantLand' && improved) { warn('vacant_state_code_with_improvement_area'); build = 'Improved'; }
  if (build == null) build = improved ? 'Improved' : 'VacantLand';
  if (build === 'Improved' && ptype === 'VacantLand') ptype = 'Building';
  // VacantLand is a deprecated property_type (lexicon #238): land is a LandParcel, and build_status VacantLand keeps
  // that it is vacant. The lexicon's property_has_address rule lets only a LandParcel have no street_number, so a
  // vacant lot whose situs has a street but no house number keeps its address (Option A) only as a LandParcel.
  if (ptype === 'VacantLand') ptype = 'LandParcel';
  if (ptype === 'MultipleFamily') {
    const units = intval(prof.imprvUnits) || 0;
    if (units > 10) { ptype = 'MultiFamilyMoreThan10'; form = 'MultiFamilyMoreThan10'; } else if (units >= 5) { ptype = 'MultiFamilyLessThan10'; form = 'MultiFamily5Plus'; }
  }
  if (ptype === 'SingleFamily' && (intval(prof.imprvUnits) || 1) === 1 && improved) form = 'SingleFamilyDetached';
  return { ptype, usage, build, form, estate, primary };
}

// ===================================== improvements (v0.5.x rules) =====================================
const WALL = { BRICK: 'Brick', WOOD: 'Wood Siding', STUCCO: 'Stucco', VINYL: 'Vinyl Siding', METAL: 'Metal Siding' };
const FOUND = { SLAB: 'Slab on Grade', 'PIER/BEAM': 'Pier and Beam', PIER: 'Pier and Beam' };
const ROOF = { 'Wood Shingle': 'Wood Shingle' };
// DCAD roof covering code -> lexicon roof_material_type, only where the code names the material class outright
const ROOF_MATERIAL = { 'Composition Shingle': 'Composition', Metal: 'Metal', Tile: 'Tile', 'Spanish Tile': 'Tile', 'Wood Shingle': 'Wood' };
const LAYOUT_DETAIL = { AG: 'Attached Garage', DG: 'Detached Garage', CP: 'Carport', PL: 'Outdoor Pool', OP: 'Open Porch',
  PA: 'Patio', DK: 'Deck', BARN: 'Barn', GZ: 'Gazebo', SP: 'Hot Tub / Spa Area' };
const LAYOUT_FINISHED = new Set(['Bedroom', 'Full Bathroom', 'Half Bathroom / Powder Room']);
const LAYOUT_EXTERIOR = new Set(['Outdoor Pool', 'Open Porch', 'Patio', 'Deck', 'Gazebo', 'Carport', 'Hot Tub / Spa Area']);
const LAYOUT_NULLS = ['flooring_material_type', 'has_windows', 'window_design_type', 'window_material_type', 'window_treatment_type',
  'furnished', 'paint_condition', 'flooring_wear', 'clutter_level', 'visible_damage', 'countertop_material',
  'cabinet_style', 'fixture_finish_quality', 'design_style', 'natural_light_quality', 'decor_elements', 'pool_type',
  'pool_equipment', 'spa_type', 'safety_features', 'view_type', 'lighting_features', 'condition_issues', 'pool_condition',
  'pool_surface_type', 'pool_water_quality'];
const UTIL_NULLS = ['public_utility_type', 'sewer_type', 'water_source_type', 'plumbing_system_type', 'plumbing_system_type_other_description',
  'electrical_panel_capacity', 'electrical_wiring_type', 'hvac_condensing_unit_present', 'electrical_wiring_type_other_description',
  'solar_panel_type', 'solar_panel_type_other_description', 'smart_home_features', 'smart_home_features_other_description',
  'hvac_unit_condition', 'hvac_unit_issues'];
const STRUCTURE_REQUIRED = ['architectural_style_type', 'attachment_type', 'exterior_wall_material_primary', 'exterior_wall_material_secondary',
  'exterior_wall_condition', 'exterior_wall_insulation_type', 'flooring_material_primary', 'flooring_material_secondary',
  'subfloor_material', 'flooring_condition', 'interior_wall_structure_material', 'interior_wall_surface_material_primary',
  'interior_wall_surface_material_secondary', 'interior_wall_finish_primary', 'interior_wall_finish_secondary',
  'interior_wall_condition', 'roof_covering_material', 'roof_underlayment_type', 'roof_structure_material',
  'roof_design_type', 'roof_condition', 'roof_age_years', 'gutters_material', 'gutters_condition', 'roof_material_type',
  'foundation_type', 'foundation_material', 'foundation_waterproofing', 'foundation_condition',
  'ceiling_structure_material', 'ceiling_surface_material', 'ceiling_insulation_type', 'ceiling_height_average',
  'ceiling_condition', 'exterior_door_material', 'interior_door_material', 'window_frame_material',
  'window_glazing_type', 'window_operation_type', 'window_screen_material', 'primary_framing_material',
  'secondary_framing_material', 'structural_damage_indicators'];

// The primary valuation's improvements (cost approach details), as DCAD lists them
export function improvementsOf(rec) {
  const out = [];
  for (const v of rec.valuations || []) {
    if (!v || v.isPrimary !== 1) continue;
    for (const dd of Object.values(v.details || {})) if (dd && typeof dd === 'object') for (const im of dd.improvements || []) out.push(im);
  }
  return out;
}
// The valuations carry the improvement details on a separate entry from the value row: details from every
// entry of the record whose value row is primary (DCAD writes them as siblings), else from all entries.
function improvementsAll(rec) {
  const out = [];
  for (const v of rec.valuations || []) for (const dd of Object.values((v && v.details) || {})) if (dd && typeof dd === 'object') for (const im of dd.improvements || []) out.push(im);
  return out;
}

// ===================================== legacy rolls (TP Legacy 8.0.32 layout) =====================================
// 1-based start and length, from TP_Legacy8.0.32-AppraisalExportLayout(UPDATED-2-17-26).xlsx (DCAD; archived
// in s3://elephant-oracle-prepare/prepare/tx/denton/cama/bulk/e446eaf8.../). 8.0.33 only appends fields.
const INFO = { prop_id: [1, 12], prop_type_cd: [13, 5], prop_val_yr: [18, 5], sup_num: [23, 12], py_owner_id: [597, 12],
  land_hstd_val: [1796, 15], land_non_hstd_val: [1811, 15], imprv_hstd_val: [1826, 15], imprv_non_hstd_val: [1841, 15],
  ag_use_val: [1856, 15], ag_market: [1871, 15], timber_use: [1886, 15], timber_market: [1901, 15], appraised_val: [1916, 15],
  ten_percent_cap: [1931, 15], assessed_val: [1946, 15], market_value: [4214, 14], nhs_cap_loss: [9068, 15] };
const ENTITY = { prop_id: [1, 12], prop_val_yr: [13, 5], sup_num: [18, 12], owner_id: [30, 12], entity_id: [42, 12],
  entity_cd: [54, 10], entity_name: [64, 50], assessed_val: [149, 15], taxable_val: [164, 15], hs_amt: [299, 15],
  ov65_amt: [314, 15], dp_amt: [329, 15], dv_amt: [344, 15], ex_amt: [359, 15], market_value: [389, 15],
  freeze_yr: [615, 4], freeze_ceiling: [619, 15], dvhs_amt: [1134, 15] };
export function fixed(line, layout) {
  const o = {};
  for (const [k, [start, len]] of Object.entries(layout)) o[k] = line.length >= start ? line.slice(start - 1, start - 1 + len).trim() : null;
  return o;
}
// an amount column: digits only; '' or a field past the end of an older, shorter line -> null
const amt = (v) => (v == null || v === '' || !/^-?\d+$/.test(v) ? null : Number(v));
const sumOf = (rows, ...cols) => {
  let any = false; let t = 0;
  for (const r of rows) for (const c of cols) { const x = amt(r[c]); if (x != null) { any = true; t += x; } }
  return any ? t : null;
};

// Taxing unit classes for the per-class taxable values (DCAD unit codes: G01 county, Cnn city, Snn school, CAD the
// appraisal district, Tnn TIF zones; the unit type DCAD gives the code in 2026 wins when the parcel has it)
const JURISDICTION_TYPES = { City: 'Municipal', County: 'County', School: 'Independent School District',
  College: 'Community College District', Hospital: 'Hospital District', Water: 'Water District', 'TIF Zone': 'Improvement District',
  Emergency: 'Special District', Other: 'Special District', MUD: 'Utility District',
  'Public Improvement District': 'Improvement District', Road: 'Special District' };
function unitClass(code, utype) {
  if (code === 'CAD' || utype === 'Appraisal District') return 'cad';
  if (utype === 'County' || code === 'G01') return 'county';
  if (utype === 'City' || /^C..$/.test(code)) return 'city';
  if (utype === 'School' || /^S..$/.test(code)) return 'school';
  if (utype === 'TIF Zone' || /^T/.test(code)) return 'tif';
  return 'special';
}
const EX_TYPE = { HS: 'Homestead', OV65: 'Senior', OV65S: 'Senior', DP: 'Wid/Vet/Dis', DPS: 'Wid/Vet/Dis',
  DV1: 'Wid/Vet/Dis', DV1S: 'Wid/Vet/Dis', DV2: 'Wid/Vet/Dis', DV2S: 'Wid/Vet/Dis', DV3: 'Wid/Vet/Dis',
  DV3S: 'Wid/Vet/Dis', DV4: 'Wid/Vet/Dis', DV4S: 'Wid/Vet/Dis', DVHS: 'Wid/Vet/Dis', DVHSS: 'Wid/Vet/Dis' };
const LEGACY_EX = [['hs_amt', 'Homestead'], ['ov65_amt', 'Senior'], ['dp_amt', 'Wid/Vet/Dis'], ['dv_amt', 'Wid/Vet/Dis'], ['dvhs_amt', 'Wid/Vet/Dis']];

// ===================================== GIS: EPSG:2276 -> WGS84 =====================================
// NAD83 / Texas North Central (ftUS), Lambert Conformal Conic 2SP on GRS 1980 (the layer's own WKT). NAD83 is
// taken as WGS84 (EPSG:4326), as PROJ's default EPSG:2276 -> EPSG:4326 does.
const LCC = (() => {
  const a = 6378137; const f = 1 / 298.257222101; const e = Math.sqrt(2 * f - f * f);
  const rad = Math.PI / 180;
  const p1 = 32.133333333333333 * rad; const p2 = 33.966666666666669 * rad; const p0 = 31.666666666666668 * rad; const l0 = -98.5 * rad;
  const FT = 0.30480060960121924; const FE = 1968500.0; const FN = 6561666.666666666;
  const m = (p) => Math.cos(p) / Math.sqrt(1 - e * e * Math.sin(p) ** 2);
  const t = (p) => Math.tan(Math.PI / 4 - p / 2) / ((1 - e * Math.sin(p)) / (1 + e * Math.sin(p))) ** (e / 2);
  const n = (Math.log(m(p1)) - Math.log(m(p2))) / (Math.log(t(p1)) - Math.log(t(p2)));
  const F = m(p1) / (n * t(p1) ** n);
  const r0 = a * F * t(p0) ** n;
  return { a, e, n, F, r0, l0, FT, FE, FN, rad };
})();
export function toWgs84(X, Y) {
  const { a, e, n, F, r0, l0, FT, FE, FN, rad } = LCC;
  const x = (X - FE) * FT; const y = (Y - FN) * FT;
  const r = Math.sign(n) * Math.sqrt(x * x + (r0 - y) ** 2);
  const th = Math.atan2(x, r0 - y);
  const t = (r / (a * F)) ** (1 / n);
  let p = Math.PI / 2 - 2 * Math.atan(t);
  for (let i = 0; i < 20; i++) {
    const np = Math.PI / 2 - 2 * Math.atan(t * ((1 - e * Math.sin(p)) / (1 + e * Math.sin(p))) ** (e / 2));
    if (Math.abs(np - p) < 1e-13) { p = np; break; }
    p = np;
  }
  return [p / rad, (th / n + l0) / rad];
}
// Curve segments to vertices, as GDAL linearizes them (OGRGeometryFactory::curveToLineString with its defaults: a
// 4 degree step, rounded, but at least 7 steps and otherwise 7 plus an even number); Bézier curves in 16 steps
const ARC_STEP = (4 * Math.PI) / 180;
function arcPoints(p0, p1, c, ccw) {
  const r = Math.hypot(p0[0] - c[0], p0[1] - c[1]);
  const a0 = Math.atan2(p0[1] - c[1], p0[0] - c[0]);
  let a1 = Math.atan2(p1[1] - c[1], p1[0] - c[0]);
  if (ccw) { while (a1 <= a0) a1 += 2 * Math.PI; } else { while (a1 >= a0) a1 -= 2 * Math.PI; }
  let steps = Math.floor(Math.abs(a1 - a0) / ARC_STEP + 0.5);
  steps = steps < 7 ? 7 : 7 + 2 * Math.floor((steps - 7 + 1) / 2);
  const out = [];
  for (let i = 1; i < steps; i++) { const a = a0 + ((a1 - a0) * i) / steps; out.push([c[0] + r * Math.cos(a), c[1] + r * Math.sin(a)]); }
  return out;
}
function circleThrough(p, q, w) { // center of the circle through three points (null if collinear); computed relative to p
  const bx = q[0] - p[0]; const by = q[1] - p[1]; const cx = w[0] - p[0]; const cy = w[1] - p[1];
  const d = 2 * (bx * cy - by * cx);
  if (Math.abs(d) < 1e-12) return null;
  const b2 = bx * bx + by * by; const c2 = cx * cx + cy * cy;
  return [p[0] + (cy * b2 - by * c2) / d, p[1] + (bx * c2 - cx * b2) / d];
}
export function densify(geometry, stats) {
  const parts = geometry.parts.map((p) => p.map((xy) => [xy[0], xy[1]]));
  const curves = geometry.curve_segments || [];
  if (!curves.length) return parts;
  const byStart = new Map(curves.map((c) => [c.start, c]));
  const out = []; let base = 0;
  for (const part of parts) {
    const pts = [];
    for (let i = 0; i < part.length; i++) {
      pts.push(part[i]);
      const c = byStart.get(base + i);
      if (!c || i + 1 >= part.length) continue;
      const p0 = part[i]; const p1 = part[i + 1];
      if (c.type === 1) {
        const bits = c.bits;
        // Esri arc flags: 0x1 empty, 0x8 counterclockwise, 0x10 minor, 0x20 line, 0x40 point, 0x80 interior point
        if (bits & 0x20 || bits & 0x40 || bits & 0x1) continue; // a straight line, a point, or empty
        if (bits & 0x80) { // the values are a point on the arc
          const ip = c.values.slice(0, 2); const ctr = circleThrough(p0, ip, p1);
          if (!ctr) continue;
          const cross = (ip[0] - p0[0]) * (p1[1] - p0[1]) - (ip[1] - p0[1]) * (p1[0] - p0[0]);
          pts.push(...arcPoints(p0, p1, ctr, cross > 0));
        } else pts.push(...arcPoints(p0, p1, c.values.slice(0, 2), (bits & 0x8) !== 0));
        bump(stats, 'gis_arcs_densified');
      } else if (c.type === 4) {
        const [c1x, c1y, c2x, c2y] = c.values;
        for (let k = 1; k < 16; k++) {
          const t = k / 16; const u = 1 - t;
          pts.push([u ** 3 * p0[0] + 3 * u * u * t * c1x + 3 * u * t * t * c2x + t ** 3 * p1[0], u ** 3 * p0[1] + 3 * u * u * t * c1y + 3 * u * t * t * c2y + t ** 3 * p1[1]]);
        }
        bump(stats, 'gis_beziers_densified');
      } else bump(stats, 'gis_curve_kept_as_chord');
    }
    out.push(pts);
    base += part.length;
  }
  return out;
}
// signed shoelace area: positive counterclockwise, negative clockwise
const ringArea = (r) => { let a = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += r[j][0] * r[i][1] - r[i][0] * r[j][1]; return a / 2; };
function inRing(pt, r) {
  let inside = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    if ((r[i][1] > pt[1]) !== (r[j][1] > pt[1]) && pt[0] < ((r[j][0] - r[i][0]) * (pt[1] - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) inside = !inside;
  }
  return inside;
}
// The outer ring of the parcel's largest polygon (ESRI rings: outer clockwise, holes counterclockwise), as
// [{latitude, longitude}] without the closing vertex, 7 decimals (the published v0.5.x rule)
export function polygonOf(geometry, stats) {
  if (!geometry || geometry.type !== 'polygon' || !geometry.parts || !geometry.parts.length) return null;
  const rings = densify(geometry, stats).filter((r) => r.length >= 4);
  const outers = rings.filter((r) => ringArea(r) < 0);
  const holes = rings.filter((r) => ringArea(r) > 0);
  if (!outers.length) return null;
  let best = null; let bestArea = -Infinity;
  for (const o of outers) {
    let a = Math.abs(ringArea(o));
    for (const h of holes) if (inRing(h[0], o)) a -= Math.abs(ringArea(h));
    if (a > bestArea) { bestArea = a; best = o; }
  }
  const ring = best.slice(0, best[0][0] === best[best.length - 1][0] && best[0][1] === best[best.length - 1][1] ? -1 : undefined);
  if (ring.length < 3) return null;
  const r7 = (v) => Math.round(v * 1e7) / 1e7;
  return ring.map(([x, y]) => { const [lat, lon] = toWgs84(x, y); return { latitude: r7(lat), longitude: r7(lon) }; });
}

// ===================================== the County group =====================================
const DEED_TYPES = { WD: 'Warranty Deed', WDVL: 'Warranty Deed', SW: 'Special Warranty Deed', SWD: 'Special Warranty Deed',
  QD: 'Quitclaim Deed', QCD: 'Quitclaim Deed', TD: "Trustee's Deed", SD: "Sheriff's Deed", CD: 'Correction Deed' };
const UNITS_TYPE = { 1: 'One', 2: 'Two', 3: 'Three', 4: 'Four' };

// The lexicon class of an entity name: tax_2025 -> tax, geometry_polygon_1 -> geometry, address_1 and
// mailing_address_person_1 -> normalized_address (lexicon #238 replaced the address class)
const classOf = (name) => (/address/.test(name) ? 'normalized_address' : name.replace(/(_\d+)+$/, '').replace(/^(geometry|company|person)_.*$/, '$1'));

// An entity's source_http_request is not one of its fields (lexicon #225): add() writes it once per distinct request
// as source_http_request_<n> and links the entity to it with <class>_has_source_http_request.
//
// map (ctx.map of elephant-cli, when the run records work): add() calls it once per source value a filled field was
// read from. `from` names them, per field, as [object, key] pairs of the parsed captures; `where` turns a pair into the
// capture and its keys from the capture's root. The field's value is computed as before: map only records.
class Group {
  constructor(map = null, where = () => null) {
    this.entities = []; this.rels = []; this.names = new Set(['parcel', 'address']); this.relCount = {}; this.requests = new Map();
    this.map = map; this.where = where;
  }
  add(name, obj, from = {}) {
    if (this.names.has(name)) throw new Error(`duplicate entity ${name}`);
    const { source_http_request: req, ...fields } = obj;
    this.names.add(name); this.entities.push({ name, obj: fields });
    if (req) this.linkRequest(name, req);
    if (this.map) {
      for (const [field, pairs] of Object.entries(from)) {
        if (fields[field] == null) continue;
        for (const [node, key] of pairs) {
          const at = this.where(node, key);
          if (at) this.map(at.capture, at.keys, { entity: name, field, class: classOf(name) });
        }
      }
    }
    return name;
  }
  linkRequest(name, req) {
    const key = JSON.stringify(req);
    if (!this.requests.has(key)) {
      const n = `source_http_request_${this.requests.size + 1}`;
      this.requests.set(key, n); this.names.add(n); this.entities.push({ name: n, obj: req });
    }
    this.link(`${classOf(name)}_has_source_http_request`, name, this.requests.get(key));
  }
  link(type, from, to) {
    this.relCount[type] = (this.relCount[type] || 0) + 1;
    this.rels.push({ type, name: `relationship_${type}_${this.relCount[type]}`, from, to });
  }
}

// caps: {cama, 'cama-roll-<yyyy>'..., 'gis-parcels'} as the split wrote them; seed: {parcel, address|null, property?,
// request?} (request: the input's source_http_request.json, linked from the Seed's entities).
// seed.property is the registered Seed of a property published without an address (`package --property-seed` stages
// it as property.json): it is the County group's property, so it is linked from, never rewritten.
// map: ctx.map, to record each filled field's source values as mapped work (elephant-cli `package --record-work`).
export function buildGroup(caps, pid, seed, stats = {}, map = null) {
  const warn = (k) => bump(stats, `warn_${k}`);
  // where each object of the parsed captures sits: capture name and keys from its root
  const origin = new WeakMap();
  const index = (capture, node, keys) => {
    if (node === null || typeof node !== 'object') return;
    origin.set(node, { capture, keys });
    for (const k of Object.keys(node)) index(capture, node[k], keys.concat(Array.isArray(node) ? Number(k) : k));
  };
  if (map) for (const [n, c] of Object.entries(caps)) index(n, c, []);
  const where = (node, key) => {
    const found = origin.get(node);
    if (found) return { capture: found.capture, keys: found.keys.concat(key) };
    const nightly = NIGHTLY_COLUMNS.get(node);
    const row = nightly && nightly.columns[key] && origin.get(nightly.row);
    return row ? { capture: row.capture, keys: row.keys.concat(nightly.columns[key]) } : null;
  };
  // the base: the certified record, or for an account created since certification its nightly roll row
  const cama = caps.cama || caps['cama-nightly'];
  if (!cama || !Array.isArray(cama.records) || (caps.cama && caps['cama-nightly'])
    || (caps.cama ? cama.records.length !== 1 : cama.records.length < 1)) {
    throw new Error(`expected one DCAD certified record or the nightly roll rows for ${pid}`);
  }
  const rec = caps.cama ? cama.records[0] : nightlyAccount(cama.records);
  if (!caps.cama) bump(stats, 'nightly_new_account');
  if (s(rec.pID) !== pid) throw new Error(`DCAD record is for ${rec.pID}, not ${pid}`);
  const req = requestOf(cama.source.request);
  const base = { source_http_request: req };
  const g = new Group(map, where);
  // The Seed's address (unnormalized_address) is no class of the County group since lexicon #238: it is not linked.
  if (seed && seed.request) for (const n of ['parcel', seed.property && 'property'].filter(Boolean)) g.linkRequest(n, seed.request);
  const legal = first(rec.propertyLegalDescription);
  const chars = first(rec.propertyCharacteristics);
  const prof = first(rec.propertyProfile);
  const use = mapUse(prof, warn);

  // ---- property
  const area = num(prof.imprvMainArea); const totalArea = num(prof.imprvTotalArea); const units = intval(prof.imprvUnits);
  const nUnits = units && units > 0 ? units : null;
  if (seed && seed.property) { g.names.add('property'); bump(stats, 'registered_property_seed'); } else g.add('property', {
    ...base,
    parcel_identifier: pid,
    property_legal_description_text: s(legal.legalDescription) || null,
    property_type: use.ptype,
    property_usage_type: use.usage,
    build_status: use.build,
    structure_form: use.form,
    ownership_estate_type: use.estate,
    number_of_units: nUnits,
    ...(UNITS_TYPE[nUnits] ? { number_of_units_type: UNITS_TYPE[nUnits] } : {}),
    property_structure_built_year: yearval(prof.imprvActualYearBuilt),
    property_effective_built_year: yearval(prof.imprvEffYearBuilt),
    livable_floor_area: area && area >= 10 ? String(Math.trunc(area)) : null,
    total_area: totalArea && totalArea >= 10 ? String(Math.trunc(totalArea)) : null,
    zoning: s(chars.zoning) || null,
  }, (() => {
    const code = [[prof, 'stateCd'], [prof, 'stateCodes']];
    return { parcel_identifier: [[rec, 'pID']], property_legal_description_text: [[legal, 'legalDescription']],
      // mapUse: the type and form also depend on the improvement area (improved or not) and unit count
      property_type: [...code, [prof, 'imprvMainArea'], [prof, 'imprvUnits']], property_usage_type: code,
      build_status: [...code, [prof, 'imprvMainArea']], structure_form: [...code, [prof, 'imprvMainArea'], [prof, 'imprvUnits']],
      ownership_estate_type: code, number_of_units: [[prof, 'imprvUnits']], number_of_units_type: [[prof, 'imprvUnits']],
      property_structure_built_year: [[prof, 'imprvActualYearBuilt']], property_effective_built_year: [[prof, 'imprvEffYearBuilt']],
      livable_floor_area: [[prof, 'imprvMainArea']], total_area: [[prof, 'imprvTotalArea']], zoning: [[chars, 'zoning']] };
  })());
  g.link('property_has_parcel', 'property', 'parcel');

  // ---- geometry: the record's point, then the GIS parcel polygon(s)
  const pt = pointOf(rec);
  if (pt.why === 'out_of_county') warn('geometry_point_outside_county');
  if (pt.lat != null) {
    g.add('geometry_point', { ...base, latitude: pt.lat, longitude: pt.lon }, { latitude: [[rec, 'geometry']], longitude: [[rec, 'geometry']] });
    g.link('parcel_has_geometry', 'parcel', 'geometry_point');
  }
  const gis = caps['gis-parcels'];
  if (gis && gis.records.length) {
    const greq = requestOf(gis.source.request);
    gis.records.forEach((f, i) => {
      const ring = polygonOf(f.geometry, stats);
      if (!ring) { warn('gis_feature_without_polygon'); return; }
      const n = g.add(`geometry_polygon_${i + 1}`, { source_http_request: greq, polygon: ring },
        { polygon: [[f.geometry, 'parts'], [f.geometry, 'curve_segments']] });
      g.link('parcel_has_geometry', 'parcel', n);
    });
  }

  // ---- lot
  const acres = num(prof.landTotalAcres); const sqft = intval(prof.landTotalSqft);
  const width = intval(prof.landSizeEffectiveFront); const depth = intval(prof.landSizeEffectiveDepth);
  g.add('lot', {
    ...base,
    lot_type: acres == null || acres <= 0 ? null : acres > 0.25 ? 'GreaterThanOneQuarterAcre' : 'LessThanOrEqualToOneQuarterAcre',
    lot_length_feet: depth && depth > 0 ? depth : null,
    lot_width_feet: width && width > 0 ? width : null,
    lot_area_sqft: sqft && sqft > 0 ? sqft : null,
    lot_size_acre: acres && acres > 0 ? acres : null,
    ...nulls(['landscaping_features', 'view', 'fencing_type', 'fence_height', 'fence_length', 'driveway_material', 'driveway_condition', 'lot_condition_issues']),
  }, { lot_type: [[prof, 'landTotalAcres']], lot_length_feet: [[prof, 'landSizeEffectiveDepth']], lot_width_feet: [[prof, 'landSizeEffectiveFront']],
    lot_area_sqft: [[prof, 'landTotalSqft']], lot_size_acre: [[prof, 'landTotalAcres']] });
  g.link('property_has_lot', 'property', 'lot');

  // ---- structure, utility, layouts (primary valuation's improvements)
  let imps = improvementsOf(rec);
  if (!imps.length) imps = improvementsAll(rec);
  const feats = new Map();
  const featureCodes = new Map(); // feature name -> [feature, 'featureCode'] of every present feature
  for (const im of imps) for (const d of im.details || []) for (const f of d.features || []) {
    if (!f || !f.featurePresent) continue;
    if (!feats.has(f.featureName)) { feats.set(f.featureName, new Set()); featureCodes.set(f.featureName, []); }
    feats.get(f.featureName).add(s(f.featureCode));
    featureCodes.get(f.featureName).push([f, 'featureCode']);
  }
  const codesOf = (name) => featureCodes.get(name) || [];
  const one = (set, map) => { const v = new Set([...(set || [])].map((x) => map[x] ?? null)); v.delete(null); return v.size === 1 && (set || new Set()).size >= 1 ? [...v][0] : null; };
  if (use.build === 'Improved') {
    const stories = num(prof.imprvStories);
    const st = { ...base, ...nulls(STRUCTURE_REQUIRED), number_of_stories: stories && stories > 0 ? stories : null };
    const walls = new Set(imps.map((im) => WALL[s(im.exteriorWall).toUpperCase()] ?? null)); walls.delete(null);
    if (walls.size === 1) st.exterior_wall_material_primary = [...walls][0];
    const fnd = new Set([...(feats.get('Foundation') || [])].map((x) => FOUND[x] ?? null)); fnd.delete(null);
    if (fnd.size === 1) st.foundation_type = [...fnd][0];
    const roofCodes = feats.get('Roof Covering') || new Set();
    if (roofCodes.size === 1 && ROOF[[...roofCodes][0]]) st.roof_covering_material = ROOF[[...roofCodes][0]];
    if (roofCodes.size === 1 && ROOF_MATERIAL[[...roofCodes][0]]) st.roof_material_type = ROOF_MATERIAL[[...roofCodes][0]];
    g.add('structure', st, { number_of_stories: [[prof, 'imprvStories']], exterior_wall_material_primary: imps.map((im) => [im, 'exteriorWall']),
      foundation_type: codesOf('Foundation'), roof_covering_material: codesOf('Roof Covering'), roof_material_type: codesOf('Roof Covering') });
    g.link('property_has_structure', 'property', 'structure');
    const hc = feats.get('Heating/Cooling');
    if (hc && hc.size === 1 && hc.has('CHCA')) {
      g.add('utility', { ...base, heating_system_type: 'Central', cooling_system_type: 'CentralAir', ...nulls(UTIL_NULLS) },
        { heating_system_type: codesOf('Heating/Cooling'), cooling_system_type: codesOf('Heating/Cooling') });
      g.link('property_has_utility', 'property', 'utility');
    }
  }
  let li = 0;
  // kind: where the space type was read ([object, key] pairs); size: where the area was
  const addLayout = (space, idx, size = null, kind = [], area = []) => {
    li++;
    const n = g.add(`layout_${li}`, { ...base, space_type: space, space_type_index: String(idx), size_square_feet: size,
      is_finished: LAYOUT_FINISHED.has(space), is_exterior: LAYOUT_EXTERIOR.has(space), ...nulls(LAYOUT_NULLS) },
    { space_type: kind, space_type_index: kind, is_finished: kind, is_exterior: kind, size_square_feet: area });
    g.link('property_has_layout', 'property', n);
  };
  // bedrooms and baths: DCAD's residential (imprvType R) feature counts, one value per parcel only
  const resFeats = new Map();
  const resCodes = new Map();
  for (const im of imps) {
    if (s(im.imprvType) !== 'R') continue;
    for (const d of im.details || []) for (const f of d.features || []) {
      if (!f || !f.featurePresent) continue;
      if (!resFeats.has(f.featureName)) { resFeats.set(f.featureName, new Set()); resCodes.set(f.featureName, []); }
      resFeats.get(f.featureName).add(s(f.featureCode));
      resCodes.get(f.featureName).push([f, 'featureCode']);
    }
  }
  const beds = [...(resFeats.get('Bedrooms') || [])].filter((x) => /^\d+$/.test(x)).map(Number);
  const baths = [...(resFeats.get('Plumbing') || [])].filter((x) => /^\d+(\.5)?$/.test(x)).map(Number);
  if ((resFeats.get('Bedrooms') || new Set()).size > 1) warn('several_bedroom_counts_not_written');
  if (beds.length === 1 && beds[0] > 0 && beds[0] <= 12) for (let k = 1; k <= beds[0]; k++) addLayout('Bedroom', k, null, resCodes.get('Bedrooms'));
  if (baths.length === 1 && baths[0] > 0 && baths[0] <= 12) {
    const full = Math.trunc(baths[0]); const half = baths[0] % 1 ? 1 : 0;
    for (let k = 1; k <= full; k++) addLayout('Full Bathroom', k, null, resCodes.get('Plumbing'));
    for (let k = 1; k <= half; k++) addLayout('Half Bathroom / Powder Room', k, null, resCodes.get('Plumbing'));
  }
  const cnt = {};
  for (const im of imps) for (const d of im.details || []) {
    const sp = LAYOUT_DETAIL[s(d.imprvDetailType)];
    if (!sp) continue;
    cnt[sp] = (cnt[sp] || 0) + 1;
    const a = intval(d.area);
    addLayout(sp, cnt[sp], a && a > 0 ? a : null, [[d, 'imprvDetailType']], [[d, 'area']]);
  }

  // ---- 2026 tax: primary value row, owner values, taxing units and their exemptions
  const unitById = new Map((rec.taxingunits || []).map((u) => [u.taxingUnitID, u]));
  const typeByCode = new Map((rec.taxingunits || []).map((u) => [s(u.taxingUnitCode), s(u.taxingUnitType)]));
  const val = (rec.valuations || []).find((v) => v && v.isPrimary === 1);
  const taxYear = yearval(rec.pYear);
  if (val && taxYear) {
    const owners = rec.owners || [];
    const ov = owners.flatMap((o) => o.ownerValue || []);
    const sumOv = (k) => (ov.length ? ov.reduce((t, x) => t + (num(x[k]) || 0), 0) : null);
    // taxingUnitID -> {taxable, ex: Map(code -> amount)}; refs and exRefs: where they were read
    const perUnit = new Map();
    for (const o of owners) for (const t of o.ownerTaxable || []) {
      const u = perUnit.get(t.taxingUnitID) || { taxable: null, ex: new Map(), refs: [], exRefs: new Map() };
      if (num(t.taxableValue) != null) u.taxable = (u.taxable || 0) + num(t.taxableValue);
      u.refs.push([t, 'taxableValue']);
      for (const e of t.exemptions || []) {
        const c = s(e.exemptionCode); const a = num(e.totalExemptionAmount) || 0;
        u.ex.set(c, (u.ex.get(c) || 0) + a);
        if (!u.exRefs.has(c)) u.exRefs.set(c, []);
        u.exRefs.get(c).push([e, 'exemptionCode'], [e, 'totalExemptionAmount']);
      }
      perUnit.set(t.taxingUnitID, u);
    }
    const byClass = {}; const classRefs = {};
    for (const [id, u] of perUnit) {
      const tu = unitById.get(id); if (!tu || u.taxable == null) continue;
      const c = unitClass(s(tu.taxingUnitCode), s(tu.taxingUnitType));
      (byClass[c] = byClass[c] || []).push(u.taxable);
      (classRefs[c] = classRefs[c] || []).push(...u.refs);
    }
    const tsum = (c) => (byClass[c] ? byClass[c].reduce((a, b) => a + b, 0) : null);
    const tax = { ...base, tax_year: taxYear,
      property_land_amount: num(val.landValue), property_building_amount: num(val.structureValue),
      monthly_tax_amount: null, period_start_date: null, period_end_date: null };
    if (num(val.value) != null) tax.property_market_value_amount = num(val.value);
    const net = sumOv('ownerNetAppraisedValue');
    if (net != null) tax.property_assessed_value_amount = net;
    const extra = { county_taxable_value_amount: tsum('county'), city_taxable_value_amount: tsum('city'),
      school_taxable_value_amount: tsum('school'),
      special_district_taxable_value_amount: byClass.special && byClass.special.length === 1 ? byClass.special[0] : null,
      homestead_cap_loss_amount: sumOv('ownerTaxLimitationValue') || null, agricultural_valuation_amount: sumOv('ownerSUValue') || null };
    for (const [k, v] of Object.entries(extra)) if (v != null) tax[k] = v;
    const owned = (k) => ov.map((x) => [x, k]);
    const tn = g.add(`tax_${taxYear}`, tax, { tax_year: [[rec, 'pYear']], property_land_amount: [[val, 'landValue']],
      property_building_amount: [[val, 'structureValue']], property_market_value_amount: [[val, 'value']],
      property_assessed_value_amount: owned('ownerNetAppraisedValue'), county_taxable_value_amount: classRefs.county || [],
      city_taxable_value_amount: classRefs.city || [], school_taxable_value_amount: classRefs.school || [],
      special_district_taxable_value_amount: classRefs.special || [], homestead_cap_loss_amount: owned('ownerTaxLimitationValue'),
      agricultural_valuation_amount: owned('ownerSUValue') });
    g.link('property_has_tax', 'property', tn);
    let ji = 0;
    for (const tu of rec.taxingunits || []) {
      if (s(tu.taxingUnitType) === 'Appraisal District') continue;
      ji++;
      const jt = JURISDICTION_TYPES[s(tu.taxingUnitType)] ?? null;
      if (jt == null) warn('taxing_unit_type_not_mapped');
      const jn = g.add(`tax_jurisdiction_${taxYear}_${ji}`, { ...base, jurisdiction_name: s(tu.taxingUnitName) || null, jurisdiction_type: jt },
        { jurisdiction_name: [[tu, 'taxingUnitName']], jurisdiction_type: [[tu, 'taxingUnitType']] });
      g.link('tax_has_tax_jurisdiction', tn, jn);
      const u = perUnit.get(tu.taxingUnitID);
      if (!u) continue;
      let ei = 0;
      for (const [code, a] of [...u.ex.entries()].sort((x, y) => x[0].localeCompare(y[0]))) {
        if (!(a > 0)) continue;
        const et = EX_TYPE[code] ?? null;
        if (et == null) { warn(`exemption_code_without_lexicon_type_${code}`); }
        ei++;
        const exRefs = u.exRefs.get(code);
        const en = g.add(`tax_exemption_${taxYear}_${ji}_${ei}`, { ...base, exemption_type: et, exemption_value: a, tax_year: taxYear,
          ...(u.taxable != null ? { taxable_value_amount: u.taxable } : {}) },
        { exemption_type: exRefs.filter(([, k]) => k === 'exemptionCode'), exemption_value: exRefs.filter(([, k]) => k === 'totalExemptionAmount'),
          tax_year: [[rec, 'pYear']], taxable_value_amount: u.refs });
        g.link('tax_jurisdiction_has_tax_exemption', jn, en);
      }
    }
  } else if (caps.cama) warn('no_primary_valuation');

  // ---- tax history: one certified/corrected roll per year (2015-2025)
  for (const name of Object.keys(caps).filter((n) => /^cama-roll-\d{4}$/.test(n)).sort()) {
    const roll = caps[name];
    const year = Number(name.slice(-4));
    if (year === taxYear) continue;
    const rreq = requestOf(roll.source.request);
    const rbase = { source_http_request: rreq };
    // each parsed row -> its roll record: a fixed-width line is one source value (records[n].line)
    const lineOf = new Map();
    const parse = (r, layout) => { const row = fixed(r.line, layout); lineOf.set(row, r); return row; };
    const lines = (rows) => rows.map((row) => [lineOf.get(row), 'line']);
    const info = roll.records.filter((r) => r.file === 'APPRAISAL_INFO').map((r) => parse(r, INFO))
      .filter((r) => r.prop_type_cd === 'R' && r.prop_id.replace(/^0+/, '') === pid && Number(r.prop_val_yr) === year);
    if (!info.length) continue;
    const ent = roll.records.filter((r) => r.file === 'APPRAISAL_ENTITY_INFO').map((r) => parse(r, ENTITY))
      .filter((r) => r.prop_id.replace(/^0+/, '') === pid && Number(r.prop_val_yr) === year);
    const building = sumOf(info, 'imprv_hstd_val', 'imprv_non_hstd_val');
    if (building == null) { warn('roll_row_without_improvement_values'); continue; }
    const units = new Map(); // entity_cd -> rows (one per owner)
    for (const e of ent) { if (!units.has(e.entity_cd)) units.set(e.entity_cd, []); units.get(e.entity_cd).push(e); }
    const byClass = {}; const classLines = {};
    for (const [code, rows] of units) {
      const c = unitClass(code, typeByCode.get(code) || '');
      const t = sumOf(rows, 'taxable_val');
      if (t != null) { (byClass[c] = byClass[c] || []).push(t); (classLines[c] = classLines[c] || []).push(...lines(rows)); }
    }
    const tsum = (c) => (byClass[c] ? byClass[c].reduce((a, b) => a + b, 0) : null);
    const tax = { ...rbase, tax_year: year,
      property_land_amount: sumOf(info, 'land_hstd_val', 'land_non_hstd_val', 'ag_market', 'timber_market'),
      property_building_amount: building, monthly_tax_amount: null, period_start_date: null, period_end_date: null };
    const mk = sumOf(info, 'market_value'); if (mk != null) tax.property_market_value_amount = mk;
    const as = sumOf(info, 'assessed_val'); if (as != null) tax.property_assessed_value_amount = as;
    const extra = { county_taxable_value_amount: tsum('county'), city_taxable_value_amount: tsum('city'),
      school_taxable_value_amount: tsum('school'),
      special_district_taxable_value_amount: byClass.special && byClass.special.length === 1 ? byClass.special[0] : null,
      homestead_cap_loss_amount: sumOf(info, 'ten_percent_cap', 'nhs_cap_loss') || null,
      agricultural_valuation_amount: sumOf(info, 'ag_use_val', 'timber_use') || null };
    for (const [k, v] of Object.entries(extra)) if (v != null) tax[k] = v;
    const infoLines = lines(info);
    const tn = g.add(`tax_${year}`, tax, { tax_year: infoLines, property_land_amount: infoLines, property_building_amount: infoLines,
      property_market_value_amount: infoLines, property_assessed_value_amount: infoLines, county_taxable_value_amount: classLines.county || [],
      city_taxable_value_amount: classLines.city || [], school_taxable_value_amount: classLines.school || [],
      special_district_taxable_value_amount: classLines.special || [], homestead_cap_loss_amount: infoLines, agricultural_valuation_amount: infoLines });
    g.link('property_has_tax', 'property', tn);
    let ji = 0;
    for (const [code, rows] of [...units.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
      const uname = rows.map((r) => r.entity_name).find(Boolean) || '';
      const utype = typeByCode.get(code) || '';
      if (unitClass(code, utype) === 'cad' || !uname) continue;
      ji++;
      const unit = (rec.taxingunits || []).find((x) => s(x.taxingUnitCode) === code);
      const jn = g.add(`tax_jurisdiction_${year}_${ji}`, { ...rbase, jurisdiction_name: uname, jurisdiction_type: JURISDICTION_TYPES[utype] ?? null },
        { jurisdiction_name: lines(rows), jurisdiction_type: unit ? [[unit, 'taxingUnitType']] : [] });
      g.link('tax_has_tax_jurisdiction', tn, jn);
      const taxable = sumOf(rows, 'taxable_val');
      let ei = 0;
      for (const [col, et] of LEGACY_EX) {
        const a = sumOf(rows, col);
        if (!(a > 0)) continue;
        ei++;
        const rowLines = lines(rows);
        const en = g.add(`tax_exemption_${year}_${ji}_${ei}`, { ...rbase, exemption_type: et, exemption_value: a, tax_year: year,
          ...(taxable != null ? { taxable_value_amount: taxable } : {}) },
        { exemption_type: rowLines, exemption_value: rowLines, tax_year: rowLines, taxable_value_amount: rowLines });
        g.link('tax_jurisdiction_has_tax_exemption', jn, en);
      }
    }
  }

  // ---- sales and deeds: one sales_history per dated deed (price from its non-confidential sale), and one per
  // dated sale that names no deed of this record
  const deedIds = new Set((rec.deeds || []).map((d) => d.deedID));
  const saleByDeed = new Map();
  for (const sale of rec.sales || []) if (sale.deedID != null && !saleByDeed.has(sale.deedID)) saleByDeed.set(sale.deedID, sale);
  for (const d of rec.deeds || []) if (s(d.deedDt) && !date10(d.deedDt)) warn('deed_date_invalid_not_written');
  const events = [];
  for (const d of rec.deeds || []) { const dt = date10(d.deedDt); if (dt) events.push({ dt, key: d.deedID ?? 0, deed: d, sale: saleByDeed.get(d.deedID) || null }); }
  for (const sale of rec.sales || []) {
    if (sale.deedID != null && deedIds.has(sale.deedID)) continue;
    const dt = date10(sale.saleDt);
    if (!dt) { if (s(sale.saleDt)) warn('sale_date_invalid_not_written'); continue; }
    events.push({ dt, key: 1e15 + (sale.saleID ?? 0), deed: null, sale });
  }
  events.sort((a, b) => (a.dt < b.dt ? -1 : a.dt > b.dt ? 1 : a.key - b.key));
  let latest = null;
  events.forEach((ev, idx) => {
    const i = idx + 1;
    const sh = { ...base, ownership_transfer_date: ev.dt };
    const price = ev.sale ? num(ev.sale.salePrice) : null;
    if (ev.sale && !ev.sale.confidentialSale && price && price > 0) sh.purchase_price_amount = price;
    const shn = g.add(`sales_history_${i}`, sh, { ownership_transfer_date: ev.deed ? [[ev.deed, 'deedDt']] : [[ev.sale, 'saleDt']],
      purchase_price_amount: ev.sale ? [[ev.sale, 'salePrice']] : [] });
    g.link('property_has_sales_history', 'property', shn);
    if (ev.deed) {
      const dd = { ...base };
      const dt = DEED_TYPES[s(ev.deed.deedType).toUpperCase()];
      if (dt) dd.deed_type = dt;
      for (const [src, dst] of [['book', 'book'], ['page', 'page'], ['volume', 'volume'], ['instrumentNum', 'instrument_number']]) if (s(ev.deed[src])) dd[dst] = s(ev.deed[src]);
      const dn = g.add(`deed_${i}`, dd, { deed_type: [[ev.deed, 'deedType']], book: [[ev.deed, 'book']], page: [[ev.deed, 'page']],
        volume: [[ev.deed, 'volume']], instrument_number: [[ev.deed, 'instrumentNum']] });
      g.link('sales_history_has_deed', shn, dn);
    }
    latest = shn;
  });

  // ---- current owners: person/company linked to the most recent conveyance, each with its mailing address
  // (the lexicon's direct owner links are deprecated; an account with no dated conveyance has nowhere to link them)
  if (latest) {
    let pi = 0; let ci = 0;
    for (const o of rec.owners || []) {
      const [kind, v] = parseOwner(o.name, warn);
      const mail = mailingAddressOf(o, stats);
      const cols = mailingColumns(o).map((key) => [o, key]);
      const addMail = (cls, owner, k) => {
        if (!mail) return;
        const an = g.add(`mailing_address_${cls}_${k}`, { ...base, ...mail },
          Object.fromEntries(Object.keys(mail).filter((f) => f !== 'country_code').map((f) => [f, cols])));
        g.link(`${cls}_has_mailing_address`, owner, an);
      };
      if (kind === 'company') {
        ci++;
        const cn = g.add(`company_${ci}`, { ...base, name: v, sunbiz_document_number: null }, { name: [[o, 'name']] });
        g.link('sales_history_has_company', latest, cn);
        addMail('company', cn, ci);
      } else if (kind === 'persons') {
        for (const p of v) {
          pi++;
          const pn = g.add(`person_${pi}`, { ...base, birth_date: null, first_name: p.first_name, last_name: p.last_name,
            middle_name: p.middle_name, prefix_name: null, suffix_name: p.suffix_name, us_citizenship_status: null, veteran_status: null },
          { first_name: [[o, 'name']], last_name: [[o, 'name']], middle_name: [[o, 'name']], suffix_name: [[o, 'name']] });
          g.link('sales_history_has_person', latest, pn);
          addMail('person', pn, pi);
        }
      }
    }
  } else if ((rec.owners || []).length) bump(stats, 'owners_without_dated_conveyance_not_linked');

  // ---- site address: the Seed's unnormalized address split by the shared rules into address_1
  if (seed && seed.address) repairSiteAddress(g, seed, use, stats, (rec.situses || []).find((x) => x && x.primarySitus) || first(rec.situses));
  else bump(stats, 'address_repair_reason_NO_ADDRESS_TEXT');
  // ---- location (lexicon #238, required): DCAD gives no township, range, section or block (null, as they were on the
  // address); the record's point is already the group's geometry_point
  g.add('location_1', { ...base, township: null, range: null, section: null, block: null });
  g.link('property_has_location', 'property', 'location_1');
  return { entities: g.entities, relationships: g.rels, stats };
}

// The shared address rules (as bulk/handler.js applies them): a parsed, schema-valid site address becomes the
// normalized_address address_1 (lexicon #238: no township/range/section/block), linked from property_has_address.
// Option A (Mykyta, 18 Dec 2026): a LandParcel situs with a street but no house number keeps its address with
// street_number null (streetWithoutNumber). Otherwise property_has_address is not written and the reason is counted.
// situs: the record's primary situs the Seed's address was built from (split.mjs, seedFromRecord), whose values the
// parsed fields come from. The street parts are parsed from the joined street line (situsOf), so a part can come from
// any of its columns (a suffix written inside streetName, a unit inside the street): each is recorded from all of them.
const STREET = ['streetNum', 'streetPrefix', 'streetName', 'streetSuffix', 'streetSecondary'];
const SITUS_KEYS = { street_number: STREET, street_pre_directional_text: STREET, street_name: STREET,
  street_suffix_type: STREET, street_post_directional_text: STREET, unit_identifier: STREET,
  city_name: ['city'], state_code: ['state'], postal_code: ['zip'], plus_four_postal_code: ['zip'] };
function repairSiteAddress(g, seed, use, stats, situs = null) {
  const seedAddr = seed.address;
  const hint = { city: seedAddr.city_name, state: seedAddr.state_code };
  let parsed = parseAddress(seedAddr.unnormalized_address, hint);
  if (parsed.status === 'reason' && parsed.reason === 'NO_HOUSE_NUMBER' && use.ptype === 'LandParcel') {
    // the Seed has no city_name: the situs city tells a street-less "SAMPLETOWN, TX 75000" from a street
    const fields = streetWithoutNumber(seedAddr.unnormalized_address, { ...hint, city: hint.city || (situs && s(situs.city)) || null });
    if (fields) { parsed = { status: 'parsed', fields }; bump(stats, 'address_option_a_land_no_house_number'); }
  }
  if (parsed.status !== 'parsed') { bump(stats, `address_repair_reason_${parsed.reason}`); return; }
  if (unitRequired({ propertyType: use.ptype, ownershipEstateType: use.estate, structureForm: use.form, homesAtStreetAddress: 1 }) && !parsed.fields.unit_identifier) {
    bump(stats, 'address_repair_reason_UNIT_REQUIRED_NOT_FOUND');
    return;
  }
  const f = { ...parsed.fields };
  g.add('address_1', {
    source_http_request: seed.request,
    ...f,
    country_code: 'US',
    route_number: null,
  }, situs ? Object.fromEntries(Object.entries(SITUS_KEYS).map(([field, keys]) => [field, keys.filter((key) => s(situs[key])).map((key) => [situs, key])])) : {});
  g.link('property_has_address', 'property', 'address_1');
  bump(stats, 'address_repaired');
}

export async function handler(ctx) {
  if (!ctx.input.parcel || !ctx.input.parcel.parcel_identifier) throw new Error('input has no parcel.json with a parcel_identifier');
  const pid = ctx.input.parcel && ctx.input.parcel.parcel_identifier;
  const listed = ((ctx.input.captures && ctx.input.captures.captures) || []).map((c) => c.name);
  const caps = {};
  for (const n of listed) caps[n] = JSON.parse(await ctx.readCapture(n));
  for (const [n, c] of Object.entries(caps)) if (c.parcel_identifier !== pid) throw new Error(`capture ${n} is for ${c.parcel_identifier}, not ${pid}`);
  const seed = { parcel: ctx.input.parcel || null, address: ctx.input.address || null, property: ctx.input.property || null,
    request: ctx.input.source_http_request || null };
  if (seed.property && seed.address) throw new Error(`${pid}: the input has both an address and a registered property Seed`);
  // ctx.map (elephant-cli with `map`) records what each field was read from when the run records work
  const { entities, relationships, stats } = buildGroup(caps, pid, seed, {}, typeof ctx.map === 'function' ? ctx.map : null);
  // `elephant-cli transform` stages no Seed: the handler writes the parcel entity the group links (the input's parcel.json,
  // unchanged), so every parcel_identifier in the group is the input's.
  await ctx.writeJson('parcel', ctx.input.parcel);
  for (const e of entities) await ctx.writeJson(e.name, e.obj);
  for (const r of relationships) await ctx.writeRelationship(r);
  if (ctx.logger && ctx.logger.info) ctx.logger.info(JSON.stringify({ parcel: pid, stats }));
}
