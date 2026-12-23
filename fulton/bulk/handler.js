// Fulton County, GA: per-parcel County handler for `elephant-cli package` (Transform's elephant engine), built from
// the county's raw official files as archived in s3://elephant-oracle-prepare/prepare/ga/fulton/ (see README.md).
// fulton/bulk/split.mjs writes one input zip per parcel: the Seed (parcel.json, address.json), captures.json and
// captures/<source>.json holding that parcel's verbatim rows from each source:
//
//   cama                 Board of Assessors CAMA export (Tax_CAMAInfo.zip): ParcelSupplement, Sales,
//                        StructureResidential, StructureCommercial, StructureApartment rows (tab-separated text)
//   gis-parcels          Tax_Parcels layer 0 dump (attributes only): the parcel's site address and tax district
//   gis-address-points   Address_Points layer: the parcel's address points (city, ZIP, WGS84 point)
//   gis-county-boundary  the county polygon (GEOID 13121): county name, and which address points fall inside it
//   gis-tax-2026         Tax_Parcels_2026 FeatureServer/1 dump: the parcel's 2026 digest row (values, owner, mailing
//                        address, acreage, subdivision, plat lot and block, living units), each row with its page
//   gis-tax-history      Sync_GlobalSearch_view FeatureServer/2 (Tax_HistoricParcelInfo) dump: values 2000-2025
//   gis-parcel-geometry  optional: Tax_Parcels layer 0 read with geometry (the Seed's own pages): the parcel polygon
//
// The rules are those of the County group published on Atlas (Atlas PRs 184 and 193), read back from its tables:
// structure, utility, layout, sales_history and deed from the CAMA rows; tax from the two tax layers; the Seed from
// the Tax_Parcels row. Owners (person/company on the newest sale, with their mailing address), lot, subdivision and
// the plat lot/block from the 2026 digest row; the parcel polygon when the zip holds the geometry read. No Fulton source
// has a legal description. Not mapped (see README.md "Gaps"): land-use code and class (property_type only says whether
// the CAMA has a building).
// No network, no filesystem: the sandbox gives the handler its input and the write calls only.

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

// ===================================== helpers =====================================
const str = (v) => (v == null ? null : String(v).replace(/\s+/g, ' ').trim() || null);
const int = (v) => { const s = str(v); return s && /^-?\d+$/.test(s) ? Number(s) : null; };
const num = (v) => { const s = str(v); return s && /^-?\d+(\.\d+)?$/.test(s) ? Number(s) : null; };
const bump = (stats, key, n = 1) => { stats[key] = (stats[key] || 0) + n; };
const nulls = (keys) => Object.fromEntries(keys.map((k) => [k, null]));
const byCard = (a, b) => (int(a.Card) ?? 1e9) - (int(b.Card) ?? 1e9) || (int(a.ObjectID) ?? 0) - (int(b.ObjectID) ?? 0);

export const SEED_URL = 'https://gismaps.fultoncountyga.gov/arcgispub/rest/services/OpenData/Tax_Parcels/MapServer/0/query';
export const SEED_PAGE = 2000;
// The Seed's request is the Tax_Parcels page the parcel is on when the layer is read in OBJECTID order, 2000 rows a
// page, every field, WGS84 geometry: the convention of the published County group, so the property CID stays.
export function seedRequest(offset) {
  return {
    method: 'GET',
    multiValueQueryString: {
      f: ['json'], orderByFields: ['OBJECTID'], outFields: ['*'], outSR: ['4326'], resultOffset: [String(offset)],
      resultRecordCount: [String(SEED_PAGE)], returnGeometry: ['true'], where: ['1=1'],
    },
    url: SEED_URL,
  };
}
// The Seed for one Tax_Parcels row; rank is the row's position (0-based) in OBJECTID order in the layer dump.
export function seedFor(row, rank) {
  // the ParcelID exactly as the layer writes it (some hold two spaces, e.g. "17 0047  LL1149")
  const pid = row.ParcelID == null || String(row.ParcelID).trim() === '' ? null : String(row.ParcelID);
  if (!pid) throw new Error('Tax_Parcels row without ParcelID');
  const req = seedRequest(Math.floor(rank / SEED_PAGE) * SEED_PAGE);
  // An empty site address: the published Seed carries the parcel ID as its address text (one parcel in the layer).
  const text = row.Address != null && String(row.Address) !== '' ? String(row.Address) : pid;
  // lexicon #225: the Seed's request is not a field of parcel/address; the split writes it as source_http_request.json
  return {
    parcel: { parcel_identifier: pid },
    address: { country_code: 'US', state_code: 'GA', unnormalized_address: text },
    request: req,
  };
}

// ===================================== value maps =====================================
// Tax_StructureResidential.ExtWall -> structure.exterior_wall_material_primary. Frame, Concrete, Masonry & Frame,
// Aluminum/Vinyl and Asbestos have no single lexicon material: null, as published.
export const EXT_WALL = { Block: 'Concrete Block', Brick: 'Brick', Stone: 'Natural Stone', Stucco: 'Stucco' };
// Tax_StructureResidential.Basement -> structure.foundation_type (None/other: the foundation is not stated).
export const BASEMENT = { Full: 'Full Basement', Partial: 'Partial Basement' };
export const FUEL = { Gas: 'NaturalGas', Elec: 'Electric', Oil: 'Oil', Solar: 'Solar', 'Coal/Wood': 'Other' };
// Tax_Sales.InstrType -> deed.deed_type: the instrument names that are a lexicon deed type.
export const DEED_TYPE = {
  'Warranty Deed': 'Warranty Deed',
  'Quit Claim Deed': 'Quitclaim Deed',
  'Special Warranty Deed': 'Special Warranty Deed',
  'Executor/Executrix Deed': 'Personal Representative Deed',
  'Tax Deed': 'Tax Deed',
  'Corrective Warranty Deed': 'Correction Deed',
  'Administrators Deed': "Administrator's Deed",
  "Sheriff's Deed": "Sheriff's Deed",
  'Deed in Lieu of Foreclosure': 'Deed in Lieu of Foreclosure',
  'Guardianship Deed': "Guardian's Deed",
};

function heatingSystem(heat, sys) {
  if (heat === 'Central' || heat === 'Central with A/C') return sys === 'Heat pump' ? 'HeatPump' : 'Central';
  if (sys === 'Elec') return 'Electric';
  if (sys === 'Heat pump') return 'HeatPump';
  return null;
}
// Tax_ParcelSupplement's Water and Sewer columns hold the parcel's utility list (All public, Public water, Public
// sewer, Septic/Approved, Septic/Disapproved, Well, Gas, All underground), in either column.
function waterSewer(supp) {
  const u = new Set([str(supp?.Water), str(supp?.Sewer)].filter(Boolean));
  const water = u.has('All public') || u.has('Public water') ? 'Public' : u.has('Well') ? 'Well' : null;
  // a septic entry is the parcel's own system: it wins over a public listing, as published
  const sewer = u.has('Septic/Approved') || u.has('Septic/Disapproved') ? 'Septic' : u.has('All public') || u.has('Public sewer') ? 'Public' : null;
  return { water, sewer };
}

const STRUCTURE_NULLS = ['architectural_style_type', 'attachment_type', 'exterior_wall_material_primary',
  'exterior_wall_material_secondary', 'exterior_wall_condition', 'exterior_wall_insulation_type', 'flooring_material_primary',
  'flooring_material_secondary', 'subfloor_material', 'flooring_condition', 'interior_wall_structure_material',
  'interior_wall_surface_material_primary', 'interior_wall_surface_material_secondary', 'interior_wall_finish_primary',
  'interior_wall_finish_secondary', 'interior_wall_condition', 'roof_covering_material', 'roof_underlayment_type',
  'roof_structure_material', 'roof_design_type', 'roof_condition', 'roof_age_years', 'gutters_material', 'gutters_condition',
  'roof_material_type', 'foundation_type', 'foundation_material', 'foundation_waterproofing', 'foundation_condition',
  'ceiling_structure_material', 'ceiling_surface_material', 'ceiling_insulation_type', 'ceiling_height_average',
  'ceiling_condition', 'exterior_door_material', 'interior_door_material', 'window_frame_material', 'window_glazing_type',
  'window_operation_type', 'window_screen_material', 'primary_framing_material', 'secondary_framing_material',
  'structural_damage_indicators'];
const UTILITY_NULLS = ['cooling_system_type', 'heating_system_type', 'public_utility_type', 'sewer_type', 'water_source_type',
  'plumbing_system_type', 'plumbing_system_type_other_description', 'electrical_panel_capacity', 'electrical_wiring_type',
  'hvac_condensing_unit_present', 'electrical_wiring_type_other_description', 'solar_panel_type',
  'solar_panel_type_other_description', 'smart_home_features', 'smart_home_features_other_description', 'hvac_unit_condition',
  'hvac_unit_issues'];
const LAYOUT_NULLS = ['flooring_material_type', 'size_square_feet', 'has_windows', 'window_design_type', 'window_material_type',
  'window_treatment_type', 'furnished', 'paint_condition', 'flooring_wear', 'clutter_level', 'visible_damage',
  'countertop_material', 'cabinet_style', 'fixture_finish_quality', 'design_style', 'natural_light_quality', 'decor_elements',
  'pool_type', 'pool_equipment', 'spa_type', 'safety_features', 'view_type', 'lighting_features', 'condition_issues',
  'pool_condition', 'pool_surface_type', 'pool_water_quality'];

// "2017-08-11 00:00:00.0000000" -> "2017-08-11"; a date that is not a calendar date, before 1800 or after the
// export's file date is not a date the county could have recorded: null (the sale is kept).
export function saleDate(v, notAfter) {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T]|$)/.exec(str(v) || '');
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  const iso = `${m[1]}-${m[2]}-${m[3]}`;
  if (y < 1800 || (notAfter && iso > notAfter)) return null;
  return iso;
}

