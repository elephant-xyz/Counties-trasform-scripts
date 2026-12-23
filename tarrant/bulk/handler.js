// Tarrant County, TX: per-parcel County handler for `elephant-cli package`, built from the raw official files.
//
// Input zip (tarrant/bulk/split.mjs): parcel.json and address.json (the Seed), captures.json, and per source
//   captures/cama.json         the account's verbatim rows of TAD "Property Data" (PropertyData(Delimited).txt,
//                              pipe delimited, one row per deed instrument) and of the True Prodigy export
//                              (<date>_2026_APPRAISAL_INFO.TXT, fixed width, one row per owner / supplement)
//   captures/gis-parcels.json  the TAD OD_Parcels features whose TAXPIN equals the account's GIS_Link, each with
//                              the archived ArcGIS page request that returned it
// No network, no filesystem: the sandbox gives the handler its input and the write calls only.
//
// The rules are the ones that built Tarrant's first County publish (Atlas pull request 160):
// tarrant/transform/tarrant-tx/transform.mjs and the `pack` step of tarrant/capture/tarrant-tx/fetch.mjs on
// branch tarrant-recovered-code (pull request 756), ported unchanged except that the records come from the raw rows
// in the input zip instead of a packed rows.ndjson.gz. The split writes the registered Seed of a published account
// (verbatim) or, for a new one, the Seed built by seedFor() below.
//
// The Seed in the input zip (ctx.input.parcel, ctx.input.address) is never changed. Since lexicon #225 it carries no
// request_identifier or source_http_request (so a registered Seed gets a new property ID); its request is the input's
// source_http_request.json (ctx.input.source_http_request), linked from the Seed's parcel and address. The site address of the current roll (the address seedFor() builds, which equals the Seed's
// for every account whose situs did not change) is split by the synced _shared/address-repair rules into a
// structured address_1 linked from property_has_address (same step as bulk/handler.js). address_1 is its own entity,
// not the Seed's address object, so it follows the roll.
//
// Boundaries: an account with published geometry (captures/registered-geometry.json, from the registered Seeds
// lookup) gets those geometry objects verbatim, so their CIDs and parcel_has_geometry stay the published ones; an
// account without falls back to its OD_Parcels polygons.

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
  // a bare number left after the zero is a house number, not a street; a numbered street ("0 15TH ST E") is a street
  if (!t || /^\d+(?=[\s,]|$)/.test(t)) return null;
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
// Recorded request URL -> lexicon source_http_request (url without its query string).
export function sourceRequest(requestUrl, method = 'GET') {
  const u = new URL(requestUrl);
  const mv = {};
  for (const [k, v] of u.searchParams) (mv[k] = mv[k] || []).push(v);
  return { method, url: `${u.origin}${u.pathname}`, ...(Object.keys(mv).length ? { multiValueQueryString: mv } : {}) };
}
const str = (v) => (v == null ? null : String(v).replace(/\s+/g, ' ').trim() || null);
const num = (v) => { const s = str(v); return s == null || !Number.isFinite(Number(s)) ? null : Number(s); };
const titleCase = (s) => s.toLowerCase().replace(/(^|[ \-',.])([a-z])/g, (_, p, c) => p + c.toUpperCase());
const nulls = (keys) => Object.fromEntries(keys.map((k) => [k, null]));
const link = (f) => ({ '/': `./${f}` });
const bump = (stats, key, n = 1) => { stats[key] = (stats[key] || 0) + n; };
const isList = (v) => Array.isArray(v) && (v.length === 0 || Array.isArray(v[0]));
const pairsOf = (v) => (v === undefined ? [] : isList(v) ? v : [v]);
export const pad = (acct) => String(acct).trim().padStart(8, '0');
export const CAMA = 'cama'; export const GIS = 'gis-parcels'; // capture names

// ================================ raw records ================================
// PropertyData(Delimited).txt: the header line names the columns; a row is the file's line, split on '|'.
export function propertyDataRow(header, line) {
  const h = header.split('|'); const f = line.split('|');
  return Object.fromEntries(f.map((v, i) => [h[i] ?? `_extra_${i}`, v]));
}
// True Prodigy Legacy 8.0 export, file #2 Property (<date>_<year>_APPRAISAL_INFO.TXT): 1-based start, length
// (TP_Legacy8.0.32-AppraisalExportLayout.xlsx, sheet Property). Only these columns are read.
export const TP_FIELDS = {
  prop_id: [1, 12], prop_type_cd: [13, 5], sup_num: [23, 12], geo_id: [547, 50],
  situs_street_prefx: [1040, 10], situs_street: [1050, 50], situs_street_suffix: [1100, 10], situs_city: [1110, 30], situs_zip: [1140, 10],
  situs_num: [4460, 15], situs_unit: [4475, 5], entities: [5202, 140],
};
const tpCut = (line, [s, l]) => line.slice(s - 1, s - 1 + l).trim();
export const tpRecord = (line) => Object.fromEntries(Object.entries(TP_FIELDS).map(([k, v]) => [k, tpCut(line, v)]));
// File #7 Improvements, #8 Improvement Detail, #9 Improvement Features (same workbook, sheets Improvement,
// ImprovementDetail, ImprovementDetailAttributes): 1-based start, length. Only these columns are read.
export const TP_IMPROVEMENT_FIELDS = { prop_id: [1, 12], prop_val_yr: [13, 4], imprv_id: [17, 12], imprv_type_cd: [29, 10], imprv_type_desc: [39, 25], imprv_state_cd: [64, 5] };
export const TP_DETAIL_FIELDS = { prop_id: [1, 12], prop_val_yr: [13, 4], imprv_id: [17, 12], imprv_det_id: [29, 12], imprv_det_type_cd: [41, 10], imprv_det_type_desc: [51, 25], imprv_det_class_cd: [76, 10], yr_built: [86, 4], imprv_det_area: [94, 15] };
export const TP_ATTR_FIELDS = { prop_id: [1, 12], prop_val_yr: [13, 4], imprv_id: [17, 12], imprv_det_id: [29, 12], imprv_attr_id: [41, 12], imprv_attr_desc: [53, 25], imprv_attr_cd: [78, 10] };
export const tpCols = (fields) => (line) => Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, tpCut(line, v)]));
const SITUS_KEYS = ['situs_num', 'situs_street_prefx', 'situs_street', 'situs_street_suffix', 'situs_unit', 'situs_city', 'situs_zip'];

