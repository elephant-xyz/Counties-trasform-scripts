// Collin County, TX (collin-tx): per-parcel County handler for `elephant-cli package`, from the raw Collin Central
// Appraisal District files archived in Oracle prepare (see README.md). Self-contained ES module: no network, no
// filesystem, no imports. Never reads a published Atlas group.
//
// Input (one zip per real-property account, written by split.mjs):
//   parcel.json, address.json   the Seed (seedFiles below, the rules of the published conversion)
//   captures.json               { captures: [{name, path}], provenance: { <source>: {...} } }
//   captures/cama.json          { parcel_identifier, source, records: [roll row] }        (data.texas.gov 5tkr-3759)
//   captures/gis-parcels.json   { parcel_identifier, source, records: [{ page, request, feature }] } (CCAD ArcGIS layer 4)
//
// Rules ported from the published conversion (branch collin-tx-scripts, collin/adapter/transform.mjs, Atlas TX/collin):
// propid is the parcel key; Personal (BPP) and Mineral accounts are not parcels; no sale price (Texas is a
// non-disclosure state); nothing the roll does not state is inferred.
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

export const CAMA = 'cama';
export const GIS = 'gis-parcels';
export const HISTORY = 'cama-history'; // earlier yearly rolls (data.texas.gov 2020-2025), same layout as the cama roll
export const LEGACY = 'legacy-export'; // CCAD legacy export (AD_Public.mdb) extract: beds, baths, stories
export const ROLL_URL = 'https://data.texas.gov/resource/5tkr-3759.json';
export const ENTITY_URL = 'https://data.texas.gov/resource/6jr2-fr7b.json';

// Collin CAD entity list for roll year 2026 (data.texas.gov 6jr2-fr7b, GET ?year=2026&$limit=1000, fetched
// 2026-11-25T21:14:35Z, sha256 a0e766313b9a74a9c541ae467a1ea84eaabbcad4692b3b726a64212d92b53c78): code ->
// [entityname, entitytype, exemptionsoffered]. Not archived in Oracle prepare (see README "Known gaps").
export const ENTITY_YEAR = 2026;
export const ENTITIES = {"CAL":["Allen City","City","DP, FR, HS, OV65"],"CAN":["Anna City","City","DP, FR, HS, OV65"],"CBL":["Blue Ridge City","City","DP, OV65"],"CCL":["Celina City","City","DP, OV65"],"CCR":["Carrollton City","City","DP, FR, HS, OV65"],"CDA":["Dallas City","City","CCF, DP, FR, HS, OV65"],"CFC":["Farmersville City","City","DP, FR, GIT, OV65"],"CFR":["Frisco City","City","DP, FR, HS, OV65"],"CFV":["Fairview Town","City","DP, OV65"],"CGA":["Garland City","City","DP, FR, HS, OV65"],"CJO":["Josephine City","City","DP, FR, GIT, OV65"],"CLA":["Lavon City","City","DP, FR, GIT, HS, OV65"],"CLC":["Lowry Crossing City","City","DP, FR, OV65"],"CLU":["Lucas City","City","DP, HS, OV65"],"CMC":["McKinney City","City","CCF, DP, FR, GIT, OV65"],"CML":["Melissa City","City","CCF, DP, FR, HS, OV65"],"CMR":["Murphy City","City","DP, FR, GIT, OV65"],"CNH":["New Hope Town","City","DP, FR, GIT, OV65"],"CNV":["Nevada City","City","FR, GIT, OV65"],"CPK":["Parker City","City","FR, GIT, OV65"],"CPL":["Plano City","City","DP, FR, HS, OV65"],"CPN":["Princeton City","City","DP, FR, OV65"],"CPR":["Prosper Town","City","DP, FR, HS, OV65"],"CRC":["Richardson City","City","DP, OV65"],"CRY":["Royse City","City","DP, OV65"],"CSA":["Sachse City","City","DP, OV65"],"CSP":["St Paul Town","City","FR, GIT, OV65"],"CVA":["Van Alstyne City","City","DP, FR, OV65"],"CWS":["Weston Town","City","DP, FR, OV65"],"CWY":["Wylie City","City","DP, OV65"],"ECC1":["Collin Co Emergency Services Dist #1","Emergency District","FR, GIT"],"GCN":["Collin County","County","DP, FR, HS, OV65"],"JCN":["Collin College","Community College","DP, FR, GIT, HS, OV65"],"MCL02":["Celina MMD #2","Management District","FR, GIT"],"MNP1":["North Parkway MMD #1 (Sf Defined Area #1)","Management District","FR, GIT"],"MRWC":["Rainwater Crossing MMD","Management District","FR, GIT"],"RDTBR":["Collin County Road Dist (Trls of Blue Rdg)","Road District","FR, GIT"],"SAL":["Allen ISD","School District","DP, FR, HS, OV65"],"SAN":["Anna ISD","School District","DP, FR, HS, OV65"],"SBD":["Bland ISD","School District","DP, HS, OV65"],"SBL":["Blue Ridge ISD","School District","DP, HS, OV65"],"SCL":["Celina ISD","School District","DP, FR, HS, OV65"],"SCO":["Community ISD","School District","DP, HS, OV65"],"SFC":["Farmersville ISD","School District","DP, HS, OV65"],"SFR":["Frisco ISD","School District","DP, FR, HS, OV65"],"SLN":["Leonard ISD","School District","DP, HS, OV65"],"SLV":["Lovejoy ISD","School District","DP, HS, OV65"],"SMC":["McKinney ISD","School District","DP, FR, HS, OV65"],"SML":["Melissa ISD","School District","DP, HS, OV65"],"SPL":["Plano ISD","School District","DP, FR, HS, OV65"],"SPN":["Princeton ISD","School District","DP, FR, GIT, HS, OV65"],"SPR":["Prosper ISD","School District","DP, FR, GIT, HS, OV65"],"SRW":["Rockwall ISD","School District","DP, FR, HS, OV65"],"SRY":["Royse City ISD","School District","DP, FR, HS, OV65"],"STR":["Trenton ISD","School District","DP, HS, OV65"],"SVA":["Van Alstyne ISD","School District","DP, FR, GIT, HS, OV65"],"SWH":["Whitewright ISD","School District","DP, HS, OV65"],"SWY":["Wylie ISD","School District","DP, FR, HS, OV65"],"WBM":["Bainbridge MUD","Municipal Utility District","FR, GIT"],"WBMM3":["Blue Meadow MUD #3","Municipal Utility District","FR, GIT"],"WCCM1":["Collin County MUD #01","Municipal Utility District","DP, FR, GIT, OV65"],"WCCM2":["Collin County MUD #02","Municipal Utility District","DP, FR, GIT, OV65"],"WCCM4":["Collin County MUD #04","Municipal Utility District","FR, GIT"],"WCCM5":["Collin County MUD #05","Municipal Utility District","FR, GIT"],"WCCM6":["Collin County MUD #06","Municipal Utility District","FR, GIT"],"WCCW3":["Collin County WCID #3","Water Control & Improvement District","DP, FR, GIT, OV65"],"WCGM1":["Chambers Grove MUD #1","Municipal Utility District","FR, GIT"],"WCM10":["Collin County MUD #10","Municipal Utility District","FR, GIT"],"WDRM1":["Magnolia Pointe MUD #1","Municipal Utility District","DP, FR, GIT, OV65"],"WECM1":["East Collin County MUD #1","Municipal Utility District","FR, GIT"],"WEF1A":["East Fork FWSD #1A","Water District","FR, GIT"],"WEM1A":["Elevon MUD #1A","Municipal Utility District","FR, GIT"],"WLCM1":["Lc MUD #1","Municipal Utility District","FR, GIT"],"WLHM":["Lakehaven MUD","Municipal Utility District","FR, GIT"],"WM412":["Collin County MUD CR412","Municipal Utility District","FR, GIT"],"WMM1":["McKinney MUD #1","Municipal Utility District","DP, FR, GIT, OV65"],"WMM2":["McKinney MUD #2","Municipal Utility District","DP, FR, GIT, OV65"],"WNCM1":["North Collin County MUD #1","Municipal Utility District","FR, GIT"],"WRFM1":["Riverfield MUD #1","Municipal Utility District","FR, GIT"],"WRTM1":["Raintree MUD #1","Municipal Utility District","FR, GIT"],"WSE":["Seis Lagos Utility Dist","Municipal Utility District","DP, GIT, HS, OV65"],"WSEM1":["Southeast Collin Co MUD #1","Municipal Utility District","FR, GIT"],"WSM":["Serenade MUD","Municipal Utility District","FR, GIT"],"WSPM":["Seven Springs MUD","Municipal Utility District","FR, GIT"],"WTCM":["Tickey Creek MUD","Municipal Utility District","FR, GIT"],"WUM1":["Uptown MUD #1","Municipal Utility District","FR, GIT"],"WVAM2":["Van Alstyne MUD #2","Municipal Utility District","DP, FR, GIT, OV65"],"WVAM3":["Van Alstyne MUD #3","Municipal Utility District","FR, GIT"],"WWPM1":["West Preston MUD #1","Municipal Utility District","FR, GIT"]};

