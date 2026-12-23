// Wake County, NC (wake-nc): per-parcel County handler for `elephant-cli package`, from the raw Wake County files
// archived in Oracle prepare (see README.md). Self-contained ES module: no network, no filesystem, no imports.
// Reads nothing of the published Atlas group but what the split put in the zip from the registered Seeds lookup.
//
// Input (one zip per property, written by split.mjs):
//   parcel.json, address.json   the Seed (seedFiles below; the rules of the published conversion)
//   captures.json               { captures: [{name, path}], provenance: { <source>: {...} }, property: {...} }
//   captures/gis-parcels.json   { parcel_identifier, hub: [CSV row], layer: [{page, request, attributes}], features: [{source_url, feature}] }
//   captures/cama.json          { parcel_identifier, cards: [711-char extract line], bills: [853-char bill line],
//                                 roll_2023: [CSV row], roll_2019: [CSV row], qualified_sales: [xlsx row] }
//   captures/registered-seeds.json  { parcel_identifier, geometry: [published geometry object] } (only when the
//                                 published group has a boundary for this property)
//
// Rules ported from the published conversion (wake/transform/county/transform.mjs, assessor.mjs, add_sales.py,
// add_owners.py, add_rolls_tax.py; Atlas NC/wake). Nothing the sources do not state is inferred.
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

/** Whether a property (property_type, ownership_estate_type, structure_form) needs a unit on its address. */
export const needsUnitOf = (p) => unitRequired({ propertyType: p.property_type, ownershipEstateType: p.ownership_estate_type, structureForm: p.structure_form, homesAtStreetAddress: 1 });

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
 * Option A (18 Dec 2026): a parcel whose site address has no house number is still published with the parts the
 * source gives. The lexicon accepts that only for a LandParcel with a street name, so only that case is written:
 * the shared rules parse the street part (they need a leading house number to split the line, so "1" stands in for the
 * missing one while parsing and is never written), and street_number is null. Returns the parsed fields or null.
 */
export function streetWithoutNumber(text, hint) {
  const t = text == null ? '' : String(text).trim().replace(/^0+\s+/, ''); // "0 MAIN ST": a no-number situs
  if (!t || /^\d/.test(t)) return null;
  const p = parseAddress(`1 ${t}`, hint);
  if (p.status !== 'parsed' || !p.fields.street_name) return null;
  return { ...p.fields, street_number: null };
}

/**
 * An owner's mailing address as a normalized_address: the street line split by the shared rules, the city, state and
 * ZIP from the source's own columns. null when the line does not parse to a street address (a PO box, a foreign or
 * unreadable address): normalized_address has no field for those, so they are not written (counted in stats).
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

/**
 * Owner mailing address as a normalized_address from the source's address lines (GIS ADDR1..ADDR3 or the extract's
 * mail1..mail3; lines: [{ text, at }], empty ones left out): the last line is "<CITY> <ST> <ZIP>", the one line before it
 * the street, split by the shared rules. Several street lines (care-of and street), a last line that is not a US city,
 * state and ZIP, a PO box or a street the rules cannot parse are not written (counted in the stats).
 * -> { fields, from } or null.
 */
export function mailingOfLines(lines, stats = {}) {
  if (!lines.length) return null;
  const last = lines[lines.length - 1];
  const m = /^(.*?)[\s,]+([A-Z]{2})\s+(\d{5})(?:-?(\d{4}))?$/.exec(String(last.text).toUpperCase().replace(/\s+/g, ' ').trim());
  if (!m) { bump(stats, 'mailing_address_not_written_NO_CITY_STATE_ZIP_LINE'); return null; }
  const streets = lines.slice(0, -1);
  if (!streets.length) { bump(stats, 'mailing_address_not_written_NO_ADDRESS_TEXT'); return null; }
  if (streets.length > 1) { bump(stats, 'mailing_address_not_written_SEVERAL_LINES'); return null; }
  const fields = mailingNormalized({ street: streets[0].text, city: m[1], state: m[2], zip: m[3], zip4: m[4] || null }, stats);
  if (!fields) return null;
  const street = streets[0].at; const tail = last.at;
  return { fields, from: { street_number: street, street_pre_directional_text: street, street_name: street, street_suffix_type: street,
    street_post_directional_text: street, unit_identifier: street, city_name: tail, state_code: tail, postal_code: tail, plus_four_postal_code: tail } };
}

export const CAMA = 'cama';
export const GIS = 'gis-parcels';
export const REG = 'registered-seeds';
export const AP = 'gis-address-points';
export const LAYER_URL = 'https://maps.wakegov.com/arcgis/rest/services/Property/Parcels/MapServer/0/query';
export const PAGE_SIZE = 2000;
export const TEST_REID = '0888800'; // REIDs from here on are TEST / "VARIOUS <town>" placeholder accounts

