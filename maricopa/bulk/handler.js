// Maricopa County, AZ (maricopa-az): per-parcel County handler for `elephant-cli package` (Transform's elephant engine),
// built from the Maricopa County Assessor's raw files archived in Oracle prepare
// (s3://elephant-oracle-prepare/prepare/az/maricopa-az/<source>/bulk/<captureId>/):
//   cama               Secured_Master.zip (one row per parcel: situs, values, use code, lot, last deed),
//                      Residential_Master.zip (residential improvement), Commercial_Master.zip (one row per commercial
//                      improvement, no header), Apartment_Master.zip (one row per apartment complex, lead parcel)
//   sales-affidavits   Sales_Affidavits.zip (a zip in a zip): the last recorded sale affidavit of a parcel
//   gis-parcels        Parcels.zip: Parcels_All shapefile (NAD83 HARN / Arizona Central, international feet)
//   gis-parcel-values  Parcel_Data_View layer pages (ParcelValuationYear 2026 values), one receipt per page
//   gis-address-points county address points layer pages (situs address -> point, Web Mercator served as lon/lat)
//   land-components    Land_Components.zip (one row per parcel: zoning, utilities), optional
// maricopa/bulk/split.mjs writes one input zip per parcel: the Seed (parcel.json, address.json, built by seedFiles
// below from the Secured Master row, so the split and the handler always agree), captures.json and
// captures/<source>.json holding that parcel's verbatim rows of every file above. No network, no filesystem.
//
// Rules ported from maricopa/transform/maricopa-az/transform.mjs and engine.mjs (branch maricopa-oracle-code), the
// converter of the County group published on Atlas (County PRs 171 and 209): Seed, property, lot, tax, residential
// structure, sales (affidavit + roll deed), deeds, buyer companies and parcel polygons exactly as published.
// Added from the same raw files: the 2026 values (Parcel_Data_View) as a second tax row; residential floor areas,
// bathroom fixture count (utility), carports, patios and pools (layouts); one Building layout per commercial
// improvement with floor area (and, without a residential row, one structure with the number of buildings); every
// parcel polygon of the shapefile (all features of the APN, identical rings once), and the structured
// site address (address_1, a lexicon normalized_address: synced _shared/address-repair rules) and the location
// (property_has_location, required since lexicon #238: the county address point's coordinates, section/township/range
// from the parcel layer, lot and block); the owners (persons and companies from OwnerName, with their mailing address)
// as buyers of the roll's last deed and the affidavit grantees as its buyers, the affidavit's sale type; zoning, sewer
// and water from Land Components. The Seed itself is never rewritten.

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

export const SOURCES = ['cama', 'sales-affidavits', 'gis-parcels', 'gis-parcel-values', 'gis-address-points', 'land-components'];
export const ANCHOR = 'cama';
// Valuation year of the Secured Master (findings.md "Tax year": its limited values are 5% above the live 2026 layer's,
// so the file is the next tax year's roll), as published.
export const TAX_YEAR = 2027;

// ===================================== helpers =====================================
export const str = (v) => (v == null ? null : String(v).replace(/\s+/g, ' ').trim() || null);
export const int = (v) => { const s = str(v); if (s == null || !/^-?\d+(\.0+)?$/.test(s)) return null; return Number.parseInt(s, 10); };
export const money = (v) => { const s = str(v); if (s == null || !/^-?\d+(\.\d+)?$/.test(s)) return null; return Math.round(Number(s) * 100) / 100; };
const num = (v) => { const s = str(v); return s == null || !/^-?\d+(\.\d+)?$/.test(s) ? null : Number(s); };
const bump = (stats, key, n = 1) => { stats[key] = (stats[key] || 0) + n; };
const nulls = (keys) => Object.fromEntries(keys.map((k) => [k, null]));

/** A captured GET as the lexicon has it: url without query string, the query as multiValueQueryString. */
export function sourceRequest(url) {
  const u = new URL(url);
  const mv = {};
  for (const [k, v] of u.searchParams) (mv[k] ??= []).push(v);
  return u.search ? { method: 'GET', url: `${u.origin}${u.pathname}`, multiValueQueryString: mv } : { method: 'GET', url: `${u.origin}${u.pathname}` };
}

/** MMDDYYYY -> YYYY-MM-DD when a real day from 1850-01-01 up to `latest` (YYYY-MM-DD), else null. */
export function mmddyyyy(v, latest) {
  const m = str(v) && str(v).match(/^(\d{2})(\d{2})(\d{4})$/);
  if (!m) return null;
  const d = `${m[3]}-${m[1]}-${m[2]}`;
  const t = new Date(`${d}T00:00:00Z`);
  if (Number.isNaN(t.getTime()) || t.toISOString().slice(0, 10) !== d) return null;
  return d >= '1850-01-01' && d <= latest ? d : null;
}

// ===================================== Seed =====================================
/**
 * The Seed as the published conversion wrote it (engine.mjs propertyCore + transform.mjs), without request_identifier
 * and source_http_request (lexicon #225): the Seed's request, the GET of Secured_Master.zip, is returned as `request`
 * and written by the split as the input's source_http_request.json. A parcel with a situs street gets
 * "<street>[ #<unit>], <CITY>, AZ[ <zip5>]" plus state, country, city (letters only), zip and unit; lot and block
 * are written whenever the Secured Master has them. No situs street: unnormalized_address null. A situs field that is
 * `N/A` is empty (see situs).
 */
export function seedFiles(s, req) {
  const apn = str(s.FolioKey);
  const address = situsAddress(situs(s.SitusAddress), situs(s.SitusUnitNumber), situs(s.SitusCity), situs(s.SitusPostalCode));
  if (str(s.Lot)) address.lot = str(s.Lot);
  if (str(s.Parcel_Block)) address.block = str(s.Parcel_Block);
  return { parcel: { parcel_identifier: apn }, address: { unnormalized_address: null, ...address }, request: req };
}

/**
 * A situs field's text, or null when blank or an `N/A` placeholder (the Secured Master writes `N/A` in every situs
 * field of some parcels: it is no address, so it is treated as empty).
 */
export const situs = (v) => { const t = str(v); return t && /^N\s*\/?\s*A$/i.test(t) ? null : t; };

/**
 * The published Seed address rule: "<street>[ #<unit>], <CITY>, AZ[ <zip5>]" plus state, country, city (letters only),
 * zip and unit; {} without a street.
 */