// ===================================== helpers =====================================
const present = (v) => (v === undefined || v === null || String(v).trim() === '' ? null : v);
const num = (v) => (v === null ? null : Number.isFinite(Number(v)) ? Number(v) : null);
const int = (v) => (num(v) === null ? null : Math.trunc(num(v)));
const money = (v) => (num(v) === null ? null : Math.round(num(v) * 100) / 100);
const isoDate = (v) => (v ? String(v).slice(0, 10) : null);
const year = (v) => { const y = int(v); return y && y >= 1700 && y <= 2100 ? y : null; };
const bump = (stats, key, n = 1) => { stats[key] = (stats[key] || 0) + n; };
// Unique codes in first-seen order: the roll repeats a code in a few rows (19 accounts list exemptcodes 'HS,HS');
// a repeat is the same exemption, not a second one, and would write the same output name twice.
const splitCodes = (v) => (v ? [...new Set(String(v).split(/[,\s]+/).map((s) => s.trim().toUpperCase()).filter(Boolean))] : []);

/** A request object with the same members as the archived receipt's request (method, url, multiValueQueryString). */
export function requestOf(r) {
  if (!r || !r.url) throw new Error('capture without a request');
  const out = { method: r.method || 'GET', url: r.url };
  if (r.multiValueQueryString && Object.keys(r.multiValueQueryString).length) out.multiValueQueryString = r.multiValueQueryString;
  return out;
}