// ===================================== small helpers =====================================
const str = (v) => (v == null ? null : String(v).replace(/\s+/g, ' ').trim() || null);
const num = (v) => { const s = str(v); if (s == null || !/^-?\d+(\.\d+)?([eE][+-]?\d+)?$/.test(s)) return null; const n = Number(s); return Number.isFinite(n) ? n : null; };
const money = (v) => (num(v) != null && num(v) >= 0 ? Math.round(num(v) * 100) / 100 : null);
const titleCase = (s) => s.toLowerCase().replace(/(^|[ \-',.])([a-z])/g, (_, p, c) => p + c.toUpperCase());
const nulls = (keys) => Object.fromEntries(keys.map((k) => [k, null]));
const bump = (stats, key, n = 1) => { stats[key] = (stats[key] || 0) + n; };
const TODAY = '2026-11-26'; // capture date of the extract, the rolls and the bills: later dates are not real transfers
const isoOk = (d) => (d && /^\d{4}-\d\d-\d\d$/.test(d) && d >= '1800-01-01' && d <= TODAY && !Number.isNaN(Date.parse(d)) ? d : null);
// Hub CSV dates: "2024/12/16 00:00:00+00"; ArcGIS GeoJSON dates: epoch milliseconds.
export const hubDate = (v) => {
  if (v == null || v === '') return null;
  if (typeof v === 'number') return Number.isFinite(v) ? new Date(v).toISOString().slice(0, 10) : null;
  const m = String(v).match(/^(\d{4})\/(\d\d)\/(\d\d)/);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
};
// Excel serial day -> ISO date
export const serialDate = (v) => {
  const s = str(v);
  if (!s || !/^\d+(\.0+)?$/.test(s) || Number(s) <= 0) return null;
  return new Date(Date.UTC(1899, 11, 30) + Number(s) * 86400000).toISOString().slice(0, 10);
};

// ===================================== raw record layouts =====================================
// Real estate extract RealEstData<MMDDYYYY>.txt: one 711-character line per building card (Record Layout as of
// 1/14/2019; positions 1-based [start, width]).
export const CARD = {
  owner1: [1, 35], owner2: [36, 35], mail1: [71, 35], mail2: [106, 35], mail3: [141, 35],
  reid: [176, 7], card: [183, 3], cards: [186, 3], stnum: [189, 6], stpre: [195, 2], stname: [197, 25], stype: [222, 4],
  stsuf: [226, 2], stmisc: [230, 5], landSalePrice: [239, 12], landSaleDate: [251, 10], acres: [266, 8], saleTotal: [274, 11],
  saleDate: [285, 10], bldg: [295, 11], land: [306, 11], pin: [317, 19], billing: [345, 1], desc: [346, 40], landClass: [386, 1],
  deedBook: [387, 6], deedPage: [393, 6], deedDate: [399, 10], yearBuilt: [456, 4], units: [466, 6], heated: [472, 11],
  style: [511, 1], city: [612, 3], typeUse: [654, 3], zip: [707, 5],
  // building detail of the card (same layout)
  utilities: [483, 3], storyHeight: [510, 1], foundation: [512, 1], extWall: [515, 1], heat: [527, 1], air: [530, 1], bath: [533, 1],
  bathFixtures: [534, 3],
};
export const cardField = (line, k) => line.slice(CARD[k][0] - 1, CARD[k][0] - 1 + CARD[k][1]);
// Tax bill file Real_Estate_Full853_<MMDDYYYY>.txt: one 853-character line per bill (0-based [offset, width]).
export const BILL = {
  account: [8, 10], tax_year: [18, 4], year_for: [22, 4], billing_type: [26, 6], reid: [122, 7], building_value: [598, 11],
  land_value: [609, 11], tax_relief_value: [628, 12], total_real_value: [662, 11], net_billable_value: [684, 11], total_billed: [793, 12],
};
export const billField = (line, k) => line.slice(BILL[k][0], BILL[k][0] + BILL[k][1]);

/** "1714.09 05 9993 000" -> { pin: "1714059993", ext: "000" } */
export function cardPin(line) {
  const m = str(cardField(line, 'pin'))?.match(/^(\d{4})\.\d\d (\d\d) (\d{4}) (\d{3})$/);
  return m ? { pin: m[1] + m[2] + m[3], ext: m[4] } : null;
}

// ===================================== Seed =====================================
/** The GeoJSON page request of the published conversion (MapServer layer 0, ordered by OBJECTID, 2,000 per page). */
export function layerPageRequest(offset) {
  return {
    method: 'GET', url: LAYER_URL,
    multiValueQueryString: {
      f: ['geojson'], orderByFields: ['OBJECTID'], outFields: ['*'], outSR: ['4326'], resultOffset: [String(offset)],
      resultRecordCount: [String(PAGE_SIZE)], returnGeometry: ['true'], where: ['1=1'],
    },
  };
}

const CITY = { ANG: 'ANGIER', APE: 'APEX', CAR: 'CARY', CLA: 'CLAYTON', DUR: 'DURHAM', FUQ: 'FUQUAY-VARINA', GAR: 'GARNER', HOL: 'HOLLY SPRINGS', KNI: 'KNIGHTDALE', MOR: 'MORRISVILLE', RAL: 'RALEIGH', ROL: 'ROLESVILLE', WAK: 'WAKE FOREST', WEN: 'WENDELL', ZEB: 'ZEBULON' };

/** Site address of a GIS row (hub CSV row or GeoJSON feature properties), as transform.mjs composes it. */
export function gisSite(p) {
  const street = str(p.SITE_ADDRESS), city = str(p.CITY_DECODE), zip = str(p.ZIPNUM);
  return {
    unnormalized_address: street ? [street, city, ['NC', zip].filter(Boolean).join(' ')].filter(Boolean).join(', ') : null,
    ...(street ? { state_code: 'NC', country_code: 'US' } : {}),
    ...(street && city && /^[A-Z\s\-']+$/.test(city) ? { city_name: city } : {}),
    ...(street && zip && /^\d{5}$/.test(zip) ? { postal_code: zip } : {}),
    ...(city ? { municipality_name: city } : {}),
  };
}

/** Site address of an extract card, as assessor.mjs composes it (number, prefix, name, type, suffix, misc). */
export function cardSite(line, stats = {}) {
  const f = (k) => str(cardField(line, k));
  const n = f('stnum');
  const street = [n && /^\d+$/.test(n) ? String(Number(n)) : n, f('stpre'), f('stname'), f('stype'), f('stsuf'), f('stmisc')].filter(Boolean).join(' ') || null;
  const cityCode = f('city'); const city = cityCode ? CITY[cityCode] ?? null : null;
  if (cityCode && !city) bump(stats, `city_code_unmapped_${cityCode}`);
  const zip = /^\d{5}$/.test(f('zip') ?? '') && f('zip') !== '00000' ? f('zip') : null; // 00000: the extract's no-ZIP value
  const has = !!(street && f('stname'));
  return {
    unnormalized_address: has ? [street, city, ['NC', zip].filter(Boolean).join(' ')].filter(Boolean).join(', ') : null,
    ...(has ? { state_code: 'NC', country_code: 'US' } : {}),
    ...(has && city ? { city_name: city } : {}),
    ...(has && zip ? { postal_code: zip } : {}),
    ...(city ? { municipality_name: city } : {}),
  };
}

/**
 * The Seed (parcel.json, address.json) of one property, as the published conversion wrote it but for the request
 * fields (lexicon #225: the Seed's request is `request`, which the split writes as source_http_request.json).
 *  kind 'gis'     a parcel of the Nov 2026 GIS layer: parcel and request identifier = PIN, request = its layer page
 *  kind 'account' an extract account with no published polygon: request identifier = REID, parcel identifier =
 *                 the PIN of the account's Parcel Identification, request = the extract download
 */
export function seedFiles(desc) {
  return {
    parcel: { parcel_identifier: desc.parcel_identifier },
    address: { unnormalized_address: null, ...desc.site },
    request: desc.request,
  };
}

// ===================================== classification (transform.mjs / assessor.mjs) =====================================
export const LAND_USAGE = {
  'Residential Less Than 10 Acres': 'Residential', 'Acres Greater Than 10 With House': 'Residential', 'Acre With Improvement, No House': 'Residential',
  Apartment: 'Residential', 'Condo Complex': 'Residential', 'Manufactured Home': 'Residential', HOA: 'ResidentialCommonElementsAreas',
  Commercial: 'Commercial', Industrial: 'Industrial', Agriculture: 'Agricultural', Horticulture: 'Agricultural', Forestry: 'TimberLand',
  'Golf Course': 'GolfCourse', Cemetery: 'MortuaryCemetery', 'Mobile Home Park': 'MobileHomePark', 'State Assessed': 'Utility',
  'Water/Sewer System': 'Utility', 'Retirement Home': 'Retirement', Condominium: 'Residential',
};
export const TYPE_USAGE = {
  CHURCH: 'Church', 'OFC GROSS': 'OfficeBuilding', 'HR OFFC': 'OfficeBuilding', 'MED OFC GROSS': 'MedicalOffice', RESTAURA: 'Restaurant',
  FASTFOOD: 'Restaurant', CAFETERI: 'Restaurant', 'BANK BLD': 'FinancialInstitution', 'DI BANK': 'FinancialInstitution', WAREHSE: 'Warehouse',
  'FLEX WHSE': 'Warehouse', 'BULK/DIST': 'Warehouse', MINIWHSE: 'Warehouse', 'LT MANUF': 'LightManufacturing', MANUF: 'HeavyManufacturing',
  'CHEM PLN': 'HeavyManufacturing', 'NBHD S/C': 'ShoppingCenterCommunity', 'COMM S/C': 'ShoppingCenterCommunity', 'REG MALL': 'ShoppingCenterRegional',
  'SUPR MKT': 'Supermarket', 'DEPT STR': 'DepartmentStore', 'CONV STORE': 'RetailStore', DRUGSTOR: 'RetailStore', 'DISC STR': 'RetailStore',
  'BULK RET': 'RetailStore', 'STR BLDG': 'RetailStore', 'SERV STA': 'ServiceStation', 'GAS ONLY': 'ServiceStation', 'CAR SALES': 'AutoSalesRepair',
  'SER GARG': 'AutoSalesRepair', 'SER GAR PREM': 'AutoSalesRepair', 'OIL CHG': 'AutoSalesRepair', 'SALE/SER': 'AutoSalesRepair', THEATRE: 'Theater',
  'DRIVE-IN': 'Theater', BOWLING: 'Entertainment', SKATERNK: 'Entertainment', ARENA: 'Entertainment', 'NURSG HM': 'SanitariumConvalescentHome',
  'REST HM': 'HomesForAged', 'H/M-LIMT': 'Hotel', 'H/M-ES': 'Hotel', 'H/M-FULL': 'Hotel', 'H/M-HR': 'Hotel', 'H/M-INDE': 'Hotel',
  FUNERAL: 'MortuaryCemetery', CLUB: 'ClubsLodges', 'BAR/CLUB': 'Entertainment', FRATRNTY: 'ClubsLodges', SORORITY: 'ClubsLodges',
  'TEL EXCH': 'TelecommunicationsFacility', 'POWER HS': 'Utility', 'TRK TERM': 'TransportationTerminal', 'FIRE STA': 'GovernmentProperty',
  'MUNC BLD': 'GovernmentProperty', 'POST OFC': 'GovernmentProperty', PRISON: 'GovernmentProperty', ARMORY: 'Military', LIBRARY: 'CulturalOrganization',
  MUSEUM: 'CulturalOrganization',
};
const GIS_RES_TYPE = {
  SINGLFAM: { property_type: 'SingleFamily' },
  TWOFAM: { property_type: '2Units', structure_form: 'Duplex', number_of_units_type: 'Two' },
  THREEFAM: { property_type: '3Units', structure_form: 'Triplex', number_of_units_type: 'Three' },
  FOURFAM: { property_type: '4Units', structure_form: 'Quadplex', number_of_units_type: 'Four' },
  MOBILE: { property_type: 'MobileHome', structure_form: 'MobileHome' },
  PREFAB: { property_type: 'ManufacturedHousing', structure_form: 'ManufacturedHousing' },
  'GRDN APT': { property_type: 'Apartment' }, 'ELEV APT': { property_type: 'Apartment' }, 'THSE APT': { property_type: 'Apartment' }, STUDENT: { property_type: 'Apartment' },
};
const GIS_STYLE = {
  Townhouse: { property_type: 'Townhouse', structure_form: 'TownhouseRowhouse', attachment_type: 'Attached' },
  Duplex: { property_type: 'Duplex', structure_form: 'Duplex' },
  'MANUF MULTI': { property_type: 'ManufacturedHousingMultiWide', structure_form: 'ManufacturedHousingMultiWide' },
  'MANUF SNGL': { property_type: 'ManufacturedHousingSingleWide', structure_form: 'ManufacturedHousingSingleWide' },
  MODULAR: { property_type: 'Modular', structure_form: 'Modular' },
  Ranch: { architectural_style_type: 'Ranch' }, Contemporary: { architectural_style_type: 'Contemporary' }, Colonial: { architectural_style_type: 'Colonial' },
};

/** GIS row -> property type / usage / structure facts (transform.mjs classify). */
export function classifyGis(p) {
  const land = str(p.LAND_CLASS_DECODE), use = str(p.TYPE_USE_DECODE), style = str(p.DESIGN_STYLE_DECODE);
  const bldg = num(p.BLDG_VAL);
  const usage = TYPE_USAGE[use] ?? LAND_USAGE[land] ?? (GIS_RES_TYPE[use] ? 'Residential' : null);
  const out = { property_usage_type: usage, property_type: 'LandParcel', structure: {} };
  if (land === 'Vacant' || (!use && bldg === 0)) out.property_type = 'VacantLand';
  Object.assign(out, GIS_RES_TYPE[use] ?? {});
  if (land === 'HOA' && !use) out.property_type = 'ResidentialCommonElementsAreas';
  const s = GIS_STYLE[style] ?? {};
  if (s.property_type && (GIS_RES_TYPE[use] || !use)) out.property_type = s.property_type;
  if (s.structure_form && (GIS_RES_TYPE[use] || !use)) out.structure_form = s.structure_form;
  if (s.architectural_style_type) out.structure.architectural_style_type = s.architectural_style_type;
  if (s.attachment_type) out.structure.attachment_type = s.attachment_type;
  if (land === 'Vacant') out.build_status = 'VacantLand';
  else if (bldg > 0 || use) out.build_status = 'Improved';
  // Unimproved vacant land and HOA common areas (no type-and-use, no building value) are land parcels: lexicon #238
  // deprecated the property_type values VacantLand and ResidentialCommonElementsAreas (current: LandParcel / Building /
  // Unit / ManufacturedHome), and its property_has_address rule lets only a LandParcel carry a street with no house
  // number (Option A). Nothing is lost: build_status keeps VacantLand and property_usage_type the use
  // (ResidentialCommonElementsAreas for HOA land). A vacant-classed parcel with a building keeps its type.
  if ((out.property_type === 'VacantLand' || out.property_type === 'ResidentialCommonElementsAreas') && !use && !(bldg > 0)) out.property_type = 'LandParcel';
  return out;
}

// Extract type-and-use code -> the GIS decode of the same code (assessor.mjs, checked on 439,427 accounts).
export const TYPE_USE = { '01': 'SINGLFAM', '02': 'TWOFAM', '03': 'THREEFAM', '04': 'FOURFAM', '05': 'MUTFAM', '06': 'RES/BUS', '07': 'GRDN APT', '08': 'THSE APT', '09': 'ELEV APT', '10': 'COMRMHSE', 11: 'BANK BLD', 12: 'DI BANK', 14: 'BOWLING', 15: 'HEALTH', 16: 'DAY CARE', 17: 'CLUB HSE', 18: 'BATH HSE', 19: 'SALE/SER', 20: 'SER GARG', 21: 'O D PARK', 22: 'OIL CHG', 23: 'AUTO CW', 24: 'WAND CW', 25: 'SERV STA', 27: 'GAS ONLY', 28: 'H/M-FULL', 29: 'H/M-LIMT', 30: 'H/M-ES', 31: 'H/M-HR', 32: 'H/M-INDE', 34: 'OFC GROSS', 35: 'RES CONV', 36: 'MED OFC GROSS', 37: 'OFC/APT', 38: 'HR OFFC', 39: 'RESTAURA', 40: 'FASTFOOD', 41: 'DRIVE-IN', 42: 'STR BLDG', 43: 'BAR/CLUB', 44: 'CAFETERI', 45: 'CONCESS', 46: 'CONV STORE', 47: 'SNGL TEN', 48: 'MULT TEN', 49: 'SUPR MKT', 50: 'DISC STR', 51: 'DEPT STR', 52: 'BULK RET', 53: 'REG MALL', 54: 'COMM S/C', 55: 'NBHD S/C', 56: 'JR ANCH', 57: 'STOR/APT', 58: 'STOR/OFC', 59: 'ST/OFC/A', 60: 'JR DEPT', 61: 'DRUGSTOR', 63: 'VET CLIN', 64: 'CLINIC', 65: 'CLUB', 66: 'CHURCH', 67: 'DORMTY', 68: 'FIRE STA', 69: 'GYM', 70: 'HOSPITAL', 71: 'LIBRARY', 72: 'MOBILE', 73: 'MUNC BLD', 74: 'NURSG HM', 75: 'FUNERAL', 76: 'REST  HM', 77: 'SCHOOL', 78: 'THEATRE', 79: 'LT MANUF', 80: 'MANUF', 81: 'PHARM', 82: 'PREFAB', 83: 'WAREHSE', 84: 'BULK/DIST', 85: 'FLEX WHSE', 86: 'MINIWHSE', 88: 'CHEM PLN', 89: 'BIOLOGY', 90: 'RESEARCH', 91: 'HANGAR', 92: 'POWER HS', 93: 'KENNEL', 94: 'TEL EXCH', 95: 'TRK TERM', 96: 'LABRATRY', 97: 'STABLE', 99: 'SPECIAL WRITE-IN', 100: 'STUDENT', 102: 'MUSEUM', 103: 'CAR SALES', 104: 'FRATRNTY', 105: 'SORORITY', 106: 'POST OFC', 107: 'ARMORY', 108: 'GROUP HM', 109: 'RESTROOM', 110: 'GUARDHSE', 111: 'PRISON', 113: 'ARENA', 114: 'RESRMHSE', 115: 'SKATERNK', 200: 'SER GAR PREM', 210: 'PUB PKDK', 340: 'OFC GROSS', 360: 'MED OFC GROSS' };
const CARD_STYLE = { C: { attachment_type: 'Attached' }, G: { architectural_style_type: 'Ranch' }, K: { architectural_style_type: 'Contemporary' }, F: { architectural_style_type: 'Colonial' } };
const CARD_RES_TYPE = { '01': { property_type: 'SingleFamily' }, '02': { property_type: '2Units', structure_form: 'Duplex', number_of_units_type: 'Two' }, '03': { property_type: '3Units', structure_form: 'Triplex', number_of_units_type: 'Three' }, '04': { property_type: '4Units', structure_form: 'Quadplex', number_of_units_type: 'Four' }, '05': {}, '06': {}, '07': { property_type: 'Apartment' }, '08': { property_type: 'Apartment' }, '09': { property_type: 'Apartment' }, '10': {}, 100: { property_type: 'Apartment' }, 101: { property_type: 'Apartment' } };
const CARD_LAND_USAGE = { C: 'Commercial', D: 'Industrial', F: 'Agricultural', G: 'Residential', I: 'ResidentialCommonElementsAreas', J: 'MortuaryCemetery', K: 'Retirement', M: 'Residential', T: 'MobileHomePark', U: 'GolfCourse', W: 'Utility', Y: 'TimberLand', Z: 'Agricultural', S: 'Utility' };

/** Kind of an extract account (assessor.mjs kindOf). */
export function accountKind(c1) {
  const pe = cardPin(c1); const lc = str(cardField(c1, 'landClass')), ds = str(cardField(c1, 'style')), desc = str(cardField(c1, 'desc')) ?? '';
  if (lc === 'L' || /LEASEHOLD|LEAS\b/.test(desc)) return 'leasehold';
  if (pe && pe.ext !== '000' && (lc === 'N' || lc === 'O' || ds === 'D')) return 'condo-unit';
  if (pe && pe.ext === '000') return 'parcel';
  return 'other-account';
}

/** Extract cards of one account -> property facts (assessor.mjs transformAssessor). */
export function classifyCards(cards, stats = {}) {
  const c1 = cards[0]; const f = (k) => str(cardField(c1, k));
  const tuCode = f('typeUse'); const tu = tuCode ? String(Number(tuCode)).padStart(2, '0') : null;
  const tuKey = tu && TYPE_USE[tu] ? tu : tu && TYPE_USE[Number(tu)] ? Number(tu) : null;
  if (tu && tuKey == null) bump(stats, `type_use_unmapped_${tu}`);
  const decode = tuKey != null ? TYPE_USE[tuKey] : null;
  const res = tuKey != null ? CARD_RES_TYPE[tuKey] : null;
  const lc = f('landClass'); const bldg = num(f('bldg'));
  const improved = (bldg ?? 0) > 0 || !!tu;
  const kind = accountKind(c1);
  const prop = { property_type: 'LandParcel' };
  if (kind === 'condo-unit') { prop.property_type = res ? 'Condominium' : 'Unit'; prop.ownership_estate_type = 'Condominium'; }
  else if (kind === 'leasehold') { prop.property_type = improved ? 'Building' : 'LandParcel'; prop.ownership_estate_type = 'Leasehold'; }
  else {
    // unimproved vacant land is a LandParcel (VacantLand is deprecated, lexicon #238); build_status keeps VacantLand
    if (lc === 'V' && !improved) prop.property_type = 'LandParcel';
    if (res?.property_type) Object.assign(prop, res);
    if (f('billing') === '5') prop.ownership_estate_type = 'LifeEstate';
  }
  const usage = (decode && TYPE_USAGE[decode]) ?? (res ? 'Residential' : null) ?? (!tu ? CARD_LAND_USAGE[lc] ?? null : null);
  if (usage) prop.property_usage_type = usage;
  if (lc === 'V' && !improved) prop.build_status = 'VacantLand'; else if (improved) prop.build_status = 'Improved';
  const y = num(f('yearBuilt'));
  if (y != null && y >= 1700 && y <= 2100) prop.property_structure_built_year = y;
  const heated = cards.reduce((t, c) => t + (num(cardField(c, 'heated')) ?? 0), 0);
  if (heated >= 10) prop.livable_floor_area = String(Math.round(heated));
  const units = cards.reduce((t, c) => t + (num(cardField(c, 'units')) ?? 0), 0);
  if (units > 0 && Number.isInteger(units)) prop.number_of_units = units;
  const style = CARD_STYLE[f('style')] ?? null;
  return { prop, style, kind };
}

// ===================================== buildings (one per extract card) =====================================
// Codes of the card's building fields, from the Code Descriptions document archived with the extract layout
// (cama capture 8c489828…, CodeDescriptions.pdf). Only codes that name one lexicon value are mapped; the rest (mixed
// materials such as BRICK & FRAME, SGL FR SIDING with no siding material, percentages, NO BASEMENT, which is a slab or a
// crawl space) stay null and are counted.
export const STORY_HEIGHT = { A: 1, B: 1.5, C: 2, D: 2.5, E: 3, F: 3.5, G: 4, I: 1.75, J: 1.4, K: 1.63, L: 1.88, M: 2.4, N: 2.63, R: 2.75 }; // H MULTI STORY: no number
export const FOUNDATION = { A: 'Full Basement', B: 'Partial Basement', C: 'Pier and Beam' }; // D NO BASEMENT: slab or crawl space
export const EXT_WALL = {
  B: 'Brick', C: 'Concrete Block', G: 'Stucco', H: 'Stucco', I: 'Natural Stone', N: 'Metal Siding', O: 'Metal Siding',
  S: 'Precast Concrete', T: 'Curtain Wall', U: 'Curtain Wall', X: 'Manufactured Stone', Q: 'Log', Z: 'Vinyl Siding',
};
export const FRAMING = { A: 'Wood Frame', L: 'Wood Frame', Q: 'Log Construction', M: 'Poured Concrete' }; // FRAME, SGL FR SIDING, LOG, REINF CONCRETE
export const HEAT = { A: 'Central', H: 'Central', K: 'HeatPump', D: 'Electric', L: 'Solar' }; // FORCED AIR, CENTRAL SYST-UNITS, HEAT PUMP, ELECTRIC, SOLAR
export const AIR = { A: 'CentralAir', B: 'CentralAir' }; // SEPARATE / COMBINED (ducted) central air
// Bath code -> [full, half] bathrooms of one dwelling (A ONE BATH … F 3 1/2 BATH); G-J (limited, none, adequate, number of
// fixtures) count no rooms.
export const BATHS = { A: [1, 0], B: [1, 1], C: [2, 0], D: [2, 1], E: [3, 0], F: [3, 1] };
const UTILITY_ONE = { E: 'ElectricityAvailable', G: 'NaturalGasAvailable', W: 'WaterAvailable', S: 'SewerAvailable' };
const UTILITY_NULLS = ['cooling_system_type', 'heating_system_type', 'public_utility_type', 'sewer_type', 'water_source_type', 'plumbing_system_type',
  'plumbing_system_type_other_description', 'electrical_panel_capacity', 'electrical_wiring_type', 'hvac_condensing_unit_present',
  'electrical_wiring_type_other_description', 'solar_panel_type', 'solar_panel_type_other_description', 'smart_home_features',
  'smart_home_features_other_description', 'hvac_unit_condition', 'hvac_unit_issues'];
const LAYOUT_NULLS = ['flooring_material_type', 'size_square_feet', 'has_windows', 'window_design_type', 'window_material_type', 'window_treatment_type',
  'furnished', 'paint_condition', 'flooring_wear', 'clutter_level', 'visible_damage', 'countertop_material', 'cabinet_style', 'fixture_finish_quality',
  'design_style', 'natural_light_quality', 'decor_elements', 'pool_type', 'pool_equipment', 'spa_type', 'safety_features', 'view_type',
  'lighting_features', 'condition_issues', 'pool_condition', 'pool_surface_type', 'pool_water_quality'];
// Type-and-use codes of one dwelling per card (ONE FAMILY, MOBILE HOME): only their bath code is rooms of one home.
const DWELLING_TYPE_USE = new Set(['01', '72']);

/** A card that describes a building (a land-only card has none of these filled). */
export function cardHasBuilding(c) {
  const f = (k) => str(cardField(c, k));
  return (num(f('yearBuilt')) ?? 0) > 0 || (num(f('heated')) ?? 0) > 0 || !!(f('storyHeight') || f('style') || f('extWall') || f('heat') || f('bath'));
}

/** One card -> structure / utility fields and the bathrooms of its dwelling. Unmapped codes are counted in stats. */
export function cardBuilding(c, stats = {}) {
  const f = (k) => str(cardField(c, k));
  const pick = (table, k, label) => { const v = f(k); if (!v) return null; if (table[v] == null) { bump(stats, `${label}_unmapped_${v}`); return null; } return table[v]; };
  const style = CARD_STYLE[f('style')] ?? {};
  const structure = {
    ...style,
    number_of_stories: pick(STORY_HEIGHT, 'storyHeight', 'story_height'),
    foundation_type: pick(FOUNDATION, 'foundation', 'foundation'),
    exterior_wall_material_primary: pick(EXT_WALL, 'extWall', 'exterior_wall'),
    primary_framing_material: FRAMING[f('extWall')] ?? null,
  };
  const util = f('utilities') ?? '';
  const all = util === 'ALL';
  const fixtures = num(f('bathFixtures'));
  const utility = {
    heating_system_type: pick(HEAT, 'heat', 'heat'),
    cooling_system_type: pick(AIR, 'air', 'air'),
    water_source_type: all || util.includes('W') ? 'Public' : null,
    sewer_type: all || util.includes('S') ? 'Public' : null,
    public_utility_type: UTILITY_ONE[util] ?? null,
    ...(fixtures != null && fixtures > 0 && Number.isInteger(fixtures) ? { plumbing_fixture_count: fixtures } : {}),
  };
  if (util && !all && !/^[EGWS]+$/.test(util)) bump(stats, `utilities_unmapped_${util}`);
  const tu = f('typeUse'); const dwelling = !!tu && DWELLING_TYPE_USE.has(String(Number(tu)).padStart(2, '0'));
  const b = f('bath'); const baths = dwelling ? BATHS[b] ?? null : null;
  if (b && !BATHS[b] && !'GHIJ'.includes(b)) bump(stats, `bath_unmapped_${b}`);
  if (b && BATHS[b] && !dwelling) bump(stats, 'bath_not_rooms_of_one_dwelling');
  const y = num(f('yearBuilt')), heated = num(f('heated'));
  return {
    structure: Object.fromEntries(Object.entries(structure).filter(([, v]) => v != null)),
    utility: Object.fromEntries(Object.entries(utility).filter(([, v]) => v != null)),
    baths,
    builtYear: y != null && y >= 1700 && y <= 2100 ? y : null,
    heated: heated != null && heated >= 10 ? Math.round(heated) : null,
  };
}

// ===================================== owners (transform.mjs owner()) =====================================
const ORG = /(^\d)|\b(L ?L ?C|INC|CORP|CORPORATION|CO|COMPANY|L ?P|LLP|LTD|TRUST|TR|TRS|BANK|ASSN|ASSOC|ASSOCIATES?|REALTY|HOLDINGS?|PROPERTIES|PROPERTY|DEVELOPMENT|DEV|MANAGEMENT|MGMT|GROUP|ENTERPRISES?|PARTNERS|PARTNERSHIP|CHURCH|TEMPLE|CONGREGATION|SOCIETY|FOUNDATION|AUTHORITY|DISTRICT|DIST|TOWN|VILLAGE|CITY|COUNTY|STATE|SCHOOL|UNIVERSITY|COLLEGE|HOSPITAL|CLUB|FUND|INSTITUTE|CENTER|RAILROAD|RAILWAY|DEPT|DEPARTMENT|ELECTRIC|GAS|WATER|TELEPHONE|CONDO|CONDOMINIUM|HOMEOWNERS|HOA|ESTATE|ESTATES|SERVICES?|SYSTEMS?|NATIONAL|AMERICA|AMERICAN|UNITED|USA|INTERNATIONAL|INTL|ET AL|MAINTENANCE|CIVIC|COMMUNITY|ASSOCIATION|CAROLINA|HOMES|BUILDERS|INVESTMENTS?|CAPITAL|VENTURES?|FUNDING|MINISTRIES|HEIRS|RENTALS?|LEASING|DST|UNKNOWN)\b/;
const NAME_TOKEN = /^[A-Z]+(['\-][A-Z]+)*$/;
const SUFFIX_NAME = { JR: 'Jr.', SR: 'Sr.', II: 'II', III: 'III', IV: 'IV' };
/** Wake owner string -> company, the first person ("LAST, FIRST [MIDDLE]"), or null (not mapped). */
export function owner(raw) {
  const name = str(raw);
  if (!name) return null;
  const up = name.toUpperCase().replace(/\bTRUSTEES?\b/g, ' ').replace(/\s+/g, ' ').trim();
  if (ORG.test(up) || !up.includes(',')) return { kind: 'company', name };
  const segs = up.split(',').map((s) => s.trim()).filter(Boolean);
  if (segs.length < 2) return null;
  let suffix = null;
  const take = (x) => (SUFFIX_NAME[x] && !suffix ? ((suffix = SUFFIX_NAME[x]), false) : true);
  const last = segs[0].split(/\s+/).filter(take);
  const given = segs[1].replace(/[().]/g, '').split(/\s+/).filter(take);
  if (!last.length || last.length > 3 || !last.every((x) => NAME_TOKEN.test(x)) || !given.length || !given.every((x) => NAME_TOKEN.test(x))) return null;
  const middle = segs.length === 2 && given.length === 2 ? titleCase(given[1]) : null;
  return { kind: 'person', last_name: titleCase(last.join(' ')), first_name: titleCase(given[0]), middle_name: middle, suffix_name: suffix };
}

// ===================================== shapes =====================================
const LOT_NULLS = ['lot_length_feet', 'lot_width_feet', 'landscaping_features', 'view', 'fencing_type', 'fence_height', 'fence_length', 'driveway_material', 'driveway_condition', 'lot_condition_issues'];
const STRUCTURE_NULLS = [
  'architectural_style_type', 'attachment_type', 'exterior_wall_material_primary', 'exterior_wall_material_secondary', 'exterior_wall_condition',
  'exterior_wall_insulation_type', 'flooring_material_primary', 'flooring_material_secondary', 'subfloor_material', 'flooring_condition',
  'interior_wall_structure_material', 'interior_wall_surface_material_primary', 'interior_wall_surface_material_secondary', 'interior_wall_finish_primary',
  'interior_wall_finish_secondary', 'interior_wall_condition', 'roof_covering_material', 'roof_underlayment_type', 'roof_structure_material',
  'roof_design_type', 'roof_condition', 'roof_age_years', 'gutters_material', 'gutters_condition', 'roof_material_type', 'foundation_type',
  'foundation_material', 'foundation_waterproofing', 'foundation_condition', 'ceiling_structure_material', 'ceiling_surface_material',
  'ceiling_insulation_type', 'ceiling_height_average', 'ceiling_condition', 'exterior_door_material', 'interior_door_material', 'window_frame_material',
  'window_glazing_type', 'window_operation_type', 'window_screen_material', 'primary_framing_material', 'secondary_framing_material', 'structural_damage_indicators',
];
const TAX_NULLS = { monthly_tax_amount: null, period_start_date: null, period_end_date: null };
const lotType = (acres) => (acres > 0.25 ? 'GreaterThanOneQuarterAcre' : 'LessThanOrEqualToOneQuarterAcre');

// Each outer ring of a GeoJSON geometry as a polygon, with where it was read ([part, 0]: the ring of its part).
function polygons(g) {
  if (!g?.coordinates) return [];
  const parts = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
  return parts.map((part) => ({ polygon: part[0].map(([lon, lat]) => ({ latitude: lat, longitude: lon })), at: [part, 0] })).filter((r) => r.polygon.length >= 3);
}

/** A request URL with its query string -> lexicon request form. */
export function requestOf(sourceUrl) {
  const u = new URL(sourceUrl);
  const mv = {};
  for (const [k, v] of u.searchParams) (mv[k] ??= []).push(v);
  return Object.keys(mv).length ? { method: 'GET', url: `${u.origin}${u.pathname}`, multiValueQueryString: mv } : { method: 'GET', url: `${u.origin}${u.pathname}` };
}

// ===================================== site address (address_1) =====================================
/**
 * The Seed's one-line site address, split by the shared address-repair rules into a normalized_address address_1
 * (lexicon #238). Written only when the split agrees with the source's own house number and street name (and unit when
 * the source has one). Option A (18 Dec 2026): a LandParcel whose situs has a street but no house number keeps its
 * address with street_number null; any other address without a number is not written (its reason is counted).
 */
// The condo markers the lexicon's property_has_address rule ties to a unit (held when the address has none, see below)
const HELD_ESTATES = new Set(['Condominium', 'Cooperative', 'Timeshare', 'NonWarrantableCondo']);
const HELD_FORMS = new Set(['ApartmentUnit', 'Loft']);
// A unit value as the source's STMISC writes one: 2, 101, 12B, D, B2, A-1 (not N/S/E/W, which are post-directions).
const ROLL_UNIT_VALUE = /^(?:\d{1,5}[A-Z]?|[A-DF-MO-RT-VX-Z]|[A-Z]\d{1,5}|[A-Z0-9]{1,4}-[A-Z0-9]{1,4})$/;
export function siteAddress(seedAddress, prop, parts, stats, seedRequest = null, points = null) {
  const a = seedAddress;
  if (!a.unnormalized_address) { bump(stats, 'address_repair_reason_NO_ADDRESS_TEXT'); return null; }
  const hint = { city: a.city_name, state: a.state_code };
  let parsed = parseAddress(a.unnormalized_address, hint);
  let optionA = false;
  if (parsed.status !== 'parsed' && parsed.reason === 'NO_HOUSE_NUMBER' && prop.property_type === 'LandParcel') {
    const fields = streetWithoutNumber(a.unnormalized_address, hint);
    if (fields) { parsed = { status: 'parsed', fields }; optionA = true; }
  }
  const up = (v) => (v == null ? '' : String(v).toUpperCase().replace(/[.']/g, '').replace(/\s+/g, ' ').trim());
  // The source's own unit field of this same parcel (GIS STMISC, or the card's stmisc), when the Seed's situs text
  // has no unit: "1148 EXECUTIVE CIR" with STMISC 2 is unit 2. It is taken only when it has the shape of a unit value
  // (a number, a letter, or a letter and number: STMISC also holds post-directions such as E and codes such as MC,
  // the master card of a condominium, which are not units), and only together with the check below that the split's
  // house number and street name equal the source's own parts; otherwise the address is still refused.
  if (parsed.status === 'parsed' && parts && parts.unit && !parsed.fields.unit_identifier && ROLL_UNIT_VALUE.test(up(parts.unit))) {
    parsed = { ...parsed, fields: { ...parsed.fields, unit_identifier: up(parts.unit) } };
    bump(stats, 'address_unit_from_source_parts');
  }
  const needsUnit = unitRequired({ propertyType: prop.property_type, ownershipEstateType: prop.ownership_estate_type, structureForm: prop.structure_form, homesAtStreetAddress: 1 });
  // Wake's address points (gis-address-points, the county's EnerGov Address Points layer) of this parcel's PIN, when
  // the situs and the source's parts give no unit to a property that needs one: the one unit (ST_MISC) of the points
  // whose house number and street name are the address's own; several units at that street address give none. As
  // Clark (#997) takes the unit from its address points. Nothing is taken from the legal description.
  let point = null, severalPointUnits = false;
  if (parsed.status === 'parsed' && needsUnit && !parsed.fields.unit_identifier && points && points.length) {
    const name = up(parts && parts.name ? parts.name : parsed.fields.street_name);
    const same = points.filter((x) => up(x.attributes.ST_NUM) === up(parsed.fields.street_number) && up(x.attributes.ST_NAME) === name
      && ROLL_UNIT_VALUE.test(up(x.attributes.ST_MISC)));
    const units = [...new Set(same.map((x) => up(x.attributes.ST_MISC)))];
    if (units.length === 1) {
      point = same.find((x) => up(x.attributes.ST_MISC) === units[0]);
      parsed = { ...parsed, fields: { ...parsed.fields, unit_identifier: units[0] } };
      bump(stats, 'address_unit_from_address_point');
    } else if (units.length > 1) { severalPointUnits = true; bump(stats, 'address_point_units_several'); }
  }
  let reason = parsed.status === 'parsed' ? null : parsed.reason;
  // A condo whose situs, the source's parts (STMISC) and its address points carry no unit (e.g. a townhouse condo with
  // its own house number): decision of 22 Dec, as Clark (#997) and Cobb (#1009). The address is written without a unit
  // and the condo estate, which the lexicon's property_has_address rule ties to a unit, is held (counted:
  // condo_estate_held_no_unit). property_type and usage stay as the source says. A property_type Unit (a
  // non-residential condo) still needs its unit: no address. Address points with several units at this street address
  // name units, just not which one is this parcel's: no hold either. Without the gis-address-points capture the situs
  // and STMISC decide. The estate is held only when the address is then written (see the end of this function).
  const hold = !reason && needsUnit && !parsed.fields.unit_identifier && prop.property_type !== 'Unit' && !(parts && parts.unit)
    && !severalPointUnits && !unitRequired({ propertyType: prop.property_type, structureForm: HELD_FORMS.has(prop.structure_form) ? null : prop.structure_form, homesAtStreetAddress: 1 });
  if (!reason && needsUnit && !parsed.fields.unit_identifier && !hold) reason = 'UNIT_REQUIRED_NOT_FOUND';
  if (reason) { bump(stats, `address_repair_reason_${reason}`); return null; }
  // option A: the source's house number is empty (or 0, its no-number value)
  const number = optionA && /^0*$/.test(up(parts && parts.number)) ? '' : up(parts && parts.number);
  // The street name agrees when it is the source's name, or the source's name and its street-type word when the
  // shared rules keep that word in the name because it is no USPS suffix ("8920 CONWAY RIDGE CRSG": STNAME
  // CONWAY RIDGE, STYPE CRSG -> street_name CONWAY RIDGE CRSG, no suffix).
  const nameAgrees = up(parsed.fields.street_name) === up(parts && parts.name)
    || (!!(parts && parts.type) && !parsed.fields.street_suffix_type && up(parsed.fields.street_name) === up(`${parts.name} ${parts.type}`));
  if (parts && (up(parsed.fields.street_number) !== number || !nameAgrees
    || (parts.unit && up(parsed.fields.unit_identifier) !== up(parts.unit)))) {
    // a held condo whose address is refused anyway keeps its estate and its reason, as before
    bump(stats, hold ? 'address_repair_reason_UNIT_REQUIRED_NOT_FOUND' : 'address_repair_disagrees_with_source_parts'); return null;
  }
  if (hold) {
    if (HELD_ESTATES.has(prop.ownership_estate_type)) prop.ownership_estate_type = null;
    if (HELD_FORMS.has(prop.structure_form)) prop.structure_form = null;
    bump(stats, 'condo_estate_held_no_unit');
  }
  const f = { ...parsed.fields };
  for (const k of ['city_name', 'state_code', 'postal_code']) if (!f[k] && a[k] && !schemaProblem({ ...f, [k]: a[k] })) f[k] = a[k];
  bump(stats, optionA ? 'address_option_a_land_no_house_number' : 'address_repaired');
  const site = { source_http_request: point ? [seedRequest, point.request].filter(Boolean) : seedRequest, ...f, county_name: 'Wake', country_code: a.country_code || 'US', route_number: null };
  if (point) Object.defineProperty(site, 'point', { value: point.attributes, enumerable: false }); // where the unit was read
  return site;
}

// lexicon #238 moved township, range, section and block from the address to the location class, and the County group
// requires property_has_location. Wake's sources give none of them: they stay null, as they were on the address.
export const locationRecord = (req) => ({ source_http_request: req, township: null, range: null, section: null, block: null });

// ===================================== County group =====================================
/**
 * One property's County group from its raw records.
 *  prop     captures.json `property` ({ key, seed: {kind, parcel_identifier, request_identifier, request, site}, reids })
 *  gis      captures/gis-parcels.json (or null); cama: captures/cama.json (or null)
 *  urls     { extract, bills, roll_2023, roll_2019, qualified_sales }: each source file's download request
 *  map      ctx.map of elephant-cli (or null): records, per filled field, the capture values it was read from
 * Returns { entities: [{name, obj}], relationships: [{type, name, from, to}], stats }. The Seed's entity "parcel"
 * (written by the split, never rewritten) is linked; the Seed's address is not (no class of the County group since
 * lexicon #238).
 *
 * Every value is computed as before; ent() also takes, per field, the [object, key] pairs of the parsed captures the
 * value was read from (see recordMapped). An extract card or bill is one fixed-width line, so one source value: its
 * fields are recorded from the line ([cama.cards, n] / [cama.bills, n]).
 */
export function buildGroup(prop, gis, cama, urls, stats = {}, reg = null, seedReq = null, map = null, ap = null) {
  const entities = []; const relationships = []; const rc = {}; const from = new Map();
  const ent = (name, obj, src = null) => { entities.push({ name, obj }); if (src) from.set(name, src); return name; };
  const lineAt = (lines, line) => [lines, lines.indexOf(line)]; // a card line -> where it is in cama.cards
  const rel = (type, from, to) => { rc[type] = (rc[type] || 0) + 1; relationships.push({ type, name: `relationship_${type}_${rc[type]}`, from, to }); };
  const seed = seedFiles(prop.seed);
  const seedBase = { source_http_request: prop.seed.request };
  const hub = gis?.hub?.[0] ?? null;
  const feature = gis?.features?.[0] ?? null;
  // A parcel published from the GIS layer takes its attributes from its GIS row: the hub CSV row, else the GeoJSON
  // feature captured for a parcel added after the hub export. An account published from the extract (no polygon in
  // the published layer) takes them from its extract cards, and only its owner (and geometry) from today's GIS row,
  // as add_owners.py did for the parcels added to the layer in Nov 2026.
  const gisRow = feature?.feature?.properties ?? hub ?? null;
  const g = prop.seed.kind === 'gis' ? hub ?? feature?.feature?.properties ?? null : null;
  const cards = (cama?.cards ?? []).slice().sort((a, b) => Number(cardField(a, 'card')) - Number(cardField(b, 'card')));
  const extractReq = urls.extract ? { method: 'GET', url: urls.extract } : null;
  // Records from the GIS row carry the Seed's request (as published); records from an account's cards carry the
  // extract download.
  const gisBase = seedBase;
  const cardBase = prop.seed.kind === 'account' ? seedBase : extractReq ? { source_http_request: extractReq } : null;
  if (!g && !cards.length) throw new Error(`${prop.key}: neither a GIS row nor an extract card`);

  // ---------- property ----------
  let ownerBase = null, propObj, structure = null, transfers = [], ownerRaw = null, mail = null, lotObj = null, taxNull = null, parts = null, base;
  let partsAt = { number: [], name: [], unit: [] }; // the source's own house number, street name and unit, which address_1 must agree with
  let propSrc, structureSrc = null, lotSrc = null, taxNullSrc = null, ownerSrc = [];
  if (g) {
    base = gisBase;
    const G = (...keys) => keys.map((k) => [g, k]);
    const cls = classifyGis(g);
    const yb = num(g.YEAR_BUILT), heated = num(g.HEATEDAREA), units = num(g.TOTUNITS);
    propObj = {
      ...base, parcel_identifier: seed.parcel.parcel_identifier,
      property_type: cls.property_type, property_legal_description_text: str(g.PROPDESC),
      ...(cls.property_usage_type ? { property_usage_type: cls.property_usage_type } : {}),
      ...(cls.build_status ? { build_status: cls.build_status } : {}),
      ...(cls.structure_form ? { structure_form: cls.structure_form } : {}),
      ...(cls.number_of_units_type ? { number_of_units_type: cls.number_of_units_type } : {}),
      ...(units != null && units > 0 && Number.isInteger(units) ? { number_of_units: units } : {}),
      ...(yb != null && yb >= 1700 && yb <= 2100 ? { property_structure_built_year: yb } : {}),
      ...(heated != null && heated >= 10 ? { livable_floor_area: String(Math.round(heated)) } : {}),
      ...(str(g.BILLING_CLASS_DECODE) === 'Life Estate' ? { ownership_estate_type: 'LifeEstate' } : {}),
      ...(str(g.LAND_CLASS_DECODE) === 'Historic' ? { historic_designation: true } : {}),
    };
    const kinds = G('LAND_CLASS_DECODE', 'TYPE_USE_DECODE', 'DESIGN_STYLE_DECODE', 'BLDG_VAL');
    propSrc = { property_type: kinds, property_legal_description_text: G('PROPDESC'), property_usage_type: G('TYPE_USE_DECODE', 'LAND_CLASS_DECODE'),
      build_status: G('LAND_CLASS_DECODE', 'BLDG_VAL', 'TYPE_USE_DECODE'), structure_form: G('TYPE_USE_DECODE', 'DESIGN_STYLE_DECODE'),
      number_of_units_type: G('TYPE_USE_DECODE'), number_of_units: G('TOTUNITS'), property_structure_built_year: G('YEAR_BUILT'),
      livable_floor_area: G('HEATEDAREA'), ownership_estate_type: G('BILLING_CLASS_DECODE'), historic_designation: G('LAND_CLASS_DECODE') };
    if (Object.keys(cls.structure).length) structure = cls.structure;
    structureSrc = { architectural_style_type: G('DESIGN_STYLE_DECODE'), attachment_type: G('DESIGN_STYLE_DECODE') };
    const acres = num(g.DEED_ACRES) > 0 ? Math.round(num(g.DEED_ACRES) * 10000) / 10000 : null;
    const areaRaw = num(g.SHAPEAREA ?? g['SHAPE.AREA']);
    const sqft = areaRaw > 0 ? Math.round(areaRaw) : null;
    if (acres != null || sqft != null) lotObj = { ...base, ...nulls(LOT_NULLS), ...(acres != null ? { lot_size_acre: acres } : {}), lot_area_sqft: sqft && sqft >= 1 ? sqft : null, lot_type: lotType(acres ?? sqft / 43560) };
    const area = G(g.SHAPEAREA != null ? 'SHAPEAREA' : 'SHAPE.AREA'); // the column areaRaw was read from
    lotSrc = { lot_size_acre: G('DEED_ACRES'), lot_area_sqft: area, lot_type: acres != null ? G('DEED_ACRES') : area };
    taxNullSrc = { property_assessed_value_amount: G('TOTAL_VALUE_ASSD'), property_land_amount: G('LAND_VAL'), property_building_amount: G('BLDG_VAL') };
    const total = money(g.TOTAL_VALUE_ASSD), land = money(g.LAND_VAL), bldg = money(g.BLDG_VAL);
    if (total != null || land != null || bldg != null) taxNull = { ...base, tax_year: null, ...(total != null ? { property_assessed_value_amount: total } : {}), property_land_amount: land, property_building_amount: bldg, ...TAX_NULLS };
    const saleDate = isoOk(hubDate(g.SALE_DATE)), deedDate = isoOk(hubDate(g.DEED_DATE));
    const price = money(g.TOTSALPRICE);
    const book = str(g.DEED_BOOK), page = str(g.DEED_PAGE);
    const hasDeed = !!(book && page && !/^0+$/.test(book));
    const deedSrc = { book: G('DEED_BOOK'), page: G('DEED_PAGE') };
    if (saleDate) transfers.push({ base, date: saleDate, price: price > 0 ? price : null, deed: hasDeed && deedDate === saleDate ? { book, page } : null,
      src: { date: G('SALE_DATE'), price: G('TOTSALPRICE'), ...deedSrc } });
    if (hasDeed && deedDate && deedDate !== saleDate) transfers.push({ base, date: deedDate, price: null, deed: { book, page }, src: { date: G('DEED_DATE'), ...deedSrc } });
    ownerRaw = g.OWNER; ownerSrc = G('OWNER');
    const o = owner(ownerRaw);
    // transform.mjs: an owner (or a deed) with no dated transfer gets one undated transfer to hang on.
    if (!transfers.length && (o || hasDeed)) transfers.push({ base, date: null, price: null, deed: hasDeed ? { book, page } : null, undated: true, src: deedSrc });
    mail = ['ADDR1', 'ADDR2', 'ADDR3'].filter((k) => str(g[k])).map((k) => ({ text: str(g[k]), at: G(k) }));
    parts = { number: str(g.STNUM), name: str(g.STNAME), type: str(g.STYPE), unit: str(g.STMISC) };
    partsAt = { number: G('STNUM'), name: G('STNAME'), unit: G('STMISC') };
  } else {
    base = cardBase;
    const { prop: p, style } = classifyCards(cards, stats);
    propObj = { ...base, parcel_identifier: seed.parcel.parcel_identifier, ...p, property_legal_description_text: str(cardField(cards[0], 'desc')) };
    if (style) structure = style;
    // card 1's line, or every card's for the fields summed over the cards
    const C = [lineAt(cama.cards, cards[0])];
    const every = (keys) => Object.fromEntries(keys.map((k) => [k, C]));
    propSrc = { ...every(Object.keys(p)), property_legal_description_text: C,
      livable_floor_area: cards.map((c) => lineAt(cama.cards, c)), number_of_units: cards.map((c) => lineAt(cama.cards, c)) };
    structureSrc = every(Object.keys(style ?? {}));
    lotSrc = every(['lot_size_acre', 'lot_type']);
    taxNullSrc = every(['property_assessed_value_amount', 'property_land_amount', 'property_building_amount']);
    const f = (k) => str(cardField(cards[0], k));
    const acres = num(f('acres'));
    if (acres != null && acres > 0) lotObj = { ...base, ...nulls(LOT_NULLS), lot_size_acre: Math.round(acres * 10000) / 10000, lot_area_sqft: null, lot_type: lotType(acres) };
    const bldg = num(f('bldg')), land = num(f('land'));
    if (bldg != null || land != null) taxNull = { ...base, tax_year: null, ...(bldg != null && land != null ? { property_assessed_value_amount: bldg + land } : {}), property_land_amount: land, property_building_amount: bldg, ...TAX_NULLS };
    const saleDate = isoOk(f('saleDate')), deedDate = isoOk(f('deedDate'));
    const price = num(f('saleTotal'));
    const book = f('deedBook'), page = f('deedPage');
    const hasDeed = !!(book && page && !/^0+$/.test(book));
    const cardSrc = { date: C, price: C, book: C, page: C };
    if (saleDate) transfers.push({ base, date: saleDate, price: price > 0 ? price : null, deed: hasDeed && deedDate === saleDate ? { book, page } : null, src: cardSrc });
    if (hasDeed && deedDate && deedDate !== saleDate) transfers.push({ base, date: deedDate, price: null, deed: { book, page }, src: cardSrc });
    ownerRaw = gisRow ? gisRow.OWNER : cardField(cards[0], 'owner1');
    ownerSrc = gisRow ? [[gisRow, 'OWNER']] : C;
    if (feature) ownerBase = { source_http_request: requestOf(feature.source_url) };
    mail = gisRow ? ['ADDR1', 'ADDR2', 'ADDR3'].filter((k) => str(gisRow[k])).map((k) => ({ text: str(gisRow[k]), at: [[gisRow, k]] }))
      : ['mail1', 'mail2', 'mail3'].filter((k) => f(k)).map((k) => ({ text: f(k), at: C }));
    const n = f('stnum');
    parts = { number: n && /^\d+$/.test(n) ? String(Number(n)) : n, name: f('stname'), type: f('stype'), unit: f('stmisc') };
    partsAt = { number: C, name: C, unit: C };
  }
  transfers.sort((x, y) => (y.date ?? '').localeCompare(x.date ?? ''));
  // The Seed's parcel identifier and site address, recorded from the columns they are made of only when the Seed in
  // the zip (registered or built) is exactly what those columns give: a published Seed that differs from today's
  // rows is not credited to them.
  const seedAt = seedColumns(prop.seed, g, cards, cama);
  const p = ent('property', propObj, { ...propSrc, parcel_identifier: seedAt.pid });
  rel('property_has_parcel', p, 'parcel');
  const seedRequest = seedReq || seed.request; // the input's source_http_request.json, else the Seed's request
  if (ap && ap.parcel_identifier !== prop.key) throw new Error(`capture ${AP} is for ${ap.parcel_identifier}, not ${prop.key}`);
  const site = siteAddress(seed.address, propObj, parts, stats, seedRequest, ap ? ap.points : null);
  rel('property_has_location', p, ent('location', locationRecord(seedRequest)));
  if (site) rel('property_has_address', p, ent('address_1', site, {
    ...Object.fromEntries(SITE_STREET_FIELDS.map((k) => [k, seedAt.street])),
    // the Seed line is "<street>, <city>, NC <zip>": the parser takes the city and ZIP from the segments of their own
    // columns, and from the street column's text only when their column is empty
    city_name: seedAt.cityFilled === false ? seedAt.street : seedAt.city, postal_code: seedAt.zipFilled === false ? seedAt.street : seedAt.zip,
    plus_four_postal_code: seedAt.zipFilled === false ? seedAt.street : seedAt.zip,
    // address_1 is written only when its number, name (and unit) equal the source's own parts: recorded from them too
    street_number: [...seedAt.street, ...partsAt.number], street_name: [...seedAt.street, ...partsAt.name],
    unit_identifier: [...seedAt.street, ...(parts && parts.unit ? partsAt.unit : []), ...(site.point ? [[site.point, 'ST_MISC'], [site.point, 'ST_NUM'], [site.point, 'ST_NAME']] : [])],
  }));
  if (lotObj) rel('property_has_lot', p, ent('lot', lotObj, lotSrc));
  // ---------- buildings: one per extract card that describes one ----------
  // One building -> property_has_structure / property_has_utility (+ the bathrooms of one dwelling). Several -> one
  // Building layout each, with its structure, utility and bathrooms under it. No building card -> the parcel's style
  // only (GIS row or card 1), as before. Card records carry the extract download's request.
  const bCards = cards.filter(cardHasBuilding);
  const bBase = cardBase ?? base;
  const bathLayouts = (bd, at, prefix) => {
    const out = [];
    if (!bd.baths) return out;
    const [full, half] = bd.baths;
    for (let i = 0; i < full + half; i++) out.push({ ...bBase, ...nulls(LAYOUT_NULLS), space_type: i < full ? 'Full Bathroom' : 'Half Bathroom / Powder Room',
      space_type_index: `${prefix}${i + 1}`, is_exterior: false, is_finished: true });
    return out.map((obj) => ({ obj, src: { space_type: at, space_type_index: at } }));
  };
  const bSrc = (obj, at) => Object.fromEntries(Object.keys(obj).map((k) => [k, at]));
  if (bCards.length === 1) {
    const at = [lineAt(cama.cards, bCards[0])];
    const bd = cardBuilding(bCards[0], stats);
    const st = { ...bd.structure, number_of_buildings: 1 };
    rel('property_has_structure', p, ent('structure', { ...bBase, ...nulls(STRUCTURE_NULLS), ...st }, bSrc(st, at)));
    if (Object.keys(bd.utility).length) rel('property_has_utility', p, ent('utility', { ...bBase, ...nulls(UTILITY_NULLS), ...bd.utility }, bSrc(bd.utility, at)));
    bathLayouts(bd, at, '').forEach((l, i) => rel('property_has_layout', p, ent(`layout_${i + 1}`, l.obj, l.src)));
    bump(stats, 'buildings_1');
  } else if (bCards.length > 1) {
    let n = 0;
    bCards.forEach((c, i) => {
      const at = [lineAt(cama.cards, c)]; const k = i + 1;
      const bd = cardBuilding(c, stats);
      const lay = { ...(bd.builtYear != null ? { built_year: bd.builtYear } : {}), ...(bd.heated != null ? { heated_area_sq_ft: bd.heated } : {}) };
      const bl = ent(`layout_${++n}`, { ...bBase, ...nulls(LAYOUT_NULLS), space_type: 'Building', space_type_index: String(k), building_number: k,
        is_exterior: false, is_finished: true, ...lay }, { ...bSrc(lay, at), space_type_index: at, building_number: at });
      rel('property_has_layout', p, bl);
      rel('layout_has_structure', bl, ent(`structure_${k}`, { ...bBase, ...nulls(STRUCTURE_NULLS), ...bd.structure }, bSrc(bd.structure, at)));
      if (Object.keys(bd.utility).length) rel('layout_has_utility', bl, ent(`utility_${k}`, { ...bBase, ...nulls(UTILITY_NULLS), ...bd.utility }, bSrc(bd.utility, at)));
      for (const l of bathLayouts(bd, at, `${k}.`)) rel('layout_has_layout', bl, ent(`layout_${++n}`, l.obj, l.src));
    });
    bump(stats, 'buildings_many');
  } else if (structure) rel('property_has_structure', p, ent('structure', { ...base, ...nulls(STRUCTURE_NULLS), ...structure }, structureSrc));

  // ---------- geometry ----------
  // The published group's boundary of this parcel (registered Seeds lookup), verbatim but for request_identifier
  // (gone in lexicon #225) and source_http_request (a link since #225), so its CID is a new one; else the GeoJSON
  // features captured for parcels added after the hub export.
  let gi = 0;
  for (const published of reg?.geometry ?? []) {
    const { request_identifier, ...obj } = published;
    rel('parcel_has_geometry', 'parcel', ent(`geometry_${++gi}`, obj, Object.fromEntries(Object.keys(obj).map((k) => [k, [[published, k]]]))));
    bump(stats, 'geometry_registered');
  }
  if (gi && gis?.features?.length) bump(stats, 'geometry_raw_feature_skipped');
  if (!gi) for (const fe of gis?.features ?? []) {
    const req = requestOf(fe.source_url);
    for (const { polygon, at } of polygons(fe.feature.geometry)) rel('parcel_has_geometry', 'parcel', ent(`geometry_${++gi}`, { source_http_request: req, polygon }, { polygon: [at] }));
  }
  if (!gi) bump(stats, 'geometry_not_archived');

  // ---------- more transfers: qualified sales (Q), land sale of card 1 (L), then the 2023 / 2019 rolls ----------
  const have = new Map(transfers.filter((t) => t.date).map((t) => [t.date, 'base']));
  const qReq = urls.qualified_sales ? { method: 'GET', url: urls.qualified_sales } : null;
  for (const r of cama?.qualified_sales ?? []) {
    const reid = str(r.REID); const d = isoOk(serialDate(r.SALE_DATE));
    if (!d) { bump(stats, 'qualified_sale_skip_date'); continue; }
    if (have.has(d)) { bump(stats, 'qualified_sale_skip_same_date'); continue; }
    const pr = num(r.SALE_PRICE);
    const book = str(r.SALE_DEED_BOOK), page = str(r.SALE_DEED_PAGE);
    have.set(d, 'Q');
    transfers.push({ base: { source_http_request: qReq }, date: d, price: pr > 0 ? pr : null, deed: book && page && !/^0*$/.test(book) ? { book, page } : null, added: 'Q',
      src: { date: [[r, 'SALE_DATE']], price: [[r, 'SALE_PRICE']], book: [[r, 'SALE_DEED_BOOK']], page: [[r, 'SALE_DEED_PAGE']] } });
  }
  const byReid = new Map();
  for (const c of cards) { const r = str(cardField(c, 'reid')); if (!byReid.has(r)) byReid.set(r, c); } // lowest card first (sorted)
  for (const [reid, c1] of byReid) {
    const d = isoOk(str(cardField(c1, 'landSaleDate')));
    if (!d) continue;
    if (have.has(d)) { bump(stats, 'land_sale_skip_same_date'); continue; }
    const pr = num(cardField(c1, 'landSalePrice'));
    have.set(d, 'L');
    const C1 = [lineAt(cama.cards, c1)];
    transfers.push({ base: { source_http_request: extractReq }, date: d, price: pr > 0 ? pr : null, deed: null, added: 'L', src: { date: C1, price: C1 } });
  }
  const existing = [...have.keys()].map((d) => Date.parse(d));
  const taxes = [];
  for (const [yr, key] of [[2023, 'roll_2023'], [2019, 'roll_2019']]) {
    const req = urls[key] ? { method: 'GET', url: urls[key] } : null;
    const rows = (cama?.[key] ?? []).filter((r) => r.card === '01');
    for (const [kind, pk, dk] of [['package', 'total_sale_price', 'total_sale_date'], ['land', 'land_sale_price', 'land_sale_date']]) {
      for (const r of rows) {
        const d = isoOk(serialDate(r[dk]));
        if (!d) continue;
        if (have.has(d)) { bump(stats, `roll${yr}_${kind}_sale_skip_same_date`); continue; }
        const t = Date.parse(d);
        if (existing.some((e) => Math.abs(t - e) <= 31 * 86400000)) { bump(stats, `roll${yr}_${kind}_sale_skip_within_31_days`); continue; }
        const pr = num(r[pk]);
        const book = str(r.deed_book), page = str(r.deed_page);
        const deedOk = book && page && serialDate(r.deed_date) === d && /^\d+$/.test(book) && /^\d+$/.test(page) && Number(book) > 0;
        have.set(d, `roll${yr}`);
        transfers.push({ base: { source_http_request: req }, date: d, price: pr > 0 ? pr : null, deed: deedOk ? { book, page } : null, added: `roll${yr}`,
          src: { date: [[r, dk]], price: [[r, pk]], book: [[r, 'deed_book']], page: [[r, 'deed_page']] } });
      }
    }
    const seen = new Set();
    for (const r of rows) {
      const reid = str(r.reid);
      if (seen.has(reid)) continue;
      seen.add(reid);
      const b = num(r.bldg_value) ?? 0, l = num(r.land_value) ?? 0;
      if (b + l <= 0) continue;
      taxes.push({ obj: { source_http_request: req, tax_year: yr, property_building_amount: b, property_land_amount: l, property_assessed_value_amount: b + l, ...TAX_NULLS },
        src: { property_building_amount: [[r, 'bldg_value']], property_land_amount: [[r, 'land_value']], property_assessed_value_amount: [[r, 'bldg_value'], [r, 'land_value']] } });
    }
  }
  const billReq = urls.bills ? { method: 'GET', url: urls.bills } : null;
  (cama?.bills ?? []).forEach((line, n) => {
    const b = (k) => str(billField(line, k));
    if (b('tax_year') !== '2026' || b('year_for') !== '2026') { bump(stats, 'bill_skip_not_2026'); return; }
    const rec = {
      source_http_request: billReq, tax_year: 2026,
      property_building_amount: num(b('building_value')), property_land_amount: num(b('land_value')),
      property_assessed_value_amount: num(b('total_real_value')), property_taxable_value_amount: num(b('net_billable_value')),
      yearly_tax_amount: money(b('total_billed')), ...TAX_NULLS,
    };
    const relief = num(b('tax_relief_value'));
    if (relief && relief > 0) rec.property_exemption_amount = relief;
    const B = [[cama.bills, n]];
    taxes.push({ obj: rec, src: Object.fromEntries(Object.keys(rec).map((k) => [k, B])) });
  });

  // ---------- tax ----------
  let tn = 0;
  if (taxNull) rel('property_has_tax', p, ent(`tax_${++tn}`, taxNull, taxNullSrc));
  for (const t of taxes) rel('property_has_tax', p, ent(`tax_${++tn}`, t.obj, t.src));

  // ---------- sales history, deeds, owner ----------
  const shNames = [];
  transfers.forEach((t, i) => {
    const src = t.src ?? {};
    const sh = ent(`sales_history_${i + 1}`, { ...t.base, ownership_transfer_date: t.date, ...(t.price != null ? { purchase_price_amount: t.price } : {}) },
      { ownership_transfer_date: src.date ?? [], purchase_price_amount: src.price ?? [] });
    rel('property_has_sales_history', p, sh);
    shNames.push(sh);
    if (t.deed) rel('sales_history_has_deed', sh, ent(`deed_${i + 1}`, { ...t.base, book: t.deed.book, page: t.deed.page }, { book: src.book ?? [], page: src.page ?? [] }));
  });
  bump(stats, `transfers_${transfers.length}`);
  // The current owner goes on the base transfer that carries the deed, else on the newest base transfer.
  const baseIdx = transfers.map((t, i) => (t.added ? -1 : i)).filter((i) => i >= 0);
  const o = owner(ownerRaw);
  bump(stats, `owner_${o?.kind ?? (str(ownerRaw) ? 'unparsed' : 'none')}`);
  if (o && baseIdx.length) {
    const i = baseIdx.find((j) => transfers[j].deed) ?? baseIdx[0];
    const ob = ownerBase ?? transfers[i].base;
    const name = o.kind === 'company' ? 'company_1' : 'person_1';
    ent(name, o.kind === 'company'
      ? { ...ob, name: o.name, sunbiz_document_number: null }
      : { ...ob, first_name: o.first_name, last_name: o.last_name, middle_name: o.middle_name, prefix_name: null, suffix_name: o.suffix_name, birth_date: null, us_citizenship_status: null, veteran_status: null },
    Object.fromEntries(['name', 'first_name', 'last_name', 'middle_name', 'suffix_name'].map((k) => [k, ownerSrc])));
    rel(`sales_history_has_${o.kind}`, shNames[i], name);
    const ma = mailingOfLines(mail || [], stats);
    if (ma) rel(`${o.kind}_has_mailing_address`, name, ent('mailing_address_1', { ...ob, ...ma.fields }, ma.from));
  } else if (o) bump(stats, 'owner_not_written_no_transfer');
  const out = linkRequests({ entities, relationships }, seedRequest);
  if (map) recordMapped(map, out.entities, from, { [GIS]: gis, [CAMA]: cama, [REG]: reg, [AP]: ap });
  return { ...out, stats };
}

// ===================================== mapped work (elephant-cli map) =====================================
const SITE_STREET_FIELDS = ['street_number', 'street_pre_directional_text', 'street_name', 'street_suffix_type', 'street_post_directional_text', 'unit_identifier'];
const sameObject = (a, b) => JSON.stringify(Object.entries(a ?? {}).sort()) === JSON.stringify(Object.entries(b ?? {}).sort());
/**
 * Where the Seed's parcel identifier and site address are in the captures: { pid, street, city, zip } as [object, key]
 * pairs, each empty when the Seed is not what those columns give. A GIS parcel's are its row's PIN_NUM, SITE_ADDRESS,
 * CITY_DECODE and ZIPNUM (gisSite); an account's are its card 1 line (cardPin, cardSite).
 */
export function seedColumns(desc, g, cards, cama) {
  const none = { pid: [], street: [], city: [], zip: [] };
  if (g) {
    const same = sameObject(gisSite(g), desc.site);
    return { pid: str(g.PIN_NUM) === desc.parcel_identifier ? [[g, 'PIN_NUM']] : [], street: same ? [[g, 'SITE_ADDRESS']] : [],
      city: same ? [[g, 'CITY_DECODE']] : [], zip: same ? [[g, 'ZIPNUM']] : [], cityFilled: !!str(g.CITY_DECODE), zipFilled: !!str(g.ZIPNUM) };
  }
  if (!cards.length || !cama) return none;
  const C = [[cama.cards, cama.cards.indexOf(cards[0])]];
  const same = sameObject(cardSite(cards[0]), desc.site);
  // An extract account's identity is its REID (lexicon #240: accounts share their land PIN); a GIS parcel's is its PIN.
  const pidHere = cardPin(cards[0])?.pin === desc.parcel_identifier || str(cardField(cards[0], 'reid')) === desc.parcel_identifier;
  return { pid: pidHere ? C : [], street: same ? C : [], city: same ? C : [], zip: same ? C : [] };
}

/**
 * Records, through elephant-cli's ctx.map, the capture values each filled field was read from (with
 * `package --record-work`, one `work` record per JSONPath and field). `from` holds, per entity name and field, the
 * [object, key] pairs of the parsed captures; recordMapped finds each object's keys from its capture's root. A field
 * left null records nothing, and neither does a key that the row does not have (it is skipped). map only records here: its return value is
 * not used, so every value written is the one buildGroup computed.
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
// parcel is linked to the Seed's request, the input's source_http_request.json. The Seed's address (unnormalized_address)
// is no class of the County group since lexicon #238, so it is not linked.
const REQUEST_CLASSES = new Set(['company', 'deed', 'geometry', 'layout', 'location', 'lot', 'normalized_address', 'parcel',
  'person', 'property', 'sales_history', 'structure', 'tax', 'utility']);
export function requestClassOf(name) {
  const base = name.replace(/(_\d+)+$/, '');
  // address_1, mailing_address_1: lexicon #238 replaced the address class with normalized_address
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
    for (const r of Array.isArray(req) ? req : req ? [req] : []) link(name, r);
  }
  return { entities: [...out, ...requests], relationships: rels };
}

export async function handler(ctx) {
  if (!ctx.input.parcel || !ctx.input.parcel.parcel_identifier) throw new Error('input has no parcel.json with a parcel_identifier');
  const listed = ((ctx.input.captures && ctx.input.captures.captures) || []).map((c) => c.name);
  const meta = ctx.input.captures || {};
  const prop = meta.property;
  if (!prop || !prop.seed) throw new Error('captures.json has no property description');
  const pid = ctx.input.parcel && ctx.input.parcel.parcel_identifier;
  if (prop.seed.parcel_identifier !== pid) throw new Error(`captures.json is for ${prop.seed.parcel_identifier}, not ${pid}`);
  const read = async (name) => {
    if (!listed.includes(name)) return null;
    const c = JSON.parse(await ctx.readCapture(name));
    if (c.parcel_identifier !== prop.key) throw new Error(`capture ${name} is for ${c.parcel_identifier}, not ${prop.key}`);
    return c;
  };
  const gis = await read(GIS);
  const cama = await read(CAMA);
  const urls = Object.fromEntries(Object.entries(meta.provenance?.[CAMA]?.files ?? {}).map(([k, v]) => [k, v.request_url ?? null]));
  const reg = await read(REG);
  const ap = await read(AP);
  const map = typeof ctx.map === 'function' ? ctx.map : null;
  const { entities, relationships, stats } = buildGroup(prop, gis, cama, urls, {}, reg, ctx.input.source_http_request || null, map, ap);
  // `elephant-cli transform` stages no Seed: the handler writes the parcel entity the group links (the input's parcel.json,
  // unchanged), so every parcel_identifier in the group is the input's.
  await ctx.writeJson('parcel', ctx.input.parcel);
  for (const e of entities) await ctx.writeJson(e.name, e.obj);
  for (const r of relationships) await ctx.writeRelationship(r);
  if (ctx.logger && ctx.logger.info) ctx.logger.info(JSON.stringify({ parcel: prop.key, stats }));
}
