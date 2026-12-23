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
// Lexicon #238: the site and mailing addresses are normalized_address; section / township / range (roll 00001) are on
// the property's location (property_has_location); the Seed's address is not linked from the County group.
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

export const COUNTY = 'duval-fl';
export const ROLL = 'appraiser-roll';
export const SALES = 'appraiser-sales';
export const ANCHOR = 'seed-anchor';
export const GEOMETRY = 'registered-geometry';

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
  section: 2, township: 3, range: 4, confidential: 6, mail1: 7, mail2: 8, mailCity: 9, mailState: 10, mailZip: 11, use: 12,
  subdivision: 14, assessed: 22, building: 23, market: 24, schoolTaxable: 25, taxable: 26, countyTaxable: 26, landSqft: 29, acres: 30,
};
export const R4 = { number: 2, dir: 3, name: 4, type: 5, unit: 6, city: 7, zip: 8, bldg: 9 }; // 00004 site address (one per address; field 9 is the building it belongs to)
export const R5 = { bldg: 2, typeCode: 3, typeDesc: 4, yearBuilt: 8, effYear: 9, value: 11, heated: 12 }; // 00005 building
export const R12 = { useCode: 2, useDesc: 3, zoning: 4, value: 10 }; // 00012 land line
export const rollKey = (line) => { const i = line.indexOf('|'); const j = line.indexOf('|', i + 1); return i < 0 || j < 0 ? null : line.slice(i + 1, j).trim() || null; };
export const rollFields = (line) => line.split('|');
const records = (lines, type) => (lines || []).filter((l) => l.startsWith(`${type}|`)).map(rollFields);
// records() with each record's line index (`line`), for the mapped work
const recsAtRoll = (lines, type) => (lines || []).flatMap((l, line) => (l.startsWith(`${type}|`) ? [{ f: rollFields(l), line }] : []));

// Sales file (fixed width): 00003 = one recorded instrument; columns (0-based, end exclusive) as rebuild_county.py.
export const SALE = { parcel: [5, 17], seq: [17, 22], grantor: [22, 72], book: [72, 80], page: [80, 88], qualCode: [88, 90], vacant: [90, 91], instrument: [91, 93], reason: [93, 95], date: [95, 120], recorded: [120, 145], price: [145, null] };
export const saleField = (line, k) => line.slice(SALE[k][0], SALE[k][1] ?? undefined);
export const salesKey = (line) => line.slice(5, 17).trim() || null;
/**
 * The sales file's records. A few grantor names hold a line break, so their record is archived as two lines; the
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
/** The line indexes each saleRecords() record was joined from (one, or two for a grantor with a line break). */
export function saleLineIndexes(lines) {
  const out = [];
  (lines ?? []).forEach((l, i) => { if (/^\d{5}/.test(l) || !out.length) out.push([i]); else out[out.length - 1].push(i); });
  return out;
}
export const SALES_FILE_DATE = '2026-11-02'; // the sales file's own date: later sale dates are not real

