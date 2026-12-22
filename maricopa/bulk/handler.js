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
// from the parcel layer, lot and block). The Seed itself is never rewritten.

export const config = { timeoutMs: 60000 };

// === BEGIN GENERATED _shared/address-repair (sync.mjs) ===
// master sha256 151fad748cfccdf4b202c099c62338216eaa6331c3b3f61c2955c50d23de15fe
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
const TWO_LETTER_SUFFIX = new Map([['CR', 'Cir'], ['BV', 'Blvd'], ['PY', 'Pkwy'], ['TL', 'Trl']].filter(([, a]) => ALLOWED_SUFFIX.has(a)));
const suffixAt = (toks, i, twoLetter) => SUFFIX.has(toks[i])
  || (twoLetter && TWO_LETTER_SUFFIX.has(toks[i]) && i === toks.length - 1 && !/^\d+$/.test(toks[i - 1])
    && SUFFIX.get(toks[i - 1]) !== TWO_LETTER_SUFFIX.get(toks[i]));
const suffixOf = (t) => SUFFIX.get(t) ?? TWO_LETTER_SUFFIX.get(t);

const UNIT_DESIGNATOR = /^(APT|APARTMENT|UNIT|STE|SUITE|#|LOT|LT|TRLR|BLDG|RM|ROOM|SPC|SPACE|FL|FLOOR|PH|DEPT)$/;
// USPS Publication 28 secondary unit designators that take no number (C2): the word itself is the secondary
// identifier ("0 VILLANOVA DR REAR": unit REAR). Used only for a text the rules above cannot parse.
const NO_RANGE_DESIGNATOR = /^(REAR|FRONT|FRNT|SIDE|UPPER|UPPR|LOWER|LOWR|BASEMENT|BSMT|LOBBY|LBBY|OFFICE|OFC)$/;
// County street-type words that are not USPS Publication 28 suffixes and have no lexicon street_suffix_type
// (TR, TRC, PNT, PTE, OVLK/OVRLK/OVERLOOK, POINTE, CRSG, PVT). After a suffix word they stay in the street name with
// it, as a text with no suffix keeps them ("8960 HUNTCLIFF TRC"): "5150 FOREST RUN TRC" is street FOREST RUN TRC,
// suffix none. Never mapped to a suffix, never dropped. Used only for a text the rules above cannot parse.
const NAME_WORDS = new Set(['TR', 'TRC', 'PNT', 'PTE', 'OVLK', 'OVRLK', 'OVERLOOK', 'POINTE', 'CRSG', 'PVT']);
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
  for (const mode of [{ twoLetter: true }, { ext: true }, { twoLetter: true, ext: true }]) {
    const again = parseOne(text, hint, mode);
    if (again.status === 'parsed') return again;
  }
  return r;
}

