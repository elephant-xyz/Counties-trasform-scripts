// Dallas County, TX (dallas-tx): per-parcel County handler for `elephant-cli package` (Transform's elephant engine),
// built from the raw official files archived in Oracle prepare (s3://elephant-oracle-prepare/prepare/tx/dallas/):
//   cama/bulk/<captureId>/DCAD<yyyy>_CURRENT.zip, DCAD<yyyy>_CERTIFIED_<mmddyyyy>.zip   Dallas CAD data products
//   tax-roll/bulk/<captureId>/trwfile.<n>.zip                                       Dallas County Tax Office TRW roll
//   gis-address-points/bulk/<captureId>/pts_*.jsonl.gz                              City of Dallas parcel lookups
// dallas/bulk/split.mjs writes one input zip per DCAD account: the Seed (parcel.json, address.json, built by seedFiles
// below so the split and the handler always agree), captures.json and captures/<source>.json holding that account's
// verbatim rows of every file. No network, no filesystem: the sandbox gives the handler its input and the write calls.
//
// Rules: the Seed exactly as the County group published on Atlas (elephant-xyz/atlas#182) has it, so property CIDs
// are unchanged; every other class is rebuilt from the raw rows with the rules the published group shows (checked
// record by record against published accounts, see dallas/bulk/README.md). Then the Seed's unnormalized site address
// is split by the synced _shared/address-repair rules into a normalized_address address_1 linked from
// property_has_address (the Seed itself is never rewritten), and the property gets its location (block / lot), both
// required by the County group since lexicon #238.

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
  if (!t || /^\d/.test(t)) return null;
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

// ===================================== constants and helpers =====================================
export const ANCHOR_ROLL = '2026_CURRENT';
/** DCAD2026_CURRENT.ZIP -> 2026_CURRENT, DCAD2025_CERTIFIED_07242025.zip -> 2025_CERTIFIED. */
export function rollKey(fileName) {
  const m = String(fileName).match(/^DCAD(\d{4})_(CURRENT|CERTIFIED)(?:_\d{8})?\.zip$/i);
  if (!m) throw new Error(`not a DCAD roll file name: ${fileName}`);
  return `${m[1]}_${m[2].toUpperCase()}`;
}
// Tax Office TRW layout (trwfile_layout.txt of the TRW zip): [field, start (1-based), length]
export const TRW_FIELDS = [
  ['ACCOUNT', 1, 34], ['YEAR', 35, 4], ['JURISDICTION', 39, 4], ['TAX_UNIT_ACCT', 43, 34], ['LEVY', 77, 11], ['HOMESTEAD', 88, 1],
  ['OVER65', 89, 1], ['VETERAN', 90, 1], ['DISABLED', 91, 1], ['AG', 92, 1], ['DATE_PAID', 93, 8], ['DUE_DATE', 101, 8],
  ['OMIT_FLAG', 109, 2], ['LEVY_BALANCE', 111, 11], ['SUIT', 122, 1], ['CAUSENO', 123, 40], ['BANKCODE', 163, 1],
  ['BANKRUPTNO', 164, 40], ['ATTORNEY', 204, 1], ['COURT_COST', 205, 7], ['ABSTRACT_FEE', 212, 7], ['DEFERRAL', 219, 1],
  ['BILLSUPP', 220, 1], ['SPLIT_PMTFLAG', 221, 1], ['CATEGORY_CODE', 222, 4], ['OWNER', 226, 40], ['ADDRESS2', 266, 40],
  ['ADDRESS3', 306, 40], ['ADDRESS4', 346, 40], ['CITY', 386, 40], ['STATE', 426, 2], ['ZIP', 428, 12], ['ROLL_CODE', 440, 1],
  ['PARCEL_NO', 441, 8], ['PARCEL_NAME', 449, 40], ['PAYMENT_AGREEMENT', 489, 1], ['TOT_AMT_DUE', 490, 11],
  ['TOT_AMT_DUE_30', 501, 11], ['TOT_AMT_DUE_60', 512, 11], ['TOT_AMT_DUE_90', 523, 11], ['AMOUNT_INDICATOR', 534, 1],
];

export const str = (v) => (v == null ? null : String(v).replace(/\s+/g, ' ').trim() || null);
export const num = (v) => { const s = str(v); return s == null || !Number.isFinite(Number(s)) ? null : Number(s); };
const bump = (stats, key, n = 1) => { stats[key] = (stats[key] || 0) + n; };

/** The DCAD data-products GET as the published group records it: the query string split into multiValueQueryString. */
export function dcadRequest(url) {
  const u = new URL(url);
  const mv = {};
  for (const [k, v] of u.searchParams) (mv[k] ||= []).push(v);
  const sorted = Object.fromEntries(Object.keys(mv).sort().map((k) => [k, mv[k]]));
  return { method: 'GET', multiValueQueryString: sorted, url: `${u.origin}${u.pathname}` };
}
/** A static file GET with no query string. */
export function plainRequest(url) {
  const u = new URL(url);
  if (u.search) throw new Error(`unexpected query string in ${url}`);
  return { method: 'GET', url: `${u.origin}${u.pathname}` };
}