// The capture files of one parcel -> the record the original transform read (fetch.mjs `pack`):
//   appraisal: the account's PropertyData rows (RP R or C), with the file's request
//   situs: one True Prodigy row's situs fields (the first in file order; a later row with different situs and a
//          higher sup_num replaces it), or null
//   geometries: the OD_Parcels features whose TAXPIN is the first row's GIS_Link, with their page requests
export function buildRecord(caps, pid) {
  const cama = caps.cama;
  if (!cama) throw new Error('captures.json lists no cama capture');
  if (cama.parcel_identifier !== pid) throw new Error(`cama capture is for ${cama.parcel_identifier}, not ${pid}`);
  const pd = cama.records.property_data;
  const all = pd.rows.map((l) => propertyDataRow(pd.header, l));
  const rows = all.filter((r) => r.RP === 'R' || r.RP === 'C');
  if (!rows.length) throw new Error(`no real-property PropertyData row for ${pid}`);
  for (const r of rows) if (pad(r.Account_Num) !== pid) throw new Error(`PropertyData row for ${r.Account_Num} in ${pid}`);
  const src = cama.source;
  let situs = null; let situsAt = null;
  ((cama.records.appraisal_info && cama.records.appraisal_info.rows) || []).forEach((line, i) => {
    const rec = tpRecord(line);
    if (pad(String(Number(rec.prop_id))) !== pid) throw new Error(`APPRAISAL_INFO row for ${rec.prop_id} in ${pid}`);
    const key = (r) => SITUS_KEYS.map((k) => r[k]).join('|');
    if (!situs) { situs = rec; situsAt = i; }
    else if (key(situs) !== key(rec) && Number(rec.sup_num) > Number(situs.sup_num)) { situs = rec; situsAt = i; }
  });
  const gl = str(rows[0].GIS_Link);
  const geo = caps['gis-parcels'];
  if (geo && geo.parcel_identifier !== pid) throw new Error(`gis-parcels capture is for ${geo.parcel_identifier}, not ${pid}`);
  const geometries = [];
  ((geo && geo.records) || []).forEach((f, i) => {
    if (!gl || str(f.attributes.TAXPIN) !== gl) throw new Error(`OD_Parcels feature TAXPIN ${f.attributes.TAXPIN} does not match GIS_Link ${gl} of ${pid}`);
    geometries.push({ request_url: f.request.url, rings: (f.geometry && f.geometry.rings) || [], at: i });
  });
  // True Prodigy improvements of the account (split since 22 Dec 2026; older zips have none): rows of the roll year
  // only (prop_val_yr = Appraisal_Year); `at` is the row's index in its records list.
  const rollYear = str(rows[0].Appraisal_Year);
  const impRows = (key, fields) => ((cama.records[key] && cama.records[key].rows) || []).map((line, at) => {
    const r = tpCols(fields)(line);
    if (pad(String(Number(r.prop_id))) !== pid) throw new Error(`${key} row for ${r.prop_id} in ${pid}`);
    return { ...r, at };
  }).filter((r) => !rollYear || r.prop_val_yr === rollYear);
  const improvements = cama.records.improvement_detail ? {
    request_url: src.improvement_detail.request.url, request_method: src.improvement_detail.request.method || 'GET',
    info: impRows('improvement_info', TP_IMPROVEMENT_FIELDS), detail: impRows('improvement_detail', TP_DETAIL_FIELDS),
    attr: impRows('improvement_detail_attr', TP_ATTR_FIELDS),
  } : null;
  // Earlier certified rolls (captures/cama-history.json, split since 22 Dec 2026): per year, the account's R/C rows with
  // their index in that year's rows; a year equal to the current roll's is left out.
  const hist = caps['cama-history'];
  if (hist && hist.parcel_identifier !== pid) throw new Error(`cama-history capture is for ${hist.parcel_identifier}, not ${pid}`);
  const history = [];
  for (const [y, rec] of Object.entries((hist && hist.records) || {}).sort(([a], [b]) => (a < b ? -1 : 1))) {
    if (y === rollYear) continue;
    const all = (rec.rows || []).map((l) => propertyDataRow(rec.header, l));
    const yrows = all.map((r, at) => ({ r, at })).filter(({ r }) => r.RP === 'R' || r.RP === 'C');
    for (const { r } of yrows) if (pad(r.Account_Num) !== pid) throw new Error(`cama-history ${y} row for ${r.Account_Num} in ${pid}`);
    if (yrows.length) history.push({ year: y, request_url: hist.source[y].request.url, request_method: hist.source[y].request.method || 'GET', rows: yrows.map((x) => x.r), at: yrows.map((x) => x.at) });
  }
  // the latest certified supplemental row of the account (NumberofStories)
  let supplemental = null;
  for (const [file, rec] of Object.entries((hist && hist.supplemental) || {})) {
    (rec.rows || []).forEach((l, at) => {
      const r = propertyDataRow(rec.header, l);
      if (pad(r.AccountNumber) !== pid) throw new Error(`supplemental row for ${r.AccountNumber} in ${pid}`);
      if (!supplemental) supplemental = { file, at, r, request_url: hist.supplemental_source[file].request.url, request_method: hist.supplemental_source[file].request.method || 'GET' };
    });
  }
  return {
    history,
    supplemental,
    improvements,
    account: rows[0].Account_Num,
    // at: where the rows sit in the cama capture (their index in records.property_data.rows / appraisal_info.rows)
    appraisal: { request_url: src.property_data.request.url, request_method: src.property_data.request.method || 'GET', rows, at: rows.map((r) => all.indexOf(r)) },
    situs: situs ? { request_url: src.appraisal_info.request.url, request_method: src.appraisal_info.request.method || 'GET', fields: situs, at: situsAt } : null,
    geometries,
  };
}

// ===================== transform (tarrant/transform/tarrant-tx/transform.mjs, unchanged rules) =====================
// Property_Class (TAD state use code, layout Appendix C) -> property fields. A (single family) also covers
// condominium and townhouse units; a legal description naming a CONDO makes it a condominium.
const VACANT = { property_type: 'VacantLand', build_status: 'VacantLand' };
export const CLASS = {
  A: { property_type: 'SingleFamily', property_usage_type: 'Residential' },
  AC: { property_type: 'SingleFamily', property_usage_type: 'Residential' },
  A1: { property_type: 'SingleFamily', property_usage_type: 'Residential' },
  A2: { property_type: 'MobileHome', property_usage_type: 'Residential', structure_form: 'MobileHome' },
  A3: { property_type: 'Condominium', property_usage_type: 'Residential', ownership_estate_type: 'Condominium' },
  A4: { property_type: 'Townhouse', property_usage_type: 'Residential', structure_form: 'TownhouseRowhouse' },
  A5: { property_type: 'Pud', property_usage_type: 'Residential' },
  B: { property_type: 'MultipleFamily', property_usage_type: 'Residential' },
  BC: { property_type: 'Apartment', property_usage_type: 'Residential' },
  B2: { property_type: 'Duplex', property_usage_type: 'Residential', structure_form: 'Duplex', number_of_units: 2, number_of_units_type: 'Two' },
  B3: { property_type: '3Units', property_usage_type: 'Residential', structure_form: 'Triplex', number_of_units: 3, number_of_units_type: 'Three' },
  B4: { property_type: '4Units', property_usage_type: 'Residential', structure_form: 'Quadplex', number_of_units: 4, number_of_units_type: 'Four' },
  C1: { ...VACANT, property_usage_type: 'Residential' },
  C1C: { ...VACANT, property_usage_type: 'Commercial' },
  C2C: { property_usage_type: 'Commercial' },
  D1: { property_usage_type: 'Agricultural' },
  D2: { property_usage_type: 'Agricultural' },
  E: { property_usage_type: 'Residential' },
  EC: { property_usage_type: 'Commercial' },
  F1: { property_usage_type: 'Commercial' },
  F2: { property_usage_type: 'Industrial' },
  J1: { property_usage_type: 'Utility' }, J2: { property_usage_type: 'Utility' }, J3: { property_usage_type: 'Utility' },
  J4: { property_usage_type: 'TelecommunicationsFacility' }, J5: { property_usage_type: 'Railroad' },
  J6: { property_usage_type: 'Utility' }, J7: { property_usage_type: 'TelecommunicationsFacility' }, J8: { property_usage_type: 'Utility' },
  M1: { property_type: 'MobileHome', property_usage_type: 'Residential', structure_form: 'MobileHome' },
  O: { property_usage_type: 'Residential' },
  O1: { ...VACANT, property_usage_type: 'Residential' },
  O2: { property_usage_type: 'Residential' },
  RO: { property_usage_type: 'ReferenceParcel' },
  ROC: { property_usage_type: 'ReferenceParcel' },
  X: { ownership_estate_type: 'RightOfWay' },
};

export function classify(a, stats = {}) {
  const cls = str(a.Property_Class) ?? str(a.State_Use_Code);
  const m = cls ? CLASS[cls] : null;
  if (cls && !m) bump(stats, `unmapped_property_class_${cls}`);
  const out = { property_type: 'LandParcel', property_usage_type: null, ...(m ?? {}) };
  if ((cls === 'A' || cls === 'AC') && /\bCONDO/i.test(a.LegalDescription ?? '')) {
    Object.assign(out, { property_type: 'Condominium', ownership_estate_type: 'Condominium' });
  }
  if (!out.build_status && num(a.Improvement_Value) > 0) out.build_status = 'Improved';
  // A vacant class (C1, C1C, O1) with no improvement value is land: a LandParcel (as Harris #1013, Collin, Denton and
  // Dallas; lexicon #238 lists VacantLand among property_type's deprecated values, and its property_has_address rule
  // lets only a LandParcel carry a street with no house number: option A). build_status keeps VacantLand and the usage
  // is kept. With an improvement value it keeps its type.
  if (out.property_type === 'VacantLand' && !(num(a.Improvement_Value) > 0)) out.property_type = 'LandParcel';
  return out;
}