function parseOne(text, hint, { twoLetter = false, ext = false }) {
  if (!text || !String(text).trim()) return { status: 'reason', reason: 'NO_ADDRESS_TEXT' };
  // Brackets mean a list of addresses ("472 CANARY LN(472,474,482,484"): not one address.
  if (/[()]/.test(String(text))) return { status: 'reason', reason: 'UNPARSEABLE' };
  const line = splitLine(String(text), hint);
  // USPS Pub 28 drops apostrophes ("HARRY'S PL" -> "HARRYS PL"); a kept "'S" reads as a directional to the lexicon pattern.
  // A backtick is a mistyped apostrophe and is dropped the same way (Denton TX writes suffix "BLVD`"), so it cannot hide a suffix.
  let toks = line.street.replace(/['`]/g, '').replace(/\bU S\b/g, 'US').split(' ').filter(Boolean);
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
    if (UNIT_DESIGNATOR.test(t) && i + 1 < toks.length && i > 0) {
      unit = toks.slice(i + 1).join(' ').replace(/^#/, ''); toks = toks.slice(0, i); unitSource = 'designator'; break;
    }
  }

  // Pre-directional (only if a name still follows). A spelled-out direction followed directly by the only
  // suffix is the street name itself ("NORTH BLVD W" = name NORTH, suffix Blvd, post W).
  let pre = null;
  const d0 = DIR_WORDS[toks[0]] ?? toks[0];
  const dirIsName = toks[0] in DIR_WORDS && suffixAt(toks, 1, twoLetter) && !toks.slice(2).some((_, j) => suffixAt(toks, j + 2, twoLetter));
  if (DIRS.has(d0) && toks.length >= 2 && !dirIsName) { pre = d0; toks.shift(); }

  // Numbered routes ("US HIGHWAY 27", "STATE ROAD 50", "FM 1826"): the whole thing is the name.
  // A state's own route ("NC HWY 210", "SC HIGHWAY 72") is a numbered route too, not street NC + unit 210.
  const ROUTE = new RegExp('^((US|STATE|COUNTY|SR|CR|FM|RM|RR|I|INTERSTATE|OLD|' + STATE_CODES + ') )*(HIGHWAY|HWY|ROAD|RD|ROUTE|RTE|FM|SR|CR)\\s+\\d+[A-Z]?$');
  const lastTok = DIR_WORDS[toks[toks.length - 1]] ?? toks[toks.length - 1];
  const routeToks = toks.length >= 2 && DIRS.has(lastTok) ? toks.slice(0, -1) : toks;
  const isRoute = ROUTE.test(routeToks.join(' '));

  // Rightmost suffix with a name before it.
  let sIdx = -1;
  if (!isRoute) for (let i = toks.length - 1; i >= 1; i--) if (suffixAt(toks, i, twoLetter)) { sIdx = i; break; }
  let suffix = null, post = null, nameToks = toks;
  if (sIdx >= 1) {
    suffix = suffixOf(toks[sIdx]);
    nameToks = toks.slice(0, sIdx);
    let rest = toks.slice(sIdx + 1);
    // Fallback: county street-type words after the suffix word are part of the street name ("FOREST RUN TRC").
    if (ext) {
      let j = 0;
      while (j < rest.length && NAME_WORDS.has(rest[j])) j++;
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
  if (/\b(E|N|NE|NW|S|SE|SW|W)\b/.test(f.street_name)) return 'street_name';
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

export const SOURCES = ['cama', 'sales-affidavits', 'gis-parcels', 'gis-parcel-values', 'gis-address-points'];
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

// Grantee -> company only when clearly an organisation (as published). People are not written.
const ORG = /\b(L ?L ?C|INC|CORP|CORPORATION|CO|COMPANY|L ?P|LLP|LTD|TRUST|TRUSTEES?|BANK|ASSN|ASSOC|ASSOCIATION|REALTY|HOLDINGS?|PROPERTIES|PROPERTY|DEVELOPMENT|MANAGEMENT|MGMT|GROUP|ENTERPRISES?|PARTNERS|PARTNERSHIP|CHURCH|FOUNDATION|AUTHORITY|DISTRICT|CITY OF|TOWN OF|COUNTY|STATE OF|SCHOOL|UNIVERSITY|HOSPITAL|FUND|SERVICES|NATIONAL|MORTGAGE|FEDERAL|INVESTMENTS?|CAPITAL|VENTURES?|HOMES|BUILDERS?)\b/;
export const isOrg = (s) => !!s && ORG.test(s.toUpperCase());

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

  // ---------- property ----------
  const c = classify(s.PUC, str(s.PropertyType));
  if (c.property_type === 'LandParcel' && c.property_usage_type == null) bump(stats, `unmapped_puc_${str(s.PUC) ?? 'blank'}`);
  const yr = int(s.ConstrYear); const living = int(s.LivingArea); const nu = int(s.NumUnits); const impr = money(s.ImprovementValue);
  const prop = ent('property', {
    ...base, parcel_identifier: apn,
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
      build_status: [[s, 'PropertyType'], [s, 'ImprovementValue']] };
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
  const seed = seedFiles(s, req.secured);
  const extra = { ...(strParsed || {}) };
  const ap = caps['gis-address-points'];
  const pts = ap ? (ap.records || []) : [];
  if (pts.length) {
    const coords = new Set(pts.filter((p) => p.geometry && Number.isFinite(p.geometry.x) && Number.isFinite(p.geometry.y)).map((p) => `${r7(p.geometry.y)},${r7(p.geometry.x)}`));
    if (coords.size === 1) { const [la, lo] = [...coords][0].split(',').map(Number); extra.latitude = la; extra.longitude = lo; bump(stats, 'address_point_located'); }
    else bump(stats, coords.size ? 'address_point_ambiguous' : 'address_point_without_geometry');
  }
  // the Secured Master's situs (the Seed's) first; without a street there, the Residential Master row's situs, citing it
  let siteAddr = seed.address; let siteReq = seed.request;
  if (!siteAddr.unnormalized_address) {
    const res = one(cama, 'residential').find((x) => str(x.ParcelNumber) === apn);
    const alt = residentialSitusAddress(res);
    if (alt.unnormalized_address && req.residential) { siteAddr = alt; siteReq = req.residential; bump(stats, 'address_from_residential_master'); }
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
    if (fixtures != null && fixtures >= 0) {
      rel('property_has_utility', prop, ent('utility', { ...rbase, ...nulls(UTILITY_NULLS), plumbing_fixture_count: fixtures },
        { plumbing_fixture_count: [[r, 'BathroomFixtures']] }));
    }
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
      sales.push({ src: sourceRequest(sa.source.request.url), doc: str(sale.DEEDNUMBER), date, price: money(sale.SALEPRICE), type: str(sale.DEEDTYPE), buyer: str(sale.GRANTEEOWNERNAME),
        at: { date: [[sale, 'DEEDDATE_MMDDYYYY']], price: [[sale, 'SALEPRICE']], doc: [[sale, 'DEEDNUMBER']], type: [[sale, 'DEEDTYPE']], buyer: [[sale, 'GRANTEEOWNERNAME']] } });
    }
  }
  const rdate = mmddyyyy(s.DeedDate, latestRoll), rdoc = str(s.DeedNumber), rtype = str(s.DeedType);
  if (!rdate) bump(stats, 'roll_deed_without_valid_date');
  else if (rtype === 'PL') bump(stats, 'roll_deed_plat_skipped');
  else {
    const a = sales[0]; const nz = (x) => (x ?? '').replace(/^0+/, '');
    if (a && (a.date === rdate || (rdoc && a.doc && nz(rdoc).endsWith(nz(a.doc))))) bump(stats, 'roll_deed_same_as_affidavit');
    else if (a && rdate < a.date) bump(stats, 'roll_deed_older_than_affidavit');
    else {
      const sd = str(s.SaleDate); const sp = money(s.SalePrice);
      const price = sd && sd.length === 6 && `${sd.slice(2)}-${sd.slice(0, 2)}` === rdate.slice(0, 7) ? sp : null;
      sales.push({ src: req.secured, doc: rdoc, date: rdate, price, type: rtype, buyer: str(s.OwnerName),
        at: { date: [[s, 'DeedDate']], price: [[s, 'SalePrice'], [s, 'SaleDate'], [s, 'DeedDate']], doc: [[s, 'DeedNumber']], type: [[s, 'DeedType']], buyer: [[s, 'OwnerName']] } });
      bump(stats, a ? 'roll_deed_added_second' : 'roll_deed_added_only');
    }
  }
  sales.forEach((x, i) => {
    const n = i + 1;
    const sreq = { source_http_request: x.src };
    const sh = ent(`sales_history_${n}`, { ...sreq, ownership_transfer_date: x.date, ...(x.price > 0 ? { purchase_price_amount: x.price } : {}) },
      { ownership_transfer_date: x.at.date, purchase_price_amount: x.at.price });
    rel('property_has_sales_history', prop, sh);
    const dt = DEED[x.type ?? ''];
    if (!dt) bump(stats, `deed_type_unmapped_${x.type ?? 'blank'}`);
    if (x.doc || dt) rel('sales_history_has_deed', sh, ent(`deed_${n}`, { ...sreq, ...(x.doc ? { instrument_number: x.doc } : {}), ...(dt ? { deed_type: dt } : {}) },
      { instrument_number: x.at.doc, deed_type: x.at.type }));
    if (isOrg(x.buyer)) rel('sales_history_has_company', sh, ent(`company_${n}`, { ...sreq, name: x.buyer, sunbiz_document_number: null }, { name: x.at.buyer }));
  });
  if (sales.length) bump(stats, 'sales', sales.length);

  return { ...linkRequests(entities, relationships, seedLink), stats };
}

export async function handler(ctx) {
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
  for (const e of entities) await ctx.writeJson(e.name, e.obj);
  for (const r of relationships) await ctx.writeRelationship(r);
  if (ctx.logger && ctx.logger.info) ctx.logger.info(JSON.stringify({ parcel: pid, stats }));
}