// MM/DD/YYYY -> YYYY-MM-DD (a real calendar day only), else null.
export function day(s) {
  const m = str(s) && str(s).match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!m) return null;
  const iso = `${m[3]}-${m[1]}-${m[2]}`;
  const d = new Date(`${iso}T00:00:00Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== iso ? null : iso;
}

// ===================================== Seed =====================================
/** DCAD PROPERTY_CITY -> city: "GARLAND (DALLAS CO)" -> GARLAND; "NO TOWN" (unincorporated) -> null. */
export function siteCity(v) {
  const c = str(v);
  if (!c || c === 'NO TOWN') return null;
  return c.replace(/\s*\(DALLAS CO\)$/, '') || null;
}
// "BLK 9/5085   LT 18", "BLK 2618 LOT 28": block and lot only when LEGAL2 is exactly one block and one lot.
const BLK_LOT = /^BLK ([0-9A-Z-]+)(?:\/\S+)? (?:LT|LOT) ([0-9A-Z-]+)$/;

/**
 * The Seed (ACCOUNT_INFO of the DCAD 2026 current roll): parcel, address and the Seed's request. Since lexicon #225 the
 * request is not a field of parcel/address (so the property CID is a new one): the split writes it as the input's
 * source_http_request.json.
 */
export function seedFiles(info, req) {
  const id = info.ACCOUNT_NUM;
  if (!/^[0-9A-Z+]{17}$/.test(id || '')) throw new Error(`bad DCAD account ${id}`);
  const no = str(info.STREET_NUM), half = str(info.STREET_HALF_NUM), street = str(info.FULL_STREET_NAME);
  const bldg = str(info.BLDG_ID), unit = str(info.UNIT_ID);
  const city = siteCity(info.PROPERTY_CITY);
  const zip = str(info.PROPERTY_ZIPCODE);
  const zip5 = zip && /^\d{5}/.test(zip) ? zip.slice(0, 5) : null;
  const plus4 = zip && /^\d{9}$/.test(zip) && zip.slice(5) !== '0000' ? zip.slice(5) : null;
  const line = [no && no !== '0' ? no : null, half, street, bldg ? `BLDG ${bldg}` : null, unit ? `UNIT ${unit}` : null].filter(Boolean).join(' ');
  const bl = (str(info.LEGAL2) || '').match(BLK_LOT);
  const address = {
    ...(bl ? { block: bl[1] } : {}),
    ...(city ? { city_name: city } : {}),
    country_code: 'US',
    county_name: 'Dallas',
    ...(bl ? { lot: bl[2] } : {}),
    ...(city ? { municipality_name: city } : {}),
    ...(plus4 ? { plus_four_postal_code: plus4 } : {}),
    ...(zip5 ? { postal_code: zip5 } : {}),
    state_code: 'TX',
    ...(unit ? { unit_identifier: unit } : {}),
    unnormalized_address: [line || null, city, ['TX', zip5].filter(Boolean).join(' ')].filter(Boolean).join(', '),
  };
  return { parcel: { parcel_identifier: id }, address, request: req };
}

// ===================================== property =====================================
// DCAD state property tax division code (SPTD_CODE) -> property fields, as the published group has them.
const VACANT = { property_type: 'VacantLand', build_status: 'VacantLand' };
export const SPTD = {
  A11: { property_type: 'SingleFamily', property_usage_type: 'Residential', structure_form: 'SingleFamilyDetached' }, // single family
  A12: { property_type: 'Townhouse', property_usage_type: 'Residential', structure_form: 'TownhouseRowhouse' },      // townhouse
  A13: { property_type: 'Condominium', property_usage_type: 'Residential', ownership_estate_type: 'Condominium' },     // condominium
  A20: { property_type: 'MobileHome', property_usage_type: 'Residential', structure_form: 'ManufacturedHomeOnLand' },                                          // mobile home on owned land
  B11: { property_type: 'Apartment', property_usage_type: 'Residential', structure_form: 'MultiFamily5Plus' },                                           // apartments
  B12: { property_type: 'MultipleFamily', property_usage_type: 'Residential' },                                       // duplex / multiplex
  C11: { ...VACANT, property_usage_type: 'Residential' },
  C12: { ...VACANT, property_usage_type: 'Commercial' },
  C13: { ...VACANT, property_usage_type: 'Industrial' },
  C14: { ...VACANT },
  D10: { property_type: 'LandParcel', property_usage_type: 'Agricultural' },                                          // qualified ag land
  E11: { property_type: 'LandParcel', property_usage_type: 'Agricultural' },                                          // farm and ranch improvements
  F10: { property_type: 'LandParcel', property_usage_type: 'Commercial' },
  F20: { property_type: 'LandParcel', property_usage_type: 'Industrial' },
  G10: { property_type: 'LandParcel', ownership_estate_type: 'SubsurfaceRights' },                                    // oil, gas, minerals
  G30: { property_type: 'LandParcel', ownership_estate_type: 'SubsurfaceRights' },
  J30: { property_type: 'LandParcel', property_usage_type: 'Utility' },
  J51: { property_type: 'LandParcel', property_usage_type: 'Railroad' },
  M31: { property_type: 'MobileHome', property_usage_type: 'Residential', structure_form: 'ManufacturedHomeInPark' }, // mobile home on leased land
  O10: { ...VACANT, property_usage_type: 'Residential' },                                                            // residential inventory, vacant
  O11: { property_type: 'LandParcel', property_usage_type: 'Residential' },                                          // residential inventory, improved
};
// DCAD commercial building class (ACCOUNT_APPRL_YEAR BLDG_CLASS_CD of a COM account) -> property_usage_type.
// A class not listed keeps the SPTD code's usage.
export const BLDG_CLASS_USAGE = {
  'AUTOMOTIVE DISPLAY': 'AutoSalesRepair', 'AUTOMOTIVE SERVICE': 'AutoSalesRepair', 'MINI LUBES': 'AutoSalesRepair',
  BANK: 'FinancialInstitution', 'DRIVE-IN BANK': 'FinancialInstitution',
  'BANQUET HALL': 'Entertainment', 'BOWLING ALLEY': 'Entertainment', 'COCKTAIL LOUNGE': 'Entertainment', 'NIGHT CLUB': 'Entertainment',
  BARN: 'Agricultural', 'CHURCH BUILDING': 'Church', 'COLD STORAGE': 'Warehouse', 'DISTRIBUTION WAREHOUSE': 'Warehouse',
  'MINI-WAREHOUSE': 'Warehouse', 'STORAGE WAREHOUSE': 'Warehouse',
  'COMPUTER DATA CENTER': 'DataCenter', 'HIGH-RISE COMPUTER DATA CENTER': 'DataCenter',
  'CONVALESCENT HOSP/NURSING HOME': 'SanitariumConvalescentHome', 'ELDERLY ASSISTED LIVING': 'HomesForAged',
  'RETIREMENT COMMUNITY COMPLEX': 'Retirement', 'SENIOR CITIZEN HOUSING': 'Retirement',
  'CONVENIENCE STORE': 'RetailStore', 'DISCOUNT STORE': 'RetailStore', 'FREE STANDING RETAIL STORE': 'RetailStore', 'RETAIL STRIP': 'RetailStore',
  'COUNTRY CLUB': 'ClubsLodges', 'FRATERNAL BUILDING': 'ClubsLodges', 'DEPARTMENT STORE': 'DepartmentStore',
  'FAST FOOD RESTAURANT': 'Restaurant', RESTAURANT: 'Restaurant', 'FOOD PROCESSING': 'Industrial',
  'FUNERAL HOME': 'MortuaryCemetery', 'GOVERNMENTAL BUILDING': 'GovernmentProperty', GREENHOUSE: 'NurseryGreenhouse',
  HANGAR: 'TransportationTerminal', 'T-HANGAR': 'TransportationTerminal', 'SHIPPING DOCK/TRUCK TERMINAL': 'TransportationTerminal',
  'HEAVY INDUSTRIAL': 'HeavyManufacturing', 'LIGHT INDUSTRIAL': 'LightManufacturing', HOTEL: 'Hotel', MOTEL: 'Hotel',
  'LUMBER STORAGE': 'LumberYard', 'MEDICAL OFFICE BUILDING': 'MedicalOffice', 'URGENT CARE CLINIC': 'MedicalOffice',
  'CANOPY SERVICE STATION': 'ServiceStation', 'MINI-MART/GAS SERVICE STATION': 'ServiceStation', 'SERVICE STATION': 'ServiceStation',
  'OFFICE BUILDING': 'OfficeBuilding', 'SALES OFFICE': 'OfficeBuilding',
  'SHOPPING CENTER': 'ShoppingCenterCommunity', 'SHOPPING MALL': 'ShoppingCenterRegional', SUPERMARKET: 'Supermarket',
  THEATER: 'Theater', 'UTILITY BUILDING': 'Utility',
};
const UNITS_TYPE = { 1: 'One', 2: 'Two', 3: 'Three', 4: 'Four' };

/** The account's primary dwelling: the RES_DETAIL row of its own tax object, else the lowest tax object id. */
export function primaryDwelling(rd, acct) {
  if (!rd.length) return null;
  return rd.find((r) => r.TAX_OBJ_ID === acct) || [...rd].sort((x, y) => (x.TAX_OBJ_ID < y.TAX_OBJ_ID ? -1 : 1))[0];
}
/** Property fields from the account's 2026 rows (rd: the primary dwelling only, or none). */
export function classify(ay, rd, cd, stats) {
  const sc = str(ay.SPTD_CODE);
  const m = sc ? SPTD[sc] : null;
  if (sc && !m) bump(stats, `unmapped_sptd_${sc}`);
  const out = { property_type: 'LandParcel', property_usage_type: null, ...(m || {}) };
  if (str(ay.DIVISION_CD) === 'COM') {
    const cls = str(ay.BLDG_CLASS_CD);
    if (cls && BLDG_CLASS_USAGE[cls]) out.property_usage_type = BLDG_CLASS_USAGE[cls];
    if (/^APARTMENT \(/.test(cls || '')) { out.property_usage_type = 'Residential'; out.structure_form = 'MultiFamily5Plus'; }
  }
  // a modular home is its own property type and form (RES_DETAIL building class)
  if (rd.length && str(rd[0].BLDG_CLASS_DESC) === 'MODULAR HOME') Object.assign(out, { property_type: 'Modular', structure_form: 'Modular' });
  // residential units: one dwelling record per account; B12 with 2 units is a duplex
  const units = rd.length ? rd.reduce((s, r) => s + (num(r.NUM_UNITS) || 0), 0) : cd.reduce((s, r) => s + (num(r.NUM_UNITS) || 0), 0);
  // B11 apartment complexes are commercial accounts; a B11 house split into apartments (RES division) has no form
  if (sc === 'B11' && str(ay.DIVISION_CD) !== 'COM') delete out.structure_form;
  if (sc === 'B12' && units === 2 && rd.length) Object.assign(out, { property_type: 'Duplex', structure_form: 'Duplex' });
  if (units > 0) {
    out.number_of_units = units;
    if ((sc === 'A11' && units === 1) || (out.property_type === 'Duplex' && units === 2)) out.number_of_units_type = UNITS_TYPE[units];
  }
  // build status: vacant classes stay vacant; under construction when the primary building is under 100% complete
  const pb = rd.length ? num(rd[0].PCT_COMPLETE) : cd.length ? (num(primaryBuilding(cd, ay.ACCOUNT_NUM).PCT_COMPLETE) ?? null) * 100 : null;
  const improved = (num(ay.IMPR_VAL) || 0) > 0;
  if (out.build_status !== 'VacantLand') {
    if (pb != null && pb > 0 && pb < 100) out.build_status = 'UnderConstruction';
    else if (improved) out.build_status = 'Improved';
  }
  // A vacant class (C11-C14, O10) with no improvement value is land: a LandParcel (as Harris #1013; lexicon #238's
  // property_has_address rule lets only a LandParcel carry a street with no house number: option A). build_status keeps
  // VacantLand and the usage is kept. With an improvement value it keeps its type.
  if (!improved && out.property_type === 'VacantLand') out.property_type = 'LandParcel';
  return out;
}

// ===================================== structure / utility / lot =====================================
const STORIES = { 'ONE STORY': 1, 'ONE AND ONE HALF STORIES': 1.5, 'TWO STORIES': 2, 'TWO AND ONE HALF STORIES': 2.5, 'THREE STORIES': 3 };
const RES_FRAME = { FRAME: 'Wood Frame', METAL: 'Steel Frame', MASONRY: 'Masonry', CONCRETE: 'Poured Concrete' };
const COM_FRAME = { A: 'Steel Frame', B: 'Poured Concrete', C: 'Masonry', D: 'Wood Frame', S: 'Steel Frame' };
const EXT_WALL = { PERMASTONE: 'Manufactured Stone', 'BOX AND BATTEN': 'Wood Siding', WEATHERBOARD: 'Wood Siding', 'WOOD SHINGLES': 'Wood Siding', LIMESTONE: 'Natural Stone', 'BRICK VENEER': 'Brick', FRAME: 'Wood Siding', ALUMINIUM: 'Metal Siding', STUCCO: 'Stucco', VINYL: 'Vinyl Siding', 'CONCRETE FIBERBOARD': 'Fiber Cement Siding' };
const ROOF_TYPE = { GABLE: 'Gable', HIP: 'Hip', FLAT: 'Flat', MANSARD: 'Mansard', GAMBREL: 'Gambrel', SHED: 'Shed' };
// ROOF_MAT_DESC -> [roof_material_type, roof_covering_material]
const ROOF_MAT = { 'COMP SHINGLES': ['Composition', null], 'COMP ROLL': ['Composition', null], 'TAR AND GRAVEL': [null, 'Built-Up Roof'],
  TILE: ['Tile', null], SLATE: ['Stone', 'Natural Slate'], 'SYNTHETIC SLATE': [null, 'Synthetic Slate'], ALUMINIUM: ['Metal', null], METAL: ['Metal', null], WOOD: ['Wood', 'Wood Shingle'], TIN: ['Metal', null] };
const RES_FOUNDATION = { SLAB: 'Slab on Grade', 'PIER AND BEAM': 'Pier and Beam' };
const BASEMENT = { FULL: 'Full Basement', PARTIAL: 'Partial Basement' };
const RES_HEAT = { 'CENTRAL FULL': 'Central', 'CENTRAL GRAVITY': 'Central', 'GAS HEATERS': 'Gas' };
const RES_AC = { 'CENTRAL FULL': 'CentralAir', 'CENTRAL PARTIAL': 'CentralAir', WINDOW: 'WindowAirConditioner' };
const COM_HEAT = { 'CENTRAL HEAT': 'Central', 'CENTRAL PARTIAL': 'Central', 'GAS HEATERS': 'Gas' };
const COM_AC = { 'CENTRAL A/C': 'CentralAir', 'CENTRAL PARTIAL': 'CentralAir', 'FORCED AIR': 'CentralAir', WINDOW: 'WindowAirConditioner' };
const FENCE = { WOOD: 'Wood', CHAIN: 'ChainLink', IRON: 'WroughtIron', VINYL: 'Vinyl', MASONRY: 'Masonry' };
const ATTACHMENT = { A11: 'Detached', A12: 'Attached' };

const STRUCTURE_NULLS = ['architectural_style_type', 'attachment_type', 'ceiling_condition', 'ceiling_height_average', 'ceiling_insulation_type',
  'ceiling_structure_material', 'ceiling_surface_material', 'exterior_door_material', 'exterior_wall_condition', 'exterior_wall_insulation_type',
  'exterior_wall_material_primary', 'exterior_wall_material_secondary', 'flooring_condition', 'flooring_material_primary', 'flooring_material_secondary',
  'foundation_condition', 'foundation_material', 'foundation_type', 'foundation_waterproofing', 'gutters_condition', 'gutters_material',
  'interior_door_material', 'interior_wall_condition', 'interior_wall_finish_primary', 'interior_wall_finish_secondary', 'interior_wall_structure_material',
  'interior_wall_surface_material_primary', 'interior_wall_surface_material_secondary', 'number_of_stories', 'primary_framing_material',
  'roof_age_years', 'roof_condition', 'roof_covering_material', 'roof_date', 'roof_design_type', 'roof_material_type', 'roof_structure_material',
  'roof_underlayment_type', 'secondary_framing_material', 'structural_damage_indicators', 'subfloor_material', 'window_frame_material',
  'window_glazing_type', 'window_operation_type', 'window_screen_material'];
const UTILITY_NULLS = ['cooling_system_type', 'electrical_panel_capacity', 'electrical_wiring_type', 'electrical_wiring_type_other_description',
  'heating_system_type', 'hvac_condensing_unit_present', 'hvac_unit_condition', 'hvac_unit_issues', 'plumbing_system_type',
  'plumbing_system_type_other_description', 'public_utility_type', 'sewer_type', 'smart_home_features', 'smart_home_features_other_description',
  'solar_panel_type', 'solar_panel_type_other_description', 'water_source_type'];
const LOT_NULLS = ['driveway_condition', 'driveway_material', 'fence_height', 'fence_length', 'fencing_type', 'landscaping_features', 'lot_area_sqft',
  'lot_condition_issues', 'lot_length_feet', 'lot_size_acre', 'lot_type', 'lot_width_feet', 'view'];
const nulls = (keys) => Object.fromEntries(keys.map((k) => [k, null]));
const pick = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v != null));

/** The residential dwelling's structure fields (RES_DETAIL). */
export function resStructure(d, sc) {
  const found = BASEMENT[str(d.BASEMENT_DESC)] || RES_FOUNDATION[str(d.FOUNDATION_TYP_DESC)] || null;
  const fmat = str(d.FOUNDATION_TYP_DESC) === 'BLOCK' ? 'Concrete Block' : null;
  const [rmat, rcov] = ROOF_MAT[str(d.ROOF_MAT_DESC)] || [null, null];
  return pick({
    attachment_type: ATTACHMENT[sc] || null,
    exterior_wall_material_primary: EXT_WALL[str(d.EXT_WALL_DESC)] || null,
    foundation_type: found,
    foundation_material: fmat,
    number_of_stories: STORIES[str(d.NUM_STORIES_DESC)] ?? null,
    primary_framing_material: RES_FRAME[str(d.CONSTR_FRAM_TYP_DESC)] || null,
    roof_design_type: ROOF_TYPE[str(d.ROOF_TYP_DESC)] || null,
    roof_material_type: rmat,
    roof_covering_material: rcov,
    roof_structure_material: str(d.ROOF_TYP_DESC) === 'TRUSS,WOOD' ? 'Wood Truss' : null,
  });
}
/** The primary commercial building (largest gross area; ties: the account's own tax object, then file order). */
export function primaryBuilding(cd, acct) {
  let best = null;
  for (const r of cd) {
    const a = num(r.GROSS_BLDG_AREA) || 0;
    if (!best || a > best.a || (a === best.a && r.TAX_OBJ_ID === acct && best.r.TAX_OBJ_ID !== acct)) best = { r, a };
  }
  return best && best.r;
}
export function comStructure(cd, acct) {
  const p = primaryBuilding(cd, acct);
  const ft = str(p.FOUNDATION_TYP_DESC), bs = str(p.BASEMENT_DESC);
  const st = num(p.NUM_STORIES);
  return pick({
    foundation_type: BASEMENT[bs] || (ft === 'CONCRETE SLAB' ? 'Slab on Grade' : ft === 'PIERS' ? 'Pier and Beam' : null),
    foundation_material: ft === 'CONCRETE SLAB' || ft === 'CONCRETE BEAM' ? 'Poured Concrete' : ft === 'BLOCKS' ? 'Concrete Block' : null,
    number_of_buildings: cd.length > 1 ? cd.length : null,
    number_of_stories: st != null && st > 0 ? st : null,
    primary_framing_material: COM_FRAME[(str(p.CONSTR_TYP_DESC) || '').split('-')[0]] || null,
  });
}

// ===================================== layouts =====================================
// RES_ADDL IMPR_TYP_DESC -> layout space_type (exterior, unfinished). Types with no lexicon space are not written.
export const ADDL_SPACE = {
  'ATTACHED GARAGE': 'Attached Garage', 'DETACHED GARAGE': 'Detached Garage', 'ATTACHED CARPORT': 'Attached Carport',
  'DETACHED CARPORT': 'Detached Carport', 'STORAGE BUILDING': 'Shed', POOL: 'Outdoor Pool', 'OUTDOOR LIVING AREA': 'Patio',
  DECK: 'Deck', CABANA: 'Enclosed Cabana', BARN: 'Barn', 'ENCLOSED PATIO': 'Enclosed Porch', BASEMENT: 'Basement', 'STORAGE SPACE': 'Storage Room', 'CONVERTED ATTIC': 'Attic',
  GREENHOUSE: 'Greenhouse', SPA: 'Hot Tub / Spa Area',
};
const INTERIOR_SPACE = new Set(['Attached Garage', 'Enclosed Porch', 'Basement', 'Storage Room', 'Attic']);
const LAYOUT_NULLS = ['cabinet_style', 'clutter_level', 'condition_issues', 'countertop_material', 'decor_elements', 'design_style',
  'fixture_finish_quality', 'flooring_material_type', 'flooring_wear', 'furnished', 'has_windows', 'lighting_features', 'natural_light_quality',
  'paint_condition', 'pool_condition', 'pool_equipment', 'pool_surface_type', 'pool_type', 'pool_water_quality', 'safety_features',
  'size_square_feet', 'spa_type', 'view_type', 'visible_damage', 'window_design_type', 'window_material_type', 'window_treatment_type'];

/** Layout records of one account: rooms counted in RES_DETAIL, then RES_ADDL improvements, then pool/spa/deck flags. */
export function layouts(rd, addl) {
  const out = []; const idx = {};
  // kind: where the space was read ([row, column] pairs); extra: { field: [[row, column]] } of its other fields
  const add = (space, extra, kind = [], from = {}) => {
    idx[space] = (idx[space] || 0) + 1;
    const l = { space_type: space, space_type_index: String(idx[space]), ...extra };
    LAYOUT_FROM.set(l, { space_type: kind, space_type_index: kind, is_exterior: kind, is_finished: kind, ...from });
    out.push(l);
  };
  for (const d of rd) {
    const rooms = [['Bedroom', 'NUM_BEDROOMS'], ['Full Bathroom', 'NUM_FULL_BATHS'], ['Half Bathroom / Powder Room', 'NUM_HALF_BATHS'], ['Kitchen', 'NUM_KITCHENS']];
    for (const [space, col] of rooms) for (let i = 0; i < (num(d[col]) || 0); i++) add(space, { is_exterior: false, is_finished: true }, [[d, col]]);
  }
  const seen = new Set();
  for (const a of addl) {
    const space = ADDL_SPACE[str(a.IMPR_TYP_DESC)];
    if (!space) continue;
    seen.add(space);
    const size = num(a.AREA_SIZE), yr = num(a.YR_BUILT);
    const inside = INTERIOR_SPACE.has(space);
    add(space, { is_exterior: !inside, is_finished: inside, ...(size > 0 ? { size_square_feet: size } : {}), ...(yr >= 1800 && yr <= 2100 ? { built_year: yr } : {}) },
      [[a, 'IMPR_TYP_DESC']], { size_square_feet: [[a, 'AREA_SIZE']], built_year: [[a, 'YR_BUILT']] });
  }
  for (const d of rd) {
    if (str(d.POOL_IND) === 'Y' && !seen.has('Outdoor Pool')) add('Outdoor Pool', { is_exterior: true, is_finished: false }, [[d, 'POOL_IND']]);
    if (str(d.SPA_IND) === 'Y' && !seen.has('Hot Tub / Spa Area')) add('Hot Tub / Spa Area', { is_exterior: true, is_finished: false }, [[d, 'SPA_IND']]);
    if (str(d.DECK_IND) === 'Y' && !seen.has('Deck')) add('Deck', { is_exterior: true, is_finished: false }, [[d, 'DECK_IND']]);
  }
  return out;
}
// a layout layouts() returned -> where each of its fields was read (see buildGroup's `from`)
const LAYOUT_FROM = new WeakMap();

// ===================================== tax =====================================
// Taxing units the Dallas County Tax Office collects (TRW "Entities Collected", v12). A 2026 levy is written only when
// every unit of the account (city, ISD, special district) is one of them, so yearly_tax_amount is never a partial bill.
const DCTO_CITY = new Set(['ADDISON', 'BALCH SPRINGS', 'CARROLLTON', 'CEDAR HILL', 'COCKRELL HILL', 'COPPELL', 'DALLAS', 'DESOTO', 'DUNCANVILLE',
  'FARMERS BRANCH', 'GLENN HEIGHTS', 'GRAND PRAIRIE', 'HIGHLAND PARK', 'HUTCHINS', 'IRVING', 'LANCASTER', 'MESQUITE', 'RICHARDSON',
  'ROWLETT', 'SACHSE', 'SEAGOVILLE', 'SUNNYVALE', 'UNIVERSITY PARK', 'WILMER', 'NO TOWN']);
const DCTO_ISD = new Set(['CEDAR HILL ISD', 'COPPELL ISD', 'DALLAS ISD', 'DESOTO ISD', 'DUNCANVILLE ISD', 'GRAND PRAIRIE ISD', 'HIGHLAND PARK ISD',
  'LANCASTER ISD', 'MESQUITE ISD', 'SUNNYVALE ISD', 'NO SCHOOL']);
const DCTO_SPECIAL = new Set(['UNASSIGNED', 'IRVING FCD, SECTION III', 'IRVING FCD, SECTION I', 'VALWOOD IMPROVEMENT AUTHORITY', 'DALLAS COUNTY MUD4',
  'TEXAS TRI-MODAL MUD2', 'WILMER MUD1']);

export function levyComplete(ay) {
  return DCTO_CITY.has(str(ay.CITY_JURIS_DESC)) && DCTO_ISD.has(str(ay.ISD_JURIS_DESC)) && DCTO_SPECIAL.has(str(ay.SPECIAL_DIST_JURIS_DESC));
}
/** Sum of the account's TRW levies of one year (2 implied decimals), or null when it has none. */
export function trwLevy(trw, year) {
  let cents = 0, n = 0;
  for (const r of trw) {
    if (str(r.YEAR) !== String(year)) continue;
    const v = str(r.LEVY);
    if (!v || !/^\d+$/.test(v)) continue;
    cents += Number(v); n++;
  }
  return n ? Math.round(cents) / 100 : null;
}

// assessedIsCapped: the current roll's row carries the homestead-capped (assessed) value in HMSTD_CAP_VAL; the certified
// rows of earlier years are written with the market value as assessed, as published.
export function taxRecord(ay, year, req, acct, assessedIsCapped = false) {
  const tot = num(ay.TOT_VAL), cap = num(ay.HMSTD_CAP_VAL), ag = num(ay.AG_USE_VAL);
  return {
    source_http_request: req, tax_year: year,
    property_assessed_value_amount: assessedIsCapped && cap != null ? cap : tot, property_market_value_amount: tot,
    property_building_amount: num(ay.IMPR_VAL), property_land_amount: num(ay.LAND_VAL),
    property_taxable_value_amount: num(ay.COUNTY_TAXABLE_VAL),
    city_taxable_value_amount: num(ay.CITY_TAXABLE_VAL), county_taxable_value_amount: num(ay.COUNTY_TAXABLE_VAL),
    school_taxable_value_amount: num(ay.ISD_TAXABLE_VAL), hospital_taxable_value_amount: num(ay.HOSPITAL_TAXABLE_VAL),
    college_taxable_value_amount: num(ay.COLLEGE_TAXABLE_VAL), special_district_taxable_value_amount: num(ay.SPECIAL_DIST_TAXABLE_VAL),
    ...(ag ? { agricultural_valuation_amount: ag } : {}),
    ...(tot != null && cap != null && tot - cap > 0 ? { homestead_cap_loss_amount: Math.round((tot - cap) * 100) / 100 } : {}),
    monthly_tax_amount: null, period_start_date: null, period_end_date: null, yearly_tax_amount: null,
  };
}

// ===================================== owners =====================================
const SUFFIX = { JR: 'Jr.', SR: 'Sr.', II: 'II', III: 'III', IV: 'IV' };
// Words that make an owner name a company (business, trust, estate, government, church ...).
const COMPANY = /\d|\b(ISD|I S D|CLUB|VILLAGE|HEALTH|SYSTEM|RECYCLING|OWNER|OWNERS|HOMEOWNERS|CENTER|ASSOCIATES|PROPERTY|ACQUISITIONS|ASN|ASSN|CITIES|STORES|THE|OF|DALLAS|TEXAS|TX|LIVING|LIFE EST|LIMITED|LIABILITY|POSTAL|SERVICE|COUNTY|LEVEE|INVESTORS|EST|RAILWAY|HOLDING|LLC|L L C|INC|INCORPORATED|CORP|CORPORATION|CO|COMPANY|LP|LTD|LLP|LLLP|PLLC|PC|TRUST|TR|TRUSTEE|TRS|ESTATE|EST OF|ESTATES?|PARTNERS|PARTNERSHIP|PTNRS|PROPERTIES|PPTIES|PPTY|HOLDINGS|INVESTMENTS|INVESTMENT|GROUP|ASSOC|ASSOCIATION|ASSO|BANK|CITY OF|COUNTY OF|STATE OF|CHURCH|CH|BAPTIST|METHODIST|MINISTRY|MINISTRIES|CONGREGATION|FOUNDATION|ENTERPRISES|DEVELOPMENT|DEV|CAPITAL|FUND|VENTURES|REALTY|REAL ESTATE|RESIDENTIAL|HOMES|MANAGEMENT|SERVICES|SYSTEMS|UNIVERSITY|SCHOOL|DISTRICT|AUTHORITY|SPV|SERIES|LIFE ESTATE|REVOCABLE|IRREVOCABLE|FAMILY|INTERNATIONAL|RE|HOUSING|COMMUNITY)\b/;

// More business words, found in the DCAD 2026 roll's owner names: never a person's name part, so a name holding one is a
// company whatever its shape (reviewed against every 2026 roll owner name) ("LONE STAR SELF STORAGE", "IGLESIA BAUTISTA ...", "MESQUITE CREDIT UNION").
export const BUSINESS_WORDS = [
  'STORAGE', 'APARTMENTS', 'APARTMENT', 'APTS', 'HOTEL', 'HOTELS', 'MOTEL', 'MOTELS', 'SUITES', 'TOWNHOMES', 'TOWNHOUSES',
  'CONDOMINIUM', 'CONDOMINIUMS', 'CONDOS', 'RESIDENCES', 'MULTIFAMILY', 'SFR', 'BORROWER', 'HOMEBUYER', 'HOMBUYER', 'PROPCO',
  'JOINT VENTURE', 'CREDIT UNION', 'SAVINGS', 'MORTGAGE', 'MORTAGE', 'LENDING', 'FINANCIAL', 'EQUITIES', 'INSURERS',
  'LEASING', 'RENTAL', 'RENTALS', 'INDUSTRIES', 'INDUSTRIAL', 'LOGISTICS', 'WAREHOUSE', 'SHOPPING', 'GROCERY', 'FOODS',
  'RESTAURANT', 'BBQ', 'MOTORS', 'RAILROAD', 'AIRLINES', 'THEATRES', 'THEATERS', 'CONDITIONING', 'UTILITY', 'UTILITIES',
  'ORGANIZATION', 'GOVERNMENT', 'AIR FORCE', 'FLOOD CONTROL', 'TRANSP', 'AUTH', 'DIST', 'HUD', 'DISD', 'TXDOT',
  'SCHOOLS', 'CEMETERY', 'CEMETARY', 'OWNRS', 'HOMEOWNRS', 'HMOWNR', 'HOMEOW', 'TTEE', 'TRST', 'TRSTEE', 'TRUSTE',
  'MINISTERIES', 'MINSTRIES', 'MINISTERIO', 'MINISTERIOS', 'IGLESIA', 'TEMPLO', 'TABERNACULO', 'TABERNACLE', 'GOSPEL',
  'FELLOWSHIP', 'FELLOWSHP', 'PENTECOSTAL', 'PENTECOSTES', 'APOSTOLIC', 'APOSTOLICA', 'EVANGELICAL', 'EVANGELICA',
  'CONGREGACION', 'ASAMBLEA', 'MISSIONARY', 'OUTREACH', 'DIOCESE',
];
// Business words that are also someone's name part (PLAZA, CHAPEL, MISSION ...): they make a company only of a name
// the person rule cannot split by its shape (the first owner, before "&", is not 2 or 3 words).
export const BUSINESS_WORDS_LONG_NAME = [
  'PLAZA', 'CHAPEL', 'HOLY', 'MISSION', 'MEMORIAL', 'CRISTIANA', 'CRISTIANO', 'VILLAS', 'LOFTS',
  'ENCLAVE', 'MARKET', 'AUTO', 'SALES', 'REPAIR', 'STORE', 'SHOP', 'MALL', 'TOWER', 'TOWERS', 'OFFICE', 'BUILDING',
  'PARKING', 'STATION', 'FARM', 'FARMS', 'RANCH', 'CATTLE', 'SOCIETY', 'ACADEMY', 'HOSPITAL', 'MEDICAL', 'CLINIC',
  'FEDERAL', 'NATIONAL', 'COUNCIL', 'MASONIC', 'FUNERAL', 'CHARTER', 'INVEST', 'INTL', 'VENTURE', 'DART', 'CATHOLIC',
];
const wordsRe = (ws) => new RegExp(`\\b(${ws.map((w) => w.replace(/ /g, '\\s+')).join('|')})\\b`);
const BUSINESS = wordsRe(BUSINESS_WORDS);
const BUSINESS_LONG_NAME = wordsRe(BUSINESS_WORDS_LONG_NAME);

// The lexicon's person name patterns: first and last name, and the looser middle name.
const NAME_PART = /^[A-Z][a-z]*([ \-',.][A-Za-z][a-z]*)*$/;
const MIDDLE_NAME = /^[A-Z][a-zA-Z\s\-',.]*$/;

/** OWNER_NAME1 -> { kind: 'company', name } | { kind: 'person', ... } | null (a name the rules cannot split). */
export function parseOwner(raw) {
  let n = str(raw);
  if (!n) return null;
  n = n.replace(/\s*&$/, '').trim();
  if (!n) return null;
  if (COMPANY.test(n) || BUSINESS.test(n)) return { kind: 'company', name: n };
  const full = n;
  n = n.replace(/\s+(ET AL|ETAL)$/, '').trim();
  // DCAD writes a hyphenated surname with a space after the hyphen ("SURNAME- SURNAME2 FIRST"): one name part
  n = n.replace(/([A-Z])-\s+(?=[A-Z])/g, '$1-');
  // a person: the first owner named, before "&" (the second owner's name is not split: it may not carry a last name)
  const toks = n.replace(/\s*&.*$/, '').trim().split(' ');
  let suffix = null;
  const rest = [];
  for (const t of toks) { if (SUFFIX[t] && rest.length >= 2 && !suffix) suffix = SUFFIX[t]; else rest.push(t); }
  // not person-shaped (the first owner is not 2 or 3 words) and holding a business word: a company
  if ((rest.length < 2 || rest.length > 3) && BUSINESS_LONG_NAME.test(full)) return { kind: 'company', name: full };
  if (rest.length < 2 || rest.length > 3 || !rest.every((t) => /^[A-Z][A-Z'.-]*$/.test(t))) return null;
  const tc = (t) => { const u = t.replace(/\./g, ''); return u.charAt(0) + u.slice(1).toLowerCase(); }; // "A." initial -> "A"
  const parts = rest.map(tc);
  // a part that is still not a name means the name cannot be split: none is written
  if (!NAME_PART.test(parts[0]) || !NAME_PART.test(parts[1]) || (parts[2] && !MIDDLE_NAME.test(parts[2]))) return null;
  return { kind: 'person', last_name: parts[0], first_name: parts[1], middle_name: parts[2] || null, suffix_name: suffix };
}
/**
 * Owner mailing address as a normalized_address (lexicon #238): one street line (LINE2..LINE4; several lines are not
 * one street address) split by the shared rules, with OWNER_CITY, OWNER_STATE and OWNER_ZIPCODE. A foreign country,
 * a PO box or a line the rules cannot parse is not written (counted in the stats). -> { fields, from } or null.
 */
export function mailingOf(i, stats = {}) {
  const lines = ['OWNER_ADDRESS_LINE2', 'OWNER_ADDRESS_LINE3', 'OWNER_ADDRESS_LINE4'].filter((k) => str(i[k]));
  const country = str(i.OWNER_COUNTRY);
  if (country && country !== 'UNITED STATES OF AMERICA') { bump(stats, 'mailing_address_not_written_NOT_US_STATE'); return null; }
  if (lines.length > 1) { bump(stats, 'mailing_address_not_written_SEVERAL_LINES'); return null; }
  const z = str(i.OWNER_ZIPCODE) || '';
  const fields = mailingNormalized({ street: lines.length ? str(i[lines[0]]) : null, city: str(i.OWNER_CITY), state: str(i.OWNER_STATE),
    zip: z, zip4: /^\d{9}$/.test(z) ? z.slice(5) : null }, stats);
  if (!fields) return null;
  const street = lines.map((k) => [i, k]);
  const from = { street_number: street, street_pre_directional_text: street, street_name: street, street_suffix_type: street,
    street_post_directional_text: street, unit_identifier: street, city_name: [[i, 'OWNER_CITY']], state_code: [[i, 'OWNER_STATE']],
    postal_code: [[i, 'OWNER_ZIPCODE']], plus_four_postal_code: [[i, 'OWNER_ZIPCODE']], country_code: str(i.OWNER_COUNTRY) ? [[i, 'OWNER_COUNTRY']] : [] };
  return { fields, from };
}

// ===================================== sales / deeds =====================================
/** LEGAL4 deed reference -> deed fields: INT<number> (instrument) or VOL<volume>/<page>. */
export function deedRef(legal4) {
  const s = str(legal4) || '';
  let m = s.match(/^INT(\d{6,})\b/i);
  if (m) return { instrument_number: m[1] };
  m = s.match(/^VOL(\d+)\/(\d+)\b/i);
  if (m) return { volume: m[1], page: m[2] };
  return null;
}
const SNAPSHOT = '2026-11-26'; // capture day of the DCAD rolls: a transfer date after it is a typo

// ===================================== condo without a unit =====================================
// A condo whose situs has no unit (decision of 22 Dec, as Clark #997 and Cobb #1009). DCAD's situs (STREET_NUM,
// FULL_STREET_NAME, BLDG_ID, UNIT_ID) is the account's postal address, and the City of Dallas address points carry no
// unit. When UNIT_ID is blank and the situs parses with no unit, the address is written without one and the
// ownership_estate_type (Condominium and the like, from SPTD A13) is held, as the lexicon's
// property_to_normalized_address rule ties it to a unit (counted: condo_estate_held_no_unit). property_type and usage
// stay as the SPTD code says; a property_type Unit or an ApartmentUnit/Loft form still needs its unit. The legal
// description's unit is never used. Changes `prop` before it is written; returns true when it held the estate.
const CONDO_ESTATES = new Set(['Condominium', 'Cooperative', 'Timeshare', 'NonWarrantableCondo']);
export function holdCondoEstateWithoutUnit(prop, seedAddr) {
  if (!CONDO_ESTATES.has(prop.ownership_estate_type) || !seedAddr || !seedAddr.unnormalized_address || seedAddr.unit_identifier) return false;
  if (unitRequired({ propertyType: prop.property_type, ownershipEstateType: null, structureForm: prop.structure_form, homesAtStreetAddress: 1 })) return false;
  const parsed = parseAddress(seedAddr.unnormalized_address, { city: seedAddr.city_name, state: seedAddr.state_code });
  if (parsed.status !== 'parsed' || parsed.fields.unit_identifier) return false;
  delete prop.ownership_estate_type;
  return true;
}

// ===================================== address repair =====================================
// The Seed's unnormalized site address split by the shared rules into a normalized_address (address_1) linked from
// property_has_address; the Seed is never rewritten. Option A (Mykyta, 18 Dec 2026): a LandParcel situs with a street
// but no house number keeps its address with street_number null (streetWithoutNumber). Any other address the rules
// cannot repair (and that the lexicon would reject) leaves no property_has_address link; its reason is in the stats.
export function repairSiteAddress(seedAddr, prop, stats, seedRequest = null) {
  if (!seedAddr || !seedAddr.unnormalized_address) { bump(stats, 'address_repair_reason_NO_ADDRESS_TEXT'); return null; }
  const hint = { city: seedAddr.city_name, state: seedAddr.state_code };
  let parsed = parseAddress(seedAddr.unnormalized_address, hint);
  if (parsed.status === 'reason' && parsed.reason === 'NO_HOUSE_NUMBER' && prop.property_type === 'LandParcel') {
    const fields = streetWithoutNumber(seedAddr.unnormalized_address, hint);
    if (fields) { parsed = { status: 'parsed', fields }; bump(stats, 'address_option_a_land_no_house_number'); }
  }
  if (parsed.status !== 'parsed') { bump(stats, `address_repair_reason_${parsed.reason}`); return null; }
  if (unitRequired({ propertyType: prop.property_type, ownershipEstateType: prop.ownership_estate_type, structureForm: prop.structure_form, homesAtStreetAddress: 1 })
    && !parsed.fields.unit_identifier) { bump(stats, 'address_repair_reason_UNIT_REQUIRED_NOT_FOUND'); return null; }
  const f = { ...parsed.fields };
  for (const k of ['city_name', 'state_code', 'postal_code']) {
    if (!f[k] && seedAddr[k] && !schemaProblem({ ...f, [k]: seedAddr[k] })) f[k] = seedAddr[k];
  }
  if (!f.plus_four_postal_code && seedAddr.plus_four_postal_code && !schemaProblem({ ...f, plus_four_postal_code: seedAddr.plus_four_postal_code })) f.plus_four_postal_code = seedAddr.plus_four_postal_code;
  const problem = schemaProblem(f);
  if (problem) { bump(stats, 'address_repair_reason_SCHEMA_PATTERN_FAIL'); return null; }
  bump(stats, 'address_repaired');
  return { source_http_request: seedRequest, ...f, country_code: 'US', county_name: 'Dallas', route_number: null };
}

// lexicon #238: block and lot (from a plain "BLK <b> LT <l>" LEGAL2, as on the Seed) moved from the address to the
// property's location, which the County group requires. DCAD gives no township, range or section.
export const locationRecord = (seedAddr, req) => ({ source_http_request: req, township: null, range: null, section: null,
  block: (seedAddr && seedAddr.block) || null, ...(seedAddr && seedAddr.lot ? { lot: seedAddr.lot } : {}) });

// ===================================== mapped work =====================================
// Where each field of an entity was read, for elephant-cli's map (`package --record-work`): { field: [[row, column], ...] },
// every source value a field is computed from. Only fields read from a capture are named here: constants, the Seed's
// address and null fields are never recorded. The values themselves are computed as before; this only records.

/** classify(): the SPTD code, division and building class, the dwelling's class and units, completion and improvement value. */
export function classifyFrom(ay, rd, cd) {
  const sc = [[ay, 'SPTD_CODE']];
  const com = str(ay.DIVISION_CD) === 'COM' ? [[ay, 'DIVISION_CD'], [ay, 'BLDG_CLASS_CD']] : [];
  const modular = rd.length ? [[rd[0], 'BLDG_CLASS_DESC']] : [];
  const units = (rd.length ? rd : cd).map((r) => [r, 'NUM_UNITS']);
  const duplex = str(ay.SPTD_CODE) === 'B12' && rd.length ? units : [];
  const pct = rd.length ? [[rd[0], 'PCT_COMPLETE']] : cd.length ? [[primaryBuilding(cd, ay.ACCOUNT_NUM), 'PCT_COMPLETE']] : [];
  return {
    property_type: [...sc, ...modular, ...duplex],
    property_usage_type: [...sc, ...com],
    structure_form: [...sc, [ay, 'DIVISION_CD'], ...com, ...modular, ...duplex],
    ownership_estate_type: sc,
    build_status: [...sc, ...pct, [ay, 'IMPR_VAL']],
    number_of_units: units,
    number_of_units_type: [...sc, ...units],
  };
}
/** taxRecord(): one ACCOUNT_APPRL_YEAR row (and the TRW levy rows of the anchor year). */
export function taxFrom(ay, assessedIsCapped = false, levyRows = []) {
  const v = (c) => [[ay, c]];
  return {
    tax_year: v('APPRAISAL_YR'),
    property_assessed_value_amount: assessedIsCapped && num(ay.HMSTD_CAP_VAL) != null ? v('HMSTD_CAP_VAL') : v('TOT_VAL'),
    property_market_value_amount: v('TOT_VAL'), property_building_amount: v('IMPR_VAL'), property_land_amount: v('LAND_VAL'),
    property_taxable_value_amount: v('COUNTY_TAXABLE_VAL'), city_taxable_value_amount: v('CITY_TAXABLE_VAL'),
    county_taxable_value_amount: v('COUNTY_TAXABLE_VAL'), school_taxable_value_amount: v('ISD_TAXABLE_VAL'),
    hospital_taxable_value_amount: v('HOSPITAL_TAXABLE_VAL'), college_taxable_value_amount: v('COLLEGE_TAXABLE_VAL'),
    special_district_taxable_value_amount: v('SPECIAL_DIST_TAXABLE_VAL'), agricultural_valuation_amount: v('AG_USE_VAL'),
    homestead_cap_loss_amount: [...v('TOT_VAL'), ...v('HMSTD_CAP_VAL')],
    yearly_tax_amount: levyRows.map((r) => [r, 'LEVY']),
  };
}
/** The TRW rows trwLevy() sums for one year. */
const levyRowsOf = (trw, year) => trw.filter((r) => str(r.YEAR) === String(year) && /^\d+$/.test(str(r.LEVY) || ''));

// ===================================== County group =====================================
/**
 * One account's County group from its raw rows.
 * cama: captures/cama.json { parcel_identifier, source: { rolls: { <roll>: { request, ... } } }, records: { <roll>: { <TABLE>: [rows] } } }
 * trw:  captures/tax-roll.json { records: { trw: [rows] } }
 * Returns { entities: [{name, obj}], relationships: [{type, name, from, to}], stats }; the Seed's entity "parcel" (written
 * by the split, never rewritten) is linked; the Seed's address is not (no class of the County group since lexicon #238).
 * map: ctx.map of elephant-cli (`package --record-work`): each filled field is recorded as mapped from the capture
 * values it was read from. Without it nothing is recorded; the entities are the same either way.
 */
export function buildGroup(cama, trwCap, pid, stats = {}, seedRequest = null, map = null) {
  const rolls = cama.records || {};
  const cur = rolls[ANCHOR_ROLL] || {};
  const T = (t) => cur[t] || [];
  if (T('ACCOUNT_INFO').length !== 1) throw new Error(`${pid}: ${T('ACCOUNT_INFO').length} ${ANCHOR_ROLL} ACCOUNT_INFO rows`);
  const info = T('ACCOUNT_INFO')[0];
  if (info.ACCOUNT_NUM !== pid) throw new Error(`ACCOUNT_INFO row is for ${info.ACCOUNT_NUM}, not ${pid}`);
  const ay = T('ACCOUNT_APPRL_YEAR')[0] || {};
  const rq = (roll) => {
    const p = cama.source && cama.source.rolls && cama.source.rolls[roll];
    if (!p) throw new Error(`${pid}: no provenance for roll ${roll}`);
    return p.request;
  };
  const req = rq(ANCHOR_ROLL);
  const base = { source_http_request: req };
  const entities = []; const relationships = []; const rc = {}; const ec = {};
  const record = recorder(map, { cama, 'tax-roll': trwCap });
  // from: { field: [[row, column], ...] }, where each field was read (recorded only when the run records work)
  const ent = (cls, obj, from = null) => {
    ec[cls] = (ec[cls] || 0) + 1; const name = `${cls}_${ec[cls]}`; entities.push({ name, obj });
    if (record && from) record(name, obj, from);
    return name;
  };
  const rel = (type, from, to) => { rc[type] = (rc[type] || 0) + 1; relationships.push({ type, name: `relationship_${type}_${rc[type]}`, from, to }); };

  const rdAll = T('RES_DETAIL'), cd = T('COM_DETAIL'), land = T('LAND');
  const dwelling = primaryDwelling(rdAll, pid);
  const rd = dwelling ? [dwelling] : [];
  if (rdAll.length > 1) bump(stats, 'dwellings_more_than_one');
  const sc = str(ay.SPTD_CODE);
  const seed = seedFiles(info, req);
  const seedReq = seedRequest || seed.request; // the input's source_http_request.json, else the one the split writes

  // property
  const cls = classify(ay, rd, cd, stats);
  const legal = [info.LEGAL1, info.LEGAL2, info.LEGAL3].map(str).filter(Boolean).join('; ') || null;
  const zoningRow = land.find((l) => { const z = str(l.ZONING); return z && z !== 'UNASSIGNED'; });
  const zoning = land.map((l) => str(l.ZONING)).find((z) => z && z !== 'UNASSIGNED') || null;
  let built = null, eff = null, living = null, totalArea = null;
  if (rd.length) {
    const d = rd[0];
    built = num(d.YR_BUILT); eff = num(d.EFF_YR_BUILT);
    const la = num(d.TOT_LIVING_AREA_SF);
    living = la >= 10 ? String(Math.round(la)) : null; // DCAD writes 1 sq ft on parking spaces and common areas
  } else if (cd.length) {
    const yrs = cd.map((r) => num(r.YEAR_BUILT)).filter((y) => y >= 1700 && y <= 2100);
    built = yrs.length ? Math.min(...yrs) : null;
    const ga = cd.reduce((s, r) => s + (num(r.GROSS_BLDG_AREA) || 0), 0);
    totalArea = ga >= 10 ? String(Math.round(ga)) : null; // DCAD writes 1 sq ft on special-use and fraternal buildings
  }
  const propObj = {
    ...base, parcel_identifier: pid, ...cls,
    property_legal_description_text: legal,
    ...(zoning ? { zoning } : {}),
    ...(built >= 1700 && built <= 2100 ? { property_structure_built_year: built } : {}),
    ...(eff >= 1700 && eff <= 2100 ? { property_effective_built_year: eff } : {}),
    ...(living ? { livable_floor_area: living } : {}),
    ...(totalArea ? { total_area: totalArea } : {}),
  };
  if (holdCondoEstateWithoutUnit(propObj, seed.address)) bump(stats, 'condo_estate_held_no_unit');
  const builtRows = rd.length ? [] : cd.filter((r) => { const y = num(r.YEAR_BUILT); return y >= 1700 && y <= 2100; });
  const prop = ent('property', propObj, {
    parcel_identifier: [[info, 'ACCOUNT_NUM']], ...classifyFrom(ay, rd, cd),
    property_legal_description_text: [[info, 'LEGAL1'], [info, 'LEGAL2'], [info, 'LEGAL3']],
    zoning: zoningRow ? [[zoningRow, 'ZONING']] : [],
    property_structure_built_year: rd.length ? [[rd[0], 'YR_BUILT']] : builtRows.map((r) => [r, 'YEAR_BUILT']),
    property_effective_built_year: rd.length ? [[rd[0], 'EFF_YR_BUILT']] : [],
    livable_floor_area: rd.length ? [[rd[0], 'TOT_LIVING_AREA_SF']] : [],
    total_area: rd.length ? [] : cd.map((r) => [r, 'GROSS_BLDG_AREA']),
  });
  rel('property_has_parcel', prop, 'parcel');
  // the repaired site address (normalized_address); an address the shared rules cannot repair, and that option A does
  // not cover, leaves no property_has_address link and keeps its reason in the stats. The Seed is unchanged.
  const site = repairSiteAddress(seed.address, propObj, stats, seedReq);
  if (site) rel('property_has_address', prop, ent('address', site));
  rel('property_has_location', prop, ent('location', locationRecord(seed.address, seedReq), { block: [[info, 'LEGAL2']], lot: [[info, 'LEGAL2']] }));

  // lot (land sections summed; area only when DCAD gives a unit)
  let sqft = 0, acres = 0, front = null, depth = null;
  for (const l of land) {
    const a = num(l.AREA_SIZE) || 0, uom = str(l.AREA_UOM_DESC);
    if (uom === 'SQUARE FEET') sqft += a; else if (uom === 'ACRE') acres += a;
    // dimensions only for a single land section (several sections have no single frontage/depth)
    if (land.length === 1 && num(l.FRONT_DIM) > 0) front = num(l.FRONT_DIM);
    if (land.length === 1 && num(l.DEPTH_DIM) > 0) depth = num(l.DEPTH_DIM);
  }
  // DCAD writes some lots as a fraction of one "SQUARE FEET" (.230): under 1 sq ft is no usable area, in either unit
  const usable = acres > 0 || sqft >= 0.5;
  const areaAcre = !usable ? null : acres > 0 ? Math.round((acres + sqft / 43560) * 1e6) / 1e6 : Math.round((sqft / 43560) * 1e6) / 1e6;
  const areaSqft = !usable ? null : acres > 0 ? Math.round(acres * 43560 + sqft) : Math.round(sqft);
  const fence = rd.length ? FENCE[str(rd[0].FENCE_TYP_DESC)] || null : null;
  const lot = pick({ lot_area_sqft: areaSqft, lot_size_acre: areaAcre, lot_type: areaAcre == null ? null : areaAcre > 0.25 ? 'GreaterThanOneQuarterAcre' : 'LessThanOrEqualToOneQuarterAcre',
    lot_width_feet: front, lot_length_feet: depth, fencing_type: fence });
  const areas = land.flatMap((l) => [[l, 'AREA_SIZE'], [l, 'AREA_UOM_DESC']]);
  if (areaAcre != null || front != null || depth != null) {
    rel('property_has_lot', prop, ent('lot', { ...base, ...nulls(LOT_NULLS), ...lot }, {
      lot_area_sqft: areas, lot_size_acre: areas, lot_type: areas,
      lot_width_feet: land.length === 1 ? [[land[0], 'FRONT_DIM']] : [], lot_length_feet: land.length === 1 ? [[land[0], 'DEPTH_DIM']] : [],
      fencing_type: rd.length ? [[rd[0], 'FENCE_TYP_DESC']] : [],
    }));
  }

  // structure and utility
  let structure = null, utility = null, structureFrom = null, utilityFrom = null;
  if (rd.length) {
    const d = rd[0]; const c = (k) => [[d, k]];
    structureFrom = { attachment_type: [[ay, 'SPTD_CODE']], exterior_wall_material_primary: c('EXT_WALL_DESC'),
      foundation_type: [...c('BASEMENT_DESC'), ...c('FOUNDATION_TYP_DESC')], foundation_material: c('FOUNDATION_TYP_DESC'),
      number_of_stories: c('NUM_STORIES_DESC'), primary_framing_material: c('CONSTR_FRAM_TYP_DESC'), roof_design_type: c('ROOF_TYP_DESC'),
      roof_material_type: c('ROOF_MAT_DESC'), roof_covering_material: c('ROOF_MAT_DESC'), roof_structure_material: c('ROOF_TYP_DESC'),
      number_of_buildings: rdAll.map((r) => [r, 'TAX_OBJ_ID']) };
    utilityFrom = { heating_system_type: c('HEATING_TYP_DESC'), cooling_system_type: c('AC_TYP_DESC') };
    structure = resStructure(rd[0], sc);
    if (rdAll.length > 1) structure.number_of_buildings = rdAll.length;
    utility = pick({ heating_system_type: RES_HEAT[str(rd[0].HEATING_TYP_DESC)] || null, cooling_system_type: RES_AC[str(rd[0].AC_TYP_DESC)] || null });
  } else if (cd.length && cd.some((r) => (num(r.GROSS_BLDG_AREA) || 0) > 0)) {
    structure = comStructure(cd, pid);
    const p = primaryBuilding(cd, pid); const c = (k) => [[p, k]];
    structureFrom = { foundation_type: [...c('BASEMENT_DESC'), ...c('FOUNDATION_TYP_DESC')], foundation_material: c('FOUNDATION_TYP_DESC'),
      number_of_buildings: cd.map((r) => [r, 'TAX_OBJ_ID']), number_of_stories: c('NUM_STORIES'), primary_framing_material: c('CONSTR_TYP_DESC') };
    utilityFrom = { heating_system_type: c('HEATING_TYP_DESC'), cooling_system_type: c('AC_TYP_DESC') };
    utility = pick({ heating_system_type: COM_HEAT[str(p.HEATING_TYP_DESC)] || null, cooling_system_type: COM_AC[str(p.AC_TYP_DESC)] || null });
  }
  if (structure && Object.keys(structure).length) rel('property_has_structure', prop, ent('structure', { ...base, ...nulls(STRUCTURE_NULLS), ...structure }, structureFrom));
  if (utility && Object.keys(utility).length) rel('property_has_utility', prop, ent('utility', { ...base, ...nulls(UTILITY_NULLS), ...utility }, utilityFrom));

  // layouts
  for (const l of layouts(rd, T('RES_ADDL'))) rel('property_has_layout', prop, ent('layout', { ...base, ...nulls(LAYOUT_NULLS), ...l }, LAYOUT_FROM.get(l)));

  // tax: certified rolls before the anchor year, then the anchor (current) roll with the Tax Office levy
  const anchorYear = num(ay.APPRAISAL_YR);
  const taxRows = []; const taxFroms = [];
  for (const roll of Object.keys(rolls).sort()) {
    const m = roll.match(/^(\d{4})_CERTIFIED$/);
    if (!m || Number(m[1]) >= anchorYear) continue;
    const r = (rolls[roll].ACCOUNT_APPRL_YEAR || [])[0];
    if (r && str(r.DIVISION_CD) !== 'BPP') { taxRows.push(taxRecord(r, Number(m[1]), rq(roll), pid)); taxFroms.push(taxFrom(r)); }
  }
  if (anchorYear) {
    const t = taxRecord(ay, anchorYear, req, pid, true);
    const trwRows = (trwCap && trwCap.records && trwCap.records.trw) || [];
    const levy = trwLevy(trwRows, anchorYear);
    if (levy != null && levyComplete(ay)) { t.yearly_tax_amount = levy; bump(stats, 'levy_written'); }
    else if (levy != null) bump(stats, 'levy_partial_not_written');
    taxRows.push(t); taxFroms.push(taxFrom(ay, true, record ? levyRowsOf(trwRows, anchorYear) : []));
  }
  taxRows.forEach((t, i) => rel('property_has_tax', prop, ent('tax', t, taxFroms[i])));

  // sales: the anchor roll's transfer (with its deed and buyer), then earlier distinct transfer dates of the other rolls
  const curDate = day(info.DEED_TXFR_DATE);
  const okDate = (d) => d && d >= '1800-01-01' && d <= SNAPSHOT;
  if (curDate && !okDate(curDate)) bump(stats, 'transfer_date_out_of_range');
  const owner = str(info.EXCLUDE_OWNER) !== 'Y' ? parseOwner(info.OWNER_NAME1) : null;
  const dref = deedRef(info.LEGAL4);
  // the anchor sale: dated, or undated but carrying a deed reference or the current owner
  let curSale = null;
  if (okDate(curDate) || dref || owner) {
    // DCAD leaves the transfer date blank on some accounts: the sale is written with a null date, never a guessed one
    curSale = ent('sales_history', { ...base, ownership_transfer_date: okDate(curDate) ? curDate : null }, { ownership_transfer_date: [[info, 'DEED_TXFR_DATE']] });
    rel('property_has_sales_history', prop, curSale);
    const legal4 = [[info, 'LEGAL4']];
    if (dref) rel('sales_history_has_deed', curSale, ent('deed', { ...base, ...dref }, { instrument_number: legal4, volume: legal4, page: legal4 }));
  }
  const priorSeen = new Set([okDate(curDate) ? curDate : null]);
  for (const roll of Object.keys(rolls).sort()) {
    if (roll === ANCHOR_ROLL) continue;
    const i2 = (rolls[roll].ACCOUNT_INFO || [])[0];
    const d = i2 && day(i2.DEED_TXFR_DATE);
    if (!okDate(d) || priorSeen.has(d) || str(i2.DIVISION_CD) === 'BPP') continue;
    priorSeen.add(d);
    rel('property_has_sales_history', prop, ent('sales_history', { source_http_request: rq(roll), ownership_transfer_date: d }, { ownership_transfer_date: [[i2, 'DEED_TXFR_DATE']] }));
    bump(stats, 'prior_transfer');
  }

  // owner of the anchor roll (OWNER_NAME1) on the anchor sale, with the owner mailing address
  if (str(info.EXCLUDE_OWNER) !== 'Y') {
    const o = owner;
    if (!o) bump(stats, str(info.OWNER_NAME1) ? 'owner_name_not_split' : 'owner_name_blank');
    else {
      const name1 = [[info, 'OWNER_NAME1']];
      const who = o.kind === 'company'
        ? ent('company', { ...base, name: o.name, sunbiz_document_number: null }, { name: name1 })
        : ent('person', { ...base, first_name: o.first_name, last_name: o.last_name, middle_name: o.middle_name, suffix_name: o.suffix_name,
          prefix_name: null, birth_date: null, us_citizenship_status: null, veteran_status: null },
        { first_name: name1, last_name: name1, middle_name: name1, suffix_name: name1 });
      rel(`sales_history_has_${o.kind}`, curSale, who);
      const mail = mailingOf(info, stats);
      if (mail) rel(`${o.kind}_has_mailing_address`, who, ent('mailing_address', { ...base, ...mail.fields }, mail.from));
    }
  } else bump(stats, 'owner_excluded');

  return { ...linkRequests({ entities, relationships }, seedReq), stats };
}

/**
 * map -> record(name, obj, from): calls map(capture, keys, { entity, field, class }) once per source value of each filled
 * field. The rows are found in the parsed captures by identity (a WeakMap built once per account); a blank source
 * value (not a source unit) is skipped. Null without map.
 */
export function recorder(map, caps) {
  if (typeof map !== 'function') return null;
  const origin = new WeakMap();
  const index = (capture, node, keys) => {
    origin.set(node, { capture, keys });
    for (const k of Object.keys(node)) {
      const v = node[k];
      if (v !== null && typeof v === 'object') index(capture, v, keys.concat(Array.isArray(node) ? Number(k) : k));
    }
  };
  for (const [capture, c] of Object.entries(caps)) if (c && typeof c === 'object') index(capture, c, []);
  return (name, obj, from) => {
    const cls = requestClassOf(name);
    for (const [field, pairs] of Object.entries(from)) {
      if (obj[field] == null) continue;
      for (const [row, key] of pairs) {
        const at = row && origin.get(row);
        const v = at && row[key];
        if (v == null || v === '' || typeof v === 'object') continue;
        map(at.capture, at.keys.concat(key), { entity: name, field, class: cls });
      }
    }
  };
}

// ===================================== source requests (lexicon #225) =====================================
// An entity's request is not one of its fields since lexicon #225: linkRequests() writes each distinct request once
// as source_http_request_<n> and links every entity to its request with <class>_has_source_http_request. The Seed's
// parcel is linked to the Seed's
// request, the input's source_http_request.json.
const REQUEST_CLASSES = new Set(['company', 'deed', 'geometry', 'layout', 'location', 'lot', 'normalized_address', 'parcel',
  'person', 'property', 'sales_history', 'structure', 'tax', 'utility']);
export function requestClassOf(name) {
  const base = name.replace(/(_\d+)+$/, '');
  // address_1, mailing_address_1: lexicon #238 replaced the address class with normalized_address
  const cls = /address/.test(base) ? 'normalized_address' : base.replace(/^(geometry|company|person)_.*$/, '$1');
  if (!REQUEST_CLASSES.has(cls)) throw new Error(`no source_http_request relationship for entity ${name}`);
  return cls;
}
// The Seed's address (unnormalized_address) is no class of the County group since lexicon #238: only its parcel is linked.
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
  for (const s of ['cama', 'tax-roll']) if (!listed.includes(s)) throw new Error(`captures.json lists no ${s}`);
  const cama = JSON.parse(await ctx.readCapture('cama'));
  const trw = JSON.parse(await ctx.readCapture('tax-roll'));
  for (const [n, c] of [['cama', cama], ['tax-roll', trw]]) if (c.parcel_identifier !== pid) throw new Error(`capture ${n} is for ${c.parcel_identifier}, not ${pid}`);
  const map = typeof ctx.map === 'function' ? ctx.map : null;
  const { entities, relationships, stats } = buildGroup(cama, trw, pid, {}, ctx.input.source_http_request || null, map);
  // `elephant-cli transform` stages no Seed: the handler writes the parcel entity the group links (the input's parcel.json,
  // unchanged), so every parcel_identifier in the group is the input's.
  await ctx.writeJson('parcel', ctx.input.parcel);
  for (const e of entities) await ctx.writeJson(e.name, e.obj);
  for (const r of relationships) await ctx.writeRelationship(r);
  if (ctx.logger && ctx.logger.info) ctx.logger.info(JSON.stringify({ parcel: pid, stats }));
}