// Owner_Name -> company / person(s). TAD writes one owner as "LAST FIRST [MIDDLE] [SUFFIX]", several owners
// sharing a surname as "FIRST1 [M1] & FIRST2 [M2] LAST", and (newer records) several owners as
// "LAST1 FIRST1 [M1] and LAST2 FIRST2 [M2]". Anything with an organisation word is a company. Other shapes (ETAL,
// four or more name tokens in one owner, mixed & and "and") are ambiguous and are not mapped (counted in stats).
const ORG = /(^\d)|\b(L ?L ?C|INC|CORP|CORPORATION|CO|COMPANY|L ?P|LLP|LTD|TRUST|TRUSTEES?|TR|TRS|BANK|ASSN|ASSOC|ASSOCIATES?|REALTY|HOLDINGS?|PROPERTIES|PROPERTY|DEVELOPMENT|DEV|MANAGEMENT|MGMT|GROUP|ENTERPRISES?|PARTNERS|PARTNERSHIP|CHURCH|TEMPLE|CONGREGATION|SOCIETY|FOUNDATION|AUTHORITY|DISTRICT|DIST|TOWN|VILLAGE|CITY|COUNTY|STATE|SCHOOL|ISD|UNIVERSITY|COLLEGE|HOSPITAL|CLUB|FUND|INSTITUTE|CENTER|RAILROAD|RAILWAY|RR|DEPT|DEPARTMENT|ELECTRIC|GAS|WATER|TELEPHONE|CONDO|CONDOMINIUM|CONDOMINIUMS|HOMEOWNERS|HOA|ESTATE|EST|ESTATES|SERVICES?|SYSTEMS?|NATIONAL|AMERICA|AMERICAN|UNITED|USA|INTERNATIONAL|INTL|MAINTENANCE|CIVIC|COMMUNITY|ASSOCIATION|TEXAS|HOMES|BUILDERS|INVESTMENTS?|CAPITAL|VENTURES?|FUNDING|MINISTRIES|HEIRS|RENTALS?|LEASING|DST|UNKNOWN|SERIES|OF|THE|FAMILY|LIVING|REVOCABLE|IRREVOCABLE|HOUSING|PARTNERSHIP|AUTH|FTW|PLAZA|APARTMENTS|APTS|ADDITION|ADDN|EASEMENT|OWNER|OWNERS|FED|FEDERAL|USA|US|MUD|PID)\b/;
const NAME = /^[A-Z]+(['\-][A-Z]+)*$/;
const SUFFIX = { JR: 'Jr.', SR: 'Sr.', II: 'II', III: 'III', IV: 'IV' };
const person = (first, middle, last, suffix) => ({ kind: 'person', first_name: titleCase(first), middle_name: middle ? titleCase(middle) : null, last_name: titleCase(last), suffix_name: suffix ?? null });

export function owners(raw) {
  const name = str(raw);
  if (!name) return { kind: 'none', list: [] };
  const up = name.toUpperCase().replace(/[.,]/g, ' ').replace(/\s+/g, ' ').trim();
  if (ORG.test(up)) return { kind: 'company', list: [{ kind: 'company', name }] };
  if (/\bETAL\b|\bET AL\b|\//.test(up)) return { kind: 'unparsed', list: [] };
  const split = (s) => { let suffix = null; const t = s.split(' ').filter((x) => (SUFFIX[x] && !suffix ? ((suffix = SUFFIX[x]), false) : true)); return { t, suffix }; };
  const single = (seg) => { const { t, suffix } = split(seg); return t.length < 2 || t.length > 3 || !t.every((x) => NAME.test(x)) || t[0].length < 2 ? null : person(t[1], t[2], t[0], suffix); };
  // "LAST1 FIRST1 [M1] and LAST2 FIRST2 [M2]" (True Prodigy era): each part is a single owner.
  if (/\bAND\b/.test(up)) {
    if (/&/.test(up)) return { kind: 'unparsed', list: [] };
    const list = up.split(/\bAND\b/).map((x) => single(x.trim()));
    return list.length <= 3 && list.every(Boolean) ? { kind: 'person', list } : { kind: 'unparsed', list: [] };
  }
  const segs = up.split('&').map((s) => s.trim()).filter(Boolean);
  if (segs.length === 1) { const p = single(segs[0]); return p ? { kind: 'person', list: [p] } : { kind: 'unparsed', list: [] }; }
  if (segs.length > 3) return { kind: 'unparsed', list: [] };
  // FIRST1 [M1] & ... & FIRSTn [Mn] LAST
  const last = split(segs.at(-1));
  if (last.t.length < 2 || last.t.length > 3) return { kind: 'unparsed', list: [] };
  const surname = last.t.at(-1);
  const parts = [...segs.slice(0, -1).map((s) => split(s)), { t: last.t.slice(0, -1), suffix: last.suffix }];
  if (surname.length < 2 || !NAME.test(surname) || parts.some((p) => p.t.length < 1 || p.t.length > 2 || !p.t.every((x) => NAME.test(x)))) return { kind: 'unparsed', list: [] };
  return { kind: 'person', list: parts.map((p) => person(p.t[0], p.t[1], surname, p.suffix)) };
}

// The owner mailing address as a normalized_address (lexicon #238): Owner_Address (a leading "-", "=" or "*" is
// TAD's returned-mail flag) split by the shared rules, with the
// city and state of Owner_CityState ("CITY ,  ST"; an "*" or "UNK" city is unusable) and Owner_Zip(+4). A PO box, a foreign or unusable city/state or a line the rules
// cannot parse is not written (counted in the stats).
export function mailingAddress(a, stats = {}) {
  const street = str(String(a.Owner_Address ?? '').replace(/^[-=*]+/, ''));
  const cs = str(a.Owner_CityState);
  if (!street || !cs || /^\*|^UNK/i.test(cs)) { bump(stats, 'mailing_address_not_written_NO_ADDRESS_TEXT'); return null; }
  const [city, st] = cs.split(',').map((x) => str(x));
  const zip = str(a.Owner_Zip); const z4 = str(a.Owner_Zip4);
  return mailingNormalized({ street, city, state: st, zip: zip && !/^0+$/.test(zip) ? zip : null, zip4: z4 && !/^0+$/.test(z4) ? z4 : null }, stats);
}

// Instrument_No: "D226188938" style county clerk instrument numbers are kept as instrument_number; a 14-digit
// number is the pre-1990s volume (7 digits) and page (7 digits); all zeros means none.
export function instrument(a) {
  const inst = str(a.Instrument_No);
  const book = str(a.Deed_Book), page = str(a.Deed_Page);
  const out = {};
  if (inst && !/^0+$/.test(inst)) {
    if (/^\d{14}$/.test(inst)) { const v = String(Number(inst.slice(0, 7))), p = String(Number(inst.slice(7))); if (v !== '0' && p !== '0') { out.volume = v; out.page = p; } }
    else out.instrument_number = inst;
  }
  if (book && page && /\d/.test(book) && !/^0+$/.test(book) && !/^0+$/.test(page)) { out.book = String(Number(book)) === 'NaN' ? book : String(Number(book)); out.page = String(Number(page)) === 'NaN' ? page : String(Number(page)); delete out.volume; }
  return Object.keys(out).length ? out : null;
}

// ============ structure, utility, layout (True Prodigy improvement files #7-#9, added 22 Dec 2026) ============
// TAD's codes (IMPROVEMENT_DETAIL_ATTR imprv_attr_desc / imprv_attr_cd) -> lexicon values, only where the code names
// the lexicon value outright. A code with no exact lexicon value (residential ExtCover Masonry / Frame / MultiMat,
// FloorType TileTerraz, HeatCool CompHVAC, ...) is not mapped. A field gets a value only when every mapped feature row
// of the account agrees on it (two buildings with different walls: null). TAD exports no count with its
// Rooms / NoOfUnits rows (the attribute code is the attribute's name), so bedrooms, bathrooms and units are not
// available.
export const ATTR_STRUCTURE = {
  'ExtWall|Brick': { exterior_wall_material_primary: 'Brick' },
  'ExtWall|Stone': { exterior_wall_material_primary: 'Natural Stone' },
  'ExtWall|StuccoSidi': { exterior_wall_material_primary: 'Stucco' },
  'ExtWall|StucMasonr': { exterior_wall_material_primary: 'Stucco' },
  'ExtWall|VinylSidin': { exterior_wall_material_primary: 'Vinyl Siding' },
  'ExtWall|WoodSiding': { exterior_wall_material_primary: 'Wood Siding' },
  'ExtWall|ConcFbSidi': { exterior_wall_material_primary: 'Fiber Cement Siding' },
  'ExtWall|ConcreteBl': { exterior_wall_material_primary: 'Concrete Block' },
  'ExtWall|Metal': { exterior_wall_material_primary: 'Metal Siding' },
  'ExtWall|CorrPanel': { exterior_wall_material_primary: 'Metal Siding' },
  'ExtWall|Glass': { exterior_wall_material_primary: 'Curtain Wall' },
  'ExtWall|Log': { exterior_wall_material_primary: 'Log' },
  'ExtCover|ConcreteBl': { exterior_wall_material_primary: 'Concrete Block' },
  'ExtCover|Metal': { exterior_wall_material_primary: 'Metal Siding' },
  'ExtCover|Log': { exterior_wall_material_primary: 'Log' },
  'FloorType|Carpet': { flooring_material_primary: 'Carpet' },
  'FloorType|Hardwood': { flooring_material_primary: 'Solid Hardwood' },
  'FloorType|Linoleum': { flooring_material_primary: 'Linoleum' },
  'Foundation|ConcSlab': { foundation_type: 'Slab on Grade', foundation_material: 'Poured Concrete' },
  'Foundation|PierBeamJo': { foundation_type: 'Pier and Beam' },
  'IntWall|SheetRock': { interior_wall_surface_material_primary: 'Drywall' },
  'IntWall|Plaster': { interior_wall_surface_material_primary: 'Plaster' },
  'IntWall|WoodPanel': { interior_wall_surface_material_primary: 'Wood Paneling' },
  'IntWall|Metal': { interior_wall_surface_material_primary: 'Metal Panels' },
  'IntWall|Painted': { interior_wall_finish_primary: 'Paint' },
  'IntWall|WallPaper': { interior_wall_finish_secondary: 'Wallpaper' },
  'RoofMaterial|BuiltUp': { roof_covering_material: 'Built-Up Roof' },
  'RoofMaterial|Comp': { roof_material_type: 'Composition' },
  'RoofMaterial|Metal': { roof_material_type: 'Metal' },
  'RoofMaterial|Tile': { roof_material_type: 'Tile' },
  'RoofMaterial|WoodShake': { roof_covering_material: 'Wood Shake', roof_material_type: 'Wood' },
  'RoofType|Flat': { roof_design_type: 'Flat' },
  'RoofType|Gable': { roof_design_type: 'Gable' },
  'RoofType|Hip': { roof_design_type: 'Hip' },
  'RoofType|Mansard': { roof_design_type: 'Mansard' },
  'RoofType|Gambrel': { roof_design_type: 'Gambrel' },
  'RoofType|Shed': { roof_design_type: 'Shed' },
};
export const ATTR_UTILITY = {
  'CentralHeatAir|CentralHea': { heating_system_type: 'Central' },
  'CentralHeatAir|CentralAir': { cooling_system_type: 'CentralAir' },
  'HeatCool|PackageUni': { hvac_system_configuration: 'PackagedUnit' },
};
// Improvement type (IMPROVEMENT_INFO imprv_type_cd) -> structure: TAD's attached single-family type.
const IMPROVEMENT_STRUCTURE = { ResSFAttac: { attachment_type: 'Attached' } };
// Improvement detail type (IMPROVEMENT_DETAIL imprv_det_type_cd) -> layout space; [space_type, is_finished, is_exterior]
export const DETAIL_LAYOUT = {
  ResMain: ['Living Area', true, false], ResMH: ['Living Area', true, false],
  ResG: ['Attached Garage', false, false], ResDG: ['Detached Garage', false, false], DetachGar: ['Detached Garage', false, false],
  ResCP: ['Carport', false, true], ResP: ['Porch', false, true], ResEP: ['Enclosed Porch', false, false],
  PorchScree: ['Screened Porch', false, true], ResSW: ['Pool Area', false, true], SwimPool: ['Pool Area', false, true],
  ResSS: ['Shed', false, true], ResSR: ['Storage Room', false, false], ResGH: ['Greenhouse', false, true],
  ResB: ['Basement', true, false], BasementUn: ['Basement', false, false], AtticUnfin: ['Attic', false, false],
};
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
const UTILITY_REQUIRED = ['cooling_system_type', 'heating_system_type', 'public_utility_type', 'sewer_type', 'water_source_type',
  'plumbing_system_type', 'plumbing_system_type_other_description', 'electrical_panel_capacity', 'electrical_wiring_type',
  'hvac_condensing_unit_present', 'electrical_wiring_type_other_description', 'solar_panel_type', 'solar_panel_type_other_description',
  'smart_home_features', 'smart_home_features_other_description', 'hvac_unit_condition', 'hvac_unit_issues'];
const LAYOUT_NULLS = ['flooring_material_type', 'has_windows', 'window_design_type', 'window_material_type', 'window_treatment_type',
  'furnished', 'paint_condition', 'flooring_wear', 'clutter_level', 'visible_damage', 'countertop_material',
  'cabinet_style', 'fixture_finish_quality', 'design_style', 'natural_light_quality', 'decor_elements', 'pool_type',
  'pool_equipment', 'spa_type', 'safety_features', 'view_type', 'lighting_features', 'condition_issues', 'pool_condition',
  'pool_surface_type', 'pool_water_quality'];

// rows: [{row, values: {field: value}}] -> {fields: {field: value}, from: {field: [row]}}: a field whose rows disagree is left out
function agreed(rows) {
  const vals = {}; const from = {};
  for (const { row, values } of rows) for (const [k, v] of Object.entries(values)) { (vals[k] = vals[k] || new Set()).add(v); (from[k] = from[k] || []).push(row); }
  const fields = {}; const used = {};
  for (const [k, set] of Object.entries(vals)) if (set.size === 1) { fields[k] = [...set][0]; used[k] = from[k]; }
  return { fields, from: used, conflicts: Object.keys(vals).filter((k) => vals[k].size > 1) };
}

// The account's improvement rows -> structure, utility and layout fields, each with the rows it was read from.
export function improvementRecords(imp, stats = {}) {
  if (!imp) { bump(stats, 'improvements_not_in_input'); return { structure: null, utility: null, layouts: [] }; }
  const st = []; const ut = [];
  for (const a of imp.attr) {
    const key = `${a.imprv_attr_desc}|${a.imprv_attr_cd}`;
    if (ATTR_STRUCTURE[key]) st.push({ row: ['improvement_detail_attr', a.at], values: ATTR_STRUCTURE[key] });
    else if (ATTR_UTILITY[key]) ut.push({ row: ['improvement_detail_attr', a.at], values: ATTR_UTILITY[key] });
  }
  for (const i of imp.info) if (IMPROVEMENT_STRUCTURE[i.imprv_type_cd]) st.push({ row: ['improvement_info', i.at], values: IMPROVEMENT_STRUCTURE[i.imprv_type_cd] });
  const s = agreed(st); const u = agreed(ut);
  for (const k of s.conflicts) bump(stats, `structure_conflict_${k}`);
  for (const k of u.conflicts) bump(stats, `utility_conflict_${k}`);
  const layouts = [];
  for (const d of imp.detail) {
    const m = DETAIL_LAYOUT[d.imprv_det_type_cd];
    if (!m) { bump(stats, `layout_detail_not_mapped_${d.imprv_det_type_cd || 'blank'}`); continue; }
    const area = num(d.imprv_det_area); const yr = num(d.yr_built);
    layouts.push({ at: d.at, space_type: m[0], is_finished: m[1], is_exterior: m[2], size_square_feet: area != null && area > 0 ? area : null,
      built_year: yr != null && yr >= 1700 && yr <= 2100 ? yr : null });
  }
  return {
    structure: Object.keys(s.fields).length ? s : null,
    utility: Object.keys(u.fields).length ? u : null,
    layouts,
  };
}

// TAD city codes (layout Appendix B) -> municipality, read from the situs record's taxing units.
const CITY = { '001': 'Azle', '002': 'Bedford', '003': 'Benbrook', '004': 'Blue Mound', '005': 'Colleyville', '006': 'Crowley',
  '007': 'Dalworthington Gardens', '008': 'Edgecliff Village', '009': 'Everman', '010': 'Forest Hill', '011': 'Grapevine', '013': 'Keller',
  '014': 'Kennedale', '015': 'Lakeside', '016': 'Lake Worth', '017': 'Mansfield', '018': 'North Richland Hills', '019': 'Pantego',
  '020': 'Richland Hills', '021': 'Saginaw', '022': 'Southlake', '023': 'Westover Hills', '024': 'Arlington', '025': 'Euless',
  '026': 'Fort Worth', '027': 'Haltom City', '028': 'Hurst', '029': 'River Oaks', '030': 'White Settlement', '031': 'Watauga',
  '032': 'Westworth Village', '033': 'Burleson', '034': 'Haslet', '035': 'Briar', '036': 'Pelican Bay', '037': 'Westlake',
  '038': 'Grand Prairie', '039': 'Sansom Park', '040': 'Newark', '042': 'Flower Mound' };

// Esri polygon rings (outSR 4326) -> one lexicon polygon per outer ring (clockwise in Esri).
function outerRings(rings = []) {
  const signed = (r) => r.reduce((s, [x1, y1], i) => { const [x2, y2] = r[(i + 1) % r.length]; return s + (x2 - x1) * (y2 + y1); }, 0);
  return rings.filter((r) => r.length >= 4 && signed(r) > 0).map((r) => r.map(([lon, lat]) => ({ latitude: lat, longitude: lon })));
}

function propertyCore({ files, seed, county, base, parcelId, property = {}, address = {} }) {
  files['parcel.json'] = { ...base, parcel_identifier: parcelId };
  files['property.json'] = { ...base, parcel_identifier: parcelId, ...property };
  files['relationship_property_parcel.json'] = { from: link('property.json'), to: link('parcel.json') };
  county.property_has_parcel = [link('relationship_property_parcel.json')];
  files['address.json'] = { ...base, unnormalized_address: null, ...address };
  files['relationship_address_parcel.json'] = { from: link('address.json'), to: link('parcel.json') };
  files['relationship_property_address.json'] = { from: link('property.json'), to: link('address.json') };
  seed.address_has_parcel = link('relationship_address_parcel.json');
  county.property_has_address = link('relationship_property_address.json');
}

const LOT_NULLS = ['lot_length_feet', 'lot_width_feet', 'landscaping_features', 'view', 'fencing_type', 'fence_height', 'fence_length', 'driveway_material', 'driveway_condition', 'lot_condition_issues'];

// One account's record -> files (as the original wrote them to disk) and the County root.
export function transformRecord(rec, id, stats = {}, notes = []) {
  const rows = rec.appraisal.rows;
  const a = rows[0];
  // mapped work: what each file's fields were read from (a capture row is one source unit: the whole line)
  const PD_ROW = (i) => ['records', 'property_data', 'rows', rec.appraisal.at[i]];
  const note = (file, path, fields = null, except = undefined) => notes.push({ file, capture: CAMA, path, fields, except });
  const base = { source_http_request: sourceRequest(rec.appraisal.request_url, rec.appraisal.request_method) };
  const files = {}; const county = {}; const seed = {};
  const rel = (name, from, to) => { files[name] = { from: link(from), to: link(to) }; return link(name); };

  const cls = classify(a, stats);
  const year = num(a.Year_Built);
  const living = num(a.Living_Area), gba = num(a.Gross_Building_Area);
  const res = a.RP === 'R';

  // Address: situs from the True Prodigy record (cites the situs file); else the PropertyData Situs_Address line
  // (cites the appraisal file).
  const s = rec.situs && rec.situs.fields;
  let addrBase = base; let address;
  const streetLine = s ? str([s.situs_num, s.situs_street_prefx, s.situs_street, s.situs_street_suffix].filter((x) => str(x)).join(' ')) : null;
  if (s && streetLine && str(s.situs_street)) {
    addrBase = { source_http_request: sourceRequest(rec.situs.request_url, rec.situs.request_method) };
    const city = str(s.situs_city)?.toUpperCase() ?? null; const zip = str(s.situs_zip)?.match(/^\d{5}/)?.[0] ?? null;
    // A unit that is only '#' is no unit.
    const unitRaw = str(s.situs_unit);
    const unit = unitRaw && unitRaw.replace(/^#/, '') ? unitRaw : null;
    const codes = String(s.entities ?? '').split(',').map((x) => x.trim()).filter((x) => /^0[0-4]\d$/.test(x));
    const muni = codes.map((c) => CITY[c]).find(Boolean) ?? null;
    if (codes.length && !muni) bump(stats, `unknown_city_code_${codes.join('_')}`);
    address = {
      unnormalized_address: [unit ? `${streetLine} ${/^#/.test(unit) ? unit : `#${unit}`}` : streetLine, city, ['TX', zip].filter(Boolean).join(' ')].filter(Boolean).join(', '),
      state_code: 'TX', country_code: 'US',
      ...(city && /^[A-Z\s\-']+$/.test(city) ? { city_name: city } : {}),
      ...(zip ? { postal_code: zip } : {}),
      ...(unit ? { unit_identifier: unit.replace(/^#/, '') } : {}),
      ...(muni ? { municipality_name: muni } : {}),
    };
    bump(stats, 'situs_file');
    note('address', ['records', 'appraisal_info', 'rows', rec.situs.at], null, ['country_code', 'state_code']);
  } else {
    const line = str(a.Situs_Address);
    address = line && /[A-Z]/i.test(line) ? { unnormalized_address: `${line}, TX`, state_code: 'TX', country_code: 'US' } : {};
    bump(stats, line ? 'situs_appraisal_line' : 'situs_none');
    if (line) note('address', PD_ROW(0), null, ['country_code', 'state_code']);
  }

  propertyCore({
    files, seed, county, base, parcelId: id,
    property: {
      property_type: cls.property_type,
      property_legal_description_text: str(a.LegalDescription),
      ...(cls.property_usage_type ? { property_usage_type: cls.property_usage_type } : {}),
      ...(cls.build_status ? { build_status: cls.build_status } : {}),
      ...(cls.structure_form ? { structure_form: cls.structure_form } : {}),
      ...(cls.ownership_estate_type ? { ownership_estate_type: cls.ownership_estate_type } : {}),
      ...(cls.number_of_units ? { number_of_units: cls.number_of_units, number_of_units_type: cls.number_of_units_type } : {}),
      ...(year != null && year >= 1700 && year <= 2100 ? { property_structure_built_year: year } : {}),
      ...(res && living != null && living >= 10 ? { livable_floor_area: String(Math.round(living)) } : {}),
      ...(gba != null && gba >= 10 ? { total_area: String(Math.round(gba)) } : {}),
    },
    address: {},
  });
  // propertyCore writes the address with the record's base; replace it with the situs source's base.
  files['address.json'] = { ...addrBase, unnormalized_address: null, ...address };
  note('property', PD_ROW(0), null, ['parcel_identifier']); // parcel_identifier is the Seed's

  // lot: land square feet and acres.
  const sqft = num(a.Land_SqFt), acres = num(a.Land_Acres);
  if ((sqft != null && sqft > 0) || (acres != null && acres > 0)) {
    const ac = acres != null && acres > 0 ? acres : sqft / 43560;
    files['lot.json'] = {
      ...base, ...nulls(LOT_NULLS),
      lot_area_sqft: sqft != null && sqft >= 1 ? Math.round(sqft) : null,
      lot_size_acre: Math.round(ac * 1e4) / 1e4,
      lot_type: ac > 0.25 ? 'GreaterThanOneQuarterAcre' : 'LessThanOrEqualToOneQuarterAcre',
    };
    county.property_has_lot = rel('relationship_property_lot.json', 'property.json', 'lot.json');
    note('lot', PD_ROW(0));
  }

  // tax: market (land, improvement, total), appraised value (after the homestead cap; what the taxing units bill
  // on before exemptions) and the special-use (ag) value.
  const yr = num(a.Appraisal_Year);
  const lv = num(a.Land_Value), iv = num(a.Improvement_Value), tv = num(a.Total_Value), av = num(a.Appraised_Value), ag = num(a.Ag_Value);
  if (yr != null && (lv != null || iv != null || tv != null || av != null)) {
    files['tax_1.json'] = {
      ...base, tax_year: yr,
      property_land_amount: lv, property_building_amount: iv,
      ...(tv != null ? { property_market_value_amount: tv } : {}),
      ...(av != null ? { property_assessed_value_amount: av } : {}),
      ...(ag != null && ag > 0 ? { agricultural_valuation_amount: ag } : {}),
      monthly_tax_amount: null, period_start_date: null, period_end_date: null,
    };
    county.property_has_tax = [rel('relationship_property_tax_1.json', 'property.json', 'tax_1.json')];
    note('tax_1', PD_ROW(0));
  }

  // Ownership: the recorded deed of the current owner (Deed_Date; one or more instruments, one per source row)
  // -> one sales_history (no price: Texas is non-disclosure) with its deed(s); the current owner (person(s) or
  // company) is linked to it, with the mailing address.
  const dd = str(a.Deed_Date);
  const date = dd && /^\d{4}-\d{2}-\d{2}$/.test(dd) && !dd.startsWith('1900') ? dd : null;
  const insts = []; const seenInst = new Set();
  const instAt = [];
  rows.forEach((r, i) => { const d = instrument(r); if (d) { const k = JSON.stringify(d); if (!seenInst.has(k)) { seenInst.add(k); insts.push(d); instAt.push(i); } } });
  const own = owners(a.Owner_Name);
  bump(stats, `owner_${own.kind}`);
  if (date || insts.length || own.list.length) {
    files['sales_history_1.json'] = { ...base, ownership_transfer_date: date };
    note('sales_history_1', PD_ROW(0));
    county.property_has_sales_history = [rel('relationship_property_sales_history_1.json', 'property.json', 'sales_history_1.json')];
    if (insts.length) {
      county.sales_history_has_deed = insts.map((d, i) => {
        files[`deed_${i + 1}.json`] = { ...base, ...d };
        note(`deed_${i + 1}`, PD_ROW(instAt[i]));
        return rel(`relationship_sales_history_deed_${i + 1}.json`, 'sales_history_1.json', `deed_${i + 1}.json`);
      });
    }
    const mail = own.list.length ? mailingAddress(a, stats) : null; // only an owner entity can carry it
    if (mail) { files['address_2.json'] = { ...base, ...mail }; note('address_2', PD_ROW(0), null, ['country_code', 'route_number']); }
    const byKind = { person: [], company: [] };
    own.list.forEach((o) => {
      const f = `${o.kind}_${byKind[o.kind].length + 1}.json`;
      files[f] = o.kind === 'company'
        ? { ...base, name: o.name, sunbiz_document_number: null }
        : { ...base, first_name: o.first_name, last_name: o.last_name, middle_name: o.middle_name, prefix_name: null, suffix_name: o.suffix_name, birth_date: null, us_citizenship_status: null, veteran_status: null };
      byKind[o.kind].push(f);
      note(f.replace(/\.json$/, ''), PD_ROW(0));
    });
    for (const kind of ['person', 'company']) {
      if (!byKind[kind].length) continue;
      county[`sales_history_has_${kind}`] = byKind[kind].map((f) => rel(`relationship_sales_history_1_${f}`, 'sales_history_1.json', f));
      if (mail) county[`${kind}_has_mailing_address`] = byKind[kind].map((f) => rel(`relationship_${f.replace('.json', '')}_mailing_address.json`, f, 'address_2.json'));
    }
  }

  // History (earlier certified rolls, cama-history): one tax per earlier year (the account's first row of that roll),
  // and one sales_history per earlier recorded deed: a Deed_Date (or instrument) the current roll does not carry,
  // with that roll's instrument(s) as deeds and the owner of the earliest roll carrying it as the buyer. A change of
  // owner name without a new deed is not a transfer and writes nothing.
  if (rec.history && rec.history.length) {
    const HROW = (h, i) => ['records', h.year, 'rows', h.at[i]];
    let taxN = county.property_has_tax ? county.property_has_tax.length : 0;
    const taxYears = new Set(taxN ? [files['tax_1.json'].tax_year] : []);
    for (const h of [...rec.history].reverse()) {
      const r = h.rows[0]; const y = num(r.Appraisal_Year);
      const hb = { source_http_request: sourceRequest(h.request_url, h.request_method) };
      const lv = num(r.Land_Value), iv = num(r.Improvement_Value), tv = num(r.Total_Value), av = num(r.Appraised_Value), agv = num(r.Ag_Value);
      if (y == null || taxYears.has(y) || (lv == null && iv == null && tv == null && av == null)) continue;
      taxYears.add(y); taxN++;
      files[`tax_${taxN}.json`] = { ...hb, tax_year: y, property_land_amount: lv, property_building_amount: iv,
        ...(tv != null ? { property_market_value_amount: tv } : {}), ...(av != null ? { property_assessed_value_amount: av } : {}),
        ...(agv != null && agv > 0 ? { agricultural_valuation_amount: agv } : {}), monthly_tax_amount: null, period_start_date: null, period_end_date: null };
      (county.property_has_tax = county.property_has_tax || []).push(rel(`relationship_property_tax_${taxN}.json`, 'property.json', `tax_${taxN}.json`));
      notes.push({ file: `tax_${taxN}`, capture: 'cama-history', path: HROW(h, 0), fields: null });
      bump(stats, 'tax_from_history');
    }
    const dateOf = (r) => { const d = str(r.Deed_Date); return d && /^\d{4}-\d{2}-\d{2}$/.test(d) && !d.startsWith('1900') ? d : null; };
    const instKey = (rows) => rows.map((x) => instrument(x)).filter(Boolean).map((x) => JSON.stringify(x)).sort().join(',');
    const curKey = `${date || ''}|${instKey(rows)}`;
    const seenSales = new Set([curKey]); if (date) seenSales.add(`${date}|`);
    const sales = new Map();
    for (const h of rec.history) { // oldest first: the first roll carrying a deed names its buyer
      const d = dateOf(h.rows[0]); const ik = instKey(h.rows);
      if (!d && !ik) continue;
      const k = `${d || ''}|${ik}`;
      if (seenSales.has(k) || (d && d === date) || sales.has(k)) continue;
      sales.set(k, h);
    }
    let shN = county.property_has_sales_history ? county.property_has_sales_history.length : 0;
    let dN = county.sales_history_has_deed ? county.sales_history_has_deed.length : 0;
    const byKindN = { person: Object.keys(files).filter((f) => /^person_\d+\.json$/.test(f)).length, company: Object.keys(files).filter((f) => /^company_\d+\.json$/.test(f)).length };
    for (const h of [...sales.values()].reverse()) { // newest first
      const r = h.rows[0]; const hb = { source_http_request: sourceRequest(h.request_url, h.request_method) };
      shN++;
      const sh = `sales_history_${shN}.json`;
      files[sh] = { ...hb, ownership_transfer_date: dateOf(r) };
      notes.push({ file: `sales_history_${shN}`, capture: 'cama-history', path: HROW(h, 0) });
      (county.property_has_sales_history = county.property_has_sales_history || []).push(rel(`relationship_property_sales_history_${shN}.json`, 'property.json', sh));
      const seenI = new Set();
      h.rows.forEach((x, i) => {
        const d = instrument(x); if (!d) return; const k = JSON.stringify(d); if (seenI.has(k)) return; seenI.add(k);
        dN++;
        files[`deed_${dN}.json`] = { ...hb, ...d };
        notes.push({ file: `deed_${dN}`, capture: 'cama-history', path: HROW(h, i) });
        (county.sales_history_has_deed = county.sales_history_has_deed || []).push(rel(`relationship_sales_history_deed_${dN}.json`, sh, `deed_${dN}.json`));
      });
      const own = owners(r.Owner_Name);
      bump(stats, `history_owner_${own.kind}`);
      own.list.forEach((o) => {
        const f = `${o.kind}_${++byKindN[o.kind]}.json`;
        files[f] = o.kind === 'company'
          ? { ...hb, name: o.name, sunbiz_document_number: null }
          : { ...hb, first_name: o.first_name, last_name: o.last_name, middle_name: o.middle_name, prefix_name: null, suffix_name: o.suffix_name, birth_date: null, us_citizenship_status: null, veteran_status: null };
        notes.push({ file: f.replace(/\.json$/, ''), capture: 'cama-history', path: HROW(h, 0) });
        (county[`sales_history_has_${o.kind}`] = county[`sales_history_has_${o.kind}`] || []).push(rel(`relationship_sales_history_${shN}_${f}`, sh, f));
      });
      bump(stats, 'sales_from_history');
    }
  }

  // structure, utility, layouts: the True Prodigy improvement files (cite the True Prodigy export's request).
  const imp = improvementRecords(rec.improvements, stats);
  if (rec.improvements && (imp.structure || imp.utility || imp.layouts.length)) {
    const iBase = { source_http_request: sourceRequest(rec.improvements.request_url, rec.improvements.request_method) };
    const rowPath = ([key, at]) => ['records', key, 'rows', at];
    const noteRows = (file, from) => { for (const [field, rowsFrom] of Object.entries(from)) for (const r of rowsFrom) notes.push({ file, capture: CAMA, path: rowPath(r), fields: [field] }); };
    if (imp.structure) {
      files['structure_1.json'] = { ...iBase, ...nulls(STRUCTURE_REQUIRED), ...imp.structure.fields };
      county.property_has_structure = rel('relationship_property_structure_1.json', 'property.json', 'structure_1.json');
      noteRows('structure_1', imp.structure.from);
      bump(stats, 'structure_written');
    }
    if (imp.utility) {
      files['utility_1.json'] = { ...iBase, ...nulls(UTILITY_REQUIRED), ...imp.utility.fields };
      county.property_has_utility = rel('relationship_property_utility_1.json', 'property.json', 'utility_1.json');
      noteRows('utility_1', imp.utility.from);
      bump(stats, 'utility_written');
    }
    if (imp.layouts.length) {
      county.property_has_layout = imp.layouts.map((l, i) => {
        const f = `layout_${i + 1}`;
        files[`${f}.json`] = { ...iBase, space_type: l.space_type, space_type_index: String(i + 1), size_square_feet: l.size_square_feet,
          ...(l.space_type === 'Living Area' && l.size_square_feet != null ? { livable_area_sq_ft: Math.round(l.size_square_feet) } : {}),
          built_year: l.built_year, is_finished: l.is_finished, is_exterior: l.is_exterior, ...nulls(LAYOUT_NULLS) };
        notes.push({ file: f, capture: CAMA, path: ['records', 'improvement_detail', 'rows', l.at], fields: null, except: ['space_type_index'] });
        return rel(`relationship_property_layout_${i + 1}.json`, 'property.json', `${f}.json`);
      });
      bump(stats, 'layouts_written', imp.layouts.length);
    }
  }

  // number_of_stories: the latest certified supplemental row (NumberofStories 1..10) of an improved account; added to
  // the structure from the improvement files, or a structure of its own.
  const sup = rec.supplemental;
  const stories = sup ? Number(str(sup.r.NumberofStories)) : NaN;
  if (sup && Number.isInteger(stories) && stories >= 1 && stories <= 10 && num(a.Improvement_Value) > 0) {
    if (!files['structure_1.json']) {
      files['structure_1.json'] = { source_http_request: sourceRequest(sup.request_url, sup.request_method), ...nulls(STRUCTURE_REQUIRED) };
      county.property_has_structure = rel('relationship_property_structure_1.json', 'property.json', 'structure_1.json');
    }
    files['structure_1.json'].number_of_stories = stories;
    notes.push({ file: 'structure_1', capture: 'cama-history', path: ['supplemental', sup.file, 'rows', sup.at], fields: ['number_of_stories'] });
    bump(stats, 'structure_stories');
  }

  // geometry: each TAD parcel polygon whose TAXPIN = GIS_Link, citing its own page request.
  const geoms = []; const seen = new Set(); const geomAt = [];
  for (const g of rec.geometries || []) {
    const gBase = { source_http_request: sourceRequest(g.request_url) };
    for (const polygon of outerRings(g.rings)) {
      const k = JSON.stringify(polygon); if (seen.has(k)) continue; seen.add(k);
      geoms.push({ ...gBase, polygon }); geomAt.push(g.at);
    }
  }
  if (geoms.length) {
    county.parcel_has_geometry = geoms.map((g, i) => {
      files[`geometry_${i + 1}.json`] = g;
      if (geomAt[i] != null) notes.push({ file: `geometry_${i + 1}`, capture: GIS, path: ['records', geomAt[i], 'geometry', 'rings'], fields: ['polygon'] });
      return rel(`relationship_parcel_geometry_${i + 1}.json`, 'parcel.json', `geometry_${i + 1}.json`);
    });
  }
  bump(stats, `geometries_${Math.min(geoms.length, 5)}`);
  // rows of one account should differ only in the deed instrument; a difference is counted, never hidden
  for (const r of rows.slice(1)) for (const k of Object.keys(a)) if (!['Instrument_No', 'Deed_Book', 'Deed_Page'].includes(k) && a[k] !== r[k]) bump(stats, `row_difference_${k}`);
  return { files, county, seed };
}

// The Seed the split writes (parcel.json, address.json): the same code the County group is built with, without
// source_http_request (lexicon #225). `request` (the parcel's, the PropertyData file) is the input's
// source_http_request.json; `addressRequest` is the address's own (the situs file when the situs comes from it).
export const bareSeed = ({ source_http_request, request_identifier, ...fields }) => fields;
export function seedFor(caps, pid) {
  const { files } = transformRecord(buildRecord(caps, pid), pid);
  return { parcel: bareSeed(files['parcel.json']), address: bareSeed(files['address.json']),
    request: files['parcel.json'].source_http_request, addressRequest: files['address.json'].source_http_request };
}

// ======================= group form, address repair, naming (as bulk/handler.js) =======================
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
function classes(group) {
  const cls = {};
  for (const [t, v] of Object.entries(group.relationships)) {
    const [a, b0] = t.split('_has_'); const b = b0 === 'mailing_address' ? 'address' : b0;
    for (const [fr, to] of pairsOf(v)) { cls[fr] = a; cls[to] = b; }
  }
  return cls;
}
// `seedAddr` is the current roll's site address (not necessarily the Seed's address object). The repaired address is a
// normalized_address (lexicon #238): no township/range/section/block (they are on the location). Option A (Mykyta,
// 18 Dec 2026): a LandParcel situs with a street but no house number keeps its address with street_number null
// (streetWithoutNumber). Any other address the rules cannot repair leaves no property_has_address link; its reason is
// in the stats.
const CONDO_ESTATES = new Set(['Condominium', 'Cooperative', 'Timeshare', 'NonWarrantableCondo']);
function repairSiteAddress(group, stats, seedAddr) {
  const seedKey = group.seed.address;
  if (!seedAddr || !seedAddr.unnormalized_address || seedAddr.street_name) return;
  const cur = group.relationships.property_has_address;
  const curPairs = pairsOf(cur);
  if (!curPairs.length || !curPairs.some(([, to]) => to === seedKey)) return;
  const propKey = curPairs[0][0];
  const prop = group.entities[propKey];
  const hint = { city: seedAddr.city_name, state: seedAddr.state_code };
  let parsed = parseAddress(seedAddr.unnormalized_address, hint);
  if (parsed.status === 'reason' && parsed.reason === 'NO_HOUSE_NUMBER' && prop?.property_type === 'LandParcel') {
    const fields = streetWithoutNumber(seedAddr.unnormalized_address, hint);
    if (fields) { parsed = { status: 'parsed', fields }; bump(stats, 'address_option_a_land_no_house_number'); }
  }
  if (parsed.status !== 'parsed') {
    delete group.relationships.property_has_address;
    bump(stats, `address_repair_reason_${parsed.reason}`);
    return;
  }
  // A condo whose situs has no unit (decision of 22 Dec, as Clark #997 and Cobb #1009): the situs is the postal address
  // and TAD's situs unit is blank, so the address is written without a unit and ownership_estate_type (from class A3, or
  // class A with CONDO in the legal description) is held (counted: condo_estate_held_no_unit). property_type and usage
  // stay as the class says; a property_type Unit or an ApartmentUnit/Loft form still needs its unit. The legal
  // description's unit is never used.
  if (prop && CONDO_ESTATES.has(prop.ownership_estate_type) && !parsed.fields.unit_identifier
    && !unitRequired({ propertyType: prop.property_type, ownershipEstateType: null, structureForm: prop.structure_form, homesAtStreetAddress: 1 })) {
    delete prop.ownership_estate_type;
    bump(stats, 'condo_estate_held_no_unit');
  }
  if (unitRequired({ propertyType: prop?.property_type, ownershipEstateType: prop?.ownership_estate_type, structureForm: prop?.structure_form, homesAtStreetAddress: 1 })
    && !parsed.fields.unit_identifier) {
    delete group.relationships.property_has_address;
    bump(stats, 'address_repair_reason_UNIT_REQUIRED_NOT_FOUND');
    return;
  }
  const f = { ...parsed.fields };
  if (!f.city_name && seedAddr.city_name) {
    const cand = { ...f, city_name: seedAddr.city_name };
    if (!schemaProblem(cand)) f.city_name = seedAddr.city_name;
  }
  if (!f.state_code && seedAddr.state_code) {
    const cand = { ...f, state_code: seedAddr.state_code };
    if (!schemaProblem(cand)) f.state_code = seedAddr.state_code;
  }
  if (!f.postal_code && seedAddr.postal_code) {
    const cand = { ...f, postal_code: seedAddr.postal_code };
    if (!schemaProblem(cand)) f.postal_code = seedAddr.postal_code;
  }
  group.entities['+site_address'] = {
    source_http_request: seedAddr.source_http_request,
    ...f,
    ...(seedAddr.county_name ? { county_name: seedAddr.county_name } : {}),
    ...(seedAddr.municipality_name ? { municipality_name: seedAddr.municipality_name } : {}),
    country_code: seedAddr.country_code || 'US',
    route_number: seedAddr.route_number ?? null,
  };
  group.relationships.property_has_address = [propKey, '+site_address'];
  bump(stats, 'address_repaired');
}

// lexicon #238: the County group requires the property's location (property_has_location). TAD gives no township,
// range, section or block: all null, as they were on the address.
function addLocation(group, req) {
  group.entities['+location'] = { source_http_request: req, township: null, range: null, section: null, block: null };
  group.relationships.property_has_location = ['property', '+location'];
}

// ============================ lexicon #225: source_http_request entities ============================
// source_http_request is its own class and request_identifier is gone: no entity carries either field. Each distinct
// request is written once as source_http_request_<n> and linked from every entity that cited it with
// <class>_has_source_http_request. The Seed's entities (written by the split, not here) are linked to the input's
// source_http_request.json: seedLink = {names: ['parcel', ...], request, requests?: {<name>: request}}
// (`requests`: a Seed entity whose own request is known and is not the input's).
const REQUEST_CLASSES = ['company', 'deed', 'file', 'flood_storm_information', 'geometry', 'layout', 'location', 'lot',
  'parcel', 'person', 'property', 'property_improvement', 'sales_history', 'structure', 'tax', 'tax_exemption',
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

const canonicalJson = (v) => (v === null || typeof v !== 'object' ? JSON.stringify(v)
  : Array.isArray(v) ? `[${v.map(canonicalJson).join(',')}]`
    : `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canonicalJson(v[k])}`).join(',')}}`);

// The County group for one parcel: entities [{name, obj}] (not the Seed's address and parcel) and relationships
// [{type, name, from, to}]. `seed` is the Seed in the input zip ({parcel, address, request, addressRequest}): it is
// the group's Seed (the relationships point to it; parcel is linked to `request`, address to `addressRequest` when
// the split recorded one, else to `request`). Without it, the Seed seedFor() builds. The site address is always the current roll's.
export function buildGroup(caps, pid, stats = {}, seed = null) {
  const notes = [];
  const { files, county } = transformRecord(buildRecord(caps, pid), pid, stats, notes);
  const site = files['address.json']; // seedFor(caps, pid).address
  if (seed) {
    if (!seed.parcel || seed.parcel.parcel_identifier !== pid || !seed.address) throw new Error(`the input Seed is not the Seed of ${pid}`);
    files['parcel.json'] = seed.parcel; files['address.json'] = seed.address;
    if (canonicalJson(bareSeed(seed.address)) !== canonicalJson(bareSeed(site))) bump(stats, 'seed_address_not_current_roll');
  }
  const reg = caps['registered-geometry'];
  if (reg) {
    if (reg.parcel_identifier !== pid || !Array.isArray(reg.geometry) || !reg.geometry.length) throw new Error(`registered-geometry capture is not ${pid}'s`);
    for (const k of Object.keys(files)) if (/^(relationship_parcel_)?geometry_\d+\.json$/.test(k)) delete files[k];
    // the published boundaries come from the registered Seeds lookup, not from the county's files: not mapped
    for (let i = notes.length - 1; i >= 0; i--) if (/^geometry_\d+$/.test(notes[i].file)) notes.splice(i, 1);
    county.parcel_has_geometry = reg.geometry.map((g, i) => {
      files[`geometry_${i + 1}.json`] = g;
      files[`relationship_parcel_geometry_${i + 1}.json`] = { from: link('parcel.json'), to: link(`geometry_${i + 1}.json`) };
      return link(`relationship_parcel_geometry_${i + 1}.json`);
    });
    bump(stats, 'geometry_registered');
  }
  const group = filesToGroup(files, county);
  // No site address in the current roll (no True Prodigy situs, blank Situs_Address): the property is not linked to
  // an address (the lexicon requires a linked address to have its street parts).
  if (!site.unnormalized_address) { delete group.relationships.property_has_address; bump(stats, 'address_none_in_source'); }
  repairSiteAddress(group, stats, site);
  addLocation(group, (group.entities.property || {}).source_http_request || null);
  const cls = classes(group);
  const name = {}; const counters = {}; const entities = [];
  for (const [k, e] of Object.entries(group.entities)) {
    if (k === group.seed.parcel) { name[k] = 'parcel'; continue; }
    if (k === group.seed.address) { name[k] = 'address'; continue; }
    if (k === '+site_address') { name[k] = 'address_1'; entities.push({ name: 'address_1', obj: e }); continue; }
    if (k === '+location') { name[k] = 'location_1'; entities.push({ name: 'location_1', obj: e }); continue; }
    if (!cls[k]) throw new Error(`entity ${k} of ${pid} has no relationship`);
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
  // The Seed's address (unnormalized_address) is no class of the County group since lexicon #238: only its parcel is linked.
  const seedLink = seed ? { names: ['parcel'], request: seed.request || null } : null;
  const linked = linkRequests(entities, relationships, seedLink);
  // mapped work, by output name: a file's notes go to the name it is written under; the site address's to address_1
  // (the repaired '+site_address'; the Seed's address is not written here).
  const outName = (file) => (file === 'address' ? (name['+site_address'] || null) : name[file] || null);
  const mapped = notes.filter((n) => outName(n.file)).map(({ file, ...n }) => ({ entity: outName(file), ...n }));
  return { ...linked, stats, mapped };
}

// ============================ mapped work (elephant-cli package --record-work) ============================
// `mapped` notes where each written field was read: {entity, capture, path (keys from the capture's root), fields
// (null: every field but `except`)}. The handler hands each noted field that has a value to ctx.map, which records the
// source units under the path as that field's mapped work (only with --record-work; otherwise it records nothing).
// The written values never come from map. Fixed values, the Seed and captures.json are not noted, nor are the
// source_http_request entities (the lexicon has no source_http_request_has_work).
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
  const pid = ctx.input.parcel && ctx.input.parcel.parcel_identifier;
  const listed = ((ctx.input.captures && ctx.input.captures.captures) || []).map((c) => c.name);
  const caps = {};
  for (const n of listed) caps[n] = JSON.parse(await ctx.readCapture(n));
  const { entities, relationships, stats, mapped } = buildGroup(caps, pid, {}, { parcel: ctx.input.parcel, address: ctx.input.address, request: ctx.input.source_http_request || null,
    addressRequest: (ctx.input.captures && ctx.input.captures.seed && ctx.input.captures.seed.address_request) || null });
  // `elephant-cli transform` stages no Seed: the handler writes the parcel entity the group links (the input's parcel.json,
  // unchanged), so every parcel_identifier in the group is the input's.
  await ctx.writeJson('parcel', ctx.input.parcel);
  for (const e of entities) await ctx.writeJson(e.name, e.obj);
  for (const r of relationships) await ctx.writeRelationship(r);
  mapNoted(ctx.map, entities, mapped);
  if (ctx.logger && ctx.logger.info) ctx.logger.info(JSON.stringify({ parcel: pid, stats }));
}