// ===================================== mapped work =====================================
// What each written field was read from, for elephant-cli's map (`package --record-work`): `from` names, per field,
// the source values as [capture, keys from the capture's root] (the JSONPath `elephant-cli units` lists). A field
// computed from several values (a lookup, a sum, a count of cards) is recorded from each of them. The Seed's values
// (parcel ID, the site address text and what is split from it), fixed values and counters are not mapped.
// recordMapped calls map once per source value of every field the entity was written with (a null field is not
// written, so it records nothing); without map nothing is recorded and nothing else changes.
// elephant-cli writes one work record per source value (about 30 ms CPU each), so a parcel records at most MAP_LIMIT:
// an entity whose source values would take it over is not recorded (counted in stats); its values are written as always.
// Only parcels with hundreds of sales reach it (the county's largest has 8,892).
export const MAP_LIMIT = 1000;
export function recordMapped(entities, sources, map, stats = {}) {
  if (!map) return;
  let n = 0;
  for (const { name, obj } of entities) {
    const from = sources.get(name);
    if (!from) continue;
    const calls = Object.entries(from).filter(([field]) => obj[field] != null).flatMap(([field, refs]) => refs.map((ref) => [field, ref]));
    if (n + calls.length > MAP_LIMIT) { bump(stats, 'work_not_recorded_over_map_limit'); continue; }
    n += calls.length;
    for (const [field, [capture, keys]] of calls) map(capture, keys, { entity: name, field, class: requestClassOf(name) });
  }
}

// ===================================== County group =====================================
// caps: { cama, 'gis-parcels', 'gis-address-points', 'gis-county-boundary' } as split.mjs writes them;
// seed: { parcel, address } (parcel.json, address.json). Returns entities [{name, obj}] and relationships
// [{type, name, from, to}]; the Seed's own parcel file is referred to as 'parcel' and never rewritten.
// map: elephant-cli's ctx.map, to record each written field's source values (see recordMapped).
export function buildCounty(caps, seed, stats = {}, map = null) {
  const pid = seed.parcel.parcel_identifier;
  const cama = caps.cama || { records: {} };
  const rec = cama.records || {};
  // where each CAMA row sits in the capture: a column of a row is ['cama', ['records', <table>, <i>, <column>]]
  const rowAt = new Map();
  for (const [table, rows] of Object.entries(rec)) if (Array.isArray(rows)) rows.forEach((r, i) => rowAt.set(r, ['records', table, i]));
  const col = (r, column) => ['cama', [...rowAt.get(r), column]];
  const cols = (rows, column) => rows.map((r) => col(r, column));
  const req = cama.source && cama.source.request;
  if (!req || !req.url) throw new Error('cama capture has no request');
  const camaReq = { method: req.method || 'GET', url: req.url };
  const fileDate = (cama.source && cama.source.file_date) || null;
  const res = [...(rec.residential || [])].sort(byCard);
  const com = [...(rec.commercial || [])].sort(byCard);
  const apt = [...(rec.apartment || [])].sort(byCard);
  const supp = (rec.supplement || [])[0] || null;
  if ((rec.supplement || []).length > 1) bump(stats, 'supplement_rows_more_than_one');

  const entities = []; const relationships = []; const rc = {}; const sources = new Map();
  const ent = (name, obj, from = null) => { entities.push({ name, obj }); if (from) sources.set(name, from); return name; };
  const rel = (type, from, to) => { rc[type] = (rc[type] || 0) + 1; relationships.push({ type, name: `relationship_${type}_${rc[type]}`, from, to }); };

  // property
  const primary = res[0] || com[0] || null;
  const area = primary ? int(primary.AreaSF) : null;
  const year = primary ? int(primary.YrBlt) : null;
  const units = apt.reduce((s, r) => (int(r.Units) != null ? (s ?? 0) + int(r.Units) : s), null);
  // the parcel's row of the 2026 digest (Tax_Parcels_2026): owner, mailing address, acreage, subdivision, plat lot and block
  const roll = rollRow(caps);
  const rollAt = (k) => (roll ? [['gis-tax-2026', ['records', roll.i, k]]] : []);
  const property = {
    parcel_identifier: pid,
    source_http_request: camaReq,
    property_type: res.length || com.length || apt.length ? 'Building' : 'LandParcel',
    // no Fulton source publishes a legal description (not in the CAMA export nor in any Tax_Parcels or digest layer)
    property_legal_description_text: null,
  };
  if (area != null && area >= 10) property.livable_floor_area = String(area);
  else if (area != null && area > 0) bump(stats, 'area_below_lexicon_pattern');
  if (year != null && year >= 1000 && year <= 9999) property.property_structure_built_year = year;
  // the apartment rows' units when the CAMA has them, else the digest's living units (LivUnits, 0 for land, as served)
  const livUnits = roll ? taxNum(roll.r.LivUnits) : null;
  const unitsFromRoll = units == null && livUnits != null && Number.isInteger(livUnits) && livUnits >= 0;
  if (units != null) property.number_of_units = units;
  else if (unitsFromRoll) property.number_of_units = livUnits;
  const subdivision = roll ? str(roll.r.Subdiv) : null;
  if (subdivision) property.subdivision = subdivision;
  if (roll && (subdivision || unitsFromRoll)) property.more_source_http_requests = [roll.req];
  ent('property', property, {
    property_type: [res[0], com[0], apt[0]].filter(Boolean).map((r) => col(r, 'Card')),
    livable_floor_area: primary ? [col(primary, 'AreaSF')] : [],
    property_structure_built_year: primary ? [col(primary, 'YrBlt')] : [],
    number_of_units: unitsFromRoll ? rollAt('LivUnits') : cols(apt.filter((r) => int(r.Units) != null), 'Units'),
    subdivision: rollAt('Subdiv'),
  });
  rel('property_has_parcel', 'property', 'parcel');

  // structure: one per parcel with structure cards (residential first, as published)
  if (res.length || com.length) {
    const s = { source_http_request: camaReq, ...nulls(STRUCTURE_NULLS) };
    s.number_of_buildings = res.length + com.length;
    if (res.length) {
      const r = res[0];
      const st = num(r.Stories);
      if (st != null && st > 0) s.number_of_stories = st;
      s.exterior_wall_material_primary = EXT_WALL[str(r.ExtWall)] ?? null;
      s.foundation_type = BASEMENT[str(r.Basement)] ?? null;
    }
    const r = res[0];
    ent('structure_1', s, {
      number_of_buildings: cols([...res, ...com], 'Card'),
      ...(r ? { number_of_stories: [col(r, 'Stories')], exterior_wall_material_primary: [col(r, 'ExtWall')], foundation_type: [col(r, 'Basement')] } : {}),
    });
    rel('property_has_structure', 'property', 'structure_1');
  }

  // utility: from the residential card and the parcel supplement
  if (res.length) {
    const r = res[0];
    const { water, sewer } = waterSewer(supp);
    const heat = str(r.Heat);
    const u = { source_http_request: camaReq, ...nulls(UTILITY_NULLS) };
    u.heating_system_type = heatingSystem(heat, str(r.HeatSys));
    u.cooling_system_type = heat === 'Central with A/C' ? 'CentralAir' : null;
    u.heating_fuel_type = FUEL[str(r.Fuel)] ?? null;
    u.water_source_type = water;
    u.sewer_type = sewer;
    const list = supp ? [col(supp, 'Water'), col(supp, 'Sewer')] : [];
    ent('utility_1', u, {
      heating_system_type: [col(r, 'Heat'), col(r, 'HeatSys')], cooling_system_type: [col(r, 'Heat')],
      heating_fuel_type: [col(r, 'Fuel')], water_source_type: list, sewer_type: list,
    });
    rel('property_has_utility', 'property', 'utility_1');
  }

  // layout: every residential card's bedrooms, full and half baths; with more than one card each room carries its
  // card number as building_number
  let li = 0;
  for (const r of res) {
    const card = int(r.Card);
    const rooms = [['Bedroom', int(r.TotBed), 'TotBed'], ['Full Bathroom', int(r.FixBath), 'FixBath'], ['Half Bathroom / Powder Room', int(r.FixHalf), 'FixHalf']];
    for (const [type, n, column] of rooms) {
      for (let k = 0; k < (n > 0 ? n : 0); k++) {
        li++;
        const l = { source_http_request: camaReq, space_type: type, space_type_index: String(li),
          is_exterior: false, is_finished: true, ...nulls(LAYOUT_NULLS) };
        if (res.length > 1 && card != null) l.building_number = card;
        rel('property_has_layout', 'property', ent(`layout_${li}`, l, { space_type: [col(r, column)], building_number: [col(r, 'Card')] }));
      }
    }
  }

  // sales_history: one per sale date and price; deed: one per book, page and instrument within it
  const sales = new Map();
  for (const r of [...(rec.sales || [])].sort((a, b) => (int(a.ObjectID) ?? 0) - (int(b.ObjectID) ?? 0))) {
    const date = saleDate(r.SaleDate, fileDate);
    if (date == null) bump(stats, 'sale_date_not_a_date');
    const price = num(r.Price);
    const key = JSON.stringify([date, price]);
    if (!sales.has(key)) sales.set(key, { date, price, deeds: new Map(), rows: [] });
    sales.get(key).rows.push(r);
    const book = str(r.Book); const page = str(r.Page); const instr = str(r.InstrType);
    const dk = JSON.stringify([book, page, instr]);
    if (!sales.get(key).deeds.has(dk)) sales.get(key).deeds.set(dk, { book, page, instr, rows: [] });
    sales.get(key).deeds.get(dk).rows.push(r);
  }
  const ordered = [...sales.values()].sort((a, b) => (a.date ?? '') < (b.date ?? '') ? -1 : (a.date ?? '') > (b.date ?? '') ? 1 : (a.price ?? -1) - (b.price ?? -1));
  let si = 0; let di = 0; let newestDated = null;
  for (const s of ordered) {
    si++;
    const sh = { source_http_request: camaReq, ownership_transfer_date: s.date };
    if (s.price != null) sh.purchase_price_amount = s.price;
    const sk = ent(`sales_history_${si}`, sh, { ownership_transfer_date: cols(s.rows, 'SaleDate'), purchase_price_amount: cols(s.rows, 'Price') });
    if (s.date != null) newestDated = sk;
    rel('property_has_sales_history', 'property', sk);
    const written = new Map(); // output deed key -> its mapped sources
    for (const d of s.deeds.values()) {
      const deed = { source_http_request: camaReq };
      if (d.book) deed.book = d.book;
      if (d.page) deed.page = d.page;
      const dt = d.instr ? DEED_TYPE[d.instr] : null;
      if (dt) deed.deed_type = dt;
      else if (d.instr) bump(stats, 'deed_instrument_not_a_lexicon_type');
      if (!d.book && !d.page && !dt) continue;
      // two instrument names with no lexicon type on the same book and page are one deed record
      // (their rows are both sources of that record)
      const k = JSON.stringify([deed.book, deed.page, deed.deed_type]);
      const from = { book: cols(d.rows, 'Book'), page: cols(d.rows, 'Page'), deed_type: cols(d.rows, 'InstrType') };
      if (written.has(k)) { for (const f of Object.keys(from)) written.get(k)[f].push(...from[f]); continue; }
      written.set(k, from);
      di++;
      rel('sales_history_has_deed', sk, ent(`deed_${di}`, deed, from));
    }
  }

  // site address (lexicon normalized_address): the county's own split of the Seed's text (Tax_Parcels Addr* fields) when
  // the row holds it, else the text split by the shared address rules; with the city and
  // ZIP of the parcel's address points when they agree (points outside the county boundary are not used). Since
  // lexicon #238 the County group requires property_has_address and property_has_location; location is always written.
  const site = siteAddress(seed.address, seed.request, caps, stats, { pid, propertyType: property.property_type });
  if (site.address) rel('property_has_address', 'property', ent('address_1', site.address, site.from));
  // the plat lot and block of the digest row (SubdivLot, SubdivBlck) on the location
  if (roll) {
    const lotNo = str(roll.r.SubdivLot); const blockNo = str(roll.r.SubdivBlck);
    if (lotNo) { site.location.lot = lotNo; site.locationFrom.lot = rollAt('SubdivLot'); }
    if (blockNo) { site.location.block = blockNo; site.locationFrom.block = rollAt('SubdivBlck'); }
    if (lotNo || blockNo) site.location.more_source_http_requests = [roll.req];
  }
  rel('property_has_location', 'property', ent('location', site.location, site.locationFrom));

  // lot: the digest's land acreage (LandAcres); square feet and the quarter-acre class computed from it
  const acres = roll ? taxNum(roll.r.LandAcres) : null;
  if (acres != null && acres > 0) {
    const sqft = Math.round(acres * 43560);
    const lot = { source_http_request: roll.req, ...nulls(LOT_NULLS), lot_size_acre: acres,
      lot_area_sqft: sqft >= 1 ? sqft : null, lot_type: acres > 0.25 ? 'GreaterThanOneQuarterAcre' : 'LessThanOrEqualToOneQuarterAcre' };
    rel('property_has_lot', 'property', ent('lot', lot, { lot_size_acre: rollAt('LandAcres'), lot_area_sqft: rollAt('LandAcres'), lot_type: rollAt('LandAcres') }));
  } else if (roll) bump(stats, 'lot_no_acreage');

  // owners of record (the digest's Owner) and their mailing address (OwnerAddr1, OwnerAddr2): the buyers of the
  // newest dated sale, or of one undated sale written for them when the parcel has no dated sale
  if (roll) {
    const { owners: who, skipped } = ownersOf(roll.r.Owner);
    for (const k of skipped) bump(stats, `owner_${k}`);
    if (who.length) {
      let holding = newestDated;
      if (!holding) {
        holding = ent(`sales_history_${++si}`, { source_http_request: roll.req, ownership_transfer_date: null });
        rel('property_has_sales_history', 'property', holding);
        bump(stats, 'owner_sale_undated_written');
      }
      const mail = mailingAddress(roll.r, stats);
      const mailing = mail ? ent('mailing_address_1', { source_http_request: roll.req, ...mail.fields }, mail.from(rollAt)) : null;
      const n = { person: 0, company: 0 };
      for (const o of who) {
        const name = `${o.kind}_${++n[o.kind]}`;
        const obj = o.kind === 'company'
          ? { source_http_request: roll.req, name: o.name, sunbiz_document_number: null }
          : { source_http_request: roll.req, first_name: o.first_name, last_name: o.last_name, middle_name: o.middle_name,
            prefix_name: o.prefix_name, suffix_name: o.suffix_name, birth_date: null, us_citizenship_status: null, veteran_status: null };
        const by = rollAt('Owner');
        ent(name, obj, o.kind === 'company' ? { name: by } : { first_name: by, last_name: by, middle_name: by, prefix_name: by, suffix_name: by });
        rel(`sales_history_has_${o.kind}`, holding, name);
        if (mailing) rel(`${o.kind}_has_mailing_address`, name, mailing);
        bump(stats, `owner_${o.kind}`);
      }
    }
  }

  // parcel boundary: the Tax_Parcels (layer 0) polygon, when the zip holds the layer read with geometry
  const geo = caps['gis-parcel-geometry'];
  if (geo) {
    let gi = 0;
    (geo.records || []).forEach((r, i) => {
      const req = (geo.requests || [])[i];
      if (!req || !req.url) throw new Error(`gis-parcel-geometry row ${i} has no request`);
      for (const { ring, polygon } of outerRings(r.geometry)) {
        rel('parcel_has_geometry', 'parcel', ent(`geometry_${++gi}`, { source_http_request: req, polygon }, { polygon: [['gis-parcel-geometry', ['records', i, 'geometry', 'rings', ring]]] }));
      }
    });
    bump(stats, gi ? 'geometry_written' : 'geometry_none');
  }
  // tax: one record per tax-layer row (after the address, so the existing entities keep their mapped-work order)
  for (const t of taxRows(caps, stats)) rel('property_has_tax', 'property', ent(`tax_${t.i}`, t.tax, t.from));
  const out = linkRequests({ entities, relationships }, seed.request);
  recordMapped(out.entities, sources, map, stats);
  return { ...out, stats };
}

