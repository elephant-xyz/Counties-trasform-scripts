// Mecklenburg County, NC (mecklenburg-nc): per-parcel County handler for `elephant-cli package` (Transform's elephant
// engine), built from the raw county GIS / Assessor layers archived in Oracle prepare:
//   s3://elephant-oracle-prepare/prepare/nc/mecklenburg/
//     gis-parcels/bulk/<captureId>/         TaxParcel_camadata/FeatureServer/0 (one row per parcel and building)
//     cama/bulk/<captureId>/                CamaDataTables/FeatureServer/3 tb_allparceldata (one row per parcel)
//     gis-sales/bulk/<captureId>/           TaxParcelSales/FeatureServer/0 (one row per recorded transfer)
//     gis-master-address/bulk/<captureId>/  MasterAddressPoints/FeatureServer/0 (site address points)
//     taxbill/properties/<parcel>/<captureId>/  tax bill search pilot pages (24 parcels; carried, not mapped)
// mecklenburg/bulk/split.mjs writes one input zip per parcel: the Seed (parcel.json, address.json, built by seedFiles
// below, so the split and the handler always agree), captures.json and captures/<source>.json holding that parcel's
// verbatim rows of every layer (with the ArcGIS query page each row came from). No network, no filesystem.
//
// Rules: the published County group (Atlas PRs 122, 172, 181, 185) was converted by prismteam-ai/county-repair-job
// (archived, not read here); its field mappings were measured against 735 published parcels and are kept where the
// published data is consistent (see mecklenburg/bulk/README.md, "Differences from the published group").
// Then the Seed's unnormalized site address is split by the synced _shared/address-repair rules into a structured
// normalized_address address_1 linked from property_has_address (the Seed itself is never rewritten), and the property
// gets its location (property_has_location), both required by the County group since lexicon #238.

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

export const SOURCES = ['gis-parcels', 'cama', 'gis-sales', 'gis-master-address', 'taxbill', 'registered-seeds'];

// ===================================== helpers =====================================
export const str = (v) => (v == null ? null : String(v).replace(/\s+/g, ' ').trim() || null);
export const num = (v) => { const s = str(v); return s == null || !Number.isFinite(Number(s)) ? null : Number(s); };
const pos = (v) => { const n = num(v); return n != null && n > 0 ? n : null; };
const bump = (stats, key, n = 1) => { stats[key] = (stats[key] || 0) + n; };
const nulls = (keys) => Object.fromEntries(keys.map((k) => [k, null]));
const round = (x, d) => Math.round(x * 10 ** d) / 10 ** d;
const noZero = (s) => (s == null ? null : String(s).replace(/^0+(?=.)/, ''));

