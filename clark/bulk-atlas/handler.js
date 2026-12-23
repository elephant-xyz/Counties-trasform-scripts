// Clark County, NV (clark-nv): per-parcel County handler, for `elephant-cli transform` / `package` (Transform's elephant
// engine). Clark's own copy of the generic bulk/handler.js (main at 62b7710c), which Clark ran with the
// atlas-county-group base (mapping 1.0.5, the 1,000-parcel source-pages trial of 17 Dec). The generic file stays as it
// is for the Florida counties that use it; this copy adds what Clark needs: the inline-captures input, the County
// schema of lexicon #238 (normalized_address, location) and option A for parcels with no house number (see
// clark/bulk-atlas/README.md), and the parcel's captured source pages (gis, accela). The address-repair block is kept
// current by clark/bulk-atlas/sync-address.mjs.
//
// Generic description, as in bulk/handler.js:
// Per-parcel County handler for bulk-file counties, for `elephant-cli package` (Transform's elephant engine).
// One handler for every such county: the input zip (bulk/split.mjs) carries captures/recipe.json, which names the
// steps to run, their per-county settings, and each source's field layout (bulk/sources/<type>.json). No network,
// no filesystem: the sandbox gives the handler its input and the write calls only.
//
// A County group is built in two kinds of steps:
//   base     builds the group from the anchor source's records for the parcel. The same step writes the Seed
//            (parcel.json, address.json) during the split (SEED_STEPS), so the two always agree.
//              fl-statewide-parcels  Florida Statewide Parcels layer rows (DOR NAL roll joined to polygons)
//              atlas-county-group    a County group as published on Atlas, re-emitted unchanged
//   overlay  changes the group with another source's records for the parcel, in the order the recipe lists them.
//              appraiser-sales       a sales file's rows: sales and deeds; replaces a base sale it proves
//              certified-roll        certified rolls: one tax row per roll year; replaces a base row it reproduces
//              hcpa-sales            Hillsborough HCPA allsales DBF rows: adds sales/deeds not in base
//              hcpa-exemptions       Hillsborough HCPA exemptions ArcGIS rows: adds tax_jurisdiction & tax_exemption
// Then (unless handler.repair_address is false) the Seed's unnormalized site address is split by the synced
// _shared/address-repair rules into a new structured address_1 (lexicon normalized_address) linked from
// property_has_address (Seed stays unchanged), and the property gets its location (property_has_location: township,
// range, section, block, lot and coordinates the Seed's address carries, null otherwise); both are required by the
// County group since lexicon #238. The Seed's address is no class of the County group since #238: it is not linked.
// Then every entity and relationship is written (the Seed's parcel is linked, never rewritten). Since
// lexicon #225 no entity carries request_identifier or source_http_request: the steps build each entity with the
// source_http_request it cites (and a published group's entities carry both fields), and linkRequests writes each distinct request once
// as source_http_request_<n>, linked by <class>_has_source_http_request. The Seed (bare parcel.json/address.json) is
// linked to the input's source_http_request.json.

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

// ===================================== shared helpers =====================================
const bump = (stats, key, n = 1) => { stats[key] = (stats[key] || 0) + n; };
const isList = (v) => Array.isArray(v) && (v.length === 0 || Array.isArray(v[0]));
const pairsOf = (v) => (v === undefined ? [] : isList(v) ? v : [v]);
// A captured request with its query in the URL (a receipt's form) -> lexicon source_http_request
export function sourceRequest(requestUrl, method = 'GET') {
  const u = new URL(requestUrl);
  const mv = {};
  for (const [k, v] of u.searchParams) (mv[k] = mv[k] || []).push(v);
  return { method, url: `${u.origin}${u.pathname}`, multiValueQueryString: mv };
}

// A group in the handler: entities by key, relationships by type ([[from, to], ...] or one [from, to] for a
// single-relationship type), and the keys of the Seed's address and parcel.
//   { entities: {key: obj}, relationships: {type: pairs}, seed: {address: key, parcel: key} }