// ===================================== Seed =====================================
const DIRECTIONS = new Set(['N', 'S', 'E', 'W', 'NE', 'NW', 'SE', 'SW']);
// lexicon #240 normalized_address.street_name: a lone N/S/E/W only as an initial inside the name
const STREET_NAME_240 = /^(?!.*\b(?:NE|NW|SE|SW)\b)(?!(?:E|N|S|W)\b(?! [A-Z]\b))(?!(?:N|S) (?:E|W)\b)(?!.*\b(?:E|N|S|W)$).*$/;
// Lexicon street_suffix_type values as the published conversion matched them (USPS abbreviations only).
const SUFFIXES = ['Rds','Blvd','Lk','Pike','Ky','Vw','Curv','Psge','Ldg','Mt','Un','Mdw','Via','Cor','Kys','Vl','Pr','Cv','Isle','Lgt','Hbr','Btm','Hl','Mews','Hls','Pnes','Lgts','Strm','Hwy','Trwy','Skwy','Is','Est','Vws','Ave','Exts','Cvs','Row','Rte','Fall','Gtwy','Wls','Clb','Frk','Cpe','Fwy','Knls','Rdg','Jct','Rst','Spgs','Cir','Crst','Expy','Smt','Trfy','Cors','Land','Uns','Jcts','Ways','Trl','Way','Trlr','Aly','Spg','Pkwy','Cmn','Dr','Grns','Oval','Cirs','Pt','Shls','Vly','Hts','Clf','Flt','Mall','Frds','Cyn','Lndg','Mdws','Rd','Xrds','Ter','Prt','Radl','Grvs','Rdgs','Inlt','Trak','Byu','Vlgs','Ctr','Ml','Cts','Arc','Bnd','Riv','Flds','Mtwy','Msn','Shrs','Rue','Crse','Cres','Anx','Drs','Sts','Holw','Vlg','Prts','Sta','Fld','Xrd','Wall','Tpke','Ft','Bg','Knl','Plz','St','Cswy','Bgs','Rnch','Frks','Ln','Mtn','Ctrs','Orch','Iss','Brks','Br','Fls','Trce','Park','Gdns','Rpds','Shl','Lf','Rpd','Lcks','Gln','Pl','Path','Vis','Lks','Run','Frg','Brg','Sqs','Xing','Pln','Glns','Blfs','Plns','Dl','Clfs','Ext','Pass','Gdn','Brk','Grn','Mnr','Cp','Pne','Spur','Opas','Upas','Tunl','Sq','Lck','Ests','Shr','Dm','Mls','Wl','Mnrs','Stra','Frgs','Frst','Flts','Ct','Mtns','Frd','Nck','Ramp','Vlys','Pts','Bch','Loop','Byp','Cmns','Fry','Walk','Hbrs','Dv','Hvn','Blf','Grv','Crk'];
const SUFFIX_BY_UPPER = new Map(SUFFIXES.map((s) => [s.toUpperCase(), s]));
const cityOf = (v) => { const c = v ? String(v).toUpperCase().trim().replace(/\s+/g, ' ') : null; return c && /^[A-Z\s\-']+$/.test(c) ? c : null; };

/** The account is a real-property parcel (the published group skipped Personal and Mineral accounts). */
export function isParcel(row) { return !!row && !!String(row.propid || '').trim() && row.proptype !== 'Personal' && row.proptype !== 'Mineral'; }

/**
 * Seed files of one roll row, as the published conversion wrote them: the situs address is structured when every part
 * maps to the lexicon, otherwise the roll's situsconcat. request: the roll page request whose stored response holds
 * the row. Since lexicon #225 it is not a field of parcel/address: it is returned as `request`, which the split
 * writes as the input's source_http_request.json (so the property CID is a new one).
 */
export function seedFiles(row, request) {
  const propid = String(present(row.propid) ?? '').trim();
  const g = (k) => present(row[k]);
  const numb = g('situsbldgnum'), name = g('situsstreetname'), prefix = g('situsstreetprefix'), suffix = g('situsstreetsuffix');
  const unit = g('situsunit'), zip = g('situszip'), city = cityOf(g('situscity'));
  const postal = zip && /^\d{5}/.test(String(zip)) ? String(zip).slice(0, 5) : null;
  const plus4 = zip && /^\d{5}-?\d{4}$/.test(String(zip)) ? String(zip).replace('-', '').slice(5) : null;
  const common = { city_name: city, postal_code: postal, state_code: 'TX', county_name: 'Collin', country_code: 'US', block: g('legalabssubblock'), lot: g('legalabssublot') };
  const sfx = suffix ? SUFFIX_BY_UPPER.get(String(suffix).toUpperCase().trim()) : null;
  let reason = null;
  if (!numb) reason = 'no_street_number';
  else if (!name) reason = 'no_street_name';
  else if (!STREET_NAME_240.test(String(name))) reason = 'direction_inside_street_name';
  else if (prefix && !DIRECTIONS.has(String(prefix).toUpperCase().trim())) reason = 'unmapped_prefix';
  else if (suffix && !sfx) reason = 'unmapped_suffix';
  else if (!city || !postal) reason = 'no_city_or_zip';
  const address = reason ? { ...common, unnormalized_address: g('situsconcat') } : {
    ...common,
    street_number: String(numb).trim(), street_name: String(name).trim(),
    street_pre_directional_text: prefix ? String(prefix).toUpperCase().trim() : null, street_post_directional_text: null,
    street_suffix_type: sfx ?? null, unit_identifier: unit ? String(unit).trim() : null, plus_four_postal_code: plus4,
    route_number: null, township: null, range: null, section: null,
  };
  return { parcel: { parcel_identifier: propid }, address, structured: !reason, reason, request: requestOf(request) };
}

// ===================================== property =====================================
// Texas PTAD state category code -> lexicon property_type / usage (published table).
export function classify(row) {
  const code = String(present(row.propcategorycode) ?? '');
  const sub = String(present(row.propsubtype) ?? '') === 'Commercial' ? 'Commercial' : 'Residential';
  const improved = (num(present(row.currvalimprv)) ?? 0) > 0;
  if (row.proptype === 'Mobile Home' || code.startsWith('M')) return { property_type: 'MobileHome', property_usage_type: 'Residential', structure_form: 'MobileHome' };
  // A is a single-family residence. An undivided-interest account (udipropflag, e.g. "LOT 1; UDI 2025, Undivided Interest
  // 50%") is a share of the ownership of that whole lot and house, not a unit of a building: it is mapped by what the
  // property is, like every other A account (Bexar and Harris map their undivided-interest accounts the same way).
  if (code === 'A') return { property_type: 'SingleFamily', property_usage_type: 'Residential', structure_form: 'SingleFamilyDetached' };
  if (code === 'B') return { property_type: 'MultipleFamily', property_usage_type: 'Residential', structure_form: null };
  // C (vacant lots) and unimproved O (residential inventory): land, a LandParcel (lexicon #238 lists VacantLand among
  // property_type's deprecated values; its property_has_address rule lets only a LandParcel carry a street with no house
  // number, Option A). build_status stays VacantLand. A C account with an improvement value keeps VacantLand.
  if (code.startsWith('C')) return { property_type: improved ? 'VacantLand' : 'LandParcel', property_usage_type: sub, structure_form: null };
  if (code === 'O') return { property_type: improved ? 'SingleFamily' : 'LandParcel', property_usage_type: 'Residential', structure_form: null };
  if (code.startsWith('D')) return { property_type: 'LandParcel', property_usage_type: 'Agricultural', structure_form: null };
  if (code === 'E') return { property_type: improved ? 'SingleFamily' : 'LandParcel', property_usage_type: 'Residential', structure_form: null };
  if (code === 'F1') return { property_type: improved ? 'Building' : 'LandParcel', property_usage_type: 'Commercial', structure_form: null };
  if (code === 'F2') return { property_type: improved ? 'Building' : 'LandParcel', property_usage_type: 'Industrial', structure_form: null };
  if (code.startsWith('J')) return { property_type: 'LandParcel', property_usage_type: 'Utility', structure_form: null };
  return { property_type: 'LandParcel', property_usage_type: 'Unknown', structure_form: null };
}

export const DEED_TYPE = {
  WD: 'Warranty Deed', WDNL: 'Warranty Deed', SWD: 'Special Warranty Deed', SWDNL: 'Special Warranty Deed',
  QCD: 'Quitclaim Deed', CORRD: 'Correction Deed', GD: 'Gift Deed', TODD: 'Transfer on Death Deed',
  STD: "Sheriff's Deed", TD: "Trustee's Deed", ROW: 'Right of Way Deed', ALD: "Administrator's Deed",
};

// ===================================== owners =====================================
const COMPANY_RE = /\b(LLC|L\.L\.C|INC|CORP|CORPORATION|COMPANY|CO|LP|LTD|LLP|PLLC|PARTNERSHIP|TRUST|BANK|ASSOCIATION|ASSN|HOA|HOMES|HOLDINGS|PROPERTIES|INVESTMENTS|CHURCH|CITY OF|COUNTY|ISD|DISTRICT|STATE OF|FUND|VENTURES|GROUP|PARTNERS)\b/i;
const titleCase = (s) => s.toLowerCase().replace(/(^|[ \-'])([a-z])/g, (m, p, c) => p + c.toUpperCase());
const NAME_RE = /^[A-Z][a-z]*([ \-',.][A-Za-z][a-z]*)*$/;

const NAME_TOKEN = /^[A-Z][A-Z'\-]*$/;
const NAME_SUFFIX = { JR: 'Jr.', SR: 'Sr.', II: 'II', III: 'III', IV: 'IV' };
const personOf = (last, first, middle, suffix) => {
  const [l, f, m] = [last, first, middle].map((x) => (x ? titleCase(x) : null));
  if (![l, f].every((x) => NAME_RE.test(x)) || (m && !NAME_RE.test(m))) return null;
  return { kind: 'person', last: l, first: f, middle: m, suffix: suffix ?? null };
};
// tokens of one name, its suffix (JR, SR, II, III, IV) taken out
const nameTokens = (s) => { let suffix = null; const t = String(s).trim().split(' ').filter(Boolean).filter((x) => (NAME_SUFFIX[x] && !suffix ? ((suffix = NAME_SUFFIX[x]), false) : true)); return { t, suffix, ok: t.every((x) => NAME_TOKEN.test(x)) }; };
// "LAST FIRST [MIDDLE]"
function lastFirst(s) { const { t, suffix, ok } = nameTokens(s); return ok && t.length >= 2 && t.length <= 3 ? personOf(t[0], t[1], t[2], suffix) : null; }

/**
 * Owners on the roll -> a company, one or two persons, or unmapped. CCAD writes one owner as "LAST FIRST [MIDDLE]", a
 * second owner sharing the surname as "LAST FIRST [M] & FIRST2 [M2]" (M2 a single letter) or "... & FIRST2 [M2] LAST",
 * and a second owner with
 * an own name as "LAST FIRST [M] &" with the second name on ownernameaddtl. A second name is read only when its order
 * is certain: one first name or first name and initial after "&"; on ownernameaddtl, a name that ends with the first
 * owner's surname ("FIRST2 [M2] LAST") or starts with it ("LAST FIRST2 [M2]"). Anything else (two full words after
 * "&", "ETAL", "- LE", "%", "/", a c/o line, three or more owners) is not guessed: unmapped.
 */
export function owner(row) {
  const raw = present(row.ownername);
  if (!raw) return { kind: 'none' };
  const name = String(raw).trim().replace(/\s+/g, ' ');
  if (COMPANY_RE.test(name)) return { kind: 'company', name };
  const addtl = present(row.ownernameaddtl) ? String(row.ownernameaddtl).trim().replace(/\s+/g, ' ').toUpperCase() : null;
  const up = name.toUpperCase();
  if (/[/,%]|\bETAL\b|\bET AL\b|\s-\s|\bC\/O\b/.test(up) || (addtl && (/[/,%&]|\bETAL\b|\bET AL\b|\s-\s|\bC\/O\b|^C\//.test(addtl) || COMPANY_RE.test(addtl)))) return { kind: 'unmapped', reason: 'joint_or_complex_name' };
  const segs = up.split('&').map((x) => x.trim());
  if (segs.length > 2) return { kind: 'unmapped', reason: 'joint_or_complex_name' };
  if (segs.length === 1) {
    if (addtl) return { kind: 'unmapped', reason: 'joint_or_complex_name' };
    const parts = name.split(' ');
    if (parts.length < 2 || parts.length > 3 || parts.some((p) => !/^[A-Z][A-Z'\-]*$/.test(p))) return { kind: 'unmapped', reason: 'unparsed_person_name' };
    const [last, first, middle] = parts.map(titleCase);
    if (![last, first].every((p) => NAME_RE.test(p))) return { kind: 'unmapped', reason: 'name_pattern' };
    return { kind: 'person', last, first, middle: middle && NAME_RE.test(middle) ? middle : null, list: [{ kind: 'person', last, first, middle: middle && NAME_RE.test(middle) ? middle : null, suffix: null }] };
  }
  const a = lastFirst(segs[0]);
  if (!a) return { kind: 'unmapped', reason: 'joint_name_unparsed' };
  const surname = segs[0].split(' ')[0];
  let b = null;
  if (segs[1] && !addtl) {
    const { t, suffix, ok } = nameTokens(segs[1]);
    if (ok && t.length === 1) b = personOf(surname, t[0], null, suffix);
    else if (ok && t.length === 2 && t[1].length === 1) b = personOf(surname, t[0], t[1], suffix);
    else if (ok && (t.length === 2 || t.length === 3) && t.at(-1) === surname) b = personOf(surname, t[0], t.length === 3 ? t[1] : null, suffix);
  } else if (!segs[1] && addtl) {
    const { t, suffix, ok } = nameTokens(addtl);
    if (ok && t.length >= 2 && t.length <= 3) {
      const endsWith = t.at(-1) === surname; const startsWith = t[0] === surname;
      if (endsWith && !startsWith) b = personOf(t.at(-1), t[0], t.length === 3 ? t[1] : null, suffix);
      else if (startsWith && !endsWith) b = personOf(t[0], t[1], t[2], suffix);
    }
  }
  if (!b) return { kind: 'unmapped', reason: 'joint_name_ambiguous' };
  return { kind: 'persons', list: [a, b] };
}

/**
 * Owner mailing address as a normalized_address (lexicon #238): one street line (owneraddrline1 or owneraddrline2; two
 * lines are not one street address) split by the shared rules, with owneraddrcity, owneraddrstate and owneraddrzip. A
 * foreign country, a PO box or a line the rules cannot parse is not written (counted in the stats).
 */
export function mailingAddress(row, base, stats = {}) {
  const g = (k) => present(row[k]);
  const lines = ['owneraddrline1', 'owneraddrline2'].filter((k) => g(k) !== null);
  if (!lines.length) return null;
  if (g('owneraddrcountry')) { bump(stats, 'mailing_address_not_written_NOT_US_STATE'); return null; }
  if (lines.length > 1) { bump(stats, 'mailing_address_not_written_SEVERAL_LINES'); return null; }
  const fields = mailingNormalized({ street: String(g(lines[0])), city: g('owneraddrcity'), state: g('owneraddrstate'),
    zip: g('owneraddrzip') === null ? null : String(g('owneraddrzip')).replace(/\s/g, '') }, stats);
  return fields ? { obj: { ...base, ...fields }, line: lines[0] } : null;
}

// ===================================== tax =====================================
const JURISDICTION_TYPE = {
  City: 'Municipal', County: 'County', 'Community College': 'Community College District',
  'Municipal Utility District': 'Utility District', 'Water Control & Improvement District': 'Water District',
  'Water District': 'Water District', 'Emergency District': 'Special District',
  'Management District': 'Special District', 'Road District': 'Special District',
};
export function jurisdictionType(name, type) {
  if (type === 'School District') return /\bISD\b/.test(name) ? 'Independent School District' : 'School District';
  return JURISDICTION_TYPE[type] ?? null;
}
// Roll exemption code -> lexicon exemption_type (codes without a lexicon value stay unmapped and are counted).
export const EXEMPTION_TYPE = {
  HS: 'Homestead', OV65: 'Senior', OV65S: 'Senior', DP: 'Wid/Vet/Dis',
  DV1: 'Wid/Vet/Dis', DV2: 'Wid/Vet/Dis', DV3: 'Wid/Vet/Dis', DV4: 'Wid/Vet/Dis', DVHS: 'Wid/Vet/Dis',
};

function taxRecord(row, base, which) {
  const g = (k) => present(row[`${which}val${k}`]);
  const y = year(g('year'));
  if (!y) return null;
  const market = money(g('market')), assessed = money(g('assessed')), hscap = money(g('hscaploss'));
  const rec = {
    ...base, tax_year: y,
    property_building_amount: money(g('imprv')), property_land_amount: money(g('land')),
    monthly_tax_amount: null, yearly_tax_amount: null,
    period_start_date: `${y}-01-01`, period_end_date: `${y}-12-31`,
  };
  if (market !== null) rec.property_market_value_amount = market;
  if (assessed !== null) rec.property_assessed_value_amount = assessed;
  if (hscap !== null) rec.homestead_cap_loss_amount = hscap;
  return rec;
}

// ===================================== geometry =====================================
// ArcGIS outer rings are clockwise (negative shoelace area); counter-clockwise rings are holes, which the lexicon
// polygon cannot carry (counted, as published).
function signedArea(ring) {
  let s = 0;
  for (let i = 0; i < ring.length - 1; i++) s += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1];
  return s / 2;
}
export function outerRings(records, propid, stats = {}) {
  const out = [];
  for (const r of records) {
    const f = r.feature || {};
    if (String(f.attributes && f.attributes.propID) !== propid) throw new Error(`GIS feature for ${f.attributes && f.attributes.propID}, not ${propid}`);
    for (const ring of (f.geometry && f.geometry.rings) || []) {
      if (ring.length < 4) { bump(stats, 'geometry_ring_under_4_points'); continue; }
      if (signedArea(ring) > 0) { bump(stats, 'geometry_hole_not_written'); continue; }
      out.push({ request: requestOf(r.request), polygon: ring.map(([x, y]) => ({ latitude: y, longitude: x })),
        at: ['records', records.indexOf(r), 'feature', 'geometry', 'rings', f.geometry.rings.indexOf(ring)] });
    }
  }
  return out;
}

// ===================================== address repair =====================================
/**
 * The property's site address as a normalized_address (address_1, lexicon #238): the Seed's structured address parts
 * when the roll's parts map to the lexicon (copied, the Seed itself is not linked); otherwise the Seed's one-line situs
 * split by the synced _shared/address-repair rules. The Seed is never rewritten. property_has_address takes only an
 * address with a street name and number (and a unit for condo-like properties). Option A (18 Dec 2026): a LandParcel
 * whose situs has a street but no house number keeps its address with street_number null. Any other address that
 * cannot be repaired from the roll (no house number, unit required but the roll has none, no situs text) leaves no
 * property_has_address link; its reason code is counted.
 */
export function siteAddress(seed, prop, stats, row = null) {
  const a = seed.address;
  const needsUnit = unitRequired({ propertyType: prop.property_type, ownershipEstateType: prop.ownership_estate_type, structureForm: prop.structure_form, homesAtStreetAddress: 1 });
  const at = (...cols) => (row ? cols.filter((c) => present(row[c]) !== null).map((c) => [CAMA, ['records', 0, c]]) : []);
  if (seed.structured) {
    if (needsUnit && !a.unit_identifier) { bump(stats, 'address_repair_reason_UNIT_REQUIRED_NOT_FOUND'); return null; }
    if (schemaProblem(a)) { bump(stats, 'address_repair_reason_SCHEMA_PATTERN_FAIL'); return null; }
    bump(stats, 'address_structured_seed');
    // mapped work: the structured parts are the roll's own situs columns (seedFiles)
    const from = {
      street_number: at('situsbldgnum'), street_name: at('situsstreetname'), street_pre_directional_text: at('situsstreetprefix'),
      street_suffix_type: at('situsstreetsuffix'), unit_identifier: at('situsunit'), city_name: at('situscity'),
      postal_code: at('situszip'), plus_four_postal_code: at('situszip'),
    };
    return { from, obj: {
      source_http_request: seed.request,
      street_number: a.street_number, street_name: a.street_name, street_pre_directional_text: a.street_pre_directional_text,
      street_post_directional_text: a.street_post_directional_text, street_suffix_type: a.street_suffix_type,
      unit_identifier: a.unit_identifier, city_name: a.city_name, state_code: a.state_code, postal_code: a.postal_code,
      plus_four_postal_code: a.plus_four_postal_code, county_name: 'Collin', country_code: a.country_code || 'US', route_number: null,
    } };
  }
  if (!a.unnormalized_address) { bump(stats, 'address_repair_reason_NO_ADDRESS_TEXT'); return null; }
  const hint = { city: a.city_name, state: a.state_code };
  let parsed = parseAddress(a.unnormalized_address, hint);
  let optionA = false;
  if (parsed.status !== 'parsed' && parsed.reason === 'NO_HOUSE_NUMBER' && prop.property_type === 'LandParcel') {
    const fields = streetWithoutNumber(a.unnormalized_address, hint);
    if (fields) { parsed = { status: 'parsed', fields }; optionA = true; }
  }
  let reason = parsed.status === 'parsed' ? null : parsed.reason;
  if (!reason && needsUnit && !parsed.fields.unit_identifier) reason = 'UNIT_REQUIRED_NOT_FOUND';
  if (reason) { bump(stats, `address_repair_reason_${reason}`); return null; }
  // The roll also states the parts on their own: a split that reads them differently (for example Plano's lettered
  // "E AVE", street name E, read as the direction E) is not true to the source and is not written.
  // Periods and apostrophes are dropped on both sides, as the shared rules drop them (USPS Pub 28: "KAREN'S CT" is
  // written KARENS CT), so the roll's "KAREN'S" agrees with the split's "KARENS" (as in Wake).
  const up = (v) => (v == null ? '' : String(v).toUpperCase().replace(/[.']/g, '').replace(/\s+/g, ' ').trim());
  if (row && (up(parsed.fields.street_number) !== up(row.situsbldgnum) || up(parsed.fields.street_name) !== up(row.situsstreetname)
    || (present(row.situsunit) && up(parsed.fields.unit_identifier) !== up(row.situsunit)))) { bump(stats, 'address_repair_disagrees_with_roll_parts'); return null; }
  const f = { ...parsed.fields };
  // mapped work: the split's fields come from the roll's situsconcat; city and ZIP the split lacks from situscity and
  // situszip (the Seed's own fields)
  const from = Object.fromEntries(Object.keys(f).filter((k) => f[k] != null).map((k) => [k, at('situsconcat')]));
  const extra = { city_name: 'situscity', postal_code: 'situszip' };
  for (const k of ['city_name', 'state_code', 'postal_code']) if (!f[k] && a[k] && !schemaProblem({ ...f, [k]: a[k] })) { f[k] = a[k]; from[k] = extra[k] ? at(extra[k]) : []; }
  bump(stats, optionA ? 'address_option_a_land_no_house_number' : 'address_repaired');
  return { from, obj: {
    source_http_request: seed.request, ...f,
    county_name: 'Collin', country_code: a.country_code || 'US', route_number: null,
  } };
}

// lexicon #238: township, range, section and block moved from the address to the property's location, which the County
// group requires. The roll gives the block and lot of the legal description (legalabssubblock, legalabssublot), not
// township, range or section.
export function locationRecord(row, req) {
  const g = (k) => present(row[k]);
  const at = (c) => (g(c) !== null ? [[CAMA, ['records', 0, c]]] : []);
  return {
    obj: { source_http_request: req, township: null, range: null, section: null,
      block: g('legalabssubblock') !== null ? String(g('legalabssubblock')) : null,
      lot: g('legalabssublot') !== null ? String(g('legalabssublot')) : null },
    from: { block: at('legalabssubblock'), lot: at('legalabssublot') },
  };
}

// ============================ lexicon #225: source_http_request entities ============================
// source_http_request is its own class and request_identifier is gone: no entity carries either field. Each distinct
// request is written once as source_http_request_<n> and linked from every entity that cited it with
// <class>_has_source_http_request. The Seed's entities (written by the split, not here) are linked to the input's
// source_http_request.json: seedLink = {names: ['parcel', ...], request, requests?: {<name>: request}}
// (`requests`: a Seed entity whose own request is known and is not the input's).
const REQUEST_CLASSES = ['company', 'deed', 'file', 'flood_storm_information', 'geometry', 'layout', 'location', 'lot',
  'normalized_address', 'parcel', 'person', 'property', 'property_improvement', 'sales_history', 'structure', 'tax', 'tax_exemption',
  'tax_jurisdiction', 'utility', 'work'];
export function requestClassOf(name) {
  // address_1, mailing_address_2: lexicon #238 replaced the address class with normalized_address
  if (/(^|_)address(_|$)/.test(name)) return 'normalized_address';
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
// What each written field was read from, for elephant-cli's map (`package --record-work`): `from` names, per field,
// the source values as [capture, keys from the capture's root] (the JSONPath `elephant-cli units` lists). A field
// computed from several values (a code lookup, a year's period dates, a ring's points) is recorded from each of them.
// The Seed's entities (parcel, address), fixed values and the embedded entity list are not mapped; address_1 is recorded
// from the roll's situs columns (or situsconcat, when it was split from it) and location from the legal columns; a jurisdiction is recorded from the roll's entitycodes that selected it.
// recordMapped calls map once per source value of every field the entity was written with (a null field records
// nothing); without map nothing is recorded and nothing else changes.
export function recordMapped(entities, sources, map) {
  if (!map) return;
  for (const { name, obj } of entities) {
    const from = sources.get(name);
    if (!from) continue;
    for (const [field, refs] of Object.entries(from)) {
      if (obj[field] == null) continue;
      for (const [capture, keys] of refs) map(capture, keys, { entity: name, field, class: requestClassOf(name) });
    }
  }
}

const nulls = (keys) => Object.fromEntries(keys.map((k) => [k, null]));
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
// layout fields the roll has no value for (required by the lexicon: written as null)
const LAYOUT_NULLS = ['flooring_material_type', 'has_windows', 'window_design_type', 'window_material_type', 'window_treatment_type',
  'furnished', 'paint_condition', 'flooring_wear', 'clutter_level', 'visible_damage', 'countertop_material',
  'cabinet_style', 'fixture_finish_quality', 'design_style', 'natural_light_quality', 'decor_elements', 'pool_type',
  'pool_equipment', 'spa_type', 'safety_features', 'view_type', 'lighting_features', 'condition_issues', 'pool_condition',
  'pool_surface_type', 'pool_water_quality'];

// Polygon points of one account above which its polygons are not recorded as mapped work (see buildGroup).
export const MAP_POLYGON_POINTS = 200;

// The roll columns classify() read for property_type, property_usage_type and structure_form.
function classifyColumns(row) {
  const code = String(present(row.propcategorycode) ?? '');
  const cols = ['proptype', 'propcategorycode'];
  if (code.startsWith('C')) cols.push('propsubtype');
  if (['O', 'E', 'F1', 'F2'].includes(code) || code.startsWith('C')) cols.push('currvalimprv');
  return cols;
}

// ===================================== County group =====================================
/**
 * One account's County group from its raw rows. cama: captures/cama.json; gis: captures/gis-parcels.json (or null).
 * Returns { entities: [{name, obj}], relationships: [{type, name, from, to}], stats }; the Seed's entity "parcel"
 * (written by the split, never rewritten) is linked; the Seed's address is not (no class of the County group since
 * lexicon #238). seedLink: {names, request}, the Seed's entities and the input's source_http_request.json (linkRequests).
 */
export function buildGroup(cama, gis, pid, stats = {}, seedLink = null, map = null, extra = {}) {
  const history = extra.history || null; const legacy = extra.legacy || null;
  const rows = cama.records || [];
  if (rows.length !== 1) throw new Error(`${pid}: ${rows.length} roll rows (expected exactly 1)`);
  const row = rows[0];
  const propid = String(present(row.propid) ?? '').trim();
  if (propid !== pid) throw new Error(`roll row is for ${propid}, not ${pid}`);
  if (!isParcel(row)) throw new Error(`${pid}: ${row.proptype} account is not a real-property parcel`);
  const req = requestOf(cama.source && cama.source.request);
  const base = { source_http_request: req };
  const g = (k) => present(row[k]);
  const entities = []; const relationships = []; const rc = {}; const sources = new Map();
  const ent = (name, obj, from = null) => { entities.push({ name, obj }); if (from) sources.set(name, from); return name; };
  const rel = (type, from, to) => { rc[type] = (rc[type] || 0) + 1; relationships.push({ type, name: `relationship_${type}_${rc[type]}`, from, to }); };
  // the roll columns of the account's row that hold a value: ['cama', ['records', 0, <column>]]
  const col = (...columns) => columns.filter((c) => g(c) !== null).map((c) => [CAMA, ['records', 0, c]]);

  // property
  const seed = seedFiles(row, req);
  const cls = classify(row);
  const improved = (num(g('currvalimprv')) ?? 0) > 0;
  const area = int(g('imprvmainarea'));
  const built = year(g('imprvyearbuilt'));
  const units = int(g('imprvunits'));
  const propObj = {
    ...base, parcel_identifier: propid,
    property_legal_description_text: g('legaldescription'),
    property_type: cls.property_type, property_usage_type: cls.property_usage_type,
    ...(cls.structure_form ? { structure_form: cls.structure_form } : {}),
    build_status: improved ? 'Improved' : 'VacantLand',
    ...(built ? { property_structure_built_year: built } : {}),
    ...(area && area >= 10 ? { livable_floor_area: String(area) } : {}),
    ...(units ? { number_of_units: units } : {}),
    ...(g('legalabssubname') ? { subdivision: g('legalabssubname') } : {}),
  };
  const classified = col(...classifyColumns(row));
  const prop = ent('property', propObj, {
    parcel_identifier: col('propid'), property_legal_description_text: col('legaldescription'),
    property_type: classified, property_usage_type: classified, structure_form: classified,
    build_status: col('currvalimprv'), property_structure_built_year: col('imprvyearbuilt'),
    livable_floor_area: col('imprvmainarea'), number_of_units: col('imprvunits'), subdivision: col('legalabssubname'),
  });
  rel('property_has_parcel', prop, 'parcel');
  // the site address (normalized_address); the Seed's own address is no class of the County group since lexicon #238
  const site = siteAddress(seed, propObj, stats, row);
  if (site) rel('property_has_address', prop, ent('address_1', site.obj, site.from));
  const loc = locationRecord(row, req);
  rel('property_has_location', prop, ent('location', loc.obj, loc.from));

  // lot
  const sqft = int(g('landsizesqft')), acres = num(g('landsizeacres'));
  rel('property_has_lot', prop, ent('lot', {
    ...base,
    lot_type: acres === null ? null : acres > 0.25 ? 'GreaterThanOneQuarterAcre' : 'LessThanOrEqualToOneQuarterAcre',
    lot_length_feet: null, lot_width_feet: null,
    lot_area_sqft: sqft && sqft >= 1 ? sqft : null, lot_size_acre: acres,
    landscaping_features: null, view: null, fencing_type: null, fence_height: null, fence_length: null,
    driveway_material: null, driveway_condition: null, lot_condition_issues: null,
  }, { lot_type: col('landsizeacres'), lot_area_sqft: col('landsizesqft'), lot_size_acre: col('landsizeacres') }));

  // layout: the roll's improvement summary. A residential account's main improvement area is its living area
  // (imprvmainarea, imprvyearbuilt); imprvpoolflag marks a pool. CCAD publishes no other improvement detail (rooms,
  // segments) in these files.
  const layout = (n, space, obj, from) => rel('property_has_layout', prop, ent(`layout_${n}`, {
    ...base, space_type: space, space_type_index: String(n), ...obj, ...nulls(LAYOUT_NULLS),
  }, { space_type: from, is_finished: from, is_exterior: from, size_square_feet: from, livable_area_sq_ft: from, built_year: col('imprvyearbuilt') }));
  let layoutN = 0;
  if (improved && cls.property_usage_type === 'Residential' && area && area >= 10) {
    layout(++layoutN, 'Living Area', { size_square_feet: area, livable_area_sq_ft: area, built_year: built, is_finished: true, is_exterior: false }, col('imprvmainarea'));
    bump(stats, 'layout_living_area');
  }
  if (row.imprvpoolflag === true || String(row.imprvpoolflag).toLowerCase() === 'true') {
    layout(++layoutN, 'Pool Area', { size_square_feet: null, built_year: null, is_finished: false, is_exterior: true }, col('imprvpoolflag'));
    bump(stats, 'layout_pool');
  }

  // legacy export (AD_Public.mdb): stories -> structure; beds -> one Bedroom layout each; baths "N" / "N.5" -> N Full
  // Bathroom layouts (+ one Half Bathroom). Values that are not a whole number of rooms ("2.5" beds, "4.5.5" baths) are
  // not read. Only for an improved residential account; a legacy row for another prop_id is refused.
  const lrow = legacy && (legacy.records || [])[0];
  if (lrow && String(lrow.prop_id).trim() !== propid) throw new Error(`${LEGACY} row for ${lrow.prop_id} in ${pid}`);
  if (lrow && improved && cls.property_usage_type === 'Residential') {
    const lc = (c) => [[LEGACY, ['records', 0, c]]];
    const st = Number(String(lrow.stories ?? '').trim());
    if (Number.isInteger(st) && st >= 1 && st <= 10) {
      rel('property_has_structure', prop, ent('structure', { ...base, ...nulls(STRUCTURE_REQUIRED), number_of_stories: st }, { number_of_stories: lc('stories') }));
      bump(stats, 'structure_stories');
    }
    const beds = String(lrow.beds ?? '').trim();
    if (/^\d{1,2}$/.test(beds) && Number(beds) > 0) {
      for (let i = 0; i < Number(beds); i++) layout(++layoutN, 'Bedroom', { size_square_feet: null, built_year: null, is_finished: true, is_exterior: false }, lc('beds'));
      bump(stats, 'layout_bedrooms', Number(beds));
    } else if (beds) bump(stats, 'legacy_beds_not_read');
    const baths = String(lrow.baths ?? '').trim();
    const bm = baths.match(/^(\d{1,2})(\.5)?$/);
    if (bm && (Number(bm[1]) > 0 || bm[2])) {
      for (let i = 0; i < Number(bm[1]); i++) layout(++layoutN, 'Full Bathroom', { size_square_feet: null, built_year: null, is_finished: true, is_exterior: false }, lc('baths'));
      if (bm[2]) layout(++layoutN, 'Half Bathroom / Powder Room', { size_square_feet: null, built_year: null, is_finished: true, is_exterior: false }, lc('baths'));
      bump(stats, 'layout_bathrooms');
    } else if (baths) bump(stats, 'legacy_baths_not_read');
  }

  // geometry: one record per outer ring of the account's GIS features
  const rings = gis ? outerRings(gis.records || [], propid, stats) : [];
  if (!rings.length) bump(stats, 'geometry_none');
  // Each polygon point is two source units, and elephant-cli writes one work record per unit (about 30 ms CPU each):
  // the polygons of an account with more than MAP_POLYGON_POINTS points are not recorded (counted), so the run stays
  // well inside Transform's 60 s limit. Their values are written as always.
  const mapPolygons = rings.reduce((n, r) => n + r.polygon.length, 0) <= MAP_POLYGON_POINTS;
  if (map && rings.length && !mapPolygons) bump(stats, 'work_polygon_points_over_limit_not_recorded');
  rings.forEach((r, i) => rel('parcel_has_geometry', 'parcel', ent(`geometry_${i + 1}`, { source_http_request: r.request, polygon: r.polygon },
    mapPolygons ? { polygon: [[GIS, r.at]] } : null)));

  // tax: certified (curr) and previous year; jurisdictions and exemptions for the current roll year
  const currYear = year(row.currvalyear);
  let taxN = 0;
  for (const which of ['curr', 'prev']) {
    const t = taxRecord(row, base, which);
    if (!t) continue;
    const v = (k) => col(`${which}val${k}`);
    const tax = ent(`tax_${++taxN}`, t, {
      tax_year: v('year'), period_start_date: v('year'), period_end_date: v('year'),
      property_building_amount: v('imprv'), property_land_amount: v('land'), property_market_value_amount: v('market'),
      property_assessed_value_amount: v('assessed'), homestead_cap_loss_amount: v('hscaploss'),
    });
    rel('property_has_tax', prop, tax);
    if (which !== 'curr' || t.tax_year !== currYear) continue;
    if (currYear !== ENTITY_YEAR) { bump(stats, 'jurisdictions_not_written_entity_year_mismatch'); continue; }
    const exempt = splitCodes(g('exemptcodes'));
    for (const e of exempt) if (!EXEMPTION_TYPE[e]) bump(stats, `exemption_unmapped_${e}`);
    const attached = new Set();
    for (const code of splitCodes(g('entitycodes'))) {
      const e = ENTITIES[code];
      if (!e) { bump(stats, `entity_unknown_${code}`); continue; }
      const [name, type, offered] = e;
      const jreq = { method: 'GET', url: ENTITY_URL, multiValueQueryString: { entitycode: [code], year: [String(currYear)] } };
      const j = ent(`tax_jurisdiction_${code.toLowerCase()}`, { source_http_request: jreq, jurisdiction_name: name, jurisdiction_type: jurisdictionType(name, type) },
        { jurisdiction_name: col('entitycodes'), jurisdiction_type: col('entitycodes') });
      rel('tax_has_tax_jurisdiction', tax, j);
      const off = new Set(splitCodes(offered));
      for (const x of exempt) {
        if (!EXEMPTION_TYPE[x] || !off.has(x)) continue;
        rel('tax_jurisdiction_has_tax_exemption', j, ent(`tax_exemption_${code.toLowerCase()}_${x.toLowerCase()}`, { ...base, exemption_type: EXEMPTION_TYPE[x], tax_year: currYear },
          { exemption_type: col('exemptcodes'), tax_year: col('currvalyear') }));
        attached.add(x);
      }
    }
    for (const x of exempt) if (EXEMPTION_TYPE[x] && !attached.has(x)) bump(stats, `exemption_not_offered_by_entities_${x}`);
  }

  // tax history: each earlier yearly roll's own year (currval*) and, for the earliest, its previous year (prevval*), for
  // every year the current roll does not carry. A year's own roll wins over the next roll's previous-year values.
  if (history) {
    const have = new Set(entities.filter((e) => /^tax_\d+$/.test(e.name)).map((e) => e.obj.tax_year));
    const cands = [];
    (history.records || []).forEach((r, i) => { for (const which of ['curr', 'prev']) cands.push({ r, i, which }); });
    cands.sort((a, b) => (a.which === b.which ? 0 : a.which === 'curr' ? -1 : 1));
    for (const { r, i, which } of cands) {
      if (String(r.row.propid ?? '').trim() !== propid) throw new Error(`${HISTORY} row for ${r.row.propid} in ${pid}`);
      const t = taxRecord(r.row, { source_http_request: requestOf(r.request) }, which);
      if (!t || have.has(t.tax_year)) continue;
      have.add(t.tax_year);
      const v = (k) => (present(r.row[`${which}val${k}`]) === null ? [] : [[HISTORY, ['records', i, 'row', `${which}val${k}`]]]);
      rel('property_has_tax', prop, ent(`tax_${++taxN}`, t, {
        tax_year: v('year'), period_start_date: v('year'), period_end_date: v('year'),
        property_building_amount: v('imprv'), property_land_amount: v('land'), property_market_value_amount: v('market'),
        property_assessed_value_amount: v('assessed'), homestead_cap_loss_amount: v('hscaploss'),
      }));
      bump(stats, 'tax_from_history');
    }
  }

  // The owners on the roll: with a recorded deed they are its buyers (sales_history_has_person / _company); without
  // one they are linked to the property (person_has_property / company_has_property). Each owner entity is linked to
  // the mailing address.
  const linkOwners = (to, via) => {
    const o = owner(row);
    bump(stats, `owner_${o.kind === 'unmapped' ? o.reason : o.kind}`);
    const list = o.kind === 'company' ? [o] : o.list || [];
    if (!list.length) return;
    const m = mailingAddress(row, base, stats);
    const mail = m ? m.obj : null;
    const street = m ? col(m.line) : [];
    const mailFrom = {
      street_number: street, street_pre_directional_text: street, street_name: street, street_suffix_type: street,
      street_post_directional_text: street, unit_identifier: street,
      city_name: col('owneraddrcity'), state_code: col('owneraddrstate'), postal_code: col('owneraddrzip'),
      plus_four_postal_code: col('owneraddrzip'),
    };
    const mailName = mail ? ent('mailing_address_1', mail, mailFrom) : null;
    const nameFrom = col('ownername', ...(o.kind === 'persons' && present(row.ownernameaddtl) ? ['ownernameaddtl'] : []));
    list.forEach((x, i) => {
      const e = x.kind === 'company'
        ? ent('company_1', { ...base, name: x.name, sunbiz_document_number: null }, { name: col('ownername') })
        : ent(`person_${i + 1}`, { ...base, first_name: x.first, last_name: x.last, middle_name: x.middle, prefix_name: null, suffix_name: x.suffix ?? null, birth_date: null, us_citizenship_status: null, veteran_status: null },
          { first_name: nameFrom, last_name: nameFrom, middle_name: nameFrom, suffix_name: nameFrom });
      if (via === 'sales_history') rel(`sales_history_has_${x.kind}`, to, e); else rel(`${x.kind}_has_property`, e, to);
      if (mailName) rel(`${x.kind}_has_mailing_address`, e, mailName);
    });
  };

  // latest recorded deed (the roll carries one); the owner as its buyer. No price: Texas non-disclosure.
  const deedDate = isoDate(g('deedeffdate') ?? g('deedfiledate'));
  if (deedDate) {
    const sh = ent('sales_history_1', { ...base, ownership_transfer_date: deedDate }, { ownership_transfer_date: col(g('deedeffdate') != null ? 'deedeffdate' : 'deedfiledate') });
    rel('property_has_sales_history', prop, sh);
    const deed = { ...base };
    const dt = DEED_TYPE[String(g('deedtypecd') ?? '').toUpperCase()];
    if (dt) deed.deed_type = dt; else if (g('deedtypecd')) bump(stats, `deed_type_unmapped_${String(g('deedtypecd')).toUpperCase()}`);
    if (g('deedbook')) deed.book = String(g('deedbook'));
    if (g('deedpage')) deed.page = String(g('deedpage'));
    if (g('deednum')) deed.instrument_number = String(g('deednum'));
    rel('sales_history_has_deed', sh, ent('deed_1', deed, { deed_type: col('deedtypecd'), book: col('deedbook'), page: col('deedpage'), instrument_number: col('deednum') }));
    linkOwners(sh, 'sales_history');
  } else {
    // no recorded deed on the roll: the current owners are linked to the property itself (person_has_property)
    bump(stats, 'owner_no_deed');
    linkOwners(prop, 'property');
  }

  // Earlier deeds are not taken from the yearly rolls: data.texas.gov refreshes their deed columns with the current
  // deed (a 2020 roll row carries a 2024 deed), so they are no deed history. Their owner names change without a deed,
  // which is no transfer either.

  const out = linkRequests(entities, relationships, seedLink);
  recordMapped(out.entities, sources, map);
  return { ...out, stats };
}

export async function handler(ctx) {
  if (!ctx.input.parcel || !ctx.input.parcel.parcel_identifier) throw new Error('input has no parcel.json with a parcel_identifier');
  const pid = ctx.input.parcel && ctx.input.parcel.parcel_identifier;
  const listed = ((ctx.input.captures && ctx.input.captures.captures) || []).map((c) => c.name);
  if (!listed.includes(CAMA)) throw new Error(`captures.json lists no ${CAMA}`);
  const cama = JSON.parse(await ctx.readCapture(CAMA));
  if (cama.parcel_identifier !== pid) throw new Error(`capture ${CAMA} is for ${cama.parcel_identifier}, not ${pid}`);
  let gis = null;
  if (listed.includes(GIS)) {
    gis = JSON.parse(await ctx.readCapture(GIS));
    if (gis.parcel_identifier !== pid) throw new Error(`capture ${GIS} is for ${gis.parcel_identifier}, not ${pid}`);
  }
  // The Seed's parcel is linked to its request. The Seed's address (unnormalized_address) is no class of the County
  // group since lexicon #238: it stays in the Seed only.
  const seedLink = { names: ['parcel'], request: ctx.input.source_http_request || null };
  const extra = {};
  for (const [key, name] of [['history', HISTORY], ['legacy', LEGACY]]) {
    if (!listed.includes(name)) continue;
    extra[key] = JSON.parse(await ctx.readCapture(name));
    if (extra[key].parcel_identifier !== pid) throw new Error(`capture ${name} is for ${extra[key].parcel_identifier}, not ${pid}`);
  }
  const { entities, relationships, stats } = buildGroup(cama, gis, pid, {}, seedLink, ctx.map || null, extra);
  // `elephant-cli transform` stages no Seed: the handler writes the parcel entity the group links (the input's parcel.json,
  // unchanged), so every parcel_identifier in the group is the input's.
  await ctx.writeJson('parcel', ctx.input.parcel);
  for (const e of entities) await ctx.writeJson(e.name, e.obj);
  for (const r of relationships) await ctx.writeRelationship(r);
  if (ctx.logger && ctx.logger.info) ctx.logger.info(JSON.stringify({ parcel: pid, stats }));
}