// ===================================== tax =====================================
// The published group's tax rule, read back from its 5,966,575 tax rows: one tax record per row of the parcel in the
// Tax_Parcels_2026 layer (tax year 2026) and in the Tax_HistoricParcelInfo layer (Sync_GlobalSearch_view, tax years
// 2000-2025), one per tax year: the history layer repeats some (parcel, year) rows (2,146 pairs, 2013-2014, always
// the same values), and the published group kept the last row in layer order; values copied as the layer gives them (appraised = market, land, improvement = building; assessed = the
// 40% assessment), a null or negative value not written (property_building_amount, required, as null), no exemption, taxable
// value or bill (not in either layer). Each record is linked to the page request that returned its row.
export const TAX_FIELDS = {
  'gis-tax-2026': { tax_year: 'TaxYear', property_market_value_amount: 'TotAppr', property_land_amount: 'LandAppr',
    property_building_amount: 'ImprAppr', property_assessed_value_amount: 'TotAssess' },
  'gis-tax-history': { tax_year: 'TaxYear', property_market_value_amount: 'ApprValue', property_land_amount: 'ApprLand',
    property_building_amount: 'ApprImpr', property_assessed_value_amount: 'Assessed' },
};
// a layer value: an integer as served (the layers' value fields are esriFieldTypeInteger); anything else is null
const taxNum = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : num(v));
export function taxRows(caps, stats = {}) {
  const byYear = new Map(); // tax year -> its row; a later row of the same year replaces it (layer order, 2026 last)
  for (const cap of ['gis-tax-history', 'gis-tax-2026']) {
    const fields = TAX_FIELDS[cap];
    const c = caps[cap];
    if (!c) continue;
    const records = c.records || []; const requests = c.requests || [];
    records.forEach((r, i) => {
      const req = requests[i];
      if (!req || !req.url) throw new Error(`${cap} row ${i} has no request`);
      const year = taxNum(r[fields.tax_year]);
      if (year == null || year < 1000 || year > 9999) { bump(stats, `tax_row_without_year_${cap}`); return; }
      const tax = { source_http_request: req, tax_year: year, property_building_amount: null,
        monthly_tax_amount: null, period_start_date: null, period_end_date: null };
      const from = { tax_year: [[cap, ['records', i, fields.tax_year]]] };
      for (const f of ['property_market_value_amount', 'property_land_amount', 'property_building_amount', 'property_assessed_value_amount']) {
        const v = taxNum(r[fields[f]]);
        // a negative amount is not a value the lexicon's currency takes: not written, as published (2 history rows)
        if (v != null && v < 0) { bump(stats, 'tax_negative_value_not_written'); continue; }
        if (v != null) { tax[f] = v; from[f] = [[cap, ['records', i, fields[f]]]]; }
      }
      if (byYear.has(year)) bump(stats, 'tax_rows_same_year_replaced');
      byYear.set(year, { year, cap, i, tax, from });
    });
  }
  // oldest year first
  const rows = [...byYear.values()].sort((a, b) => a.year - b.year);
  bump(stats, 'tax_rows', rows.length);
  return rows.map((t, k) => ({ ...t, i: k + 1 }));
}

// ===================================== 2026 digest row: owners, mailing address, lot =====================================
const LOT_NULLS = ['lot_length_feet', 'lot_width_feet', 'landscaping_features', 'view', 'fencing_type', 'fence_height',
  'fence_length', 'driveway_material', 'driveway_condition', 'lot_condition_issues'];
