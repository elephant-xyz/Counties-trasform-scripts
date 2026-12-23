// Hillsborough County, FL (hillsborough-fl): per-parcel County handler for `elephant-cli package`, from the raw
// Hillsborough County Property Appraiser (HCPA) sources archived in Oracle prepare (see README.md). Self-contained ES
// module: no network, no filesystem, no imports.
//
// Input (one zip per parcel, written by split.mjs):
//   parcel.json, address.json   the Seed: the registered (published) Seed when the split had it, else seedFiles()
//   source_http_request.json    the Seed's request: the HCPA layer 0 page that holds the parcel's row
//   captures.json               { captures: [{name, path, type}], settings, property, registered, provenance }
//   captures/<name>.json        one per archived source page or file the parcel has rows in:
//                                 { parcel_identifier, source, request, page, rows: [record] }
//     source hcpa-parcels       HCPA_Parcels_Daily layer 0 (Parcels): the parcel's row (owner, addresses, legal, use,
//                               values, buildings, acreage, zoning, last three sales)
//     source hcpa-owners        layer 5 (Owners): every owner name, in OWNER_NUM order
//     source hcpa-exemptions    layer 3 (Exemptions): one row per exemption
//     source hcpa-sales         allsales.dbf (the HCPA downloads page): every recorded sale
//
// The handler links each source_http_request to the capture of the page it fetched (source_http_request_has_source_document),
// so every page is a source_document of the requests that read it and of no other.
//
// Rules: Atlas FL/hillsborough (#330) was the Florida statewide layer (DOR roll, CO_NO 39) with the HCPA allsales file
// and layer 3 exemptions laid over it (bulk/handler.js, recipe bulk/counties/hillsborough-fl.json). HCPA layer 0
// holds the appraiser's own copy of the same roll, so the statewide rules (property-use classes, owner names, lot,
// tax) are applied to its columns; sales and exemptions follow the HCPA overlays of bulk/handler.js. The Seed and the
// parcel boundaries are the published ones (registered Seeds lookup), so property and geometry CIDs do not change.
// Lexicon #238: the site and mailing addresses are normalized_address; township / range / section (from the STRAP)
// are on the property's location (property_has_location); the Seed's address is not linked from the County group.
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

// ===================================== names =====================================
export const COUNTY = 'hillsborough-fl';
export const PARCELS = 'hcpa-parcels';
export const OWNERS = 'hcpa-owners';
export const EXEMPTIONS = 'hcpa-exemptions';
export const SALES = 'hcpa-sales';
export const REGISTERED = 'registered-seeds';
export const SOURCES = [PARCELS, OWNERS, EXEMPTIONS, SALES];
// The October parcel archives of the HCPA downloads page (`_shapefile_archives/<YYYY>_10_parcels.zip`): one source
// per roll year, `hcpa-roll-<YYYY>`, the year's values from its .dbf. Two column layouts (ROLL_LAYOUTS): the current one
// (JUST, ASD_VAL, TAX_VAL, LAND, BLDG; 2008-, 2008 without ASD_VAL) and the early one (2004-2007: MARKET_VAL, TAX_VALUE only)
export const ROLL_LAYOUTS = [
  { name: 'current', marker: 'JUST', market: 'JUST', assessed: 'ASD_VAL', taxable: 'TAX_VAL', land: 'LAND', building: 'BLDG' },
  { name: 'early', marker: 'MARKET_VAL', market: 'MARKET_VAL', assessed: null, taxable: 'TAX_VALUE', land: null, building: null },
];
/** The column layout of a roll archive's row (by its columns, not its year), or null if it is neither. */
export const rollLayout = (row) => ROLL_LAYOUTS.find((l) => row && Object.prototype.hasOwnProperty.call(row, l.marker)) || null;
export const ROLL_PREFIX = 'hcpa-roll-';
export const rollYear = (source) => { const m = /^hcpa-roll-(\d{4})$/.exec(String(source)); return m ? Number(m[1]) : null; };
export const isSource = (source) => SOURCES.includes(source) || rollYear(source) != null;

// The allsales.dbf download: an ASP.NET postback on the HCPA downloads page (the request Atlas #330 cites)
export const SALES_REQUEST = {
  method: 'POST',
  url: 'https://downloads.hcpafl.org',
  headers: { 'content-type': 'application/x-www-form-urlencoded' },
  body: '__EVENTTARGET=grdFiles%24ctl00%24ctl04%24ctl00&__EVENTARGUMENT=',
};