// ===================================== Seed =====================================
const zip5 = (v) => { const m = str(v)?.match(/^(\d{5})/); return m && m[1] !== '00000' ? m[1] : null; };
/** The 2026 roll marks the parcel confidential (Florida public-records exemption): 00001 field 6 = Y. */
export const isConfidential = (roll2026) => str(records(roll2026, '00001')[0]?.[R1.confidential]) === 'Y';
/** The parcel's primary site address record (the first 00004), as parts. */
export function siteParts(roll) {
  const recs = records(roll, '00004'); // the roll lists the parcel's own (primary) address first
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
 * download, address = the primary 00004 site address with the section / township / range of 00001. Since lexicon
 * #225 the request is not a field of parcel/address: the split writes it as the input's source_http_request.json.
 *   desc = { parcel_identifier, request, roll_2026: [line] }
 */
export function seedFiles(desc) {
  const p1 = records(desc.roll_2026, '00001')[0] ?? [];
  const parts = siteParts(desc.roll_2026);
  const sec = str(p1[R1.section]), twp = str(p1[R1.township]), rng = str(p1[R1.range]);
  const twpM = twp?.match(/^(\d{1,2})([NS])$/);
  const address = {
    unnormalized_address: str(p1[R1.confidential]) === 'Y' ? null : siteLine(parts), // confidential parcel: no address text
    county_name: 'Duval', state_code: 'FL', country_code: 'US',
    ...(parts?.city && /^[A-Z\s\-']+$/.test(parts.city) ? { city_name: parts.city } : {}),
    ...(parts?.zip ? { postal_code: parts.zip } : {}),
    ...(twpM ? { township: `${twpM[1].padStart(2, '0')}${twpM[2]}` } : {}),
    ...(rng ? { range: rng } : {}),
    ...(sec && /^\d+$/.test(sec) && Number(sec) > 0 ? { section: String(Number(sec)) } : {}),
  };
  return { parcel: { parcel_identifier: desc.parcel_identifier }, address, request: desc.request };
}

// ===================================== classification (statewide DOR use classes) =====================================
// The DCPAO use code is the DOR code times 100 plus a local sub-code (0100, 0414, 4891 ...): its first two digits are
// the DOR code the statewide conversion classified. The maps below are the statewide conversion's (bulk/handler.js).
// Vacant land (DOR 00, 10, 40, 70) and residential common areas (DOR 09) are land parcels: lexicon #238 deprecated the
// property_type values VacantLand and ResidentialCommonElementsAreas (current: LandParcel / Building / Unit /
// ManufacturedHome), and its property_has_address rule lets only a LandParcel carry a street with no house number.
// Nothing is lost: vacancy stays in build_status (VacantLand) and the use in property_usage_type
// (ResidentialCommonElementsAreas for DOR 09).
const TYPE = {
  '00': 'LandParcel', '01': 'SingleFamily', '02': 'ManufacturedHousing', '03': 'MultiFamilyMoreThan10',
  '04': 'Condominium', '05': 'Cooperative', '06': 'Retirement', '07': 'MiscellaneousResidential',
  '08': 'MultiFamilyLessThan10', '09': 'LandParcel',
  '10': 'LandParcel', '40': 'LandParcel', '70': 'LandParcel',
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

// File budget for the building records (structure, utility, layout); every entity and relationship is one file. Since
// lexicon #225 every entity also has its <class>_has_source_http_request relationship, which this budget does not
// count, so the tiers stay the published ones: the largest sample parcels (about 177 buildings, about 1,600 files with
// the links) pack into a 390-450 KB block, well inside the 1 MiB limit.
// Transform runs elephant-cli build-7b80b9b, which has no 512-file cap; the limit that remains is the 1 MiB packed
// County block (about 1,900 small files). Buildings give way first (Building layouts only, then one structure);
// sales, deeds, tax and owners are never cut.
const OUTPUT_FILE_LIMIT = 1500;
// ===================================== buildings: structure, utility, layout =====================================
// Port of the Duval page handler (duval/scripts/structureMapping.js, utilityMapping.js, layoutMapping.js and the
// linking in data_extractor.js) onto the DCPAO certified roll. The page shows the same records the roll holds:
//   00005 building  -> the page's building section (type "0101 - SFR 1 STORY", year built)
//   00006 element   -> the Elements table: label (from the element code, BUILDING_ELEMENT_LABEL), code, detail text
//   00007 attribute -> the Attributes table: label (field 4, e.g. "Stories"), value (field 5)
//   00008 subarea   -> the Area table: type (field 4, e.g. "Base Area"), gross 5, effective 6, heated 7; the page's
//                      "Total" row is the sum of the rows
//   00009 condo     -> the condo unit block ("Beds" field 8, "Baths" field 9)
//   00011 feature   -> the Extra Features table: building 2, code 3, description 4, length 6, width 7, units 8, value 12
// Everything sits inside one closure so that its names cannot clash with the handler's.
const { structuresOf, utilitiesOf, layoutsOf, buildingGroup, BUILDING_LIMITS } = (() => {

const FEATURE_MAPPINGS = [
  {
    matchers: [/^POL/i, /^PLX/i, /POOL/i],
    layout: { spaceType: "Outdoor Pool", isExterior: true, isFinished: false },
    accessory: { type: "Pool" },
  },
  {
    matchers: [
      /^SPAC/i,
      /^SPAR/i,
      /^SPAB/i,
      /^JAC/i,
      /HOT\s*TUB/i,
      /JACUZZI/i,
      /\bSPA\b(?=.*(HOT|TUB|JACUZZI))/i,
    ],
    layout: { spaceType: "Hot Tub / Spa Area", isExterior: true, isFinished: false },
    accessory: { type: "Hot Tub" },
  },
  {
    matchers: [
      /^SCP/i,
      /^SCN/i,
      /^SC[A-Z]/i,
      /^FSP/i,
      /^FDS/i,
      /^UDS/i,
      /^USP/i,
      /SCREEN(?:ED)?\s*PORCH/i,
    ],
    layout: { spaceType: "Screened Porch", isExterior: true, isFinished: false },
  },
  {
    matchers: [/^FEP/i, /^ENCL?/i, /ENCLOSED PORCH/i],
    layout: { spaceType: "Enclosed Porch", isExterior: true, isFinished: false },
  },
  {
    matchers: [/^FOP/i, /^OP(?!P)/i, /OPEN\s+PORCH/i],
    layout: { spaceType: "Open Porch", isExterior: true, isFinished: false },
  },
  {
    matchers: [/^DCK/i, /^DC/i, /DECK/i],
    layout: { spaceType: "Deck", isExterior: true, isFinished: false },
  },
  {
    matchers: [/^PTO/i, /^PAT/i, /PATIO/i],
    layout: { spaceType: "Patio", isExterior: true, isFinished: false },
  },
  {
    matchers: [/^BAL/i, /^LOG/i, /BALCONY/i],
    layout: { spaceType: "Balcony", isExterior: true, isFinished: false },
  },
  {
    matchers: [/^CAB/i, /CABANA/i],
    layout: { spaceType: "Enclosed Cabana", isExterior: true, isFinished: false },
    accessory: { type: "Cabana" },
  },
  {
    matchers: [/^GZ/i, /GAZEBO/i],
    layout: { spaceType: "Gazebo", isExterior: true, isFinished: false },
    accessory: { type: "Gazebo" },
  },
  {
    matchers: [/^CP/i, /^CPP/i, /CARPORT/i],
    layout: { spaceType: "Detached Carport", isExterior: true, isFinished: false },
    accessory: { type: "Carport" },
  },
  {
    matchers: [/^FCP/i, /^FDC/i, /DET\s*CARPORT/i],
    layout: { spaceType: "Detached Carport", isExterior: true, isFinished: false },
    accessory: { type: "Carport" },
  },
  {
    matchers: [/^FGR/i, /^FDG/i, /GARAGE/i],
    layout: { spaceType: "Detached Garage", isExterior: true, isFinished: false },
    accessory: { type: "Garage" },
  },
  {
    matchers: [/^GR/i],
    layout: { spaceType: "Detached Garage", isExterior: true, isFinished: false },
    accessory: { type: "Garage" },
  },
  {
    matchers: [/^SH/i, /^TS/i, /^HS/i, /^ST(?!P|OOP)/i, /SHED/i], // a stoop (code STP..., description "Stoop") is not a shed
    layout: { spaceType: "Shed", isExterior: true, isFinished: false },
    accessory: { type: "Shed" },
  },
  {
    matchers: [/^GH/i, /GREENHOUSE/i],
    layout: { spaceType: "Greenhouse", isExterior: true, isFinished: true },
    accessory: { type: "Greenhouse" },
  },
  {
    matchers: [/^MZ/i, /LOFT/i],
    layout: { spaceType: "Storage Loft", isExterior: false, isFinished: true },
    accessory: { type: "Storage Loft" },
  },
  {
    matchers: [/^RB/i, /GAME ROOM/i],
    layout: { spaceType: "Game Room", isExterior: false, isFinished: true },
  },
  {
    matchers: [/^PV/i, /PAV(?:E|ING)/i],
    accessory: { type: "Paved Surface" },
  },
  {
    matchers: [/^FCL/i, /^FCB/i, /^FC/i, /^FW/i, /FENCE/i],
    accessory: { type: "Fence" },
  },
  {
    matchers: [/^WM/i, /WALL/i],
    accessory: { type: "Retaining Wall" },
  },
  {
    matchers: [/^LP/i, /LIGHT\s*POLE/i],
    accessory: { type: "Light Pole" },
    utilitySmartFeature: "Exterior Lighting",
  },
  {
    matchers: [/^FP/i, /FIREPLACE/i],
    utilitySmartFeature: "Fireplace",
  },
  {
    matchers: [/^EL/i, /ELEVATOR/i],
    utilitySmartFeature: "Elevator",
  },
  {
    matchers: [/^ES\d/i, /ESCALATOR/i],
    utilitySmartFeature: "Escalator",
  },
  {
    matchers: [/^FE(?!NC)/i, /FREIGHT\s+ELEV/i],
    utilitySmartFeature: "Freight Elevator",
  },
  {
    matchers: [/^SDS/i, /^SWS/i, /SPRINKLER/i],
    utilitySmartFeature: "Fire Sprinkler System",
  },
  {
    matchers: [/^SN/i, /SAUNA/i],
    utilitySmartFeature: "Sauna",
  },
  {
    matchers: [/^SV/i, /^VAL/i, /SOUND/i, /AUDIO/i],
    utilitySmartFeature: "Sound System",
  },
  {
    matchers: [/^SOL/i, /SOLAR/i],
    utilityAdjustments: { solarPanelPresent: true },
  },
];

const CODE_MATCHER_CACHE = new Map();

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function createCodeMatcher(code) {
  if (code == null) return null;
  const normalized = String(code).trim().toUpperCase();
  if (!normalized) return null;
  if (!CODE_MATCHER_CACHE.has(normalized)) {
    CODE_MATCHER_CACHE.set(
      normalized,
      new RegExp(`^${escapeRegex(normalized)}$`, "i"),
    );
  }
  return CODE_MATCHER_CACHE.get(normalized);
}

function pushExactCodeMapping(codes, descriptor = {}) {
  if (!Array.isArray(codes) || codes.length === 0) return;
  const matchers = codes
    .map(createCodeMatcher)
    .filter((regex) => regex instanceof RegExp);
  if (matchers.length === 0) return;

  const mapping = { matchers };
  if (descriptor.layout && descriptor.layout.spaceType) {
    const { spaceType, isExterior = false, isFinished = false } =
      descriptor.layout;
    mapping.layout = {
      spaceType,
      isExterior,
      isFinished,
    };
  }
  if (descriptor.accessory && descriptor.accessory.type) {
    mapping.accessory = {
      type: descriptor.accessory.type,
    };
  }
  if (descriptor.utilitySmartFeature) {
    mapping.utilitySmartFeature = descriptor.utilitySmartFeature;
  }
  if (descriptor.utilityAdjustments) {
    mapping.utilityAdjustments = Object.assign(
      {},
      descriptor.utilityAdjustments,
    );
  }
  if (descriptor.structureAdjustments) {
    mapping.structureAdjustments = Object.assign(
      {},
      descriptor.structureAdjustments,
    );
  }

  FEATURE_MAPPINGS.push(mapping);
}

pushExactCodeMapping(["ADD", "ADT", "APT", "AD", "ADP", "ADX"], {
  layout: { spaceType: "Living Area", isFinished: true },
});

pushExactCodeMapping(["AOF", "FOF", "GOF", "LOF", "MOF"], {
  layout: { spaceType: "Office Room", isFinished: true },
});

const BUSINESS_AREA_CODES = [
  "BUA",
  "BUB",
  "BUC",
  "BUD",
  "BUE",
  "BUF",
  "BUG",
  "BUH",
  "BUI",
  "BUJ",
  "BUK",
  "BUL",
  "BUM",
  "BUN",
  "BUO",
  "BUP",
  "BUQ",
  "BUR",
  "BUS",
  "BUT",
  "BUU",
];

pushExactCodeMapping(BUSINESS_AREA_CODES, {
  layout: { spaceType: "Common Room", isFinished: true },
});

pushExactCodeMapping(["BRA", "BRG", "BRS"], {
  layout: { spaceType: "Bar Area", isFinished: true },
});

pushExactCodeMapping(["BA", "BAL", "BP"], {
  layout: { spaceType: "Balcony", isExterior: true, isFinished: false },
});

pushExactCodeMapping(["BAS"], {
  layout: { spaceType: "First Floor", isFinished: true },
});

pushExactCodeMapping(["BSM", "SFB", "UBM"], {
  layout: { spaceType: "Basement", isFinished: false },
});

pushExactCodeMapping(["FBM"], {
  layout: { spaceType: "Basement", isFinished: true },
});

pushExactCodeMapping(["BRCK"], {
  structureAdjustments: { exterior_wall_material_primary: "Brick" },
});

pushExactCodeMapping(["FAT", "FHS"], {
  layout: { spaceType: "Attic", isFinished: true },
});

pushExactCodeMapping(["FST"], {
  layout: { spaceType: "Storage Room", isFinished: true },
});

pushExactCodeMapping(["SC"], {
  layout: { spaceType: "Storage Room", isFinished: true },
});

pushExactCodeMapping(["UST"], {
  layout: { spaceType: "Storage Room", isFinished: false },
});

pushExactCodeMapping(["ST"], {
  layout: { spaceType: "Storage Room", isFinished: false },
});

pushExactCodeMapping(["FDU"], {
  layout: {
    spaceType: "Detached Utility Closet",
    isExterior: true,
    isFinished: true,
  },
});

pushExactCodeMapping(["UDU"], {
  layout: {
    spaceType: "Detached Utility Closet",
    isExterior: true,
    isFinished: false,
  },
});

const FINISHED_UPPER_STORY_CODES = Array.from({ length: 20 }, (_, index) =>
  `FU${String.fromCharCode(65 + index)}`,
);

FINISHED_UPPER_STORY_CODES.forEach((code, idx) => {
  const floorNumber = idx + 2;
  const spaceType =
    floorNumber === 2
      ? "Second Floor"
      : floorNumber === 3
        ? "Third Floor"
        : floorNumber === 4
          ? "Fourth Floor"
          : "Floor";
  pushExactCodeMapping([code], {
    layout: { spaceType, isFinished: true },
  });
});

pushExactCodeMapping(["UUS"], {
  layout: { spaceType: "Floor", isFinished: false },
});

pushExactCodeMapping(["KTA", "KTG"], {
  layout: { spaceType: "Kitchen", isFinished: true },
});

pushExactCodeMapping(["LBA", "LBG"], {
  layout: { spaceType: "Lobby / Entry Hall", isFinished: true },
});

pushExactCodeMapping(["RSA", "RSG"], {
  layout: { spaceType: "Dining Room", isFinished: true },
});

pushExactCodeMapping(["SDA"], {
  layout: { spaceType: "Common Room", isFinished: true },
});

pushExactCodeMapping(["SPA"], {
  layout: { spaceType: "Plant Floor", isFinished: true },
});

pushExactCodeMapping(["MEZ", "LF", "MZSC6", "MZWC6", "MZWR7"], {
  layout: { spaceType: "Storage Loft", isFinished: true },
});

pushExactCodeMapping(
  ["CAN", "CDN", "CDCC2", "CDMC2", "CDMR2", "CDWC2", "CDWR2"],
  {
    layout: { spaceType: "Porch", isExterior: true, isFinished: false },
  },
);

pushExactCodeMapping(["CLP", "ULP"], {
  layout: { spaceType: "Patio", isExterior: true, isFinished: false },
});

pushExactCodeMapping(["CVPC2", "CVPR2", "OPP"], {
  layout: { spaceType: "Patio", isExterior: true, isFinished: false },
});

pushExactCodeMapping(["STP"], {
  layout: { spaceType: "Stoop", isExterior: true, isFinished: false },
});

pushExactCodeMapping(["ASP", "SLB", "SL", "MHPC3", "MHPR5"], {
  accessory: { type: "Paved Surface" },
});

pushExactCodeMapping(
  ["UCP", "UDC", "CP", "CPP", "CPAC2", "CPAR2", "CPMC2", "CPMR2", "CPWC2", "CPWR2"],
  {
    layout: {
      spaceType: "Detached Carport",
      isExterior: true,
      isFinished: false,
    },
    accessory: { type: "Carport" },
  },
);

pushExactCodeMapping(["UDG", "UGR"], {
  layout: {
    spaceType: "Detached Garage",
    isExterior: true,
    isFinished: false,
  },
  accessory: { type: "Garage" },
});

pushExactCodeMapping(["UCB"], {
  layout: {
    spaceType: "Enclosed Cabana",
    isExterior: true,
    isFinished: false,
  },
  accessory: { type: "Cabana" },
});

pushExactCodeMapping(["UEP"], {
  layout: { spaceType: "Enclosed Porch", isExterior: true, isFinished: false },
});

pushExactCodeMapping(["UOP"], {
  layout: { spaceType: "Open Porch", isExterior: true, isFinished: false },
});

pushExactCodeMapping(["EP", "GP", "GPP", "GPX"], {
  layout: { spaceType: "Enclosed Porch", isExterior: true, isFinished: false },
});

pushExactCodeMapping(["SO", "SFRC2", "SFRR2"], {
  layout: { spaceType: "Sunroom", isFinished: true },
});

pushExactCodeMapping(
  ["SCNA", "SCNF", "SCNG", "SEFP", "SCNC5", "SCNR3"],
  {
    layout: {
      spaceType: "Screen Enclosure (Custom)",
      isExterior: true,
      isFinished: false,
    },
  },
);

pushExactCodeMapping(["SP", "SPP", "SPX", "SCPC2", "SCPR2"], {
  layout: { spaceType: "Screened Porch", isExterior: true, isFinished: false },
});

pushExactCodeMapping(
  ["BCWC5", "BCWR6"],
  {
    accessory: { type: "Boat Cover" },
  },
);

pushExactCodeMapping(
  ["BS", "BSP", "BSPP", "BSS", "BSVC5", "BSVR6"],
  {
    accessory: { type: "Boat Slip" },
  },
);

pushExactCodeMapping(
  [
    "BHAC1",
    "BHCC1",
    "BHPC1",
    "BHPR6",
    "BHSC1",
    "BHWC1",
    "BHWR6",
  ],
  {
    accessory: { type: "Bulkhead" },
  },
);

pushExactCodeMapping(["BVMC6"], {
  layout: { spaceType: "Safe Room / Panic Room", isFinished: true },
});

pushExactCodeMapping(["BVRC6"], {
  layout: { spaceType: "Storage Room", isFinished: true },
});

pushExactCodeMapping(
  [
    "CRCC2",
    "CRCR2",
    "CSDC2",
    "CSDR2",
    "CSSR2",
    "DACC2",
    "DACR2",
    "HSDC2",
    "HSDR2",
    "HSSC2",
    "HSSR2",
    "STCC2",
    "STCR2",
    "STDC2",
    "STDR2",
    "STSC2",
    "STSR2",
  ],
  {
    accessory: { type: "Barn" },
  },
);

pushExactCodeMapping(
  [
    "DHCC5",
    "DHCR6",
    "DHWC5",
    "DHWR6",
    "DLWC5",
    "DLWR6",
    "DMCC5",
    "DMCR6",
    "DMWC5",
    "DMWR6",
    "DK",
    "RWDC1",
  ],
  {
    accessory: { type: "Dock" },
  },
);

pushExactCodeMapping(["PHCR2", "PHDR2"], {
  accessory: { type: "Poultry House" },
});

pushExactCodeMapping(["DKWC2", "DKWR2"], {
  layout: { spaceType: "Deck", isExterior: true, isFinished: false },
});

pushExactCodeMapping(
  ["ESDC2", "ESDR2", "ESSC2", "ESSR2", "ESMR2"],
  {
    accessory: { type: "Shed" },
  },
);

pushExactCodeMapping(["FVYC1"], {
  accessory: { type: "Fence" },
});

pushExactCodeMapping(
  ["GBCC2", "GBCR2", "GBDC2", "GBDR2", "GBSR2"],
  {
    accessory: { type: "Barn" },
  },
);

pushExactCodeMapping(["GLSC1", "GLSR5"], {
  accessory: { type: "Guardrail" },
});

pushExactCodeMapping(["GOFC5", "GOMC5"], {
  accessory: { type: "Golf Course" },
});

pushExactCodeMapping(
  ["GRBC2", "GRBR2", "GRCC2", "GRCR2", "GRMC2", "GRMR2", "GRWC2", "GRWR2"],
  {
    accessory: { type: "Garage" },
  },
);

pushExactCodeMapping(["LITC1", "LITR5"], {
  accessory: { type: "Exterior Lighting" },
  utilitySmartFeature: "Exterior Lighting",
});

pushExactCodeMapping(["RBCC5", "RBCR2"], {
  accessory: { type: "Sports Court" },
});

pushExactCodeMapping(["RELC6", "RELR7"], {
  utilitySmartFeature: "Elevator",
});

pushExactCodeMapping(
  ["ESAC6", "ESAR7", "ESCC6", "ESCR7", "ESHC6", "ESHR7", "ESRC6", "ESRR7"],
  {
    utilitySmartFeature: "Elevator",
  },
);

pushExactCodeMapping(["RRSC1", "RRSR5"], {
  accessory: { type: "Railroad Spur" },
});

pushExactCodeMapping(["SIMR5"], {
  accessory: { type: "Site Improvement" },
});

pushExactCodeMapping(["SNAC5", "SNAR7"], {
  utilitySmartFeature: "Sauna",
});

pushExactCodeMapping(["SPAC5", "SPAR3"], {
  layout: { spaceType: "Hot Tub / Spa Area", isExterior: true, isFinished: false },
  accessory: { type: "Hot Tub" },
});

pushExactCodeMapping(
  ["TCAC5", "TCAR5", "TCCC5", "TCCR5", "TCLC5", "TCLR5"],
  {
    accessory: { type: "Tennis Court" },
  },
);

pushExactCodeMapping(
  ["TSCC2", "TSCR2", "TSDR2", "TSSC2", "TSSR2"],
  {
    accessory: { type: "Shed" },
  },
);

pushExactCodeMapping(
  ["UTCC2", "UTCR2", "UTDC2", "UTDR2", "UTSC2", "UTSR2"],
  {
    accessory: { type: "Utility Building" },
  },
);

// ---------- roll records ----------
const recs = (lines, type) => (lines || []).filter((l) => typeof l === 'string' && l.startsWith(`${type}|`)).map((l) => l.split('|'));
// recs() with each record's line index in the roll (`line`), for the mapped work
const recsAt = (lines, type) => (lines || []).flatMap((l, line) => (typeof l === 'string' && l.startsWith(`${type}|`) ? [{ f: l.split('|'), line }] : []));
const txt = (v) => (v == null ? '' : String(v).trim());
// The page's parseNumber: keep digits, dot and minus.
function parseNumber(v) {
  if (v == null) return null;
  const s = String(v).replace(/[^0-9.\-]/g, '');
  if (!s) return null;
  const n = Number(s);
  return Number.isNaN(n) ? null : n;
}

// Element code (00006 field 3) -> the page's Elements label. The page handler reads the label, so only these matter.
// FR is the commercial frame class ("3 C-Masonry", "4 D-Wood Frame", "5 S-Steel", "1 A-Fireproof St"); its page label
// "Comm Frame" is taken from structureMapping.js (no page capture with a frame row was available to compare).
// FG (heat/AC zoning), CW (ceiling/wall finish) and QA (quality) carry no rule in the page handler.
const BUILDING_ELEMENT_LABEL = {
  EW: 'Exterior Wall', RS: 'Roof Struct', RC: 'Roofing Cover', IW: 'Interior Wall', IF: 'Int Flooring',
  HF: 'Heating Fuel', HT: 'Heating Type', AC: 'Air Cond', FR: 'Comm Frame',
};

/** The parcel's buildings in building-number order, each with its page tables. */
function parseBuildings(lines) {
  const byNo = new Map();
  // `line`: the record's line index in the roll (mapped work only)
  for (const { f, line } of recsAt(lines, '00005')) {
    const no = Number(txt(f[2]));
    if (!Number.isFinite(no)) continue;
    byNo.set(no, { number: no, typeCode: txt(f[3]), typeDesc: txt(f[4]), yearBuilt: txt(f[8]), elements: [], attributes: [], areas: [], line });
  }
  const at = (f) => byNo.get(Number(txt(f[2])));
  for (const { f, line } of recsAt(lines, '00006')) {
    const b = at(f); if (!b) continue;
    b.elements.push({ element: BUILDING_ELEMENT_LABEL[txt(f[3])] ?? txt(f[3]), code: txt(f[4]), detail: txt(f[5]), line });
  }
  for (const { f, line } of recsAt(lines, '00007')) {
    const b = at(f); if (!b) continue;
    b.attributes.push({ code: txt(f[3]), label: txt(f[4]), value: parseNumber(f[5]), line });
  }
  for (const { f, line } of recsAt(lines, '00008')) {
    const b = at(f); if (!b) continue;
    b.areas.push({ code: txt(f[3]), type: txt(f[4]), gross: parseNumber(f[5]), effective: parseNumber(f[6]), heated: parseNumber(f[7]), line });
  }
  return [...byNo.values()].sort((a, b) => a.number - b.number);
}

/** The Extra Features table (00011), in roll order. */
function parseExtraFeatures(lines) {
  return recsAt(lines, '00011').map(({ f, line }) => {
    const bn = parseNumber(f[2]);
    return {
      code: txt(f[3]), description: txt(f[4]),
      buildingNumber: Number.isFinite(bn) && bn > 0 ? bn : null,
      length: parseNumber(f[6]), width: parseNumber(f[7]), totalUnits: parseNumber(f[8]),
      value: txt(f[12]) || null, line,
    };
  });
}

/** The condo unit block (00009): the page's "Beds" / "Baths" rows outside the building attributes. */
function parseCondo(lines) {
  const r = recsAt(lines, '00009')[0];
  if (!r) return { beds: null, baths: null };
  const { f, line } = r;
  return { beds: txt(f[8]) === '' ? null : parseNumber(f[8]), baths: txt(f[9]) === '' ? null : parseNumber(f[9]), line };
}

// data_extractor.filterExtraFeaturesByBuilding: features of that building, plus those with no building.
function featuresOfBuilding(features, buildingNumber) {
  if (buildingNumber == null) return features;
  return features.filter((ft) => ft.buildingNumber == null || ft.buildingNumber === buildingNumber);
}

const FEATURE_CLASSIFICATIONS = new Map();
function classifyExtraFeature(feature) {
  if (!feature) return null;
  const code = feature.code ? String(feature.code).trim().toUpperCase() : '';
  const description = feature.description ? String(feature.description).trim().toUpperCase() : '';
  const key = `${code}\n${description}`;
  if (FEATURE_CLASSIFICATIONS.has(key)) return FEATURE_CLASSIFICATIONS.get(key);
  const layoutMatches = []; const smart = new Set(); const utilityAdjustments = {}; const structureAdjustments = {};
  let accessory = false;
  for (const mapping of FEATURE_MAPPINGS) {
    if (!mapping.matchers.some((re) => (code && re.test(code)) || (description && re.test(description)))) continue;
    if (mapping.layout) layoutMatches.push({ spaceType: mapping.layout.spaceType, isExterior: mapping.layout.isExterior ?? false, isFinished: mapping.layout.isFinished ?? false });
    if (mapping.accessory) accessory = true;
    if (mapping.utilitySmartFeature) smart.add(mapping.utilitySmartFeature);
    if (mapping.utilityAdjustments) Object.assign(utilityAdjustments, mapping.utilityAdjustments);
    if (mapping.structureAdjustments) Object.assign(structureAdjustments, mapping.structureAdjustments);
  }
  // Deviation: several mappings often name the same space for one feature (SCPR2 "Scr Porch" matches /^SC[A-Z]/ and
  // the exact SCPR2 code, both "Screened Porch"); the page wrote one layout per match, i.e. two porches. One per type.
  const layout = [];
  for (const m of layoutMatches) if (!layout.some((x) => x.spaceType === m.spaceType)) layout.push(m);
  const out = (!layout.length && !accessory && !smart.size && !Object.keys(utilityAdjustments).length && !Object.keys(structureAdjustments).length)
    ? null : { layout, utilitySmartFeatures: [...smart], utilityAdjustments, structureAdjustments };
  FEATURE_CLASSIFICATIONS.set(key, out);
  return out;
}

// ---------- data_extractor's fuzzy extra-feature fill (applyExtraFeaturesTo{Structure,Utility}) ----------
// Kept because the page handler did it. It is loose: "Shed wood" fills roof_design_type Shed and roof_material_type
// Wood, "Firep Gas" fills heating_system_type Gas. Set APPLY_FUZZY_EXTRA_FEATURES = false to drop it.
const APPLY_FUZZY_EXTRA_FEATURES = false;
const normFeature = (v) => (v ? String(v).trim().toLowerCase().replace(/’/g, "'").replace(/\s+/g, ' ').replace(/[_-]+/g, ' ') : '');
const enumMap = (values) => { const m = new Map(); for (const v of values) { const k = normFeature(v); if (!m.has(k)) m.set(k, v); } return m; };
function findEnumMatch(map, raw) {
  const input = normFeature(raw);
  if (!input) return null;
  if (map.has(input)) return map.get(input);
  for (const [k, canonical] of map.entries()) {
    if (input.length >= 3 && (k.includes(input) || input.includes(k))) return canonical;
  }
  return null;
}
const FUZZY_STRUCTURE = {
  roof_design_type: enumMap(['Gable', 'Hip', 'Flat', 'Mansard', 'Gambrel', 'Shed', 'Saltbox', 'Butterfly', 'Bonnet', 'Clerestory', 'Dome', 'Barrel', 'Combination']),
  roof_material_type: enumMap(['Manufactured', 'EngineeredWood', 'Terazzo', 'Brick', 'Wood', 'CinderBlock', 'Concrete', 'Shingle', 'Composition', 'Linoleum', 'Stone', 'CeramicTile', 'Block', 'WoodSiding', 'ImpactGlass', 'Carpet', 'Marble', 'Vinyl', 'Tile', 'PouredConcrete', 'Metal', 'Glass', 'Laminate']),
  exterior_wall_material_primary: enumMap(['Brick', 'Natural Stone', 'Manufactured Stone', 'Stucco', 'Vinyl Siding', 'Wood Siding', 'Fiber Cement Siding', 'Metal Siding', 'Concrete Block', 'EIFS', 'Log', 'Adobe', 'Precast Concrete', 'Curtain Wall']),
  flooring_material_primary: enumMap(['Solid Hardwood', 'Engineered Hardwood', 'Laminate', 'Luxury Vinyl Plank', 'Sheet Vinyl', 'Ceramic Tile', 'Porcelain Tile', 'Natural Stone Tile', 'Carpet', 'Area Rugs', 'Polished Concrete', 'Bamboo', 'Cork', 'Linoleum', 'Terrazzo', 'Epoxy Coating']),
  attachment_type: enumMap(['Attached', 'SemiDetached', 'Detached']),
};
const FUZZY_UTILITY = {
  cooling_system_type: enumMap(['CeilingFans', 'Electric', 'Ductless', 'Hybrid', 'CentralAir', 'WindowAirConditioner', 'WholeHouseFan', 'CeilingFan', 'GeothermalCooling', 'Zoned']),
  heating_system_type: enumMap(['ElectricFurnace', 'Electric', 'GasFurnace', 'Ductless', 'Radiant', 'Solar', 'HeatPump', 'Central', 'Baseboard', 'Gas']),
  heating_fuel_type: enumMap(['Electric', 'NaturalGas', 'Propane', 'Oil', 'Kerosene', 'WoodPellet', 'Wood', 'Geothermal', 'Solar', 'DistrictSteam', 'Other']),
  water_source_type: enumMap(['Well', 'Aquifer', 'Public']),
  sewer_type: enumMap(['Sanitary', 'Public', 'Combined', 'Septic']),
};
// The page's feature object exposes name (description || code), detail (code || description), code, description, value.
const featureCandidates = (ft) => [ft.description || ft.code, ft.code || ft.description, ft.code, ft.description, ft.value].filter(Boolean);
const SECONDARY_WALL = { Brick: 'Brick Accent', 'Natural Stone': 'Stone Accent', 'Manufactured Stone': 'Stone Accent', Stucco: 'Stucco Accent', 'Vinyl Siding': 'Vinyl Accent', 'Wood Siding': 'Wood Trim', 'Fiber Cement Siding': 'Wood Trim', 'Metal Siding': 'Metal Trim', 'Concrete Block': 'Decorative Block', EIFS: 'Stucco Accent' };

function fuzzyStructure(features, s) {
  for (const ft of features) {
    for (const value of featureCandidates(ft)) {
      if (normFeature(value).length < 3) continue;
      const roof = findEnumMatch(FUZZY_STRUCTURE.roof_design_type, value);
      if (roof && !s.roof_design_type) s.roof_design_type = roof;
      const rm = findEnumMatch(FUZZY_STRUCTURE.roof_material_type, value);
      if (rm && !s.roof_material_type) s.roof_material_type = rm;
      const wall = findEnumMatch(FUZZY_STRUCTURE.exterior_wall_material_primary, value);
      if (wall) {
        if (!s.exterior_wall_material_primary) s.exterior_wall_material_primary = wall;
        else if (s.exterior_wall_material_primary !== wall && !s.exterior_wall_material_secondary) s.exterior_wall_material_secondary = SECONDARY_WALL[wall] ?? null;
      }
      // Deviation: the page filled flooring from the long list (Sheet Vinyl, Terrazzo ...) that its own element rule
      // drops; the fill is kept to the element rule's list so that one field has one vocabulary.
      const fl = findEnumMatch(FUZZY_STRUCTURE.flooring_material_primary, value);
      if (fl && !s.flooring_material_primary && STRUCTURE_ENUMS.flooringMaterial.has(fl)) s.flooring_material_primary = fl;
      const att = findEnumMatch(FUZZY_STRUCTURE.attachment_type, value);
      if (att && !s.attachment_type) s.attachment_type = att;
    }
  }
}
function fuzzyUtility(features, u) {
  for (const ft of features) {
    for (const value of featureCandidates(ft)) {
      if (normFeature(value).length < 3) continue;
      for (const [field, map] of Object.entries(FUZZY_UTILITY)) {
        if (u[field] != null && u[field] !== '') continue;
        const m = findEnumMatch(map, value);
        if (m) u[field] = m;
      }
    }
  }
}

// ---------- structure (structureMapping.js) ----------
const STRUCTURE_ENUMS = {
  exteriorWallMaterial: new Set(['Brick', 'Natural Stone', 'Manufactured Stone', 'Stucco', 'Vinyl Siding', 'Wood Siding', 'Fiber Cement Siding', 'Metal Siding', 'Concrete Block', 'EIFS', 'Log', 'Adobe', 'Precast Concrete', 'Curtain Wall']),
  exteriorWallMaterialSecondary: new Set(['Brick Accent', 'Stone Accent', 'Wood Trim', 'Metal Trim', 'Stucco Accent', 'Vinyl Accent', 'Decorative Block']),
  roofDesignType: new Set(['Gable', 'Hip', 'Flat', 'Mansard', 'Gambrel', 'Shed', 'Saltbox', 'Butterfly', 'Bonnet', 'Clerestory', 'Dome', 'Barrel', 'Combination']),
  roofCoveringMaterial: new Set(['3-Tab Asphalt Shingle', 'Architectural Asphalt Shingle', 'Metal Standing Seam', 'Metal Corrugated', 'Clay Tile', 'Concrete Tile', 'Natural Slate', 'Synthetic Slate', 'Wood Shake', 'Wood Shingle', 'TPO Membrane', 'EPDM Membrane', 'Modified Bitumen', 'Built-Up Roof', 'Green Roof System', 'Solar Integrated Tiles']),
  roofStructureMaterial: new Set(['Wood Truss', 'Wood Rafter', 'Steel Truss', 'Concrete Beam', 'Engineered Lumber']),
  roofMaterialType: new Set(['Manufactured', 'EngineeredWood', 'Terazzo', 'Brick', 'Wood', 'CinderBlock', 'Concrete', 'Shingle', 'Composition', 'Linoleum', 'Stone', 'CeramicTile', 'Block', 'WoodSiding', 'ImpactGlass', 'Carpet', 'Marble', 'Vinyl', 'Tile', 'PouredConcrete', 'Metal', 'Glass', 'Laminate']),
  interiorWallSurface: new Set(['Drywall', 'Plaster', 'Wood Paneling', 'Exposed Brick', 'Exposed Block', 'Wainscoting', 'Shiplap', 'Board and Batten', 'Tile', 'Stone Veneer', 'Metal Panels', 'Glass Panels', 'Concrete']),
  interiorWallSurfaceSecondary: new Set(['Wainscoting', 'Chair Rail', 'Crown Molding', 'Baseboards', 'Wood Trim', 'Stone Accent', 'Tile Accent', 'Metal Accent', 'Glass Insert', 'Decorative Panels', 'Feature Wall Material']),
  flooringMaterial: new Set(['Solid Hardwood', 'Engineered Hardwood', 'Laminate', 'Luxury Vinyl Plank', 'Ceramic Tile', 'Carpet', 'Area Rugs', 'Transition Strips']),
  primaryFramingMaterial: new Set(['Wood Frame', 'Steel Frame', 'Concrete Block', 'Poured Concrete', 'Masonry', 'Engineered Lumber', 'Post and Beam', 'Log Construction']),
  attachmentType: new Set(['Attached', 'SemiDetached', 'Detached']),
};
const ensureEnum = (v, set) => (typeof v === 'string' && set.has(v.trim()) ? v.trim() : null);

function mapExteriorWall(detail) {
  if (!detail) return null;
  const upper = detail.toUpperCase();
  if (/VINYL/.test(upper)) return 'Vinyl Siding';
  if (/ALUM/.test(upper)) return 'Metal Siding';
  if (/BRICK/.test(upper)) return 'Brick';
  if (/STUCCO/.test(upper)) return 'Stucco';
  if (/CONCRETE\s*BLK|C\.?B\.?/i.test(detail)) return 'Concrete Block';
  if (/FIBER|HARDI|LAP/.test(upper)) return 'Fiber Cement Siding';
  if (/CEDAR|REDWOOD|WOOD|VERTICAL SHEET|HORIZONTAL LAP/.test(upper)) return 'Wood Siding';
  if (/STONE/.test(upper)) return 'Manufactured Stone';
  return null;
}
function mapRoofDesign(detail) {
  if (!detail) return null;
  const upper = detail.toUpperCase();
  if (/GABLE/.test(upper) && /HIP/.test(upper)) return 'Combination';
  if (/GABLE/.test(upper)) return 'Gable';
  if (/HIP/.test(upper)) return 'Hip';
  if (/FLAT/.test(upper)) return 'Flat';
  if (/SHED/.test(upper)) return 'Shed';
  if (/MANSARD/.test(upper)) return 'Mansard';
  if (/GAMBREL/.test(upper)) return 'Gambrel';
  return null;
}
function mapRoofCovering(detail) {
  if (!detail) return null;
  const upper = detail.toUpperCase();
  if (/ASPH|COMP|SHNG/.test(upper)) return 'Architectural Asphalt Shingle';
  if (/BUILT\s*UP|BUILT-UP|T&G/.test(upper)) return 'Built-Up Roof';
  if (/METAL/.test(upper)) return 'Metal Standing Seam';
  if (/CLAY TILE/.test(upper)) return 'Clay Tile';
  if (/CONC(?:RETE)?\s*TILE/.test(upper)) return 'Concrete Tile';
  return null;
}
function mapRoofStructure(detail) {
  if (!detail) return null;
  const upper = detail.toUpperCase();
  if (/WOOD\s*TRUSS/.test(upper)) return 'Wood Truss';
  if (/WOOD\s*RAFTER/.test(upper)) return 'Wood Rafter';
  if (/REINF|CONC/.test(upper)) return 'Concrete Beam';
  if (/RIGID|BAR\s*J/.test(upper)) return 'Steel Truss';
  if (/STEEL/.test(upper)) return 'Steel Truss';
  if (/ENGINEERED/.test(upper)) return 'Engineered Lumber';
  return null;
}
function mapRoofMaterial(detail) {
  if (!detail) return null;
  const upper = detail.toUpperCase();
  if (/WOOD/.test(upper)) return 'Wood';
  if (/CONC/.test(upper)) return 'Concrete';
  if (/STEEL|METAL/.test(upper)) return 'Metal';
  if (/SHING/.test(upper)) return 'Shingle';
  if (/COMP/.test(upper)) return 'Composition';
  if (/CERAMIC|TILE/.test(upper)) return 'CeramicTile';
  if (/VINYL/.test(upper)) return 'Vinyl';
  if (/GLASS/.test(upper)) return 'Glass';
  if (/LAMINATE/.test(upper)) return 'Laminate';
  if (/BLOCK/.test(upper)) return 'Block';
  return null;
}
function mapInteriorWallSurface(detail) {
  if (!detail) return null;
  const upper = detail.toUpperCase();
  if (/DRYWALL/.test(upper)) return 'Drywall';
  if (/PLASTER/.test(upper)) return 'Plaster';
  if (/MASONRY/.test(upper) || /BLOCK/.test(upper)) return 'Exposed Block';
  if (/WOOD/.test(upper)) return 'Wood Paneling';
  if (/BRICK/.test(upper)) return 'Exposed Brick';
  if (/TILE|DECOR/.test(upper)) return 'Tile';
  return null;
}
function mapInteriorWallSurfaceSecondary(detail) {
  if (!detail) return null;
  const upper = detail.toUpperCase();
  if (/WAINSCOT/.test(upper)) return 'Wainscoting';
  if (/CHAIR\s*RAIL/.test(upper)) return 'Chair Rail';
  if (/CROWN\s*MOLD/.test(upper)) return 'Crown Molding';
  if (/BASEBOARD/.test(upper)) return 'Baseboards';
  if (/WOOD\s*TRIM|TRIM/.test(upper)) return 'Wood Trim';
  if (/WOOD\s*CUSTOM|WOOD\s*PANEL|WOOD/.test(upper)) return 'Wood Trim';
  if (/STONE\s*ACCENT/.test(upper)) return 'Stone Accent';
  if (/TILE\s*ACCENT/.test(upper)) return 'Tile Accent';
  if (/METAL\s*ACCENT/.test(upper)) return 'Metal Accent';
  if (/GLASS\s*INSERT/.test(upper)) return 'Glass Insert';
  if (/DECORAT/.test(upper)) return 'Decorative Panels';
  if (/FEATURE\s*WALL/.test(upper)) return 'Feature Wall Material';
  return null;
}
function addFlooringMaterial(detail, set) {
  if (!detail) return;
  const upper = detail.toUpperCase();
  if (/NONE/.test(upper)) return;
  if (/CARPET/.test(upper)) set.add('Carpet');
  if (/HARDWOOD/.test(upper)) set.add('Solid Hardwood');
  if (/PARQUET/.test(upper)) set.add('Solid Hardwood');
  if (/VINYL|VNYL/.test(upper)) set.add('Sheet Vinyl');
  if (/CORK/.test(upper)) set.add('Cork');
  if (/CER|TILE/.test(upper)) set.add('Ceramic Tile');
  if (/PORCELAIN/.test(upper)) set.add('Porcelain Tile');
  if (/STONE|MARBLE/.test(upper)) set.add('Natural Stone Tile');
  if (/LAMINATE/.test(upper)) set.add('Laminate');
  if (/CONCRETE/.test(upper)) set.add('Polished Concrete');
  if (/LINOL/.test(upper)) set.add('Linoleum');
  if (/TERRAZZO/.test(upper)) set.add('Terrazzo');
  if (/ASPHALT/.test(upper)) set.add('Sheet Vinyl');
}
function mapFramingMaterial(detail) {
  if (!detail) return null;
  const upper = detail.toUpperCase();
  if (/WOOD/.test(upper)) return 'Wood Frame';
  if (/MASONRY/.test(upper)) return 'Masonry';
  if (/CONC/.test(upper)) return 'Concrete Block';
  if (/STEEL/.test(upper)) return 'Steel Frame';
  return null;
}

// Every structure field the page handler wrote (building_number / total_buildings are dropped before writing).
const STRUCTURE_FIELDS = ['architectural_style_type', 'attachment_type', 'ceiling_condition', 'ceiling_height_average',
  'ceiling_insulation_type', 'ceiling_structure_material', 'ceiling_surface_material', 'exterior_door_installation_date',
  'exterior_door_material', 'exterior_wall_condition', 'exterior_wall_condition_primary', 'exterior_wall_condition_secondary',
  'exterior_wall_insulation_type', 'exterior_wall_insulation_type_primary', 'exterior_wall_insulation_type_secondary',
  'exterior_wall_material_primary', 'exterior_wall_material_secondary', 'finished_base_area', 'finished_basement_area',
  'finished_upper_story_area', 'flooring_condition', 'flooring_material_primary', 'flooring_material_secondary',
  'foundation_condition', 'foundation_material', 'foundation_repair_date', 'foundation_type', 'foundation_waterproofing',
  'gutters_condition', 'gutters_material', 'interior_door_material', 'interior_wall_condition', 'interior_wall_finish_primary',
  'interior_wall_finish_secondary', 'interior_wall_structure_material', 'interior_wall_structure_material_primary',
  'interior_wall_structure_material_secondary', 'interior_wall_surface_material_primary', 'interior_wall_surface_material_secondary',
  'number_of_buildings', 'number_of_stories', 'primary_framing_material', 'roof_age_years', 'roof_condition',
  'roof_covering_material', 'roof_date', 'roof_design_type', 'roof_material_type', 'roof_structure_material',
  'roof_underlayment_type', 'secondary_framing_material', 'siding_installation_date', 'structural_damage_indicators',
  'subfloor_material', 'unfinished_base_area', 'unfinished_basement_area', 'unfinished_upper_story_area',
  'window_frame_material', 'window_glazing_type', 'window_installation_date', 'window_operation_type', 'window_screen_material'];
const emptyOf = (fields) => Object.fromEntries(fields.map((k) => [k, null]));
const int = (v) => (v == null || !Number.isFinite(Number(v)) ? null : Math.round(Number(v)));
// Deviation: lexicon integers. The page wrote the raw attribute value (Stories "1.00" -> 1); a fractional or zero
// story count is not a count of stories, so it is dropped rather than rounded.
const posInt = (v) => (v != null && Number.isInteger(v) && v > 0 ? v : null);

/** structureMapping.buildStructureRecord: null when the building has no element rows. */
function structureOfBuilding(b, features, totalBuildings) {
  if (!b.elements.length) return null;
  const details = (name) => b.elements.filter((e) => e.element.toLowerCase() === name.toLowerCase()).map((e) => e.detail);
  const exteriorWalls = details('Exterior Wall');
  const roofStruct = details('Roof Struct')[0] || '';
  const roofCover = details('Roofing Cover')[0] || '';
  const interiorWalls = details('Interior Wall');
  const intFlooring = details('Int Flooring');
  const commFrame = details('Comm Frame')[0] || '';

  let finishedBase = null; let finishedUpper = null;
  for (const a of b.areas) {
    if (a.type === 'Base Area') finishedBase = a.heated;
    else if (a.type.toLowerCase().startsWith('finished upper story')) finishedUpper = a.heated; // last row wins (page)
  }
  let stories = null; let ceiling = null;
  for (const a of b.attributes) {
    if (a.label === 'Stories') stories = a.value;
    else if (/avg\s*story\s*height/i.test(a.label) && a.value != null) ceiling = a.value;
  }
  const walls = [];
  for (const d of exteriorWalls) { const m = mapExteriorWall(d); if (m && !walls.includes(m)) walls.push(m); }
  const floors = new Set();
  intFlooring.forEach((d) => addFlooringMaterial(d, floors));
  const fl = [...floors];

  const s = emptyOf(STRUCTURE_FIELDS);
  Object.assign(s, {
    attachment_type: /TOWNHOUSE/i.test(b.typeDesc) ? 'Attached' : null,
    // Deviation: an average story height of 0 is "not recorded", not a 0 ft ceiling.
    ceiling_height_average: ceiling != null && ceiling > 0 ? ceiling : null,
    exterior_wall_material_primary: ensureEnum(walls[0], STRUCTURE_ENUMS.exteriorWallMaterial),
    exterior_wall_material_secondary: ensureEnum(SECONDARY_WALL[walls[1]] ?? null, STRUCTURE_ENUMS.exteriorWallMaterialSecondary),
    finished_base_area: int(finishedBase),
    finished_upper_story_area: int(finishedUpper),
    flooring_material_primary: ensureEnum(fl[0], STRUCTURE_ENUMS.flooringMaterial),
    flooring_material_secondary: ensureEnum(fl[1], STRUCTURE_ENUMS.flooringMaterial),
    interior_wall_surface_material_primary: ensureEnum(mapInteriorWallSurface(interiorWalls[0] || ''), STRUCTURE_ENUMS.interiorWallSurface),
    interior_wall_surface_material_secondary: ensureEnum(mapInteriorWallSurfaceSecondary(interiorWalls[1] || ''), STRUCTURE_ENUMS.interiorWallSurfaceSecondary),
    number_of_buildings: totalBuildings,
    number_of_stories: posInt(stories),
    primary_framing_material: ensureEnum(mapFramingMaterial(commFrame), STRUCTURE_ENUMS.primaryFramingMaterial),
    roof_covering_material: ensureEnum(mapRoofCovering(roofCover), STRUCTURE_ENUMS.roofCoveringMaterial),
    // Deviation: the page put the building's year built into roof_date; that is not a roof date, so it stays null.
    roof_date: null,
    roof_design_type: ensureEnum(mapRoofDesign(roofStruct), STRUCTURE_ENUMS.roofDesignType),
    roof_material_type: ensureEnum(mapRoofMaterial(roofStruct) || mapRoofMaterial(roofCover), STRUCTURE_ENUMS.roofMaterialType),
    roof_structure_material: ensureEnum(mapRoofStructure(roofStruct), STRUCTURE_ENUMS.roofStructureMaterial),
  });
  // structureAdjustments of the building's extra features (BRCK -> Brick) fill nulls.
  for (const ft of features) {
    const c = classifyExtraFeature(ft);
    for (const [k, v] of Object.entries(c?.structureAdjustments ?? {})) if (v != null && k in s && s[k] == null) s[k] = v;
  }
  return s;
}

// ---------- mapped work: the roll lines each building record's fields were read from ----------
const linesOf = (items) => items.map((x) => x.line);
const elementLines = (b, ...labels) => linesOf(b.elements.filter((e) => labels.some((l) => e.element.toLowerCase() === l.toLowerCase())));
const STRUCTURE_ELEMENT = {
  exterior_wall_material_primary: ['Exterior Wall'], exterior_wall_material_secondary: ['Exterior Wall'],
  flooring_material_primary: ['Int Flooring'], flooring_material_secondary: ['Int Flooring'],
  interior_wall_surface_material_primary: ['Interior Wall'], interior_wall_surface_material_secondary: ['Interior Wall'],
  primary_framing_material: ['Comm Frame'], roof_covering_material: ['Roofing Cover'],
  roof_design_type: ['Roof Struct'], roof_structure_material: ['Roof Struct'], roof_material_type: ['Roof Struct', 'Roofing Cover'],
};
/**
 * { field: [line] } of one building's structure record s (structureOfBuilding, or fallbackStructure when `fallback`).
 * number_of_buildings counts the parcel's 00005 records: it is mapped from all of them on the first building's
 * structure only (`allBuildings` given), so that a parcel with n buildings records n links, not n x n.
 */
function structureSources(b, features, total, s, allBuildings, fallback = false) {
  const src = allBuildings ? { number_of_buildings: linesOf(allBuildings) } : {};
  src.number_of_stories = linesOf(b.attributes.filter((a) => (fallback ? /stories/i : /^Stories$/).test(a.label)));
  src.finished_base_area = linesOf(b.areas.filter((a) => /base area/i.test(a.type)));
  src.finished_upper_story_area = linesOf(b.areas.filter((a) => /finished upper story/i.test(a.type)));
  if (fallback) return src;
  src.attachment_type = [b.line];
  src.ceiling_height_average = linesOf(b.attributes.filter((a) => /avg\s*story\s*height/i.test(a.label)));
  // a field the building's elements leave empty and an extra feature fills (structureAdjustments) is the feature's
  const own = structureOfBuilding(b, [], total);
  for (const k of Object.keys(s)) {
    if (s[k] == null || own[k] != null || src[k]) continue;
    src[k] = linesOf(features.filter((ft) => { const c = classifyExtraFeature(ft); return c && c.structureAdjustments[k] != null; }));
  }
  for (const [k, labels] of Object.entries(STRUCTURE_ELEMENT)) if (!src[k]) src[k] = elementLines(b, ...labels);
  return src;
}

/** data_extractor.extractStructure (used only when no building has element rows): building 1, gross areas. */
function fallbackStructure(b, totalBuildings) {
  const s = emptyOf(STRUCTURE_FIELDS);
  s.number_of_buildings = totalBuildings;
  for (const a of b.attributes) if (/stories/i.test(a.label) && a.value != null) s.number_of_stories = posInt(a.value);
  for (const a of b.areas) {
    if (/base area/i.test(a.type) && a.gross) s.finished_base_area = int(a.gross);
    if (/finished upper story/i.test(a.type) && a.gross) s.finished_upper_story_area = int(a.gross);
  }
  return s;
}

/**
 * One structure per building with element rows (page order = building number), each with every structure field.
 * Returns [{ buildingNumber, obj }]. Building with no element rows (a condo unit, a parking booth) gets no record;
 * when no building has any, building 1 gets the page's fallback record (count, stories, gross base area).
 */
function structureRecords(lines, base, parsed = parseParcel(lines)) {
  const { buildings, features } = parsed;
  if (!buildings.length) return [];
  const total = buildings.length;
  const out = [];
  for (const b of buildings) {
    const own = featuresOfBuilding(features, b.number);
    const s = structureOfBuilding(b, own, total);
    if (s) out.push({ buildingNumber: b.number, s, src: structureSources(b, own, total, s, out.length ? null : buildings) });
  }
  if (!out.length) {
    const s = fallbackStructure(buildings[0], total);
    out.push({ buildingNumber: buildings[0].number, s, src: structureSources(buildings[0], [], total, s, buildings, true) });
  }
  return out.map(({ buildingNumber, s, src }) => {
    if (APPLY_FUZZY_EXTRA_FEATURES) fuzzyStructure(featuresOfBuilding(features, buildingNumber), s);
    for (const [k, set] of [['exterior_wall_material_primary', STRUCTURE_ENUMS.exteriorWallMaterial], ['exterior_wall_material_secondary', STRUCTURE_ENUMS.exteriorWallMaterialSecondary], ['roof_design_type', STRUCTURE_ENUMS.roofDesignType], ['roof_material_type', STRUCTURE_ENUMS.roofMaterialType], ['flooring_material_primary', STRUCTURE_ENUMS.flooringMaterial], ['attachment_type', STRUCTURE_ENUMS.attachmentType]]) {
      s[k] = s[k] == null ? null : ensureEnum(s[k], set);
    }
    return { buildingNumber, obj: { ...base, ...s }, src };
  });
}

// ---------- utility (utilityMapping.js) ----------
const UTILITY_FIELDS = ['cooling_system_type', 'electrical_panel_capacity', 'electrical_panel_installation_date',
  'electrical_rewire_date', 'electrical_wiring_type', 'electrical_wiring_type_other_description', 'heating_fuel_type',
  'heating_system_type', 'hvac_capacity_kw', 'hvac_capacity_tons', 'hvac_condensing_unit_present', 'hvac_equipment_component',
  'hvac_equipment_manufacturer', 'hvac_equipment_model', 'hvac_installation_date', 'hvac_seer_rating', 'hvac_system_configuration',
  'hvac_unit_condition', 'hvac_unit_issues', 'plumbing_system_installation_date', 'plumbing_system_type',
  'plumbing_system_type_other_description', 'public_utility_type', 'sewer_connection_date', 'sewer_type',
  'smart_home_features', 'smart_home_features_other_description', 'solar_installation_date', 'solar_inverter_installation_date',
  'solar_inverter_manufacturer', 'solar_inverter_model', 'solar_inverter_visible', 'solar_panel_present', 'solar_panel_type',
  'solar_panel_type_other_description', 'water_connection_date', 'water_heater_installation_date', 'water_heater_manufacturer',
  'water_heater_model', 'water_source_type', 'well_installation_date'];
const UTILITY_ENUMS = {
  heatingSystemType: new Set(['ElectricFurnace', 'Electric', 'GasFurnace', 'Ductless', 'Radiant', 'Solar', 'HeatPump', 'Central', 'Baseboard', 'Gas']),
  heatingFuelType: new Set(['Electric', 'NaturalGas', 'Propane', 'Oil', 'Kerosene', 'WoodPellet', 'Wood', 'Geothermal', 'Solar', 'DistrictSteam', 'Other']),
  coolingSystemType: new Set(['CeilingFans', 'Electric', 'Ductless', 'Hybrid', 'CentralAir', 'WindowAirConditioner', 'WholeHouseFan', 'CeilingFan', 'GeothermalCooling', 'Zoned']),
  waterSourceType: new Set(['Well', 'Aquifer', 'Public']),
  sewerType: new Set(['Sanitary', 'Public', 'Combined', 'Septic']),
  smartHomeFeatures: new Set(['Fireplace', 'Elevator', 'Escalator', 'Freight Elevator', 'Fire Sprinkler System', 'Sauna', 'Sound System', 'Exterior Lighting']),
};

/** utilityMapping.computeUtilityRecord: null when the building has no element rows. */
function utilityOfBuilding(b, features) {
  if (!b.elements.length) return null;
  const det = (name) => b.elements.find((e) => e.element.toLowerCase() === name.toLowerCase())?.detail ?? '';
  const ht = det('Heating Type');
  let heating = null;
  if (/none/i.test(ht)) heating = null;
  // Non-ducted first: "Forced Air Not Ducted" also contains "duct". The roll abbreviates it "Frcd Not Ductd".
  else if (/(forced|frcd)/i.test(ht) && /not\s*duct/i.test(ht)) heating = 'Radiant';
  else if (/(forced|frcd)/i.test(ht) && /duct/i.test(ht)) heating = 'Central';
  else if (/heat\s*pump/i.test(ht)) heating = 'HeatPump';
  const hf = det('Heating Fuel');
  let fuel = null;
  if (/electric/i.test(hf)) fuel = 'Electric';
  else if (/gas/i.test(hf)) fuel = 'NaturalGas';
  else if (/propane/i.test(hf)) fuel = 'Propane';
  else if (/oil/i.test(hf)) fuel = 'Oil';
  else if (/kerosene/i.test(hf)) fuel = 'Kerosene';
  const ac = det('Air Cond');
  let cooling = null;
  if (/none/i.test(ac)) cooling = null;
  else if (/central/i.test(ac)) cooling = 'CentralAir';
  else if (/pack/i.test(ac)) cooling = 'CentralAir';
  else if (/wall/i.test(ac)) cooling = 'WindowAirConditioner';
  else if (/ductless|mini\s*split/i.test(ac)) cooling = 'Ductless';

  const u = emptyOf(UTILITY_FIELDS);
  u.heating_system_type = ensureEnum(heating, UTILITY_ENUMS.heatingSystemType);
  u.heating_fuel_type = ensureEnum(fuel, UTILITY_ENUMS.heatingFuelType);
  u.cooling_system_type = ensureEnum(cooling, UTILITY_ENUMS.coolingSystemType);
  u.hvac_condensing_unit_present = u.cooling_system_type ? (u.cooling_system_type === 'CentralAir' ? 'Yes' : 'No') : null;
  const smart = new Set(); let solar = false;
  for (const ft of features) {
    const c = classifyExtraFeature(ft);
    if (!c) continue;
    c.utilitySmartFeatures.forEach((x) => smart.add(x));
    if (c.utilityAdjustments.solarPanelPresent) solar = true;
  }
  const sm = [...smart].filter((x) => UTILITY_ENUMS.smartHomeFeatures.has(x));
  if (sm.length) u.smart_home_features = sm;
  u.solar_panel_present = solar;
  u.solar_inverter_visible = false;
  return u;
}

/**
 * One utility per building with element rows. Deviation: the page gave every building every extra feature's smart
 * features (its utility script did not read the feature's building column); here each building gets its own.
 */
function utilityRecords(lines, base, parsed = parseParcel(lines)) {
  const { buildings, features } = parsed;
  const out = [];
  for (const b of buildings) {
    const own = featuresOfBuilding(features, b.number);
    const u = utilityOfBuilding(b, own);
    if (!u) continue;
    if (APPLY_FUZZY_EXTRA_FEATURES) fuzzyUtility(own, u);
    u.cooling_system_type = u.cooling_system_type == null ? null : ensureEnum(u.cooling_system_type, UTILITY_ENUMS.coolingSystemType);
    u.heating_system_type = u.heating_system_type == null ? null : ensureEnum(u.heating_system_type, UTILITY_ENUMS.heatingSystemType);
    u.heating_fuel_type = u.heating_fuel_type == null ? null : ensureEnum(u.heating_fuel_type, UTILITY_ENUMS.heatingFuelType);
    u.water_source_type = u.water_source_type == null ? null : ensureEnum(u.water_source_type, UTILITY_ENUMS.waterSourceType);
    u.sewer_type = u.sewer_type == null ? null : ensureEnum(u.sewer_type, UTILITY_ENUMS.sewerType);
    const first = (label) => elementLines(b, label).slice(0, 1);
    const featureLines = (pred) => linesOf(own.filter((ft) => { const c = classifyExtraFeature(ft); return c && pred(c); }));
    const src = {
      heating_system_type: first('Heating Type'), heating_fuel_type: first('Heating Fuel'),
      cooling_system_type: first('Air Cond'), hvac_condensing_unit_present: first('Air Cond'),
      smart_home_features: featureLines((c) => c.utilitySmartFeatures.length > 0),
      // solar_panel_present false and solar_inverter_visible are not read from the roll
      ...(u.solar_panel_present === true ? { solar_panel_present: featureLines((c) => !!c.utilityAdjustments.solarPanelPresent) } : {}),
    };
    out.push({ buildingNumber: b.number, obj: { ...base, ...u }, src });
  }
  return out;
}

// ---------- layout (layoutMapping.js) ----------
const LAYOUT_FIELDS = ['adjustable_area_sq_ft', 'area_under_air_sq_ft', 'bathroom_renovation_date', 'building_number',
  'cabinet_style', 'clutter_level', 'condition_issues', 'countertop_material', 'decor_elements', 'design_style',
  'fixture_finish_quality', 'flooring_installation_date', 'flooring_material_type', 'flooring_wear', 'furnished',
  'has_windows', 'heated_area_sq_ft', 'installation_date', 'is_exterior', 'is_finished', 'kitchen_renovation_date',
  'lighting_features', 'livable_area_sq_ft', 'natural_light_quality', 'paint_condition', 'pool_condition', 'pool_equipment',
  'pool_installation_date', 'pool_surface_type', 'pool_type', 'pool_water_quality', 'safety_features', 'size_square_feet',
  'spa_installation_date', 'spa_type', 'space_index', 'space_type', 'space_type_index', 'story_type', 'total_area_sq_ft',
  'view_type', 'visible_damage', 'window_design_type', 'window_material_type', 'window_treatment_type'];
const LAYOUT_SPACE_TYPES = new Set(['Building', 'Living Room', 'Family Room', 'Great Room', 'Dining Room', 'Office Room',
  'Conference Room', 'Class Room', 'Plant Floor', 'Kitchen', 'Breakfast Nook', 'Pantry', 'Primary Bedroom', 'Secondary Bedroom',
  'Guest Bedroom', "Children's Bedroom", 'Nursery', 'Full Bathroom', 'Three-Quarter Bathroom', 'Half Bathroom / Powder Room',
  'En-Suite Bathroom', 'Jack-and-Jill Bathroom', 'Primary Bathroom', 'Laundry Room', 'Mudroom', 'Closet', 'Bedroom',
  'Walk-in Closet', 'Mechanical Room', 'Storage Room', 'Server/IT Closet', 'Home Office', 'Library', 'Den', 'Study',
  'Media Room / Home Theater', 'Game Room', 'Home Gym', 'Music Room', 'Craft Room / Hobby Room', 'Prayer Room / Meditation Room',
  'Safe Room / Panic Room', 'Wine Cellar', 'Bar Area', 'Greenhouse', 'Attached Garage', 'Detached Garage', 'Carport', 'Workshop',
  'Storage Loft', 'Porch', 'Screened Porch', 'Sunroom', 'Deck', 'Patio', 'Pergola', 'Balcony', 'Terrace', 'Gazebo', 'Pool House',
  'Outdoor Kitchen', 'Lobby / Entry Hall', 'Common Room', 'Utility Closet', 'Elevator Lobby', 'Mail Room', "Janitor's Closet",
  'Pool Area', 'Indoor Pool', 'Outdoor Pool', 'Hot Tub / Spa Area', 'Shed', 'Lanai', 'Open Porch', 'Enclosed Porch', 'Attic',
  'Enclosed Cabana', 'Attached Carport', 'Detached Carport', 'Detached Utility Closet', 'Jacuzzi', 'Courtyard', 'Open Courtyard',
  'Screen Porch (1-Story)', 'Screen Enclosure (2-Story)', 'Screen Enclosure (3-Story)', 'Screen Enclosure (Custom)',
  'Lower Garage', 'Lower Screened Porch', 'Stoop', 'First Floor', 'Second Floor', 'Third Floor', 'Fourth Floor', 'Floor',
  'Basement', 'Sub-Basement', 'Living Area']);
const BEDROOM_LIKE = new Set(['Bedroom', 'Primary Bedroom', 'Secondary Bedroom', 'Guest Bedroom', "Children's Bedroom", 'Nursery', 'Living Area']);
const CHILD_PRIORITY = new Map([['Primary Bedroom', 1], ['Bedroom', 2], ['Primary Bathroom', 3], ['Full Bathroom', 4], ['Half Bathroom / Powder Room', 5], ['Living Area', 6], ['Kitchen', 7]]);
const DEFAULT_PRIORITY = 100;
const prio = (t) => CHILD_PRIORITY.get(t) ?? DEFAULT_PRIORITY;
const BUILDING_LIMITS = { maxLayouts: 400 };

function adjustSpaceType(spaceType, usage) {
  if (!usage || !BEDROOM_LIKE.has(spaceType)) return spaceType;
  if (usage.includes('school') || usage.includes('university') || usage.includes('college')) return 'Class Room';
  if (usage.includes('office')) return 'Office Room';
  return spaceType;
}

/** layoutMapping.assignSpaceTypeIndexes: "1", "1.1", "1.2" ... per space type under each parent. */
function assignSpaceTypeIndexes(entries) {
  const byId = new Map(entries.map((e) => [e.localId, e]));
  const kids = new Map(); const roots = [];
  for (const e of entries) {
    if (e.parentLocalId && byId.has(e.parentLocalId)) { if (!kids.has(e.parentLocalId)) kids.set(e.parentLocalId, []); kids.get(e.parentLocalId).push(e.localId); }
    else roots.push(e.localId);
  }
  roots.sort((a, b) => {
    const ta = byId.get(a).record.space_type; const tb = byId.get(b).record.space_type;
    if (ta === 'Building' && tb !== 'Building') return -1;
    if (ta !== 'Building' && tb === 'Building') return 1;
    return a.localeCompare(b);
  });
  const walk = (id, path) => {
    const byType = new Map();
    for (const k of kids.get(id) || []) { const t = byId.get(k).record.space_type; if (!byType.has(t)) byType.set(t, []); byType.get(t).push(k); }
    byType.forEach((ids) => ids.sort((a, b) => a.localeCompare(b)));
    [...byType.keys()].sort((a, b) => (prio(a) - prio(b)) || a.localeCompare(b)).forEach((t) => {
      byType.get(t).forEach((k, i) => { const p = path.concat(String(i + 1)); byId.get(k).record.space_type_index = p.join('.'); walk(k, p); });
    });
  };
  roots.forEach((id, i) => { byId.get(id).record.space_type_index = String(i + 1); walk(id, [String(i + 1)]); });
}

/**
 * The page's layouts: one Building per building, its Living Area / bedroom / bathroom children, and one layout per
 * extra feature with a layout mapping (under its building). With more than BUILDING_LIMITS.maxLayouts records, only
 * the Building layouts are kept (capped: true).
 * Returns { layouts: [obj], links: [[parentIndex, childIndex]], buildingIndexOf: { [buildingNumber]: index }, capped }.
 */
function layoutRecords(lines, base, propertyUsageType, parsed = parseParcel(lines), limits = BUILDING_LIMITS) {
  const { buildings, features, condo } = parsed;
  const usage = typeof propertyUsageType === 'string' ? propertyUsageType.trim().toLowerCase() : '';
  const run = (buildingsOnly) => {
    const entries = []; let counter = 0; const buildingLocal = new Map();
    const add = (localId, spaceType, overrides, parentLocalId = null, src = {}) => {
      const t = adjustSpaceType(spaceType, usage);
      if (!LAYOUT_SPACE_TYPES.has(t)) return null;
      counter += 1;
      const record = { ...emptyOf(LAYOUT_FIELDS), space_type: t, space_index: counter, is_finished: true, is_exterior: false, ...overrides };
      const e = { localId, parentLocalId, record, src };
      entries.push(e);
      return e;
    };
    buildings.forEach((b, index) => {
      const localId = `building_${index + 1}`;
      const bn = b.number;
      // The page's Total row = the sum of the area rows.
      let totalGross = null; let totalHeated = null; let totalEffective = null;
      if (b.areas.length) {
        totalGross = b.areas.reduce((s, a) => s + (a.gross ?? 0), 0);
        totalHeated = b.areas.reduce((s, a) => s + (a.heated ?? 0), 0);
        totalEffective = b.areas.reduce((s, a) => s + (a.effective ?? 0), 0);
      }
      const floorAreas = [];
      for (const a of b.areas) {
        let floor = null;
        if (/base/i.test(a.type)) floor = 1;
        const m = a.type.match(/upper\s*story\s*(\d+)/i);
        if (m) floor = 1 + Number(m[1]);
        if (floor != null) floorAreas.push({ floor, gross: a.gross, heated: a.heated, effective: a.effective, line: a.line });
      }
      let beds = 0; let baths = 0; let stories = null; let hasBed = false; let hasBath = false;
      for (const a of b.attributes) {
        if (/bedroom/i.test(a.label)) { hasBed = true; if (a.value != null) beds = Math.max(0, Math.round(a.value)); }
        if (/bath/i.test(a.label)) { hasBath = true; if (a.value != null) baths = Number(a.value); }
        if (/stories/i.test(a.label) && a.value != null) stories = Math.round(a.value);
      }
      if (buildings.length === 1 && !hasBed && condo.beds != null) beds = Math.max(0, Math.round(condo.beds));
      if (buildings.length === 1 && !hasBath && condo.baths != null) baths = Number(condo.baths);
      const useCode = b.typeCode.match(/^(\d{2})\d{2}$/);
      if (useCode && Number(useCode[1]) >= 10 && !hasBed) baths = 0;
      if (!floorAreas.length && stories && stories > 0) for (let f = 1; f <= stories; f += 1) floorAreas.push({ floor: f, gross: null, heated: null, effective: null });
      if (totalGross == null && floorAreas.length) totalGross = floorAreas.reduce((s, fa) => s + (fa.gross ?? 0), 0);
      if (totalHeated == null && floorAreas.length) totalHeated = floorAreas.reduce((s, fa) => s + (fa.heated ?? 0), 0);
      if (totalEffective == null && floorAreas.length) {
        const eff = floorAreas.map((fa) => fa.effective).filter((v) => v != null);
        if (eff.length) totalEffective = eff.reduce((s, v) => s + v, 0);
      }
      // mapped work: the areas come from the area rows, or (none) from the Stories attribute
      const areaLines = b.areas.length ? linesOf(b.areas) : linesOf(b.attributes.filter((a) => /stories/i.test(a.label)));
      const be = add(localId, 'Building', {
        building_number: bn,
        total_area_sq_ft: int(totalGross), size_square_feet: int(totalGross),
        livable_area_sq_ft: int(totalHeated), area_under_air_sq_ft: int(totalHeated), heated_area_sq_ft: int(totalHeated),
        adjustable_area_sq_ft: int(totalEffective),
      }, null, { building_number: [b.line], ...Object.fromEntries(['total_area_sq_ft', 'size_square_feet', 'livable_area_sq_ft', 'area_under_air_sq_ft', 'heated_area_sq_ft', 'adjustable_area_sq_ft'].map((k) => [k, areaLines])) });
      buildingLocal.set(bn, be.localId);
      if (buildingsOnly) return;
      const pending = []; let seq = 0;
      const queue = (id, t, o, src = {}) => pending.push({ id, t, o: { building_number: bn, ...o }, seq: (seq += 1), src: { building_number: [b.line], ...src } });
      const sizeSrc = (ls) => Object.fromEntries(['size_square_feet', 'heated_area_sq_ft', 'livable_area_sq_ft', 'area_under_air_sq_ft', 'adjustable_area_sq_ft'].map((k) => [k, ls]));
      const sorted = floorAreas.slice().sort((a, c) => a.floor - c.floor);
      let living = false;
      sorted.forEach((fa, i) => {
        if (fa.heated == null || fa.heated <= 0) return;
        living = true;
        const h = Math.round(fa.heated);
        queue(sorted.length > 1 ? `${localId}_living_${i + 1}` : `${localId}_living`, 'Living Area', { size_square_feet: h, heated_area_sq_ft: h, livable_area_sq_ft: h, area_under_air_sq_ft: h, adjustable_area_sq_ft: int(fa.effective) }, sizeSrc(fa.line != null ? [fa.line] : []));
      });
      if (!living && totalHeated != null && totalHeated > 0) {
        const h = Math.round(totalHeated);
        queue(`${localId}_living`, 'Living Area', { size_square_feet: h, heated_area_sq_ft: h, livable_area_sq_ft: h, area_under_air_sq_ft: h, adjustable_area_sq_ft: int(totalEffective) }, sizeSrc(areaLines));
      }
      // a bedroom or bathroom exists because of the Bedrooms / Baths attribute (or the condo block): its space type
      const countLines = (re, condoUsed) => (b.attributes.some((a) => re.test(a.label)) ? linesOf(b.attributes.filter((a) => re.test(a.label))) : condoUsed && condo.line != null ? [condo.line] : []);
      const bedSrc = { space_type: countLines(/bedroom/i, buildings.length === 1) };
      const bathSrc = { space_type: countLines(/bath/i, buildings.length === 1) };
      for (let i = 0; i < beds; i += 1) queue(i === 0 ? `${localId}_primary_bedroom` : `${localId}_bedroom_${i + 1}`, i === 0 ? 'Primary Bedroom' : 'Bedroom', {}, bedSrc);
      const full = Math.floor(baths);
      for (let i = 0; i < full; i += 1) queue(`${localId}_bathroom_${i + 1}`, i === 0 ? 'Primary Bathroom' : 'Full Bathroom', {}, bathSrc);
      if (baths - full >= 0.5) queue(`${localId}_half_bath`, 'Half Bathroom / Powder Room', {}, bathSrc);
      pending.sort((a, c) => (prio(a.t) - prio(c.t)) || (a.seq - c.seq)).forEach((c) => add(c.id, c.t, c.o, localId, c.src));
    });
    if (!buildingsOnly) {
      const only = buildingLocal.size === 1 ? [...buildingLocal.entries()][0] : null;
      features.forEach((ft, index) => {
        const c = classifyExtraFeature(ft);
        if (!c || !c.layout.length) return;
        const parent = (ft.buildingNumber != null && buildingLocal.get(ft.buildingNumber)) || (only ? only[1] : null);
        const bn = ft.buildingNumber != null ? ft.buildingNumber : parent && only ? only[0] : null;
        let area = null;
        if (ft.totalUnits != null && ft.totalUnits > 0) area = ft.totalUnits;
        else if (ft.length > 0 && ft.width > 0) area = ft.length * ft.width;
        c.layout.forEach((li, j) => add(c.layout.length === 1 ? `extra_feature_layout_${index + 1}` : `extra_feature_layout_${index + 1}_${j + 1}`, li.spaceType, {
          building_number: bn, size_square_feet: int(area), total_area_sq_ft: int(area), is_finished: li.isFinished, is_exterior: li.isExterior,
        }, parent, Object.fromEntries(['space_type', 'size_square_feet', 'total_area_sq_ft', 'is_finished', 'is_exterior', ...(ft.buildingNumber != null ? ['building_number'] : [])].map((k) => [k, [ft.line]]))));
      });
    }
    return { entries, buildingLocal };
  };
  let res = run(!!limits.buildingsOnly); let capped = !!limits.buildingsOnly;
  if (!capped && res.entries.length > limits.maxLayouts) { res = run(true); capped = true; }
  // A parcel with more buildings than the limit keeps its first maxLayouts buildings.
  if (res.entries.length > limits.maxLayouts) res.entries = res.entries.slice(0, limits.maxLayouts);
  assignSpaceTypeIndexes(res.entries);
  const idx = new Map(res.entries.map((e, i) => [e.localId, i]));
  const links = [];
  res.entries.forEach((e, i) => { if (e.parentLocalId && idx.has(e.parentLocalId)) links.push([idx.get(e.parentLocalId), i]); });
  const buildingIndexOf = {};
  for (const [bn, lid] of res.buildingLocal) if (idx.has(lid)) buildingIndexOf[bn] = idx.get(lid);
  return { layouts: res.entries.map((e) => ({ ...base, ...e.record })), srcs: res.entries.map((e) => e.src), links, buildingIndexOf, capped };
}

function parseParcel(lines) {
  return { buildings: parseBuildings(lines), features: parseExtraFeatures(lines), condo: parseCondo(lines) };
}

/**
 * Structure, utility and layout entities and their relationships for one parcel, inside a file budget (Transform
 * writes each entity and each relationship as one file and accepts at most 512 per parcel).
 *   names: entity name prefixes are "structure_", "utility_", "layout_" (1-based); the property entity is `property`.
 *   Every structure / utility hangs under its building's Building layout (layout_has_structure / layout_has_utility);
 *   root layouts hang under the property (property_has_layout); children under their parent (layout_has_layout).
 * Tiers, first that fits `maxFiles` (default 400 files): 1 everything; 2 Building layouts only (+ structures,
 * utilities); 3 the Building layouts and one parcel structure { number_of_buildings } under the property (the
 * lexicon allows one property_has_structure); 4 that parcel structure alone.
 * Returns { entities: [{name, obj}], relationships: [{type, from, to}], stats: { tier, layouts, structures, utilities, files } }.
 */
function buildingGroup(lines, base, propertyUsageType, { property = 'property', maxFiles = 400, maxLayouts = BUILDING_LIMITS.maxLayouts } = {}) {
  const parsed = parseParcel(lines);
  const structures = structureRecords(lines, base, parsed);
  const utilities = utilityRecords(lines, base, parsed);
  const assemble = (lay) => {
    const entities = []; const relationships = []; const mapped = [];
    const lname = lay.layouts.map((obj, i) => { const n = `layout_${i + 1}`; entities.push({ name: n, obj }); mapped.push({ entity: n, src: lay.srcs[i] }); return n; });
    const child = new Set(lay.links.map(([, c]) => c));
    lay.layouts.forEach((_, i) => { if (!child.has(i)) relationships.push({ type: 'property_has_layout', from: property, to: lname[i] }); });
    lay.links.forEach(([p, c]) => relationships.push({ type: 'layout_has_layout', from: lname[p], to: lname[c] }));
    // property_has_structure / property_has_utility allow one relationship per property (lexicon): a record whose
    // building has no layout goes under the property only if it is the first such; any other is left out.
    const hang = (list, prefix, type, fallbackType) => {
      let n = 0; let onProperty = false;
      for (const r of list) {
        const li = lay.buildingIndexOf[r.buildingNumber];
        if (li == null && onProperty) continue;
        const name = `${prefix}_${++n}`; entities.push({ name, obj: r.obj }); mapped.push({ entity: name, src: r.src });
        if (li != null) relationships.push({ type, from: lname[li], to: name });
        else { relationships.push({ type: fallbackType, from: property, to: name }); onProperty = true; }
      }
    };
    hang(structures, 'structure', 'layout_has_structure', 'property_has_structure');
    hang(utilities, 'utility', 'layout_has_utility', 'property_has_utility');
    return { entities, relationships, mapped };
  };
  const files = (g) => g.entities.length + g.relationships.length;
  const full = layoutRecords(lines, base, propertyUsageType, parsed, { maxLayouts });
  let g = assemble(full); let tier = full.capped ? 2 : 1;
  if (files(g) > maxFiles && !full.capped) { g = assemble(layoutRecords(lines, base, propertyUsageType, parsed, { maxLayouts, buildingsOnly: true })); tier = 2; }
  const parcelStructure = () => ({ ...base, ...emptyOf(STRUCTURE_FIELDS), number_of_buildings: parsed.buildings.length });
  const parcelStructureSrc = { entity: 'structure_1', src: { number_of_buildings: linesOf(parsed.buildings) } };
  if (files(g) > maxFiles) {
    const lay = layoutRecords(lines, base, propertyUsageType, parsed, { maxLayouts, buildingsOnly: true });
    g = assemble({ ...lay, links: [], buildingIndexOf: {} });
    g = { entities: g.entities.filter((e) => e.name.startsWith('layout_')), relationships: g.relationships.filter((r) => r.type === 'property_has_layout'),
      mapped: g.mapped.filter((m) => m.entity.startsWith('layout_')).concat([parcelStructureSrc]) };
    g.entities.push({ name: 'structure_1', obj: parcelStructure() });
    g.relationships.push({ type: 'property_has_structure', from: property, to: 'structure_1' });
    tier = 3;
  }
  if (files(g) > maxFiles) {
    g = { entities: [{ name: 'structure_1', obj: parcelStructure() }], relationships: [{ type: 'property_has_structure', from: property, to: 'structure_1' }], mapped: [parcelStructureSrc] };
    tier = 4;
  }
  const count = (p) => g.entities.filter((e) => e.name.startsWith(p)).length;
  return { ...g, stats: { tier, layouts: count('layout_'), structures: count('structure_'), utilities: count('utility_'), files: files(g) } };
}

const structuresOf = (lines, base) => structureRecords(lines, base).map((r) => r.obj);
const utilitiesOf = (lines, base) => utilityRecords(lines, base).map((r) => r.obj);
const layoutsOf = (lines, base, propertyUsageType) => layoutRecords(lines, base, propertyUsageType);
return { structuresOf, utilitiesOf, layoutsOf, buildingGroup, BUILDING_LIMITS };
})();
// ===================================== end buildings =====================================


export { structuresOf, utilitiesOf, layoutsOf, buildingGroup };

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
// DCPAO instrument code -> lexicon deed_type (rebuild_county.py's map). The other codes in the sales file have no
// lexicon deed type: CT Certificate of Title, CE Conservation Easement, RD, blank. Their deeds are written without
// deed_type (counted as deed_type_unmapped_<code>); PB (Plat Book) rows are not transfers and are skipped.
export const DEED_TYPE = {
  WD: 'Warranty Deed', SW: 'Special Warranty Deed', QC: 'Quitclaim Deed', TD: 'Tax Deed', RW: 'Right of Way Deed', AG: 'Contract for Deed', MS: 'Miscellaneous',
};
export const NOT_A_TRANSFER = new Set(['PB']); // plat book recordings

// DCPAO owner lines end with how the owners hold title (R/S right of survivorship, T/C tenants in common, B/E by the
// entirety, J/T joint tenancy, T/E): not part of the name, removed before the name is read (as the page handler did).
export const ownerLine = (raw) => String(raw ?? '').replace(/(^|\s)(R\/S|T\/C|B\/E|J\/T|T\/E|JTR\/S|JT\/RS)(?=\s|$)/g, ' ').replace(/\s+/g, ' ').trim();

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
/**
 * The shared rules' street key (number, directions, street, suffix, ZIP) of a parcel that is a home, from its 2026 roll
 * lines; null for a parcel that is not a home (land, vacant, common areas), has no house number or does not parse.
 * split.mjs counts homes per key over the whole county (homes_at_street_address): siteAddress counts the homes that share
 * a street address with no unit (no unit is required of them; see siteAddress).
 */
export function homeKey(roll2026) {
  const p1 = records(roll2026, '00001')[0];
  const use = p1 ? str(p1[R1.use]) : null;
  const type = (use && /^\d{4}$/.test(use) && TYPE[use.slice(0, 2)]) || 'LandParcel';
  if (!isHome({ propertyType: type })) return null;
  const parts = siteParts(roll2026);
  if (!parts?.number || /^0+$/.test(parts.number)) return null;
  const r = parseAddress(siteLine({ ...parts, unit: null }), { city: parts.city, state: 'FL' });
  if (r.status !== 'parsed') return null;
  const f = r.fields;
  return [f.street_number, f.street_pre_directional_text, f.street_name, f.street_suffix_type, f.street_post_directional_text, f.postal_code].map((x) => x ?? '').join('|');
}
// A designator word counts only when a space or '#' follows it ("PH-1" is a unit value, not PH + "-1").
const UNIT_WORD = /^(?:(?:APT|APARTMENT|UNIT|STE|SUITE|LOT|LT|TRLR|BLDG|RM|ROOM|SPC|SPACE|FL|FLOOR|PH|DEPT)(?:\s+#?|\s*#)\s*|#\s*)/i;
// A LandParcel whose site address names a street but no house number (or house number 0) is written with
// street_number null, which the lexicon's property_has_address rule allows only for a LandParcel (Mykyta, 18 Dec: such
// parcels are published with the parts that are known, option A). Anything else the rules cannot repair is not
// written (counted as address_repair_reason_*): lexicon #238 makes property_has_address required, so that County
// group does not validate. No address part is invented. normalized_address has no township / range / section / block
// / lot: lexicon #238 moved them to location.
const DIRECTION_WORD = { NORTH: 'N', SOUTH: 'S', EAST: 'E', WEST: 'W', NORTHEAST: 'NE', NORTHWEST: 'NW', SOUTHEAST: 'SE', SOUTHWEST: 'SW' };
/**
 * The roll states the street's parts on their own (00004: direction, name, type). When it has no direction and its
 * street name begins with a direction word ("SOUTH BEACH" PKWY, "WEST VIRGINIA" AVE), the word is part of the name: a
 * split that read it as the pre-direction (S + BEACH) is written the way the roll's parts have it (no direction, name
 * SOUTH BEACH). Only that one difference is taken from the roll; any other disagreement is still refused below.
 */
export function nameAsTheRollHasIt(f, parts) {
  // The roll states the name with an empty type field ("LAUREL GROVE", "WALNUT BEND", "HINELY LANE"): its last word is
  // part of the name, not a street type. A split that read that word as the suffix (name LAUREL, suffix Grv) is written
  // the way the roll's parts have it (name LAUREL GROVE, no suffix). Only when the roll name is exactly the split's name
  // plus that one word; any other disagreement is still refused in siteAddress.
  if (parts && parts.name && !parts.type && f.street_name && f.street_suffix_type) {
    const words = up(parts.name).split(' ');
    const split = [f.street_pre_directional_text, f.street_name, f.street_suffix_type, f.street_post_directional_text].filter(Boolean).map(up).join(' ');
    // only a split the roll's name already disagrees with ("LAUREL GRV" vs LAUREL GROVE); "MAIN ST" stays name MAIN, suffix St
    if (words.length >= 2 && words.slice(0, -1).join(' ') === up(f.street_name) && !split.includes(up(parts.name))) f = { ...f, street_name: up(parts.name), street_suffix_type: null };
  }
  if (!parts || parts.dir || !parts.name || !f.street_pre_directional_text || !f.street_name) return f;
  const [word, ...rest] = up(parts.name).split(' ');
  if (!rest.length || DIRECTION_WORD[word] !== up(f.street_pre_directional_text) || rest.join(' ') !== up(f.street_name)) return f;
  return { ...f, street_pre_directional_text: null, street_name: `${word} ${f.street_name}` };
}
// A unit is required exactly where the lexicon's property_has_address rule (property_to_normalized_address) requires one:
// property_type Unit, a condo-like ownership_estate_type, or structure_form ApartmentUnit / Loft. Two or more homes
// sharing one street address (homesAtStreetAddress, counted county-wide by split.mjs) no longer make a unit required:
// the roll states no unit for them and the lexicon asks for none, so their address is written as the roll gives it
// (counted as address_street_address_shared_by_homes).
export function siteAddress(parts, prop, req, stats, homesAtStreetAddress = 1) {
  // The unit is a field of its own in the roll: give it a designator so the parser cannot read a unit "N" as a
  // post-direction (the Seed's own text format is unchanged).
  const srcUnit = parts?.unit ? parts.unit.replace(UNIT_WORD, '').trim() || null : null;
  const withUnit = parts && parts.unit ? { ...parts, unit: UNIT_WORD.test(parts.unit) ? parts.unit : `UNIT ${parts.unit}` } : parts;
  const line = siteLine(withUnit);
  if (!line) { bump(stats, 'address_repair_reason_NO_ADDRESS_TEXT'); return null; }
  let parsed = parseAddress(line, { city: parts.city, state: 'FL' });
  // the rules parse a house number first: a street-only address is parsed behind a stand-in "1" that is removed again
  let streetOnly = false;
  if (parsed.status === 'reason' && parsed.reason === 'NO_HOUSE_NUMBER' && prop.property_type === 'LandParcel' && (!parts.number || /^0+$/.test(parts.number))) {
    const q = parseAddress(siteLine({ ...withUnit, number: '1' }), { city: parts.city, state: 'FL' });
    if (q.status === 'parsed' && q.fields.street_number === '1' && q.fields.street_name) { parsed = { ...q, fields: { ...q.fields, street_number: null } }; streetOnly = true; }
  }
  let reason = parsed.status === 'parsed' ? null : parsed.reason;
  const needsUnit = unitRequired({ propertyType: prop.property_type, ownershipEstateType: prop.ownership_estate_type, structureForm: prop.structure_form, homesAtStreetAddress: 1 });
  if (!reason && needsUnit && !parsed.fields.unit_identifier) reason = 'UNIT_REQUIRED_NOT_FOUND';
  if (!reason && homesAtStreetAddress > 1 && !parsed.fields.unit_identifier) bump(stats, 'address_street_address_shared_by_homes');
  if (reason) { bump(stats, `address_repair_reason_${reason}`); return null; }
  const f = nameAsTheRollHasIt(parsed.fields, parts);
  const nameParts = [parts.dir, parts.name, parts.type].filter(Boolean).map(up).join(' ');
  const gotStreet = [f.street_pre_directional_text, f.street_name, f.street_suffix_type, f.street_post_directional_text].filter(Boolean).map(up).join(' ');
  if ((!streetOnly && up(f.street_number) !== up(parts.number)) || (srcUnit && up(f.unit_identifier) !== up(srcUnit)) || !up(gotStreet).includes(up(parts.name).replace(/\bU S\b/g, 'US'))
    || gotStreet.replace(/\s+/g, '').length > nameParts.replace(/\s+/g, '').length + 2) {
    bump(stats, 'address_repair_reason_DISAGREES_WITH_SOURCE_PARTS'); return null;
  }
  const out = { ...f };
  if (!out.postal_code && parts.zip) out.postal_code = parts.zip;
  if (!out.plus_four_postal_code && parts.plus4 && !schemaProblem({ ...out, plus_four_postal_code: parts.plus4 })) out.plus_four_postal_code = parts.plus4;
  for (const [k, v] of [['city_name', parts.city], ['state_code', 'FL']]) if (!out[k] && v && !schemaProblem({ ...out, [k]: v })) out[k] = v;
  if (schemaProblem(out)) { bump(stats, 'address_repair_reason_SCHEMA_PATTERN_FAIL'); return null; }
  bump(stats, 'address_repaired');
  if (streetOnly) bump(stats, 'address_repaired_land_street_only');
  return { source_http_request: req, ...out, county_name: 'Duval', country_code: 'US', route_number: null };
}

/** The property's location (lexicon #238): section / township / range of roll 00001, as the Seed writes them; no block. */
export function locationRecord(p1, req) {
  const sec = str(p1[R1.section]), twp = str(p1[R1.township]), rng = str(p1[R1.range]);
  const twpM = twp?.match(/^(\d{1,2})([NS])$/);
  return {
    source_http_request: req,
    township: twpM ? `${twpM[1].padStart(2, '0')}${twpM[2]}` : null,
    range: rng || null,
    section: sec && /^\d+$/.test(sec) && Number(sec) > 0 ? String(Number(sec)) : null,
    block: null,
  };
}

// The owners' mailing address as a lexicon normalized_address (lexicon #238: the County group has no unnormalized
// address class). The street lines are split by the synced _shared/address-repair rules (with the mailing city and
// state as hints); a line they cannot split (a PO box, a care-of line, a foreign address) keeps its street parts
// null. The city, state and ZIP fields fill what the line did not give, each only when it passes the lexicon pattern.
// The roll has no country field: country_code stays null. Nothing is invented; with no part known nothing is written.
export function mailingAddress({ lines, city, state, zip }, stats = {}) {
  const C = str(city) ? str(city).toUpperCase() : null, S = str(state) ? str(state).toUpperCase() : null;
  const Z = zip5(zip);
  const ls = lines.map(str).filter(Boolean);
  const tail = [C, [S, Z].filter(Boolean).join(' ') || null].filter(Boolean).join(' ');
  let f = null;
  for (const l of [ls.join(' '), ...ls]) {
    if (!l || f) continue;
    const q = parseAddress([l, tail].filter(Boolean).join(' '), { city: C, state: S });
    if (q.status === 'parsed') f = { ...q.fields };
  }
  bump(stats, f ? 'mailing_address_street_split' : 'mailing_address_street_not_split');
  const out = {
    street_number: null, street_pre_directional_text: null, street_name: null, street_suffix_type: null,
    street_post_directional_text: null, unit_identifier: null, city_name: null, state_code: null, postal_code: null,
    plus_four_postal_code: null, ...(f || {}),
  };
  for (const [k, v] of [['city_name', C], ['state_code', S], ['postal_code', Z]]) if (!out[k] && v && !schemaProblem({ ...out, [k]: v })) out[k] = v;
  if (!Object.values(out).some((v) => v != null)) { bump(stats, 'mailing_address_not_written_nothing_known'); return null; }
  return { ...out, country_code: null, route_number: null };
}

// ===================================== County group =====================================
/**
 * One parcel's County group from its raw records.
 *  prop   captures.json `property` ({ key, seed: { parcel_identifier, request } })
 *  roll   captures/appraiser-roll.json; sales: captures/appraiser-sales.json
 *  urls   { roll_2026, roll_2025, sales }: each file's download URL (from its capture receipt)
 * Returns { entities: [{name, obj}], relationships: [{type, name, from, to}], stats }. The Seed's entity "parcel"
 * (written by the split, linked here, never rewritten); the Seed's "address" is no class of the County group since
 * lexicon #238.
 */
export function buildGroup(prop, roll, sales, urls, stats = {}, geometry = null, seedRequest = null) {
  const entities = []; const relationships = []; const rc = {};
  const ent = (name, obj) => { entities.push({ name, obj }); return name; };
  const rel = (type, from, to) => { rc[type] = (rc[type] || 0) + 1; relationships.push({ type, name: `relationship_${type}_${rc[type]}`, from, to }); };
  const id = prop.key;
  const lines = roll?.roll_2026 ?? [];
  const p1 = records(lines, '00001')[0];
  // mapped work: note(entity, fields, key, lineIndexes) = the fields were read from those lines of the capture's `key`
  // (roll_2026, roll_2025: appraiser-roll; sales: appraiser-sales). A line is one source unit.
  const mapped = [];
  const note = (entity, fields, key, idx) => {
    for (const r of idx) { const i = typeof r === 'number' ? r : r?.line; if (i != null) mapped.push({ entity, capture: key === 'sales' ? SALES : ROLL, path: [key, i], fields }); }
  };
  const at = (key, type) => recsAtRoll(roll?.[key], type);
  const r26 = (type) => at('roll_2026', type);
  if (!p1) throw new Error(`${id}: no 2026 roll record 00001`);
  const reqOf = (k) => (urls[k] ? requestOf(urls[k]) : null);
  const rollReq = reqOf('roll_2026');
  if (!rollReq) throw new Error(`${id}: no download request for the 2026 roll`);
  const base = { source_http_request: rollReq };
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
  {
    const p1At = r26('00001').slice(0, 1);
    const b5 = r26('00005').sort((a, b) => Number(a.f[R5.bldg]) - Number(b.f[R5.bldg]));
    note(p, ['property_type', 'property_usage_type', 'ownership_estate_type', 'build_status', 'subdivision'], 'roll_2026', p1At);
    if (!(code && VACANT.has(code))) note(p, ['build_status'], 'roll_2026', b5);
    note(p, ['property_structure_built_year', 'property_effective_built_year'], 'roll_2026', b5.slice(0, 1));
    note(p, ['livable_floor_area'], 'roll_2026', b5);
    note(p, ['number_of_units'], 'roll_2026', r26('00007').filter((r) => str(r.f[3]) === 'RM'));
    note(p, ['property_legal_description_text'], 'roll_2026', r26('00002'));
    note(p, ['zoning'], 'roll_2026', r26('00012').filter((r) => str(r.f[R12.zoning])).slice(0, 1));
  }

  // ---------- parcel boundaries (registered-geometry: the published County group's geometry, verbatim) ----------
  // The DCPAO files have no geometry. The boundaries published on Atlas are carried over unchanged but for
  // request_identifier (gone in lexicon #225) and source_http_request (a link since #225), so their CIDs are new ones;
  // a parcel the published group did not have gets none.
  (geometry?.geometries ?? []).forEach(({ entity: { request_identifier, ...x } }, i) => rel('parcel_has_geometry', 'parcel', ent(`geometry_${i + 1}`, x)));
  bump(stats, geometry?.geometries?.length ? 'geometry_registered' : 'geometry_none');

  // ---------- address_1 (structured site address) ----------
  const parts = siteParts(lines);
  // A parcel the appraiser marks confidential (Florida public-records exemption, 00001 field 6 = Y) gets no owner, no
  // mailing address and no structured site address, as the statewide conversion did for withheld rows.
  const confidential = isConfidential(lines);
  if (confidential) bump(stats, 'confidential_parcel_owner_and_address_withheld');
  const site = confidential ? null : siteAddress(parts, propObj, rollReq, stats, prop.homes_at_street_address ?? 1);
  if (site) {
    rel('property_has_address', p, ent('address_1', site));
    // every part comes from the primary site-address record; county_name, state_code and country_code are fixed
    note('address_1', Object.keys(site).filter((k) => !['county_name', 'state_code', 'country_code', 'source_http_request'].includes(k)), 'roll_2026', r26('00004').slice(0, 1));
  } else bump(stats, confidential ? 'property_has_address_not_linked_confidential' : 'property_has_address_not_linked');
  // ---------- location (lexicon #238): section / township / range of roll 00001 ----------
  rel('property_has_location', p, ent('location', locationRecord(p1, rollReq)));
  note('location', ['section', 'township', 'range'], 'roll_2026', r26('00001').slice(0, 1));

  // ---------- lot ----------
  const sqft = num(f1('landSqft'));
  if (sqft != null && Math.round(sqft) >= 1) {
    const acres = Math.round((sqft / 43560) * 1e4) / 1e4;
    rel('property_has_lot', p, ent('lot', { ...base, ...nulls(LOT_NULLS), lot_area_sqft: Math.round(sqft), lot_size_acre: acres, lot_type: acres > 0.25 ? 'GreaterThanOneQuarterAcre' : 'LessThanOrEqualToOneQuarterAcre' }));
    note('lot', ['lot_area_sqft', 'lot_size_acre', 'lot_type'], 'roll_2026', r26('00001').slice(0, 1));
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
    note(`tax_${tn + 1}`, ['property_assessed_value_amount', 'property_building_amount', 'property_market_value_amount', 'school_taxable_value_amount',
      'property_taxable_value_amount', 'county_taxable_value_amount'], key, at(key, '00001').slice(0, 1));
    note(`tax_${tn + 1}`, ['property_land_amount'], key, at(key, '00012')); // tax_year: the roll's year, not a value in it
    rel('property_has_tax', p, ent(`tax_${++tn}`, {
      source_http_request: reqOf(key), tax_year: year,
      property_assessed_value_amount: vals.assessed, property_building_amount: vals.building, property_market_value_amount: vals.market,
      school_taxable_value_amount: vals.school, property_taxable_value_amount: vals.taxable, county_taxable_value_amount: vals.taxable,
      ...(land != null ? { property_land_amount: land } : {}), ...TAX_NULLS,
    }));
  }

  // ---------- sales history and deeds (sales file, record 00003) ----------
  const salesReq = reqOf('sales');
  const seen = new Set(); const transfers = [];
  const saleLines = saleLineIndexes(sales?.sales);
  for (const [ri, line] of saleRecords(sales?.sales).entries()) {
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
    // Book or page 99999 is the appraiser's "unknown": no deed is written from it.
    const known = (v) => (v && !/^9{5,}$/.test(v) ? v : null);
    const book = known(strip0(s('book'))), page = known(strip0(s('page')));
    if ([strip0(s('book')), strip0(s('page'))].some((v) => v && /^9{5,}$/.test(v))) bump(stats, 'deed_book_page_unknown');
    const deed = book && page ? { book, page, ...(ins && DEED_TYPE[ins] ? { deed_type: DEED_TYPE[ins] } : {}) } : null;
    if (deed && !deed.deed_type) bump(stats, `deed_type_unmapped_${ins || 'blank'}`);
    if (!date && price == null && !deed) { bump(stats, 'sale_skip_empty'); continue; }
    transfers.push({ date, price, deed, lines: saleLines[ri] });
  }
  const ownerRecs = confidential ? [] : r26('00003').sort((a, b) => Number(a.f[2]) - Number(b.f[2]));
  const owners = ownerRecs.map(({ f }) => f.slice(3).join('|'));
  const parsed = []; const parsedLines = [];
  for (const [k, raw] of owners.entries()) {
    const o = owner(ownerLine(raw));
    bump(stats, `owner_${o?.kind ?? (str(raw) ? 'unparsed' : 'none')}`);
    const same = o ? parsed.findIndex((x) => JSON.stringify(x) === JSON.stringify(o)) : -1;
    if (o && same < 0) { parsed.push(o); parsedLines.push([ownerRecs[k].line]); } else if (o) parsedLines[same].push(ownerRecs[k].line);
  }
  // The current owners go on the newest dated transfer; with no dated transfer, on one undated transfer (as the
  // statewide conversion did), so that the owners are kept.
  let ownerIdx = -1;
  transfers.forEach((t, i) => { if (t.date && (ownerIdx < 0 || t.date > transfers[ownerIdx].date)) ownerIdx = i; });
  if (ownerIdx < 0 && parsed.length) { transfers.push({ date: null, price: null, deed: null }); ownerIdx = transfers.length - 1; bump(stats, 'owner_on_undated_transfer'); }
  const shNames = transfers.map((t, i) => {
    const sh = ent(`sales_history_${i + 1}`, { source_http_request: salesReq, ownership_transfer_date: t.date, ...(t.price != null ? { purchase_price_amount: t.price } : {}) });
    rel('property_has_sales_history', p, sh);
    if (t.lines) note(sh, null, 'sales', t.lines);
    if (t.deed) { rel('sales_history_has_deed', sh, ent(`deed_${i + 1}`, { source_http_request: salesReq, ...t.deed })); note(`deed_${i + 1}`, null, 'sales', t.lines); }
    return sh;
  });
  bump(stats, `transfers_${transfers.length > 20 ? '20+' : transfers.length}`);

  // ---------- owners and their mailing address (roll 00003, 00001) ----------
  const mailStreet = [f1('mail1'), f1('mail2')].filter(Boolean);
  const mailRec = mailStreet.length ? mailingAddress({ lines: mailStreet, city: f1('mailCity'), state: f1('mailState'), zip: f1('mailZip') }, stats) : null;
  const mail = mailRec ? { ...base, ...mailRec } : null;
  let mailName = null; let pn = 0, cn = 0;
  for (const [k, o] of parsed.entries()) {
    const name = o.kind === 'company' ? `company_${++cn}` : `person_${++pn}`;
    note(name, null, 'roll_2026', parsedLines[k]);
    ent(name, o.kind === 'company'
      ? { ...base, name: o.name, sunbiz_document_number: null }
      : { ...base, first_name: o.first_name, last_name: o.last_name, middle_name: o.middle_name, prefix_name: null, suffix_name: o.suffix_name, birth_date: null, us_citizenship_status: null, veteran_status: null });
    rel(`sales_history_has_${o.kind}`, shNames[ownerIdx], name);
    if (mail) {
      if (!mailName) note('mailing_address_1', null, 'roll_2026', r26('00001').slice(0, 1));
      mailName ??= ent('mailing_address_1', mail); rel(`${o.kind}_has_mailing_address`, name, mailName);
    }
  }

  // ---------- structure ----------
  // ---------- structure, utility, layout (building section of the page handler) ----------
  {
    const bg = buildingGroup(lines, base, propObj.property_usage_type, { property: p, maxFiles: Math.max(0, OUTPUT_FILE_LIMIT - 10 - entities.length - relationships.length) });
    for (const e of bg.entities) ent(e.name, e.obj);
    for (const r of bg.relationships) rel(r.type, r.from, r.to);
    for (const m of bg.mapped) for (const [field, idx] of Object.entries(m.src || {})) note(m.entity, [field], 'roll_2026', idx);
    bump(stats, 'building_tier_' + bg.stats.tier);
  }
  // the Seed's request: the input's source_http_request.json, else the one the split wrote in captures.json
  return { ...linkRequests({ entities, relationships }, seedRequest || prop.seed.request), stats, mapped };
}

// ===================================== source requests (lexicon #225) =====================================
// An entity's request is not one of its fields since lexicon #225: linkRequests() writes each distinct request once
// as source_http_request_<n> and links every entity to its request with <class>_has_source_http_request. The Seed's
// entity parcel (and property when the input has a registered property Seed) is linked to the Seed's
// request, the input's source_http_request.json.
// address_1, mailing_address_1: lexicon #238 replaced the address class with normalized_address
const REQUEST_CLASSES = new Set(['company', 'deed', 'geometry', 'layout', 'location', 'lot', 'normalized_address', 'parcel', 'person', 'property',
  'sales_history', 'structure', 'tax', 'utility']);
export function requestClassOf(name) {
  const base = name.replace(/(_\d+)+$/, '');
  const cls = /address/.test(base) ? 'normalized_address' : base.replace(/^(geometry|company|person)_.*$/, '$1');
  if (!REQUEST_CLASSES.has(cls)) throw new Error(`no source_http_request relationship for entity ${name}`);
  return cls;
}
// seedNames: the Seed's entities linked from the County group; since lexicon #238 only its parcel (the Seed's
// unnormalized address has no class in the County group and stays in the Seed only)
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

// ===================================== mapped work (elephant-cli package --record-work) =====================================
// buildGroup's `mapped` notes where each written field was read: {entity, capture, path (keys from the capture's root:
// a roll or sales line), fields (null: every field)}. The handler hands each noted field that has a value to ctx.map,
// which records the source units under the path as that field's mapped work (only with --record-work; otherwise it
// records nothing). The written values never come from map. Fixed values, the tax year, the Seed, the published
// boundaries (registered-geometry: the registered Seeds lookup, not the appraiser's files) and the
// source_http_request entities (the lexicon has no source_http_request_has_work) are not noted.
export const classOfName = (name) => { const b = name.replace(/(_\d+)+$/, ''); return /(^|_)address$/.test(b) ? 'normalized_address' : b; };
export function mapNoted(map, entities, notes) {
  if (typeof map !== 'function' || !notes || !notes.length) return 0;
  const byName = new Map(entities.map((e) => [e.name, e.obj]));
  const done = new Set(); let n = 0;
  for (const { entity, capture, path, fields, except = [] } of notes) {
    const obj = byName.get(entity);
    if (!obj) continue;
    const cls = classOfName(entity);
    for (const field of fields || Object.keys(obj).filter((k) => !except.includes(k))) {
      const v = obj[field];
      if (v == null || v === '' || (Array.isArray(v) && !v.length)) continue;
      const key = JSON.stringify([capture, path, entity, field]);
      if (done.has(key)) continue;
      done.add(key); n++;
      map(capture, path, cls === entity.replace(/(_\d+)+$/, '') ? { entity, field } : { entity, field, class: cls });
    }
  }
  return n;
}

export async function handler(ctx) {
  if (!ctx.input.parcel || !ctx.input.parcel.parcel_identifier) throw new Error('input has no parcel.json with a parcel_identifier');
  const meta = ctx.input.captures || {};
  const listed = (meta.captures || []).map((c) => c.name);
  const prop = meta.property;
  if (!prop || !prop.seed) throw new Error('captures.json has no property description: this zip was not written by duval/bulk/split.mjs (re-split the parcel before rerunning it)');
  const pid = ctx.input.parcel && ctx.input.parcel.parcel_identifier;
  if (prop.seed.parcel_identifier !== pid) throw new Error(`captures.json is for ${prop.seed.parcel_identifier}, not ${pid}`);
  const read = async (name) => {
    if (!listed.includes(name)) return null;
    const c = JSON.parse(await ctx.readCapture(name));
    if (c.parcel_identifier !== prop.key) throw new Error(`capture ${name} is for ${c.parcel_identifier}, not ${prop.key}`);
    return c;
  };
  const roll = await read(ROLL);
  const sales = await read(SALES);
  const geometry = await read(GEOMETRY);
  const pv = meta.provenance || {};
  const urls = { roll_2026: pv[ROLL]?.roll_2026?.request_url ?? null, roll_2025: pv[ROLL]?.roll_2025?.request_url ?? null, sales: pv[SALES]?.sales?.request_url ?? null };
  const { entities, relationships, stats, mapped } = buildGroup(prop, roll, sales, urls, {}, geometry, ctx.input.source_http_request || null);
  // `elephant-cli transform` stages no Seed: the handler writes the parcel entity the group links (the input's parcel.json,
  // unchanged), so every parcel_identifier in the group is the input's.
  await ctx.writeJson('parcel', ctx.input.parcel);
  for (const e of entities) await ctx.writeJson(e.name, e.obj);
  for (const r of relationships) await ctx.writeRelationship(r);
  mapNoted(ctx.map, entities, mapped);
  if (ctx.logger && ctx.logger.info) ctx.logger.info(JSON.stringify({ parcel: prop.key, stats }));
}