// The parcel's row of Tax_Parcels_2026 with its index in the capture and its page request (the last row in layer order,
// as for tax; the layer has one row a parcel), or null.
export function rollRow(caps) {
  const c = caps['gis-tax-2026'];
  const rows = (c && c.records) || [];
  if (!rows.length) return null;
  const i = rows.length - 1;
  const req = (c.requests || [])[i];
  if (!req || !req.url) throw new Error(`gis-tax-2026 row ${i} has no request`);
  return { r: rows[i], i, req };
}

// Owner names. The digest writes one string: an organization's name, or people as "LAST FIRST [MIDDLE] [SUFFIX]", a
// second owner after "&" ("SMITH JOHN A & SMITH MARY B", or "SMITH JOHN A & MARY B" with the surname left implied).
// An organization is one company with the name as written. People: the first owner, and every further owner whose own
// surname is written out and is the first owner's (also without "&": "DANIEL WILLIAM G JR DANIEL MEREDITH S"). A
// further owner after "&" is read by the digest's two forms, told apart by GIVEN_NAMES (below):
//   - given name first, the first owner's surname implied: one word ("& MARY"), or a given name followed only by given
//     names and initials ("& MARY B", "& OLLIE MAE"): Mary B Smith, the first owner's surname;
//   - its own surname first, "SURNAME FIRST [MIDDLE]" like the first owner: a word that is not a given name followed by
//     a given name and only given names and initials ("& JONES MARY", "& LACOSTE GORDON RAY"): Mary Jones.
// Any other further owner ("& TAMMY CHEELY", "& JAMES STEWART MARCELLA": which word is the surname?) is not written
// (co_owner_order_unclear). A name that is not 1 surname (with its particle: "MC KINNEY") plus 1-3 given names is not
// written. "ET AL" is dropped; MR/MRS/MS/DR and JR/SR/II/III/IV are the prefix and suffix.
const ORG = /(^\d)|\b(L ?L ?C|L ?L ?L ?P|INC|INCORPORATED|CORP|CORPORATION|CO|COMPANY|L ?P|LLP|LTD|LIMITED|TRUST|TRUSTS|TRUSTEES?|TR|TRS|BANK|ASSN|ASSOC|ASSOCIATES?|ASSOCIATION|REALTY|HOLDINGS?|PROPERTIES|PROPERTY|PROPCO|DEVELOPMENT|DEV|DEVELOPERS?|MANAGEMENT|MGMT|GROUP|ENTERPRISES?|PARTNERS?|PARTNERSHIP|CHURCH|MINISTRIES|MINISTRY|TEMPLE|CONGREGATION|SOCIETY|FOUNDATION|AUTHORITY|DISTRICT|TOWN|CITY|COUNTY|STATE|SCHOOLS?|UNIVERSITY|COLLEGE|HOSPITAL|CLUB|FUND|INSTITUTE|CENTER|RAILROAD|RAILWAY|DEPT|DEPARTMENT|ELECTRIC|GEORGIA|FULTON|ATLANTA|MARTA|HOMES|HOMEOWNERS|HOA|ESTATE|ESTATES|SERVICES?|SYSTEMS?|NATIONAL|AMERICA|AMERICAN|UNITED|USA|INTERNATIONAL|COMMUNITY|BOARD|COMMISSION|CONDOMINIUM|CONDO|VENTURES?|INVESTMENTS?|INVESTORS?|CAPITAL|FUNDING|LENDING|MORTGAGE|BORROWER|OWNERS?|LIVING|REVOCABLE|IRREVOCABLE|FAMILY|PLLC|PC|PA|SFR|RESIDENTIAL|RENTALS?|LEASING|LANDCO|FINANCE|FINANCIAL|HOUSING|APARTMENTS?|LAND|BUILDERS|CONSTRUCTION|HEIRS|UNKNOWN|FEDERAL|SAVINGS|LOAN|CREDIT|UNION|BAPTIST|METHODIST|CATHOLIC|EPISCOPAL|PRESBYTERIAN|ADVENTIST|ARCHDIOCESE|CEMETERY|TABERNACLE|FELLOWSHIP|CHRIST|GOD|ASSEMBLY|MISSION|MOSQUE|ISLAMIC|SECRETARY|HUD|VETERANS|GOVERNMENT|DOT|LIFE)\b/;
const CARE_OF = /^(C\/O\b|ATTN\b|%)/;
const NAME_TOKEN = /^[A-Z]+(['\-][A-Z]+)*$/;
const NAME_SUFFIX = { JR: 'Jr.', SR: 'Sr.', II: 'II', III: 'III', IV: 'IV' };
const NAME_PREFIX = { MR: 'Mr.', MRS: 'Mrs.', MS: 'Ms.', DR: 'Dr.' };
const NAME_NOISE = /\b(ET ?AL|ET ?UX|ET ?VIR)\b/g;
const PARTICLES = [['DE', 'LA'], ['DE', 'LOS'], ['VAN', 'DER'], ['MC'], ['MAC'], ['DE'], ['DEL'], ['DI'], ['DA'], ['VAN'], ['VON'], ['LA'], ['LE'], ['ST']];
const titleCase = (s) => s.toLowerCase().replace(/(^|[ \-',.])([a-z])/g, (_, p, c) => p + c.toUpperCase());
const surnameLength = (t) => { for (const p of PARTICLES) if (t.length > p.length + 1 && p.every((x, i) => t[i] === x)) return p.length + 1; return 1; };
function personName(toks) {
  let suffix = null; let prefix = null;
  const t = toks.filter((x) => (NAME_SUFFIX[x] && !suffix ? ((suffix = NAME_SUFFIX[x]), false) : NAME_PREFIX[x] && !prefix ? ((prefix = NAME_PREFIX[x]), false) : true));
  const n = surnameLength(t); const given = t.slice(n);
  if (!given.length || given.length > 3 || !t.every((x) => NAME_TOKEN.test(x))) return null;
  return { kind: 'person', last_name: titleCase(t.slice(0, n).join(' ')), first_name: titleCase(given[0]),
    middle_name: given.length > 1 ? titleCase(given.slice(1).join(' ')) : null, prefix_name: prefix, suffix_name: suffix };
}
// Given names of the county: the words the digest writes as a person's first given name (the word after the surname of
// a first owner, and every one-word further owner) at least 10 times and at least 97% of the times it writes them at
// all (the rest as a surname), from the 373,306 owner strings of Tax_Parcels_2026 (gis-tax-2026, read 18 Dec 2026).
const GIVEN_NAMES = new Set([
  'AARTI ABBY ABDORACHID ABHAY ABHIJIT ABHISHEK ABIGAIL ABIOLA ADA ADAM ADELAIDE ADEMOLA ADITI ADITYA ADNAN',
  'ADOLFO ADOO ADRIANA ADRIANE ADRIANNE ADRIENNE AFEE AGNES AHMET AIDA AIDAN AILEEN AIMEE AISHA AISSATOU AJAY',
  'AJIT AKANKSHA AKILAH AKSHAY ALAN ALANA ALANNA ALBERTA ALEC ALECIA ALEJANDRA ALEKSANDR ALENA ALESHA ALESIA',
  'ALESSANDRA ALETHEA ALEX ALEXA ALEXANDRA ALEXANDRIA ALEXANDRU ALEXIA ALEXUS ALFREDA ALFREDO ALIA ALICE ALICIA',
  'ALINA ALIREZA ALISA ALISON ALISSA ALISTER ALLENE ALLISTER ALLYSON ALMA ALONZA ALONZO ALTHEA ALTON ALVARO ALVIN',
  'ALYCE ALYSON ALYSSA AMANDA AMARI AMBER AMELIA AMI AMINATA AMIR AMISH AMIT AMY ANA ANAT ANDRA ANDREA ANDREI',
  'ANDREW ANDREY ANDY ANGELA ANGELIA ANGELICA ANGELINA ANGELINE ANGELIQUE ANGELO ANGIE ANH ANIKA ANIL ANIS ANISH',
  'ANISHA ANISSA ANITA ANITHA ANITRA ANJALI ANKIT ANKUR ANN ANNA ANNE ANNETTE ANNIE ANTIONETTE ANTOINETTE ANTONIA',
  'ANTONIO ANTWAN ANUJ ANUPAMA ANURADHA ANURAG APARNA APRIL ARACELI ARASH ARAVIND ARCHANA ARETHA ARI ARIANA ARIEL',
  'ARIELLE ARLENE ARMANDO ARMOND ARNITA ARUN ARUNA ASA ASHISH ASHKAN ASHLEE ASHLEIGH ASHLYN ASHUTOSH ASHWIN ASIA',
  'ATHENA ATUL AUBREY AUDRA AUDREY AVA AVI AVINASH AYANNA AYESHA AZUR BARBARA BASIL BEATRICE BEATRIZ BEAU BECKY',
  'BEI BELINDA BELLA BENITA BENNIE BENNY BERNADETTE BERNICE BERTHA BERYL BESSIE BETH BETHANY BETSY BETTIE BETTINA',
  'BETTY BETTYE BEULAH BIANCA BIJAN BILL BILLIE BLANCHE BO BOBBIE BOBBY BONITA BONNIE BRAD BRANDEN BREANNA BRENDA',
  'BRENDAN BRENDON BRET BRETT BRIAN BRIANA BRIANNA BRIANNE BRIDGET BRIDGETTE BRIEN BRIGITTE BRITNEY BRITTANI',
  'BRITTANY BRITTNEY BRYON BYUNG CAITLIN CAITLYN CALEB CALLIE CALVIN CAMILLA CAMILLE CANDACE CANDICE CANDY CANTS',
  'CARA CARINA CARISSA CARL CARLA CARLOTTA CARLY CARMELLA CARMEN CAROL CAROLE CAROLINA CAROLINE CAROLYN CARRIE',
  'CARYN CASKILL CASSANDRA CATALINA CATHARINE CATHERINE CATHLEEN CATHRYN CATHY CATRINA CECELIA CECILIA CECILY',
  'CEDRIC CEDRICK CELESTE CELESTINO CELIA CHAD CHANEL CHANELLE CHANNING CHANTAL CHARLENE CHARLIE CHARLOTTE',
  'CHARMAINE CHAS CHASITY CHASTITY CHAZ CHELSEA CHERI CHERIE CHERISE CHERYL CHEYENNE CHIH CHINH CHIQUITA CHIRAG',
  'CHLOE CHRIS CHRISTA CHRISTAL CHRISTI CHRISTIN CHRISTINA CHRISTINE CHRISTOPHER CIARA CICELY CIERRA CINDY CLAIN',
  'CLAIRE CLARE CLARENCE CLARICE CLARISSA CLAUDE CLAUDETTE CLAUDIA CLELLAN CLENDON CLEOPATRA CLINT CLURE CLYDE',
  'COAST COLLEEN COLLETTE COLLIN CONNIE CONOR CONSTANCE CONSUELO CORD COREY CORI CORINE CORINNE CORLISS CORMACK',
  'CORMICK CRACKEN CRARY CRISTINA CRYSTAL CULLAND CULLOUGH CUONG CURDY CYNTHIA DAISY DAMIEN DAMION DAMON DAN DANA',
  'DANIA DANIELLA DANIELLE DANITA DANNY DANTE DAPHNE DAREN DARIA DARIN DARION DARIUS DARLENE DARREL DARRELL',
  'DARREN DARRICK DARRIN DARRON DARRYL DARYL DAVID DAWN DEANA DEANDRE DEANNA DEBBIE DEBORA DEBORAH DEBRA DEEPA',
  'DEIDRA DEIDRE DEIRDRE DELBERT DELLA DELMAR DELOIS DELORES DELORIS DEMARCUS DEMARIO DEMETRIA DENA DENISE DEON',
  'DEREK DERICK DERMOTT DESHAWN DESIREE DESTINY DEVIN DEVON DEWAYNE DHAVAL DHRUV DIAN DIANA DIANE DIANN DIANNA',
  'DIANNE DILIP DINESH DIONNE DIRK DMITRIY DMITRY DOLLIE DOLORES DOMINIC DOMINIQUE DON DONALD DONNA DONNIE DONNY',
  'DONOUGH DONTE DOREEN DORIS DOROTHEA DOROTHY DOUG DUSTIN DUY DWAIN DWAYNE DYLAN EARLENE EARNESTINE EBENEZER',
  'EBONI EBONY ED EDDIE EDITH EDMUND EDNA EDUARDO EDWARD EDWIN EDWINA EDYTHE EFFIE EILEEN EKATERINA ELAINE ELANA',
  'ELEANOR ELENA ELISA ELISABETH ELISE ELISHA ELIZABETH ELLA ELLEN ELMIRA ELNORA ELOISE ELROY ELSA ELSIE ELVIRA',
  'ELVIS EMIL EMILIE EMILIO EMILY EMMA ENRIQUE ERIC ERICA ERICH ERICK ERICKA ERIK ERIKA ERIN ERMA ERNEST',
  'ERNESTINE ERROL ESSIE ESTEBAN ESTELA ETHAN EUGENE EUGENIA EULA EUNICE EVA EVAN EVELYN EVETTE FANNIE FARIBA',
  'FARLANE FATIMA FAWN FELECIA FELICIA FELIPE FERNANDA FIONA FLORA FNU FRANCES FRANCESCA FRANCINE FRANCOISE',
  'FRANKIE FRED FREDDIE FREDDY FREDERIC FREIDA FRIEDA GABRIELA GABRIELLA GABRIELLE GAIL GARDENS GARRY GAYLA',
  'GAYNELL GEETHA GEHEE GENA GENE GENEVA GENEVIEVE GEOFFREY GEORGETTE GEORGINA GERALD GERALDINE GERARDO GERMAINE',
  'GERTRUDE GHEE GHOLAM GIA GILLIAN GINA GINGER GINNIS GIOVANNI GIRISH GISELLE GLADYS GLEN GLENDA GLORIA GRATH',
  'GRAW GREG GRETA GRETCHEN GRUDER GUADALUPE GUILLERMO GUIRE GUS GUSTAVO GWEN GWENDOLYN HAE HAI HAL HANG HANH',
  'HARA HAROLD HARRIET HARRIETT HARRIETTE HATTIE HEATHER HEIDI HELEN HELENA HELENE HEMANT HENRIETTA HILARY HILDA',
  'HILLARY HIMANSHU HITESH HORACE HOSSEIN HUGH HUMBERTO HUY HYE HYO HYUNG IAIN IAN IDA IESHA IGOR ILYA IMRAN',
  'INDIA INDIRA INEZ INGRID INTOSH INTYRE IRA IRENE IRINA IRIS IRMA ISAIAH ISIAH ISMAEL IVAN IVER JA JABARI',
  'JACKIE JACLYN JACQUELINE JACQUELYN JADE JAE JAIME JAKE JALEN JALISA JAMAAL JAMEL JAMI JAMIE JAMILA JAMSHID',
  'JANA JANAE JANE JANEL JANELLE JANET JANETTE JANICE JANIE JANINE JANNA JARED JAROD JARON JARROD JASMINE JASON',
  'JATIN JAVIER JAY JAYA JAYESH JAYME JAYSON JAZMIN JAZMINE JEANETTE JEANIE JEANINE JEANNE JEANNETTE JEANNIE',
  'JEANNINE JEFF JEFFREY JENNA JENNIE JENNIFER JENNY JEREMIAH JEREMY JERI JERMAINE JERRELL JERRI JERRY JESSE',
  'JESSICA JESUS JEWEL JIE JILL JILLIAN JIM JIMMIE JIMMY JITENDRA JOAN JOANA JOANN JOANNA JOANNE JOAQUIN JOCELYN',
  'JODI JODIE JODY JOELLE JOEY JOHAN JOHANNA JOHN JOHNATHAN JOHNNIE JOHNNY JOI JON JONAH JONATHAN JONATHON JONI',
  'JORGE JOSE JOSEF JOSEPHINE JOSETTE JOSH JOSHUA JOSIAH JOSIE JOSUE JOYCELYN JUAN JUANA JUANITA JUDITH JULIA',
  'JULIANA JULIANNE JULIE JULIET JULIETTE JULIO JULIUS JUSTIN JUSTINE JYOTHI JYOTI KAI KAITLIN KAITLYN KALEB KALI',
  'KAMILAH KAREN KARIN KARINA KARL KARLA KARRIE KARTHIK KARTIK KARYN KASHIF KATE KATELYN KATHARINE KATHERINE',
  'KATHI KATHLEEN KATHRYN KATHY KATIE KATRINA KATY KAVIN KAYLA KECIA KEISHA KELLI KELLIE KELVIN KEN KENDRA',
  'KENNETH KENYA KENYATTA KENZIE KERRI KERRY KESHA KESHIA KETAN KETURAH KEVIN KHADIJAH KHANH KHARI KIANA KIARA',
  'KIERA KIERRA KIMBERLEE KIMBERLY KINLEY KINNON KIRA KIRAN KIRSTEN KISHA KOFI KOREY KOY KRIS KRISTA KRISTEN',
  'KRISTI KRISTIAN KRISTIE KRISTIN KRISTINA KRISTINE KRISTOPHER KRISTY KRYSTAL KUN KUNAL KURTIS KWAME KWANG KYLA',
  'KYLIE KYONG KYRA KYUNG LADONNA LAILA LAKEISHA LAKESHA LAKISHA LAKSHMI LARISA LARISSA LARRY LARS LASHAWN',
  'LASHONDA LASHUNDA LATANYA LATASHA LATISHA LATONIA LATONYA LATOSHA LATOYA LAURA LAUREL LAUREN LAURENCE LAURI',
  'LAVERN LAVERNE LAVONNE LAWANDA LEAH LEAN LEANNE LEILA LELIA LEMORE LENA LENDON LENORA LEOD LEOLA LEONA LEONEL',
  'LEONID LETICIA LETITIA LIA LIDIA LILA LILI LILIA LILIAN LILLIAN LILLIE LILY LINDA LIONEL LISA LIZA LIZZIE LOIS',
  'LOKESH LOLA LOLITA LONNIE LOREN LORENA LORETTA LORI LORNA LORRAINE LOUISE LOURDES LUCILE LUCILLE LUCINDA',
  'LUCIOUS LUCIUS LUCRETIA LUCY LUIS LULA LUZ LYDIA LYNDA LYNDON LYNDSEY LYNETTE LYNNE LYNNETTE MADELEINE',
  'MADELINE MADELYN MADHAVI MADHU MAE MAGDALENA MAGGIE MAHESH MAISHA MALAIKA MALIKA MALINDA MAMADOU MAMIE MAMTA',
  'MANDY MANISH MANISHA MANJIT MANOJ MANSI MARA MARC MARCEL MARCELA MARCELLA MARCI MARCIA MARCO MARGARET',
  'MARGARITA MARGIE MARGO MARGOT MARGUERITE MARIA MARIAM MARIAMA MARIAN MARIANNA MARIANNE MARIBETH MARIE MARILYN',
  'MARILYNN MARINA MARIO MARISA MARISOL MARISSA MARITZA MARIUS MARJORIE MARK MARLA MARLENE MARLON MARQUITA MARSHA',
  'MARTHA MARVA MARY MARYAM MARYANN MARYANNE MARZIEH MASSOUD MATILDA MATT MATTHEW MATTIE MAURA MAUREEN MAVIS',
  'MAXINE MAYRA MEAGAN MEGAN MEGHAN MEHMET MEHRDAD MELANIE MELBA MELINDA MELISSA MELODY MENACHEM MERCY MERLE',
  'MERYL MI MIA MICAH MICHAEL MICHAELA MICHEAL MICHELE MICHELLE MIGNON MIKE MILAN MILDRED MILIND MILLIAN',
  'MILLICENT MILLIE MIMI MINDY MINH MINNIE MIRIAM MISTY MITCHEL MITZI MOHAMAD MOHIT MOLLIE MOLLY MONA MONICA',
  'MONIKA MONIQUE MUHAMMED MULLAN MUSTAFA MYRA MYRIAM MYRNA MYRON MYRTLE NABIL NADIA NADINE NAIM NAIMA NAKIA',
  'NAKITA NAMARA NANCY NANETTE NAOMI NAPOLEON NARESH NATALIA NATALIE NATALYA NATASHA NATHALIE NATHANAEL NATHANIEL',
  'NAVID NED NEDA NEDRA NEERAJ NEHA NELLIE NELLY NENA NETTIE NICHELLE NICHOLE NICK NICKOLAS NICOLA NICOLE',
  'NICOLETTE NIDHI NIGEL NIKHIL NIKIA NIKKI NIKOLAY NIKOLE NILESH NIMA NINA NIRANJAN NISHANT NITA NITIN NORA',
  'NORMA OANH OBINNA OCTAVIA OCTAVIUS ODESSA OF OKSANA OLATUNDE OLEG OLGA OLIVIA OLUWASEUN OPAL OSCAR OVIDIU',
  'PABLO PADMA PALLAVI PAM PAMELA PAOLA PARESH PARTH PATRICE PATRICIA PATSY PAULA PAULETTE PAULINE PAVEL PAWAN',
  'PAWEL PEARLIE PEGGY PENELOPE PETER PETRA PHERSON PHIL PHOEBE PHYLLIS PILAR PIYUSH POLLY POOJA POONAM PORSHA',
  'PORTIA PRAMOD PRANAV PRATIK PRAVEEN PREM PRINCESS PRISCILLA PRIYA PRIYANKA PUNEET QING QUAY QUENTIN QUIANA',
  'QUINCY QUINTIN RACHAEL RACHEL RACHELLE RADHIKA RAFAEL RAFAT RAGHU RAHUL RAJENDRA RAJESH RAJIV RAKESH RALPH',
  'RAMI RAMIN RAMIRO RAMONA RAN RANDAL RANDY RAQUEL RASHIDA RASHMI RAUL REBA REBECCA REBEKAH REGENIA REGINA',
  'REGINALD RENA RENATA RENEE RENITA RENU RESHMA REUBEN REYNALDO RHODA RHONDA RICARDO RICHARD RICKY RINA RISHI',
  'RITA RITESH RITU ROB ROBBIN ROBERT ROBERTA ROBERTO ROBIN ROBT ROBYN RODERICK RODOLFO RODRICK ROGELIO ROGER',
  'ROHIT ROMONA RONALD RONDA RONNIE ROOSEVELT RORY ROSALIND ROSALYN ROSEMARIE ROSEMARY ROSETTA ROSIE ROSLYN',
  'ROURKE ROWENA ROXANA ROXANNE RUBEN RUBY RUBYE RUTHIE SABINA SABRINA SACHIN SADE SADIE SAHIL SALINA SALLIE',
  'SALLY SAMANTHA SAMEER SAMIA SAMIR SAMIRA SAMMIE SAMMY SANA SANDEEP SANDHYA SANDRA SANGEETA SANJAY SANJEEV SARA',
  'SARAH SARITA SASHA SATYANARAYANA SAUNDRA SAVANNAH SEAN SEEMA SELENA SELINA SELMA SELWYN SERENA SERGE SERGEY',
  'SEUNG SHAFIQ SHAHLA SHAHROKH SHAILESH SHAINA SHAKIRA SHALINI SHALONDA SHAMEKA SHAMIKA SHANA SHANDRA SHANNA',
  'SHANTA SHANTE SHANTEL SHARI SHARITA SHARLENE SHARON SHARONDA SHARRON SHARYN SHASHANK SHASHI SHAUN SHAUNA SHAWN',
  'SHAWNA SHAYLA SHAYNA SHEENA SHEILA SHELIA SHENITA SHEREE SHERI SHERIKA SHERRI SHERRIE SHERYL SHILPA SHIRLENE',
  'SHIVANI SHONDA SHWETA SHYAM SIDDHARTH SIDNEY SMITA SONDRA SONIA SONJA SONYA SOPHIA SOPHIE SREEKANTH SRIKANTH',
  'SRINIVAS STACEY STACIE STACY STANISLAV STEFANIE STEFANO STELLA STEPHANIE STEPHEN STEVE STEVEN SUDHA SUE SUNIL',
  'SUNITA SUNNY SUSAN SUSANA SUSANNA SUSANNAH SUSANNE SUSHMA SUSIE SUZANNE SUZETTE SVETLANA SWAPNA SWATHI SWATI',
  'SYDNEY SYLVIA TABATHA TABITHA TAE TALIA TAMAR TAMARA TAMEIKA TAMEKA TAMI TAMIKA TAMIKO TAMMIE TAMMY TANESHA',
  'TANGELA TANIA TANIKA TANISHA TANJA TANYA TARA TARIK TARUN TARYN TASHA TATIANA TAWANA TAWANNA TED TEDDY TEQUILA',
  'TERENCE TERESA TERESITA TERI TERRANCE TERRENCE TERRI TERRIE TESSA THAD THADDEUS THANG THANH THAO THELMA',
  'THEODORA THERESA THERESE THERON THINH THU THUY TIA TIANA TIARA TIFFANI TIFFANIE TIFFANY TIM TIMOTHY TINA TISHA',
  'TOM TOMEKA TOMMIE TOMMY TONI TONIA TONJA TONY TONYA TORI TOWNHOUSES TOYA TRACEE TRACI TRACIE TRENTON TREVOR',
  'TREY TRI TRICIA TRINA TRISHA TRISTAN TRUDY TUNDE TY TYRONE ULYSSES UMA UMESH URSULA USHA VADIM VALARIE',
  'VALENTINA VALERIA VALERIE VANDANA VANESSA VARUN VEENA VELMA VENUS VERNELL VERNICE VERONICA VICKI VICKIE VICKY',
  'VICTORIA VIET VIJAY VIKTOR VILLAGE VILMA VINAY VINEET VINOD VIRGINIA VISHAL VIVEK VIVIAN VLADIMIR VONDA WAI',
  'WANDA WAYNE WENDELL WENDY WHORTER WILLA WILLEM WILLIAM WILLIE WILMA WINFRED WINIFRED WINNIE WM XAVIER XUAN',
  'XUEQING YANA YASMIN YASMINE YELENA YIFEI YOAV YOLANDA YURI YVETTE YVONNE ZACHARY ZAHRA ZAINAB ZELDA ZENA',
  'ZENOBIA ZHENYU ZINA ZOE'
].join(' ').split(' '));
const isGiven = (t) => GIVEN_NAMES.has(t);
const givenOrInitial = (t) => isGiven(t) || /^[A-Z]$/.test(t);
// The form of a further owner's words (prefix and suffix words aside): 'given_first', 'surname_first' or null (unclear).
export function coOwnerForm(words) {
  const t = words.filter((x) => !NAME_SUFFIX[x] && !NAME_PREFIX[x]);
  if (!t.length) return null;
  if (t.length === 1) return t[0].length > 1 ? 'given_first' : null;
  if (isGiven(t[0]) && t.slice(1).every(givenOrInitial)) return 'given_first';
  const n = surnameLength(t);
  if (!isGiven(t[0]) && t[0].length > 1 && isGiven(t[n]) && t.slice(n + 1).every(givenOrInitial)) return 'surname_first';
  return null;
}
// -> { owners: [{kind: 'company', name} | {kind: 'person', ...}], skipped: [reason, ...] }
export function ownersOf(raw) {
  const name = str(raw);
  if (!name) return { owners: [], skipped: ['none'] };
  const up = name.toUpperCase();
  if (CARE_OF.test(up)) return { owners: [], skipped: ['care_of'] };
  if (ORG.test(up)) return { owners: [{ kind: 'company', name }], skipped: [] };
  const parts = up.replace(NAME_NOISE, ' ').split(/\s*&\s*|\s+AND\s+/).map((p) => p.replace(/[.,]/g, ' ').trim().split(/\s+/).filter(Boolean)).filter((p) => p.length);
  if (!parts.length) return { owners: [], skipped: ['unparsed'] };
  const [first, ...more] = parts;
  const sn = first.slice(0, surnameLength(first));
  const sameSurname = (p, at = 0) => sn.every((x, k) => p[at + k] === x);
  let again = -1;
  for (let k = sn.length + 1; k < first.length; k++) if (sameSurname(first, k)) { again = k; break; }
  const people = again > 0 ? [first.slice(0, again), first.slice(again), ...more] : parts;
  const p0 = personName(people[0]);
  if (!p0) return { owners: [], skipped: ['unparsed'] };
  const owners = [p0]; const skipped = []; const seen = new Set([JSON.stringify(p0)]);
  for (const p of people.slice(1)) {
    const form = sameSurname(p) && p.length > sn.length ? 'surname_first' : coOwnerForm(p);
    if (!form) { skipped.push('co_owner_order_unclear'); continue; }
    const q = personName(form === 'given_first' ? [...sn, ...p] : p);
    if (!q) { skipped.push('co_owner_unparsed'); continue; }
    if (!seen.has(JSON.stringify(q))) { seen.add(JSON.stringify(q)); owners.push(q); }
  }
  return { owners, skipped };
}

// The owners' mailing address (a normalized_address): OwnerAddr1 is the street line, split by the shared address rules
// (street parts null when they cannot split it, e.g. a PO box), OwnerAddr2 "CITY ST 12345[-6789]". Written only when
// OwnerAddr2 has that US form (a foreign or empty line gives no city, state or country we can read: not written).
const CITY_STATE_ZIP = /^(.+?)\s+([A-Z]{2})\s+(\d{5})(?:-?(\d{4}))?$/;
const STREET_FIELDS = ['street_number', 'street_pre_directional_text', 'street_name', 'street_suffix_type', 'street_post_directional_text', 'unit_identifier'];
export function mailingAddress(r, stats = {}) {
  const line2 = up(r.OwnerAddr2); const line1 = up(r.OwnerAddr1);
  const m = line2 ? CITY_STATE_ZIP.exec(line2) : null;
  if (!m) { bump(stats, 'mailing_address_not_us_form'); return null; }
  const p = line1 ? parseAddress(line1, { city: null, state: null }) : { status: 'reason', reason: 'NO_ADDRESS_TEXT' };
  const f = { ...ADDRESS_NULLS, ...(p.status === 'parsed' ? Object.fromEntries(STREET_FIELDS.map((k) => [k, p.fields[k] ?? null])) : {}) };
  bump(stats, p.status === 'parsed' ? 'mailing_address_street_split' : `mailing_address_street_${p.reason}`);
  const add = (k, v) => { if (!f[k] && v && !schemaProblem({ ...f, [k]: v })) { f[k] = v; return true; } return false; };
  const got = { city_name: add('city_name', m[1]), state_code: add('state_code', m[2]), postal_code: add('postal_code', m[3]),
    plus_four_postal_code: !!m[4] && m[4] !== '0000' && add('plus_four_postal_code', m[4]) };
  f.country_code = f.state_code && f.postal_code ? 'US' : null;
  const from = (at) => ({
    ...(p.status === 'parsed' ? Object.fromEntries(STREET_FIELDS.filter((k) => f[k]).map((k) => [k, at('OwnerAddr1')])) : {}),
    ...Object.fromEntries(Object.entries(got).filter(([, ok]) => ok).map(([k]) => [k, at('OwnerAddr2')])),
    ...(f.country_code ? { country_code: at('OwnerAddr2') } : {}),
  });
  return { fields: f, from };
}

// Outer rings of an ArcGIS polygon ({rings: [[[lon, lat], ...]]}, WGS84) as lexicon polygons, each with its ring index.
// An ArcGIS outer ring runs clockwise, a hole counter-clockwise; holes are not written. Rings of fewer than 4 points
// (3 corners and the closing point) are not polygons. Coordinates as served.
export function outerRings(geometry) {
  const out = [];
  ((geometry && geometry.rings) || []).forEach((ring, k) => {
    if (!Array.isArray(ring) || ring.length < 4) return;
    let area2 = 0;
    for (let j = 0; j + 1 < ring.length; j++) area2 += ring[j][0] * ring[j + 1][1] - ring[j + 1][0] * ring[j][1];
    if (area2 >= 0) return;
    out.push({ ring: k, polygon: ring.map(([x, y]) => ({ latitude: y, longitude: x })) });
  });
  return out;
}

// The site address as a lexicon normalized_address, and the parcel's location (lexicon #238 moved township, range,
// section and block off the address into location; Fulton's sources give none of them, so they are null). The
// location holds the point of the parcel's address point when it has exactly one in the county.
// An address the shared rules cannot repair (reason code counted as address_repair_reason_<code>): decision of 18 Dec,
// option A, as far as the live schema allows it. property_to_normalized_address requires a street name on every
// address, and a street number unless the property is a LandParcel. So a LandParcel whose street is known without its
// number ("0 SAMPLE RD") gets its address with street_number null (counted as address_partial); every other such parcel
// gets no address and no property_has_address link (counted as address_not_written_<code>). Nothing is invented.
function siteAddress(seedAddr, seedRequest, caps, stats, { pid, propertyType }) {
  const pts = (caps['gis-address-points'] && caps['gis-address-points'].records) || [];
  const boundary = caps['gis-county-boundary'] || {};
  const inside = boundary.point_in_county || {};
  const countyRec = (boundary.records || [])[0] || {};
  const countyName = str(countyRec.NAME) ? str(countyRec.NAME).replace(/ County$/i, '') : null;
  const active = pts.filter((p) => str(p.Status) === 'Active' && inside[String(p.OBJECTID)] === true);
  const one = (f) => { const v = [...new Set(active.map(f).filter(Boolean))]; return v.length === 1 ? v[0] : null; };
  const cityOf = (p) => str(p.PrefCity) && str(p.PrefCity).toUpperCase();
  const zipOf = (p) => (/^\d{5}$/.test(str(p.Zip) || '') ? str(p.Zip) : null);
  const city = one(cityOf);
  const zip = one(zipOf);
  const muni = one((p) => str(p.City));
  // mapped work: the address points a value was read from (every active point holding it: one() takes it only when they
  // all agree)
  const pointsOf = (f, key) => active.filter((p) => f(p)).map((p) => ['gis-address-points', ['records', pts.indexOf(p), key]]);
  const location = { source_http_request: seedRequest, township: null, range: null, section: null, block: null };
  const locationFrom = {};
  if (active.length === 1 && Number.isFinite(active[0]._y) && Number.isFinite(active[0]._x)) {
    location.latitude = active[0]._y; location.longitude = active[0]._x;
    const i = pts.indexOf(active[0]);
    locationFrom.latitude = [['gis-address-points', ['records', i, '_y']]]; locationFrom.longitude = [['gis-address-points', ['records', i, '_x']]];
  }
  // an empty Tax_Parcels address: the Seed carries the parcel ID as its text (seedFor), which is no address text
  const text = seedAddr.unnormalized_address === pid ? null : seedAddr.unnormalized_address;
  // the county's own split of the address when it is that text (countyStreetParts), else the text split by the rules
  let county = countyStreetParts(caps['gis-parcels'], text);
  let { fields, reason } = county ? { fields: county.fields, reason: null } : streetParts(text, { city: null, state: seedAddr.state_code });
  bump(stats, county ? 'address_from_county_fields' : 'address_from_text');
  // a LandParcel with house number 0 whose street the text alone does not give ("0 OLD JONESBORO RD CA"): the street as
  // the county splits it, with street_number null (option A, 18 Dec, as Mecklenburg and Harris)
  if (reason && !partialAllowed(fields, propertyType) && propertyType === 'LandParcel') {
    const land = countyStreetParts(caps['gis-parcels'], text, { landStreetOnly: true });
    if (land && land.streetOnly) { county = land; fields = land.fields; bump(stats, 'address_land_street_only_from_county_fields'); }
  }
  if (reason) {
    bump(stats, `address_repair_reason_${reason}`);
    if (!partialAllowed(fields, propertyType)) { bump(stats, `address_not_written_${reason}`); return { address: null, location, locationFrom }; }
    bump(stats, 'address_partial');
  } else bump(stats, 'address_repaired');
  const f = { ...ADDRESS_NULLS, ...fields };
  const from = county ? { ...county.from } : {};
  const tryAdd = (k, v, refs = null) => { if (!f[k] && v) { const cand = { ...f, [k]: v }; if (!schemaProblem(cand)) { f[k] = v; if (refs) from[k] = refs(); } } };
  tryAdd('city_name', city, () => pointsOf(cityOf, 'PrefCity'));
  tryAdd('state_code', seedAddr.state_code);
  tryAdd('postal_code', zip, () => pointsOf(zipOf, 'Zip'));
  const a = { source_http_request: seedRequest, ...f, country_code: seedAddr.country_code || 'US' };
  if (countyName) { a.county_name = countyName; from.county_name = [['gis-county-boundary', ['records', 0, 'NAME']]]; }
  if (muni) { a.municipality_name = muni; from.municipality_name = pointsOf((p) => str(p.City), 'City'); }
  return { address: a, from, location, locationFrom };
}

// Every field normalized_address requires, null until known.
const ADDRESS_NULLS = nulls(['street_number', 'street_pre_directional_text', 'street_name', 'street_suffix_type',
  'street_post_directional_text', 'unit_identifier', 'city_name', 'state_code', 'postal_code', 'plus_four_postal_code',
  'route_number']);
// The street parts of an address text: parseAddress's fields when it parses ({ fields, reason: null }); otherwise
// { fields, reason } with the parts still known. A street with no house number ("0 SAMPLE RD", or no number at all) is
// split by the same rules after a stand-in number that is dropped again, so street_number stays null. Any other
// reason keeps no street part.
export function streetParts(text, hint) {
  const p = parseAddress(text, hint);
  if (p.status === 'parsed') return { fields: p.fields, reason: null };
  let fields = {};
  if (p.reason === 'NO_HOUSE_NUMBER') {
    const toks = String(text).trim().split(/\s+/);
    const street = /^0+$/.test(toks[0]) ? toks.slice(1) : /\d/.test(toks[0]) ? null : toks;
    const q = street && street.length ? parseAddress(`1 ${street.join(' ')}`, hint) : null;
    if (q && q.status === 'parsed') fields = { ...q.fields, street_number: null };
  }
  return { fields, reason: p.reason };
}
// The street parts from the county's own split of the site address: the Tax_Parcels row's AddrNumber, AddrPreDir,
// AddrStreet, AddrSuffix, AddrPosDir, AddrUntTyp and AddrUnit. Used only when the capture holds exactly one row and its
// parts, joined in that order, are the Seed's text, so they are the same address; otherwise null (the text is parsed).
// The split says where the street ends and the unit begins, which the text alone cannot when the unit has no
// designator ("3694 PEACHTREE RD NE B 3": unit "B 3"). The street (number to post-directional) is read by the shared
// rules (parseAddress) as they read it in the text, and the unit is AddrUnit. Only a street the rules cannot read
// ("1292 CAULEY CREEK OVERLOOK", "3060 PHARR COURT NORTH NW") is taken at the county's field boundaries: the rules
// normalize the number, directionals and suffix on the parts with a stand-in street name and must give back the same
// parts, and a suffix that is no lexicon suffix ("TRC") stays in the street name, as the rules keep it in a text they
// parse ("8960 HUNTCLIFF TRC"); a part they do not read as the county labels it (a directional field holding "TRCE")
// gives null. A unit holding a designator ("1 UNIT 101") gives null. Returns { fields, from } (from: the row's fields
// each value was read from) or null. Nothing is invented: every value is the row's.
// With { landStreetOnly: true } (a LandParcel only), a row whose AddrNumber is 0 ("0 OLD JONESBORO RD CA") gives its
// street with street_number null: the parts are read behind a stand-in house number "1" that is dropped again (the
// lexicon's property_has_address rule needs no street_number for a LandParcel). Returned with streetOnly: true.
// A unit the shared rules do not read as one unit value is taken as the county writes it in AddrUnit when it is one of
// two forms (writtenUnit): a slash pair ("52/22", "101/1", "LW1/150") or a pair around a spaced hyphen with a letter on
// one side ("70 - D", "A - 1"), the spaces dropped ("70-D"). A fraction ("1/2", a house-number fraction in USPS
// Publication 28), a range ("100 - 200") and a list ("A & B") stay unread.
export function writtenUnit(unit) {
  const u = unit ? unit.replace(/^#\s*/, '') : null;
  if (!u) return null;
  const slash = u.match(/^([A-Z0-9]{1,6})\/([A-Z0-9]{1,6})$/);
  if (slash) return /^\d+$/.test(slash[1]) && /^\d+$/.test(slash[2]) && Number(slash[1]) < Number(slash[2]) && slash[2].length === 1 ? null : u;
  const hy = u.match(/^([A-Z0-9]{1,6}) - ([A-Z0-9]{1,6})$/);
  if (hy && (/^[A-Z]+$/.test(hy[1]) || /^[A-Z]+$/.test(hy[2]))) return `${hy[1]}-${hy[2]}`;
  return null;
}
export const COUNTY_ADDRESS_FIELDS = ['AddrNumber', 'AddrPreDir', 'AddrStreet', 'AddrSuffix', 'AddrPosDir', 'AddrUntTyp', 'AddrUnit'];
const STAND_IN = 'STANDINNAME';
const up = (v) => (str(v) ? str(v).toUpperCase() : null);
export function countyStreetParts(parcelsCap, text, { landStreetOnly = false } = {}) {
  const rows = (parcelsCap && parcelsCap.records) || [];
  if (rows.length !== 1 || !str(text)) return null;
  const v = Object.fromEntries(COUNTY_ADDRESS_FIELDS.map((k) => [k, up(rows[0][k])]));
  if (!v.AddrNumber || !v.AddrStreet) return null;
  if (COUNTY_ADDRESS_FIELDS.map((k) => v[k]).filter(Boolean).join(' ') !== up(text)) return null;
  const streetOnly = landStreetOnly && /^0+$/.test(v.AddrNumber);
  if (streetOnly) v.AddrNumber = '1';
  // a street name of letters and digits only (no '.', apostrophe or '&' the text rules would rewrite or reject)
  if (!/^[A-Z0-9]+(?:[ -][A-Z0-9]+)*$/.test(v.AddrStreet)) return null;
  // a unit written in a form the rules do not read (writtenUnit) is parsed as a stand-in unit and written as the county has it
  const written = writtenUnit(v.AddrUnit);
  const unit = written ? 'Z1' : v.AddrUnit;
  // a unit holding a designator ("1 UNIT 101", "# 5") is not one unit value the rules give: the text decides
  if (unit && unit.replace(/^#/, '').split(' ').some((t) => { const q = parseAddress(`1 ${STAND_IN} ST ${t} 1`, {}); return q.status === 'parsed' && q.unitSource === 'designator'; })) return null;
  const withUnit = (s) => s + (unit ? ` UNIT ${unit}` : '');
  const done = (r) => {
    if (written) r.fields = { ...r.fields, unit_identifier: written };
    if (streetOnly) { r.fields = { ...r.fields, street_number: null }; delete r.from.street_number; r.streetOnly = true; }
    return r;
  };
  const parts = [v.AddrNumber, v.AddrPreDir, v.AddrStreet, v.AddrSuffix, v.AddrPosDir];
  const ref = (...ks) => ks.map((k) => ['gis-parcels', ['records', 0, k]]);
  const sameShape = (f, unitOk) => f.street_number === v.AddrNumber && unitOk(f.unit_identifier);
  const unitOk = (u) => (u ?? null) === (unit == null ? null : unit.replace(/^#/, ''));
  // 1. the street as the rules read it, the unit as the county splits it
  const p = parseAddress(withUnit(parts.filter(Boolean).join(' ')), {});
  if (p.status === 'parsed' && sameShape(p.fields, unitOk) && (unit == null || p.unitSource === 'designator')) {
    const from = { street_number: ref('AddrNumber'), street_name: ref('AddrPreDir', 'AddrStreet', 'AddrSuffix', 'AddrPosDir').filter(([, [, , k]]) => v[k]) };
    for (const k of ['street_pre_directional_text', 'street_suffix_type', 'street_post_directional_text']) if (p.fields[k]) from[k] = from.street_name;
    if (p.fields.unit_identifier) from.unit_identifier = ref('AddrUnit');
    return done({ fields: p.fields, from });
  }
  // 2. a street the rules cannot read: the county's field boundaries, normalized by the rules on a stand-in name
  const q = parseAddress(withUnit([v.AddrNumber, v.AddrPreDir, STAND_IN, v.AddrSuffix, v.AddrPosDir].filter(Boolean).join(' ')), {});
  if (q.status !== 'parsed') return null;
  const f = q.fields;
  const suffixInName = !!v.AddrSuffix && f.street_suffix_type == null;
  if (f.street_name !== (suffixInName ? `${STAND_IN} ${v.AddrSuffix}` : STAND_IN) || !sameShape(f, unitOk)
    || (!v.AddrSuffix && f.street_suffix_type != null)
    || (v.AddrPreDir == null) !== (f.street_pre_directional_text == null) || (v.AddrPosDir == null) !== (f.street_post_directional_text == null)) return null;
  const fields = { ...f, street_name: suffixInName ? `${v.AddrStreet} ${v.AddrSuffix}` : v.AddrStreet };
  if (schemaProblem(fields)) return null;
  const from = { street_number: ref('AddrNumber'), street_name: suffixInName ? ref('AddrStreet', 'AddrSuffix') : ref('AddrStreet') };
  if (f.street_pre_directional_text) from.street_pre_directional_text = ref('AddrPreDir');
  if (f.street_suffix_type) from.street_suffix_type = ref('AddrSuffix');
  if (f.street_post_directional_text) from.street_post_directional_text = ref('AddrPosDir');
  if (f.unit_identifier) from.unit_identifier = ref('AddrUnit');
  return done({ fields, from });
}
// What property_to_normalized_address accepts for an address the rules could not repair: a street name, and a street
// number unless the property is a LandParcel (and no unit is required of a LandParcel).
export const partialAllowed = (fields, propertyType) => propertyType === 'LandParcel' && !!fields.street_name;

// ===================================== source requests (lexicon #225) =====================================
// An entity's request is not one of its fields since lexicon #225: linkRequests() writes each distinct request once
// as source_http_request_<n> and links every entity to its request with <class>_has_source_http_request. The Seed's
// parcel is linked to the Seed's request, the input's source_http_request.json. The Seed's address (an
// unnormalized_address) is no class of the County group since lexicon #238, so it is not linked.
const REQUEST_CLASSES = new Set(['company', 'deed', 'geometry', 'layout', 'location', 'lot', 'normalized_address', 'parcel', 'person', 'property',
  'sales_history', 'structure', 'tax', 'utility']);
export function requestClassOf(name) {
  const base = name.replace(/(_\d+)+$/, '');
  // address_1: lexicon #238 replaced the address class with normalized_address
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
    const { source_http_request: req, more_source_http_requests: more = [], ...fields } = obj;
    out.push({ name, obj: fields });
    if (req) link(name, req);
    // an entity with fields from a second source is linked to that source's request as well
    for (const r of more) if (JSON.stringify(r) !== JSON.stringify(req)) link(name, r);
  }
  return { entities: [...out, ...requests], relationships: rels };
}

// ===================================== driver =====================================
export async function handler(ctx) {
  if (!ctx.input.parcel || !ctx.input.parcel.parcel_identifier) throw new Error('input has no parcel.json with a parcel_identifier');
  const pid = ctx.input.parcel && ctx.input.parcel.parcel_identifier;
  const listed = ((ctx.input.captures && ctx.input.captures.captures) || []).map((c) => c.name);
  const caps = {};
  for (const n of listed) caps[n] = JSON.parse(await ctx.readCapture(n));
  for (const [n, c] of Object.entries(caps)) if (c.parcel_identifier !== pid) throw new Error(`capture ${n} is for ${c.parcel_identifier}, not ${pid}`);
  const seedCap = caps['gis-parcels'];
  if (!seedCap || !seedCap.seed) throw new Error('gis-parcels capture has no seed');
  // the Seed's request: the input's source_http_request.json (the split writes the capture seed's request there)
  const seed = { ...seedCap.seed, request: ctx.input.source_http_request || seedCap.seed.request };
  const { entities, relationships, stats } = buildCounty(caps, seed, {}, ctx.map || null);
  // `elephant-cli transform` stages no Seed: the handler writes the parcel entity the group links (the input's parcel.json,
  // unchanged), so every parcel_identifier in the group is the input's.
  await ctx.writeJson('parcel', ctx.input.parcel);
  for (const e of entities) await ctx.writeJson(e.name, e.obj);
  for (const r of relationships) await ctx.writeRelationship(r);
  if (ctx.logger && ctx.logger.info) ctx.logger.info(JSON.stringify({ parcel: pid, stats }));
}