// ===================================== helpers =====================================
const bump = (stats, key, n = 1) => { stats[key] = (stats[key] || 0) + n; };
const str = (v) => (v == null ? null : String(v).replace(/\s+/g, ' ').trim() || null);
const num = (v) => (v == null || v === '' || (typeof v === 'string' && !v.trim()) || !Number.isFinite(Number(v)) ? null : Number(v));
const pos = (v) => (num(v) != null && num(v) > 0 ? num(v) : null);
const titleCase = (s) => s.toLowerCase().replace(/(^|[ \-',.])([a-z])/g, (_, p, c) => p + c.toUpperCase());
const nulls = (keys) => Object.fromEntries(keys.map((k) => [k, null]));
const zip5 = (v) => { const m = /^(\d{5})(?:-?\d{4})?$/.exec(String(v ?? '').trim()); return m ? m[1] : null; };
const CITY = /^[A-Z\s\-']+$/;

/** A capture's request as recorded by the collector: { method, url, multiValueQueryString } (kept as is). */
export const requestOf = (cap) => cap.request;

// ===================================== statewide rules =====================================
// The Florida statewide converter's tables (bulk/handler.js, from prismteam-ai/county-repair-job
// transforms/fl-statewide/transform.mjs at 17ba79eb351d), keyed by the 2-digit DOR use code. HCPA's DOR_C is the
// 4-digit DOR code (DOR code x 100 + HCPA sub-code), as the statewide DOR_UC is the DOR code.
const TYPE = {
  '00': 'VacantLand', '01': 'SingleFamily', '02': 'ManufacturedHousing', '03': 'MultiFamilyMoreThan10',
  '04': 'Condominium', '05': 'Cooperative', '06': 'Retirement', '07': 'MiscellaneousResidential',
  '08': 'MultiFamilyLessThan10', '09': 'ResidentialCommonElementsAreas',
  '10': 'VacantLand', '40': 'VacantLand', '70': 'VacantLand',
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
/** The 2-digit DOR use code of HCPA's DOR_C ("0100" -> "01"); null when it is not one. */
export const dorCode = (v) => { const s = str(v); return s && /^\d{4}$/.test(s) ? s.slice(0, 2) : null; };

const STRUCTURE_NULLS = ['architectural_style_type', 'attachment_type', 'exterior_wall_material_primary',
  'exterior_wall_material_secondary', 'exterior_wall_condition', 'exterior_wall_insulation_type',
  'flooring_material_primary', 'flooring_material_secondary', 'subfloor_material', 'flooring_condition',
  'interior_wall_structure_material', 'interior_wall_surface_material_primary', 'interior_wall_surface_material_secondary',
  'interior_wall_finish_primary', 'interior_wall_finish_secondary', 'interior_wall_condition', 'roof_covering_material',
  'roof_underlayment_type', 'roof_structure_material', 'roof_design_type', 'roof_condition', 'roof_age_years',
  'gutters_material', 'gutters_condition', 'roof_material_type', 'foundation_type', 'foundation_material',
  'foundation_waterproofing', 'foundation_condition', 'ceiling_structure_material', 'ceiling_surface_material',
  'ceiling_insulation_type', 'ceiling_height_average', 'ceiling_condition', 'exterior_door_material',
  'interior_door_material', 'window_frame_material', 'window_glazing_type', 'window_operation_type',
  'window_screen_material', 'primary_framing_material', 'secondary_framing_material', 'structural_damage_indicators'];
const LAYOUT_NULLS = ['flooring_material_type', 'size_square_feet', 'has_windows', 'window_design_type', 'window_material_type',
  'window_treatment_type', 'furnished', 'paint_condition', 'flooring_wear', 'clutter_level', 'visible_damage',
  'countertop_material', 'cabinet_style', 'fixture_finish_quality', 'design_style', 'natural_light_quality', 'decor_elements',
  'pool_type', 'pool_equipment', 'spa_type', 'safety_features', 'view_type', 'lighting_features', 'condition_issues',
  'pool_condition', 'pool_surface_type', 'pool_water_quality'];
// layer 0 B<k>_EXT_DSC (HCPA exterior wall element) -> lexicon exterior_wall_material_primary. Only descriptions that
// name one lexicon material; "Wood/Masonry Siding", "Alum/Vinyl Siding", "Asbestos Siding" and any other give null.
export const EXTERIOR_WALL = {
  'Masonry Frm: Stucco': 'Stucco', 'Wd/Mtl Frm: Stucco': 'Stucco', 'Concrete Block': 'Concrete Block', 'Brick': 'Brick',
  'Metal': 'Metal Siding', 'Precast Panel': 'Precast Concrete',
};
const LOT_NULLS = ['lot_length_feet', 'lot_width_feet', 'landscaping_features', 'view', 'fencing_type', 'fence_height',
  'fence_length', 'driveway_material', 'driveway_condition', 'lot_condition_issues'];

// ---------- owner names (statewide owner(), unchanged) ----------
const MASK_WORD = /\b(CONFIDENTIAL|PROTECTED|REDACTED|WITHHELD)\b/i;
const MASK_ALLOW = /\b(L ?L ?C|INC|CORP|CORPORATION|CO|COMPANY|LTD|L ?P|LLP|TRUST|HOLDINGS?|PROPERT(Y|IES|IE)|STORAGE|HARBOR|ACCOUNTING|ASSOC|ASSOCIATES?|ASSOCIATION|ASSN|SERVICES?|GROUP|PARTNERS|SERIES|BANK|CHURCH|FUND|FOUNDATION)\b|\bA PROTECTED$/i;
export const isMask = (v) => { const t = str(v); return !!t && MASK_WORD.test(t) && !MASK_ALLOW.test(t); };

const ORG = /(^\d)|(^THE\b)|\b(L ?L ?C|L ?L ?L ?P|INC|INCORPORATED|CORP|CORPORATION|CO|COMPANY|L ?P|LLP|LTD|LIMITED|TRUST|TRUSTEES?|TR|TRS|TRE|TTEE|TTEES|BANK|BANCORP|ASSN|ASSOC|ASSOCIATES?|ASSOCIATION|REALTY|HOLDINGS?|PROPERTIES|PROPERTY|PROP|PROPS|DEVELOPMENT|DEV|DEVELOPERS?|MANAGEMENT|MGMT|GROUP|ENTERPRISES?|PARTNERS|PARTNERSHIP|PTNRSHP|CHURCH|TEMPLE|SYNAGOGUE|CONGREGATION|SOCIETY|FOUNDATION|AUTHORITY|DISTRICT|DIST|TOWN|VILLAGE|CITY|COUNTY|CNTY|STATE|SCHOOL|UNIVERSITY|COLLEGE|HOSPITAL|CLUB|FUND|INSTITUTE|CENTER|CENTRE|RAILROAD|RAILWAY|DEPT|DEPARTMENT|ELECTRIC|GAS|WATER|TELEPHONE|CONDO|CONDOMINIUM|HOMEOWNERS|HOA|POA|ESTATE|ESTATES|EST|SERVICES?|SYSTEMS?|NATIONAL|AMERICA|AMERICAN|UNITED|USA|INTERNATIONAL|INTL|MAINTENANCE|CIVIC|COMMUNITY|HOMES|BUILDERS|CONSTRUCTION|INVESTMENTS?|INVESTORS?|CAPITAL|VENTURES?|FUNDING|MINISTRIES|MINISTRY|HEIRS|RENTALS?|LEASING|DST|UNKNOWN|FLORIDA|FL|TIITF|BOARD|BD|COMMISSION|COMMISSIONERS|PLLC|PC|PA|FAMILY|LIVING|REVOCABLE|REV|IRREVOCABLE|IRREV|BAPTIST|METHODIST|CATHOLIC|LUTHERAN|PRESBYTERIAN|EPISCOPAL|ARCHDIOCESE|DIOCESE|CEMETERY|PARK|OWNERS|REAL|LAND|LANDS|RANCH|FARMS?|GROVES?|NURSERY|AUTO|MOTORS|STORAGE|APARTMENTS?|APTS|HUD|SECRETARY|FEDERAL|MORTGAGE|FINANCIAL|FINANCE|CREDIT|UNION|LOAN|SAVINGS|INSURANCE|N ?A|FSB|PLAZA|MALL|SHOPPES?|CENTERS?|RESORT|HOTEL|MOTEL|INN|MARINA|YACHT|GOLF|COUNTRY|VILLAS?|TOWNHOMES?|ASSO|ASSC|SUBDIVISION|UTILITIES|UTILITY|COOPERATIVE|CO-?OP|TRANSPORTATION|HIGHWAY|AIRPORT|PORT|HOUSING|REDEVELOPMENT|AGENCY|GOVERNMENT|GOVT|US|U S A?|STATES|ARMY|NAVY|VETERANS|LODGE|POST|LEGION|ELKS|MOOSE|VFW|FRATERNAL|ORDER|SOLUTIONS|ENERGY|POWER|LIGHT|COMMUNICATIONS|TELECOM|WIRELESS|TOWERS?|PIPELINE|MINING|MATERIALS|INDUSTRIES|INDUSTRIAL|MANUFACTURING|MFG|PRODUCTS|SUPPLY|DISTRIBUTORS?|WHOLESALE|RETAIL|STORES?|MARKETS?|RESTAURANTS?|FOODS?|MEDICAL|HEALTH|HEALTHCARE|CLINIC|DENTAL|PHARMACY|LABORATORIES|LABS|ACADEMY|LEARNING|DAYCARE|CHILDCARE|STUDIOS?|GALLERY|MUSEUM|LIBRARY|THEATRE|THEATER|CINEMA|BROADCASTING|MEDIA|PUBLISHING|PRESS|AIRLINES|AVIATION|MARINE|SHIPPING|LOGISTICS|TRUCKING|FREIGHT|TOWING|PARKING|GARAGE|CAR WASH|LAUNDRY|CLEANERS|SALON|SPA|FITNESS|GYM|ORTHODOX|CHRISTIAN|ASSEMBLY|CHAPEL|FELLOWSHIP|MISSION|TABERNACLE|PENTECOSTAL|ADVENTIST|MOSQUE|ISLAMIC|JEWISH|HEBREW|GOD|CHRIST|PUBLIC)\b/;
const NAME_TOKEN = /^[A-Z]+(['\-][A-Z]+)*$/;
const SUFFIX = { JR: 'Jr.', SR: 'Sr.', II: 'II', III: 'III', IV: 'IV' };
const PARTICLES = ['DE LA', 'DE LOS', 'DE LAS', 'DEL', 'DE', 'VAN DER', 'VAN DEN', 'VAN', 'VON', 'MC', 'ST', 'MAC', 'LA', 'LE', 'DI', 'DA', 'DOS', 'SAN'];
const NOISE = /\b(ET ?AL|ET ?UX|ET ?VIR|H ?\/ ?W|H ?& ?W|W ?\/ ?H|JT ?RS|JTWROS|JTRS|T ?\/ ?E|TBE|TIC|L ?\/ ?E|H ?\/ ?E|LIFE EST(ATE)?)\b\.?|\(.*?\)/g;

// The county's owner-name style, measured by the split over every owner name of the county (statewide styleEvidence
// + nameStyle): does it write people as "LAST, FIRST", and is the common given name first or second?
const GIVEN = new Set('JAMES JOHN ROBERT MICHAEL WILLIAM DAVID RICHARD JOSEPH CHARLES MARY PATRICIA JENNIFER LINDA ELIZABETH BARBARA SUSAN JESSICA SARAH KAREN DANIEL MATTHEW ANTHONY MARK DONALD STEVEN ANDREW KENNETH NANCY LISA BETTY MARGARET SANDRA DOROTHY CAROL RUTH SHARON MICHELLE LAURA DEBORAH JOSE JUAN CARLOS LUIS MARIA ANA CHRISTOPHER BRIAN KEVIN TIMOTHY RONALD EDWARD JEFFREY GARY STEPHEN LARRY SCOTT ERIC FRANK RAYMOND GREGORY DENNIS PETER DEBRA DONNA CYNTHIA KATHLEEN AMY ANGELA HELEN BRENDA PAMELA NICOLE CHRISTINE CATHERINE VIRGINIA JANET DIANE JULIE JOYCE'.split(' '));
function plainTokens(raw) {
  const t = str(raw); const up = t ? t.toUpperCase() : null;
  if (!up || up.includes(',') || ORG.test(up)) return null;
  const toks = up.split(/\s*[&;+]\s*|\s+AND\s+/)[0].replace(NOISE, ' ').replace(/[.]/g, ' ').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  return toks.length >= 2 && toks.every((x) => NAME_TOKEN.test(x)) ? toks : null;
}
export function styleEvidence(raw, ev) {
  const t = str(raw); const up = t ? t.toUpperCase() : null;
  if (!up || ORG.test(up)) return;
  if (/^[A-Z][A-Z '\-]*,\s*[A-Z]/.test(up)) { ev.comma++; return; }
  const k = plainTokens(raw);
  if (!k) return;
  ev.plain++;
  if (GIVEN.has(k[0])) ev.given_first++;
  if (GIVEN.has(k[1])) ev.given_second++;
}
export const nameStyle = (ev) => ({ comma: ev.comma > ev.plain, order: ev.given_first > ev.given_second * 2 ? 'FIRST LAST' : 'LAST FIRST' });

export function owner(raw, style = { comma: false, order: 'LAST FIRST' }) {
  const { order } = style;
  const name = str(raw);
  if (!name) return null;
  const up = name.toUpperCase();
  if (/^(UNKNOWN|UNKNOWN OWNER|OWNER UNKNOWN|NONE|N\/A|NA)$/.test(up) || isMask(up)) return null;
  if (ORG.test(up)) return { kind: 'company', name };
  const parts = up.split(/\s*[&;+]\s*|\s+AND\s+/);
  const first = parts[0].replace(NOISE, ' ').replace(/[.]/g, ' ').replace(/\s+/g, ' ').trim();
  const cut = String(raw).length >= 33 && parts.length === 1;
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

// ===================================== Seed =====================================
/** Section / township / range from the STRAP (range 2, township 2, section 2: "153323ZZZ..." = 15E, 33S, 23). */
export function trs(strap) {
  const m = /^(\d\d)(\d\d)(\d\d)/.exec(String(strap ?? ''));
  return m ? { range: `${m[1]}E`, township: `${m[2]}S`, section: m[3] } : {};
}
/** The site street of a layer 0 row: SITE_ADDR without a house number of 0 ("0 EGMONT KEY" -> "EGMONT KEY", "0" -> null). */
export const siteStreet = (a) => { const s = str(a.SITE_ADDR); return s ? str(s.replace(/^0+(\s+|$)/, '')) : null; };

/**
 * The Seed (parcel.json, address.json) of a parcel the published group does not have, built from its layer 0 row in
 * the statewide Seed's form: parcel_identifier = STRAP; address text "<street>, <CITY>, FL <ZIP>", city, ZIP,
 * section / township / range. A published parcel keeps its registered Seed (split.mjs) and never uses this.
 */
export function seedFiles(row) {
  const a = row;
  const street = siteStreet(a);
  const cityText = str(a.SITE_CITY); const city = cityText ? cityText.toUpperCase() : null; const zip = zip5(a.SITE_ZIP);
  return {
    parcel: { parcel_identifier: str(a.STRAP) },
    address: {
      unnormalized_address: street ? [street, city, ['FL', zip].filter(Boolean).join(' ')].filter(Boolean).join(', ') : null,
      county_name: 'Hillsborough',
      ...(city && CITY.test(city) ? { city_name: city } : {}),
      state_code: 'FL',
      ...(zip ? { postal_code: zip } : {}),
      country_code: 'US',
      ...trs(a.STRAP),
    },
  };
}

/** The street key (shared address rules) of a layer 0 row that is a home, for split.mjs's homes-per-address count. */
export function homeKey(a) {
  const code = dorCode(a.DOR_C);
  if (!isHome({ propertyType: (code && TYPE[code]) || 'LandParcel' })) return null;
  const street = siteStreet(a);
  if (!street || !/^\d/.test(street)) return null;
  const r = parseAddress(street, { city: str(a.SITE_CITY), state: 'FL' });
  if (r.status !== 'parsed') return null;
  const f = r.fields;
  const zip = f.postal_code || zip5(a.SITE_ZIP) || '';
  return [f.street_number, f.street_pre_directional_text, f.street_name, f.street_suffix_type, f.street_post_directional_text, zip].map((x) => x ?? '').join('|');
}

// ===================================== County group =====================================
/** HCPA date (ArcGIS epoch milliseconds, UTC midnight) -> YYYY-MM-DD; null for none or before 1900. */
export function epochDate(ms) {
  const n = num(ms);
  if (n == null) return null;
  const d = new Date(n);
  if (Number.isNaN(d.getTime()) || d.getUTCFullYear() < 1900) return null;
  return d.toISOString().slice(0, 10);
}
/** allsales.dbf S_DATE (YYYYMMDD) -> YYYY-MM-DD; null when it is not a real date. */
export function dbfDate(s) {
  const m = /^(\d{4})(\d{2})(\d{2})$/.exec(String(s ?? '').trim());
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (y < 1900 || dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  return `${m[1]}-${m[2]}-${m[3]}`;
}
const DEED_TYPE = {
  WD: 'Warranty Deed', QC: 'Quitclaim Deed', SD: "Sheriff's Deed", TD: 'Tax Deed', TR: "Trustee's Deed",
  PR: 'Personal Representative Deed', ED: 'Personal Representative Deed', AD: "Administrator's Deed",
  GD: "Guardian's Deed", AG: 'Contract for Deed', AS: 'Assignment of Contract', AA: 'Assignment of Contract',
  MD: 'Special Master’s Deed', CT: 'Miscellaneous', DD: 'Miscellaneous', CD: 'Miscellaneous', FD: 'Miscellaneous',
  FS: 'Miscellaneous', QD: 'Miscellaneous',
};
function saleType(qu, rea) {
  if (rea === '2B') return 'ShortSale';
  if (rea === '2A') return 'ReoPostForeclosureSale';
  if (qu === 'Q') return 'TypicallyMotivated';
  return null;
}
const EXEMPTION_TYPE = {
  HX: 'Homestead', HB: 'Homestead', PI: 'Homestead', H2: 'Homestead', NI: 'Homestead',
  WF: 'Wid/Vet/Dis', WM: 'Wid/Vet/Dis', PD: 'Wid/Vet/Dis', BL: 'Wid/Vet/Dis',
  VW: 'Wid/Vet/Dis', VWS: 'Wid/Vet/Dis', VT: 'Wid/Vet/Dis', VTS: 'Wid/Vet/Dis',
  CV: 'Wid/Vet/Dis', CVS: 'Wid/Vet/Dis', SSV: 'Wid/Vet/Dis', TP: 'Wid/Vet/Dis', QP: 'Wid/Vet/Dis',
  SX: 'Senior', S5: 'Senior', LH: 'Affordable Housing', MLH: 'Affordable Housing', LHT: 'Affordable Housing',
};

/**
 * The structured site address (address_1, lexicon normalized_address) from the layer 0 site address, split by the
 * shared address-repair rules. Written only when the split gives back the row's own house number and street (nothing
 * moved or dropped), and, for a condo-like property or a street address shared by 2 or more homes, only with a unit.
 * A LandParcel whose site address names a street but no house number (or house number 0: siteStreet drops it) is
 * written with street_number null, which the lexicon's property_has_address rule allows only for a LandParcel
 * (Mykyta, 18 Dec: such parcels are published with the parts that are known, option A). Anything else the rules
 * cannot repair is not written (counted as address_repair_reason_*): lexicon #238 makes property_has_address
 * required, so that County group does not validate. No address part is invented.
 */
// The condo markers the lexicon's property_has_address rule ties to a unit (held when the address has none, see below)
const HELD_ESTATES = new Set(['Condominium', 'Cooperative', 'Timeshare', 'NonWarrantableCondo']);
const HELD_FORMS = new Set(['ApartmentUnit', 'Loft']);
export function siteAddress(a, prop, req, stats, homesAtStreetAddress = 1) {
  const street = siteStreet(a);
  if (!street) { bump(stats, 'address_repair_reason_NO_ADDRESS_TEXT'); return null; }
  const city = str(a.SITE_CITY); const zip = zip5(a.SITE_ZIP);
  let parsed = parseAddress(street, { city, state: 'FL' });
  // the rules parse a house number first: a street-only text is parsed behind a stand-in "1" that is removed again
  let streetOnly = false;
  if (parsed.status === 'reason' && parsed.reason === 'NO_HOUSE_NUMBER' && prop.property_type === 'LandParcel') {
    const p = parseAddress(`1 ${street}`, { city, state: 'FL' });
    if (p.status === 'parsed' && p.fields.street_number === '1' && p.fields.street_name) { parsed = { ...p, fields: { ...p.fields, street_number: null } }; streetOnly = true; }
  }
  let reason = parsed.status === 'parsed' ? null : parsed.reason;
  const needsUnit = !reason && !parsed.fields.unit_identifier
    && unitRequired({ propertyType: prop.property_type, ownershipEstateType: prop.ownership_estate_type, structureForm: prop.structure_form, homesAtStreetAddress });
  // A condo whose site address (SITE_ADDR, the postal address) has no unit, e.g. a townhouse or villa condo with its
  // own house number: decision of 22 Dec, as Clark (#997) and Cobb (#1009). The address is written without a unit and
  // the condo markers the lexicon's property_has_address rule ties to a unit are held: ownership_estate_type
  // Condominium / Cooperative (DOR 04 / 05) and an ApartmentUnit / Loft structure_form. property_type and usage stay as
  // the roll says. Counted as condo_estate_held_no_unit. A property_type Unit, or a street address shared by 2 or more
  // homes (decision D3), still needs its unit: no address. The legal description's unit is never taken. The estate is
  // held only when the address is then written (checked below).
  const hold = needsUnit && prop.property_type !== 'Unit'
    && !unitRequired({ propertyType: prop.property_type, structureForm: HELD_FORMS.has(prop.structure_form) ? null : prop.structure_form, homesAtStreetAddress });
  if (needsUnit && !hold) reason = 'UNIT_REQUIRED_NOT_FOUND';
  if (reason) { bump(stats, `address_repair_reason_${reason}`); return null; }
  const f = { ...parsed.fields };
  const words = (s) => String(s ?? '').toUpperCase().replace(/[.,#]/g, ' ').split(/\s+/).filter(Boolean);
  const src = words(street);
  // a held condo whose address is refused anyway keeps its estate and its reason, as before
  const refuse = (r) => { bump(stats, hold ? 'address_repair_reason_UNIT_REQUIRED_NOT_FOUND' : r); return null; };
  if ((!streetOnly && String(f.street_number).toUpperCase() !== src[0]) || !words(f.street_name).every((w) => src.includes(w))) {
    return refuse('address_repair_disagrees_with_source');
  }
  if (!f.postal_code && zip) f.postal_code = zip;
  for (const [k, v] of [['city_name', city ? city.toUpperCase() : null], ['state_code', 'FL']]) if (!f[k] && v && !schemaProblem({ ...f, [k]: v })) f[k] = v;
  if (schemaProblem(f)) return refuse('address_repair_reason_SCHEMA_PATTERN_FAIL');
  if (hold) {
    if (HELD_ESTATES.has(prop.ownership_estate_type)) prop.ownership_estate_type = null;
    if (HELD_FORMS.has(prop.structure_form)) prop.structure_form = null;
    bump(stats, 'condo_estate_held_no_unit');
  }
  bump(stats, 'address_repaired');
  if (streetOnly) bump(stats, 'address_repaired_land_street_only');
  // normalized_address has no township, range, section or block (lexicon #238 moved them to location)
  return { source_http_request: req, ...f, county_name: 'Hillsborough', country_code: 'US', route_number: null };
}

/** The property's location (lexicon #238): township, range and section from the STRAP; HCPA gives no block. */
export const locationRecord = (a, req) => ({ source_http_request: req, township: null, range: null, section: null, block: null, ...trs(a.STRAP) });

// The owners' mailing address as a lexicon normalized_address (lexicon #238: the County group has no unnormalized
// address class). The street line is split by the synced _shared/address-repair rules (with the mailing city and state
// as hints); a line they cannot split (a PO box, a care-of line) and the street of a foreign address keep their street
// parts null. The city, state and ZIP columns fill what the line did not give, each only when it passes the lexicon
// pattern (a foreign address keeps only its city). Nothing is invented; with no part known nothing is written.
export function mailingAddress({ lines, city, state, zip, foreign = false }, stats = {}) {
  const C = str(city) ? str(city).toUpperCase() : null, S = !foreign && str(state) ? str(state).toUpperCase() : null;
  const Z = !foreign ? zip5(zip) : null;
  const ls = lines.map(str).filter(Boolean);
  const tail = [C, [S, Z].filter(Boolean).join(' ') || null].filter(Boolean).join(' ');
  let f = null;
  if (!foreign) for (const l of [ls.join(' '), ...ls]) {
    if (!l || f) continue;
    const p = parseAddress([l, tail].filter(Boolean).join(' '), { city: C, state: S });
    if (p.status === 'parsed') f = { ...p.fields };
  }
  bump(stats, f ? 'mailing_address_street_split' : foreign ? 'mailing_address_foreign_street_not_split' : 'mailing_address_street_not_split');
  const out = {
    street_number: null, street_pre_directional_text: null, street_name: null, street_suffix_type: null,
    street_post_directional_text: null, unit_identifier: null, city_name: null, state_code: null, postal_code: null,
    plus_four_postal_code: null, ...(f || {}),
  };
  for (const [k, v] of [['city_name', C], ['state_code', S], ['postal_code', Z]]) if (!out[k] && v && !schemaProblem({ ...out, [k]: v })) out[k] = v;
  if (!Object.values(out).some((v) => v != null)) { bump(stats, 'mailing_address_not_written_nothing_known'); return null; }
  return { ...out, country_code: foreign ? null : 'US', route_number: null };
}

/**
 * One parcel's County group from its captures.
 *  caps      { 'hcpa-parcels': [capture], 'hcpa-owners': [...], 'hcpa-exemptions': [...], 'hcpa-sales': [...] }
 *            (each capture { request, rows }; several when the parcel's rows are on several pages)
 *  meta      captures.json: settings { tax_year, owner_name_style }, property { homes_at_street_address },
 *            registered { geometry: [object], requests: { geometry: [request] } } | null
 * Returns { entities: [{name, obj}], relationships: [{type, name, from, to}], stats }. Every entity carries the
 * source_http_request it was read from (linkRequests turns it into a link). The Seed's entity "parcel" (written by
 * the split, linked here, never rewritten); the Seed's "address" is no class of the County group since lexicon #238.
 */
export function buildGroup(caps, meta, stats = {}, names = new Map()) {
  const settings = meta.settings || {};
  const style = settings.owner_name_style || { comma: false, order: 'LAST FIRST' };
  const taxYear = settings.tax_year;
  if (!Number.isInteger(taxYear)) throw new Error('captures.json settings.tax_year is missing');
  // each row with where it sits: capture name (names: capture object -> name) and index in its rows
  const rowsOf = (n) => (caps[n] || []).flatMap((c) => c.rows.map((row, i) => ({ row, req: requestOf(c), at: { capture: names.get(c), i } })));
  const parcels = rowsOf(PARCELS);
  if (!parcels.length) throw new Error('no hcpa-parcels row');
  if (parcels.length > 1) bump(stats, 'parcel_rows_several');
  const { row: a, req, at: aAt } = parcels[0];

  const entities = []; const relationships = []; const counters = {};
  const ent = (name, obj) => { entities.push({ name, obj }); return name; };
  // mapped work: note(entity, fields, at, ...columns) says the fields were read from those columns of the row at `at`
  const mapped = [];
  const note = (entity, fields, at, ...cols) => { if (at && at.capture) for (const col of cols) mapped.push({ entity, capture: at.capture, path: ['rows', at.i, col], fields }); };
  const noteA = (entity, fields, ...cols) => note(entity, fields, aAt, ...cols);
  const next = (cls) => `${cls}_${(counters[cls] = (counters[cls] || 0) + 1)}`;
  const rel = (type, from, to) => { relationships.push({ type, from, to }); };

  // ---------- property ----------
  const code = dorCode(a.DOR_C);
  const yr = (v) => { const n = num(v); return n != null && Number.isInteger(n) && n >= 1700 && n <= taxYear + 1 ? n : null; };
  const built = yr(a.ACT); const eff = yr(a.EFF);
  const living = pos(a.HEAT_AR); const units = pos(a.tUNITS); const bldgs = pos(a.tBLDGS);
  const legal = [a.LEGAL1, a.LEGAL2, a.LEGAL3, a.LEGAL4].map(str).filter(Boolean).join(' ') || null;
  // Unimproved vacant land (DOR 00, 10, 40, 70) and residential common areas (DOR 09) are land parcels: lexicon #238
  // deprecated the property_type values VacantLand and ResidentialCommonElementsAreas (current: LandParcel / Building /
  // Unit / ManufacturedHome), and its property_has_address rule lets only a LandParcel carry a street with no house
  // number. Unimproved: no building count, no built year, no building value and no extra-feature value (a pool or a
  // clubhouse on a common area is an improvement). Nothing is lost: build_status keeps VacantLand and
  // property_usage_type the use (ResidentialCommonElementsAreas). A parcel of those classes with an improvement keeps its type.
  const landRetyped = !!code && (VACANT.has(code) || code === '09') && bldgs == null && built == null && pos(a.BLDG) == null && pos(a.EXF) == null;
  if (landRetyped) bump(stats, 'property_type_land_parcel_unimproved');
  const property = {
    source_http_request: req,
    parcel_identifier: str(a.STRAP),
    property_type: landRetyped ? 'LandParcel' : (code && TYPE[code]) || 'LandParcel',
    property_usage_type: code && USAGE[code] != null ? USAGE[code] : null,
    property_legal_description_text: legal,
    ...(code && VACANT.has(code) ? { build_status: 'VacantLand' } : bldgs != null || built != null ? { build_status: 'Improved' } : {}),
    ...(code && ESTATE[code] ? { ownership_estate_type: ESTATE[code] } : {}),
    ...(built != null ? { property_structure_built_year: built } : {}),
    ...(eff != null ? { property_effective_built_year: eff } : {}),
    ...(living != null && living >= 10 ? { livable_floor_area: String(living) } : {}),
    ...(units != null && Number.isInteger(units) ? { number_of_units: units } : {}),
    ...(str(a.SUB_DSC) ? { subdivision: str(a.SUB_DSC) } : {}),
    ...(str(a.ZONING) ? { zoning: str(a.ZONING) } : {}),
  };
  ent('property', property);
  rel('property_has_parcel', 'property', 'parcel');
  noteA('property', ['parcel_identifier'], 'STRAP');
  noteA('property', ['property_type', 'property_usage_type', 'ownership_estate_type', 'build_status'], 'DOR_C');
  if (landRetyped) noteA('property', ['property_type'], 'tBLDGS', 'ACT', 'BLDG', 'EXF');
  if (!(code && VACANT.has(code))) noteA('property', ['build_status'], ...(bldgs != null ? ['tBLDGS'] : []), ...(built != null ? ['ACT'] : []));
  noteA('property', ['property_legal_description_text'], 'LEGAL1', 'LEGAL2', 'LEGAL3', 'LEGAL4');
  noteA('property', ['property_structure_built_year'], 'ACT');
  noteA('property', ['property_effective_built_year'], 'EFF');
  noteA('property', ['livable_floor_area'], 'HEAT_AR');
  noteA('property', ['number_of_units'], 'tUNITS');
  noteA('property', ['subdivision'], 'SUB_DSC');
  noteA('property', ['zoning'], 'ZONING');

  // ---------- site address ----------
  const homes = (meta.property && meta.property.homes_at_street_address) || 1;
  const site = siteAddress(a, property, req, stats, homes);
  if (site) {
    rel('property_has_address', 'property', ent('address_1', site));
    // the street parts are split from SITE_ADDR; city and ZIP come from it or their own columns. county_name,
    // state_code and country_code are fixed values.
    const fixed = ['county_name', 'state_code', 'country_code', 'city_name', 'postal_code'];
    noteA('address_1', Object.keys(site).filter((k) => !fixed.includes(k)), 'SITE_ADDR');
    noteA('address_1', ['city_name'], 'SITE_ADDR', 'SITE_CITY');
    noteA('address_1', ['postal_code'], 'SITE_ADDR', 'SITE_ZIP');
  } else bump(stats, 'property_has_address_not_linked');
  // ---------- location (lexicon #238): township, range and section from the STRAP ----------
  rel('property_has_location', 'property', ent('location', locationRecord(a, req)));
  noteA('location', ['section', 'township', 'range'], 'STRAP');

  // ---------- lot (ACREAGE) ----------
  const acres = pos(a.ACREAGE);
  if (acres != null && Math.round(acres * 43560) >= 1) {
    const sqft = Math.round(acres * 43560);
    const lot = ent('lot', {
      source_http_request: req, ...nulls(LOT_NULLS), lot_area_sqft: sqft, lot_size_acre: Math.round(acres * 1e4) / 1e4,
      lot_type: acres > 0.25 ? 'GreaterThanOneQuarterAcre' : 'LessThanOrEqualToOneQuarterAcre',
    });
    rel('property_has_lot', 'property', lot);
    noteA(lot, ['lot_area_sqft', 'lot_size_acre', 'lot_type'], 'ACREAGE');
  }

  // ---------- tax ----------
  const jv = num(a.JUST);
  let tax = null;
  if (jv != null) {
    const av = num(a.ASD_VAL); const tv = num(a.TAX_VAL); const ex = num(a.EXF);
    tax = ent('tax_1', {
      source_http_request: req, tax_year: taxYear,
      property_market_value_amount: jv,
      ...(av != null ? { property_assessed_value_amount: av } : {}),
      ...(tv != null ? { property_taxable_value_amount: tv } : {}),
      ...(ex != null ? { property_exemption_amount: ex } : {}),
      property_land_amount: num(a.LAND), property_building_amount: num(a.BLDG),
      monthly_tax_amount: null, period_start_date: null, period_end_date: null,
    });
    rel('property_has_tax', 'property', tax);
    noteA(tax, ['property_market_value_amount'], 'JUST');
    noteA(tax, ['property_assessed_value_amount'], 'ASD_VAL');
    noteA(tax, ['property_taxable_value_amount'], 'TAX_VAL');
    noteA(tax, ['property_exemption_amount'], 'EXF');
    noteA(tax, ['property_land_amount'], 'LAND');
    noteA(tax, ['property_building_amount'], 'BLDG');
  } else bump(stats, 'tax_none');

  // ---------- prior roll years: the October parcel archives (hcpa-roll-<YYYY>), newest first ----------
  // Each archive's .dbf holds that roll's values. Its EXF is the extra-features value (JUST = LAND + BLDG + EXF), not
  // layer 0's exemption total, so no exemption amount is written for a prior year. The early archives (2004-2007,
  // ROLL_LAYOUTS 'early') carry only MARKET_VAL and TAX_VALUE: assessed, land and building stay null for those years;
  // 2008 has the current columns but no ASD_VAL.
  const rolls = Object.keys(caps).map((n) => [n, rollYear(n)]).filter(([, y]) => y != null).sort((x, y) => y[1] - x[1]);
  let taxN = 1;
  for (const [n, year] of rolls) {
    if (year >= taxYear) throw new Error(`${n}: the ${year} roll archive is not a year before tax year ${taxYear}`);
    const rows = rowsOf(n);
    if (rows.length > 1) bump(stats, 'roll_rows_several');
    const { row: r, req: rr, at: rAt } = rows[0];
    // older archives store values as dBASE floats ("4.62860400000e+006"): rounded to cents
    const money = (v) => { const x = num(v); return x == null ? null : Math.round(x * 100) / 100; };
    const L = rollLayout(r);
    if (!L) throw new Error(`${n}: the roll row has neither JUST nor MARKET_VAL (unknown archive layout)`);
    // a column the archive does not have (2008 has no ASD_VAL) gives null and is not cited
    const has = (c) => c != null && Object.prototype.hasOwnProperty.call(r, c);
    const col = (c) => (has(c) ? money(r[c]) : null);
    const rjv = col(L.market);
    if (rjv == null) { bump(stats, 'roll_tax_none'); continue; }
    const av = col(L.assessed); const tv = col(L.taxable);
    const t = ent(`tax_${++taxN}`, {
      source_http_request: rr, tax_year: year,
      property_market_value_amount: rjv,
      ...(av != null ? { property_assessed_value_amount: av } : {}),
      ...(tv != null ? { property_taxable_value_amount: tv } : {}),
      property_land_amount: col(L.land), property_building_amount: col(L.building),
      monthly_tax_amount: null, period_start_date: null, period_end_date: null,
    });
    rel('property_has_tax', 'property', t);
    note(t, ['property_market_value_amount'], rAt, L.market);
    if (has(L.assessed)) note(t, ['property_assessed_value_amount'], rAt, L.assessed);
    if (has(L.taxable)) note(t, ['property_taxable_value_amount'], rAt, L.taxable);
    if (has(L.land)) note(t, ['property_land_amount'], rAt, L.land);
    if (has(L.building)) note(t, ['property_building_amount'], rAt, L.building);
    if (L.name !== 'current') bump(stats, `tax_prior_years_${L.name}_layout`);
    bump(stats, 'tax_prior_years');
  }

  // ---------- exemptions (layer 3) ----------
  const exemptions = rowsOf(EXEMPTIONS);
  if (exemptions.length && tax) {
    const jur = ent('tax_jurisdiction_1', { source_http_request: exemptions[0].req, jurisdiction_name: 'Hillsborough County', jurisdiction_type: 'County' });
    rel('tax_has_tax_jurisdiction', tax, jur);
    for (const { row: x, req: xr, at: xAt } of exemptions) {
      const ecode = str(x.EX_CODE);
      const e = { source_http_request: xr, tax_year: taxYear };
      if (ecode && EXEMPTION_TYPE[ecode]) e.exemption_type = EXEMPTION_TYPE[ecode]; else bump(stats, 'exemption_type_null');
      if (num(x.EX_VALUE) != null) e.exemption_value = num(x.EX_VALUE);
      const en = ent(next('tax_exemption'), e);
      rel('tax_jurisdiction_has_tax_exemption', jur, en);
      note(en, ['exemption_type'], xAt, 'EX_CODE');
      note(en, ['exemption_value'], xAt, 'EX_VALUE');
    }
  } else if (exemptions.length) bump(stats, 'exemptions_without_tax');

  // ---------- sales and deeds: allsales.dbf, then layer 0's last three sales the file does not have ----------
  const sales = [];
  const seen = new Map(); // date|price -> times in the file
  for (const { row: s, req: sr, at: sAt } of rowsOf(SALES)) {
    const date = dbfDate(s.S_DATE); const price = num(s.S_AMT);
    if (!date) { bump(stats, 'sales_unparseable_date'); continue; }
    if (price == null) { bump(stats, 'sales_unparseable_price'); continue; }
    seen.set(`${date}|${price}`, (seen.get(`${date}|${price}`) || 0) + 1);
    sales.push({ req: sr, date, price, qu: str(s.QU), rea: str(s.REA_CD), type: str(s.S_TYPE), book: str(s.OR_BK), page: str(s.OR_PG), doc: str(s.DOC_NUM),
      at: sAt, cols: { date: 'S_DATE', price: 'S_AMT', qu: 'QU', rea: 'REA_CD', type: 'S_TYPE', book: 'OR_BK', page: 'OR_PG', doc: 'DOC_NUM' } });
  }
  for (const k of [1, 2, 3]) {
    const date = epochDate(a[`SALE${k}_DATE`]); const price = num(a[`SALE${k}_PRC`]);
    if (!date || price == null) continue;
    const key = `${date}|${price}`;
    if ((seen.get(key) || 0) > 0) { seen.set(key, seen.get(key) - 1); continue; }
    bump(stats, 'sales_from_layer0_only');
    sales.push({ req, date, price, qu: str(a[`SALE${k}_QUAL`]), rea: null, type: str(a[`SALE${k}_DEED`]), book: str(a[`SALE${k}_ORBK`]), page: str(a[`SALE${k}_ORPG`]), doc: str(a[`SALE${k}_DOC`]),
      at: aAt, cols: { date: `SALE${k}_DATE`, price: `SALE${k}_PRC`, qu: `SALE${k}_QUAL`, type: `SALE${k}_DEED`, book: `SALE${k}_ORBK`, page: `SALE${k}_ORPG`, doc: `SALE${k}_DOC` } });
  }
  sales.sort((x, y) => (x.date < y.date ? 1 : x.date > y.date ? -1 : 0)); // newest first
  const saleNames = [];
  for (const s of sales) {
    const sale = { source_http_request: s.req, ownership_transfer_date: s.date, purchase_price_amount: s.price };
    const st = saleType(s.qu, s.rea);
    if (st) sale.sale_type = st;
    const sn = ent(next('sales_history'), sale);
    saleNames.push(sn);
    rel('property_has_sales_history', 'property', sn);
    const deed = { source_http_request: s.req };
    if (s.book && !/^0*$/.test(s.book)) deed.book = s.book;
    if (deed.book && s.page && !/^0*$/.test(s.page)) deed.page = s.page;
    if (s.doc) deed.instrument_number = s.doc;
    if (s.type && DEED_TYPE[s.type]) deed.deed_type = DEED_TYPE[s.type];
    const col = (k) => (s.cols[k] ? [s.cols[k]] : []);
    note(sn, ['ownership_transfer_date'], s.at, ...col('date'));
    note(sn, ['purchase_price_amount'], s.at, ...col('price'));
    note(sn, ['sale_type'], s.at, ...col('qu'), ...(s.rea ? col('rea') : []));
    if (Object.keys(deed).length > 1) {
      const dn = ent(next('deed'), deed);
      rel('sales_history_has_deed', sn, dn);
      note(dn, ['book'], s.at, ...col('book'));
      note(dn, ['page'], s.at, ...col('page'));
      note(dn, ['instrument_number'], s.at, ...col('doc'));
      note(dn, ['deed_type'], s.at, ...col('type'));
    }
  }

  // ---------- owners (layer 5, else layer 0 OWNER) and their mailing address ----------
  const masked = [a.OWNER, a.ADDR_1, a.ADDR_2, a.CITY].some(isMask);
  if (masked) bump(stats, 'owner_masked');
  const ownerRows = rowsOf(OWNERS).slice().sort((x, y) => (num(x.row.OWNER_NUM) ?? 0) - (num(y.row.OWNER_NUM) ?? 0));
  const ownerNames = ownerRows.length ? ownerRows.map(({ row: o, req: orq, at: oAt }) => ({ raw: o.OWNER_NAME, req: orq, at: oAt, col: 'OWNER_NAME' })) : [{ raw: a.OWNER, req, at: aAt, col: 'OWNER' }];
  const owners = [];
  const seenOwner = new Set();
  for (const { raw, req: orq, at: oAt, col } of masked ? [] : ownerNames) {
    const o = owner(raw, style);
    if (!o) { if (str(raw)) bump(stats, 'owner_unparsed'); continue; }
    const key = JSON.stringify(o);
    if (seenOwner.has(key)) continue;
    seenOwner.add(key);
    owners.push(o.kind === 'company'
      ? { kind: 'company', at: oAt, col, obj: { source_http_request: orq, name: o.name, sunbiz_document_number: null } }
      : { kind: 'person', at: oAt, col, obj: { source_http_request: orq, first_name: o.first_name, last_name: o.last_name, middle_name: o.middle_name, prefix_name: null, suffix_name: o.suffix_name, birth_date: null, us_citizenship_status: null, veteran_status: null } });
  }
  if (owners.length) {
    // The owners hold the property since its newest dated transfer; with none, one undated transfer stands for it.
    let holding = saleNames[0];
    if (!holding) {
      holding = ent(next('sales_history'), { source_http_request: req, ownership_transfer_date: null });
      rel('property_has_sales_history', 'property', holding);
    }
    let mailing = null;
    const l1 = str(a.ADDR_1); const l2 = str(a.ADDR_2);
    if (l1 || l2) {
      const mcText = str(a.CITY); const mcity = mcText ? mcText.toUpperCase() : null;
      const st = str(a.STATE); const mst = st && /^[A-Z]{2}$/.test(st.toUpperCase()) ? st.toUpperCase() : null;
      const country = str(a.COUNTRY);
      const rec = mailingAddress({ lines: [l1, l2], city: mcText, state: st, zip: a.ZIP, foreign: !!country && !/^(US|USA|UNITED STATES( OF AMERICA)?)$/i.test(country) }, stats);
      if (rec) {
        mailing = ent('mailing_address_1', { source_http_request: req, ...rec });
        const lineCols = ['ADDR_1', 'ADDR_2'].filter((k) => str(a[k]));
        noteA(mailing, ['street_number', 'street_pre_directional_text', 'street_name', 'street_suffix_type', 'street_post_directional_text', 'unit_identifier', 'plus_four_postal_code'], ...lineCols);
        noteA(mailing, ['city_name'], ...lineCols, 'CITY');
        noteA(mailing, ['state_code'], ...lineCols, 'STATE');
        noteA(mailing, ['postal_code'], ...lineCols, 'ZIP');
        noteA(mailing, ['country_code'], ...['COUNTRY', 'STATE'].filter((k) => str(a[k])));
      }
    }
    for (const o of owners) {
      const n = ent(next(o.kind), o.obj);
      note(n, null, o.at, o.col);
      rel(`sales_history_has_${o.kind}`, holding, n);
      if (mailing) rel(`${o.kind}_has_mailing_address`, n, mailing);
    }
  }

  // ---------- buildings: layer 0's B1_-B3_ columns (the parcel's first three buildings) ----------
  const slots = [1, 2, 3].filter((k) => str(a[`B${k}_TYPE`]) || str(a[`B${k}_TYPE_DSC`]));
  const wallOf = (k) => { const d = str(a[`B${k}_EXT_DSC`]); if (d && !EXTERIOR_WALL[d]) bump(stats, 'exterior_wall_unmapped'); return d ? EXTERIOR_WALL[d] || null : null; };

  // ---------- structure ----------
  // (a condominium unit or townhouse has tBLDGS 0 but its building in B1_: its exterior wall still makes a structure)
  const wall = slots.length === 1 ? wallOf(slots[0]) : null;
  const counted = bldgs != null && Number.isInteger(bldgs);
  if (counted || wall) {
    const stories = counted ? pos(a.tSTORIES) : null;
    rel('property_has_structure', 'property', ent('structure', {
      source_http_request: req, ...nulls(STRUCTURE_NULLS), ...(counted ? { number_of_buildings: bldgs } : {}), ...(stories != null ? { number_of_stories: stories } : {}),
      ...(wall ? { exterior_wall_material_primary: wall } : {}),
    }));
    if (counted) noteA('structure', ['number_of_buildings'], 'tBLDGS');
    if (stories != null) noteA('structure', ['number_of_stories'], 'tSTORIES');
    if (wall) noteA('structure', ['exterior_wall_material_primary'], `B${slots[0]}_EXT_DSC`);
  }

  // ---------- layout: bedrooms and baths of each building (B<k>_BEDS, B<k>_BATHS) ----------
  // HCPA counts a half bath as 0.5: 2.5 baths = 2 full baths and 1 half bath. A count of 100 or more is no room count
  // and gives no rooms. One building: its rooms hang off the property. Several: one Building layout per building
  // (number, year built, heated and gross area) with its rooms under it and its exterior wall as its structure.
  const roomsOf = (k) => {
    const out = [];
    const beds = num(a[`B${k}_BEDS`]); const baths = num(a[`B${k}_BATHS`]);
    if (beds != null && beds > 0 && beds < 100 && Number.isInteger(beds)) for (let i = 0; i < beds; i++) out.push({ type: 'Bedroom', col: `B${k}_BEDS` });
    if (beds != null && beds !== 0 && !(beds > 0 && beds < 100 && Number.isInteger(beds))) bump(stats, 'bedrooms_not_a_count');
    if (baths != null && baths > 0 && baths < 100) {
      const full = Math.floor(baths); const frac = Math.round((baths - full) * 100) / 100;
      for (let i = 0; i < full; i++) out.push({ type: 'Full Bathroom', col: `B${k}_BATHS` });
      if (frac === 0.5) out.push({ type: 'Half Bathroom / Powder Room', col: `B${k}_BATHS` });
      else if (frac !== 0) bump(stats, 'baths_fraction_not_half');
    } else if (baths != null && baths !== 0) bump(stats, 'baths_not_a_count');
    return out;
  };
  const layout = (obj) => ({ source_http_request: req, ...nulls(LAYOUT_NULLS), is_finished: true, is_exterior: false, ...obj });
  const addRooms = (k, parent, relType, prefix) => {
    const counter = {};
    for (const { type, col } of roomsOf(k)) {
      counter[type] = (counter[type] || 0) + 1;
      const l = ent(next('layout'), layout({ space_type: type, space_type_index: `${prefix}${counter[type]}`, ...(prefix ? { building_number: k } : {}) }));
      rel(relType, parent, l);
      noteA(l, ['space_type', 'space_type_index'], col);
      bump(stats, 'layout_rooms');
    }
  };
  if (slots.length === 1) addRooms(slots[0], 'property', 'property_has_layout', '');
  else if (slots.length > 1) {
    for (const k of slots) {
      const y = yr(a[`B${k}_YRBUILT`]); const heat = pos(a[`B${k}_HEATSF`]); const gross = pos(a[`B${k}_GROSSSF`]);
      const b = ent(next('layout'), layout({
        space_type: 'Building', space_type_index: String(k), building_number: k,
        ...(y != null ? { built_year: y } : {}),
        ...(heat != null && Number.isInteger(heat) ? { livable_area_sq_ft: heat } : {}),
        ...(gross != null && Number.isInteger(gross) ? { total_area_sq_ft: gross } : {}),
      }));
      rel('property_has_layout', 'property', b);
      noteA(b, ['space_type', 'space_type_index', 'building_number'], `B${k}_TYPE`);
      noteA(b, ['built_year'], `B${k}_YRBUILT`);
      noteA(b, ['livable_area_sq_ft'], `B${k}_HEATSF`);
      noteA(b, ['total_area_sq_ft'], `B${k}_GROSSSF`);
      bump(stats, 'layout_buildings');
      const wall = wallOf(k);
      if (wall) {
        const sn = ent(next('structure'), { source_http_request: req, ...nulls(STRUCTURE_NULLS), exterior_wall_material_primary: wall });
        rel('layout_has_structure', b, sn);
        noteA(sn, ['exterior_wall_material_primary'], `B${k}_EXT_DSC`);
      }
      addRooms(k, b, 'layout_has_layout', `${k}.`);
    }
  }

  // ---------- parcel boundaries: the published geometry objects (registered Seeds lookup), verbatim ----------
  const reg = meta.registered;
  const geoms = (reg && reg.geometry) || [];
  const greqs = (reg && reg.requests && reg.requests.geometry) || [];
  geoms.forEach((g, i) => rel('parcel_has_geometry', 'parcel', ent(next('geometry'), { ...g, ...(greqs[i] ? { source_http_request: greqs[i] } : {}) })));
  bump(stats, geoms.length ? 'geometry_registered' : 'geometry_none');

  const rc = {};
  return { entities, relationships: relationships.map((r) => ({ ...r, name: `relationship_${r.type}_${(rc[r.type] = (rc[r.type] || 0) + 1)}` })), stats, mapped };
}

// ===================================== source requests and pages (lexicon #225) =====================================
// No entity carries source_http_request since lexicon #225: each distinct request is written once as
// source_http_request_<n> and every entity is linked to its request with <class>_has_source_http_request. The Seed's
// entities are linked to the input's source_http_request.json. Each request is then linked to the source_document of
// the page it fetched (source_http_request_has_source_document): `docs` maps a request (canonical JSON) to the
// source_document stems elephant-cli gives the captures (`source_document_<name as snake_case>`).
// address_1, mailing_address_1: lexicon #238 replaced the address class with normalized_address
const REQUEST_CLASSES = new Set(['company', 'deed', 'geometry', 'layout', 'location', 'lot', 'normalized_address', 'parcel', 'person', 'property',
  'sales_history', 'structure', 'tax', 'tax_exemption', 'tax_jurisdiction']);
export function requestClassOf(name) {
  const base = name.replace(/(_\d+)+$/, '');
  const cls = /address/.test(base) ? 'normalized_address' : base;
  if (!REQUEST_CLASSES.has(cls)) throw new Error(`no source_http_request relationship for entity ${name}`);
  return cls;
}
export const requestKey = (v) => (v === null || typeof v !== 'object' ? JSON.stringify(v)
  : Array.isArray(v) ? `[${v.map(requestKey).join(',')}]`
    : `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${requestKey(v[k])}`).join(',')}}`);
/** elephant-cli's source_document stem for a capture name (src/capture.rs entity_stem, without collisions). */
export const documentStem = (name) => `source_document_${String(name).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'capture'}`;

// seedNames: the Seed's entities linked from the County group; since lexicon #238 only its parcel (the Seed's
// unnormalized address has no class in the County group and stays in the Seed only)
export function linkRequests({ entities, relationships }, seedRequest, docs = new Map(), seedNames = ['parcel']) {
  const out = []; const rels = [...relationships]; const ids = new Map(); const requests = []; const rc = {};
  const push = (type, from, to) => { rc[type] = (rc[type] || 0) + 1; rels.push({ type, name: `relationship_${type}_${rc[type]}`, from, to }); };
  const link = (name, req) => {
    const key = requestKey(req);
    if (!ids.has(key)) { ids.set(key, `source_http_request_${ids.size + 1}`); requests.push({ name: ids.get(key), obj: req, key }); }
    push(`${requestClassOf(name)}_has_source_http_request`, name, ids.get(key));
  };
  if (seedRequest) for (const n of seedNames) link(n, seedRequest);
  for (const { name, obj } of entities) {
    if ('request_identifier' in obj) throw new Error(`entity ${name} has a request_identifier`);
    const { source_http_request: req, ...fields } = obj;
    out.push({ name, obj: fields });
    if (req) link(name, req);
  }
  for (const { name, key } of requests) for (const doc of docs.get(key) || []) push('source_http_request_has_source_document', name, doc);
  return { entities: [...out, ...requests.map(({ name, obj }) => ({ name, obj }))], relationships: rels };
}

// ===================================== mapped work (elephant-cli package --record-work) =====================================
// buildGroup's `mapped` notes where each written field was read: {entity, capture, path (keys from the capture's root),
// fields (null: every field)}. The handler hands each noted field that has a value to ctx.map, which records the source
// units under the path as that field's mapped work (only with --record-work; otherwise it records nothing). The written
// values never come from map. Fixed values, captures.json (tax year, registered boundaries), the Seed and the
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
  const prop = meta.property;
  if (!prop || !prop.key) throw new Error('captures.json has no property description: this zip was not written by hillsborough/bulk/split.mjs');
  const pid = ctx.input.parcel && ctx.input.parcel.parcel_identifier;
  if (prop.key !== pid) throw new Error(`captures.json is for ${prop.key}, not ${pid}`);
  const caps = {}; const docs = new Map(); const names = new Map();
  for (const c of meta.captures || []) {
    const cap = JSON.parse(await ctx.readCapture(c.name));
    if (cap.parcel_identifier !== pid) throw new Error(`capture ${c.name} is for ${cap.parcel_identifier}, not ${pid}`);
    if (!isSource(cap.source)) throw new Error(`capture ${c.name}: unknown source ${cap.source}`);
    (caps[cap.source] = caps[cap.source] || []).push(cap);
    names.set(cap, c.name);
    const key = requestKey(cap.request);
    docs.set(key, [...(docs.get(key) || []), documentStem(c.name)]);
  }
  const group = buildGroup(caps, meta, {}, names);
  const { entities, relationships } = linkRequests(group, ctx.input.source_http_request || null, docs);
  // `elephant-cli transform` stages no Seed: the handler writes the parcel entity the group links (the input's parcel.json,
  // unchanged), so every parcel_identifier in the group is the input's.
  await ctx.writeJson('parcel', ctx.input.parcel);
  for (const e of entities) await ctx.writeJson(e.name, e.obj);
  for (const r of relationships) await ctx.writeRelationship(r);
  mapNoted(ctx.map, entities, group.mapped);
  if (ctx.logger && ctx.logger.info) ctx.logger.info(JSON.stringify({ parcel: pid, stats: group.stats }));
}