// ================================ base: fl-statewide-parcels ================================
// Ported from prismteam-ai/county-repair-job transforms/fl-statewide/transform.mjs at 17ba79eb351d (transformRows
// and what it uses; propertyCore from transforms/engine.mjs), the converter of the 35 Florida counties published
// from the statewide layer (and of Duval's base, Atlas #167). Unchanged except: a row's request is the archived
// page's source_http_request; the county name and owner-name style come from the recipe (the original measured the
// style over the whole county, nameStyle); the sample-detail merge (mergeDetail) and the NAL-file withheld-owner
// rule are not ported (a recipe that asks for them is refused).
const str = (v) => (v == null ? null : String(v).replace(/\s+/g, ' ').trim() || null);
const num = (v) => (v == null || v === '' || (typeof v === 'string' && !v.trim()) || !Number.isFinite(Number(v)) ? null : Number(v));
const pos = (v) => (num(v) != null && num(v) > 0 ? num(v) : null);
const titleCase = (s) => s.toLowerCase().replace(/(^|[ \-',.])([a-z])/g, (_, p, c) => p + c.toUpperCase());
const nulls = (keys) => Object.fromEntries(keys.map((k) => [k, null]));
const link = (f) => ({ '/': `./${f}` });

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
export const dorCode = (v) => { const s = str(v); return s && /^\d{1,3}$/.test(s) && Number(s) < 100 ? String(Number(s)).padStart(2, '0') : null; };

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
const LOT_NULLS = ['lot_length_feet', 'lot_width_feet', 'landscaping_features', 'view', 'fencing_type', 'fence_height',
  'fence_length', 'driveway_material', 'driveway_condition', 'lot_condition_issues'];

const MASK_WORD = /\b(CONFIDENTIAL|PROTECTED|REDACTED|WITHHELD)\b/i;
const MASK_ALLOW = /\b(L ?L ?C|INC|CORP|CORPORATION|CO|COMPANY|LTD|L ?P|LLP|TRUST|HOLDINGS?|PROPERT(Y|IES|IE)|STORAGE|HARBOR|ACCOUNTING|ASSOC|ASSOCIATES?|ASSOCIATION|ASSN|SERVICES?|GROUP|PARTNERS|SERIES|BANK|CHURCH|FUND|FOUNDATION)\b|\bA PROTECTED$/i;
export const isMask = (v) => { const t = str(v); return !!t && MASK_WORD.test(t) && !MASK_ALLOW.test(t); };
function maskedFields(a) {
  const f = [];
  if (isMask(a.OWN_NAME)) f.push('owner_name');
  if ([a.OWN_ADDR1, a.OWN_ADDR2, a.OWN_CITY].some(isMask)) f.push('owner_address');
  if ([a.PHY_ADDR1, a.PHY_ADDR2].some(isMask)) f.push('situs_address');
  return f.length ? f : null;
}

const ORG = /(^\d)|(^THE\b)|\b(L ?L ?C|L ?L ?L ?P|INC|INCORPORATED|CORP|CORPORATION|CO|COMPANY|L ?P|LLP|LTD|LIMITED|TRUST|TRUSTEES?|TR|TRS|TRE|TTEE|TTEES|BANK|BANCORP|ASSN|ASSOC|ASSOCIATES?|ASSOCIATION|REALTY|HOLDINGS?|PROPERTIES|PROPERTY|PROP|PROPS|DEVELOPMENT|DEV|DEVELOPERS?|MANAGEMENT|MGMT|GROUP|ENTERPRISES?|PARTNERS|PARTNERSHIP|PTNRSHP|CHURCH|TEMPLE|SYNAGOGUE|CONGREGATION|SOCIETY|FOUNDATION|AUTHORITY|DISTRICT|DIST|TOWN|VILLAGE|CITY|COUNTY|CNTY|STATE|SCHOOL|UNIVERSITY|COLLEGE|HOSPITAL|CLUB|FUND|INSTITUTE|CENTER|CENTRE|RAILROAD|RAILWAY|DEPT|DEPARTMENT|ELECTRIC|GAS|WATER|TELEPHONE|CONDO|CONDOMINIUM|HOMEOWNERS|HOA|POA|ESTATE|ESTATES|EST|SERVICES?|SYSTEMS?|NATIONAL|AMERICA|AMERICAN|UNITED|USA|INTERNATIONAL|INTL|MAINTENANCE|CIVIC|COMMUNITY|HOMES|BUILDERS|CONSTRUCTION|INVESTMENTS?|INVESTORS?|CAPITAL|VENTURES?|FUNDING|MINISTRIES|MINISTRY|HEIRS|RENTALS?|LEASING|DST|UNKNOWN|FLORIDA|FL|TIITF|BOARD|BD|COMMISSION|COMMISSIONERS|PLLC|PC|PA|FAMILY|LIVING|REVOCABLE|REV|IRREVOCABLE|IRREV|BAPTIST|METHODIST|CATHOLIC|LUTHERAN|PRESBYTERIAN|EPISCOPAL|ARCHDIOCESE|DIOCESE|CEMETERY|PARK|OWNERS|REAL|LAND|LANDS|RANCH|FARMS?|GROVES?|NURSERY|AUTO|MOTORS|STORAGE|APARTMENTS?|APTS|HUD|SECRETARY|FEDERAL|MORTGAGE|FINANCIAL|FINANCE|CREDIT|UNION|LOAN|SAVINGS|INSURANCE|N ?A|FSB|PLAZA|MALL|SHOPPES?|CENTERS?|RESORT|HOTEL|MOTEL|INN|MARINA|YACHT|GOLF|COUNTRY|VILLAS?|TOWNHOMES?|ASSO|ASSC|SUBDIVISION|UTILITIES|UTILITY|COOPERATIVE|CO-?OP|TRANSPORTATION|HIGHWAY|AIRPORT|PORT|HOUSING|REDEVELOPMENT|AGENCY|GOVERNMENT|GOVT|US|U S A?|STATES|ARMY|NAVY|VETERANS|LODGE|POST|LEGION|ELKS|MOOSE|VFW|FRATERNAL|ORDER|SOLUTIONS|ENERGY|POWER|LIGHT|COMMUNICATIONS|TELECOM|WIRELESS|TOWERS?|PIPELINE|MINING|MATERIALS|INDUSTRIES|INDUSTRIAL|MANUFACTURING|MFG|PRODUCTS|SUPPLY|DISTRIBUTORS?|WHOLESALE|RETAIL|STORES?|MARKETS?|RESTAURANTS?|FOODS?|MEDICAL|HEALTH|HEALTHCARE|CLINIC|DENTAL|PHARMACY|LABORATORIES|LABS|ACADEMY|LEARNING|DAYCARE|CHILDCARE|STUDIOS?|GALLERY|MUSEUM|LIBRARY|THEATRE|THEATER|CINEMA|BROADCASTING|MEDIA|PUBLISHING|PRESS|AIRLINES|AVIATION|MARINE|SHIPPING|LOGISTICS|TRUCKING|FREIGHT|TOWING|PARKING|GARAGE|CAR WASH|LAUNDRY|CLEANERS|SALON|SPA|FITNESS|GYM|ORTHODOX|CHRISTIAN|ASSEMBLY|CHAPEL|FELLOWSHIP|MISSION|TABERNACLE|PENTECOSTAL|ADVENTIST|MOSQUE|ISLAMIC|JEWISH|HEBREW|GOD|CHRIST|PUBLIC)\b/;
const NAME_TOKEN = /^[A-Z]+(['\-][A-Z]+)*$/;
const SUFFIX = { JR: 'Jr.', SR: 'Sr.', II: 'II', III: 'III', IV: 'IV' };
const PARTICLES = ['DE LA', 'DE LOS', 'DE LAS', 'DEL', 'DE', 'VAN DER', 'VAN DEN', 'VAN', 'VON', 'MC', 'ST', 'MAC', 'LA', 'LE', 'DI', 'DA', 'DOS', 'SAN'];
const NOISE = /\b(ET ?AL|ET ?UX|ET ?VIR|H ?\/ ?W|H ?& ?W|W ?\/ ?H|JT ?RS|JTWROS|JTRS|T ?\/ ?E|TBE|TIC|L ?\/ ?E|H ?\/ ?E|LIFE EST(ATE)?)\b\.?|\(.*?\)/g;

// The county's owner-name style, measured over every row of the county (the original's styleEvidence + nameStyle):
// does it write people as "LAST, FIRST", and is the common given name first or second in names without a comma?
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

function dedupRing(ring) {
  const out = [];
  for (const pt of ring) {
    const prev = out[out.length - 1];
    if (prev && prev[0] === pt[0] && prev[1] === pt[1]) continue;
    out.push(pt);
  }
  return out;
}
function outerRings(geom) {
  const rings = (geom && geom.rings) || [];
  const signed = (r) => r.reduce((s, [x1, y1], i) => { const [x2, y2] = r[(i + 1) % r.length]; return s + (x2 - x1) * (y2 + y1); }, 0);
  return rings.map(dedupRing).filter((r) => r.length >= 4 && signed(r) > 0).map((r) => r.map(([lon, lat]) => ({ latitude: lat, longitude: lon })));
}
const zip5 = (v) => { const n = num(v); return n != null && Number.isInteger(n) && n > 0 && n <= 99999 ? String(n).padStart(5, '0') : null; };
const CITY = /^[A-Z\s\-']+$/;
const rowRequest = (r) => r.request || sourceRequest(r.request_url, r.request_method || 'GET');
const geometryRequest = (r) => r.geometry_request || (r.geometry_request_url ? sourceRequest(r.geometry_request_url, r.geometry_request_method || r.request_method || 'GET') : rowRequest(r));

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

// transformRows of the original: every row of one parcel (the first supplies the attributes) -> files and the
// County root (cty), as the original wrote them to disk.
export function transformRows(rows, id, county, style) {
  const row = rows[0];
  const a = row.attributes;
  const base = { source_http_request: rowRequest(row) };
  const files = {}; const cty = {}; const seed = {};
  const rel = (name, from, to) => { files[name] = { from: link(from), to: link(to) }; return link(name); };
  const year = num(a.ASMNT_YR);
  const maxYear = (year != null ? year : new Date().getUTCFullYear()) + 1;
  const yr = (v) => { const n = num(v); return n != null && Number.isInteger(n) && n >= 1700 && n <= maxYear ? n : null; };
  const code = dorCode(a.DOR_UC);
  const usage = code ? (USAGE[code] != null ? USAGE[code] : null) : null;
  const built = yr(a.ACT_YR_BLT); const eff = yr(a.EFF_YR_BLT);
  const living = pos(a.TOT_LVG_AR); const units = pos(a.NO_RES_UNT); const bldgs = pos(a.NO_BULDNG);
  const masked = maskedFields(a);
  const withheld = Boolean(row.withheld);
  const noOwner = withheld || !!masked;
  const street = withheld || (masked && masked.includes('situs_address')) ? null : [str(a.PHY_ADDR1), str(a.PHY_ADDR2)].filter(Boolean).join(' ') || null;
  const cityText = str(a.PHY_CITY); const city = cityText ? cityText.toUpperCase() : null; const zip = zip5(a.PHY_ZIPCD);
  const pid = str(a.PARCEL_ID); const pno = str(a.PARCELNO);
  propertyCore({
    files, seed, county: cty, base, parcelId: pid != null ? pid : pno != null ? pno : id,
    property: {
      property_type: (code && TYPE[code]) || 'LandParcel',
      property_usage_type: usage,
      property_legal_description_text: str(a.S_LEGAL),
      ...(code && VACANT.has(code) ? { build_status: 'VacantLand' } : bldgs != null || built != null ? { build_status: 'Improved' } : {}),
      ...(code && ESTATE[code] ? { ownership_estate_type: ESTATE[code] } : {}),
      ...(built != null ? { property_structure_built_year: built } : {}),
      ...(eff != null ? { property_effective_built_year: eff } : {}),
      ...(living != null && living >= 10 ? { livable_floor_area: String(living) } : {}),
      ...(units != null && Number.isInteger(units) ? { number_of_units: units } : {}),
    },
    address: {
      unnormalized_address: street ? [street, city, ['FL', zip].filter(Boolean).join(' ')].filter(Boolean).join(', ') : null,
      county_name: county.name,
      ...(city && CITY.test(city) ? { city_name: city } : {}),
      state_code: 'FL',
      ...(zip ? { postal_code: zip } : {}),
      country_code: 'US',
      ...(str(a.TWN) ? { township: str(a.TWN) } : {}),
      ...(str(a.RNG) ? { range: str(a.RNG) } : {}),
      ...(str(a.SEC) ? { section: str(a.SEC) } : {}),
    },
  });

  const sqft = pos(a.LND_SQFOOT);
  if (sqft != null && Math.round(sqft) >= 1) {
    const acres = Math.round((sqft / 43560) * 1e4) / 1e4;
    files['lot.json'] = {
      ...base, ...nulls(LOT_NULLS),
      lot_area_sqft: Math.round(sqft), lot_size_acre: acres,
      lot_type: acres > 0.25 ? 'GreaterThanOneQuarterAcre' : 'LessThanOrEqualToOneQuarterAcre',
    };
    cty.property_has_lot = rel('relationship_property_lot.json', 'property.json', 'lot.json');
  }

  const jv = num(a.JV);
  if (year != null && Number.isInteger(year) && jv != null) {
    const av = num(a.AV_NSD); const tv = num(a.TV_NSD); const tvs = num(a.TV_SD); const ag = pos(a.AV_CLASS_U);
    files['tax_1.json'] = {
      ...base, tax_year: year,
      property_market_value_amount: jv,
      ...(av != null ? { property_assessed_value_amount: av } : {}),
      ...(tv != null ? { property_taxable_value_amount: tv } : {}),
      ...(tvs != null ? { school_taxable_value_amount: tvs } : {}),
      ...(ag != null ? { agricultural_valuation_amount: ag } : {}),
      property_land_amount: num(a.LND_VAL), property_building_amount: null,
      monthly_tax_amount: null, period_start_date: null, period_end_date: null,
    };
    cty.property_has_tax = [rel('relationship_property_tax_1.json', 'property.json', 'tax_1.json')];
  }

  const sales = []; const deedLinks = [];
  for (const k of [1, 2]) {
    const sy = yr(a[`SALE_YR${k}`]); const mo = str(a[`SALE_MO${k}`]);
    if (sy == null) continue;
    if (!mo || !/^(0?[1-9]|1[0-2])$/.test(mo)) continue;
    const n = sales.length + 1;
    const price = pos(a[`SALE_PRC${k}`]);
    files[`sales_history_${n}.json`] = { ...base, ownership_transfer_date: `${sy}-${mo.padStart(2, '0')}-01`, ...(price != null ? { purchase_price_amount: price } : {}) };
    sales.push(rel(`relationship_property_sales_history_${n}.json`, 'property.json', `sales_history_${n}.json`));
    const book = str(a[`OR_BOOK${k}`]); const page = str(a[`OR_PAGE${k}`]); const clerk = str(a[`CLERK_NO${k}`]);
    if (book || clerk) {
      files[`deed_${n}.json`] = { ...base, ...(book ? { book } : {}), ...(book && page ? { page } : {}), ...(clerk ? { instrument_number: clerk } : {}) };
      deedLinks.push(rel(`relationship_sales_history_${n}_deed_${n}.json`, `sales_history_${n}.json`, `deed_${n}.json`));
    }
  }

  const o = noOwner ? null : owner(a.OWN_NAME, style);
  if (o) {
    const n = sales.length + 1;
    files[`sales_history_${n}.json`] = { ...base, ownership_transfer_date: null };
    sales.push(rel(`relationship_property_sales_history_${n}.json`, 'property.json', `sales_history_${n}.json`));
    const f = `${o.kind}_1.json`;
    files[f] = o.kind === 'company'
      ? { ...base, name: o.name, sunbiz_document_number: null }
      : { ...base, first_name: o.first_name, last_name: o.last_name, middle_name: o.middle_name, prefix_name: null,
          suffix_name: o.suffix_name, birth_date: null, us_citizenship_status: null, veteran_status: null };
    cty[`sales_history_has_${o.kind}`] = [rel(`relationship_sales_history_${n}_${o.kind}_1.json`, `sales_history_${n}.json`, f)];
    const stText = str(a.OWN_STATE_); const mst = stText ? stText.toUpperCase() : null; const mzip = zip5(a.OWN_ZIPCD);
    const mcText = str(a.OWN_CITY); const mcity = mcText ? mcText.toUpperCase() : null;
    const stateText = mst && /^[A-Z]{2}$/.test(mst) ? mst : str(a.OWN_STATE);
    const mail = [str(a.OWN_ADDR1), str(a.OWN_ADDR2), mcity, [stateText, mzip].filter(Boolean).join(' ') || null].filter(Boolean).join(', ');
    if (str(a.OWN_ADDR1) || str(a.OWN_ADDR2)) {
      files['address_2.json'] = {
        ...base, unnormalized_address: mail,
        ...(mcity && CITY.test(mcity) ? { city_name: mcity } : {}),
        ...(mst && /^[A-Z]{2}$/.test(mst) ? { state_code: mst } : {}),
        ...(mzip && mst && /^[A-Z]{2}$/.test(mst) ? { postal_code: mzip } : {}),
      };
      cty[`${o.kind}_has_mailing_address`] = [rel(`relationship_${o.kind}_mailing_address_1.json`, f, 'address_2.json')];
    }
  }
  if (sales.length) cty.property_has_sales_history = sales;
  if (deedLinks.length) cty.sales_history_has_deed = deedLinks;

  if (bldgs != null && Number.isInteger(bldgs)) {
    files['structure.json'] = { ...base, ...nulls(STRUCTURE_NULLS), number_of_buildings: bldgs };
    cty.property_has_structure = rel('relationship_property_structure.json', 'property.json', 'structure.json');
  }

  const geoms = []; const seenGeom = new Set();
  for (const r of rows) {
    const rBase = { source_http_request: geometryRequest(r) };
    for (const polygon of outerRings(r.geometry)) {
      const key = JSON.stringify(polygon);
      if (seenGeom.has(key)) continue;
      seenGeom.add(key); geoms.push({ ...rBase, polygon });
    }
  }
  if (geoms.length) {
    cty.parcel_has_geometry = geoms.map((g, i) => {
      files[`geometry_${i + 1}.json`] = g;
      return rel(`relationship_parcel_geometry_${i + 1}.json`, 'parcel.json', `geometry_${i + 1}.json`);
    });
  }
  return { files, cty };
}

// files + County root -> the handler's group form (keys are the file names without .json)
function filesToGroup(files, cty) {
  const stem = (l) => l['/'].replace(/^\.\//, '').replace(/\.json$/, '');
  const relationships = {}; const used = new Set();
  for (const [t, v] of Object.entries(cty)) {
    const pair = (l) => { const r = files[`${stem(l)}.json`]; used.add(`${stem(l)}.json`); return [stem(r.from), stem(r.to)]; };
    relationships[t] = Array.isArray(v) ? v.map(pair) : pair(v);
  }
  const entities = {};
  for (const [f, v] of Object.entries(files)) if (!(v && v.from && v.to)) entities[f.replace(/\.json$/, '')] = v;
  return { entities, relationships, seed: { address: 'address', parcel: 'parcel' } };
}

function statewideSettings(settings) {
  if (!settings || !settings.county_name) throw new Error('fl-statewide-parcels needs county_name in the recipe');
  if (settings.sample_detail) throw new Error('fl-statewide-parcels: the sample-detail merge is not ported');
  const style = settings.owner_name_style || { comma: false, order: 'LAST FIRST' };
  if (typeof style !== 'object') throw new Error('owner_name_style "measure" is resolved by the split; the recipe must carry the measured style');
  return { county: { name: settings.county_name }, style };
}
function statewideBase(records, pid, settings) {
  if (!records.length) throw new Error(`no statewide row for ${pid}`);
  const { county, style } = statewideSettings(settings);
  const { files, cty } = transformRows(records, pid, county, style);
  return filesToGroup(files, cty);
}
function statewideSeed(records, pid, settings) {
  const { county, style } = statewideSettings(settings);
  const { files } = transformRows(records, pid, county, style);
  return { parcel: files['parcel.json'], address: files['address.json'] };
}

// ================================ base: atlas-county-group ================================
// One line of bulk/published_base.py: {seed: {address_cid, parcel_cid, address, parcel}, relationships, entities}
function atlasBase(records, pid) {
  if (records.length !== 1) throw new Error(`expected one published group for ${pid}, got ${records.length}`);
  const b = records[0];
  const relationships = {};
  for (const [t, v] of Object.entries(b.relationships)) if (v !== null) relationships[t] = isList(v) ? v.map((p) => [p[0], p[1]]) : [v[0], v[1]];
  const entities = { ...b.entities };
  // a published deed's null deed_type is not a valid value: re-emit the deed without it
  for (const [, to] of pairsOf(relationships.sales_history_has_deed)) if (entities[to] && entities[to].deed_type === null) { const { deed_type, ...rest } = entities[to]; entities[to] = rest; }
  // a published mailing address (unnormalized_address plus city, state, ZIP) with a null county_name is not valid
  // (county_name must be a string when present): re-emit it without the null, every other field unchanged
  for (const [t, v] of Object.entries(relationships)) {
    if (!t.endsWith('_has_mailing_address')) continue;
    for (const [, to] of pairsOf(v)) {
      const e = entities[to];
      if (to !== b.seed.address_cid && e && e.county_name === null && e.unnormalized_address) { const { county_name, ...rest } = e; entities[to] = rest; }
    }
  }
  return { entities, relationships, seed: { address: b.seed.address_cid, parcel: b.seed.parcel_cid } };
}
function atlasSeed(records, pid) {
  if (records.length !== 1) throw new Error(`expected one published group for ${pid}, got ${records.length}`);
  return { parcel: records[0].seed.parcel, address: records[0].seed.address };
}

// ===================================== overlays =====================================
// Generic overlay rules (from Duval's duval/transform/rebuild_county.py, which built Atlas 4c04533). The layout of
// each file (columns, codes) is the source type's `fields`.
const strip0 = (s) => s.replace(/^0+|0+$/g, '');
const norm = (s) => s.replace(/^0+/, '');
function pyFloat(s) { // Python float() on the roll's text: anything else raises
  const t = String(s).trim();
  if (!/^[+-]?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?$/.test(t)) throw new RangeError(`could not convert string to float: '${s}'`);
  return Number(t);
}
function parseDate(s, format) {
  if (format !== 'M/D/YYYY') throw new Error(`date format ${format} is not supported`);
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s);
  if (!m) return null;
  const [mo, d, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (!(y >= 1 && mo >= 1 && mo <= 12 && dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d)) return null;
  return `${String(y).padStart(4, '0')}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

// Which class each entity is, from the relationship types that link it (mailing_address is an address).
function classes(group) {
  const cls = {};
  for (const [t, v] of Object.entries(group.relationships)) {
    const [a, b0] = t.split('_has_'); const b = b0 === 'mailing_address' ? 'address' : b0;
    for (const [fr, to] of pairsOf(v)) { cls[fr] = a; cls[to] = b; }
  }
  return cls;
}
function propertyKey(group) {
  const cls = classes(group);
  const k = Object.keys(cls).find((c) => cls[c] === 'property');
  if (!k) throw new Error('the base group has no property');
  return k;
}
const append = (group, t, pair) => { (group.relationships[t] = group.relationships[t] || []).push(pair); };

// A sales file's rows (fields.sale: record type, columns, date format, instrument codes)
export function parseSales(lines, f, stats) {
  const rows = [];
  for (const line of lines) {
    if (!line.startsWith(f.record)) continue;
    if (line.length < f.min_length) { bump(stats, 'sales_unparsed'); continue; }
    const col = (name) => { const [s, e] = f.columns[name]; return (e == null ? line.slice(s) : line.slice(s, e)).trim(); };
    rows.push({ book: col('book'), page: col('page'), ins: col('instrument'), date: col('date'), price: col('price') });
  }
  return rows;
}
function salesOverlay(group, cap, f, pid, stats) {
  const req = sourceRequest(cap.source.request.url, cap.source.request.method || 'GET');
  const fileDate = cap.source.file_date;
  const rows = []; const seen = new Set();
  for (const r of parseSales(cap.records, f, stats)) {
    if (f.not_a_transfer.includes(r.ins)) { bump(stats, 'sales_not_a_transfer_rows_not_written'); continue; }
    const key = JSON.stringify([r.book, r.page, r.ins, r.date, r.price]);
    if (seen.has(key)) { bump(stats, 'sales_exact_duplicate_rows_not_written'); continue; }
    seen.add(key); rows.push(r);
  }
  const rels = group.relationships; const ents = group.entities;
  const bulkBp = new Set(rows.filter((r) => strip0(r.book) && strip0(r.page)).map((r) => JSON.stringify([norm(r.book), norm(r.page)])));
  const deedsOf = {};
  for (const [fr, to] of pairsOf(rels.sales_history_has_deed)) (deedsOf[fr] = deedsOf[fr] || []).push(to);
  const buyers = [...pairsOf(rels.sales_history_has_person), ...pairsOf(rels.sales_history_has_company)];
  // a base sale with a date is replaced when every deed book/page it carries is among the file's rows and it has no buyer
  const superseded = new Set();
  for (const to of [...new Set(pairsOf(rels.property_has_sales_history).map((p) => p[1]))]) {
    const e = ents[to];
    if (e.ownership_transfer_date === undefined || e.ownership_transfer_date === null) continue;
    const ds = deedsOf[to] || [];
    if (ds.length && ds.every((d) => bulkBp.has(JSON.stringify([norm(String(ents[d].book)), norm(String(ents[d].page))])))
      && !buyers.some(([x, y]) => x === to || y === to)) { bump(stats, 'base_dated_sales_superseded'); superseded.add(to); }
    else bump(stats, 'base_dated_sales_kept');
  }
  if (superseded.size) {
    rels.property_has_sales_history = rels.property_has_sales_history.filter(([, y]) => !superseded.has(y));
    const gone = new Set(rels.sales_history_has_deed.filter(([x]) => superseded.has(x)).map(([, y]) => y));
    rels.sales_history_has_deed = rels.sales_history_has_deed.filter(([x]) => !superseded.has(x));
    const still = new Set();
    for (const v of Object.values(rels)) for (const [x, y] of pairsOf(v)) { still.add(x); still.add(y); }
    for (const c of new Set([...superseded, ...gone])) if (!still.has(c)) { delete ents[c]; if (gone.has(c)) bump(stats, 'base_deeds_superseded'); }
    if (!rels.property_has_sales_history.length) delete rels.property_has_sales_history;
  }
  if (rels.sales_history_has_deed && !rels.sales_history_has_deed.length) delete rels.sales_history_has_deed;
  const prop = propertyKey(group);
  const added = [];
  rows.forEach((r, i) => {
    let d = parseDate(r.date, f.date_format);
    if (d === null) bump(stats, 'sale_date_unparseable_nulled');
    else if (d < '1900-01-01') { bump(stats, 'sale_date_before_1900_nulled'); d = null; }
    else if (fileDate && d > fileDate) { bump(stats, 'sale_date_after_file_date_nulled'); d = null; }
    const price = /^[0-9]+$/.test(r.price) && Number(r.price) > 0 ? Number(r.price) : null;
    const hasDeed = Boolean(strip0(r.book) && strip0(r.page));
    if (d === null && price === null && !hasDeed) { bump(stats, 'sales_rows_with_nothing_to_write'); return; }
    const s = { source_http_request: req, ownership_transfer_date: d };
    if (price !== null) s.purchase_price_amount = price;
    const sk = `+sale_${i + 1}`;
    ents[sk] = s; added.push(['property_has_sales_history', [prop, sk]]);
    bump(stats, 'sales_written');
    if (hasDeed) {
      const dd = { source_http_request: req, book: norm(r.book), page: norm(r.page) };
      if (f.deed_type[r.ins]) dd.deed_type = f.deed_type[r.ins]; else bump(stats, `deed_type_unmapped_${r.ins || 'blank'}`);
      const dk = `+deed_${i + 1}`;
      ents[dk] = dd; added.push(['sales_history_has_deed', [sk, dk]]);
      bump(stats, 'deeds_written');
    }
  });
  // new rows after the base's, per type, sales before deeds (rebuild_county.py's order)
  for (const t of ['property_has_sales_history', 'sales_history_has_deed']) for (const [tt, p] of added) if (tt === t) append(group, t, p);
}

// Certified rolls (fields.roll: delimiter, value record and field indices, land record and field)
export function parseRoll(lines, f) {
  let row = null; let land = 0;
  for (const line of lines) {
    if (line.startsWith(`${f.record}${f.delimiter}`)) row = line.split(f.delimiter);
    else if (f.land && line.startsWith(`${f.land.record}${f.delimiter}`)) {
      const x = line.split(f.delimiter);
      try { land += pyFloat(x[f.land.field] || 0); } catch { /* not a number: not counted */ }
    }
  }
  return { row, land };
}
function rollOverlay(group, caps, f, pid, stats) {
  const ents = group.entities;
  const prop = propertyKey(group);
  const baseTax = pairsOf(group.relationships.property_has_tax).slice();
  for (const cap of [...caps].sort((a, b) => a.source.tax_year - b.source.tax_year)) {
    const yr = cap.source.tax_year;
    const req = sourceRequest(cap.source.request.url, cap.source.request.method || 'GET');
    const { row, land } = parseRoll(cap.records, f);
    if (!row) { bump(stats, `tax_${yr}_parcel_not_in_roll`); continue; }
    let rec;
    try {
      rec = { source_http_request: req, tax_year: yr };
      for (const [k, i] of Object.entries(f.values)) { if (i >= row.length) throw new RangeError('list index out of range'); rec[k] = pyFloat(row[i]); }
      Object.assign(rec, { monthly_tax_amount: null, period_end_date: null, period_start_date: null });
    } catch { bump(stats, `tax_${yr}_row_unparseable`); continue; }
    const sameYear = baseTax.filter(([, to]) => ents[to] && ents[to].tax_year === yr);
    if (sameYear.length) {
      if (sameYear.length !== 1) throw new Error(`more than one base ${yr} tax row in ${pid}`);
      const [fr, to] = sameYear[0];
      const cand = { ...rec, property_land_amount: land };
      const carried = Object.entries(ents[to]).filter(([k, v]) => v !== null && !['source_http_request', 'request_identifier', 'tax_year'].includes(k));
      if (!carried.every(([k, v]) => k in cand && cand[k] === v)) { bump(stats, `tax_${yr}_base_row_kept_certified_differs_not_added`); continue; }
      rec.property_land_amount = land;
      const at = group.relationships.property_has_tax.findIndex(([x, y]) => x === fr && y === to);
      group.relationships.property_has_tax.splice(at, 1); delete ents[to];
      bump(stats, `tax_${yr}_base_row_superseded_by_identical_richer_certified_row`);
    }
    const tk = `+tax_${yr}`;
    ents[tk] = rec; append(group, 'property_has_tax', [prop, tk]);
    bump(stats, `tax_${yr}_certified_rows_written`);
  }
}

// Hillsborough HCPA allsales.dbf overlay (ported from hillsborough/transform/county_additions.py).
function hcpaSaleType(qu, rea) {
  if (rea === '2B') return 'ShortSale';
  if (rea === '2A') return 'ReoPostForeclosureSale';
  if (qu === 'Q') return 'TypicallyMotivated';
  return null;
}
function hcpaSalesOverlay(group, cap, f, pid, stats) {
  const req = f.request || sourceRequest(cap.source.request.url, cap.source.request.method || 'GET');
  const ents = group.entities;
  const prop = propertyKey(group);
  // Count existing published dated sales by (YYYY-MM, price) so already-published sales are skipped 1-for-1.
  const remaining = new Map();
  for (const [, to] of pairsOf(group.relationships.property_has_sales_history)) {
    const e = ents[to];
    if (!e || !e.ownership_transfer_date || e.purchase_price_amount == null) continue;
    const key = `${String(e.ownership_transfer_date).slice(0, 7)}|${Number(e.purchase_price_amount)}`;
    remaining.set(key, (remaining.get(key) || 0) + 1);
  }
  let idx = 0;
  for (const o of cap.records || []) {
    const d = String(o.S_DATE || '').trim();
    if (!/^\d{8}$/.test(d)) { bump(stats, 'hcpa_sales_unparseable_date'); continue; }
    const date = `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}`;
    const price = Number(o.S_AMT);
    if (!Number.isFinite(price)) { bump(stats, 'hcpa_sales_unparseable_price'); continue; }
    const key = `${date.slice(0, 7)}|${price}`;
    if ((remaining.get(key) || 0) > 0) {
      remaining.set(key, remaining.get(key) - 1);
      bump(stats, 'hcpa_sales_skipped_already_published');
      continue;
    }
    idx++;
    const docNum = str(o.DOC_NUM);
    const book = str(o.OR_BK);
    const page = str(o.OR_PG);
    const sale = { source_http_request: req, ownership_transfer_date: date, purchase_price_amount: price };
    const st = hcpaSaleType(str(o.QU), str(o.REA_CD));
    if (st) sale.sale_type = st;
    const sk = `+hcpa_sale_${idx}`;
    ents[sk] = sale;
    append(group, 'property_has_sales_history', [prop, sk]);
    bump(stats, 'hcpa_sales_written');
    const deed = { source_http_request: req };
    if (book) deed.book = book;
    if (page) deed.page = page;
    if (docNum) deed.instrument_number = docNum;
    const dt = f.deed_type && f.deed_type[str(o.S_TYPE)];
    if (dt) deed.deed_type = dt;
    if ('book' in deed || 'page' in deed || 'instrument_number' in deed || 'deed_type' in deed) {
      const dk = `+hcpa_deed_${idx}`;
      ents[dk] = deed;
      append(group, 'sales_history_has_deed', [sk, dk]);
      bump(stats, 'hcpa_deeds_written');
    }
  }
}

// Hillsborough HCPA exemptions ArcGIS layer overlay (ported from hillsborough/transform/county_additions.py).
function hcpaExemptionsOverlay(group, cap, f, pid, stats) {
  const rows = cap.records || [];
  if (!rows.length) return;
  const ents = group.entities;
  const taxYear = f.tax_year || 2026;
  const taxPair = pairsOf(group.relationships.property_has_tax).find(([, to]) => ents[to] && ents[to].tax_year === taxYear);
  if (!taxPair) { bump(stats, 'hcpa_exemptions_no_matching_tax_year'); return; }
  const taxKey = taxPair[1];
  const firstReq = rowRequest(rows[0]);
  const jurKey = '+hcpa_tax_jurisdiction';
  ents[jurKey] = {
    source_http_request: firstReq,
    jurisdiction_name: f.jurisdiction_name || 'Hillsborough County',
    jurisdiction_type: f.jurisdiction_type || 'County',
  };
  append(group, 'tax_has_tax_jurisdiction', [taxKey, jurKey]);
  rows.forEach((r, i) => {
    const a = r.attributes || r;
    const req = rowRequest(r);
    const code = str(a.EX_CODE);
    const ex = { source_http_request: req, tax_year: taxYear };
    const et = f.exemption_type && code ? f.exemption_type[code] : null;
    if (et) ex.exemption_type = et;
    else bump(stats, 'hcpa_exemption_type_null');
    if (a.EX_VALUE != null) ex.exemption_value = Number(a.EX_VALUE);
    const ek = `+hcpa_exemption_${i + 1}`;
    ents[ek] = ex;
    append(group, 'tax_jurisdiction_has_tax_exemption', [jurKey, ek]);
    bump(stats, 'hcpa_exemptions_written');
  });
}

// Split the Seed's unnormalized site address into a new structured address entity (lexicon normalized_address) linked
// from property_has_address, keeping the Seed's address entity untouched so the property CID never changes.
// Since lexicon #238 the County group requires property_has_address. Its property_to_normalized_address rule needs a
// street name on every address, a street number unless the property is a LandParcel, and a unit for condo-like
// properties. A LandParcel whose situs has a street but no house number gets its address with street_number null
// (decision of 18 Dec: publish, option A): the street is split by the same shared rules, with a placeholder number put
// before it and then dropped, so no part of the placeholder reaches the record. Any other address the rules cannot
// repair leaves no property_has_address link, so that group does not validate; no value is invented.
/**
 * Whether a street (situs text after the `0` placeholder) starts with a house number rather than a street name. A
 * numbered street name (1ST, 2ND, 3RD, 5TH, 11TH, 42ND: an ordinal whose suffix matches its number) is a street name,
 * so `0 5TH ST` gets its no-number address; any other leading digit (`123 MAIN ST`, `5 ST`) is never taken as a street.
 */
export function startsWithHouseNumber(street) {
  const first = street.trim().split(/\s+/)[0].toUpperCase(); // `0 5th St` as `0 5TH ST`
  if (!/^\d/.test(first)) return false;
  const m = /^([1-9]\d*)(ST|ND|RD|TH)$/.exec(first);
  if (!m) return true;
  const n = Number(m[1]);
  const want = n % 100 >= 11 && n % 100 <= 13 ? 'TH' : ({ 1: 'ST', 2: 'ND', 3: 'RD' })[n % 10] || 'TH';
  return m[2] !== want;
}

/**
 * Clark: the parcel's situs from the county's own pages, for a parcel whose published group has no site address: the
 * Assessor extract's situs fields (strno, strfrac, strdir, strname, strtype, strunit), else the one active address
 * point (houseNumberStart, streetDirection, streetName, streetSuffix, unitStart). A house number 0 or blank is left
 * out (the no-number rule then applies). {unnormalized_address, city_name, state_code, source_http_request} or null.
 */
export function countySitus(pages) {
  if (!pages) return null;
  const line = (parts) => parts.map((v) => str(v)).filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
  const no = (v) => { const t = str(v); return t && !/^0+$/.test(t) ? t : null; };
  const points = (pages.points || []).filter((p) => str(p.attributes.streetName) && (str(p.attributes.addressStatus) || 'A') === 'A');
  const pointCity = (() => { const c = [...new Set(points.map((p) => (str(p.attributes.city) || '').toUpperCase()).filter(Boolean))]; return c.length === 1 ? c[0] : null; })();
  const x = pages.extract ? pages.extract.attributes : null;
  if (x && str(x.strname)) {
    const unit = situsUnit(x.strunit);
    const text = line([no(x.strno), x.strfrac, x.strdir, x.strname, x.strtype, unit ? `UNIT ${unit}` : null]);
    return { unnormalized_address: text, city_name: pointCity, state_code: 'NV', source_http_request: pages.extract.request };
  }
  const pointLine = (a) => { const unit = situsUnit(a.unitStart); return line([no(a.houseNumberStart), a.streetDirection, a.streetName, a.streetSuffix, unit ? `UNIT ${unit}` : null]); };
  const keys = [...new Set(points.map((p) => pointLine(p.attributes)))];
  if (keys.length !== 1) return null; // no address point, or several situs (units included): none is the parcel's
  return { unnormalized_address: keys[0], city_name: pointCity, state_code: 'NV', source_http_request: points[0].request };
}

function repairSiteAddress(group, stats) {
  const seedKey = group.seed.address;
  let seedAddr = group.entities[seedKey];
  if (!seedAddr || seedAddr.street_name) return;
  const cur = group.relationships.property_has_address;
  const curPairs = pairsOf(cur);
  if (!curPairs.length || !curPairs.some(([, to]) => to === seedKey)) return;
  if (!seedAddr.unnormalized_address && group.countySitus) { // Clark: the county's own situs for a parcel Atlas published without one
    // the situs text and its request; the Seed's other fields (ZIP, county, municipality, route) are kept as they are
    const situs = group.countySitus;
    seedAddr = { ...seedAddr, unnormalized_address: situs.unnormalized_address, source_http_request: situs.source_http_request,
      city_name: situs.city_name || seedAddr.city_name || null, state_code: situs.state_code || seedAddr.state_code || null };
    bump(stats, 'site_address_from_county_situs');
  }
  if (!seedAddr.unnormalized_address) { // no site address at all: do not link an address that cannot validate
    delete group.relationships.property_has_address;
    bump(stats, 'address_repair_reason_NO_SITE_ADDRESS');
    return;
  }
  const propKey = curPairs[0][0];
  const prop = group.entities[propKey];
  const parseSite = (a) => {
    let parsed = parseAddress(a.unnormalized_address, { city: a.city_name, state: a.state_code });
    let noNumber = false;
    if (parsed.status !== 'parsed' && parsed.reason === 'NO_HOUSE_NUMBER' && prop?.property_type === 'LandParcel') {
      const street = a.unnormalized_address.replace(/^0+\s+/, '');
      const again = startsWithHouseNumber(street) ? null : parseAddress(`1 ${street}`, { city: a.city_name, state: a.state_code });
      if (again && again.status === 'parsed') { parsed = again; noNumber = true; }
    }
    return { parsed, noNumber };
  };
  let { parsed, noNumber } = parseSite(seedAddr);
  // Clark: a Seed text the shared rules cannot repair (Atlas published a placeholder such as `0, NORTH LAS VEGAS, NV`,
  // no street) while the county's own pages give the parcel's situs: use that situs, as for a Seed with no text.
  const situs = group.countySitus;
  if (parsed.status !== 'parsed' && situs && situs.unnormalized_address && situs.unnormalized_address !== seedAddr.unnormalized_address) {
    const alt = { ...seedAddr, unnormalized_address: situs.unnormalized_address, source_http_request: situs.source_http_request,
      city_name: situs.city_name || seedAddr.city_name || null, state_code: situs.state_code || seedAddr.state_code || null };
    const again = parseSite(alt);
    if (again.parsed.status === 'parsed') {
      seedAddr = alt; ({ parsed, noNumber } = again);
      bump(stats, 'site_address_from_county_situs_seed_unrepaired');
    }
  }
  if (parsed.status !== 'parsed') {
    delete group.relationships.property_has_address;
    bump(stats, `address_repair_reason_${parsed.reason}`);
    return;
  }
  // Clark: the county's situs unit for this house number and street: the address points' one unit, else the extract's
  let unitFrom = null;
  if (!parsed.fields.unit_identifier && group.situsUnits) {
    const pick = (list) => {
      const here = list.filter((u) => sameStreet(parsed.fields, u) && u.unit);
      const units = [...new Set(here.map((u) => u.unit))];
      return units.length === 1 ? here[0] : units.length > 1 ? 'several' : null;
    };
    const chosen = [pick(group.situsUnits.points), pick(group.situsUnits.extract)].find((c) => c) || null;
    if (chosen === 'several') bump(stats, 'situs_units_several');
    else if (chosen) { parsed = { ...parsed, fields: { ...parsed.fields, unit_identifier: chosen.unit } }; unitFrom = chosen; }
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
  if (noNumber) f.street_number = null;
  const siteKey = '+site_address';
  // normalized_address has no township, range, section or block (they moved to location)
  group.entities[siteKey] = {
    source_http_request: seedAddr.source_http_request,
    ...(unitFrom && unitFrom.request ? { extra_source_http_requests: [unitFrom.request] } : {}),
    ...f,
    ...(seedAddr.county_name ? { county_name: seedAddr.county_name } : {}),
    ...(seedAddr.municipality_name ? { municipality_name: seedAddr.municipality_name } : {}),
    country_code: seedAddr.country_code || 'US',
    route_number: seedAddr.route_number ?? null,
  };
  group.relationships.property_has_address = [propKey, siteKey];
  bump(stats, noNumber ? 'address_repaired_land_parcel_no_street_number' : 'address_repaired');
  if (unitFrom) bump(stats, 'address_unit_from_county_situs');
}

// Clark: the Condominium estate of a condo (clarkOverlay), written when the site address carries its unit or there is
// no site address; a condo address without a unit keeps its address and goes without the estate.
function applyCondo(group, stats) {
  if (!group.condo) return;
  const propKey = propertyKey(group);
  const [, addr] = pairsOf(group.relationships.property_has_address)[0] || [];
  if (addr && !(group.entities[addr] && group.entities[addr].unit_identifier)) { bump(stats, 'condo_estate_held_no_unit'); return; }
  group.entities[propKey] = addRequest({ ...group.entities[propKey], ownership_estate_type: 'Condominium' }, group.condo.request);
  bump(stats, addr ? 'estate_condominium' : 'estate_condominium_no_address');
}

// lexicon #238: the property's location (township, range, section, block; lot and coordinates when known), required
// by the County group. Taken from the Seed's address, where the base steps put them (null when the source gives none),
// citing the Seed address's request. Then the Seed's address, no class of the County group since #238, is unlinked.
const LOCATION_FIELDS = ['township', 'range', 'section', 'block', 'lot', 'latitude', 'longitude'];
function addLocation(group, stats) {
  const seedKey = group.seed.address;
  const seedAddr = group.entities[seedKey] || {};
  const propKey = propertyKey(group);
  const loc = { ...(seedAddr.source_http_request ? { source_http_request: seedAddr.source_http_request } : {}),
    township: null, range: null, section: null, block: null };
  for (const k of LOCATION_FIELDS) if (seedAddr[k] != null) loc[k] = seedAddr[k];
  // Clark: the roll row's township, range, section, block and lot when the Seed's address carries none, citing the roll
  if (group.rollLocation && LOCATION_FIELDS.every((k) => seedAddr[k] == null)) {
    const { fields, request } = group.rollLocation;
    for (const [k, v] of Object.entries(fields)) if (v != null) loc[k] = v;
    if (request) loc.source_http_request = request;
    bump(stats, 'location_from_roll');
  }
  group.entities['+location'] = loc;
  group.relationships.property_has_location = [propKey, '+location'];
  for (const [t, v] of Object.entries(group.relationships)) {
    const pairs = pairsOf(v);
    const kept = pairs.filter(([fr, to]) => fr !== seedKey && to !== seedKey);
    if (kept.length === pairs.length) continue;
    bump(stats, `seed_address_unlinked_${t}`);
    if (!kept.length) delete group.relationships[t];
    else group.relationships[t] = isList(v) ? kept : kept[0];
  }
}

// ============================ Clark source pages (gis, accela, assessor) ============================
// The parcel's captured source pages, read when the input lists them (all JSON):
//   gis       captures/gis.html       the parcel's AssessorMapv2 polygon feature ({feature, source_url})
//   accela    captures/accela.html    its AccelaPoints roll rows ([{attributes, source_url}])
//   xapo      captures/xapo.html      its address points, Accela/ACCELA_XAPO_POINTS/MapServer/0 ([{attributes, request}])
//   assessor  captures/assessor.html  its Assessor extract row, GISMO/Address/MapServer/2 (layer AOEXT_V), the layer
//                                     Atlas took Clark's sales and owners from ([{attributes, source_url}])
// (a row carries its page's request as `request`, lexicon-shaped, or as `source_url`; add_pages.py writes them)
// They fill what the published group lacks, from the county's own fields only (clark/bulk-atlas/README.md):
//   - situs unit: the address point's `unitStart`, else the extract's `strunit` (`UT 2138` -> 2138), for the situs
//     house number and street name, when the situs has no unit (one unit only: a parcel with several units at that
//     street address gets none). (The legal description's `UNIT n` is not the postal unit: the
//     Assessor's location for `OWENS CONDO UNIT 4 ... UNIT 5 BLDG 170` is `1441 LINNBAKER LN UT 202`.)
//   - ownership_estate_type Condominium for a condominium: extract STATELANDUSE ending `.C` ("Condo Ownership"),
//     polygon Label_Class 707 (Residential Condo Unit Parcel) or 805 (Commercial Condo Unit), or a published
//     property_type Condominium (Atlas took it from Label_Class 707). The live address rule needs a unit for a condo:
//     the estate is written when the site address has its unit (or there is no site address); a condo whose unit is
//     in no capture keeps its address without the estate (counted: condo_estate_held_no_unit).
//   - tax: one row per fiscal year of the extract (FISCALYEAR, and LYFISCALYEAR for the year before), replacing the
//     published row (the roll's values, no year). Land LANDVAL, building IMPVAL + CEVAL (common element share; the
//     Assessor's page shows the two as Improvements), assessed TOTVAL, exemption EXMPTVAL, taxable TOTVAL - EXMPTVAL
//     (the lexicon's definition), period 1 July to 30 June of the fiscal year. The values are the Assessor's
//     assessed values (35% of Nevada taxable value; checked on the Assessor's page).
//   - owners, when the published group has none: `owner` and `owner2` (co-owners `SMITH JOHN & MARY` are both
//     people), on the sale whose deed is the current owner's document (DOCNO), else on a new transfer dated DOCDATE
//     with that deed (and SALEPRICE when SALEDATE is DOCDATE's month).
//   - property_structure_built_year from CONSTYR; lot from LANDACRES, else the roll's parcelArea, when the published
//     group has none; location township, range, section, lot and block from the roll; subdivision from the roll.
// Not read: the roll's owner and mailing fields lag the recorded owners by years; the extract's mailing lines
// (MAIL_ADDRESS1..3) carry no city, state or ZIP on many rows; zoning is `CITY` on every roll row.
export const CONDO_LABEL_CLASSES = new Set([707, 805]);
export const PAGE_NAMES = new Set(['gis', 'accela', 'xapo', 'assessor']);
function parsePage(text) { try { return JSON.parse(text); } catch { return null; } }
function pageRows(doc, field, pid, name) {
  const rows = Array.isArray(doc) ? doc.filter((r) => r && r.attributes) : [];
  for (const r of rows) if (r.attributes[field] != null && String(r.attributes[field]).trim() !== pid) throw new Error(`capture ${name} is for ${r.attributes[field]}, not ${pid}`);
  return rows;
}
const requestOfRow = (row) => (row.request && row.request.url ? row.request : row.source_url ? sourceRequest(row.source_url) : null);
const withRequest = (row) => (row ? { attributes: row.attributes, request: requestOfRow(row) } : null);
export function clarkPages(raw, pid, stats = {}) {
  const doc = {};
  for (const n of ['gis', 'accela', 'xapo', 'assessor']) {
    if (raw[n] == null) continue;
    doc[n] = parsePage(raw[n]);
    if (!doc[n]) bump(stats, `page_unreadable_${n}`);
  }
  const feature = doc.gis && doc.gis.feature && doc.gis.feature.properties ? doc.gis.feature : null;
  if (feature && feature.properties.APN != null && String(feature.properties.APN) !== pid) throw new Error(`capture gis is for ${feature.properties.APN}, not ${pid}`);
  const rows = pageRows(doc.accela, 'parcelNumber', pid, 'accela');
  // the roll row of the parcel: primaryParcelFlag Y and isPrimary Y (several rows are several owner rows)
  const roll = rows.find((r) => r.attributes.primaryParcelFlag === 'Y' && r.attributes.isPrimary === 'Y')
    || rows.find((r) => r.attributes.primaryParcelFlag === 'Y') || rows[0] || null;
  const ext = pageRows(doc.assessor, 'APN', pid, 'assessor');
  const points = pageRows(doc.xapo, 'parcel', pid, 'xapo').map(withRequest);
  if (ext.length > 1) bump(stats, 'assessor_rows_several');
  return {
    gis: feature ? { properties: feature.properties, request: doc.gis.source_url ? sourceRequest(doc.gis.source_url) : null } : null,
    roll: withRequest(roll),
    extract: withRequest(ext[0] || null),
    points,
  };
}

/** The extract's situs unit: `UT 2138` -> 2138, `103` -> 103, `# 4` -> 4; null when blank. */
export function situsUnit(v) {
  const t = str(v);
  if (!t) return null;
  const u = t.toUpperCase().replace(/^(UT|UNIT|APT|STE|SUITE|SPC|SPACE|#)\s*/, '').replace(/^#\s*/, '').trim();
  return /^[A-Z0-9]+(?:[- ][A-Z0-9]+)*$/.test(u) ? u : null;
}
const up = (v) => (str(v) || '').toUpperCase();
// same house number, street name, pre-direction and suffix (`100 S MAIN ST` is not `100 N MAIN ST`)
const sameStreet = (f, x) => x && f.street_number != null && String(num(x.strno)) === String(f.street_number)
  && up(x.strname) === up(f.street_name) && up(x.strdir) === up(f.street_pre_directional_text) && up(x.strtype) === up(f.street_suffix_type);
const yearOk = (v, ahead = 1) => { const n = num(v); return n != null && Number.isInteger(n) && n >= 1700 && n <= new Date().getUTCFullYear() + ahead ? n : null; };
const isoDate = (v) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(str(v) || ''); return m ? parseDate(`${Number(m[2])}/${Number(m[3])}/${m[1]}`, 'M/D/YYYY') : null; };
const acresOf = (v) => { const n = pos(v); return n == null ? null : Math.round(n * 1e4) / 1e4; };
const addRequest = (e, req) => {
  if (!req || !e) return e;
  const have = [e.source_http_request, ...(e.extra_source_http_requests || [])].filter(Boolean).map(requestKey);
  return have.includes(requestKey(req)) ? e : { ...e, extra_source_http_requests: [...(e.extra_source_http_requests || []), req] };
};
const TRUSTEE = /\s+(TRS|TR|TRE|TTEE|TTEES)$/;
function ownerLine(up) {
  if (TRUSTEE.test(up)) { const o = owner(up.replace(TRUSTEE, '')); if (o && o.kind === 'person') return o; }
  return owner(up);
}
/**
 * The owners on one owner line of the extract: a person (a trustee line `LAKE NORA ELIZABETH TRS` is the person) or a
 * company; co-owners `SCHROEDL ANTHONY B & NANCY` are both people, the second with the first's last name (the roll
 * writes a shared last name once), `WILLIAMS ALAN & BARRERA ARIANE M` two people. A line naming an organization is
 * one company.
 */
export function clarkOwners(line) {
  const t = str(line);
  if (!t || isMask(t)) return [];
  const up = t.toUpperCase();
  const first = ownerLine(up);
  if (!first || first.kind === 'company' || !up.includes('&')) return first ? [first] : [];
  const parts = up.split('&').map((x) => x.trim()).filter(Boolean);
  const head = ownerLine(parts[0]);
  if (!head || head.kind !== 'person') return [first];
  const out = [head];
  for (const part of parts.slice(1)) {
    const toks = part.split(/\s+/);
    // given name (and middle) only: the shared last name; otherwise the part is a full LAST FIRST name
    let o;
    if (toks.length <= 2 && !ORG.test(part)) {
      // the given names parsed after a neutral stand-in surname, then the first owner's whole parsed last name (`DE LA CRUZ`)
      o = ownerLine(`SURNAME ${part}`);
      if (o && o.kind === 'person') o = { ...o, last_name: head.last_name };
    } else o = ownerLine(part);
    if (o && o.kind === 'person') out.push(o);
  }
  return out;
}
/** The first owner of a line (kept for callers that want one). */
export function clarkOwner(line) { return clarkOwners(line)[0] || null; }
function lotFrom(acres, request) {
  const sqft = Math.round(acres * 43560);
  return { ...(request ? { source_http_request: request } : {}), ...nulls(LOT_NULLS), lot_area_sqft: sqft >= 1 ? sqft : null, lot_size_acre: acres,
    lot_type: acres > 0.25 ? 'GreaterThanOneQuarterAcre' : 'LessThanOrEqualToOneQuarterAcre' };
}
function taxRow(x, year, [land, imp, ce, tot, ex], request) {
  const y = yearOk(year, 2); // the roll for the next fiscal year is out by December (FISCALYEAR 2028 = July 2027 to June 2028)
  const v = (k) => num(x[k]);
  if (y == null || v(tot) == null) return null;
  const building = v(imp) != null || v(ce) != null ? (v(imp) || 0) + (v(ce) || 0) : null;
  return { ...(request ? { source_http_request: request } : {}), tax_year: y,
    property_land_amount: v(land), property_building_amount: building, property_assessed_value_amount: v(tot),
    ...(v(ex) != null ? { property_exemption_amount: v(ex), property_taxable_value_amount: v(tot) - v(ex) } : {}),
    period_start_date: `${y - 1}-07-01`, period_end_date: `${y}-06-30`, monthly_tax_amount: null };
}

function clarkOverlay(group, pages, stats) {
  const propKey = propertyKey(group);
  const label = pages.gis ? num(pages.gis.properties.Label_Class) : null;
  const a = pages.roll ? pages.roll.attributes : null;
  const x = pages.extract ? pages.extract.attributes : null;
  const xreq = pages.extract && pages.extract.request;
  const setProp = (fields, req, key) => {
    const p = group.entities[propKey];
    const add = Object.fromEntries(Object.entries(fields).filter(([k, v]) => v != null && p[k] == null));
    if (!Object.keys(add).length) return;
    group.entities[propKey] = addRequest({ ...p, ...add }, req);
    bump(stats, key);
  };
  const prop = group.entities[propKey];
  // condominium: written by the site address step once the unit is known
  const condo = (x && /\.C$/.test(str(x.STATELANDUSE) || '')) || CONDO_LABEL_CLASSES.has(label) || prop.property_type === 'Condominium';
  if (condo && prop.ownership_estate_type == null) group.condo = { request: x && /\.C$/.test(str(x.STATELANDUSE) || '') ? xreq : label != null && CONDO_LABEL_CLASSES.has(label) ? pages.gis.request : null };
  // situs units: the address points, then the extract (each {unit, strno, strname, request})
  group.situsUnits = {
    // active address points only, as for the county situs
    points: (pages.points || []).filter((p) => (str(p.attributes.addressStatus) || 'A') === 'A')
      .map((p) => ({ unit: situsUnit(p.attributes.unitStart), strno: p.attributes.houseNumberStart, strdir: p.attributes.streetDirection, strname: p.attributes.streetName, strtype: p.attributes.streetSuffix, request: p.request })),
    extract: x ? [{ unit: situsUnit(x.strunit), strno: x.strno, strdir: x.strdir, strname: x.strname, strtype: x.strtype, request: xreq }] : [],
  };
  // subdivision, year built
  if (a) setProp({ subdivision: str(a.subdivision) }, pages.roll.request, 'property_subdivision');
  else if (x) setProp({ subdivision: str(x.subname) }, xreq, 'property_subdivision');
  if (x) setProp({ property_structure_built_year: yearOk(x.CONSTYR) }, xreq, 'property_built_year');
  // lot
  if (!pairsOf(group.relationships.property_has_lot).length) {
    const xa = x ? acresOf(x.LANDACRES) : null; const ra = a ? acresOf(a.parcelArea) : null;
    if (xa != null || ra != null) {
      group.entities['+page_lot'] = xa != null ? lotFrom(xa, xreq) : lotFrom(ra, pages.roll.request);
      group.relationships.property_has_lot = [propKey, '+page_lot'];
      bump(stats, xa != null ? 'lot_from_extract_acres' : 'lot_from_roll_acres');
    }
  }
  // location fields, used by addLocation when the Seed's address has none
  if (a) {
    const loc = { township: str(a.township), range: str(a.range), section: str(a.section_), block: str(a.block), lot: str(a.lot) };
    if (Object.values(loc).some((v) => v != null)) group.rollLocation = { fields: loc, request: pages.roll.request };
  }
  if (!x) return;
  // tax: one row per fiscal year, replacing the published row (roll values, no year)
  const rows = [taxRow(x, x.FISCALYEAR, ['LANDVAL', 'IMPVAL', 'CEVAL', 'TOTVAL', 'EXMPTVAL'], xreq),
    taxRow(x, x.LYFISCALYEAR, ['LYLANDVAL', 'LYIMPVAL', 'LYCEVAL', 'LYTOTVAL', 'LYEXMPTVAL'], xreq)].filter(Boolean)
    .filter((r, i, all) => all.findIndex((o) => o.tax_year === r.tax_year) === i);
  if (rows.length) {
    for (const [, to] of pairsOf(group.relationships.property_has_tax)) { delete group.entities[to]; bump(stats, 'tax_published_row_replaced'); }
    group.relationships.property_has_tax = rows.map((r, i) => { group.entities[`+tax_${i + 1}`] = r; return [propKey, `+tax_${i + 1}`]; });
    bump(stats, `tax_rows_${rows.length}`);
  }
  // owners, when the published group has none
  const hasOwner = ['sales_history_has_person', 'sales_history_has_company'].some((t) => pairsOf(group.relationships[t]).length);
  const owners = [x.owner, x.owner2].flatMap(clarkOwners)
    .filter((o, i, all) => all.findIndex((p) => JSON.stringify(p) === JSON.stringify(o)) === i);
  if (hasOwner || !owners.length) return;
  const docno = str(x.DOCNO);
  const deedOf = (s) => pairsOf(group.relationships.sales_history_has_deed).filter(([fr]) => fr === s).map(([, to]) => group.entities[to]);
  let sale = docno ? pairsOf(group.relationships.property_has_sales_history).map(([, s]) => s)
    .find((s) => deedOf(s).some((d) => d && d.instrument_number === docno)) : null;
  if (!sale) {
    const date = isoDate(x.DOCDATE);
    const priced = date && /^\d{6}$/.test(str(x.SALEDATE) || '') && str(x.SALEDATE) === date.slice(0, 7).replace('-', '') ? pos(x.SALEPRICE) : null;
    sale = '+owner_sale';
    group.entities[sale] = { ...(xreq ? { source_http_request: xreq } : {}), ownership_transfer_date: date, ...(priced != null ? { purchase_price_amount: priced } : {}) };
    group.relationships.property_has_sales_history = [...pairsOf(group.relationships.property_has_sales_history), [propKey, sale]];
    if (docno) {
      group.entities['+owner_deed'] = { ...(xreq ? { source_http_request: xreq } : {}), instrument_number: docno };
      group.relationships.sales_history_has_deed = [...pairsOf(group.relationships.sales_history_has_deed), [sale, '+owner_deed']];
    }
    bump(stats, 'owner_transfer_added');
  } else bump(stats, 'owner_on_published_sale');
  owners.forEach((o, i) => {
    const k = `+owner_${i + 1}`;
    group.entities[k] = o.kind === 'company'
      ? { ...(xreq ? { source_http_request: xreq } : {}), name: o.name, sunbiz_document_number: null }
      : { ...(xreq ? { source_http_request: xreq } : {}), first_name: o.first_name, last_name: o.last_name, middle_name: o.middle_name, prefix_name: null,
        suffix_name: o.suffix_name, birth_date: null, us_citizenship_status: null, veteran_status: null };
    const t = `sales_history_has_${o.kind}`;
    group.relationships[t] = [...pairsOf(group.relationships[t]), [sale, k]];
  });
  bump(stats, 'owners_from_extract', owners.length);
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
    const { source_http_request: req, extra_source_http_requests: more, request_identifier, ...fields } = obj;
    out.push({ name, obj: fields });
    if (req) link(name, req);
    for (const r of more || []) link(name, r);
  }
  return { entities: [...out, ...reqs], relationships: rels };
}

// ===================================== driver =====================================
// County-wide settings a base step can measure during the split (every record of the anchor, first row per parcel)
export const MEASURES = {
  'fl-statewide-parcels': {
    start: () => ({ comma: 0, plain: 0, given_first: 0, given_second: 0 }),
    add: (ev, record) => styleEvidence(record.attributes && record.attributes.OWN_NAME, ev),
    apply: (settings, ev) => (settings.owner_name_style === 'measure' ? { ...settings, owner_name_style: nameStyle(ev), owner_name_style_evidence: ev } : settings),
  },
};
export const SEED_STEPS = { 'fl-statewide-parcels': statewideSeed, 'atlas-county-group': atlasSeed };
const BASE_STEPS = { 'fl-statewide-parcels': statewideBase, 'atlas-county-group': atlasBase };
const OVERLAY_STEPS = {
  'appraiser-sales': (group, recipe, caps, step, pid, stats) => salesOverlay(group, caps[step.source], recipe.sources[step.source].fields.sale, pid, stats),
  'certified-roll': (group, recipe, caps, step, pid, stats) => {
    const fields = recipe.sources[step.sources[0]].fields.roll;
    rollOverlay(group, step.sources.map((s) => caps[s]), fields, pid, stats);
  },
  'hcpa-sales': (group, recipe, caps, step, pid, stats) => hcpaSalesOverlay(group, caps[step.source], recipe.sources[step.source].fields.hcpa_sale, pid, stats),
  'hcpa-exemptions': (group, recipe, caps, step, pid, stats) => hcpaExemptionsOverlay(group, caps[step.source], recipe.sources[step.source].fields.hcpa_exemptions, pid, stats),
};

// The County group for one parcel: entities [{name, obj}] (not the Seed's address and parcel) and relationships
// [{type, name, from, to}] in County root order, then the source_http_request entities and their links (seedLink:
// {names, request}, the Seed's entities and the input's source_http_request.json).
export function buildGroup(recipe, caps, pid, stats = {}, seedLink = null, pages = null) {
  const h = recipe.handler;
  const baseStep = BASE_STEPS[h.base.step];
  if (!baseStep) throw new Error(`unknown base step ${h.base.step}`);
  let baseRecords = caps[h.base.source]?.records || [];
  if (!baseRecords.length && h.base.fallback_source && caps[h.base.fallback_source]?.records?.length) {
    baseRecords = caps[h.base.fallback_source].records;
    bump(stats, 'base_fallback_used');
  }
  const group = baseStep(baseRecords, pid, h.base);
  const cls0 = classes(group);
  const ek = Object.keys(group.entities);
  if (ek.length !== Object.keys(cls0).length || ek.some((c) => !(c in cls0))) throw new Error(`entity without relationship in ${pid}`);
  for (const step of h.overlays || []) {
    const run = OVERLAY_STEPS[step.step];
    if (!run) throw new Error(`unknown overlay step ${step.step}`);
    run(group, recipe, caps, step, pid, stats);
  }
  // any of the parcel's pages (polygon, roll, Assessor extract, address points) fills what the published group lacks
  if (pages && (pages.gis || pages.roll || pages.extract || (pages.points && pages.points.length))) clarkOverlay(group, pages, stats);
  if (pages) group.countySitus = countySitus(pages);
  if (h.repair_address !== false) { repairSiteAddress(group, stats); applyCondo(group, stats); }
  addLocation(group, stats);
  const cls = { ...cls0, ...classes(group) };
  const name = {}; const counters = {};
  const entities = [];
  for (const [k, e] of Object.entries(group.entities)) {
    if (k === group.seed.parcel) { name[k] = 'parcel'; continue; }
    if (k === group.seed.address) { name[k] = 'address'; continue; }
    if (k === '+site_address') { name[k] = 'address_1'; entities.push({ name: 'address_1', obj: e }); continue; }
    if (k === '+location') { name[k] = 'location'; entities.push({ name: 'location', obj: e }); continue; }
    if (k === '+page_lot') { name[k] = 'lot'; entities.push({ name: 'lot', obj: e }); continue; }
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
  return { ...linkRequests(entities, relationships, seedLink), stats };
}

export async function handler(ctx) {
  if (!ctx.input.parcel || !ctx.input.parcel.parcel_identifier) throw new Error('input has no parcel.json with a parcel_identifier');
  const pid = ctx.input.parcel && ctx.input.parcel.parcel_identifier;
  const listed = ((ctx.input.captures && ctx.input.captures.captures) || []).map((c) => c.name);
  // captures.json may carry the recipe and the JSON sources inline (`inline`: {name: value}). They are read here but
  // are not captures, so `--embed-captures` publishes only the listed pages; listed captures are then left unparsed.
  const inline = (ctx.input.captures && ctx.input.captures.inline) || null;
  const caps = {};
  const raw = {};
  if (inline) Object.assign(caps, inline);
  // Clark's source pages (gis, accela, assessor) are read as text, in both forms; other listed captures of an inline
  // input are not read (--embed-captures publishes every listed capture as a source document)
  for (const n of listed) {
    if (PAGE_NAMES.has(n)) raw[n] = await ctx.readCapture(n);
    else if (!inline) caps[n] = JSON.parse(await ctx.readCapture(n));
  }
  const recipe = caps.recipe;
  if (!recipe) throw new Error('captures.json lists no recipe');
  for (const [n, c] of Object.entries(caps)) if (n !== 'recipe' && c.parcel_identifier !== pid) throw new Error(`capture ${n} is for ${c.parcel_identifier}, not ${pid}`);
  // The Seed's parcel is linked to its request. The Seed's address (unnormalized_address) is no class of the County
  // group since lexicon #238: it stays in the Seed only.
  const seedLink = { names: ['parcel'], request: ctx.input.source_http_request || null };
  const stats0 = {};
  const pages = Object.keys(raw).length ? clarkPages(raw, pid, stats0) : null;
  const { entities, relationships, stats } = buildGroup(recipe, caps, pid, stats0, seedLink, pages);
  // `elephant-cli transform` stages no Seed: the handler writes the parcel entity the group links (the input's parcel.json,
  // unchanged), so every parcel_identifier in the group is the input's.
  await ctx.writeJson('parcel', ctx.input.parcel);
  for (const e of entities) await ctx.writeJson(e.name, e.obj);
  for (const r of relationships) await ctx.writeRelationship(r);
  if (ctx.logger && ctx.logger.info) ctx.logger.info(JSON.stringify({ parcel: pid, stats }));
}