// Calendar date of an ArcGIS date (epoch ms). The county layers store a day as local midnight in America/New_York,
// i.e. 04:00Z (EDT) or 05:00Z (EST), under the server's own time zone rules (which include New York DST before 1967).
// Shifting by 4 h and reading the UTC date gives that day under either offset without restating DST history; a
// value from 00:00Z to 03:59Z (evening of the previous local day) gives the previous day, as local time does.
export function nyDate(ms) {
  const n = num(ms);
  if (n == null) return null;
  const d = new Date(n - 4 * 3600000);
  if (Number.isNaN(d.getTime())) return null;
  const y = d.getUTCFullYear();
  if (y < 1700 || y > 2100) return null;
  return `${y}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
}

// ===================================== captures =====================================
// captures/<source>.json: { parcel_identifier, source: { ..., pages: { <page>: { request, time, sha256 } } },
//   records: [{ page, attributes }] } (taxbill: records [{ file, request, html }]).
const recs = (caps, s) => (caps[s] && caps[s].records) || [];
export function requestOf(caps, s, page) {
  const p = caps[s] && caps[s].source && caps[s].source.pages && caps[s].source.pages[page];
  if (!p || !p.request) throw new Error(`${s}: no request recorded for page ${page}`);
  return p.request;
}

// gis-parcels rows: in objectid_1 order; a row repeated with every attribute equal except objectid_1 is the same
// record twice (not a second building) and is read once.
export function parcelRows(caps, stats = {}) {
  const seen = new Set(); const out = [];
  const rows = [...recs(caps, 'gis-parcels')].sort((x, y) => x.attributes.objectid_1 - y.attributes.objectid_1);
  for (const r of rows) {
    const { objectid_1, ...rest } = r.attributes;
    const key = JSON.stringify(Object.keys(rest).sort().map((k) => [k, rest[k]]));
    if (seen.has(key)) { bump(stats, 'gis_parcel_row_exact_duplicate'); continue; }
    seen.add(key); out.push(r);
  }
  return out;
}

// ===================================== Seed =====================================
// The Assessor's one row per parcel (cama tb_allparceldata) is the Seed's anchor: location_address (as written, e.g.
// "5812 FOXCREST DR MINT HILL NC"), locationcity (UNINC = no city), gis2/gis1 (latitude/longitude). Without a CAMA row
// (or with no location address there) the first parcel-layer row with an address gives the same fields
// (address, loccity, xcoord, ycoord). The Seed cites the query page that row came from: since lexicon #225 not as a
// field of parcel/address but as `request`, which the split writes as the input's source_http_request.json.
export function seedFiles(caps, pid) {
  const cama = recs(caps, 'cama')[0];
  let src = null;
  if (cama && str(cama.attributes.location_address)) {
    const a = cama.attributes;
    src = { s: 'cama', page: cama.page, text: str(a.location_address), city: str(a.locationcity), lat: num(a.gis2), lon: num(a.gis1), at: a, keys: ['location_address', 'locationcity'] };
  } else {
    const g = parcelRows(caps).find((r) => str(r.attributes.address)) || null;
    if (g) { const a = g.attributes; src = { s: 'gis-parcels', page: g.page, text: str(a.address), city: str(a.loccity), lat: num(a.xcoord), lon: num(a.ycoord), at: a, keys: ['address', 'loccity'] }; }
    else if (cama) { const a = cama.attributes; src = { s: 'cama', page: cama.page, text: null, city: str(a.locationcity), lat: num(a.gis2), lon: num(a.gis1), at: a, keys: [null, 'locationcity'] }; }
    else { const g0 = parcelRows(caps)[0]; if (!g0) throw new Error(`${pid}: no cama or gis-parcels row`); const a = g0.attributes; src = { s: 'gis-parcels', page: g0.page, text: null, city: str(a.loccity), lat: num(a.xcoord), lon: num(a.ycoord), at: a, keys: [null, 'loccity'] }; }
  }
  const req = requestOf(caps, src.s, src.page);
  const city = src.city && src.city !== 'UNINC' ? src.city : null;
  const address = {
    unnormalized_address: src.text,
    ...(city ? { city_name: city, municipality_name: city } : {}),
    state_code: 'NC', country_code: 'US',
    ...(src.lat != null && src.lat >= -90 && src.lat <= 90 && src.lon != null && src.lon >= -180 && src.lon <= 180 ? { latitude: src.lat, longitude: src.lon } : {}),
  };
  // from: the row and columns the site text and city were read from (recordMapped)
  return { parcel: { parcel_identifier: pid }, address, request: req, cityInText: src.city, from: { row: src.at, text: src.keys[0], city: src.keys[1] } };
}

// ===================================== property =====================================
// landuse_description -> property_usage_type (published values; descriptions the published group did not cover are
// mapped only where the description names the use).
export const USAGE = {
  'SINGLE FAMILY RESIDENTIAL': 'Residential', 'TOWN HOUSE  SFR': 'Residential', 'CONDOMINIUM': 'Residential',
  'SINGLE FAMILY RESIDENTIAL - ACREAGE': 'Residential', 'MULTI FAMILY': 'Residential', 'COMMERCIAL': 'Commercial',
  'SINGLE FAMILY RESIDENTIAL - COMMON': 'ResidentialCommonElementsAreas', 'INDUSTRIAL': 'Industrial',
  'SINGLE FAMILY RESIDENTIAL - WATERFRONT': 'Residential', 'SINGLE FAMILY RESIDENTIAL - GOLF': 'Residential',
  'MULTI FAMILY TOWNHOUSE': 'Residential', 'MULTI FAMILY DUPLEX/TRIPLEX': 'Residential', 'OFFICE CONDOMINIUM': 'OfficeBuilding',
  'TOWN HOUSE COMMON AREA': 'ResidentialCommonElementsAreas', 'OFFICE': 'OfficeBuilding', 'MOBILE HOME SUBDIVISION': 'Residential',
  'CONDOMINIUM WATER FRONTAGE': 'Residential', 'CHURCH': 'Church', 'COS NO AV10': 'GovernmentProperty',
  'OTHER COUNTY PROPERTY': 'GovernmentProperty', 'MULTI FAMILTY AFFORDABLE HOUSING': 'Residential', 'WAREHOUSE CONDOMINIUM': 'Warehouse',
  'CONDOMINIUM HIGH RISE': 'Residential', 'MINI WAREHOUSE': 'Warehouse', 'RURAL HOMESITE': 'Residential',
  'OTHER MUNICIPAL': 'GovernmentProperty', 'SCHOOL - PUBLIC': 'PublicSchool', 'SCHOOL,COLLEGE, PRIVATE': 'PrivateSchool',
  'PVT Owned RR with Rail ROW': 'Railroad', 'AIRPORT': 'TransportationTerminal', 'REC AREA': 'Recreational',
  'COMMERCIAL CONDOMINIUM': 'Commercial', 'RESTAURANT': 'Restaurant', 'UTILITY (GAS, ELECTRIC, TELEPHONE, TELEGRAPH, RAIL': 'Utility',
  'MUNICIPAL AIRPORT': 'TransportationTerminal', 'GREENWAY TRAIL': 'Recreational', 'FAST FOOD': 'Restaurant',
  'TOWNHOUSE AFFORDABLE HOUSING': 'Residential', 'MEDICAL CONDOMINIUM': 'MedicalOffice', 'AUTO SALES AND SERVICE': 'AutoSalesRepair',
  'CONDOMINIUM COMMON AREA': 'ResidentialCommonElementsAreas', 'HOTEL/MOTEL < 7 FLOORS': 'Hotel', 'RESIDENTIAL AFFORDABLE HOUSING': 'Residential',
  '100 YEAR FLOOD PLAIN - AC': 'Conservation', 'NURSING HOME': 'HomesForAged', 'AGRICULTURAL - COMMERCIAL PRODUCTION': 'Agricultural',
  'DAY CARE CENTER': 'Commercial', 'HOME FOR THE AGED': 'HomesForAged', 'MEDICAL OFFICE': 'MedicalOffice',
  'CONVENIENCE STORE': 'ServiceStation', 'USE VALUE HOMESITE': 'Residential', 'SHOPPING CENTER - STRIP': 'ShoppingCenterCommunity',
  'FOREST - COMMERCIAL PRODUCTION': 'TimberLand', 'SUBMERGED LAND, RIVERS AND LAKES': 'RiversLakes', 'SINGLE FAMILY RESIDENTIAL - RIVER': 'Residential',
  'GOLF COURSE CLASS 1 - CHAMPIONSHIP': 'GolfCourse', 'SINGLE FAMILY RESIDENTIAL - WATER VIEW': 'Residential', 'MULTI FAMILY HIGH RISE': 'Residential',
  'FUNERAL (MORTUARY, CEMETERY, CREMATORIUM, MAUS)': 'MortuaryCemetery', 'PARKING': 'Commercial', 'MULTI FAMILY GARDEN': 'Residential',
  'STATE PROP': 'GovernmentProperty', 'BANK': 'FinancialInstitution', 'COLLEGE - PUBLIC': 'PublicSchool',
  'COMMERCIAL COMMON AREA': 'ResidentialCommonElementsAreas', 'HOSPITALS - PUBLIC': 'PublicHospital', 'CLUB, LODGES, UNION HALL, SWIM CLUB': 'ClubsLodges',
  'WATER RETENTION POND': 'RiversLakes', 'OFFICE HIGH RISE - > 6 STORIES': 'OfficeBuilding', 'MOBILE HOME PARK': 'MobileHomePark',
  'CONDO AFFORDABLE HOUSING': 'Residential', 'CELL TOWER': 'TelecommunicationsFacility', 'SINGLE FAMILY RESIDENTIAL MINI FARM/ESTATE': 'Residential',
  'TOWN HOUSE  GOLF COURSE FRONTAGE': 'Residential', 'TOWN HOUSE  WATER ACCESS': 'Residential', 'GOLF COURSE CLASS 2 - PRIVATE CLUB': 'GolfCourse',
  'TOWN HOUSE  WATER FRONTAGE': 'Residential', 'TRUCK TERMINAL': 'Warehouse', 'MINING': 'MineralProcessing', 'FIRE DEPARTMENT': 'GovernmentProperty',
  'LIGHT MANUFACTURING': 'LightManufacturing', 'UTILITY/P': 'Utility', 'PETROLEUM AND GAS': 'MineralProcessing', 'WELL LOT': 'Utility',
  'BILL BOARD': 'Commercial', 'BUFFER STRIP': 'Conservation', 'HEAVY MANUFACTURING': 'HeavyManufacturing', 'WAREHOUSING': 'Warehouse',
  'GOLF COURSE CLASS 3 - SEMI-PRIVATE & MUNICIPAL': 'GolfCourse', 'WATER PLANT': 'Utility', 'INDUSTRIAL PARK': 'Industrial',
  'HOTEL/MOTEL > 6 FLOORS': 'Hotel', 'UNSUITABLE FOR SEPTIC': 'Residential', 'MOBILE HOME HS': 'Residential',
  'COMMERCIAL CONDOMINIUM COMMON AREA': 'ResidentialCommonElementsAreas', 'GOLF COURSE CLASS 4 - MINIMUM QUALITY': 'GolfCourse',
  'OFFICE CONDOMINIUM COMMON AREA': 'ResidentialCommonElementsAreas', 'R101': 'Residential', 'INDUSTRIAL COMMON AREA': 'ResidentialCommonElementsAreas',
  'CAR WASH': 'AutoSalesRepair', 'WOODLAND - EXCESS ON AG PCL': 'TimberLand', 'STADIUM / ARENA': 'Entertainment',
  'MULTI FAMILY COMMON AREA': 'ResidentialCommonElementsAreas', 'SERVICE GARAGE': 'AutoSalesRepair', 'HOSPITAL, PRIVATE': 'PrivateHospital',
  'UTILITY EASEMENT': 'Utility', 'MARINA LAND': 'Recreational', 'SHOPPING CENTER - MALL': 'ShoppingCenterRegional', 'OTHER FEDERAL': 'GovernmentProperty',
  'SUPERMARKET': 'Supermarket', 'HABITAT FOR HUMANITY': 'Residential', 'DEPARTMENT STORE': 'DepartmentStore', 'LUMBER YARD': 'LumberYard',
  'WAREHOUSE CONDOMINIUM COMMON AREA': 'ResidentialCommonElementsAreas', 'CONSERVATION - FORESTRY COMM': 'TimberLand', 'ISLAND': 'RiversLakes',
  'HORTICULTURAL - COMMERCIAL PRODUCTION': 'Ornamentals', 'MUNICIPAL EDUCATION': 'PublicSchool', 'COMMERCIAL SERVICE(LAUNDRY,TV,RADIO,ETC)': 'Commercial',
  'PATIO HOME - WATERFRONT': 'Residential', 'SERVICE STATION': 'ServiceStation', 'CONVIENCE/FAST FOOD STORE': 'ServiceStation',
  'COMMERCIAL WATER FRONTAGE': 'Commercial', 'CONSERVATION - AGRICULTURAL COMM': 'Agricultural', 'NEW PARCEL': 'TransitionalProperty',
  'COUNTRY CLUB': 'GolfCourse', 'MINIATURE GOLF COURSES/DRIVING RANGE': 'Entertainment', 'WETLAND': 'Conservation', 'PATIO HOME': 'Residential',
  'MULTI FAMILY WATER ACCESS': 'Residential', 'CONSERVATION - WOODLAND EXCESS AC': 'TimberLand', 'JAIL': 'GovernmentProperty',
  'MUNICIPAL HOUSING AUTHORITY': 'GovernmentProperty', 'FURNITURE STORE': 'RetailStore', 'PACKING PLANT': 'PackingPlant',
  'MEDICAL CONDOMINIUM COMMON AREA': 'ResidentialCommonElementsAreas', 'YACHT CLUB': 'ClubsLodges', 'CONSERVATION - WILDLIFE': 'Conservation',
  'THEATRE': 'Theater', 'CONSERVATION - HORTICULTURAL COMM': 'Ornamentals', 'BOWLING ALLEY, SKATING RINK': 'Entertainment',
  'PATIO HOME - COMMON': 'ResidentialCommonElementsAreas', 'SINGLE FAMILY RESIDENTIAL GATED COMMUNITY': 'Residential', 'ENVIRONMENTAL HAZARD': null,
  'WASTELAND, SLIVERS, GULLIES, ROCK OUTCROP': null, 'RIGHT OF WAY': null, 'ROADWAY CORRIDOR': null, 'AIR RIGHTS PARCEL': null,
  'NO LAND INTEREST': null, 'INSTITUTIONAL': null, 'LEASEHOLD INTEREST': null, 'LESS MINERAL RIGHTS (TAXED ELSEWHERE)': null,
  'LABORATORY / RESEARCH': null, 'RECYCLING': null, 'DISPOSAL': null, 'RETREATS': null, 'COMMERCIAL LANDFIL': null,
  'BREWERY, BOTTLER, CANNERY, WINERY': null, 'LOUNGE, NIGHT CLUB, BAR': null, 'FLUM/SWIM FLOODWAY (NO BUILD ZONE)': 'Conservation',
};

const USAGE_N = new Map(Object.entries(USAGE).map(([k, v]) => [str(k), v]));

const SFR_BT = new Set(['SINGLE FAMILY RESIDENTIAL', 'PATIO HOME', 'SINGLE FAMILY HISTORICAL PROPERTY', 'SINGLE FAMILY RES TINY HOME']);
const CONDO_BT = /^RESIDENTIAL CONDO/;
const APT_BT = /^(APARTMENT-(GARDEN|HIRISE)|MID RISE APARTMENT)/;
const PLEX = { 2: ['Duplex', 'Duplex'], 3: ['3Units', 'Triplex'], 4: ['4Units', 'Quadplex'] };

/** structure_form of one building row (bldgtype, resunits). */
export function structureForm(bt, units) {
  if (!bt) return null;
  if (SFR_BT.has(bt)) return 'SingleFamilyDetached';
  if (bt === 'TOWNHOUSE' || bt === 'APARTMENT-TOWNHOUSE') return 'TownhouseRowhouse';
  if (APT_BT.test(bt)) return 'MultiFamily5Plus';
  if (CONDO_BT.test(bt)) return 'ApartmentUnit';
  if (bt === 'MANUFACTURED HOME-DOUBLEWIDE') return 'ManufacturedHousingMultiWide';
  if (bt === 'MANUFACTURED HOME-SINGLEWIDE') return 'ManufacturedHousingSingleWide';
  if (bt === 'SINGLE FAMILY MODULAR') return 'Modular';
  if (bt === 'DUPLEX-TRIPLEX-QUADRAPLEX') return PLEX[units] ? PLEX[units][1] : null;
  return null;
}

/**
 * property_type from the land use description and the primary building. Common areas (land use "... COMMON AREA",
 * "... - COMMON") and right of way / wasteland are land parcels: lexicon #238 deprecated the property_type values
 * ResidentialCommonElementsAreas and VacantLand (current: LandParcel / Building / Unit / ManufacturedHome), and its
 * property_has_address rule lets only a LandParcel carry a street with no house number. Nothing is lost: vacancy stays
 * in build_status and the common-area use in property_usage_type (ResidentialCommonElementsAreas).
 */
export function propertyType(desc, bt, units) {
  const d = desc || '';
  const byBuilding = (fallback) => {
    if (bt === 'SINGLE FAMILY MODULAR') return 'Modular';
    if (bt === 'MANUFACTURED HOME-DOUBLEWIDE') return 'ManufacturedHousingMultiWide';
    if (bt === 'MANUFACTURED HOME-SINGLEWIDE') return 'ManufacturedHousingSingleWide';
    if (bt === 'DUPLEX-TRIPLEX-QUADRAPLEX') return PLEX[units] ? PLEX[units][0] : 'MultipleFamily';
    if (bt === 'TOWNHOUSE') return 'Townhouse';
    return fallback;
  };
  if (/COMMON AREA$|- COMMON$/.test(d)) return 'LandParcel';
  if (/^(RIGHT OF WAY|WASTELAND)/.test(d)) return 'LandParcel';
  if (/^(CONDOMINIUM|CONDO AFFORDABLE)/.test(d)) return 'Condominium';
  if (/^TOWN ?HOUSE/.test(d)) return 'Townhouse';
  if (/^MOBILE HOME (HS|SUBDIVISION)/.test(d)) return byBuilding('MobileHome');
  if (/^(SINGLE FAMILY|PATIO HOME|RURAL HOMESITE|USE VALUE HOMESITE|RESIDENTIAL AFFORDABLE|HABITAT FOR HUMANITY|R101|UNSUITABLE FOR SEPTIC)/.test(d)) return byBuilding('SingleFamily');
  if (/^MULTI FAMIL/.test(d)) {
    if (bt && (APT_BT.test(bt) || bt === 'APARTMENT-TOWNHOUSE')) return 'Apartment';
    if (bt === 'DUPLEX-TRIPLEX-QUADRAPLEX') return PLEX[units] ? PLEX[units][0] : 'MultipleFamily';
    if (bt === 'TOWNHOUSE') return 'Townhouse';
    return 'MultipleFamily';
  }
  if (!d) {
    if (bt && SFR_BT.has(bt)) return 'SingleFamily';
    if (bt && CONDO_BT.test(bt)) return 'Condominium';
    if (bt && APT_BT.test(bt)) return 'Apartment';
    return byBuilding('LandParcel');
  }
  if (d === 'NEW PARCEL') return byBuilding('LandParcel');
  return 'LandParcel';
}

// One dwelling per building: per-room layouts are written only for these (an apartment or commercial building's
// bedroom / bath counts are building totals or plumbing fixtures, not rooms of one home).
export function isDwelling(bt, units) {
  if (!bt) return false;
  if (!(SFR_BT.has(bt) || bt === 'TOWNHOUSE' || CONDO_BT.test(bt) || /^MANUFACTURED HOME-/.test(bt) || bt === 'SINGLE FAMILY MODULAR')) return false;
  return units == null || units <= 1;
}

// ===================================== structure / utility =====================================
const STRUCTURE_REQ = ['architectural_style_type', 'attachment_type', 'exterior_wall_material_primary', 'exterior_wall_material_secondary', 'exterior_wall_condition', 'exterior_wall_insulation_type', 'flooring_material_primary', 'flooring_material_secondary', 'subfloor_material', 'flooring_condition', 'interior_wall_structure_material', 'interior_wall_surface_material_primary', 'interior_wall_surface_material_secondary', 'interior_wall_finish_primary', 'interior_wall_finish_secondary', 'interior_wall_condition', 'roof_covering_material', 'roof_underlayment_type', 'roof_structure_material', 'roof_design_type', 'roof_condition', 'roof_age_years', 'gutters_material', 'gutters_condition', 'roof_material_type', 'foundation_type', 'foundation_material', 'foundation_waterproofing', 'foundation_condition', 'ceiling_structure_material', 'ceiling_surface_material', 'ceiling_insulation_type', 'ceiling_height_average', 'ceiling_condition', 'exterior_door_material', 'interior_door_material', 'window_frame_material', 'window_glazing_type', 'window_operation_type', 'window_screen_material', 'primary_framing_material', 'secondary_framing_material', 'structural_damage_indicators'];
const UTILITY_REQ = ['cooling_system_type', 'heating_system_type', 'public_utility_type', 'sewer_type', 'water_source_type', 'plumbing_system_type', 'plumbing_system_type_other_description', 'electrical_panel_capacity', 'electrical_wiring_type', 'hvac_condensing_unit_present', 'electrical_wiring_type_other_description', 'solar_panel_type', 'solar_panel_type_other_description', 'smart_home_features', 'smart_home_features_other_description', 'hvac_unit_condition', 'hvac_unit_issues'];
const LAYOUT_REQ = ['flooring_material_type', 'size_square_feet', 'has_windows', 'window_design_type', 'window_material_type', 'window_treatment_type', 'furnished', 'paint_condition', 'flooring_wear', 'clutter_level', 'visible_damage', 'countertop_material', 'cabinet_style', 'fixture_finish_quality', 'design_style', 'natural_light_quality', 'decor_elements', 'pool_type', 'pool_equipment', 'spa_type', 'safety_features', 'view_type', 'lighting_features', 'condition_issues', 'pool_condition', 'pool_surface_type', 'pool_water_quality'];
const LOT_REQ = ['lot_length_feet', 'lot_width_feet', 'landscaping_features', 'view', 'fencing_type', 'fence_height', 'fence_length', 'driveway_material', 'driveway_condition', 'lot_condition_issues'];

export const EXTWALL = {
  'FACE BRICK': 'Brick', 'JUMBO/COMMON BRICK': 'Brick', 'ALUMINUM, VINYL': 'Vinyl Siding', 'CEDAR, REDWOOD': 'Wood Siding',
  'WOOD ON SHEATHING': 'Wood Siding', 'BOARD&BATTEN': 'Wood Siding', 'WOOD SHINGLE': 'Wood Siding', 'PRECAST PANEL': 'Precast Concrete',
  'STUCCO, HARDCOAT': 'Stucco', 'STUCCO, SYNTHETIC': 'EIFS', 'LOG': 'Log', 'CORROGATED METAL, LIGHT': 'Metal Siding',
  'CORROGATED METAL, HEAVY': 'Metal Siding', 'PREFINISHED METAL': 'Metal Siding', 'MODULAR METAL': 'Metal Siding',
  'CEMENT BRICK /SPLIT-FACE BLOCK': 'Concrete Block', 'CONCRETE BLOCK': 'Concrete Block', 'GLASS/THERMAL': 'Curtain Wall',
  'IMITATION STONE': 'Manufactured Stone', 'STONE': 'Natural Stone',
};
export const FOUNDATION = { 'CRAWL SPACE': 'Crawl Space', 'SLAB-RESIDENTIAL': 'Slab on Grade', 'SLAB-COMMMERCIAL': 'Slab on Grade', 'SLAB-HEAVY': 'Slab on Grade', 'PIER NO FOUNDATION WALL': 'Pier and Beam' };
export const INTERWALL = { 'DRYWALL / SHEETROCK': 'Drywall', 'PLYWOOD PANEL': 'Wood Paneling', 'PLASTERED': 'Plaster' };
export const ROOF = {
  'ARCHITECTURAL SHINGLE': 'Architectural Asphalt Shingle', 'ASPHALT OR COMPOSITION SHINGLE': '3-Tab Asphalt Shingle', 'RUBBER MEMBRANE': 'EPDM Membrane',
  'BUILT UP TAR AND GRAVEL': 'Built-Up Roof', 'METAL STANDING SEAM': 'Metal Standing Seam', 'CORRUGATED SHEET METAL': 'Metal Corrugated',
  SLATE: 'Natural Slate', 'CEDAR/WOOD SHAKE': 'Wood Shake',
};
export const FRAME = { 'WOOD FRAME': 'Wood Frame', MASONRY: 'Masonry', 'RNFRD CONC': 'Poured Concrete', STEEL: 'Steel Frame', 'FRPRF STEEL': 'Steel Frame' };
export const STORIES = { '1 STORY': 1, '1.5 STORY': 1.5, '2.0 STORY': 2, '2.5 STORY': 2.5, '3.0 STORY': 3, 'RANCH W/BSMT': 1 };
const ATTACHMENT = (bt) => (bt && (SFR_BT.has(bt) || bt === 'SINGLE FAMILY MODULAR') ? 'Detached' : bt === 'TOWNHOUSE' || bt === 'DUPLEX-TRIPLEX-QUADRAPLEX' ? 'Attached' : null);

export function heating(heat, fuel) {
  const h = str(heat), f = str(fuel);
  if (h === 'FORCED AIR - DUCTED' || h === 'FORCED AIR - NOT DUCTED') return f === 'GAS' ? 'GasFurnace' : f === 'ELECTRIC' ? 'ElectricFurnace' : 'Central';
  if (h === 'HEAT PUMP') return 'HeatPump';
  if (h === 'BASEBOARD HEAT') return 'Baseboard';
  if (h === 'CENTRAL') return 'Central';
  if (h && /^RADIANT/.test(h)) return 'Radiant';
  return null;
}

/** A parcel-layer row that describes a building (a vacant parcel's row has no building type, year or area). */
export const hasBuilding = (a) => !!(str(a.bldgtype) || pos(a.yearbuilt) || pos(a.finarea) || pos(a.totalarea));

function structureOf(a, base, single) {
  const bt = str(a.bldgtype);
  return {
    ...base, ...nulls(STRUCTURE_REQ),
    attachment_type: ATTACHMENT(bt),
    exterior_wall_material_primary: EXTWALL[str(a.extwall)] ?? null,
    foundation_type: FOUNDATION[str(a.foundation)] ?? null,
    interior_wall_surface_material_primary: INTERWALL[str(a.interwall)] ?? null,
    roof_covering_material: ROOF[str(a.roofcover)] ?? null,
    primary_framing_material: FRAME[str(a.frame)] ?? null,
    number_of_stories: STORIES[str(a.storyheight)] ?? null,
    ...(single ? { number_of_buildings: 1 } : {}),
  };
}
function utilityOf(a, base) {
  const hs = heating(a.heat, a.heatfuel);
  const fuel = str(a.heatfuel) === 'ELECTRIC' ? 'Electric' : null;
  if (!hs && !fuel) return null;
  return { ...base, ...nulls(UTILITY_REQ), heating_system_type: hs, ...(fuel ? { heating_fuel_type: fuel } : {}) };
}
// A dwelling's room counts above this are not rooms of one home (e.g. 334 bedrooms in a 2,202 sq ft house): no rooms
// are written from them (the counts stay in the capture).
export const MAX_ROOMS = 20;
export const plausibleRooms = (a) => [a.bedrooms, a.fullbath, a.halfbath, a.threequabath].every((v) => !(pos(v) > MAX_ROOMS));
// [{ obj, key }]: each room, and the building row's count (key) it was read from
function roomLayouts(a, base, prefix) {
  const out = [];
  const add = (type, key) => { for (let i = 1; i <= (pos(a[key]) || 0); i++) out.push({ obj: { ...base, ...nulls(LAYOUT_REQ), space_type: type, space_type_index: `${prefix}${i}`, is_exterior: false, is_finished: true }, key }); };
  add('Bedroom', 'bedrooms');
  add('Full Bathroom', 'fullbath');
  add('Three-Quarter Bathroom', 'threequabath');
  add('Half Bathroom / Powder Room', 'halfbath');
  return out;
}
// where each filled field of structureOf / utilityOf was read: [object, key] pairs of the building row
const structureFrom = (a) => ({ attachment_type: [[a, 'bldgtype']], exterior_wall_material_primary: [[a, 'extwall']], foundation_type: [[a, 'foundation']],
  interior_wall_surface_material_primary: [[a, 'interwall']], roof_covering_material: [[a, 'roofcover']], primary_framing_material: [[a, 'frame']],
  number_of_stories: [[a, 'storyheight']] });
const utilityFrom = (a) => ({ heating_system_type: [[a, 'heat'], [a, 'heatfuel']], heating_fuel_type: [[a, 'heatfuel']] });

// ===================================== owners and sales =====================================
const COMPANY = /\b(LLC|L ?L ?C|INC|INCORPORATED|CORP|CORPORATION|CO|COMPANY|LP|LLP|LTD|PLLC|TRUST|TRUSTS|TRUSTEE|TRUSTEES|BANK|ASSOC|ASSOCIATES|ASSOCIATION|ASSN|CHURCH|MINISTRIES|MINISTRY|CITY|COUNTY|STATE|UNIVERSITY|COLLEGE|SCHOOL|SCHOOLS|PARTNERS|PARTNERSHIP|PROPERTIES|PROPERTY|HOLDINGS|HOLDING|INVESTMENTS|INVESTMENT|INVESTORS|GROUP|FUND|FOUNDATION|HOA|HOMEOWNERS|AUTHORITY|DEPT|DEPARTMENT|ESTATE|ESTATES|CENTER|SOCIETY|CLUB|ENTERPRISES|VENTURES|DEVELOPMENT|DEVELOPERS|REALTY|MANAGEMENT|RESIDENTIAL|USA|AMERICA|FEDERAL|NATIONAL|HOUSING|COMMISSION|BOARD|LEAGUE|CONDOMINIUM|CONDOMINIUMS|COMMUNITY|INTERNATIONAL|SERVICES|SOLUTIONS|HOMES|BUILDERS|CONSTRUCTION|CAPITAL|EQUITY|LENDING|MORTGAGE|FINANCIAL|ACQUISITIONS|RAILROAD|RAILWAY|SYNAGOGUE|MOSQUE|BAPTIST|METHODIST|PRESBYTERIAN|LUTHERAN|EPISCOPAL|CATHOLIC|DIOCESE|VFW|HOSPITAL|DISTRICT|INSTITUTE|ACADEMY|LIMITED|REIT|BORROWER|ISSUER|LANDLORD|TENANT|RENTAL|RENTALS|APARTMENTS|APARTMENT)\b|&|\d/;
const CARE_OF = /^(C\/O|C O|ATTN|ATTENTION|%)\b/;
const SUFFIX = { JR: 'Jr.', 'JR.': 'Jr.', SR: 'Sr.', 'SR.': 'Sr.', II: 'II', III: 'III', IV: 'IV', MD: 'MD', DDS: 'DDS', PHD: 'PhD', ESQ: 'Esq.' };
const NAME_RE = /^[A-Z][a-z]*([ \-',.][A-Za-z][a-z]*)*$/;
const MIDDLE_RE = /^[A-Z][a-zA-Z\s\-',.]*$/;
const tc = (s) => s.toLowerCase().replace(/(^|[ \-'])([a-z])/g, (m, p, c) => p + c.toUpperCase());

/** person from last name and "FIRST MIDDLE [SUFFIX]" text; null when the text is not a person name the lexicon accepts. */
export function personName(last, rest) {
  const L = str(last), R = str(rest);
  if (!L || !R) return null;
  let toks = R.split(' ');
  let suffix = null;
  if (toks.length > 1 && SUFFIX[toks[toks.length - 1]]) suffix = SUFFIX[toks.pop()];
  let lastTok = L;
  const lt = L.split(' ');
  if (!suffix && lt.length > 1 && SUFFIX[lt[lt.length - 1]]) { suffix = SUFFIX[lt.pop()]; lastTok = lt.join(' '); }
  const first = tc(toks[0]), middle = toks.length > 1 ? tc(toks.slice(1).join(' ')) : null, lastName = tc(lastTok);
  if (!NAME_RE.test(first) || !NAME_RE.test(lastName) || (middle && !MIDDLE_RE.test(middle))) return null;
  return { kind: 'person', first_name: first, last_name: lastName, middle_name: middle, suffix_name: suffix };
}

/** An owner line of the Assessor (last name field, first name field): company, person, care-of line or unreadable. */
export function ownerOf(last, first) {
  const L = str(last), F = str(first);
  if (!L && !F) return null;
  const whole = [L, F].filter(Boolean).join(' ');
  if (CARE_OF.test(whole)) return { kind: 'care_of' };
  if (!F || !L || COMPANY.test(whole)) return { kind: 'company', name: whole };
  return personName(L, F) || { kind: 'unparsed' };
}

/** TaxParcelSales grantee text ("LAST FIRST MIDDLE" or "LAST,FIRST MIDDLE"): company, person or unreadable. */
export function granteeOf(v) {
  const s = str(v);
  if (!s) return null;
  if (CARE_OF.test(s)) return { kind: 'care_of' };
  if (COMPANY.test(s)) return { kind: 'company', name: s };
  const c = s.match(/^([^,]+?)\s*,\s*(.+)$/);
  const [l, f] = c ? [c[1], c[2]] : [s.split(' ')[0], s.split(' ').slice(1).join(' ')];
  if (!f) return { kind: 'unparsed' };
  return personName(l, f) || { kind: 'unparsed' };
}

export function legalRef(v) {
  const m = str(v) && str(v).match(/^([0-9A-Z]+)\s*-\s*([0-9A-Z]+)$/);
  return m ? { book: m[1], page: m[2] } : null;
}
// TaxParcelSales deeddescription / Assessor typeofdeed -> deed_type (only where the text names a lexicon deed type).
export const DEED_DESC = { 'WARRANTY DEED': 'Warranty Deed', 'SPECIAL WARRANTY DEED': 'Special Warranty Deed', 'QUIT CLAIM': 'Quitclaim Deed', 'TRUSTEES DEED': "Trustee's Deed", 'CORRECTION DEED': 'Correction Deed', 'SHERIFFS DEED': "Sheriff's Deed", 'RIGHT OF WAY': 'Right of Way Deed' };
export const DEED_CODE = { WD: 'Warranty Deed', SW: 'Special Warranty Deed', QC: 'Quitclaim Deed', TD: "Trustee's Deed", 'SHF/D': "Sheriff's Deed", 'R/W': 'Right of Way Deed' };
/** Qualified (blank reason / "Qualified") -> TypicallyMotivated; PROBATE -> ProbateSale; any other reason: no sale type. */
export function saleType(naldesc, validity) {
  const n = str(naldesc), v = str(validity);
  if (n === 'PROBATE') return 'ProbateSale';
  if ((!n && !v) || n === 'Qualified') return 'TypicallyMotivated';
  return null;
}

// The Assessor's current ownership block (cama row; parcel-layer row when the parcel has no cama row).
// keys: the row's column of each value (owners, mail, sale), so the fields built from them are recorded as mapped.
const OWNERSHIP_KEYS = {
  cama: { owners: [['owner1lastname', 'owner1firstname'], ['owner2lastname', 'owner2firstname'], ['owner3lastname', 'owner3firstname']],
    mail: ['billingaddress', 'billingaddress2', 'city', 'state', 'zipcode'],
    sale: { date: 'saledate', price: 'saleprice', book: 'deed_book', page: 'deed_page', type: 'cde_typeofdeed', nal: 'naldesc', validity: 'salesvalidity' } },
  'gis-parcels': { owners: [['ownrlstnme', 'ownrfrstnme'], ['ownr2lstnme', 'ownr2frstnme']],
    mail: ['mailaddr1', 'mailaddr2', 'city', 'state', 'zipcode'],
    sale: { date: 'saledate', price: 'saleprice', book: 'deed_book', page: 'deed_page', type: 'typeofdeed', nal: 'naldesc', validity: 'validsale' } },
};
function ownershipBlock(caps) {
  const c = recs(caps, 'cama')[0];
  const r = c || parcelRows(caps)[0];
  if (!r) return null;
  const s = c ? 'cama' : 'gis-parcels'; const a = r.attributes; const k = OWNERSHIP_KEYS[s];
  return { s, page: r.page, at: a, keys: k, owners: k.owners.map(([l, f]) => [a[l], a[f]]), mail: k.mail.map((m) => a[m]),
    sale: Object.fromEntries(Object.entries(k.sale).map(([n, m]) => [n, a[m]])) };
}

// ===================================== address repair =====================================
// Split the Seed's unnormalized site address into a new structured address_1 linked from property_has_address; the
// Seed's address is never rewritten. The text carries the city (or UNINC) and NC with no commas: the city is the
// parse hint. "UNINC" is no city: the postal city and the ZIP come from the county master address point of this
// parcel with the same house number and street, when all such points agree. A LandParcel's street with no house number
// (or with a zero house number) is linked with no street_number: the lexicon's property_has_address rule allows that
// only for a LandParcel (Mykyta, 18 Dec: such parcels are published with the parts that are known, option A). An
// address the rules cannot repair leaves no property_has_address link: lexicon #238 makes property_has_address
// required, so that County group does not validate, and the reason is counted (address_repair_reason_*). No address
// part is invented.
// The Seed's site address text in the county's forms: "<street> <city> NC", or "<street>, <unit> <city> NC" (a unit
// after the comma: "17811 HALF MOON LN, A CORNELIUS NC"), either sometimes ending " -<zip>"; <city> is the Seed's
// city_name or UNINC. Given to the shared rules as "<street> UNIT <unit> <city> NC <zip>" with <city> as the hint.
// The word after the comma is a unit only when it holds a digit ("4B", "12-A") or is one letter that a master address
// point of the parcel names as its unit at this street address (txt_addr_unit). Anything else (REAR, FRONT, LOT,
// BLDG, EXT, a direction, an unconfirmed letter) is no unit: it is dropped from the text and returned as `rejected`.
// A "(n)" right after the street ("9533 FOREST DR (2) CHARLOTTE NC") is the county's marker for a street name that
// repeats in the county (Charlotte has more than one FOREST DR): the parcel's master address points never carry it
// ("9533 FOREST DR", nme_street FOREST, txt_addr_unit empty), nor does the parcel layer's streetname for most parcels,
// and no normalized_address field holds it (it is neither a unit nor a building). It is dropped from the street text, never folded into street_name, and returned as `marker` (only when present).
const STREET_MARKER = / \((\d{1,2})\)$/;
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export function siteText(address, points = []) {
  const t = str(address && address.unnormalized_address);
  if (t) {
    for (const c of [str(address.city_name), 'UNINC']) {
      const m = c && t.match(new RegExp(`^(.*?) ${esc(c)} NC(?: -?(\\d{5}))?$`));
      if (!m) continue;
      const [head, ...tail] = m[1].split(',');
      const mk = head.trimEnd().match(STREET_MARKER);
      const body = mk ? [head.trimEnd().slice(0, -mk[0].length), ...tail].join(',') : m[1];
      const u = body.match(/^([^,]+),\s*([A-Za-z0-9]+(?:-[A-Za-z0-9]+)?)$/);
      const street = u ? u[1].trim() : body;
      const word = u ? u[2].toUpperCase() : null;
      const confirmed = (w) => points.some((p) => { const pu = str(p.attributes.txt_addr_unit); return pu && pu.toUpperCase() === w && str(p.attributes.address) === `${street} ${pu}`; });
      const unit = word && (/\d/.test(word) || (/^[A-Z]$/.test(word) && confirmed(word))) ? word : null;
      return { text: `${street}${unit ? ` UNIT ${unit}` : ''} ${c} NC${m[2] ? ` ${m[2]}` : ''}`, city: c, street, unit, rejected: word && !unit ? word : null, ...(mk ? { marker: mk[1] } : {}) };
    }
  }
  return { text: t, city: null, street: t && str(t.split(',')[0]), unit: null, rejected: null };
}

// The street-only link is skipped when the rules would give it a wrong street: a text that starts with a one-letter
// direction and then a single letter ("N C 73 HY" is NC Highway 73, "W T HARRIS BV" a name with initials), or a street
// name that is itself only a street type ("WEST BV" parses as direction W, street BV). Those parcels stay unlinked.
// Street-type abbreviations (USPS and the county's own two-letter forms); spelled-out words (PARK, RIDGE) are names.
const STREET_TYPE_ABBR = new Set(['CR', 'BV', 'PY', 'TL', 'LP', 'HY', 'WY', 'AV', 'AVE', 'ST', 'RD', 'DR', 'LN', 'CT', 'PL', 'CIR',
  'BLVD', 'PKWY', 'PKY', 'TRL', 'HWY', 'CV', 'TER', 'PT', 'XING', 'EXPY', 'FWY', 'SQ', 'TRCE', 'RDG', 'CRK', 'LNDG', 'PLZ']);
export function streetOnlyShape(text, name) {
  if (/^[NSEW] [A-Z](?: |$)/.test(text)) return false;
  return !!name && !STREET_TYPE_ABBR.has(name);
}

// The condo estates the lexicon's property_has_address rule ties to a unit (held when the address has none, see below)
const HELD_ESTATES = new Set(['Condominium', 'Cooperative', 'Timeshare', 'NonWarrantableCondo']);
// from (optional): filled with the [object, key] pairs of the master address points a field was taken from
export function repairSiteAddress(seed, prop, points, stats, from = {}) {
  const sa = seed.address;
  if (!sa.unnormalized_address) { bump(stats, 'address_repair_reason_NO_ADDRESS_TEXT'); return null; }
  const st = siteText(sa, points);
  if (st.rejected) bump(stats, 'address_word_after_comma_not_a_unit');
  if (st.marker) bump(stats, 'address_street_marker_dropped');
  let parsed = parseAddress(st.text, { city: st.city, state: 'NC' });
  // A LandParcel whose site text names only the street ("NANTZ RD UNINC NC", "8TH ST CHARLOTTE NC"): the lexicon's
  // property_has_address rule needs no street_number for a LandParcel, so it is linked to the street with no number.
  // The rules parse a house number first, so the text is parsed behind a stand-in "1" that is then removed again. A
  // zero house number ("0 CHERYL CR") is no house number: the street is linked the same way, without the zero.
  let streetOnly = false;
  if (parsed.status === 'reason' && parsed.reason === 'NO_HOUSE_NUMBER' && prop.property_type === 'LandParcel') {
    const text = st.text.replace(/^0+\s+/, '');
    const p = parseAddress(`1 ${text}`, { city: st.city, state: 'NC' });
    if (p.status !== 'parsed' || p.fields.street_number !== '1') { bump(stats, `address_repair_reason_${p.status === 'parsed' ? 'NO_HOUSE_NUMBER' : p.reason}`); return null; }
    if (!streetOnlyShape(text, p.fields.street_name)) { bump(stats, 'address_land_street_only_unclear'); bump(stats, 'address_repair_reason_NO_HOUSE_NUMBER'); return null; }
    if (text !== st.text) bump(stats, 'address_zero_house_number_dropped');
    parsed = { ...p, fields: { ...p.fields, street_number: null } }; streetOnly = true;
  }
  if (parsed.status !== 'parsed') { bump(stats, `address_repair_reason_${parsed.reason}`); return null; }
  // the lexicon's property_has_address rule also requires a unit for structure_form ApartmentUnit / Loft
  if ((unitRequired({ propertyType: prop.property_type, ownershipEstateType: prop.ownership_estate_type, homesAtStreetAddress: 1 })
    || prop.structure_form === 'ApartmentUnit' || prop.structure_form === 'Loft') && !parsed.fields.unit_identifier) {
    // a unit-less Seed text: the unit of this parcel's master address points at the same house number and street,
    // only when every such point has a unit and they all name the same one ("19329 WATERMARK DR 432", txt_addr_unit 432).
    // Not when the text had a word after the comma that is no unit ("300 TOWER ST, B" with no point naming B): a
    // borrowed unit would contradict the Seed.
    const at = st.street && !st.rejected ? points.map((p) => [str(p.attributes.address), str(p.attributes.txt_addr_unit)])
      .filter(([a, u]) => a === st.street || (u && a === `${st.street} ${u}`)) : [];
    const units = new Set(at.map(([, u]) => u && u.toUpperCase()));
    const unit = at.length && units.size === 1 && !units.has(null) ? [...units][0] : null;
    const again = unit && st.city && st.text.startsWith(`${st.street} `) ? parseAddress(`${st.street} UNIT ${unit}${st.text.slice(st.street.length)}`, { city: st.city, state: 'NC' }) : null;
    if (again && again.status === 'parsed' && again.fields.unit_identifier) {
      parsed = again; bump(stats, 'address_unit_from_master_address');
      from.unit_identifier = points.filter((p) => { const a = str(p.attributes.address), u = str(p.attributes.txt_addr_unit); return a === st.street || (u && a === `${st.street} ${u}`); })
        .map((p) => [p.attributes, 'txt_addr_unit']);
    } else if (prop.property_type !== 'Unit' && !st.rejected && ![...units].some(Boolean)) {
      // A condo whose Seed text and master address points carry no unit (e.g. a townhouse condo with its own house
      // number): decision of 22 Dec, as Clark (#997) and Cobb (#1009). The address is written without a unit and the
      // condo markers the lexicon's property_has_address rule ties to a unit are held: ownership_estate_type
      // Condominium (condo_town_flag) and the ApartmentUnit / Loft structure_form derived from the building type
      // "RESIDENTIAL CONDO". property_type and usage stay as the source says. Counted as condo_estate_held_no_unit. Not
      // for a property_type Unit (it needs its unit whatever the estate), a text with a word after the comma that may
      // be a unit, or points naming units at this street address (just not one this parcel's): those keep the reason.
      // The legal description's unit is never taken.
      if (HELD_ESTATES.has(prop.ownership_estate_type)) prop.ownership_estate_type = null;
      if (prop.structure_form === 'ApartmentUnit' || prop.structure_form === 'Loft') prop.structure_form = null;
      bump(stats, 'condo_estate_held_no_unit');
    } else { bump(stats, 'address_repair_reason_UNIT_REQUIRED_NOT_FOUND'); return null; }
  }
  const f = { ...parsed.fields };
  if (f.city_name === 'UNINC') f.city_name = null;
  // master address points of the parcel at this house number and street (with or without a unit)
  const hits = points.filter((p) => { const a = str(p.attributes.address), u = str(p.attributes.txt_addr_unit); return a === st.street || (u && a === `${st.street} ${u}`); });
  const zips = new Set(hits.map((p) => str(p.attributes.cde_zip1)).filter((z) => z && /^\d{5}$/.test(z)));
  const pocity = new Set(hits.map((p) => str(p.attributes.nme_po_city)).filter(Boolean));
  if (!f.postal_code && zips.size === 1) { const z = [...zips][0]; if (!schemaProblem({ ...f, postal_code: z })) { f.postal_code = z; bump(stats, 'address_postal_code_from_master_address'); from.postal_code = hits.map((p) => [p.attributes, 'cde_zip1']); } }
  if (!f.city_name && pocity.size === 1) { const c = [...pocity][0]; if (/^[A-Z][A-Z\s\-']*$/.test(c) && !schemaProblem({ ...f, city_name: c })) { f.city_name = c; bump(stats, 'address_city_from_master_address'); from.city_name = hits.map((p) => [p.attributes, 'nme_po_city']); } }
  if (!f.state_code) f.state_code = 'NC';
  bump(stats, 'address_repaired');
  if (streetOnly) bump(stats, 'address_repaired_land_street_only');
  // normalized_address has no township, range, section or block (lexicon #238 moved them to location)
  return {
    source_http_request: seed.request,
    ...f,
    country_code: 'US',
    route_number: null,
  };
}

// lexicon #238 moved township, range, section and block from the address to the location class, and the County group
// requires property_has_location. Mecklenburg's layers give none of them: they stay null, as they were on the address.
export const locationRecord = (req) => ({ source_http_request: req, township: null, range: null, section: null, block: null });

// The owners' mailing address as a lexicon normalized_address (lexicon #238: the County group has no unnormalized
// address class). The street line is split by the synced _shared/address-repair rules (with the mailing city and state
// as hints); a line they cannot split (a PO box, a care-of line, a foreign address) keeps its street parts null. The
// city, state and ZIP columns fill what the line did not give, each only when it passes the lexicon pattern. Nothing
// is invented; an address with no part known (no line split, no city, state or ZIP) is not written.
export function mailingAddress({ lines, city, state, zip }, stats = {}) {
  const C = str(city) ? str(city).toUpperCase() : null, S = str(state) ? str(state).toUpperCase() : null;
  const Z = str(zip) && /^\d{5}/.test(str(zip)) ? str(zip).slice(0, 5) : null;
  const ls = lines.map(str).filter(Boolean);
  const tail = [C, [S, Z].filter(Boolean).join(' ') || null].filter(Boolean).join(' ');
  let f = null;
  for (const l of [ls.join(' '), ...ls]) {
    if (!l || f) continue;
    const p = parseAddress([l, tail].filter(Boolean).join(' '), { city: C, state: S });
    if (p.status === 'parsed') f = { ...p.fields };
  }
  bump(stats, f ? 'mailing_address_street_split' : 'mailing_address_street_not_split');
  const out = {
    street_number: null, street_pre_directional_text: null, street_name: null, street_suffix_type: null,
    street_post_directional_text: null, unit_identifier: null, city_name: null, state_code: null, postal_code: null,
    plus_four_postal_code: null, ...(f || {}),
  };
  for (const [k, v] of [['city_name', C], ['state_code', S], ['postal_code', Z]]) if (!out[k] && v && !schemaProblem({ ...out, [k]: v })) out[k] = v;
  if (!Object.values(out).some((v) => v != null)) { bump(stats, 'mailing_address_not_written_nothing_known'); return null; }
  return { ...out, country_code: null, route_number: null }; // no country column: not assumed
}

// ===================================== County group =====================================
/**
 * One parcel's County group from its raw rows. caps: { <source>: captures/<source>.json }.
 * Returns { entities: [{name, obj}], relationships: [{type, name, from, to}], stats }; the Seed's entity "parcel"
 * (written by the split, linked here, never rewritten). The Seed's "address" (unnormalized_address) is no class of
 * the County group since lexicon #238: it is read for the site address and stays in the Seed only.
 * An entity's source_http_request is not one of its fields (lexicon #225): ent() writes it once per distinct request
 * as source_http_request_<n> and links the entity to it with <class>_has_source_http_request; the Seed's entities are
 * linked to the Seed's request (seed.request, the input's source_http_request.json).
 */
// The lexicon class of an entity name: tax_1 -> tax, geometry_1 -> geometry, mailing_address_1 -> normalized_address
// (lexicon #238 replaced the address class with normalized_address), person_owner_1 -> person
const classOf = (name) => (/address/.test(name) ? 'normalized_address' : name.replace(/(_\d+)+$/, '').replace(/^(geometry|company|person)_.*$/, '$1'));
// map: ctx.map of elephant-cli (or null). Every value is computed as before; ent() also takes, per field, the
// [object, key] pairs of the parsed captures it was read from, and recordMapped() records them for the filled fields.
export function buildGroup(caps, pid, stats = {}, seed = null, map = null) {
  for (const s of SOURCES) if (caps[s] && caps[s].parcel_identifier !== pid) throw new Error(`capture ${s} is for ${caps[s].parcel_identifier}, not ${pid}`);
  const entities = []; const relationships = []; const rc = {};
  const rel = (type, from, to) => { rc[type] = (rc[type] || 0) + 1; relationships.push({ type, name: `relationship_${type}_${rc[type]}`, from, to }); };
  const requests = new Map();
  const linkRequest = (name, req) => {
    const key = JSON.stringify(req);
    if (!requests.has(key)) { requests.set(key, `source_http_request_${requests.size + 1}`); entities.push({ name: requests.get(key), obj: req }); }
    rel(`${classOf(name)}_has_source_http_request`, name, requests.get(key));
  };
  const from = new Map();
  const ent = (name, obj, src = null) => {
    const { source_http_request: req, request_identifier, ...fields } = obj;
    entities.push({ name, obj: fields });
    if (src) from.set(name, src);
    if (req) linkRequest(name, req);
    return name;
  };
  const baseOf = (s, page) => ({ source_http_request: requestOf(caps, s, page) });

  const rows = parcelRows(caps, stats);
  const cama = recs(caps, 'cama')[0] || null;
  if (!rows.length && !cama) throw new Error(`${pid}: no gis-parcels or cama row`);
  for (const r of rows) if (str(r.attributes.parcelid) !== pid) throw new Error(`${pid}: gis-parcels row for ${r.attributes.parcelid}`);
  if (cama && str(cama.attributes.parcelid) !== pid) throw new Error(`${pid}: cama row for ${cama.attributes.parcelid}`);
  if (!rows.length) bump(stats, 'parcel_without_gis_parcels_row');

  // parcel-level attributes: the parcel layer's first row (identical on every row of the parcel), else the cama row
  const g = rows[0] ? rows[0].attributes : null; const c = cama ? cama.attributes : null;
  const pBase = rows[0] ? baseOf('gis-parcels', rows[0].page) : baseOf('cama', cama.page);
  // each parcel-level value and the column it is read from (the cama row has no condo flag nor GIS acres)
  const PA = g || c;
  const PK = g ? {
    desc: 'landuse_description', legal: 'legaldesc', vac: 'vacorimprov', condo: 'condo_town_flag', year: 'yearid', land: 'totlandval',
    bldg: 'totalbldgval', total: 'totalvalue', market: 'totmarkval', heated: 'heatedarea', totalac: 'totalac', landunit: 'landunit',
    gisacres: 'gisacres', mun: 'taxmundist', spec: 'taxspecdist',
  } : {
    desc: 'landuse_description', legal: 'legaldescription', vac: 'txt_vacantorimproved', condo: null, year: 'yearid', land: 'totallandvalue',
    bldg: 'totalbuildingvalue', total: 'totalvalue', market: 'totalmarketvalue', heated: 'num_heatedarea', totalac: 'landsize',
    landunit: 'landunitdescription', gisacres: null, mun: 'tax_mundist', spec: 'tax_specialdist',
  };
  const pick = (fn, k) => (PK[k] ? fn(PA[PK[k]]) : null);
  const P = {
    desc: pick(str, 'desc'), legal: pick(str, 'legal'), vac: pick(str, 'vac'), condo: pick(num, 'condo'), year: pick(num, 'year'),
    land: pick(num, 'land'), bldg: pick(num, 'bldg'), total: pick(num, 'total'), market: pick(num, 'market'), heated: pick(pos, 'heated'),
    totalac: pick(pos, 'totalac'), landunit: pick(str, 'landunit'), gisacres: pick(pos, 'gisacres'), mun: pick(str, 'mun'), spec: pick(str, 'spec'),
  };
  const at = (...ks) => ks.filter((k) => PK[k]).map((k) => [PA, PK[k]]);

  const buildings = rows.filter((r) => hasBuilding(r.attributes));
  // the primary building (property-level type, form and built years): the largest finished area, then the first row
  const primary = buildings.length ? buildings.reduce((m, r) => ((pos(r.attributes.finarea) || 0) > (pos(m.attributes.finarea) || 0) ? r : m)).attributes : null;
  const bt = primary ? str(primary.bldgtype) : null;
  const unitsOf = (a) => (num(a.resunits) != null && num(a.resunits) >= 0 ? num(a.resunits) : null);
  const totalUnits = buildings.reduce((s, r) => s + (pos(r.attributes.resunits) || 0), 0);
  const pUnits = primary ? unitsOf(primary) : null;

  // property
  const usage = P.desc && USAGE_N.has(P.desc) ? USAGE_N.get(P.desc) : null;
  if (P.desc && !USAGE_N.has(P.desc)) bump(stats, 'unmapped_landuse_description');
  // Unimproved vacant land is a LandParcel: the county flags the parcel vacant (vacorimprov VAC), it has no building row
  // and no building value. Lexicon #238 lets only a LandParcel carry a site street with no house number (option A), as
  // Harris (#1013), Collin (#1012), Gwinnett (#1010) and Cobb (#1009). Nothing is lost: build_status stays VacantLand and
  // the land use stays in property_usage_type. A condominium keeps its type; a vacant-flagged parcel with a building keeps
  // the type its land use gives.
  const typed = propertyType(P.desc, bt, pUnits);
  const landRetyped = P.vac === 'VAC' && !buildings.length && !(P.bldg > 0) && typed !== 'LandParcel' && typed !== 'Condominium';
  const ptype = landRetyped ? 'LandParcel' : typed;
  if (landRetyped) bump(stats, 'vacant_land_typed_land_parcel');
  // ApartmentUnit only for a parcel that is one unit (condo_town_flag 1 or a condominium land use): a whole lot whose
  // building the Assessor types as a condominium is not an apartment unit, and its site address carries no unit.
  const form = primary ? structureForm(bt, pUnits) : null;
  const sform = form === 'ApartmentUnit' && P.condo !== 1 && ptype !== 'Condominium' ? null : form;
  const yb = primary ? pos(primary.yearbuilt) : null, eyb = primary ? pos(primary.effyearblt) : null;
  const UNITS_TYPE = { 1: 'One', 2: 'Two', 3: 'Three', 4: 'Four' };
  const prop = {
    ...pBase, parcel_identifier: pid,
    property_type: ptype,
    property_usage_type: usage,
    property_legal_description_text: P.legal,
    ...(sform ? { structure_form: sform } : {}),
    ...(P.condo === 1 ? { ownership_estate_type: 'Condominium' } : P.desc === 'LEASEHOLD INTEREST' ? { ownership_estate_type: 'Leasehold' } : {}),
    ...(P.vac === 'IMP' ? { build_status: 'Improved' } : P.vac === 'VAC' ? { build_status: 'VacantLand' } : {}),
    ...(yb && yb >= 1700 && yb <= 2100 ? { property_structure_built_year: yb } : {}),
    ...(eyb && eyb >= 1700 && eyb <= 2100 ? { property_effective_built_year: eyb } : {}),
    ...(P.heated && P.heated >= 10 ? { livable_floor_area: String(Math.round(P.heated)) } : {}),
    ...(buildings.length === 1 && pos(primary.totalarea) >= 10 ? { total_area: String(Math.round(pos(primary.totalarea))) } : {}),
    ...(totalUnits > 0 ? { number_of_units: totalUnits, ...(UNITS_TYPE[totalUnits] ? { number_of_units_type: UNITS_TYPE[totalUnits] } : {}) } : {}),
  };
  const bAt = (...ks) => (primary ? ks.map((k) => [primary, k]) : []);
  const unitsAt = buildings.map((r) => [r.attributes, 'resunits']);
  const propName = ent('property', prop, {
    parcel_identifier: [[PA, 'parcelid']],
    property_type: landRetyped ? at('vac', 'bldg') : [...at('desc'), ...bAt('bldgtype', 'resunits')], property_usage_type: at('desc'), property_legal_description_text: at('legal'),
    structure_form: [...bAt('bldgtype', 'resunits'), ...at('condo', 'desc')], ownership_estate_type: P.condo === 1 ? at('condo') : at('desc'),
    build_status: at('vac'), property_structure_built_year: bAt('yearbuilt'), property_effective_built_year: bAt('effyearblt'),
    livable_floor_area: at('heated'), total_area: bAt('totalarea'), number_of_units: unitsAt, number_of_units_type: unitsAt,
  });
  rel('property_has_parcel', propName, 'parcel');
  // parcel geometry: the published group's geometry objects of this parcel (registered Seeds lookup), verbatim but
  // for request_identifier and source_http_request (lexicon #225: ent() drops the one and links the other)
  const geometry = (caps['registered-seeds'] && caps['registered-seeds'].geometry) || [];
  geometry.forEach((obj, i) => rel('parcel_has_geometry', 'parcel', ent(`geometry_${i + 1}`, obj, Object.fromEntries(Object.keys(obj).map((k) => [k, [[obj, k]]])))));
  if (geometry.length) bump(stats, 'geometry_written', geometry.length);

  // address_1 (structured site address, from the Seed)
  // the Seed in the input zip (the handler passes ctx.input's); only a direct call without one builds it
  if (seed && (!seed.parcel || !seed.address || seed.parcel.parcel_identifier !== pid)) throw new Error(`the input Seed is not the Seed of ${pid}`);
  const theSeed = seed || seedFiles(caps, pid);
  if (theSeed.request) linkRequest('parcel', theSeed.request);
  // The Seed's site text is recorded from the row column it is made of (seedFiles) only when the Seed in the zip
  // (registered or built) has exactly that text and city: a published Seed that differs is not credited to today's rows.
  const built = map ? (() => { try { return seedFiles(caps, pid); } catch { return null; } })() : null;
  const seedSame = built && built.from.text && built.address.unnormalized_address === (theSeed.address.unnormalized_address ?? null)
    && (built.address.city_name ?? null) === (theSeed.address.city_name ?? null);
  const textAt = seedSame ? [[built.from.row, built.from.text]] : [];
  const siteFrom = Object.fromEntries(['street_number', 'street_pre_directional_text', 'street_name', 'street_suffix_type', 'street_post_directional_text', 'unit_identifier'].map((k) => [k, textAt]));
  const site = repairSiteAddress(theSeed, prop, recs(caps, 'gis-master-address'), stats, siteFrom);
  // a condo estate / ApartmentUnit form held by repairSiteAddress (no unit anywhere) is held on the written property too
  const propObj = entities.find((x) => x.name === propName).obj;
  for (const k of ['ownership_estate_type', 'structure_form']) if (k in propObj && prop[k] == null) propObj[k] = null;
  // The Seed text is "<street>[, <unit>] <city> NC[ -<zip>]" (siteText): the parser reads the city (with the city
  // column as its hint), the state and the ZIP from it, unless a master address point supplied them (repairSiteAddress
  // set their source). The NC fallback, when the text has no state, is recorded from nothing.
  if (site && seedSame) {
    const text = str(theSeed.address.unnormalized_address) || '';
    if (!siteFrom.city_name) siteFrom.city_name = [...textAt, [built.from.row, built.from.city]];
    const tail = text.match(/ NC(?: -?(\d{5})(?:-?(\d{4}))?)?$/); // " NC", " NC -28202", " NC 28202-1234"
    if (!siteFrom.state_code && tail) siteFrom.state_code = textAt;
    if (!siteFrom.postal_code && tail && tail[1]) siteFrom.postal_code = textAt;
    if (!siteFrom.plus_four_postal_code && tail && tail[2]) siteFrom.plus_four_postal_code = textAt;
  }
  if (site) rel('property_has_address', propName, ent('address_1', site, siteFrom));
  else bump(stats, 'property_has_address_not_linked');
  rel('property_has_location', propName, ent('location', locationRecord(pBase.source_http_request)));

  // lot: ACRE -> acres as given; SQUARE FEET -> square feet as given; lot-style units (LOT, WATERFRONT, ...) carry a
  // count, not an area: the GIS polygon area (gisacres) is used
  let acres = null, sqft = null, area = [];
  if (P.landunit === 'ACRE' && P.totalac) { acres = P.totalac; sqft = Math.round(P.totalac * 43560); area = at('totalac', 'landunit'); }
  else if (P.landunit === 'SQUARE FEET' && P.totalac) { sqft = Math.round(P.totalac); acres = round(P.totalac / 43560, 4); area = at('totalac', 'landunit'); }
  else if (P.gisacres) { acres = round(P.gisacres, 4); sqft = Math.round(P.gisacres * 43560); area = at('gisacres'); }
  if (acres != null && sqft > 0) {
    rel('property_has_lot', propName, ent('lot', { ...pBase, ...nulls(LOT_REQ), lot_area_sqft: sqft, lot_size_acre: acres, lot_type: acres > 0.25 ? 'GreaterThanOneQuarterAcre' : 'LessThanOrEqualToOneQuarterAcre' },
      { lot_area_sqft: area, lot_size_acre: area, lot_type: area }));
  }

  // tax: the roll year's values
  if (P.year && [P.land, P.bldg, P.total, P.market].some((v) => v != null)) {
    const tax = ent('tax_1', {
      ...pBase, tax_year: P.year,
      property_land_amount: P.land, property_building_amount: P.bldg,
      ...(P.market != null ? { property_market_value_amount: P.market } : {}),
      ...(P.total != null ? { property_assessed_value_amount: P.total } : {}),
      monthly_tax_amount: null, period_start_date: null, period_end_date: null,
    }, { tax_year: at('year'), property_land_amount: at('land'), property_building_amount: at('bldg'), property_market_value_amount: at('market'),
      property_assessed_value_amount: at('total') });
    rel('property_has_tax', propName, tax);
    // taxing districts named on the parcel: the municipality and the special (fire service / municipal service) district
    let j = 0;
    if (P.mun && !/^(NA|MECKLENBURG COUNTY-UNINCORPORATED)$/i.test(P.mun)) rel('tax_has_tax_jurisdiction', tax, ent(`tax_jurisdiction_${++j}`, { ...pBase, jurisdiction_name: P.mun, jurisdiction_type: 'Municipal' }, { jurisdiction_name: at('mun') }));
    if (P.spec && !/^NA$/i.test(P.spec)) rel('tax_has_tax_jurisdiction', tax, ent(`tax_jurisdiction_${++j}`, { ...pBase, jurisdiction_name: P.spec, jurisdiction_type: /^FIRE SERVICE/.test(P.spec) ? 'Fire District' : 'Special District' },
      { jurisdiction_name: at('spec'), jurisdiction_type: at('spec') }));
  } else bump(stats, 'no_tax_values');

  // buildings: one building -> property_has_structure / property_has_utility (+ rooms of one dwelling);
  // several -> one Building layout each, with its structure, utility and (for a dwelling) rooms under it
  if (buildings.length === 1) {
    const a = primary; const b = baseOf('gis-parcels', buildings[0].page);
    rel('property_has_structure', propName, ent('structure', structureOf(a, b, true), structureFrom(a)));
    const u = utilityOf(a, b); if (u) rel('property_has_utility', propName, ent('utility', u, utilityFrom(a)));
    if (isDwelling(str(a.bldgtype), unitsOf(a)) && !plausibleRooms(a)) bump(stats, 'room_counts_implausible');
    else if (isDwelling(str(a.bldgtype), unitsOf(a))) roomLayouts(a, b, '').forEach((l, i) => rel('property_has_layout', propName, ent(`layout_${i + 1}`, l.obj, { space_type: [[a, l.key]], space_type_index: [[a, l.key]] })));
    else if (pos(a.bedrooms) || pos(a.fullbath) || pos(a.halfbath)) bump(stats, 'room_counts_not_rooms_of_one_dwelling');
  } else if (buildings.length > 1) {
    let n = 0;
    buildings.forEach((r, i) => {
      const a = r.attributes; const b = baseOf('gis-parcels', r.page); const k = i + 1;
      const yr = pos(a.yearbuilt);
      const bl = ent(`layout_${++n}`, {
        ...b, ...nulls(LAYOUT_REQ), space_type: 'Building', space_type_index: String(k), building_number: k, is_exterior: false, is_finished: true,
        ...(yr && yr >= 1700 && yr <= 2100 ? { built_year: yr } : {}),
        ...(pos(a.finarea) ? { livable_area_sq_ft: Math.round(pos(a.finarea)) } : {}),
        ...(pos(a.totalarea) ? { total_area_sq_ft: Math.round(pos(a.totalarea)) } : {}),
      }, { built_year: [[a, 'yearbuilt']], livable_area_sq_ft: [[a, 'finarea']], total_area_sq_ft: [[a, 'totalarea']] });
      rel('property_has_layout', propName, bl);
      rel('layout_has_structure', bl, ent(`structure_${k}`, structureOf(a, b, false), structureFrom(a)));
      const u = utilityOf(a, b); if (u) rel('layout_has_utility', bl, ent(`utility_${k}`, u, utilityFrom(a)));
      if (isDwelling(str(a.bldgtype), unitsOf(a)) && !plausibleRooms(a)) bump(stats, 'room_counts_implausible');
      else if (isDwelling(str(a.bldgtype), unitsOf(a))) roomLayouts(a, b, `${k}.`).forEach((l) => rel('layout_has_layout', bl, ent(`layout_${++n}`, l.obj, { space_type: [[a, l.key]], space_type_index: [[a, l.key]] })));
      else if (pos(a.bedrooms) || pos(a.fullbath) || pos(a.halfbath)) bump(stats, 'room_counts_not_rooms_of_one_dwelling');
    });
  }

  // current owners (Assessor ownership block) and their mailing address
  const ob = ownershipBlock(caps);
  const owners = [];
  if (ob) {
    const ob_ = baseOf(ob.s, ob.page);
    const [m1, m2, mc, ms, mz] = ob.mail.map(str);
    const [k1, k2, kc, ks, kz] = ob.keys.mail.map((k) => [ob.at, k]);
    const mailRec = m1 ? mailingAddress({ lines: [m1, m2], city: mc, state: ms, zip: mz }, stats) : null;
    const street = [k1, k2];
    const mailFrom = { street_number: street, street_pre_directional_text: street, street_name: street, street_suffix_type: street,
      street_post_directional_text: street, unit_identifier: street, city_name: [...street, kc], state_code: [...street, ks],
      postal_code: [...street, kz], plus_four_postal_code: street };
    let mail = null; // written with the first owner it belongs to
    const mailOf = () => (mail ||= mailRec ? ent('mailing_address_1', { ...ob_, ...mailRec }, mailFrom) : null);
    let pn = 0, cn = 0;
    for (const [i, [l, f]] of ob.owners.entries()) {
      const o = ownerOf(l, f);
      const [L, F] = ob.keys.owners[i].map((k) => [ob.at, k]);
      if (!o) continue;
      if (o.kind === 'care_of') { bump(stats, 'owner_line_care_of'); continue; }
      if (o.kind === 'unparsed') { bump(stats, 'owner_unparsed'); continue; }
      const name = o.kind === 'company' ? ent(`company_owner_${++cn}`, { ...ob_, name: o.name, sunbiz_document_number: null }, { name: [L, F] })
        : ent(`person_owner_${++pn}`, { ...ob_, first_name: o.first_name, last_name: o.last_name, middle_name: o.middle_name, prefix_name: null, suffix_name: o.suffix_name, birth_date: null, us_citizenship_status: null, veteran_status: null },
          { first_name: [F], middle_name: [F], last_name: [L], suffix_name: [L, F] });
      owners.push({ kind: o.kind, name });
      if (mailOf()) rel(`${o.kind}_has_mailing_address`, name, mail);
    }
  }

  // sales: every TaxParcelSales transfer; the Assessor's latest sale is the same transfer when one row has its date and
  // book-page (or, failing that, its date and price): the current owners are that transfer's buyers. A latest sale that
  // matches no row is written from the ownership block. Current owners with no dated sale hang on an undated sale.
  const seenT = new Set();
  const transfers = [];
  for (const r of recs(caps, 'gis-sales')) {
    const a = r.attributes;
    if (str(a.parcelid) !== pid) throw new Error(`${pid}: gis-sales row for ${a.parcelid}`);
    const key = JSON.stringify([a.transferid, a.saledate, a.legalreference, a.grantee, a.saleprice]);
    if (seenT.has(key)) { bump(stats, 'sales_row_duplicate'); continue; }
    seenT.add(key);
    transfers.push({ s: 'gis-sales', page: r.page, id: num(a.transferid), date: nyDate(a.saledate), price: pos(a.saleprice), ref: legalRef(a.legalreference),
      deedType: DEED_DESC[str(a.deeddescription)] ?? null, type: saleType(a.naldesc, a.salesvalidity), grantee: granteeOf(a.grantee), owners: false, extraRef: null,
      src: { date: [[a, 'saledate']], price: [[a, 'saleprice']], type: [[a, 'naldesc'], [a, 'salesvalidity']], ref: [[a, 'legalreference']],
        deedType: [[a, 'deeddescription']], grantee: [[a, 'grantee']] } });
  }
  if (ob) {
    const L = ob.sale; const date = nyDate(L.date);
    const S = (...ks) => ks.map((k) => [ob.at, ob.keys.sale[k]]); const ref = str(L.book) && str(L.page) ? { book: str(L.book), page: str(L.page) } : null; const price = pos(L.price);
    const same = (x, y) => x && y && noZero(x.book) === noZero(y.book) && noZero(x.page) === noZero(y.page);
    let match = null;
    if (date) {
      const day = transfers.filter((t) => t.date === date);
      const byRef = day.filter((t) => same(t.ref, ref));
      const byPrice = day.filter((t) => t.price === price);
      match = byRef.length === 1 ? byRef[0] : byRef.length === 0 && byPrice.length === 1 ? byPrice[0] : null;
      if (!match && (byRef.length > 1 || byPrice.length > 1)) bump(stats, 'latest_sale_ambiguous_same_day_transfers');
    }
    if (match) {
      match.owners = true;
      if (ref && !same(match.ref, ref) && !transfers.some((t) => t !== match && same(t.ref, ref))) match.extraRef = { ref, deedType: DEED_CODE[str(L.type)] ?? null, s: ob.s, page: ob.page, src: { ref: S('book', 'page'), deedType: S('type') } };
      if (match.ref && same(match.ref, ref) && !match.deedType) { match.deedType = DEED_CODE[str(L.type)] ?? null; match.src.deedType = S('type'); }
      bump(stats, 'latest_sale_matched_transfer');
    } else if (date || ref) {
      transfers.push({ s: ob.s, page: ob.page, id: null, date, price, ref: ref && !transfers.some((t) => same(t.ref, ref)) ? ref : null, deedType: DEED_CODE[str(L.type)] ?? null, type: saleType(L.nal, L.validity), grantee: null, owners: true, extraRef: null,
        src: { date: S('date'), price: S('price'), type: S('nal', 'validity'), ref: S('book', 'page'), deedType: S('type') } });
      bump(stats, 'latest_sale_from_ownership_block');
    } else if (owners.length) {
      transfers.push({ s: ob.s, page: ob.page, id: null, date: null, price: null, ref: null, deedType: null, type: null, grantee: null, owners: true, extraRef: null, src: {} });
      bump(stats, 'owners_on_undated_sale');
    }
  }
  transfers.sort((x, y) => ((x.date || '') < (y.date || '') ? -1 : (x.date || '') > (y.date || '') ? 1 : (x.id ?? Infinity) - (y.id ?? Infinity)));
  let dn = 0, gp = 0, gc = 0;
  transfers.forEach((t, i) => {
    const b = baseOf(t.s, t.page);
    const src = t.src;
    const sale = ent(`sales_history_${i + 1}`, { ...b, ownership_transfer_date: t.date, ...(t.price ? { purchase_price_amount: t.price } : {}), ...(t.type ? { sale_type: t.type } : {}) },
      { ownership_transfer_date: src.date || [], purchase_price_amount: src.price || [], sale_type: src.type || [] });
    rel('property_has_sales_history', propName, sale);
    const deed = (ref, type, base, at) => rel('sales_history_has_deed', sale, ent(`deed_${++dn}`, { ...base, book: ref.book, page: ref.page, ...(type ? { deed_type: type } : {}) },
      { book: at.ref || [], page: at.ref || [], deed_type: at.deedType || [] }));
    if (t.ref) deed(t.ref, t.deedType, b, src);
    if (t.extraRef) deed(t.extraRef.ref, t.extraRef.deedType, baseOf(t.extraRef.s, t.extraRef.page), t.extraRef.src);
    if (t.owners && owners.length) {
      for (const o of owners) rel(`sales_history_has_${o.kind}`, sale, o.name);
    } else if (t.grantee) {
      const gr = t.grantee;
      const G = src.grantee || [];
      if (gr.kind === 'company') rel('sales_history_has_company', sale, ent(`company_buyer_${++gc}`, { ...b, name: gr.name, sunbiz_document_number: null }, { name: G }));
      else if (gr.kind === 'person') rel('sales_history_has_person', sale, ent(`person_buyer_${++gp}`, { ...b, first_name: gr.first_name, last_name: gr.last_name, middle_name: gr.middle_name, prefix_name: null, suffix_name: gr.suffix_name, birth_date: null, us_citizenship_status: null, veteran_status: null },
        { first_name: G, last_name: G, middle_name: G, suffix_name: G }));
      else bump(stats, `grantee_${gr.kind}`);
    }
  });
  bump(stats, 'sales_written', transfers.length);
  if (map) recordMapped(map, entities, from, caps);
  return { entities, relationships, stats };
}

// ===================================== mapped work (elephant-cli map) =====================================
/**
 * Records, through elephant-cli's ctx.map, the capture values each filled field was read from (with
 * `package --record-work`, one `work` record per JSONPath and field). `from` holds, per entity name and field, the
 * [object, key] pairs of the parsed captures; recordMapped finds each object's keys from its capture's root. A field
 * left null records nothing, and neither does a key that the row does not have (it is skipped). map only records here: its return value is
 * not used, so every value written is the one buildGroup computed.
 */
export function recordMapped(map, entities, from, caps) {
  const origin = new WeakMap();
  const index = (capture, node, keys) => {
    if (node === null || typeof node !== 'object') return;
    origin.set(node, { capture, keys });
    for (const k of Object.keys(node)) index(capture, node[k], keys.concat(Array.isArray(node) ? Number(k) : k));
  };
  for (const [name, c] of Object.entries(caps)) if (c) index(name, c, []);
  for (const { name, obj } of entities) {
    const src = from.get(name);
    if (!src) continue;
    for (const [field, pairs] of Object.entries(src)) {
      if (obj[field] == null) continue;
      for (const [node, key] of pairs) {
        const at = origin.get(node);
        if (at && Object.prototype.hasOwnProperty.call(node, key)) map(at.capture, at.keys.concat(key), { entity: name, field, class: classOf(name) });
      }
    }
  }
}

export async function handler(ctx) {
  if (!ctx.input.parcel || !ctx.input.parcel.parcel_identifier) throw new Error('input has no parcel.json with a parcel_identifier');
  const pid = ctx.input.parcel && ctx.input.parcel.parcel_identifier;
  const listed = ((ctx.input.captures && ctx.input.captures.captures) || []).map((c) => c.name);
  const caps = {};
  for (const s of SOURCES) if (listed.includes(s)) caps[s] = JSON.parse(await ctx.readCapture(s));
  if (!caps['gis-parcels'] && !caps.cama) throw new Error('captures.json lists neither gis-parcels nor cama');
  const seed = { parcel: ctx.input.parcel || null, address: ctx.input.address || null, request: ctx.input.source_http_request || null };
  const map = typeof ctx.map === 'function' ? ctx.map : null;
  const { entities, relationships, stats } = buildGroup(caps, pid, {}, seed, map);
  // `elephant-cli transform` stages no Seed: the handler writes the parcel entity the group links (the input's parcel.json,
  // unchanged), so every parcel_identifier in the group is the input's.
  await ctx.writeJson('parcel', ctx.input.parcel);
  for (const e of entities) await ctx.writeJson(e.name, e.obj);
  for (const r of relationships) await ctx.writeRelationship(r);
  if (ctx.logger && ctx.logger.info) ctx.logger.info(JSON.stringify({ parcel: pid, stats }));
}