function situsAddress(street, rawUnit, rawCity, rawZip) {
  if (!street) return {};
  const unit = rawUnit?.replace(/^#\s*/, '') || null;
  const city = rawCity?.toUpperCase() ?? null;
  const zip = rawZip?.match(/^\d{5}/)?.[0] ?? null;
  return {
    unnormalized_address: `${street}${unit ? ` #${unit}` : ''}${city ? `, ${city}` : ''}, AZ${zip ? ` ${zip}` : ''}`,
    state_code: 'AZ', country_code: 'US',
    ...(city && /^[A-Z\s\-']+$/.test(city) ? { city_name: city } : {}), ...(zip ? { postal_code: zip } : {}), ...(unit ? { unit_identifier: unit } : {}),
  };
}

/**
 * The site address from the parcel's Residential Master row (SitusStreetNum/Dir/Name/Type/PostDir, SitusSuite,
 * SitusCity, SitusZipCode), by the same rule as the Seed's; {} without a street name. Used for address_1 only when the
 * Secured Master gives no situs street (blank or `N/A`): the Secured Master comes first, as for the Seed.
 */
export function residentialSitusAddress(r) {
  if (!r || !situs(r.SitusStreetName)) return {};
  const street = [r.SitusStreetNum, r.SitusStreetDir, r.SitusStreetName, r.SitusStreetType, r.SitusStreetPostDir].map(situs).filter(Boolean).join(' ');
  return situsAddress(street, situs(r.SitusSuite), situs(r.SitusCity), situs(r.SitusZipCode));
}

/**
 * address_1's text from the Secured Master's situs: the Seed's rule, except that a SitusUnitNumber the SitusAddress
 * already ends with is not appended a second time. Some rows carry the unit in both fields ("... UNIT 170" and "170",
 * "... STE 230" and "STE 230"): that is one unit, and "... UNIT 170 #170" is no address the shared rules can read. The
 * Seed's own text (seedFiles) is unchanged; unit_identifier stays the SitusUnitNumber. Only when the shared rules read
 * it as the county gives it (repeatedUnitReadAsGiven); otherwise the Seed's text, as before.
 */
export function securedSitusAddress(s) {
  const street = situs(s.SitusAddress); const rawUnit = situs(s.SitusUnitNumber);
  const city = situs(s.SitusCity); const zip = situs(s.SitusPostalCode);
  const seed = situsAddress(street, rawUnit, city, zip);
  const unit = rawUnit?.replace(/^#\s*/, '') || null;
  if (!(street && unit && street.toUpperCase().endsWith(` ${unit.toUpperCase()}`))) return seed;
  const once = situsAddress(street, null, city, zip);
  return repeatedUnitReadAsGiven(once, situsAddress(street.slice(0, street.length - unit.length - 1), unit, city, zip), unit)
    ? { ...once, unit_identifier: unit } : seed;
}

/**
 * The text with the repeated unit read once is used only when the shared rules read it the way the county gives it:
 * the unit they find is SitusUnitNumber (or its last words, a designator such as STE or UNIT left off), and the street
 * they find is the same as when the unit is marked as one ("<street> #<unit>"). Otherwise (for example
 * "700 W UNIVERSITY DR E 101" with unit "E 101", where the unit's E would be read as the street's post-directional)
 * the Seed's text is kept: the address stays unrepaired and is reported, never written with a wrong street or unit.
 */
function repeatedUnitReadAsGiven(once, marked, unit) {
  const opts = (a) => ({ city: a.city_name, state: a.state_code });
  const a = parseAddress(once.unnormalized_address, opts(once)); const b = parseAddress(marked.unnormalized_address, opts(marked));
  if (a.status !== 'parsed' || b.status !== 'parsed') return false;
  const got = String(a.fields.unit_identifier ?? '').toUpperCase(); const want = unit.toUpperCase();
  if (!got || !(got === want || want.endsWith(` ${got}`))) return false;
  return ['street_number', 'street_pre_directional_text', 'street_name', 'street_suffix_type', 'street_post_directional_text']
    .every((k) => a.fields[k] === b.fields[k]);
}

/**
 * The site address from the parcel's GIS parcel feature (StreetNumb, StreetDir, StreetName, StreetType, StPostDir,
 * UnitNumber, City, ZipCode), by the same rule as the Seed's; {} without a street name, or when the parcel's features
 * give different streets. Used for address_1 only when neither the Secured Master nor the Residential Master gives a
 * situs street.
 */
export function gisSitusAddress(feats) {
  const all = (feats || []).map((r) => r.attributes || {}).filter((a) => situs(a.StreetName)).map((a) => {
    const street = [a.StreetNumb, a.StreetDir, a.StreetName, a.StreetType, a.StPostDir].map(situs).filter(Boolean).join(' ');
    return situsAddress(street, situs(a.UnitNumber), situs(a.City), situs(a.ZipCode));
  });
  const texts = new Set(all.map((x) => x.unnormalized_address));
  return texts.size === 1 ? all[0] : {};
}

/** The site address key the split joins county address points on: "<street>|<CITY>|<zip5>" (null without a street). */
export function situsKey(s) {
  const street = situs(s.SitusAddress);
  if (!street) return null;
  return [street.toUpperCase(), (situs(s.SitusCity) || '').toUpperCase(), situs(s.SitusPostalCode)?.match(/^\d{5}/)?.[0] ?? ''].join('|');
}
/** The same key of an address point (PropertyFullStreetAddress, PropertyCity, PropertyZipCode). */
export function pointKey(a) {
  const street = str(a.PropertyFullStreetAddress);
  if (!street) return null;
  return [street.toUpperCase(), (str(a.PropertyCity) || '').toUpperCase(), str(a.PropertyZipCode)?.match(/^\d{5}/)?.[0] ?? ''].join('|');
}

// ===================================== property =====================================
// Property Use Code (PUC): Arizona Department of Revenue Property Use Code Manual. Digits 1-2 = use, 3 = subtype.
// 85xx is "unassigned" in that manual: usage only. Ported unchanged from the published transform.
export function classify(puc, propertyType) {
  const p = str(puc) ?? ''; const u2 = p.slice(0, 2); const d3 = p.slice(2, 3); const d4 = p.slice(3, 4);
  let type = 'LandParcel', usage = null, form = null, estate = null, units = null;
  const R = 'Residential';
  switch (u2) {
    case '00': type = 'VacantLand'; usage = { 1: R, 2: 'Commercial', 3: 'Industrial', 4: R, 8: R }[d3] ?? null; break;
    case '01': usage = R; type = d3 === '9' ? 'MiscellaneousResidential' : 'SingleFamily'; if (d3 !== '9') form = 'SingleFamilyDetached'; break;
    case '02': type = 'ResidentialCommonElementsAreas'; usage = 'ResidentialCommonElementsAreas'; break;
    case '03': usage = R;
      ({ type, form, units } = { 1: { type: 'MultipleFamily' }, 2: { type: 'Duplex', form: 'Duplex', units: 'Two' }, 3: { type: '3Units', form: 'Triplex', units: 'Three' },
        4: { type: '4Units', form: 'Quadplex', units: 'Four' }, 5: { type: 'MultipleFamily', form: 'MultiFamily5Plus' }, 6: { type: 'MultipleFamily', form: 'MultiFamily5Plus' },
        7: { type: 'MultipleFamily', form: 'MultiFamily5Plus' }, 8: { type: 'MultipleFamily' }, 9: { type: 'Cooperative' } }[d3] ?? { type: 'MultipleFamily' });
      if (d3 === '9') estate = 'Cooperative'; break;
    case '04': case '05': case '06': usage = 'Hotel'; break;
    case '07':
      if (d3 === '8' || d3 === '9') { type = 'ResidentialCommonElementsAreas'; usage = 'ResidentialCommonElementsAreas'; break; }
      usage = R;
      if (d4 === '2') { type = 'Timeshare'; estate = 'Timeshare'; } else if (d4 === '7') { type = 'DetachedCondominium'; estate = 'Condominium'; form = 'SingleFamilyDetached'; } else { type = 'Condominium'; estate = 'Condominium'; }
      break;
    case '08':
      if (d3 === '4' || d3 === '6') { usage = 'MobileHomePark'; break; }
      if (['1', '2', '3', '9'].includes(d3)) { usage = R; type = (d4 === '2' || d4 === '3') ? 'LandParcel' : 'ManufacturedHome'; if (type === 'ManufacturedHome') form = d4 === '9' ? 'ManufacturedHomeOnLand' : null; }
      break;
    case '10': case '12': usage = 'Commercial'; break;
    case '11': usage = d3 === '4' ? 'Supermarket' : 'RetailStore'; break;
    case '13': usage = 'DepartmentStore'; break;
    case '14': usage = ['4', '5', '6', '7'].includes(d3) ? 'ShoppingCenterRegional' : 'ShoppingCenterCommunity'; break;
    case '15': usage = 'OfficeBuilding'; break;
    case '16': usage = 'FinancialInstitution'; break;
    case '17': usage = d3 === '3' ? 'OpenStorage' : 'ServiceStation'; break;
    case '18': usage = 'AutoSalesRepair'; break;
    case '19': usage = 'HomesForAged'; break;
    case '20': usage = 'Restaurant'; break;
    case '21': usage = d3 === '1' ? 'PrivateHospital' : 'MedicalOffice'; break;
    case '22': usage = ['1', '2', '3'].includes(d3) ? 'RaceTrack' : null; break;
    case '23': usage = 'MortuaryCemetery'; break;
    case '24': usage = 'GolfCourse'; break;
    case '25': usage = ['1', '2', '3'].includes(d3) ? 'Theater' : d3 === '9' ? 'TelecommunicationsFacility' : 'Entertainment'; break;
    case '26': usage = 'Commercial'; break;
    case '27': usage = 'ClubsLodges'; break;
    case '29': usage = d3 === '1' ? 'Commercial' : 'PrivateSchool'; break;
    case '30': case '31': case '32': case '33': case '34': case '35': case '36': usage = 'Industrial'; break;
    case '37': usage = 'Warehouse'; break;
    case '40': usage = 'NurseryGreenhouse'; break;
    case '41': usage = 'Agricultural'; break;
    case '42': usage = 'VineyardWinery'; break;
    case '43': case '44': usage = 'OrchardGroves'; break;
    case '45': case '46': case '49': usage = 'Agricultural'; break;
    case '47': usage = 'GrazingLand'; break;
    case '48': usage = 'ImprovedPasture'; break;
    case '87': usage = R; type = { 1: 'SingleFamily', 3: 'ManufacturedHome', 4: 'ManufacturedHome', 5: 'ManufacturedHome', 9: 'MiscellaneousResidential' }[d3] ?? 'LandParcel'; if (d3 === '1') form = 'SingleFamilyDetached'; break;
    case '85': usage = propertyType === 'RESIDENTIAL' ? R : null; break;
    case '90': usage = d3 === '1' ? 'PrivateHospital' : d3 === '3' || d3 === '4' ? 'MortuaryCemetery' : 'NonProfitCharity'; break;
    case '91': usage = d3 === '2' ? 'PrivateSchool' : d3 === '6' ? 'ClubsLodges' : 'NonProfitCharity'; break;
    case '92': usage = d3 === '9' ? 'PrivateSchool' : 'Church'; break;
    case '94': case '95': case '96': case '97': case '98':
      usage = d3 === '9' ? 'PublicSchool' : d3 === '7' && (u2 === '94' || u2 === '95') ? 'Military' : 'GovernmentProperty';
      if (d3 === '0') type = 'VacantLand'; break;
    default: break;
  }
  return { property_type: type, property_usage_type: usage, structure_form: form, ownership_estate_type: estate, number_of_units_type: units };
}

// Residential Master ExteriorWallMaterial -> [exterior_wall_material_primary, primary_framing_material] (as published).
export const WALL = {
  FS: ['Stucco', 'Wood Frame'], FW: [null, 'Wood Frame'], BP: ['Concrete Block', 'Concrete Block'], BS: ['Stucco', 'Concrete Block'],
  SB: ['Concrete Block', 'Concrete Block'], BK: ['Brick', 'Masonry'], FB: ['Brick', 'Wood Frame'], AD: ['Adobe', 'Masonry'], ST: ['Natural Stone', 'Masonry'],
};
// Residential Master RoofMaterial -> [roof_covering_material, roof_material_type] (as published).
export const ROOF = {
  CT: ['Concrete Tile', 'Concrete'], TL: ['Clay Tile', 'Tile'], BU: ['Built-Up Roof', null], SL: ['Natural Slate', 'Stone'],
  AS: [null, 'Shingle'], AB: [null, 'Shingle'], WO: [null, 'Wood'], MT: [null, 'Metal'], GA: [null, 'Metal'], CO: [null, 'Metal'], RL: [null, null],
};
// Deed type codes whose meaning is certain (as published); the rest stay unmapped.
export const DEED = { WD: 'Warranty Deed', SD: 'Special Warranty Deed', QD: 'Quitclaim Deed', QC: 'Quitclaim Deed', TD: "Trustee's Deed" };
// Commercial Master structure class (Marshall & Swift building classes) -> primary_framing_material.
// A: fireproofed structural steel frame; B: reinforced concrete frame; C: masonry bearing walls; D: wood frame;
// S: pre-engineered metal frame.
export const COMMERCIAL_CLASS = { A: 'Steel Frame', B: 'Poured Concrete', C: 'Masonry', D: 'Wood Frame', S: 'Steel Frame' };

// === BEGIN GENERATED name tables (name-tables.mjs) ===
// From Secured_Master.zip sha256 4766035e0d2628371a8a3ef2ee55df317e3de2e9fa27302851abef86396e8d74: words seen at least 20 times as a first owner's first or last name,
// at least 90% of them in that role. 2271 first names, 5087 last names. Never edit by hand.
const FIRST_NAMES = new Set(`
  AARON ABBY ABDIEL ABELARDO ABHIJIT ABHINAV ABHISHEK ABIGAIL ADA ADALBERTO ADAM ADAN ADELA ADELAIDA ADELE ADELINA
  ADELINE ADILENE ADITYA ADNAN ADOLFO ADRIAN ADRIANA ADRIANNA ADRIANNE ADRIEL ADRIEN ADRIENNE AGNES AGUSTIN AGUSTINA
  AIDA AIDAN AIDE AIDEN AILEEN AIMEE AISHA AJAY AKASH AKSHAY ALAA ALAIN ALAINA ALAN ALANA ALANNA ALBERT ALBERTA
  ALBERTO ALBINA ALBINO ALDO ALEC ALEJANDRA ALEJANDRINA ALEJANDRO ALEKSANDAR ALEKSANDR ALEKSANDRA ALEN ALENA
  ALESSANDRO ALEX ALEXA ALEXANDRA ALEXANDRE ALEXANDRIA ALEXANDRO ALEXANDRU ALEXIA ALEXIS ALFONSO ALFRED ALFREDO ALICE
  ALICIA ALIN ALINA ALISA ALISHA ALISON ALISSA ALLAN ALLYSON ALMA ALONDRA ALVARO ALVIN ALYCIA ALYSIA ALYSON ALYSSA
  AMADA AMAL AMALIA AMANDA AMANDEEP AMBER AMELIA AMIE AMILCAR AMIR AMIT AMMAR AMY ANA ANABEL ANAHI ANASTACIA ANASTACIO
  ANASTASIA ANDRE ANDREA ANDREI ANDRES ANDREW ANDREY ANDRIA ANDRZEJ ANDY ANEL ANGEL ANGELA ANGELICA ANGELINA ANGELINE
  ANGELIQUE ANGELITA ANGIE ANH ANIBAL ANIL ANISSA ANITA ANKIT ANKUR ANN ANNA ANNE ANNETTE ANNIE ANNMARIE ANTHONY
  ANTOINE ANTOINETTE ANTONIA ANTONIO ANUJ APRIL ARACELI ARACELY ARAM ARASH ARAVIND ARCELIA ARELI ARELY ARGELIA ARI
  ARIANA ARIANNA ARIC ARIEL ARIELLE ARISTEO ARLEN ARLENE ARMAND ARMANDO ARMIDA ARMIN ARMY ARNE ARNOLDO ARNULFO ARRON
  ART ARTEMIO ARTHUR ARTUR ARTURO ARUN ARVIND ASCENCION ASHA ASHISH ASHLEE ASHLEIGH ASHLEY ASHLYN ASHOK ASHWIN
  ASSEMBLY ASTRID AT ATHENA ATTILA ATUL AUBREY AUDRA AUDREY AUGUSTO AURA AUREL AURELIA AURELIANO AURELIO AURORA AUTUMN
  AVA AVINASH AVTAR AXEL AYMAN AZUCENA BABAK BARBARA BASHAR BASIL BASSAM BEATRICE BEATRIZ BEAU BECKY BEI BELEN BELINDA
  BEN BENIGNO BENITA BENITO BENJAMIN BENNIE BENNY BERENICE BERNADETTE BERNARDO BERNICE BERNIE BERTHA BETH BETHANY
  BETSY BETTE BETTINA BETTY BEVERLEY BEVERLY BHARAT BIANCA BICH BIJAN BILL BILLY BIN BINH BLANCA BO BOB BOBBI BOBBIE
  BOBBY BONITA BONNIE BONNY BRAD BRADLY BRANDEN BRANDI BRANDIE BRANDON BRANDY BRAULIO BRAYAN BRAYDEN BREANNA BREANNE
  BREE BRENDA BRENDAN BRENDON BRENNA BRENT BRENTON BRET BRETT BRIAN BRIANA BRIANDA BRIANNA BRIANNE BRIDGET BRIDGETTE
  BRIGITTE BRISA BRITNEY BRITTANI BRITTANY BRITTNEY BRITTNI BRUCE BRYAN BRYANNA BRYCE BRYON BUDDY BULMARO BYRON CADEN
  CAITLIN CAITLYN CALEB CALLIE CAMILLE CANDACE CANDICE CANDIDO CANDY CARA CAREN CARI CARINA CARISSA CARL CARLA CARLENE
  CARLIE CARLOS CARLY CARMELA CARMELITA CARMELO CARMEN CARMINE CAROL CAROLE CAROLINA CAROLINE CAROLYN CARRIE CARYN
  CASANDRA CASSANDRA CASSIE CATALINA CATARINO CATHERINE CATHLEEN CATHRYN CATHY CATRINA CAYLA CDC CECELIA CECILIA
  CECILIO CEDRIC CELENE CELESTE CELIA CELINA CELSO CESAR CHAD CHAITANYA CHANEL CHANTAL CHANTEL CHARANJIT CHARITY
  CHARLENE CHARLES CHARLIE CHARLOTTE CHARMAINE CHAZ CHELSEA CHELSEY CHELSIE CHERI CHERIE CHERYL CHET CHETAN CHEYENNE
  CHIH CHLOE CHRIS CHRISTA CHRISTI CHRISTIAN CHRISTIANA CHRISTIN CHRISTINA CHRISTINE CHRISTOPHER CHRISTOS CHRYSTAL
  CHUCK CIARA CIERRA CINDI CINDY CINTHIA CINTHYA CIRILO CIRO CLAIRE CLARA CLARENCE CLARICE CLARISSA CLAUDE CLAUDETTE
  CLAUDIA CLAUDINE CLEO CLIFF CLINIC CLINT CLINTON CLYDE COBY CODY COLEEN COLETTE COLLEEN COLLIN COLTEN CONNIE CONOR
  CONRADO CONSERVANCY CONSTANCE CONSUELO CORA COREY CORI CORINA CORINNE CORNEL CORNELIA CORRINA CORRINE CORTNEY CORY
  CRIS CRISTAL CRISTIAN CRISTINA CRISTOBAL CRISTOPHER CRISTY CRYSTAL CUAUHTEMOC CUONG CURT CYNDI CYNTHIA CYRIL
  DAGOBERTO DAISY DAKOTA DALE DALIA DALILA DALLIN DAMARIS DAMIEN DAMION DAMON DAN DANA DANAE DANE DANETTE DANI DANIA
  DANICA DANIEL DANIELA DANIELLA DANIELLE DANILO DANNIE DANNY DANTE DAPHNE DARCI DARCIE DARCY DAREN DARIA DARIEN DARIN
  DARIO DARIUS DARIUSZ DARLA DARLENE DARON DARREL DARRELL DARREN DARRIN DARRYL DARWIN DARYL DAT DAVE DAVID DAWN DAWNA
  DAYANA DAYNA DAYSI DEANA DEANN DEANNA DEANNE DEBBIE DEBORA DEBORAH DEBRA DEENA DEEPAK DEIDRA DEIDRE DEIRDRE DEISY
  DEJAN DELBERT DELFINA DELIA DELMAR DELORES DEMETRIO DEMETRIUS DENA DENICE DENIS DENISE DENISSE DENNIS DER DEREK
  DERICK DERIK DERRICK DESIRAE DESIREE DESTINY DEVAN DEVEN DEVIN DEVON DEVYN DEWAYNE DIANA DIANE DIANNA DIANNE DIEGO
  DILIP DINA DINESH DINO DIRK DIVYA DIXIE DMITRIY DOLORES DOMENIC DOMINGA DOMINIC DOMINICK DOMINIQUE DON DONA
  DONACIANO DONALD DONN DONNA DONNIE DONNY DORA DOREEN DORENE DORIS DOROTHEA DOROTHY DOUG DOUGLAS DRAGAN DUANE DUC
  DULCE DUNG DUSAN DUSTIN DUSTY DUY DWAYNE DWIGHT DYLAN EAK EBONY ED EDDIE EDGAR EDGARD EDGARDO EDILBERTO EDIN EDITH
  EDMUND EDMUNDO EDNA EDUARD EDUARDO EDWARD EDWARDO EDWIN EDWINA EDY EFRAIN EFREN EHAB EILEEN ELADIO ELAINE ELBA ELDA
  ELDON ELEANOR ELEAZAR ELENA ELEUTERIO ELI ELIANA ELIAZAR ELIDA ELIEZER ELIGIO ELIJAH ELIO ELISA ELISABETH ELISE
  ELISEO ELISSA ELIZA ELIZABETH ELLA ELLEN ELLIE ELMA ELODIA ELOISA ELOY ELSA ELSIE ELVA ELVIA ELVIN ELVIRA ELVIS
  ELYSE EMA EMAD EMANUEL EMEKA EMELY EMIGDIO EMIL EMILE EMILIA EMILIANO EMILIE EMILIO EMILY EMIR EMMA EMMANUEL ENEDINA
  ENRIQUE EPIFANIO ERACLIO ERASMO ERIBERTO ERIC ERICA ERICH ERICK ERICKA ERIK ERIKA ERIN ERLINDA ERMA ERNEST ERNESTINA
  ERNESTINE ERNESTO ERNIE ERROL ESEQUIEL ESMERALDA ESPERANZA ESTEBAN ESTEFANIA ESTELA ESTELLA ESTELLE ESTEVAN ESTHER
  ETHAN ETHEL EUGENE EUGENIA EUGENIO EULALIO EUN EUNICE EUSEBIO EVA EVAN EVANGELINA EVANGELINE EVARISTO EVELIA EVELIN
  EVELYN EVER EVERARDO EWA EZEKIEL EZEQUIEL EZRA FABIO FABIOLA FADI FARHAD FARSHID FARZAD FATIMA FAUSTINO FELICIA
  FELICITAS FELIPA FELIPE FERMIN FERNANDA FERNANDO FIDEL FIDELIA FIDENCIO FILEMON FILIBERTO FIRAS FLAVIO FLOR
  FLORENCIO FLORENTINO FLORIN FNU FOR FRANCES FRANCESCA FRANCESCO FRANCINE FRANCISCA FRANCISCO FRANK FRANKIE FRANKY
  FRANSISCO FRED FREDDIE FREDDY FREDERIC FREDI FREDRIC FREDY GABINO GABRIEL GABRIELA GABRIELLA GABRIELLE GAIL GALEN
  GAMALIEL GARETH GARRET GARRY GARTH GARY GAURAV GAYLA GAYLE GENA GENARO GENE GENESIS GENEVA GENEVIEVE GENOVEVA GEOFF
  GEOFFREY GEORGE GEORGETTE GEORGIA GEORGINA GERALD GERALDINE GERARDO GERI GERRI GERTRUDE GHASSAN GHEORGHE GIANCARLO
  GIANNA GIGI GILBERTO GILDA GILDARDO GILLIAN GINA GINGER GINO GIOVANNA GIOVANNI GIRISH GISELA GISELLE GIUSEPPE GLADIS
  GLADYS GLEN GLENDA GLORIA GONZALO GORAN GRACIE GRACIELA GRECIA GREG GREGGORY GREGORIA GREGORIO GREGORY GRETA
  GRETCHEN GRICELDA GRISELDA GUADALUPE GUILLERMINA GUILLERMO GUNNAR GURPREET GUS GUSTAVO GWEN GWENDOLYN HAE HAI HAL
  HALLIE HANH HARISH HAROLD HARRIET HARRY HAYDEE HAYLEY HEALTH HEALTHCARE HEATHER HEBER HECTOR HEIDI HELEN HELENA
  HELENE HELGA HELMUT HENRI HERIBERTO HERLINDA HERMELINDA HERMINIA HERMINIO HERNAN HIEN HIEU HIGINIO HILARIO HILARY
  HILDA HILLARY HIMANSHU HIRAM HOLLI HOLLIE HOLLY HOMERO HORACIO HORTENCIA HOSSEIN HUE HUGH HUGO HUMBERTO HUONG HUY
  HYRUM HYUNG IAN IDA IGNACIO IGOR II ILDEFONSO ILEANA ILENE ILIA ILIANA ILYA IMAD IMELDA INDERJIT INES INEZ INGRID
  IOAN IOANA IONEL IRA IRENE IRFAN IRINA IRIS IRMA ISABEL ISABELLA ISABELLE ISAI ISAIAH ISAIAS ISELA ISIDRO ISMAEL
  ISRAEL ITZEL IVAN IVETTE IVONNE JACE JACK JACKIE JACKLYN JACKY JACLYN JACOB JACQUE JACQUELINE JACQUELYN JADE JADEN
  JAE JAIME JAIMIE JAIRO JAKE JALAL JALEN JAMAL JAMES JAMEY JAMI JAMIE JAN JANA JANAE JANE JANEEN JANEL JANELL JANELLE
  JANET JANETH JANETTE JANICE JANIE JANINA JANINE JANNA JAQUELINE JARED JAROD JARRED JARROD JASMIN JASMINE JASON
  JATINDER JAVIER JAY JAYDEN JAYNE JAYSON JAZMIN JAZMINE JEAN JEANA JEANETTE JEANIE JEANINE JEANNA JEANNE JEANNETTE
  JEANNIE JEANNINE JED JEFF JEFFEREY JEFFERY JEFFREY JEFFRY JELENA JEMMY JENIFER JENNA JENNIE JENNIFER JENNY JENS
  JERALD JEREMIAH JEREMY JERI JERMAINE JEROD JEROLD JEROMY JERRI JERROD JERROLD JERRY JERZY JESSE JESSI JESSICA JESSIE
  JESUS JEWEL JIAN JIE JILL JILLIAN JIM JIMMIE JIMMY JITENDRA JO JOAN JOANA JOANN JOANNA JOANNE JOAO JOAQUIN JOCELYN
  JODI JODIE JODY JOE JOEL JOELLE JOEY JOHAN JOHANA JOHANNA JOHN JOHNATHAN JOHNATHON JOHNNA JOHNNIE JOHNNY JOLEEN
  JOLENE JON JONAH JONATHAN JONATHON JONI JORDYN JORGE JOSE JOSEF JOSEFA JOSEFINA JOSELYN JOSEPH JOSEPHINE JOSH JOSHUA
  JOSIAH JOSIE JOSUE JOVAN JOVITA JOZEF JR JUAN JUANA JUANITA JUDDSON JUDI JUDITH JUDY JULIA JULIAN JULIANA JULIANN
  JULIANNA JULIANNE JULIE JULIET JULIETA JULIETTE JULIO JULISSA JUNE JUSTIN JUSTINA JUSTINE JUSTO JUVENAL JUVENTINO KA
  KACEY KADEN KAILA KAILEY KAITLIN KAITLYN KALEB KALI KAMERON KAMI KAMRAN KARA KARAN KAREN KARI KARIE KARIN KARINA
  KARISSA KARL KARLA KAROL KARRIE KARTHIK KARYN KASEY KASSANDRA KATE KATELYN KATELYNN KATHARINE KATHERINE KATHERYN
  KATHI KATHIE KATHLEEN KATHRINE KATHRYN KATHY KATIA KATIE KATRINA KATY KAYLA KAYLEE KEELY KEISHA KEITH KELLI KELLIE
  KELSIE KELVIN KEN KENDAL KENDRA KENIA KENNETH KENTON KENYA KERI KERMIT KERRI KERRIE KERRY KEVEN KEVIN KHANH KHOA
  KIET KIMBERLEE KIMBERLEY KIMBERLY KIN KIP KIRA KIRAN KIRSTEN KIRSTIN KIRT KIT KITTY KODY KOLBY KONSTANTINOS KOREY
  KORI KORY KRAIG KRIS KRISHNA KRISTA KRISTAL KRISTEN KRISTI KRISTIAN KRISTIE KRISTIN KRISTINA KRISTINE KRISTOFER
  KRISTOFFER KRISTOPHER KRISTY KRISTYN KRYSTAL KRYSTLE KRYSTYNA KRZYSZTOF KUNAL KURT KURTIS KYLA KYLE KYLEE KYLER
  KYLIE KYRA KYUNG LAITH LAKSHMI LAMPE LANA LANCE LANI LANNY LARISA LARISSA LARRY LARS LASZLO LATOYA LAURA LAUREL
  LAUREN LAURENCE LAURI LAURIE LAVERNE LAVONNE LAYLA LC LEAH LEANN LEANNA LEANNE LEEANN LEIF LEILA LEILANI LEMUEL LEN
  LENA LENIN LENNY LENORA LENORE LEOBARDO LEONA LEONARDO LEONEL LEONOR LEOPOLDO LES LESA LESLEY LESLIE LESLY LETICIA
  LIA LIAM LIANA LIBRADO LIDIA LILA LILI LILIA LILIAN LILIANA LILLIAN LILY LINA LINDA LINH LIONEL LISA LISBETH LISETTE
  LISSETTE LIZ LIZA LIZBETH LIZET LIZETH LIZETTE LOAN LOIS LOLITA LON LONNIE LONNY LORA LORAINE LOREN LORENA LORENE
  LORENZA LORETTA LORI LORIE LORIN LORNA LORNE LORRAINE LORRI LORRIE LOS LOUIS LOUISE LOURDES LUANN LUCIA LUCIAN
  LUCIANA LUCILA LUCILLE LUCINDA LUCY LUIGI LUIS LUISA LUPE LUPITA LUZ LYDIA LYN LYNDA LYNDON LYNDSEY LYNETTE LYNNE
  LYNNETTE MABEL MACARIO MADELEINE MADELINE MADELYN MADHU MADONNA MAE MAGALI MAGALY MAGDALENA MAGGIE MAHESH MAIRA
  MAJID MAKAYLA MAKENNA MAKENZIE MALGORZATA MANDI MANDY MANFRED MANISH MANNY MANOJ MANUEL MANUELA MARBELLA MARC MARCEL
  MARCELA MARCELINA MARCELINO MARCELLA MARCELO MARCI MARCIA MARCIE MARCO MARCOS MAREN MARGARET MARGARITA MARGARITO
  MARGIE MARGO MARGOT MARGUERITE MARI MARIA MARIAH MARIAM MARIAN MARIANA MARIANNA MARIANNE MARIBEL MARIBETH MARICELA
  MARICRUZ MARIE MARIEL MARIELA MARILYN MARINA MARIO MARISA MARISELA MARISOL MARISSA MARITZA MARIUS MARIUSZ MARJORIE
  MARK MARLA MARLEN MARLENA MARLENE MARLO MARLON MARLYN MARNIE MARSHA MARSHAL MARTA MARTHA MARTINA MARVIN MARWAN MARY
  MARYAM MARYANN MARYANNE MARYBETH MARYLOU MATHEW MATILDE MATT MATTHEW MAURA MAUREEN MAURICE MAURICIO MAURILIO MAX
  MAXIMILIAN MAXIMILIANO MAXIMINO MAXIMO MAXINE MAYANK MAYELA MAYRA MAZEN MD MEAGAN MEAGHAN MEARDI MEG MEGAN MEGHAN
  MEHDI MEHRDAD MEL MELANIE MELBA MELINA MELINDA MELISA MELISSA MELODIE MELODY MERCEDES MERCY MERLE MERLIN MERVIN
  MERYL MI MIA MICAELA MICAH MICHAEL MICHAELA MICHEAL MICHELE MICHELLE MIGUEL MIHAI MIKAELA MIKAYLA MIKE MILAGROS
  MILDRED MINDY MINERVA MINH MIRCEA MIREYA MIRIAM MIRKO MIRNA MIROSLAV MIRTHA MISAEL MISTY MITCH MITZI MODESTO MOHAMAD
  MOHAMMAD MOHIT MOISES MOLLIE MOLLY MONA MONICA MONIKA MONIQUE MONSERRAT MONTY MUKESH MY MYNOR MYRA MYRIAM MYRNA
  MYRON NABEEL NABIL NADA NADIA NADINE NAI NALLELY NAN NANCI NANCY NANETTE NAOMI NARENDRA NARESH NATALIA NATALIE
  NATALY NATALYA NATASHA NATE NATHALIE NATHAN NATHANAEL NATHANIAL NATHANIEL NAVEEN NAVID NAYELI NED NEDA NEERAJ
  NEFTALI NEHA NEIL NELLIE NELLY NEREIDA NEREYDA NESTOR NGA NGHIA NGOC NHUNG NICHOLAS NICHOLAUS NICHOLE NICK NICKOLAS
  NICO NICOLA NICOLAE NICOLAS NICOLE NICOLETTE NICOLLE NIDIA NIGEL NIKHIL NIKI NIKITA NIKKI NIKOLA NIKOLAS NILESH NIMA
  NINA NINOS NISHA NITIN NOAH NOELLE NOEMI NOHEMI NOLA NOLBERTO NORA NORBERT NORBERTO NOREEN NORMA NUBIA OANH OBDULIA
  OBED OCTAVIO OFELIA OLEG OLEGARIO OLGA OLIVIA OMAR ORALIA OREN ORVILLE OSAMA OSBALDO OSCAR OSVALDO OSWALDO OTILIA
  OTONIEL PABLO PALOMA PAM PAMELA PANKAJ PAOLA PAOLO PAT PATRICE PATRICIA PATRICK PATSY PATTY PAUL PAULA PAULETTE
  PAULINA PAULINE PAULO PAVAN PAVEL PAWEL PAYAM PEDRO PEGGY PENELOPE PENNY PERLA PETAR PETE PETER PETRA PETRU PHAT
  PHIL PHILIP PHILIPPE PHILLIP PHOEBE PHONG PHUC PHUOC PHUONG PHYLLIS PIOTR POINT POLLY POOJA PORFIRIO PRADEEP
  PRASHANT PRAVEEN PRIMITIVO PRISCILLA PRIYA PRIYANKA QIANG QING QUANG QUENTIN QUINCY QUINTIN QUOC QUYEN QUYNH RACHAEL
  RACHEL RACHELLE RAED RAFAEL RAFAELA RAFI RAHUL RAJEEV RAJENDRA RAJESH RAJIV RAKESH RALPH RAMI RAMIRO RAMON RAMONA
  RAMSES RANDA RANDAL RANDI RANDY RAOUL RAQUEL RAUL RAVI RAVINDER RAVINDRA RAYMOND RAYMUNDO REANNA REBECA REBECCA
  REBEKAH REFUGIO REGGIE REGINA REGINALD REGINALDO REINALDO RENA RENAE RENATA RENATO RENE RENEE REUBEN REX REYMUNDO
  REYNALDO RHETT RHIANNON RHODA RHONDA RICARDO RICHARD RICHELLE RICK RICKI RICKIE RICKY RIGOBERTO RIKKI RITA RITO
  RIVER ROB ROBBIE ROBBIN ROBBY ROBERT ROBERTA ROBERTO ROBIN ROBYN ROCHELLE ROCIO ROCKY RODGER RODNEY RODOLFO RODRIGO
  ROGELIO ROGER ROHIT ROJELIO ROLANDO ROMA ROMELIA ROMMEL ROMUALDO ROMULO RON RONALD RONALDO RONDA RONI RONNIE RONNY
  RORY ROSA ROSALBA ROSALIA ROSALIE ROSALINA ROSALIND ROSALINDA ROSALIO ROSALVA ROSANNA ROSANNE ROSAURA ROSEANN
  ROSEANNA ROSEANNE ROSEMARIE ROSEMARY ROSENDO ROSIE ROSITA ROWENA ROXANA ROXANE ROXANNA ROXANNE RUBEN RUDY RUFINO RUI
  RUSSEL RUSTIN RUSTY RUTH RYLEE RYNE SABAH SABINA SABINO SABRINA SACHIN SADIE SAI SAL SALINA SALLIE SALLY SALVADOR
  SALVATORE SAM SAMANTHA SAMEER SAMER SAMI SAMIR SAMIRA SAMMY SAMUEL SANDEEP SANDI SANDRA SANDRO SANDY SANJAY SANJEEV
  SANTHOSH SANTOSH SARA SARAH SARAHI SARAI SARGON SASHA SATHISH SATINDER SATISH SATYA SAUL SAUNDRA SAURABH SAVANNA
  SAVANNAH SCOT SEAN SELENA SELENE SELINA SERENA SERGE SERGEY SERGIO SERVANDO SETH SEUNG SEVERIANO SEVERO SEYED SHAD
  SHAHRAM SHAILESH SHAINA SHANA SHANDA SHANE SHANNA SHARI SHARLENE SHARON SHARRON SHARYN SHAUN SHAUNA SHAWN SHAWNA
  SHAYLA SHAYNA SHAYNE SHEENA SHEILA SHELBY SHELIA SHELLI SHELLIE SHELLY SHEREE SHERI SHERRI SHERRIE SHERRY SHERYL
  SHILPA SHIRLEY SHIVA SHON SHUO SHYAM SIDDHARTH SIDNEY SIGIFREDO SILVANO SILVESTRE SILVIA SIMEON SIMONA SINA SIOBHAN
  SIVA SIXTO SKYLAR SKYLER SOCORRO SOFIA SONDRA SONIA SONJA SONNY SONYA SOPHIA SOPHIE SORIN SRIKANTH SRINIVAS
  SRINIVASA STACEY STACI STACIA STACIE STACY STAN STANISLAW STEFANIE STEPHANIE STEPHANY STEPHEN STEVAN STEVE STEVEN
  STEVIE SUBHASH SUDHEER SUE SUFIAN SUMINDER SUMIT SUNIL SUNNY SURESH SURINDER SURYA SUSAN SUSANA SUSANNA SUSANNE
  SUSHIL SUSIE SUZAN SUZANNA SUZANNE SUZETTE SVETLANA SYDNEY SYLVIA SYLVIE TABITHA TAD TAMARA TAMERA TAMI TAMMI TAMMIE
  TAMMY TAMRA TANIA TANISHA TANYA TARA TAREK TARYN TASHA TATIANA TATYANA TAWNY TED TEDDY TEODORO TERA TERENCE TERESA
  TERESITA TERESO TERI TERRA TERRANCE TERRENCE TERRI TERRIE TERRY TESSA THAD THADDEUS THALIA THANH THAO THELMA
  THEODORE THERESA THERESE THI THIEN THINH THONG THU THUAN THUY TIA TIANA TIBERIU TIFFANI TIFFANY TIM TIMMY TIMOTEO
  TIMOTHY TINA TOAN TOBY TOD TODD TOMAS TOMASA TOMASZ TOMMIE TOMMY TONI TONIA TONJA TONY TONYA TORI TORY TRACE TRACEY
  TRACI TRACIE TRACY TRAVIS TRENTON TREVER TREVOR TREY TRI TRICIA TRINA TRIPTI TRISHA TRISTEN TROY TRUDY TRUNG TUAN
  TUYEN TUYET TWYLA TY TYLER TYLOR TYRONE UBALDO UDAY ULISES ULYSSES UNLIMITED URIEL URSULA VALARIE VALENTINA VALERIA
  VALERIE VAMSHI VAMSI VANESSA VARUN VASILE VELIA VELMA VENANCIO VENKATA VENKATESH VERLE VERN VERONICA VI VIANEY
  VICENTE VICKI VICKIE VICKY VICTOR VICTORIA VIET VIJAY VIJAYA VIKAS VIKKI VIKRAM VILMA VINAY VINCE VINCENTE VINCENZO
  VINOD VIOLET VIOLETA VIOREL VIRGILIO VIRGINIA VIRIDIANA VISHAL VISHNU VITALY VITO VIVEK VIVIAN VIVIANA VLADIMIR VY
  WAEL WALEED WALLY WANDA WAYNE WENDI WENDY WES WESLEY WILBERT WILFRED WILFREDO WILLIAM WILLIE WILLY WILMA WOJCIECH
  XAVIER XIAOMAO XIN XIOMARA XOCHITL XUAN YADIRA YAJAIRA YAKOV YANET YANIRA YARA YASIR YASMIN YAZMIN YELENA YESENIA
  YESICA YESSENIA YESSICA YOGESH YOLANDA YULIANA YURI YURIDIA YURIY YVETTE YVONNE ZACH ZACHARIAH ZACHARY ZACHERY
  ZACKARY ZACKERY ZAID ZAINAB ZANE ZBIGNIEW ZEFERINO ZENAIDA ZENON ZHI ZIAD ZOE ZOILA ZOLTAN ZONG ZORAN ZULEMA
`.split(/\s+/).filter(Boolean));
const LAST_NAMES = new Set(`
  ABARCA ABBASI ABBATE ABBOTT ABELL ABERNATHY ABEYTA ABNEY ABRAMS ABRAMSON ABREGO ABREU ACEDO ACERO ACEVEDO ACEVES
  ACKERMAN ACKLEY ACOSTA ACUNA ADAIR ADAME ADAMS ADAMSON ADCOCK ADDINGTON ADELMAN ADKINS ADLER AGARWAL AGEE AGGARWAL
  AGNEW AGRAWAL AGUAYO AGUERO AGUIAR AGUILA AGUILAR AGUILERA AGUIRRE AHERN AHN AHONEN AHRENS AHUMADA AIELLO AIKEN
  AINSWORTH AISPURO AKERS AKIN AKINS ALAM ALANIS ALANIZ ALARCON ALATORRE ALBANESE ALBER ALBERS ALBERTS ALBERTSON
  ALBRECHT ALBRIGHT ALCALA ALCANTAR ALCANTARA ALCARAZ ALCAZAR ALCOCER ALCORN ALDACO ALDAMA ALDANA ALDAY ALDERETE
  ALDERSON ALDRETE ALDRICH ALDRIDGE ALEGRIA ALEJANDRE ALEMAN ALFARO ALFORD ALGER ALICEA ALLARD ALLEY ALLRED ALMAGUER
  ALMANZA ALMARAZ ALMAZAN ALMEIDA ALMONTE ALTAMIRANO ALTER ALTMAN ALVARADO ALVAREZ ALVES ALVIDREZ ALVILLAR ALZUBIDI
  AMARILLAS AMARO AMATO AMAVISCA AMAVIZCA AMAYA AMBRIZ AMES AMEZCUA AMEZQUITA AMPARAN ANAYA ANCHONDO ANDAZOLA ANDERSEN
  ANDERSON ANDRADE ANDRESEN ANDREWS ANDRUS ANGELL ANGLE ANGLIN ANGUIANO ANGULO ANTILLON ANTUNEZ APARICIO APODACA
  APONTE APPEL APPLEGATE AQUINO ARAGON ARAIZA ARAMBULA ARANA ARANDA ARAUJO ARBALLO ARBIZU ARBUCKLE ARCE ARCHER
  ARCHULETA ARCINIEGA ARECHIGA ARELLANES ARELLANO ARENA ARENAS AREVALO ARGUELLO ARGUETA ARIAS ARISMENDEZ ARIZMENDI
  ARJONA ARMAS ARMENDARIZ ARMENTA ARMIJO ARMOUR ARMSTEAD ARMSTRONG ARNDT ARNESON ARNETT ARORA AROS ARREDONDO ARREGUIN
  ARREOLA ARRIAGA ARRIETA ARRINGTON ARRIOLA ARROYO ARSENAULT ARTEAGA ARVAYO ARVISO ARVIZO ARVIZU ARZATE ARZOLA
  ASCENCIO ASH ASHBY ASHCRAFT ASHCROFT ASHFORD ASHWORTH ASTON ASTORGA ATAYDE ATCHISON ATENCIO ATHERTON ATKINS ATKINSON
  ATWATER ATWOOD AUER AUERBACH AULT AVALOS AVELAR AVENA AVENDANO AVILA AVILES AVILEZ AVINA AVITIA AWAD AWSIENKO AWVE
  AYALA AYERS AYIYI AYON AYOUB AYRES AZEVEDO BABB BABBITT BABCOCK BACA BACHMAN BACKUS BACON BADER BADGER BADILLA
  BADILLO BAE BAER BAEZ BAEZA BAGBY BAGLEY BAHENA BAHR BAILON BAIN BAIR BAIRD BAKER BAKHSHI BAKKE BAKKEN BALDENEGRO
  BALDERAS BALDERRAMA BALDONADO BALDWIN BALES BALL BALLARD BALLESTEROS BANDA BANDI BANDIN BANERJEE BANKER BANKS BANNER
  BANNON BANSAL BANTA BANUELOS BARAJAS BARAKAT BARAN BARBA BARBEE BARBER BARBOSA BARBOZA BARCELO BARCENAS BARCLAY
  BARDEN BARE BARELA BARGER BARKER BARKLEY BARLOW BARNARD BARNES BARNETT BARNHART BARNUM BAROCIO BARONE BARONI BARR
  BARRAGAN BARRANCO BARRAZA BARRERA BARRERAS BARRIENTOS BARRIGA BARRIOS BARRON BARROW BARTELS BARTH BARTLETT BARTZ
  BASHAM BASS BASSETT BASTIAN BATCHELOR BATEMAN BATES BATISTA BATRES BATTAGLIA BATTLE BAUER BAUGH BAUGHMAN BAUM BAUMAN
  BAUMANN BAUMGARTNER BAUTISTA BAXTER BAYER BAYLESS BAYNE BAYS BAZAN BEACH BEADLE BEAL BEALE BEALL BEALS BEAM BEAN
  BEAR BEARD BEARDEN BEARDSLEY BEASLEY BEATTIE BEATTY BEATY BEAUCHAMP BEAUDOIN BEAUDRY BEAULIEU BEAUMONT BEAVER
  BECERRA BECK BECKER BECKETT BECKHAM BECKMAN BECKSTEAD BECKWITH BEEBE BEEMAN BEER BEERS BEESON BEGAY BEGLEY BEHNKE
  BEHRENS BEJAR BEJARANO BELANGER BELCHER BELISLE BELL BELLAMY BELLO BELLOWS BELMONTE BELT BELTRAN BENALLY BENAVIDES
  BENAVIDEZ BENCOMO BENDER BENHAM BENITES BENITEZ BENNER BENNETT BENSON BENTLEY BENTZ BENZ BERBER BERG BERGE BERGEN
  BERGER BERGERON BERGESON BERGLUND BERGMAN BERGQUIST BERGSTROM BERK BERMAN BERMUDEZ BERNAL BERNARDI BERNER BERNHARDT
  BERNIER BERNS BERNSTEIN BERRELLEZA BERRIOS BERRY BERRYMAN BERTSCH BERUMEN BEST BETANCOURT BETTENCOURT BETTS BETZ
  BEVERIDGE BEYER BHAKTA BHARGAVA BHAT BHATIA BHATT BHATTI BIANCHI BICKEL BIDDLE BIEBER BIERMAN BIGELOW BIGGS BIGLER
  BILLINGS BILLINGSLEY BILLS BINDER BINGHAM BIRCH BIRD BIRK BIRMINGHAM BIRNBAUM BISHOP BITTNER BIXLER BLACK BLACKBURN
  BLACKFORD BLACKMAN BLACKWELL BLAKELY BLAKEY BLAKLEY BLANCAS BLANCHARD BLANCO BLAND BLANK BLANKENSHIP BLANTON BLAU
  BLAYLOCK BLEDSOE BLEVINS BLISS BLOCK BLODGETT BLOMQUIST BLOOM BLOOMER BLOUNT BLUE BLUM BLUNT BLUTH BOARDMAN
  BOBADILLA BOBBITT BOCANEGRA BOCK BODE BODEN BODINE BODNAR BOEHM BOETTCHER BOGART BOGGS BOHN BOJORQUEZ BOLAND BOLANOS
  BOLDEN BOLEN BOLES BOLIN BOLLE BOLLINGER BOLTON BOND BONE BONHAM BONILLA BONNELL BONNER BOONE BOOTH BOOTHE BORBOA
  BORBON BORDEN BOREN BORG BORGES BORGMAN BORING BORJA BORN BORQUEZ BORREGO BORUNDA BOS BOSCH BOSLEY BOSS BOSTWICK
  BOSWELL BOTELLO BOUCHARD BOUCHER BOUDREAU BOUNDS BOURGEOIS BOURNE BOURQUE BOWDEN BOWEN BOWER BOWERS BOWLES BOWLIN
  BOWLING BOWMAN BOWSER BOWYER BOX BOYCE BOYER BOYLE BOYLES BRAATEN BRACAMONTE BRACAMONTES BRACKEN BRADBURY BRADSHAW
  BRAGG BRAMBILA BRANCH BRAND BRANDENBURG BRANHAM BRANNAN BRATCHER BRATTON BRAUER BRAUN BRAVO BRAY BRAZIL BRECEDA
  BREEN BREMER BRENNER BREUER BREWER BREWSTER BRICENO BRIDGE BRIDGES BRIGGS BRIGHT BRILL BRIMHALL BRINK BRINKERHOFF
  BRINKLEY BRINKMAN BRINTON BRIONES BRISCOE BRISENO BRITO BROADBENT BROCKMAN BROGDON BROMLEY BROOKS BROPHY BROUGHTON
  BROWER BROWN BROWNE BROWNELL BROWNING BROWNLEE BROYLES BRUBAKER BRUMFIELD BRUNER BRUNK BRUNNER BRUNS BRUNSON BRUSH
  BUCHANAN BUCHER BUCHHOLZ BUCKINGHAM BUCKLES BUCKLEY BUCKMAN BUCKNER BUELL BUELNA BUENO BUENROSTRO BUETTNER
  BUFFINGTON BUGARIN BUI BULL BULLARD BULLOCK BUNCH BUNDY BUNGER BUNKER BUNN BUNTING BURBANK BURCH BURCIAGA BURDEN
  BURDICK BURGE BURGENER BURGER BURGESS BURGOS BURK BURKE BURKETT BURKHART BURKHOLDER BURKS BURLESON BURNETT BURNHAM
  BURNS BURNSIDE BURR BURRELL BURRIS BURROUGHS BURROWS BURRUEL BURSON BURWELL BUSBY BUSCH BUSH BUSHMAN BUSHNELL
  BUSHONG BUSS BUSTAMANTE BUSTILLOS BUSTOS BUTCHER BUTLER BUTTERFIELD BUTTERY BUTTON BUTTS BUXTON BYBEE BYERS BYRD
  BYRNE BYRNES BYUN CABALLERO CABANILLAS CABRAL CABRALES CABRERA CACERES CADENA CADY CAGLE CAHILL CAHOON CALABRESE
  CALDER CALDERA CALDERON CALDWELL CALHOUN CALKINS CALL CALLAGHAN CALLAHAN CALLAWAY CALLEJAS CALLEROS CALLES CALLOWAY
  CALVERT CALVILLO CALVO CALZADA CAMACHO CAMARENA CAMARGO CAMARILLO CAMPA CAMPANA CAMPBELL CAMPILLO CAMPION CAMPOS
  CAMPOY CAMPUZANO CANADA CANALES CANAS CANCHOLA CANEZ CANFIELD CANIZALES CANNING CANNON CANO CANTOR CANTRELL CANTU
  CAO CAPPS CAPUTO CARAVEO CARBAJAL CARBONE CARD CARDEN CARDENAS CARDIEL CARDONA CARDOSO CARDOZA CARILLO CARINO
  CARLISLE CARLON CARLSON CARMAN CARMICHAEL CARMODY CARMONA CARNAHAN CARNES CARNEY CARO CARPENTER CARPIO CARR CARRANZA
  CARRASCO CARRAZCO CARRENO CARREON CARRERA CARRETO CARRILLO CARRION CARRIZOZA CARTAGENA CARTWRIGHT CARTY CARUSO
  CARVAJAL CARVALHO CARVER CASANOVA CASAREZ CASAS CASE CASILLAS CASON CASTANEDA CASTANO CASTANON CASTEEL CASTELLANO
  CASTELLANOS CASTELLON CASTELO CASTILLO CASTLE CASTORENA CASTREJON CASTRO CASWELL CATALAN CATANO CATES CAUDILLO
  CAVANAGH CAVANAUGH CAVAZOS CAVE CAZARES CAZAREZ CEBALLOS CECENA CEDILLO CEJA CELAYA CELIS CENICEROS CENTENO CEPEDA
  CERDA CERECERES CERNA CERON CERVANTES CERVANTEZ CHACON CHAFFEE CHAFFIN CHAGOLLA CHAHAL CHAIDEZ CHAIREZ CHALLA
  CHAMBERLAIN CHAMBERLIN CHAMBERS CHAMPAGNE CHAMPION CHAN CHAND CHANEY CHANG CHAPA CHAPARRO CHAPIN CHAPLIN CHAPMAN
  CHAPPELL CHARLTON CHASTAIN CHATHAM CHATTERJEE CHAUDHRY CHAUHAN CHAVARIN CHAVARRIA CHAVES CHAVEZ CHAVIRA CHEATHAM
  CHEN CHENEY CHESLEY CHESNEY CHEUNG CHEW CHHABRA CHHAY CHIANG CHILD CHILDERS CHILDRESS CHILDS CHILEL CHILTON CHIPMAN
  CHO CHOATE CHOE CHOI CHOPRA CHOU CHOW CHOWDHURY CHOY CHRISMAN CHRISTENSEN CHRISTENSON CHRISTIANSEN CHRISTIANSON
  CHRISTMAN CHRISTMAS CHRISTOPHERSON CHU CHUA CHUANG CHURCHILL CIFUENTES CISNEROS CLANCY CLAPP CLARKE CLARKSON CLAUSEN
  CLAWSON CLEARY CLEGG CLELAND CLEMENS CLEMENTS CLEMONS CLEVENGER CLINE CLOSE CLOUD CLOUGH CLOUSE CLUFF COADY COATES
  COATS COBB COBIAN COBLE COBOS COBURN COCHRAN COCHRANE COCKRELL COE COEN COFFEY COFFMAN COGGINS COHEN COHN COKER
  COLBERT COLBURN COLEMAN COLES COLLARD COLLAZO COLLETT COLLIER COLLINS COLMAN COLMENERO COLOMBO COLON COLVIN COLWELL
  COMBS COMER COMPEAN COMPTON COMSTOCK CONAWAY CONCHAS CONDE CONDON CONE CONGER CONKLIN CONLEY CONLON CONN CONNELL
  CONNELLY CONNOLLY CONNORS CONOVER CONROY CONS CONTE CONTI CONTINENTAL CONTRERAS CONVERSE CONWAY COOK COOKE COOLEY
  COOMBS COON COONEY COONS COOPER COPE COPELAND COPLEY COPPINGER COPPOLA CORBETT CORCORAN CORDER CORDERO CORDON
  CORDOVA CORELLA CORIA CORKERY CORLEY CORMIER CORN CORNEJO CORNETT CORNWELL CORONA CORONADO CORONEL CORRAL CORRALES
  CORREA CORRIGAN CORTES CORTEZ COSENTINO COSGROVE COSIO COSS COSTA COSTABILE COSTANZO COSTELLO COTA COTE COTTEN
  COTTER COTTON COTTRELL COUCH COUGHLIN COULTER COUNTS COURY COUTURE COVARRUBIAS COVERT COVEY COVINGTON COWAN COWART
  COWLES COWLEY COX COYLE COYNE CRABTREE CRAFT CRAIN CRAM CRAMER CRANDALL CRANDELL CRANE CRAVEN CRAWFORD CRAWLEY
  CREECH CRENSHAW CRESPIN CRESPO CRESS CREWS CRIDER CRISP CRIST CROCKER CROCKETT CROFT CROMWELL CRONIN CROOK CROOKS
  CROSBY CROSS CROSSLAND CROSSMAN CROUCH CROUSE CROW CROWDER CROWE CROWELL CROWLEY CROZIER CRUM CRUMP CRUSE
  CRUTCHFIELD CUELLAR CUETO CUEVAS CUI CULBERTSON CULP CULVER CUMMARD CUMMINGS CUMMINS CUNNINGHAM CURIEL CURLEY CURRAN
  CURREY CURRIE CURRIER CURRY CURTIN CUSHING CUSICK CUSTER CUTLER DAGOSTINO DAHL DAHLGREN DAIGLE DAILEY DAILY DALEY
  DALY DAMBROSIO DAMICO DANGELO DANIELS DANIELSON DANILOVIC DANNER DARLING DARROW DAS DAUGHERTY DAVALOS DAVENPORT
  DAVIDSON DAVIES DAVILA DAVIS DAVISON DAWSON DAY DEAL DEANDA DEARING DEATHERAGE DEATON DECKER DEERING DEES DEHART
  DEJESUS DEJONG DELA DELACRUZ DELAROSA DELATORRE DELEON DELGADILLO DELGADO DELONG DELUCA DEMARCO DEMAREE DEMERS
  DEMPSEY DENG DENHAM DENISON DENMAN DENNEY DENNING DENNISON DENT DEROSA DERR DESAI DESANTIS DESHMUKH DESIMONE DESPAIN
  DEUTSCH DEVINE DEVITO DEVLIN DEVORE DEVRIES DEWITT DEYOUNG DHALIWAL DHILLON DI DIAL DIAS DIAZ DICARLO DICKENS
  DICKERSON DICKEY DICKINSON DICKMAN DICKSON DIEHL DIETZ DIGGS DIGIOVANNI DILL DILLARD DILLER DILLMAN DINGMAN DIRKS
  DIX DIXON DIZON DO DOANE DOBBINS DOBBS DOBSON DODD DODDS DODGE DODSON DOERING DOHERTY DOLAN DOLL DOMINGUEZ DONAHUE
  DONALDSON DONLEY DONNELLY DONNER DONOFRIO DONOHUE DOOLEY DOOLITTLE DORADO DORAME DORANTES DORMAN DORR DORSEY DOSS
  DOTSON DOTY DOUCETTE DOUGAN DOUGHERTY DOUGHTY DOVE DOVER DOW DOWD DOWDY DOWELL DOWLING DOWNEY DOWNIE DOWNING DOWNS
  DRAPER DRESSLER DREYER DRIGGS DRISCOLL DRIVER DRUMMOND DRURY DRYDEN DRYER DUARTE DUBE DUBEY DUBOIS DUCHARME
  DUCKWORTH DUDA DUENAS DUFF DUFFY DUGAN DUGGAN DUGGER DUMAS DUNAWAY DUNBAR DUNHAM DUNLAP DUNLOP DUNN DUNNE DUNNING
  DUPONT DUPREE DUPUIS DUQUE DURAN DURANT DURAZO DURBIN DURFEE DURHAM DURKIN DURON DUTCHER DUTTON DUTY DUVALL DVORAK
  DWYER DYE DYER DYKSTRA DYSON EAGAN EAGAR EARLEY EARLY EASLEY EASON EAST EASTIN EASTMAN EASTWOOD EATON EBEL EBERHARDT
  EBERLE EBERT EBY ECHEVERRIA ECHOLS ECK ECKERT ECKHARDT ECKSTEIN EDENS EDGE EDMONDS EDMONDSON EDMUNDS EDWARDS EGAN
  EGBERT EGGERS EGGERT EGGLESTON EHLERS EHMANN EHRLICH EICHER EIDE EIDSON EISNER EKLUND EKSTROM ELAM ELDRIDGE ELENES
  ELIZALDE ELIZONDO ELKINS ELLER ELLINGSON ELLINGTON ELLIS ELLISON ELLSWORTH ELMORE ELMS ELSON ELSTON EMMONS ENCINAS
  ENCISO ENDRES ENG ENGEL ENGLAND ENGLE ENGLER ENGLISH ENGSTROM ENRIGHT ENRIQUEZ ENSIGN ENTRUST EPPERSON EPSTEIN ERB
  ERICKSON ERICSON ERIVES ESCALANTE ESCALERA ESCAMILLA ESCARCEGA ESCARENO ESCOBAR ESCOBEDO ESCOTO ESCUDERO ESPARZA
  ESPERICUETA ESPINDOLA ESPINO ESPINOSA ESPINOZA ESPIRITU ESPOSITO ESQUEDA ESQUER ESQUIBEL ESQUIVEL ESQUIVIAS ESTEP
  ESTES ESTRADA ETHINGTON EUBANKS EVANGELISTA EVANS EVENSON EVERHART EVERS EVERSON EVRON-SNYDER EWERT EWING EZELL
  FABELA FABER FAGAN FAHEY FAIN FAIR FAIRBANKS FAIRCHILD FAIT FAJARDO FALCON FALK FALLS FANNING FARBER FARIAS FARINA
  FARINAS FARKAS FARLEY FARMER FARNSWORTH FARR FARRAR FARRELL FARRINGTON FARRIS FARROW FAULKNER FAUST FAVELA FAWCETT
  FAZIO FEENEY FEHR FEINBERG FELDMAN FELLER FELLOWS FELTON FENN FENNELL FENTON FERGUSON FERNANDES FERNANDEZ FERRARA
  FERRARI FERRARO FERREIRA FERRELL FERRER FERRIN FERRO FERRY FIEDLER FIELD FIELDS FIERRO FIERROS FIFE FIFIELD FIGUEROA
  FIKE FILLMORE FIMBRES FINCH FINE FINK FINLEY FINN FINNERTY FINNEY FIORE FISCHER FISH FISHER FISHMAN FISK FITCH FITE
  FITZGERALD FITZPATRICK FITZSIMMONS FIX FLAHERTY FLAKE FLANAGAN FLANDERS FLANIGAN FLANNERY FLECK FLEMING FLETCHER
  FLEURY FLICK FLICKINGER FLOOD FLORES FLOREZ FLOWERS FLYNN FOGARTY FOGLE FOLEY FOLK FOLTZ FONG FONSECA FONTAINE
  FONTANA FONTES FOOTE FORBES FORD FOREMAN FORMAN FORRESTER FORSBERG FORSTIE FORSYTH FORSYTHE FORT FORTIN FORTNER
  FORTUNE FOSS FOSTER FOUNTAIN FOURNIER FOUTS FOUTZ FOWLER FOX FOY FRAGOSO FRAIJO FRALEY FRAME FRANCE FRANCO FRANKE
  FRANKS FRANSEN FRANZEN FRASER FRAUSTO FRAZEE FRAZER FRAZIER FREDERICKS FREDRICKSON FREED FREEDMAN FREELAND FREEMAN
  FREESE FREGOSO FREITAS FRENCH FREUND FREY FRIAS FRICK FRIDAY FRIED FRIEDMAN FRIEND FRIES FRIESEN FRISBY FRIZZELL
  FROMM FROST FRY FRYE FRYER FUCHS FUENTES FUERTES FUGATE FULCHER FULLER FULLERTON FULLMER FULTON FULTZ FUNK FUNKE
  FURLONG FURMAN FUSCO GABALDON GABBERT GABEL GABLE GAFFNEY GAGLIANO GAGNON GAINES GAITAN GALAN GALARZA GALAS GALAVIZ
  GALAZ GALBRAITH GALINDO GALL GALLAGHER GALLARDO GALLEGO GALLEGOS GALLO GALLOWAY GALLUP GALVAN GALVEZ GALVIN GAMA
  GAMBINO GAMBLE GAMBOA GAMEZ GAMINO GAMMAGE GAN GANDARA GANDARILLA GANDHI GANN GANT GAO GAONA GARAY GARBER GARCIA
  GARDEA GARDINER GARDNER GARDUNO GARG GARIBALDI GARIBAY GARNER GARNICA GARRIDO GARRISON GARRITY GARTNER GARVEY GARVIN
  GARZA GASCA GASTELUM GATES GATEWOOD GATICA GAUNA GAUTHIER GAXIOLA GAYTAN GEARHART GEE GEER GEIGER GEISER GEISLER
  GELLER GENTILE GENTRY GERBER GERDES GERKEN GERLACH GETZ GEYER GIANNINI GIBB GIBBONS GIBBS GIBSON GIFFORD GILBERTSON
  GILCHRIST GILE GILES GILL GILLESPIE GILLETT GILLETTE GILLIAM GILLIES GILLIGAN GILLILAND GILLIS GILMORE GILSON GINN
  GINSBERG GIORDANO GIPSON GIRARD GIRON GIROUX GIVENS GIZATULLIN GLADDEN GLASER GLASGOW GLASS GLEASON GLICK GLOVER
  GLUCK GODDARD GODINEZ GODOY GOEBEL GOEL GOETZ GOFF GOINS GOLD GOLDBERG GOLDEN GOLDING GOLDMAN GOLDSMITH GOLDSTEIN
  GOMES GOMEZ GONGORA GONSALVES GONZALES GONZALEZ GOOD GOODALL GOODE GOODIN GOODING GOODMAN GOODRICH GOODSON GOODWIN
  GORDILLO GORE GORMAN GORMLEY GOSNELL GOSS GOUGH GOULD GOULET GOVEA GOWER GOYAL GRABER GRABOWSKI GRACIA GRADO GRAF
  GRAFF GRAGG GRAJEDA GRAMS GRANADO GRANADOS GRANDE GRANGER GRANILLO GRANTHAM GRASS GRASSO GRAVES GRAY GREATHOUSE
  GRECO GREEN GREENBERG GREENE GREENFIELD GREENLEE GREENWELL GREENWOOD GREER GRENIER GRESHAM GREWAL GRIEGO GRIER
  GRIFFITH GRIFFITHS GRIGGS GRIGSBY GRIJALVA GRIM GRIMALDO GRIMES GRIMM GRISSOM GRISWOLD GROFF GROGAN GROOM GROSS
  GROSSMAN GROTE GROTH GROVE GROVES GRUBB GRUBBS GRUBER GU GUAJARDO GUAN GUARDADO GUDINO GUENTHER GUERIN GUERRA
  GUERRERO GUEST GUEVARA GUILLEN GUILLORY GUINN GUNDERSON GUNN GUNNELL GUNTER GUPTA GURNEY GURROLA GURULE GUSTAFSON
  GUTHRIE GUTIERREZ GUZMAN HAAG HAAS HAASE HABER HABERFELD HABITAT HACKER HACKETT HADDAD HADDEN HADDOCK HADLEY HAFNER
  HAGAN HAGEMAN HAGEN HAGER HAGERMAN HAGERTY HAGGARD HAGGERTY HAGOPIAN HAGUE HAHN HAIGHT HAINES HAKE HAKES HALBERT
  HALE HALES HALL HALLER HALLETT HALLMAN HALLORAN HALPIN HALVERSON HALVORSON HAM HAMBLIN HAMBY HAMDAN HAMEL HAMILTON
  HAMLIN HAMM HAMMAN HAMMER HAMMOND HAMPTON HAMRICK HANCOCK HAND HANDLEY HANES HANEY HANGARS HANKE HANKINS HANKS
  HANLEY HANLON HANN HANNON HANSEN HANSON HAQUE HARDEN HARDER HARDIN HARDING HARDISON HARDMAN HARDWICK HARDY HARE
  HARGIS HARGROVE HARKER HARKINS HARMON HARMS HARO HARP HARPER HARRELL HARRIGAN HARRINGTON HARRIS HART HARTER HARTLEY
  HARTMAN HARTMANN HARTWIG HARTY HARWOOD HASKELL HASKINS HASS HASSELL HASTINGS HATCH HATCHER HATFIELD HATHAWAY
  HATHCOCK HATTON HAUCK HAUER HAUG HAUGEN HAUGHT HAUSER HAVENS HAWES HAWK HAWKES HAWKINS HAWKS HAWLEY HAWN HAWORTH
  HAWS HAWTHORNE HAY HAYES HAYNES HAYNIE HAYS HAYWARD HAYWOOD HAZELTON HAZEN HE HEAD HEADLEY HEALEY HEALY HEARD HEARN
  HEATON HEBERT HECHT HECK HEDGES HEDRICK HEFNER HEIDEN HEIL HEIM HEIN HEINRICH HEINTZ HEISER HEISLER HELD HELGESON
  HELLER HELM HELMS HELTON HEMPHILL HENDERSHOT HENDERSON HENDRICKS HENDRICKSON HENDRIX HENDRY HENKEL HENLEY HENNESSEY
  HENNESSY HENNING HENRIQUEZ HENSLEY HENSON HERAS HERCEGOVAC HERD HEREDIA HERMANSON HERMIZ HERMOSILLO HERNANDEZ
  HERNDON HEROLD HERR HERRERA HERRICK HERRING HERRINGTON HERRMANN HERRON HERSHBERGER HERZOG HESS HESSE HESTER HEWITT
  HEYER HEYWOOD HIATT HIBBARD HICKEY HICKMAN HICKS HIDALGO HIGBEE HIGGINBOTHAM HIGGINS HIGGS HIGH HIGHTOWER HIGUERA
  HILDEBRAND HILDEBRANDT HILL HILLER HILLIARD HILLIS HILLMAN HILTON HIMES HINDOCHA HINDS HINES HINKLE HINOJOS HINOJOSA
  HINSON HINTON HINTZ HINTZE HINZ HIRSCH HITCHCOCK HITE HOAG HOAGLAND HOBBS HOBSON HOCK HODGE HODGES HODGSON HODSON
  HOEKSTRA HOFER HOFF HOFFMAN HOFFMANN HOFMANN HOGAN HOGUE HOK HOKE HOLBROOK HOLCOMB HOLCOMBE HOLDER HOLGUIN HOLLADAY
  HOLLAND HOLLANDER HOLLENBECK HOLLEY HOLLIDAY HOLLINGSWORTH HOLLISTER HOLLOWAY HOLM HOLMAN HOLMBERG HOLMES HOLMGREN
  HOLT HOLTZ HOLUB HOM HONEYCUTT HOOD HOOKER HOOKS HOOPER HOOPES HOOVER HOPKINS HOPPE HOPPER HORAN HORD HORNE HORNER
  HOROWITZ HORTON HORVATH HOSKIN HOSKINS HOSLER HOSSEINI HOSTETLER HOTCHKISS HOU HOUCK HOUGH HOUGHTON HOULE HOUSER
  HOVERSON HOWE HOWELL HOWLAND HOY HOYLE HOYT HSIEH HSU HU HUANG HUBBARD HUBBELL HUBER HUCKABY HUDAK HUDDLESTON HUDSON
  HUERTA HUFF HUFFAKER HUFFMAN HUFFORD HUGGINS HUGHES HUISH HUIZAR HULL HULSE HULSEY HUMBLE HUME HUMMEL HUMPHREY
  HUMPHREYS HUMPHRIES HUNDLEY HUNSAKER HUNT HUNTLEY HURD HURLEY HURST HURT HURTADO HUSEINOVIC HUSS HUSSEY HUSTON
  HUTCHINGS HUTCHINS HUTCHINSON HUTCHISON HUTH HUTSON HUTTON HUYNH HWANG HYATT HYDE HYLAND HYMAN HYNES IBANEZ IBARRA
  IGLESIAS ILIOI IMPERIAL INFANTE INGERSOLL INGRAM INIGUEZ INMAN INZUNZA IPPOLITO IRBY IRELAND IRIBE IRISH IRVINE
  ISAACSON ISBELL ISHAK ISLAM ISLAS ISOM IVANOV IVERSON IVES IVEY IYER IZAGUIRRE JABER JABLONSKI JACKMAN JACOBS
  JACOBSEN JACOBSON JACOBY JACQUEZ JAEGER JAFFE JAIMES JAIN JANES JANG JANKOWSKI JANSEN JANSSEN JAQUEZ JARA JARAMILLO
  JARMAN JASINSKI JASSO JAUREGUI JAURIGUE JEFFERS JEFFRIES JENKINS JENNINGS JENSEN JENSON JEREZ JERNIGAN JESSEN JESSUP
  JEWETT JIANG JIMENEZ JOHANSEN JOHANSON JOHNS JOHNSEN JOHNSON JOHNSTON JOINER JOLLEY JOLLY JONES JORGENSEN JORGENSON
  JOSHI JOVANOVIC JOYNER JUAREZ JURADO JUST KAHLER KAHN KAISER KAMINSKI KANDO KANG KAO KAPADIA KAPLAN KAPOOR KARAS
  KARCHER KARP KARR KASPER KATZ KAUFFMAN KAUFMAN KAUFMANN KAUR KEANE KEARNEY KEARNS KEATING KECK KEEFE KEEL KEELER
  KEELING KEEN KEENE KEENER KEHOE KEIL KEIM KELL KELLEHER KELLER KELLOGG KELSO KEMP KEMPER KEMPTON KENNEDY KENNEY
  KEOGH KERN KERNS KERR KESLER KESSLER KETCHAM KETCHUM KEY KEYES KEYS KEYSER KHAN KHOSHABA KHOURY KIDD KIEFFER KILGORE
  KILLEEN KILPATRICK KIMBLE KIMBRELL KIMBROUGH KIMMEL KINCAID KING KINGSTON KINNEY KIRCHNER KIRKHAM KIRKLAND
  KIRKPATRICK KIRSCH KISER KISH KISTLER KITCHEN KLASSEN KLATT KLEIN KLEINER KLEINMAN KLINE KLOTZ KLUG KNAPP KNIGHT
  KNOLL KNOTT KNOWLES KNOWLTON KNOX KNUDSEN KNUDSON KNUTSON KOCH KOEHLER KOEHN KOEHNEN KOENIG KOEPKE KOERNER KOESTER
  KOGER KOHLER KOHLI KOHN KOLB KONO KOO KOONTZ KOPP KORTE KOSKI KOSS KOVACH KOVACS KOWAL KOWALSKI KOZAK KOZIOL
  KOZLOWSKI KRAEMER KRAFT KRAHN KRAMER KRANTZ KRAUS KRAUSE KRAUSS KREBS KRELL KREMER KRESS KRIEG KRIEGER KRISHNAMURTHY
  KROEGER KROHN KROLL KRUEGER KRUG KRUGER KRUSE KUANG KUCERA KUEHL KUEHN KUHL KUHN KUHNS KULKARNI KUMAR KUNKEL KUNTZ
  KUNZ KURTH KURTZ KURZ KUYKENDALL KWON LABORIN LACHANCE LACKEY LAFFERTY LAFOREST LAGUNA LAGUNAS LAING LAIRD LAKE
  LAMAS LAMB LAMBERT LAMOREAUX LANCASTER LAND LANDA LANDAVERDE LANDEROS LANDERS LANDIN LANDRUM LANDRY LANG LANGE
  LANGER LANGFORD LANGLEY LANGLOIS LANGSTON LANIER LANNING LANTZ LARES LARGE LARIOS LARIS LARKIN LAROSA LARSEN LARSON
  LARUE LATHAM LATHGANI LATHROP LAU LAUER LAUGHLIN LAVENDER LAVIN LAVOIE LAW LAWLER LAWLESS LAWLOR LAWS LAWSON LAWTON
  LAY LAYMAN LAZCANO LAZO LE LEACH LEAHY LEAKE LEAL LEARY LEATHERS LEAVITT LEBARON LEBEAU LEBLANC LECHNER LECHUGA
  LECLAIR LEDBETTER LEDESMA LEDEZMA LEEPER LEFEVRE LEGASPI LEGG LEGGE LEHMAN LEHMANN LEHR LEIJA LEITNER LEMIEUX LEMKE
  LEMOINE LEMON LEMONS LEMUS LENNON LENTZ LENZ LEONE LEONG LEONHARDT LEOS LEPE LERMA LERNER LESUEUR LEUNG LEVARIO
  LEVESQUE LEVIN LEVINE LEVINSON LEVY LEWANDOWSKI LEWIN LEY LEYBA LEYVA LEYVAS LIAO LICANO LIEBERMAN LIGHT LILES LIM
  LIMA LIMON LINARES LIND LINDBERG LINDEMANN LINDER LINDGREN LINDLEY LINDNER LINDQUIST LINDSTROM LINES LINK LINTON
  LIPPERT LIRA LISTER LISTON LITTLE LITTLEFIELD LITTLEJOHN LITTLETON LIU LIVELY LIVINGSTON LIZARRAGA LLAMAS LO LOBATO
  LOCK LOCKE LOCKETT LOCKHART LOCKWOOD LOEWEN LOFTON LOFTUS LOHMAN LOMAS LOMBARD LOMBARDI LOMBARDO LOMELI LONGO
  LONGORIA LOOMIS LOPER LOPES LOPEZ LOPRESTO LORD LOREDO LORENZ LOTT LOUCKS LOVATO LOVE LOVEJOY LOVELACE LOVELESS
  LOVELL LOVETT LOW LOWDER LOWE LOWERY LOWMAN LOWRY LOWTHER LOYA LOYOLA LOZA LOZADA LOZANO LOZOYA LUA LUDLOW LUERA
  LUEVANO LUFT LUGO LUI LUJAN LUKIC LUNA LUND LUNDBERG LUNDGREN LUNDQUIST LUNDY LUNSFORD LUNT LUO LUPERCIO LUQUE LUSK
  LUSTER LUTZ LUU LUX LYNCH LYON LYONS LYTLE MAAS MABRY MACARTHUR MACDONALD MACFARLANE MACGREGOR MACH MACHADO MACHUCA
  MACIAS MACIEL MACKAY MACKEY MACKIE MACLEAN MACLEOD MACMILLAN MACNEIL MACPHERSON MADA MADDEN MADDOX MADDUX MADER
  MADERA MADERO MADRID MADRIGAL MADRIL MADSEN MADSON MADUENO MAES MAESTAS MAEZ MAGALLANES MAGALLON MAGANA MAGEE MAGGIO
  MAGILL MAGNUSON MAGUIRE MAHAFFEY MAHAJAN MAHAN MAHLER MAHON MAHONEY MAIER MAIN MAJORS MAK MAKI MALDONADO MALEK
  MALINOWSKI MALLOY MALONE MALONEY MANCILLA MANCILLAS MANCINI MANCUSO MANDEL MANGUM MANJARREZ MANLEY MANN MANNING
  MANOS MANRIQUEZ MANSFIELD MANSON MANZANAREZ MANZANO MANZO MARBLE MARCHESE MARCUM MARES MARINO MARISCAL MARKHAM
  MARKLEY MARKOVIC MARKS MARLER MARMOLEJO MARONEY MARQUARDT MARQUEZ MARR MARRA MARRERO MARRIOTT MARROQUIN MARRUFO
  MARSDEN MARSH MARTEL MARTELL MARTENS MARTINDALE MARTINEAU MARTINEZ MARTINI MARTINSON MARTZ MARX MASCARENAS MASK
  MASSEY MASSIE MAST MASTERS MASTERSON MATA MATAMOROS MATANCILLAS MATHENY MATHER MATHESON MATHEWS MATHIS MATHUR
  MATLOCK MATOS MATSON MATTERN MATTESON MATTHEWS MATTI MATTINGLY MATTISON MATTSON MATUS MATUZ MATZ MAUGHAN MAULDIN
  MAURER MAUS MAXEY MAXFIELD MAXSON MAYBERRY MAYER MAYES MAYFIELD MAYHEW MAYNES MAYO MAYORGA MAYS MAZARIEGOS MAZON
  MAZUR MAZZA MC MCADAMS MCAFEE MCALISTER MCALLISTER MCARTHUR MCATEE MCAULIFFE MCBRIDE MCBROOM MCCABE MCCAFFREY MCCAIN
  MCCALL MCCALLUM MCCANN MCCARTHY MCCARTNEY MCCARTY MCCAULEY MCCLAIN MCCLEARY MCCLELLAN MCCLELLAND MCCLENDON
  MCCLINTOCK MCCLOSKEY MCCLOUD MCCLURE MCCLUSKEY MCCOLLUM MCCOMBS MCCONNELL MCCORD MCCORMACK MCCORMICK MCCOY MCCRACKEN
  MCCRAY MCCREA MCCREARY MCCUE MCCULLEY MCCULLOCH MCCULLOUGH MCCUNE MCCURDY MCCUTCHEON MCDANIEL MCDANIELS MCDERMOTT
  MCDEVITT MCDONALD MCDONNELL MCDONOUGH MCDOUGALL MCDOWELL MCELROY MCENTIRE MCEWEN MCFADDEN MCFALL MCFARLAND MCFARLANE
  MCGARRY MCGEE MCGHEE MCGILL MCGINLEY MCGINN MCGINNIS MCGINTY MCGOUGH MCGOVERN MCGOWAN MCGRATH MCGRAW MCGREGOR MCGREW
  MCGRIFF MCGUIRE MCHENRY MCHUGH MCINTIRE MCINTOSH MCINTYRE MCKAY MCKEE MCKEEVER MCKELLAR MCKELVEY MCKENNEY MCKEON
  MCKERNAN MCKINLEY MCKINNEY MCKINNON MCKNIGHT MCLAIN MCLANE MCLAREN MCLAUGHLIN MCLAWS MCLEAN MCLELLAN MCLEOD MCMAHAN
  MCMAHON MCMANUS MCMILLAN MCMILLEN MCMULLEN MCMURRAY MCNABB MCNALLY MCNAMARA MCNAMEE MCNEAL MCNEELY MCNEIL MCNEILL
  MCNULTY MCNUTT MCPHERSON MCQUEEN MCRAE MCREYNOLDS MCVAY MCVEY MCWILLIAMS MEACHAM MEAD MEADE MEADOR MEADOWS MEANS
  MECHAM MEDEIROS MEDEROS MEDINA MEDLEY MEDLIN MEDLOCK MEDRANO MEEHAN MEEK MEEKER MEEKS MEHRENS MEHTA MEIER MEISTER
  MEJIA MELCHER MELENDEZ MELENDREZ MELERO MELGAR MELGOZA MELLO MELO MELTON MENA MENARD MENCHACA MENDENHALL MENDEZ
  MENDIOLA MENDIVIL MENDOZA MENENDEZ MENESES MENJIVAR MENKE MERAZ MERCADO MERCER MERCHANT MERCIER MERINO MERKEL MERKLE
  MERKLEY MERRELL MERRIMAN MERTZ MESQUITA MESSENGER MESSER MESSINA MESSINGER MESSMER MESSNER METCALF METCALFE METZ
  METZGER METZLER MEYER MEYERS MEZA MICELI MICHAELS MICHAUD MICHELS MICKELSON MIDDLETON MIELE MIJARES MILAM MILANO
  MILLAN MILLANES MILLAR MILLER MILLETT MILLIGAN MILLIKEN MILLS MILLSAP MILNE MILNER MIMS MINARD MINER MINOR
  MIRAMONTES MIRELES MISHRA MISTRY MIZE MOATS MOBLEY MOCK MOCTEZUMA MODI MOELLER MOEN MOFFETT MOFFITT MOHLER MOHR
  MOJICA MOLINA MOLINAR MOLITOR MOLL MOLLER MOLLOY MOLNAR MONACO MONAGHAN MONAHAN MONARREZ MONCADA MONDRAGON MONGE
  MONK MONREAL MONROE MONROY MONSON MONTAGUE MONTALVO MONTANEZ MONTANO MONTELONGO MONTEMAYOR MONTENEGRO MONTERO MONTES
  MONTEZ MONTGOMERY MONTIEL MONTIJO MONTOYA MONZON MOODY MOON MOONEY MOORE MORA MORAGA MORALES MORAN MORATAYA MOREAU
  MOREHOUSE MORELAND MORENO MOREY MORFIN MORI MORIARTY MORIN MORONES MORRELL MORRISSEY MORROW MORSE MORTENSEN
  MORTENSON MOSELEY MOSER MOSHER MOSIER MOSLEY MOSQUEDA MOSS MOTA MOTLEY MOTT MOULTON MOUNT MOWERY MOY MOYA MOYER MUDD
  MUELLER MUIR MULDER MULHOLLAND MULL MULLEN MULLER MULLIGAN MULLIN MULLINS MUNDY MUNGUIA MUNIZ MUNN MUNOZ MUNRO
  MUNSON MURDOCK MURESAN MURILLO MURPHY MURRELL MURRIETA MURRIETTA MUSE MUSGRAVE MUSSELMAN MYER MYERS MYRICK NADEAU
  NAGEL NAGLE NAGY NAIK NAIR NAJEM NAJERA NANCE NANEZ NAPIER NAPOLES NAPOLITANO NARANJO NARDI NARRAMORE NARVAEZ NASH
  NATH NATURE NAUMANN NAVA NAVARETTE NAVARRETE NAVARRETTE NAVARRO NAYLOR NEEDHAM NEELEY NEELY NEFF NEGRETE NEGRON
  NEILSON NELSEN NEMETH NESBITT NETTLES NEUBAUER NEUFELD NEUMAN NEUMANN NEVAREZ NEW NEWBERRY NEWBY NEWCOMB NEWCOMER
  NEWELL NEWKIRK NEWLAND NEWMAN NEWSOM NEWSOME NEWTOWN NEZ NG NGO NGUYEN NICHOLLS NICHOLS NICHOLSON NICKEL NICKERSON
  NICOLL NIEBLAS NIELSEN NIELSON NIEMAN NIEMANN NIETO NILSEN NISSAN NISSEN NIX NIXON NOBLE NOLASCO NOLL NOLTE NOONAN
  NORDSTROM NORIEGA NORTH NORTHROP NORTON NORWOOD NOVAK NOVOA NOVOTNY NOWAK NOWICKI NOWLIN NOYES NUANEZ NUGENT NUNES
  NUNEZ NUNLEY NUNN NUNO NUSS NYE OAKES OAKLEY OATES OBERG OBESO OBLEA OBREGON OBRIEN OCAMPO OCHOA OCHS OCONNELL
  OCONNOR ODOM ODONNELL OGAZ OGDEN OGLE OGLESBY OGRADY OH OHARA OJEDA OKEEFE OLAGUE OLDHAM OLEA OLEARY OLESON OLGUIN
  OLIVA OLIVARES OLIVAREZ OLIVARRIA OLIVAS OLIVEROS OLIVO OLMEDO OLMOS OLMSTEAD OLNEY OLSEN OLSON OLSSON OLVERA
  OMALLEY OMEARA ONEAL ONEIL ONEILL ONG ONTIVEROS ORDAZ ORDONEZ ORDUNO OREILLY ORELLANA ORMSBY ORNELAS ORONA OROPEZA
  OROS OROSCO OROURKE OROZCO ORR ORTEGA ORTH ORTIZ ORTON OSBORN OSBORNE OSHEA OSORIO OSORNIO OSSMAN OSTER OSTRANDER
  OSTROWSKI OSULLIVAN OSUNA OTERO OTOOLE OTT OTTEN OU OUELLETTE OVALLE OVERSTREET OVERTON OVIEDO OWENS OZUNA PACE
  PACHECO PACK PACKARD PACKER PADDA PADDOCK PADGETT PADILLA PADRON PAEZ PAGAN PAGANO PAGE PAINTED PAINTER PALACIO
  PALACIOS PALAFOX PALAZZOLO PALERMO PALM PALMA PALMER PALOMARES PALOMINO PALOMO PALUMBO PAN PANDEY PANDYA PANG
  PANIAGUA PANTOJA PAPE PAPPAS PAQUETTE PARADA PARADISE PARAMO PARDO PAREDES PAREKH PARENT PARIKH PARISH PARISI PARK
  PARKHURST PARKINSON PARKS PARMAR PARR PARRA PARRISH PARROTT PARRY PARSON PARSONS PARTIDA PARTRIDGE PASILLAS PASSEY
  PASSMORE PASTRANA PATCH PATE PATEL PATERSON PATIL PATINO PATTERSON PATTON PAULEY PAULSEN PAULSON PAULUS PAWLAK
  PAWLOWSKI PAYAN PAYNE PAYNTER PEABODY PEACE PEACOCK PEAK PEARCE PEARSON PEASE PECK PECKHAM PEDERSEN PEDERSON PEDRAZA
  PEDREGO PEDROZA PEEBLES PEEL PEINADO PELAGIO PELAYO PELLEGRINO PELLETIER PELTON PEMBERTON PENA PENALOZA PENCE
  PENDERGAST PENDLETON PENNER PENNINGTON PENROD PENUELAS PENUNURI PEOPLES PERALES PERALTA PERAZA PERDOMO PERDUE PEREA
  PEREDA PEREIRA PEREYRA PEREZ PERKINS PERREAULT PERRIN PERRONE PERSON PERU PESQUEIRA PETERMAN PETERS PETERSEN
  PETERSON PETRIE PETROVIC PETTIT PETTY PEW PFAFF PFEIFER PFEIFFER PHAM PHAN PHELAN PHELPS PHILIPS PHILLIPS PHIPPS
  PIAZZA PICARD PICAZO PICHARDO PICKARD PICKENS PICKERING PICKETT PICO PIEDRA PIEPER PIERCE PIERSON PIFER PIKE PILCHER
  PILLAI PIMENTEL PINA PINE PINEDA PINEDO PINKERTON PINNEY PINO PINON PINSON PINTO PIOTROWSKI PITCHER PITMAN PITTMAN
  PITTS PIZARRO PLASCENCIA PLATA PLATH PLATT PLEASANT PLUEMJIT PLUMB PLUMMER PLUNKETT POE POGUE POHL POINDEXTER
  POIRIER POLANCO POLAND POLITO POLK POLLACK POLLARD POLLOCK POLZIN POMEROY POMPA PONCE POND POOL POOLE POP POPA POPE
  POPESCU POPOCA POPP PORRAS PORTER PORTILLO PORTUGAL POSADA POSEY POST POTTER POTTS POULOS POULSEN POULSON POWELL
  POWER POWERS PRADO PRATER PRATHER PRATT PRECIADO PRENDERGAST PRESS PREWITT PRICE PRIEST PRIETO PRINGLE PRIOR
  PRITCHARD PRITCHETT PROBST PROCTOR PROFFITT PROULX PROVENCIO PROVOST PRUETT PRUITT PRYOR PUCKETT PUENTE PUGA PUGH
  PULIDO PULLEN PULVER PUMA PURCELL PURDY PUREWAL PURVIS PURYEAR PUTMAN PUTNAM PUTRUS PYLE QIU QUACH QUARLES QUEEN
  QUEVEDO QUEZADA QUICK QUIGLEY QUIHUIS QUIJADA QUINONES QUINONEZ QUINTANA QUINTANILLA QUINTERO QUIROGA QUIROZ QURESHI
  RABADI RABAGO RABE RACINE RADCLIFFE RADEMACHER RADER RADFORD RADKE RADTKE RAFFERTY RAGAN RAGSDALE RAHMAN RAHN RAI
  RAINES RAINEY RAINS RALSTON RAMBO RAMEY RAMIREZ RAMOS RAMSAY RAMSEY RANDAZZO RANEY RANGEL RANKIN RANSOM RAO RAPP
  RASCON RASH RASMUSSEN RATCLIFF RATH RATHBUN RATLIFF RAU RAUCH RAUSCH RAWLINGS RAWLS RAWSON RAYA RAYAS RAYBURN RAYES
  RAYGOZA RAZO REA READ READER REARDON REAVES REBER REBOLLAR RECTOR REDD REDDING REDDY REDMAN REDMOND REDONDO REEDER
  REEDY REEVES REGALADO REH REICH REICHERT REIDHEAD REIMAN REIMER REINERT REINHARDT REINHART REINKE REITER REITZ
  RENDON RENFRO RENNER RENTERIA RESENDEZ RESENDIZ RETANA REUTER REVELES REYES REYNOLDS REYNOSO RHOADES RHOADS RHODES
  RIBAS RICE RICHARDS RICHARDSON RICHEY RICHINS RICHMAN RICHTER RICKARD RICKER RICKETTS RICKS RICO RIDDLE RIDENOUR
  RIDER RIDGWAY RIDLEY RIEDEL RIES RIFE RIFFLE RIGBY RIGGS RINALDI RINCON RINEHART RING RIORDAN RIOS RIPLEY RITCHEY
  RITTER RITZ RIVARD RIVAS RIVERA RIVERO RIVERS RIZO RIZZO ROA ROACH ROBBINS ROBERGE ROBERSON ROBERTS ROBERTSON ROBINS
  ROBINSON ROBISON ROBLEDO ROBLES ROBSON ROCHA ROCHE ROCHIN ROCKWELL RODARTE RODAS RODELO RODEN RODGERS RODRIGUES
  RODRIGUEZ RODRIQUEZ ROE ROEDER ROGEL ROGERS ROHDE ROHR ROHRER ROJAS ROJO ROLDAN ROLFE ROLLER ROLLINS ROMANO ROMERO
  ROMINE ROMO RONQUILLO ROOD ROONEY ROOS ROOT ROPER ROSADO ROSALES ROSAS ROSEN ROSENBAUM ROSENBERG ROSENBLUM ROSENTHAL
  ROSSER ROSSI ROSSMAN ROTH ROTHMAN ROUNDS ROUSE ROUSH ROWE ROWELL ROWLEY ROYBAL ROYER RUAN RUANO RUBALCABA RUBALCAVA
  RUBIO RUBLE RUCKER RUDD RUEDA RUELAS RUFF RUGGIERO RUIZ RUNYAN RUNYON RUPP RUSH RUSHING RUSSO RUST RUTHERFORD
  RUTKOWSKI RUTLEDGE RUTTER RUVALCABA SAAVEDRA SABO SACCO SACHS SACKETT SADLER SAENZ SAGER SAHAGUN SAIGH SAINI SAINZ
  SAIZ SALAIZ SALAS SALAZAR SALCEDO SALCIDO SALDANA SALDIVAR SALERNO SALES SALGADO SALGUERO SALINAS SALISBURY SALLOUM
  SALMERON SALMON SALT SALTER SALTZMAN SALVATION SALYER SALZMAN SAMANIEGO SAMANO SAMAYOA SAMMONS SAMORA SAMPLE SAMPSON
  SAMS SAMUELS SAMUELSON SANABRIA SANBORN SANCHEZ SAND SANDBERG SANDERS SANDERSON SANDHU SANDLER SANDOVAL SANDS
  SANDSTROM SANGER SANSONE SANTACRUZ SANTAMARIA SANTIBANEZ SANTILLAN SANTINI SANTORO SANTOYO SAPIEN SAPP SARABIA
  SARGENT SARINANA SARKISIAN SARMIENTO SARVER SASS SATO SATTERFIELD SATTERLEE SAUCEDA SAUCEDO SAUER SAUNDERS SAVAGE
  SAVOIE SAXENA SAXTON SAYEGH SAYERS SAYLER SAYLOR SAYRE SCANLON SCARBOROUGH SCARBROUGH SCHAAF SCHAEFER SCHAEFFER
  SCHAFER SCHAFFER SCHANTZ SCHATZ SCHAUB SCHEER SCHEID SCHELL SCHEMBARI SCHENK SCHERER SCHICK SCHILLER SCHILLING
  SCHINDLER SCHLOSSER SCHLUETER SCHMID SCHMIDT SCHMIT SCHMITT SCHMITZ SCHNEIDER SCHNELL SCHOEN SCHOENFELD SCHOFIELD
  SCHOLL SCHOLZ SCHOONOVER SCHOTT SCHRADER SCHRAMM SCHRECK SCHREIBER SCHREINER SCHROCK SCHRODER SCHROEDER SCHUBERT
  SCHULER SCHULTE SCHULTZ SCHULZ SCHULZE SCHUMACHER SCHUMANN SCHUSTER SCHUTTE SCHUTZ SCHWAB SCHWARTZ SCHWARZ
  SCHWEITZER SCHWOERER SCOFIELD SCOTLAND SCOTTSDALE SCROGGINS SCRUGGS SCULLY SEAL SEALS SEAMAN SEARCY SEARLE SEARLES
  SEARS SEATON SEAY SEDANO SEDILLO SEELEY SEELY SEGAL SEGOVIA SEGURA SEIBERT SEIDEL SEIFERT SEILER SEITZ SELBY SELF
  SELL SELLERS SELLS SEO SEPULVEDA SERNA SERRA SERRANO SERRATO SERVIN SESAY SESMA SESMAS SESSIONS SETO SEVERSON
  SEVILLA SEWARD SEWELL SEXTON SHACKELFORD SHAFER SHAFFER SHAH SHAIK SHAMOON SHANAHAN SHANK SHANKS SHAPIRO SHARKEY
  SHARMA SHARP SHARPE SHAUGHNESSY SHAVER SHAW SHEAHAN SHEARER SHEEHAN SHEETS SHEFFIELD SHELTON SHEN SHEPARD SHEPHARD
  SHEPHERD SHEPPARD SHETH SHETTY SHIELDS SHILL SHIN SHIPLEY SHIPMAN SHIPP SHIVELY SHOCKLEY SHOEMAKER SHOOK SHOOP SHORE
  SHORT SHOWALTER SHREEVE SHRESTHA SHRIVER SHRUM SHUCK SHUKLA SHULL SHULTZ SHUMAKER SHUMAN SHUMATE SHUMWAY SHUPE
  SIBLEY SICAIROS SIDA SIDDIQUI SIDHU SIEBERT SIEGEL SIEVERS SIFUENTES SIGALA SIGLER SIKES SIKORA SILLAS SILVA SILVAS
  SILVEIRA SILVER SILVERMAN SIM SIMENTAL SIMMONS SIMMS SIMONIS SIMONS SIMONSON SIMPSON SIMS SINCLAIR SINGER SINGH
  SINGLETON SINHA SIPES SIQUEIROS SISCO SISK SISNEROS SISSON SITU SKAGGS SKELTON SKIDMORE SKINNER SKOOG SKOUSEN SLACK
  SLATE SLATER SLATTERY SLAUGHTER SLOAN SLOAT SLOCUM SLUSHER SMALL SMALLEY SMALLWOOD SMART SMILEY SMIT SMITH SMITHSON
  SMOOT SMYTH SNEED SNELL SNIDER SNODGRASS SNOW SNYDER SOARES SOBERANES SOBERANO SODHI SOE SOLANO SOLARES SOLAREZ
  SOLBERG SOLIS SOLIZ SOLORIO SOLORZANO SOLTERO SOMERS SOMERVILLE SOMMERS SOQUI SORENSEN SORENSON SORIA SORIANO SOSA
  SOTELO SOTO SOTOMAYOR SOULE SOUSA SOUTH SOUTHERN SOUZA SOWERS SOZA SPAIN SPANGLER SPANN SPARKS SPARLING SPAULDING
  SPEAR SPEARS SPECHT SPECK SPECTOR SPEER SPELLMAN SPENCE SPERRY SPICER SPIVEY SPOONER SPRAGUE SPRINGER SPURLOCK
  SQUIRES SRIVASTAVA ST STAAB STAATS STACK STAFFORD STAGGS STAHL STALEY STALLINGS STAMM STAMPER STANDAGE STANEK
  STANFIELD STAPLES STAPLETON STAPLEY STARK STARKEY STARKS STAUFFER STEADMAN STEARNS STEDMAN STEEL STEELE STEEN
  STEFFEN STEIN STEINBERG STEINER STEINKE STEINMETZ STELL STENSON STEPHENS STEPHENSON STEPP STERN STEVENS STEVENSON
  STEWARD STIDHAM STILES STILL STILLMAN STILWELL STINE STINSON STOCK STOCKMAN STOCKTON STOCKWELL STODDARD STOKER
  STOKES STOLL STOLTZ STONE STONER STORCH STOREY STORMS STORY STOTT STOTTS STOUT STOVALL STOVER STOWE STOWELL STRACHAN
  STRADLING STRAIT STRAND STRANG STRANGE STRATTON STRAUB STRAUSS STRAWN STREET STREETER STRICKLAND STRICKLER STRINGER
  STROH STROM STROMBERG STRONG STROUD STUBBS STULL STULTZ STUMP STUMPF STURGEON STURM STUTZMAN SUAREZ SUAZO SUGGS SUH
  SULEYMANOV SULLIVAN SUMMERS SUMNER SUMPTER SUNDBERG SUNIGA SUTANTO SUTHERLAND SUTTER SUTTON SVOBODA SWAFFORD SWAIM
  SWAIN SWAN SWANK SWANN SWANSON SWART SWARTZ SWEARINGEN SWEENEY SWEET SWENSON SWICK SWIFT SWISHER SWITZER SYKES SZABO
  SZETO SZYMANSKI TABER TABOR TACKETT TAFOLLA TAFOYA TAFT TAGGART TAILOR TALAMANTES TALAVERA TALBERT TALBOT TALBOTT
  TALLABAS TALLEY TALLMAN TAMAYO TANG TANORI TAPIA TARANGO TARAZON TARIN TARR TAVARES TAVIZON TEAGUE TEEL TEETER
  TEJADA TEJEDA TELLES TELLEZ TELLO TEMPLE TEMPLETON TENA TENNANT TENNEY TENNYSON TENORIO TERAN TERRAZAS TERRONES
  TESTA TEW THACH THACKER THAKUR THARP THATCHER THAYER THEISEN THELEN THERRIEN THIEL THIELE THIESSEN THOMA THOMASON
  THOME THOMPSON THOMSEN THOMSON THORN THORNBURG THORNE THORNTON THORPE THORSON THRASHER THUKRAL THURBER TICE TIDWELL
  TIJERINA TILLEY TILLMAN TILTON TIMMERMAN TIMMONS TINAJERO TINKER TINOCO TINSLEY TIPTON TIRADO TIRONE TISDALE TIWARI
  TO TOLBERT TOLEDO TOLENTINO TOLIVER TOLLEFSON TOLLIVER TOLMAN TOMLIN TOMLINSON TOMPKINS TOOMEY TOON TOPETE TORGERSON
  TORRES TORREZ TOSCANO TOTH TOVAR TOWNE TOWNSEND TRAINOR TRAMMELL TRAN TRAPP TRASLAVINA TRAVERS TRAYLOR TRAYNOR
  TREGUBOFF TREJO TREVINO TREVIZO TRIMBLE TRIPP TRIVEDI TROTTER TROUT TROUTMAN TROWBRIDGE TROYER TRUAX TRUE TRUITT
  TRUJILLO TRUONG TRYON TSAI TSANG TSAO TSENG TSO TSOSIE TUBBS TUCKER TULLY TURK TURLEY TURNAGE TURNBULL TURNER TURPIN
  TUTTLE TWITCHELL UDALL UHL ULIBARRI ULLOA ULMER ULRICH UNDERDOWN UNDERHILL UNDERWOOD UNGER UNRUH UPTON URBINA URENA
  URIARTE URIAS URIBE URIOSTEGUI URQUIDEZ URREA URRUTIA USHER UTTER VACA VACCARO VAIL VALADEZ VALDES VALDEZ VALDIVIA
  VALDOVINOS VALENCIA VALENTI VALENZUELA VALLADARES VALLEJO VALLES VALVERDE VANDENBERG VANDER VANDERHART VANDERPOOL
  VANEGAS VANTAGE VAQUERA VARELA VARELAS VARGA VARGAS VARGO VARNER VASQUEZ VAUGHAN VAUGHT VAZQUEZ VEGA VELA VELARDE
  VELASCO VELASQUEZ VELAZQUEZ VELETA VELEZ VELIZ VELOZ VENCES VENEGAS VENZOR VERDIN VERDUGO VERDUZCO VERGARA VERMA
  VERRADO VEST VETTER VICK VICKERS VIDALES VIDRIO VIERA VIEYRA VIGIL VILLA VILLAFANA VILLAGES VILLAGOMEZ VILLAGRANA
  VILLALBA VILLALOBOS VILLALON VILLALPANDO VILLANUEVA VILLAREAL VILLARREAL VILLASENOR VILLATORO VILLAVERDE VILLEGAS
  VILLELA VILLEZCAS VIRAMONTES VISOSO VISSER VITAL VITALE VIVEROS VIZCARRA VO VOGEL VOGT VOIGT VOITA VOLK VOLLMER
  VOLPE VON VOORHEES VOSS VYAS WACKER WADDELL WADSWORTH WAGGONER WAGNER WAGONER WAHL WAITE WAKEFIELD WALD WALDEN
  WALDRON WALKER WALL WALLEN WALLER WALLIN WALLING WALLIS WALLS WALSH WALSTON WALTERS WALTON WALTZ WALWORTH WALZ WANG
  WARD WARDA WARDEN WARE WARFIELD WARNER WARRICK WASHBURN WASHINGTON WASSERMAN WASSON WATERMAN WATERS WATKINS WATSON
  WATT WATTERS WATTS WAUGH WAY WEATHERLY WEATHERS WEAVER WEBB WEBBER WEBER WEBSTER WEDDLE WEED WEEKS WEESE WEGNER
  WEIDNER WEIGEL WEILAND WEILER WEIMER WEINBERG WEINER WEINSTEIN WEINTRAUB WEIR WEIS WEISMAN WEISS WEISSMAN WEITZEL
  WELCH WELKER WELLER WELLMAN WELLS WELSH WELTY WENDT WENG WENGER WENTWORTH WENTZ WENZEL WERTH WERTZ WESSEL WEST
  WESTBROOK WESTER WESTERMAN WESTFALL WESTOVER WESTPHAL WETZEL WHALEN WHALEY WHARTON WHEAT WHEATLEY WHEATON WHEELER
  WHELAN WHETTEN WHIPPLE WHISLER WHITAKER WHITCOMB WHITE WHITEHEAD WHITEHOUSE WHITEMAN WHITENER WHITESIDE WHITFIELD
  WHITING WHITLEY WHITLOCK WHITMAN WHITMER WHITMORE WHITSON WHITT WHITTAKER WHITTEMORE WHITTEN WHITTINGTON WHITWORTH
  WHYTE WICK WICKS WIDMER WIEBE WIENS WIERZGACZ WIESE WIGGINS WIGHT WILCOX WILD WILDE WILDER WILES WILHELM WILHITE
  WILK WILKE WILKERSON WILKES WILKINS WILKINSON WILLETT WILLEY WILLIAMS WILLIAMSON WILLINGHAM WILLOUGHBY WILLS WILLSON
  WILSON WILT WIMMER WINCHESTER WINGFIELD WINGO WINKLER WINN WINSLOW WINSOR WINTER WINTERS WIRTH WISE WISEMAN
  WISNIEWSKI WITHERS WITT WITTE WITTER WOJCIK WOLD WOLF WOLFE WOLFF WOLFORD WOMACK WONG WOOD WOODALL WOODARD WOODBURY
  WOODCOCK WOODFORD WOODMAN WOODRUFF WOODS WOODSON WOODWARD WOODWORTH WOOLDRIDGE WOOLF WOOLLEY WOOLSEY WOOTEN WORDEN
  WORKMAN WORLEY WORRELL WORTHINGTON WORTHY WOZNIAK WRAY WREN WRIGHT WROBEL WRUBLIK WU WYCKOFF WYMAN WYNNE XIE YADAV
  YALDA YAMAMOTO YANES YANEZ YAP YARBROUGH YATES YAZZIE YBANEZ YBARRA YEAGER YEE YEH YEO YEPEZ YEPIZ YEUNG YINGLING
  YIP YODER YOO YORK YOST YOUKHANA YOUKHANNA YOUNAN YOUNG YOUNGBLOOD YOUNGER YOUNT ZAHN ZAMANI ZAMARRIPA ZAMARRON
  ZAMBRANO ZAMORA ZAMORANO ZAMUDIO ZAPATA ZAPIEN ZARAGOZA ZARATE ZARCO ZATARAIN ZAVALA ZAYA ZAYAS ZAZUETA ZEIGLER
  ZELAYA ZELLER ZEMAN ZENDEJAS ZENG ZEPEDA ZERMENO ZHANG ZHAO ZHOU ZHU ZIEGLER ZIELINSKI ZIMMER ZIMMERMAN ZIMMERMANN
  ZINK ZINN ZOU ZUBIA ZUKOWSKI ZUNIGA
`.split(/\s+/).filter(Boolean));
// === END GENERATED name tables ===

// ===================================== owners and buyers =====================================
// The Assessor writes owner names "LAST FIRST [MIDDLE] [SUFFIX]", co-owners after "/" (and, in older rows, spouses
// after "&"), e.g. "HERNANDEZ DONALD M/RITA C", "AGUILAR GABRIEL/MORENO CARLA", "VERA DAVID R & FRANCES M".
// A name is a company when it names an organisation or a trust (or holds a digit, "_" or a joined "C&M"); a trailing
// "TR" / "TRS" / "TRUSTEE(S)" after a person's name marks that person as trustee ("KNEALE HEATHER LYNNE TR"): the
// person is the owner of record. "ETAL" ("and others") names nobody and is dropped. A co-owner part (after "/" or "&")
// is read by coOwnerName; one that cannot be read surely is not written (counted). Text in natural order
// ("JOHN AND MARY SMITH") is not written (counted). No name is made up.
export const COMPANY = /\b(L ?L ?C|L ?L ?L ?P|INC|INCORPORATED|CORP|CORPORATION|CO|COMPANY|L ?P|LLP|PLLC|LTD|LIMITED|TRUST|TRUSTS|TRST|BANK|ASSN|ASSOC|ASSOCIATES|ASSOCIATION|HOA|HOMEOWNERS|CONDOMINIUM|CONDOMINIUMS|COMMUNITY|REALTY|HOLDINGS?|PROPERTIES|PROPERTY|DEVELOPMENT|DEVELOPERS|MANAGEMENT|MGMT|GROUP|ENTERPRISES?|PARTNERS|PARTNERSHIP|CHURCH|MINISTRIES|MINISTRY|DIOCESE|FOUNDATION|AUTHORITY|DISTRICT|DIST|CITY|TOWN|COUNTY|STATE|SCHOOL|SCHOOLS|COLLEGE|UNIVERSITY|HOSPITAL|FUND|SERVICES|SOLUTIONS|NATIONAL|INTERNATIONAL|MORTGAGE|LENDING|FINANCIAL|FEDERAL|INVESTMENTS?|INVESTORS|CAPITAL|EQUITY|VENTURES?|HOMES|BUILDERS?|CONSTRUCTION|ESTATE|ESTATES|CENTER|SOCIETY|CLUB|RESIDENTIAL|USA|AMERICA|HOUSING|COMMISSION|BOARD|DEPT|DEPARTMENT|INSTITUTE|ACADEMY|REIT|BORROWER|ISSUER|RENTALS?|APARTMENTS?|ACQUISITIONS|RAILROAD|RAILWAY|FAMILY|REV|REVOCABLE|IRREVOCABLE|LIVING|LIV|AGENCY|UNITED|TRIBE|INDIAN|COMMUNITIES|GOVERNMENT|OF)\b|\d|_|\S&|&\S/;
const TRUSTEE = /\s+(TR|TRS|TRUSTEE|TRUSTEES|TTEE|TTEES)$/;
const ETAL = /\s*\bET\s?AL\b\.?/g;
const SUFFIX = { JR: 'Jr.', 'JR.': 'Jr.', SR: 'Sr.', 'SR.': 'Sr.', II: 'II', III: 'III', IV: 'IV', MD: 'MD', DDS: 'DDS', PHD: 'PhD', ESQ: 'Esq.' };
// words that belong to the last name that follows them: "PEREZ DE LOPEZ GRACIELA", "DI PUORTO HELLEN", "DE LA CRUZ ANA".
// Not LE, DO, DA, DU, AL, EL: they are last names of their own here ("LE THUY", "DO MINH").
const PARTICLE = new Set(['DE', 'DEL', 'DELA', 'DAS', 'DI', 'DOS', 'LA', 'LOS', 'VAN', 'VON', 'DER', 'DEN', 'ST', 'ST.', 'SAN', 'SANTA', 'MC', 'MAC', 'VANDER', 'VANDEN']);
// inside a name only the Spanish ones join two last names ("PEREZ DE LOPEZ"); "NGUYEN VAN AN BINH" keeps VAN a middle name
const INNER_PARTICLE = new Set(['DE', 'DEL', 'DELA', 'LA', 'LOS']);
const NAME_RE = /^[A-Z][a-z]*([ \-',.][A-Za-z][a-z]*)*$/;
const MIDDLE_RE = /^[A-Z][a-zA-Z\s\-',.]*$/;
const tc = (x) => x.toLowerCase().replace(/(^|[ \-'])([a-z])/g, (m, p, c) => p + c.toUpperCase());

function personOf(last, first, middle, suffix) {
  const p = { kind: 'person', first_name: tc(first), last_name: tc(last), middle_name: middle ? tc(middle) : null, suffix_name: suffix };
  if (!NAME_RE.test(p.first_name) || !NAME_RE.test(p.last_name) || (p.middle_name && !MIDDLE_RE.test(p.middle_name))) return { kind: 'skipped', reason: 'not_a_lexicon_name' };
  return p;
}
const splitSuffix = (toks) => (toks.length > 1 && SUFFIX[toks[toks.length - 1]] ? [toks.slice(0, -1), SUFFIX[toks[toks.length - 1]]] : [toks, null]);

/** "LAST [PARTICLE LAST] FIRST [MIDDLE...] [SUFFIX]" -> person, or skipped. */
export function fullName(text) {
  const [toks, suffix] = splitSuffix(text.split(' '));
  let i = 0; const last = [];
  while (i < toks.length && PARTICLE.has(toks[i])) last.push(toks[i++]);
  if (i < toks.length) last.push(toks[i++]);
  while (i + 2 < toks.length && INNER_PARTICLE.has(toks[i])) { while (i + 1 < toks.length && INNER_PARTICLE.has(toks[i])) last.push(toks[i++]); last.push(toks[i++]); }
  if (i >= toks.length) return { kind: 'skipped', reason: 'no_first_name' };
  return personOf(last.join(' '), toks[i], toks.slice(i + 1).join(' ') || null, suffix);
}

/**
 * A co-owner part after "/" or "&", the previous person's last name `prevLast` (upper case). One word, or a first name
 * and an initial, keeps prevLast. Two or more full words: "LAST FIRST ..." when the first word is prevLast's first word,
 * a last-name particle or one of this county's last names (LAST_NAMES); "FIRST MIDDLE" with prevLast when it is one of
 * its first names (FIRST_NAMES); otherwise not written.
 */
export function coOwnerName(text, prevLast) {
  const [toks, suffix] = splitSuffix(text.split(' '));
  const shared = () => personOf(prevLast, toks[0], toks.slice(1).join(' ') || null, suffix);
  if (toks.length === 1 || (toks.length === 2 && toks[1].length === 1)) return shared();
  if (toks[0] === prevLast.split(' ')[0] || PARTICLE.has(toks[0])) return fullName(text);
  if (FIRST_NAMES.has(toks[0])) return shared();
  if (LAST_NAMES.has(toks[0])) return fullName(text);
  return { kind: 'skipped', reason: 'co_owner_name_order_unknown' };
}

/**
 * An Assessor owner or affidavit grantee text -> [{ kind: 'person', first_name, last_name, middle_name, suffix_name } |
 * { kind: 'company', name } | { kind: 'skipped', reason }], in the order written. truncated: the text filled its
 * column (the affidavit's 45 characters), so its last part may be cut and is not written.
 */
export function ownersOf(value, { truncated = false } = {}) {
  const text = str(value);
  if (!text) return [];
  const out = [];
  const parts = text.split('/').map((x) => str(x));
  if (truncated) { parts.pop(); out.push({ kind: 'skipped', reason: 'cut_at_column_width' }); }
  // prevLast: the last name a following co-owner part may share; lost after a part that was not written
  let prevLast = null; let lost = false;
  for (const raw of parts) {
    const seg = str((raw || '').replace(ETAL, ' '));
    if (!seg) continue; // "ETAL" alone
    if (COMPANY.test(seg)) { out.push({ kind: 'company', name: seg }); prevLast = null; lost = false; continue; }
    const name = str(seg.replace(TRUSTEE, '')) || seg;
    const skip = (reason) => { out.push({ kind: 'skipped', reason }); prevLast = null; lost = true; };
    if (/\bAND\b/.test(name)) { skip('natural_order'); continue; }
    if (!/^[A-Z][A-Z .'\-&]*$/.test(name)) { skip('not_a_lexicon_name'); continue; }
    for (const [j, piece] of name.split(/\s*&\s*/).filter(Boolean).entries()) {
      let p;
      if (prevLast) p = coOwnerName(piece, prevLast);
      else if (j > 0) p = { kind: 'skipped', reason: 'co_owner_name_order_unknown' };
      else if (!piece.includes(' ')) p = lost ? { kind: 'skipped', reason: 'co_owner_name_order_unknown' } : { kind: 'company', name: piece }; // one word: no person name
      // the first person of the text, or one after a company, is "LAST FIRST"; after a part not written only a sure one
      else if (!lost || LAST_NAMES.has(piece.split(' ')[0]) || PARTICLE.has(piece.split(' ')[0])) p = fullName(piece);
      else p = { kind: 'skipped', reason: 'co_owner_name_order_unknown' };
      out.push(p);
      if (p.kind === 'person') { prevLast = p.last_name.toUpperCase(); lost = false; } else if (p.kind === 'skipped') { prevLast = null; lost = true; }
    }
  }
  return out;
}

const STRUCT_NULLS = ['architectural_style_type', 'attachment_type', 'exterior_wall_material_primary', 'exterior_wall_material_secondary', 'exterior_wall_condition', 'exterior_wall_insulation_type', 'flooring_material_primary', 'flooring_material_secondary', 'subfloor_material', 'flooring_condition', 'interior_wall_structure_material', 'interior_wall_surface_material_primary', 'interior_wall_surface_material_secondary', 'interior_wall_finish_primary', 'interior_wall_finish_secondary', 'interior_wall_condition', 'roof_covering_material', 'roof_underlayment_type', 'roof_structure_material', 'roof_design_type', 'roof_condition', 'roof_age_years', 'gutters_material', 'gutters_condition', 'roof_material_type', 'foundation_type', 'foundation_material', 'foundation_waterproofing', 'foundation_condition', 'ceiling_structure_material', 'ceiling_surface_material', 'ceiling_insulation_type', 'ceiling_height_average', 'ceiling_condition', 'exterior_door_material', 'interior_door_material', 'window_frame_material', 'window_glazing_type', 'window_operation_type', 'window_screen_material', 'primary_framing_material', 'secondary_framing_material', 'structural_damage_indicators'];
const LOT_NULLS = ['lot_length_feet', 'lot_width_feet', 'landscaping_features', 'view', 'fencing_type', 'fence_height', 'fence_length', 'driveway_material', 'driveway_condition', 'lot_condition_issues'];
const UTILITY_NULLS = ['cooling_system_type', 'electrical_panel_capacity', 'electrical_wiring_type', 'electrical_wiring_type_other_description', 'heating_system_type', 'hvac_condensing_unit_present', 'hvac_unit_condition', 'hvac_unit_issues', 'plumbing_system_type', 'plumbing_system_type_other_description', 'public_utility_type', 'sewer_type', 'smart_home_features', 'smart_home_features_other_description', 'solar_panel_type', 'solar_panel_type_other_description', 'water_source_type'];
const LAYOUT_NULLS = ['cabinet_style', 'clutter_level', 'condition_issues', 'countertop_material', 'decor_elements', 'design_style', 'fixture_finish_quality', 'flooring_material_type', 'flooring_wear', 'furnished', 'has_windows', 'lighting_features', 'natural_light_quality', 'paint_condition', 'pool_condition', 'pool_equipment', 'pool_surface_type', 'pool_type', 'pool_water_quality', 'safety_features', 'size_square_feet', 'spa_type', 'view_type', 'visible_damage', 'window_design_type', 'window_material_type', 'window_treatment_type'];

// ===================================== geometry =====================================
// NAD83(HARN) / Arizona Central (ft), EPSG:2868: Transverse Mercator on GRS80, lat0 31, lon0 -111.916666667,
// k0 0.9999, false easting 700000 international feet. Inverse by the Krueger series (order n^4: well under a
// millimetre here), then NAD83(HARN) -> WGS 84 by the 7-parameter Helmert transformation (coordinate frame rotation)
// that PROJ applied to the published polygons: tx -0.991, ty 1.9072, tz 0.5129 m; rx -0.02579, ry -0.00965,
// rz -0.01166 arc seconds; no scale. Checked on 975 published vertices: equal at 7 decimals (one rounding tie).
const TM = (() => {
  const a = 6378137, f = 1 / 298.257222101, k0 = 0.9999, FT = 0.3048;
  const e2 = f * (2 - f), e = Math.sqrt(e2), ew2 = (1 / 298.257223563) * (2 - 1 / 298.257223563), n = f / (2 - f), n2 = n * n, n3 = n2 * n, n4 = n3 * n;
  const A = (a / (1 + n)) * (1 + n2 / 4 + n4 / 64);
  const alpha = [n / 2 - (2 * n2) / 3 + (5 * n3) / 16 + (41 * n4) / 180, (13 * n2) / 48 - (3 * n3) / 5 + (557 * n4) / 1440, (61 * n3) / 240 - (103 * n4) / 140, (49561 * n4) / 161280];
  const beta = [n / 2 - (2 * n2) / 3 + (37 * n3) / 96 - n4 / 360, n2 / 48 + n3 / 15 - (437 * n4) / 1440, (17 * n3) / 480 - (37 * n4) / 840, (4397 * n4) / 161280];
  const delta = [2 * n - (2 * n2) / 3 - 2 * n3 + (116 * n4) / 45, (7 * n2) / 3 - (8 * n3) / 5 - (227 * n4) / 45, (56 * n3) / 15 - (136 * n4) / 35, (4279 * n4) / 630];
  const AS = Math.PI / 180 / 3600, HT = [-0.991, 1.9072, 0.5129], HR = [-0.02579 * AS, -0.00965 * AS, -0.01166 * AS];
  const rad = Math.PI / 180, lat0 = 31 * rad, lon0 = -111.91666666666667 * rad, FE = 700000 * FT;
  const chi0 = Math.asin(Math.tanh(Math.atanh(Math.sin(lat0)) - e * Math.atanh(e * Math.sin(lat0))));
  let xi0 = chi0;
  for (let j = 1; j <= 4; j++) xi0 += alpha[j - 1] * Math.sin(2 * j * chi0);
  const M0 = k0 * A * xi0;
  return (xft, yft) => {
    const xi = (yft * FT + M0) / (k0 * A), eta = (xft * FT - FE) / (k0 * A);
    let xp = xi, ep = eta;
    for (let j = 1; j <= 4; j++) {
      xp -= beta[j - 1] * Math.sin(2 * j * xi) * Math.cosh(2 * j * eta);
      ep -= beta[j - 1] * Math.cos(2 * j * xi) * Math.sinh(2 * j * eta);
    }
    const chi = Math.asin(Math.sin(xp) / Math.cosh(ep));
    let phi = chi;
    for (let j = 1; j <= 4; j++) phi += delta[j - 1] * Math.sin(2 * j * chi);
    const lam = lon0 + Math.atan2(Math.sinh(ep), Math.cos(xp));
    // geodetic (GRS80) -> ECEF -> Helmert -> ECEF -> geodetic (WGS 84)
    const N = a / Math.sqrt(1 - e2 * Math.sin(phi) ** 2);
    const X = N * Math.cos(phi) * Math.cos(lam), Y = N * Math.cos(phi) * Math.sin(lam), Z = N * (1 - e2) * Math.sin(phi);
    const X2 = HT[0] + X + HR[2] * Y - HR[1] * Z, Y2 = HT[1] - HR[2] * X + Y + HR[0] * Z, Z2 = HT[2] + HR[1] * X - HR[0] * Y + Z;
    const p = Math.hypot(X2, Y2);
    let lat = Math.atan2(Z2, p * (1 - ew2));
    for (let i = 0; i < 6; i++) { const Nw = a / Math.sqrt(1 - ew2 * Math.sin(lat) ** 2); lat = Math.atan2(Z2 + ew2 * Nw * Math.sin(lat), p); }
    return [lat / rad, Math.atan2(Y2, X2) / rad];
  };
})();
export const stateplaneToLatLon = TM;
const r7 = (x) => Math.round(x * 1e7) / 1e7;

/**
 * Outer rings of a shapefile polygon record { parts: [start...], points: [[x, y]...] } (feet), as lexicon polygons.
 * A shapefile outer ring runs clockwise (negative shoelace area), a hole counter-clockwise; holes are not written,
 * as published. Rings of fewer than 4 points are not polygons.
 */
export function outerRings(shape) {
  return outerRingParts(shape).map((x) => x.polygon);
}
/** outerRings, each with `part`: the index in shape.parts of the ring (where its points start). */
export function outerRingParts(shape) {
  if (!shape || !Array.isArray(shape.parts) || !Array.isArray(shape.points)) return [];
  const rings = [];
  for (let i = 0; i < shape.parts.length; i++) {
    const ring = shape.points.slice(shape.parts[i], i + 1 < shape.parts.length ? shape.parts[i + 1] : shape.points.length);
    if (ring.length < 4) continue;
    let area2 = 0;
    for (let k = 0; k + 1 < ring.length; k++) area2 += ring[k][0] * ring[k + 1][1] - ring[k + 1][0] * ring[k][1];
    if (area2 >= 0) continue;
    rings.push({ part: i, polygon: ring.map(([x, y]) => { const [lat, lon] = TM(x, y); return { latitude: r7(lat), longitude: r7(lon) }; }) });
  }
  return rings;
}

// ===================================== Residential Master extras =====================================
/** PARK CODE "G2-461 ; C1-200" (type, vehicles, sq ft) and PATIOS "CV-721 ; UC-284" (type, sq ft), per the file spec. */
export function parkCodes(v) {
  return (str(v) || '').split(';').map((x) => x.trim()).filter(Boolean).map((x) => {
    const m = x.match(/^([A-Z])(\d+)\s*[-–]\s*(\d+)$/);
    return m ? { type: m[1], vehicles: Number(m[2]), sqft: Number(m[3]) } : { raw: x };
  });
}
export function patios(v) {
  return (str(v) || '').split(';').map((x) => x.trim()).filter(Boolean).map((x) => {
    const m = x.match(/^(CV|UC)\s*[-–]\s*(\d+)$/);
    return m ? { type: m[1], sqft: Number(m[2]) } : { raw: x };
  });
}

// ===================================== address repair =====================================
/**
 * Whether a street (situs text after the `0` placeholder) starts with a house number rather than a street name. A
 * numbered street name (1ST, 2ND, 3RD, 5TH, 11TH, 42ND: an ordinal whose suffix matches its number) is a street name,
 * so `0 5TH ST` gets its no-number address; any other leading digit (`123 MAIN ST`, `5 ST`) is never taken as a street.
 */
export function startsWithHouseNumber(street) {
  const first = street.split(/\s+/)[0];
  if (!/^\d/.test(first)) return false;
  const m = /^([1-9]\d*)(ST|ND|RD|TH)$/.exec(first);
  if (!m) return true;
  const n = Number(m[1]);
  const want = n % 100 >= 11 && n % 100 <= 13 ? 'TH' : ({ 1: 'ST', 2: 'ND', 3: 'RD' })[n % 10] || 'TH';
  return m[2] !== want;
}

// Split the Seed's unnormalized site address into a new structured address_1 (lexicon normalized_address) linked from
// property_has_address. address_1 cites the Seed's request (`req`).
// Since lexicon #238 the County group requires property_has_address. Its property_to_normalized_address rule needs a
// street name on every address, a street number unless the property is a LandParcel, and a unit for condo-like
// properties. A LandParcel whose situs has a street but no house number gets its address with street_number null
// (decision of 18 Dec: publish, option A): the street is split by the same shared rules, with a placeholder number put
// before it and then dropped, so no part of the placeholder reaches the record. Any other address the rules cannot
// repair leaves no property_has_address link, so that group does not validate; no value is invented.
export function repairSiteAddress(seedAddr, prop, stats, req) {
  if (!seedAddr || !seedAddr.unnormalized_address) { bump(stats, 'address_repair_reason_NO_ADDRESS_TEXT'); return null; }
  let parsed = parseAddress(seedAddr.unnormalized_address, { city: seedAddr.city_name, state: seedAddr.state_code });
  let noNumber = false;
  if (parsed.status !== 'parsed' && parsed.reason === 'NO_HOUSE_NUMBER' && prop.property_type === 'LandParcel') {
    const street = seedAddr.unnormalized_address.replace(/^0+\s+/, '');
    const again = startsWithHouseNumber(street) ? null : parseAddress(`1 ${street}`, { city: seedAddr.city_name, state: seedAddr.state_code });
    if (again && again.status === 'parsed') { parsed = again; noNumber = true; }
  }
  if (parsed.status !== 'parsed') { bump(stats, `address_repair_reason_${parsed.reason}`); return null; }
  if (unitRequired({ propertyType: prop.property_type, ownershipEstateType: prop.ownership_estate_type, structureForm: prop.structure_form, homesAtStreetAddress: 1 })
    && !parsed.fields.unit_identifier) { bump(stats, 'address_repair_reason_UNIT_REQUIRED_NOT_FOUND'); return null; }
  const f = { ...parsed.fields };
  for (const k of ['city_name', 'state_code', 'postal_code']) {
    if (!f[k] && seedAddr[k] && !schemaProblem({ ...f, [k]: seedAddr[k] })) f[k] = seedAddr[k];
  }
  if (noNumber) f.street_number = null;
  bump(stats, noNumber ? 'address_repaired_land_parcel_no_street_number' : 'address_repaired');
  // normalized_address has no township, range, section, block, lot or coordinates (they moved to location)
  return {
    source_http_request: req,
    ...f,
    country_code: seedAddr.country_code || 'US',
    county_name: 'Maricopa',
    route_number: null,
  };
}

/**
 * A condo whose site address has no unit (decision of 22 Dec, as Clark #997 and Cobb #1009). The lexicon's
 * property_to_normalized_address rule needs a unit for a Condominium/Cooperative/Timeshare estate, and the Secured
 * Master situs (SitusAddress + SitusUnitNumber) is the parcel's postal address; the county address point at that
 * street address carries no unit field. True when the site address parses with no unit and the estate is the only
 * thing that needs one: the address is then written without a unit and ownership_estate_type is not written
 * (counted: condo_estate_held_no_unit). property_type and usage stay as the use code says; a property_type Unit, or an
 * ApartmentUnit/Loft form, is not changed. No unit is invented, and the legal description's unit is never used.
 */
const CONDO_ESTATES = new Set(['Condominium', 'Cooperative', 'Timeshare', 'NonWarrantableCondo']);
export function holdCondoEstateWithoutUnit(c, siteAddr) {
  if (!CONDO_ESTATES.has(c.ownership_estate_type) || !siteAddr || !siteAddr.unnormalized_address) return false;
  if (unitRequired({ propertyType: c.property_type, ownershipEstateType: null, structureForm: c.structure_form, homesAtStreetAddress: 1 })) return false;
  const parsed = parseAddress(siteAddr.unnormalized_address, { city: siteAddr.city_name, state: siteAddr.state_code });
  return parsed.status === 'parsed' && !parsed.fields.unit_identifier;
}

/**
 * The property's location (lexicon #238): section/township/range from the parcel layer, lot and block from the
 * Secured Master (as the Seed has them), the county address point's coordinates. Written for every parcel; a part the
 * county does not give is null. Cites the Seed's request (`req`), as address_1 did when these were on it.
 */
export function locationRecord(seedAddr, extra, req) {
  return {
    source_http_request: req,
    township: extra.township ?? null, range: extra.range ?? null, section: extra.section ?? null,
    block: (seedAddr && seedAddr.block) ?? null,
    ...(seedAddr && seedAddr.lot ? { lot: seedAddr.lot } : {}),
    ...(extra.latitude != null ? { latitude: extra.latitude, longitude: extra.longitude } : {}),
  };
}

/** "7 1N 1E" (parcel layer STR) -> { section, township, range }. */
export function parseSTR(v) {
  const m = (str(v) || '').match(/^(\d{1,2}) (\d{1,2}[NS]) (\d{1,2}[EW])$/);
  return m ? { section: m[1], township: m[2], range: m[3] } : null;
}

/**
 * The owners' mailing address (Secured Master MailingAddress1/2, MailingCity, MailingState, MailingPostalCode,
 * MailingCountry) as a lexicon normalized_address: the street line split by the synced _shared/address-repair rules
 * (null street parts when they cannot split it: PO box, care-of, rural route); city, state, ZIP (+4) from their columns
 * when they pass the lexicon patterns. Only a USA address is written (country_code US; null when the column is blank);
 * a foreign one is not (counted).
 */
export function mailingAddress(s, stats = {}) {
  const country = str(s.MailingCountry) ? str(s.MailingCountry).toUpperCase() : null;
  const l1 = str(s.MailingAddress1), l2 = str(s.MailingAddress2);
  if (!l1 && !l2 && !str(s.MailingCity)) return null;
  if (country && !['USA', 'US', 'UNITED STATES'].includes(country)) { bump(stats, 'mailing_address_foreign_not_written'); return null; }
  const C = str(s.MailingCity) ? str(s.MailingCity).toUpperCase() : null, S = str(s.MailingState) ? str(s.MailingState).toUpperCase() : null;
  const zd = (str(s.MailingPostalCode) || '').replace(/[^0-9]/g, '');
  const Z = zd.length === 5 || zd.length === 9 ? zd.slice(0, 5) : null, Z4 = zd.length === 9 ? zd.slice(5) : null;
  const tail = [C, [S, Z].filter(Boolean).join(' ') || null].filter(Boolean).join(' ');
  let f = null;
  for (const l of [[l1, l2].filter(Boolean).join(' '), l1, l2]) {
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
  for (const [k, v] of [['city_name', C], ['state_code', S], ['postal_code', Z], ['plus_four_postal_code', Z4]]) if (!out[k] && v && !schemaProblem({ ...out, [k]: v })) out[k] = v;
  if (!Object.values(out).some((v) => v != null)) return null;
  return { ...out, country_code: country ? 'US' : null, route_number: null };
}

/**
 * Land Components row (Data/Land_Components.txt of Land_Components.zip, one row per parcel): zoning when the parcel
 * lies in one zone (CITYZONE1..4; a parcel split between zones gets none), sewer_type Public (SEWERUTILITY 1) or
 * Septic (SEPTICUTILITY 1), water_source_type Public (WATERUTILITY 1) or Well (WELLUTILITY 1); a pair with both or
 * neither flag set gives null. The file's flood codes (NFI/FWI/FPI/FFI flood influence) are no FEMA zone and its
 * location factors have no lexicon field: not written.
 */
export function landFacts(L) {
  const zones = [...new Set(['CITYZONE1', 'CITYZONE2', 'CITYZONE3', 'CITYZONE4'].map((k) => str(L[k])).filter(Boolean))];
  const on = (k) => str(L[k]) === '1';
  const pick = (a, b, va, vb) => (on(a) && !on(b) ? va : on(b) && !on(a) ? vb : null);
  return { zones: zones.length, zoning: zones.length === 1 ? zones[0] : null,
    sewer_type: pick('SEWERUTILITY', 'SEPTICUTILITY', 'Public', 'Septic'), water_source_type: pick('WATERUTILITY', 'WELLUTILITY', 'Public', 'Well') };
}

/** The roll's SaleDate as YYYY-MM: the file gives YYYY-MM-DD (its spec says MMYYYY; both are read). */
export function rollSaleMonth(v) {
  const x = str(v);
  if (!x) return null;
  let m = x.match(/^(\d{4})-(\d{2})-\d{2}$/);
  if (m) return `${m[1]}-${m[2]}`;
  m = x.match(/^(\d{2})(\d{4})$/);
  return m ? `${m[2]}-${m[1]}` : null;
}
// Affidavit ASSESSORCODE X ("absence of reject/warning/exempt code": a sale the Assessor accepts as an open-market
// sale) -> TypicallyMotivated; every other code (rejects, warnings, exempt transfers) names no lexicon sale type.
export const SALE_TYPE = { X: 'TypicallyMotivated' };
// The affidavit's grantee column holds 45 characters: a name that fills it may be cut.
export const GRANTEE_WIDTH = 45;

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
    // an entity whose fields come from two files cites both requests (property zoning, utility sewer and water)
    for (const r of Array.isArray(req) ? req : req ? [req] : []) link(name, r);
  }
  return { entities: [...out, ...reqs], relationships: rels };
}

// ===================================== mapped work =====================================
// With elephant-cli's map (`package --record-work`), each filled field is recorded as mapped from the capture values it
// was read from. buildGroup names them per field as [object, key] pairs of the parsed captures; this recorder knows
// where each object sits (capture name and keys from the capture's root) and calls map(capture, keys, {entity, field,
// class}) for every pair of a field whose written value is not null. Only the first MAP_DEPTH levels of a capture are
// indexed: every object a field is read from sits there (records[n].fields, records[n].shape), and a polygon's point
// arrays below it are recorded whole through their shape. Without map nothing is indexed or recorded.
const MAP_DEPTH = 4;
export function mappedRecorder(caps, map) {
  if (typeof map !== 'function') return () => {};
  const origin = new WeakMap();
  const index = (capture, node, keys) => {
    origin.set(node, { capture, keys });
    if (keys.length >= MAP_DEPTH) return;
    const isArray = Array.isArray(node);
    for (const k of Object.keys(node)) {
      const child = node[k];
      if (child !== null && typeof child === 'object') index(capture, child, keys.concat(isArray ? Number(k) : k));
    }
  };
  for (const [name, cap] of Object.entries(caps)) if (cap && typeof cap === 'object') index(name, cap, []);
  return (entity, obj, from) => {
    const cls = requestClassOf(entity);
    for (const [field, pairs] of Object.entries(from)) {
      if (obj[field] == null) continue;
      for (const [node, key] of pairs) {
        const at = node && origin.get(node);
        if (!at) throw new Error(`${entity}.${field}: source object is not in a capture`);
        map(at.capture, at.keys.concat(key), { entity, field, class: cls });
      }
    }
  };
}

// ===================================== County group =====================================
const one = (cap, key) => (cap && cap.records && Array.isArray(cap.records[key]) ? cap.records[key] : []);

/**
 * One parcel's County group from its raw rows. caps: { cama, 'sales-affidavits', 'gis-parcels', 'gis-parcel-values',
 * 'gis-address-points' } as written by split.mjs (each { parcel_identifier, source, records }).
 * Returns { entities: [{name, obj}], relationships: [{type, name, from, to}], stats }; "parcel" is the
 * Seed's entity (written by the split, linked here, never rewritten). seedLink: {names, request}, the Seed's
 * entities and the input's source_http_request.json (linkRequests).
 */
// map: ctx.map of elephant-cli (`package --record-work`), or null. Every filled field read from a capture is recorded
// once per source value it was read from (see recordMapped); the values written are the same with or without it.
export function buildGroup(caps, pid, stats = {}, seedLink = null, map = null) {
  const recordMapped = mappedRecorder(caps, map);
  const cama = caps.cama;
  if (!cama) throw new Error(`${pid}: no cama capture`);
  const secured = one(cama, 'secured');
  if (!secured.length) throw new Error(`${pid}: no Secured Master row`);
  if (secured.length > 1) bump(stats, 'secured_rows_repeated', secured.length - 1);
  const s = secured[0]; // as published: a parcel number on two rows keeps its first row (file order)
  const apn = str(s.FolioKey);
  if (apn !== pid) throw new Error(`Secured Master row is for ${apn}, not ${pid}`);
  const req = {
    secured: sourceRequest(cama.source.secured.request.url),
    residential: cama.source.residential ? sourceRequest(cama.source.residential.request.url) : null,
    commercial: cama.source.commercial ? sourceRequest(cama.source.commercial.request.url) : null,
  };
  const base = { source_http_request: req.secured };
  const entities = []; const relationships = []; const rc = {};
  // from: per field, the [object, key] pairs of the parsed captures its value was read from
  const ent = (name, obj, from = null) => { entities.push({ name, obj }); if (from) recordMapped(name, obj, from); return name; };
  const rel = (type, from, to) => { rc[type] = (rc[type] || 0) + 1; relationships.push({ type, name: `relationship_${type}_${rc[type]}`, from, to }); };

  // ---------- land components (zoning, sewer, water) ----------
  const lc = caps['land-components'];
  const lrows = lc ? (lc.records || []) : [];
  if (lrows.length > 1) bump(stats, 'land_component_rows_repeated', lrows.length - 1);
  const L = lrows[0] || null;
  if (L && str(L.PARCELNUMBER) !== apn) throw new Error(`${pid}: land components row for ${L.PARCELNUMBER}`);
  const landInfo = L ? landFacts(L) : {};
  if (L && landInfo.zoning == null && landInfo.zones > 1) bump(stats, 'zoning_not_written_several_zones');
  const lreq = L ? sourceRequest(lc.source.request.url) : null;
  const zoneRefs = L ? ['CITYZONE1', 'CITYZONE2', 'CITYZONE3', 'CITYZONE4'].filter((k) => str(L[k])).map((k) => [L, k]) : [];
  // one utility per property (property_has_utility is a single link): the residential fixture count and the land
  // file's sewer and water, citing each file it was read from
  let utilityDone = false;
  const utilityOf = (res, resFrom) => {
    if (utilityDone) return;
    const lf = { ...(landInfo.sewer_type ? { sewer_type: landInfo.sewer_type } : {}), ...(landInfo.water_source_type ? { water_source_type: landInfo.water_source_type } : {}) };
    const hasLand = Object.keys(lf).length > 0;
    if (!res && !hasLand) return;
    utilityDone = true;
    const reqs = [res && res.req, hasLand && lreq].filter(Boolean);
    rel('property_has_utility', prop, ent('utility', { source_http_request: reqs.length === 1 ? reqs[0] : reqs, ...nulls(UTILITY_NULLS),
      ...(res ? { plumbing_fixture_count: res.plumbing_fixture_count } : {}), ...lf },
    { ...(resFrom || {}), sewer_type: L ? [[L, 'SEWERUTILITY'], [L, 'SEPTICUTILITY']] : [], water_source_type: L ? [[L, 'WATERUTILITY'], [L, 'WELLUTILITY']] : [] }));
  };

  // ---------- property ----------
  const c = classify(s.PUC, str(s.PropertyType));
  if (c.property_type === 'LandParcel' && c.property_usage_type == null) bump(stats, `unmapped_puc_${str(s.PUC) ?? 'blank'}`);
  // the site address (address_1 below): the Secured Master's situs (the Seed's, a unit it repeats read once) first;
  // without a street there, the Residential Master row's situs, then the GIS parcel feature's, citing the file read
  const seed = seedFiles(s, req.secured);
  let siteAddr = { ...seed.address, ...securedSitusAddress(s) }; let siteReq = seed.request;
  if (!siteAddr.unnormalized_address) {
    const res = one(cama, 'residential').find((x) => str(x.ParcelNumber) === apn);
    const alt = residentialSitusAddress(res);
    if (alt.unnormalized_address && req.residential) { siteAddr = alt; siteReq = req.residential; bump(stats, 'address_from_residential_master'); }
  }
  if (!siteAddr.unnormalized_address && caps['gis-parcels']) {
    const alt = gisSitusAddress(caps['gis-parcels'].records);
    if (alt.unnormalized_address) { siteAddr = alt; siteReq = sourceRequest(caps['gis-parcels'].source.request.url); bump(stats, 'address_from_gis_parcel'); }
  }
  if (holdCondoEstateWithoutUnit(c, siteAddr)) { c.ownership_estate_type = null; bump(stats, 'condo_estate_held_no_unit'); }
  const yr = int(s.ConstrYear); const living = int(s.LivingArea); const nu = int(s.NumUnits); const impr = money(s.ImprovementValue);
  const prop = ent('property', {
    ...base, ...(landInfo.zoning ? { source_http_request: [req.secured, lreq], zoning: landInfo.zoning } : {}), parcel_identifier: apn,
    property_type: c.property_type, property_legal_description_text: null,
    ...(c.property_usage_type ? { property_usage_type: c.property_usage_type } : {}),
    ...(c.structure_form ? { structure_form: c.structure_form } : {}),
    ...(c.ownership_estate_type ? { ownership_estate_type: c.ownership_estate_type } : {}),
    ...(c.number_of_units_type ? { number_of_units_type: c.number_of_units_type } : {}),
    ...(yr >= 1800 && yr <= TAX_YEAR ? { property_structure_built_year: yr } : {}),
    ...(living > 0 ? { livable_floor_area: String(living) } : {}),
    ...(nu > 0 ? { number_of_units: nu } : {}),
    ...(str(s.MCR_Name) ? { subdivision: str(s.MCR_Name) } : {}),
    ...(str(s.PropertyType) === 'VACANT' ? { build_status: 'VacantLand' } : impr > 0 ? { build_status: 'Improved' } : {}),
  }, (() => {
    const use = [[s, 'PUC'], [s, 'PropertyType']];
    return { parcel_identifier: [[s, 'FolioKey']], property_type: use, property_usage_type: use, structure_form: use,
      ownership_estate_type: use, number_of_units_type: use, property_structure_built_year: [[s, 'ConstrYear']],
      livable_floor_area: [[s, 'LivingArea']], number_of_units: [[s, 'NumUnits']], subdivision: [[s, 'MCR_Name']],
      build_status: [[s, 'PropertyType'], [s, 'ImprovementValue']], zoning: zoneRefs };
  })());
  rel('property_has_parcel', prop, 'parcel');

  // ---------- parcel polygons (gis-parcels) and STR ----------
  const gis = caps['gis-parcels'];
  const feats = gis ? (gis.records || []) : [];
  const strs = new Set(feats.map((r) => str(r.attributes && r.attributes.STR)).filter(Boolean));
  const strParsed = strs.size === 1 ? parseSTR([...strs][0]) : null;
  if (strs.size > 1) bump(stats, 'str_conflicting');
  if (feats.length) {
    const greq = sourceRequest(gis.source.request.url);
    const seen = new Set(); let gi = 0;
    for (const r of feats) {
      if (str(r.attributes && r.attributes.APN) !== apn) throw new Error(`${pid}: parcel feature for ${r.attributes && r.attributes.APN}`);
      for (const { part, polygon } of outerRingParts(r.shape)) {
        const k = JSON.stringify(polygon);
        if (seen.has(k)) { bump(stats, 'geometry_identical_ring_not_repeated'); continue; }
        seen.add(k);
        rel('parcel_has_geometry', 'parcel', ent(`geometry_${++gi}`, { source_http_request: greq, polygon }, { polygon: [[r.shape.parts, part]] }));
      }
    }
    if (gi) bump(stats, 'geometries', gi);
  }

  // ---------- site address (address_1) ----------
  const extra = { ...(strParsed || {}) };
  const ap = caps['gis-address-points'];
  const pts = ap ? (ap.records || []) : [];
  if (pts.length) {
    const coords = new Set(pts.filter((p) => p.geometry && Number.isFinite(p.geometry.x) && Number.isFinite(p.geometry.y)).map((p) => `${r7(p.geometry.y)},${r7(p.geometry.x)}`));
    if (coords.size === 1) { const [la, lo] = [...coords][0].split(',').map(Number); extra.latitude = la; extra.longitude = lo; bump(stats, 'address_point_located'); }
    else bump(stats, coords.size ? 'address_point_ambiguous' : 'address_point_without_geometry');
  }
  const site = repairSiteAddress(siteAddr, entities[0].obj, stats, siteReq);
  if (site) rel('property_has_address', prop, ent('address_1', site));
  const strRefs = feats.filter((f) => f.attributes && str(f.attributes.STR)).map((f) => [f.attributes, 'STR']);
  const xy = pts.filter((p) => p.geometry && Number.isFinite(p.geometry.x) && Number.isFinite(p.geometry.y));
  rel('property_has_location', prop, ent('location', locationRecord(seed.address, extra, seed.request), {
    section: strRefs, township: strRefs, range: strRefs, block: [[s, 'Parcel_Block']], lot: [[s, 'Lot']],
    latitude: xy.map((p) => [p.geometry, 'y']), longitude: xy.map((p) => [p.geometry, 'x']) }));

  // ---------- tax ----------
  const land = money(s.LandValue), fcv = money(s.FCV), alpv = money(s.AssessedLPV);
  if (fcv != null || land != null || impr != null) {
    rel('property_has_tax', prop, ent('tax_1', {
      ...base, tax_year: TAX_YEAR, property_land_amount: land, property_building_amount: impr,
      ...(fcv != null && fcv >= 0 ? { property_market_value_amount: fcv } : {}),
      ...(alpv != null && alpv >= 0 ? { property_assessed_value_amount: alpv } : {}),
      monthly_tax_amount: null, period_start_date: null, period_end_date: null,
    }, { property_land_amount: [[s, 'LandValue']], property_building_amount: [[s, 'ImprovementValue']],
      property_market_value_amount: [[s, 'FCV']], property_assessed_value_amount: [[s, 'AssessedLPV']] }));
  }
  const pv = caps['gis-parcel-values'];
  const vals = pv ? (pv.records || []) : [];
  if (vals.length > 1) bump(stats, 'parcel_values_rows_repeated', vals.length - 1);
  // the layer has one feature per APN; if it ever repeats, the highest OBJECTID is the current one
  const v = [...vals].sort((x, y) => (y.attributes.OBJECTID || 0) - (x.attributes.OBJECTID || 0))[0];
  if (v) {
    const a = v.attributes; const vy = int(a.ParcelValuationYear);
    if (str(a.APN) !== apn) throw new Error(`${pid}: parcel values row for ${a.APN}`);
    const land2 = money(a.LandFullCashValue), impr2 = money(a.ImprovementFullCashValue), fcv2 = money(a.FullCashValue), alpv2 = money(a.AssessedLimitedPropertyValue);
    if (vy == null) bump(stats, 'parcel_values_without_year');
    else if (vy === TAX_YEAR) bump(stats, 'parcel_values_same_year_as_roll');
    else if (fcv2 != null || land2 != null || impr2 != null) {
      rel('property_has_tax', prop, ent('tax_2', {
        source_http_request: sourceRequest(v.request.url),
        tax_year: vy, property_land_amount: land2, property_building_amount: impr2,
        ...(fcv2 != null && fcv2 >= 0 ? { property_market_value_amount: fcv2 } : {}),
        ...(alpv2 != null && alpv2 >= 0 ? { property_assessed_value_amount: alpv2 } : {}),
        monthly_tax_amount: null, period_start_date: null, period_end_date: null,
      }, { tax_year: [[a, 'ParcelValuationYear']], property_land_amount: [[a, 'LandFullCashValue']],
        property_building_amount: [[a, 'ImprovementFullCashValue']], property_market_value_amount: [[a, 'FullCashValue']],
        property_assessed_value_amount: [[a, 'AssessedLimitedPropertyValue']] }));
    }
  }

  // ---------- lot ----------
  const sqft = int(s.TotalSqFt);
  if (sqft > 0) {
    const ac = sqft / 43560;
    rel('property_has_lot', prop, ent('lot', { ...base, ...nulls(LOT_NULLS), lot_area_sqft: sqft, lot_size_acre: Math.round(ac * 1e6) / 1e6, lot_type: ac > 0.25 ? 'GreaterThanOneQuarterAcre' : 'LessThanOrEqualToOneQuarterAcre' },
    { lot_area_sqft: [[s, 'TotalSqFt']], lot_size_acre: [[s, 'TotalSqFt']], lot_type: [[s, 'TotalSqFt']] }));
  }

  // ---------- residential improvement (Residential Master) ----------
  const resRows = one(cama, 'residential');
  if (resRows.length > 1) bump(stats, 'residential_rows_repeated', resRows.length - 1);
  const r = resRows[0];
  let li = 0;
  const layout = (parent, relType, obj, from) => rel(relType, parent, ent(`layout_${++li}`, obj, from));
  if (r) {
    if (str(r.ParcelNumber) !== apn) throw new Error(`${pid}: residential row for ${r.ParcelNumber}`);
    const rbase = { source_http_request: req.residential };
    const code = (x) => str(x)?.match(/^([A-Z]{2}) - /)?.[1] ?? null;
    const [wall, frame] = WALL[code(r.ExteriorWallMaterial)] ?? [null, null];
    const [cover, rtype] = ROOF[code(r.RoofMaterial)] ?? [null, null];
    const stories = int(r.StoryCount);
    const f1 = int(r['1stFloor']), f2 = int(r['2ndFloor']), f3 = int(r['3rdFloor']);
    const upper = (f2 > 0 ? f2 : 0) + (f3 > 0 ? f3 : 0);
    rel('property_has_structure', prop, ent('structure', {
      ...rbase, ...nulls(STRUCT_NULLS),
      exterior_wall_material_primary: wall, primary_framing_material: frame, roof_covering_material: cover, roof_material_type: rtype,
      ...(stories > 0 ? { number_of_stories: stories } : {}),
      ...(f1 > 0 ? { finished_base_area: f1 } : {}),
      ...(upper > 0 ? { finished_upper_story_area: upper } : {}),
    }, { exterior_wall_material_primary: [[r, 'ExteriorWallMaterial']], primary_framing_material: [[r, 'ExteriorWallMaterial']],
      roof_covering_material: [[r, 'RoofMaterial']], roof_material_type: [[r, 'RoofMaterial']], number_of_stories: [[r, 'StoryCount']],
      finished_base_area: [[r, '1stFloor']], finished_upper_story_area: [f2 > 0 && [r, '2ndFloor'], f3 > 0 && [r, '3rdFloor']].filter(Boolean) }));
    const fixtures = int(r.BathroomFixtures);
    if (fixtures != null && fixtures >= 0) utilityOf({ req: req.residential, plumbing_fixture_count: fixtures }, { plumbing_fixture_count: [[r, 'BathroomFixtures']] });
    // carports, patios and the pool: one layout each, with its square footage
    const counter = {};
    // column: the Residential Master column the space and its size were read from
    const outdoor = (space_type, size, column) => {
      counter[space_type] = (counter[space_type] || 0) + 1;
      const at = [[r, column]];
      layout(prop, 'property_has_layout', { ...rbase, ...nulls(LAYOUT_NULLS), space_type, space_type_index: String(counter[space_type]), size_square_feet: size, is_exterior: true, is_finished: false },
        { space_type: at, space_type_index: at, size_square_feet: at });
    };
    for (const p of parkCodes(r.ParkCode)) {
      if (p.raw) bump(stats, 'park_code_unparsed');
      else if (p.type === 'C') outdoor('Carport', p.sqft > 0 ? p.sqft : null, 'ParkCode');
      else bump(stats, `park_code_not_written_${p.type}`); // garage (attached or detached not stated), golf cart, porte cochere, RV
    }
    for (const p of patios(r.Patios)) {
      if (p.raw) bump(stats, 'patio_unparsed');
      else outdoor('Patio', p.sqft > 0 ? p.sqft : null, 'Patios');
    }
    const pool = int(r.PoolSqFt);
    if (pool > 0) outdoor('Pool Area', pool, 'PoolSqFt');
  }

  utilityOf(null, null); // no residential fixture count: the land file's sewer and water alone

  // ---------- commercial improvements (Commercial Master): one Building layout each ----------
  // Each improvement with floor area is a Building layout (2 files each, so a parcel of up to about 240 buildings fits
  // the 512-file output). When the parcel has no Residential Master row, one property structure carries the number of
  // buildings, and the stories and framing (structure class) when every building has the same.
  const com = one(cama, 'commercial').filter((x) => {
    if (str(x.fields['Improvement ID']) == null) { bump(stats, 'commercial_row_without_improvement_id'); return false; }
    return true;
  });
  const buildings = com.filter((x) => int(x.fields['Total Floor Area']) > 0)
    .sort((x, y) => (str(x.fields['Improvement ID']) < str(y.fields['Improvement ID']) ? -1 : 1));
  if (com.length > buildings.length) bump(stats, 'commercial_improvement_without_floor_area', com.length - buildings.length);
  buildings.forEach((x, i) => {
    const F = x.fields; const n = i + 1;
    const by = int(F['Construction Year']);
    const done = num(F['Completion Percent']);
    layout(prop, 'property_has_layout', {
      source_http_request: req.commercial,
      ...nulls(LAYOUT_NULLS), space_type: 'Building', space_type_index: String(n), building_number: n,
      ...(by >= 1800 && by <= TAX_YEAR ? { built_year: by } : {}),
      total_area_sq_ft: int(F['Total Floor Area']),
      ...(int(F['Ground Floor Area']) > 0 ? { size_square_feet: int(F['Ground Floor Area']) } : {}),
      is_exterior: false, is_finished: done != null && done >= 1,
    }, { space_type: [[F, 'Improvement ID']], space_type_index: [[F, 'Improvement ID']], building_number: [[F, 'Improvement ID']],
      built_year: [[F, 'Construction Year']], total_area_sq_ft: [[F, 'Total Floor Area']], size_square_feet: [[F, 'Ground Floor Area']],
      is_finished: [[F, 'Completion Percent']] });
  });
  if (buildings.length) {
    bump(stats, 'commercial_buildings', buildings.length);
    if (r) bump(stats, 'commercial_buildings_with_residential_structure');
    else {
      const same = (f) => { const vals = new Set(buildings.map(f)); return vals.size === 1 ? [...vals][0] : null; };
      const stories = same((x) => num(x.fields['Number of Stories']));
      const frame = same((x) => COMMERCIAL_CLASS[str(x.fields['Structure Class'])] ?? null);
      rel('property_has_structure', prop, ent('structure', {
        source_http_request: req.commercial, ...nulls(STRUCT_NULLS),
        primary_framing_material: frame, number_of_buildings: buildings.length,
        ...(stories > 0 ? { number_of_stories: stories } : {}),
      }, { primary_framing_material: buildings.map((x) => [x.fields, 'Structure Class']),
        number_of_buildings: buildings.flatMap((x) => [[x.fields, 'Improvement ID'], [x.fields, 'Total Floor Area']]),
        number_of_stories: buildings.map((x) => [x.fields, 'Number of Stories']) }));
    }
  }

  // ---------- sales: the last affidavit, plus the Secured Master's last deed when it is a later transfer ----------
  const sa = caps['sales-affidavits'];
  const saleRows = sa ? (sa.records || []) : [];
  if (saleRows.length > 1) bump(stats, 'affidavit_rows_repeated', saleRows.length - 1);
  const latestSale = sa ? String(sa.source.captured_at).slice(0, 10) : '9999-12-31';
  const latestRoll = String(cama.source.secured.captured_at).slice(0, 10);
  const sales = [];
  for (const sale of saleRows) {
    if (str(sale.PARCELNUMBER) !== apn) throw new Error(`${pid}: affidavit row for ${sale.PARCELNUMBER}`);
    const date = mmddyyyy(sale.DEEDDATE_MMDDYYYY, latestSale);
    if (!date) bump(stats, 'affidavit_without_valid_deed_date');
    else {
      sales.push({ src: sourceRequest(sa.source.request.url), doc: str(sale.DEEDNUMBER), date, price: money(sale.SALEPRICE), type: str(sale.DEEDTYPE),
        saleType: SALE_TYPE[str(sale.ASSESSORCODE) ?? ''] ?? null, buyer: sale.GRANTEEOWNERNAME,
        at: { date: [[sale, 'DEEDDATE_MMDDYYYY']], price: [[sale, 'SALEPRICE']], doc: [[sale, 'DEEDNUMBER']], type: [[sale, 'DEEDTYPE']], saleType: [[sale, 'ASSESSORCODE']], buyer: [[sale, 'GRANTEEOWNERNAME']] } });
    }
  }
  const rdate = mmddyyyy(s.DeedDate, latestRoll), rdoc = str(s.DeedNumber), rtype = str(s.DeedType);
  if (!rdate) bump(stats, 'roll_deed_without_valid_date');
  else if (rtype === 'PL') bump(stats, 'roll_deed_plat_skipped');
  else {
    const a = sales[0]; const nz = (x) => (x ?? '').replace(/^0+/, '');
    if (a && (a.date === rdate || (rdoc && a.doc && nz(rdoc).endsWith(nz(a.doc))))) { bump(stats, 'roll_deed_same_as_affidavit'); a.owners = true; }
    else if (a && rdate < a.date) bump(stats, 'roll_deed_older_than_affidavit');
    else {
      const sp = money(s.SalePrice);
      const price = rollSaleMonth(s.SaleDate) === rdate.slice(0, 7) ? sp : null;
      sales.push({ src: req.secured, doc: rdoc, date: rdate, price, type: rtype, owners: true,
        at: { date: [[s, 'DeedDate']], price: [[s, 'SalePrice'], [s, 'SaleDate'], [s, 'DeedDate']], doc: [[s, 'DeedNumber']], type: [[s, 'DeedType']] } });
      bump(stats, a ? 'roll_deed_added_second' : 'roll_deed_added_only');
    }
  }
  // Buyers. The roll's owners (OwnerName, with the owners' mailing address) are the buyers of the roll's last deed: the
  // roll deed when it is written as its own sale, or the affidavit when it is the same transfer. Any other affidavit's
  // buyers are its grantees (GRANTEEOWNERNAME; a name that fills the column may be cut, so its last part is not
  // written). Owners whose deed is not written (no valid date, a plat) are not written (counted): every owner hangs on
  // a sale, and the lexicon's person/company -> property links are deprecated.
  const kinds = (list, stat) => {
    for (const o of list) if (o.kind === 'skipped') bump(stats, `${stat}_not_written_${o.reason}`);
    return list.filter((o) => o.kind !== 'skipped');
  };
  const seq = {}; let ownerEnts = null;
  const next = (k) => (seq[k] = (seq[k] || 0) + 1);
  const nameEnt = (o, prefix, sreq, from) => (o.kind === 'company'
    ? ent(`company_${prefix}_${next(`company_${prefix}`)}`, { ...sreq, name: o.name, sunbiz_document_number: null }, { name: from })
    : ent(`person_${prefix}_${next(`person_${prefix}`)}`, { ...sreq, first_name: o.first_name, last_name: o.last_name, middle_name: o.middle_name, prefix_name: null, suffix_name: o.suffix_name, birth_date: null, us_citizenship_status: null, veteran_status: null },
      { first_name: from, last_name: from, middle_name: from, suffix_name: from }));
  const owners = () => {
    if (ownerEnts) return ownerEnts;
    const list = kinds(ownersOf(s.OwnerName), 'owner');
    const mail = list.length ? mailingAddress(s, stats) : null;
    const mailName = mail ? ent('mailing_address_1', { ...base, ...mail }, (() => {
      const st = [[s, 'MailingAddress1'], ...(str(s.MailingAddress2) ? [[s, 'MailingAddress2']] : [])];
      return { street_number: st, street_pre_directional_text: st, street_name: st, street_suffix_type: st, street_post_directional_text: st, unit_identifier: st,
        city_name: [...st, [s, 'MailingCity']], state_code: [...st, [s, 'MailingState']], postal_code: [...st, [s, 'MailingPostalCode']],
        plus_four_postal_code: [...st, [s, 'MailingPostalCode']], country_code: [[s, 'MailingCountry']] };
    })()) : null;
    ownerEnts = list.map((o) => {
      const name = nameEnt(o, 'owner', base, [[s, 'OwnerName']]);
      if (mailName) rel(`${o.kind}_has_mailing_address`, name, mailName);
      return { kind: o.kind, name };
    });
    bump(stats, 'owners', ownerEnts.length);
    return ownerEnts;
  };
  if (!sales.some((x) => x.owners) && str(s.OwnerName)) bump(stats, 'owners_not_written_no_sale_of_their_deed');
  sales.forEach((x, i) => {
    const n = i + 1;
    const sreq = { source_http_request: x.src };
    const sh = ent(`sales_history_${n}`, { ...sreq, ownership_transfer_date: x.date, ...(x.price > 0 ? { purchase_price_amount: x.price } : {}), ...(x.saleType ? { sale_type: x.saleType } : {}) },
      { ownership_transfer_date: x.at.date, purchase_price_amount: x.at.price, sale_type: x.at.saleType || [] });
    rel('property_has_sales_history', prop, sh);
    const dt = DEED[x.type ?? ''];
    if (!dt) bump(stats, `deed_type_unmapped_${x.type ?? 'blank'}`);
    if (x.doc || dt) rel('sales_history_has_deed', sh, ent(`deed_${n}`, { ...sreq, ...(x.doc ? { instrument_number: x.doc } : {}), ...(dt ? { deed_type: dt } : {}) },
      { instrument_number: x.at.doc, deed_type: x.at.type }));
    const buyers = x.owners ? owners()
      : kinds(ownersOf(x.buyer, { truncated: (str(x.buyer) || '').length >= GRANTEE_WIDTH }), 'grantee')
        .map((o) => ({ kind: o.kind, name: nameEnt(o, 'buyer', sreq, x.at.buyer) }));
    for (const b of buyers) rel(`sales_history_has_${b.kind}`, sh, b.name);
  });
  if (sales.length) bump(stats, 'sales', sales.length);

  return { ...linkRequests(entities, relationships, seedLink), stats };
}

export async function handler(ctx) {
  if (!ctx.input.parcel || !ctx.input.parcel.parcel_identifier) throw new Error('input has no parcel.json with a parcel_identifier');
  const pid = ctx.input.parcel && ctx.input.parcel.parcel_identifier;
  const listed = ((ctx.input.captures && ctx.input.captures.captures) || []).map((c) => c.name);
  if (!listed.includes(ANCHOR)) throw new Error(`captures.json lists no ${ANCHOR}`);
  const caps = {};
  for (const name of SOURCES) {
    if (!listed.includes(name)) continue;
    const cap = JSON.parse(await ctx.readCapture(name));
    if (cap.parcel_identifier !== pid) throw new Error(`capture ${name} is for ${cap.parcel_identifier}, not ${pid}`);
    caps[name] = cap;
  }
  // The Seed's parcel is linked to its request. The Seed's address (unnormalized_address) is no class of the County
  // group since lexicon #238: it stays in the Seed only.
  const seedLink = { names: ['parcel'], request: ctx.input.source_http_request || null };
  const { entities, relationships, stats } = buildGroup(caps, pid, {}, seedLink, typeof ctx.map === 'function' ? ctx.map : null);
  // `elephant-cli transform` stages no Seed: the handler writes the parcel entity the group links (the input's parcel.json,
  // unchanged), so every parcel_identifier in the group is the input's.
  await ctx.writeJson('parcel', ctx.input.parcel);
  for (const e of entities) await ctx.writeJson(e.name, e.obj);
  for (const r of relationships) await ctx.writeRelationship(r);
  if (ctx.logger && ctx.logger.info) ctx.logger.info(JSON.stringify({ parcel: pid, stats }));
}
