// Harris County, TX (harris-tx): per-parcel County handler for `elephant-cli package` (Transform's elephant engine),
// built from the raw Harris Central Appraisal District (HCAD) files archived in Oracle prepare:
//   s3://elephant-oracle-prepare/prepare/tx/harris/hcad-real-acct-owner/bulk/<captureId>/
//     real_acct.txt.gz                  real_acct.txt of Real_acct_owner.zip: one row per real property account
//     hcad-permits.txt.gz               permits.txt of Real_acct_owner.zip: permits and HCAD field checks per account
//     parcel_tieback.txt.gz             parcel_tieback.txt of Real_acct_owner.zip: account-to-account ties
//     desc_r_12_real_jurisdictions.txt  HCAD's jurisdiction code table (the codes in real_acct `jurs`)
//     owners.txt.gz                     owners.txt of Real_acct_owner.zip: owner lines per account (since capture 9703b77b...)
//     deeds.txt.gz                      deeds.txt of Real_acct_owner.zip: recorded transfers per account (same)
// harris/bulk/split.mjs writes one input zip per account: the Seed (parcel.json, address.json, built by seedFiles
// below, so the split and the handler always agree), captures.json and captures/hcad-real-acct-owner.json holding
// that account's verbatim rows of every file above. No network, no filesystem: the sandbox gives the handler its
// input and the write calls only.
//
// Rules ported from harris/transform/harris-tx/transform.mjs (the converter of the County group published on
// Atlas, PRs 161 and 189; branch harris-oracle-code) and harris/transform/harris-tx-permits/transform.mjs (Permits
// v1, Atlas 165): Seed, property, lot and tax exactly as published; permits as property_improvement with the v1
// rules. Added from the same files: the 2025 values (prior_* columns) as a second tax row, and the account's taxing
// jurisdictions (jurs + desc_r_12) as tax_jurisdiction linked from the 2026 tax row. Owners (owners.txt) as person /
// company and transfers (deeds.txt) as dated sales_history + deed, with the published converter's rules (harris-tx
// transform.mjs harrisOwner / readOwners / readDeeds, and fl-statewide owner / isMask).
// Parcel shapes: a second, optional capture hcad-parcels (s3://elephant-oracle-prepare/prepare/tx/harris/hcad-parcels/
// bulk/<captureId>/, HCAD GIS Parcels.zip, prepared to WGS84 by prepare_parcels.py) gives each account's GIS features;
// each outer ring is one geometry linked from the Seed's parcel (parcel_has_geometry), as the group published before
// 9 Dec had them (harris/transform/harris-tx/transform.mjs).
// Then the Seed's unnormalized site address is split by the synced _shared/address-repair rules into a structured
// normalized_address address_1 linked from property_has_address (the Seed itself is never rewritten), and the
// property gets its location (property_has_location), both required by the County group since lexicon #238.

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

export const SOURCE = 'hcad-real-acct-owner';
export const PARCELS = 'hcad-parcels';
export const EXEMPT = 'hcad-jur-exempt';
export const BUILDINGS = 'hcad-building-land';

// ===================================== helpers =====================================
export const str = (v) => (v == null ? null : String(v).replace(/\s+/g, ' ').trim() || null);
export const num = (v) => { const s = str(v); return s == null || !Number.isFinite(Number(s)) ? null : Number(s); };
const bump = (stats, key, n = 1) => { stats[key] = (stats[key] || 0) + n; };

// A static file GET: the URL as recorded in the receipt, no query string (as the published group has it).
export function sourceRequest(url) {
  const u = new URL(url);
  if (u.search) throw new Error(`unexpected query string in ${url}`);
  return { method: 'GET', url: `${u.origin}${u.pathname}` };
}

// MM/DD/YYYY -> YYYY-MM-DD; HCAD's empty date (12/30/1899) and anything unparseable -> null.
export function day(s) {
  const m = str(s) && str(s).match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!m || m[3] === '1899') return null;
  const iso = `${m[3]}-${m[1]}-${m[2]}`;
  const d = new Date(`${iso}T00:00:00Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== iso ? null : iso;
}

// ===================================== Seed =====================================
// The Seed as the published conversion wrote it (engine.mjs propertyCore): the site address is kept only when HCAD
// gives a street number; "0 <STREET>" (no situs number) and blank situs keep a null unnormalized_address. Since
// lexicon #225 the Seed's request is not a field of parcel/address: it is returned as `request`, which the split
// writes as the input's source_http_request.json.
export function seedFiles(a, req) {
  const id = str(a.acct);
  const strNum = str(a.str_num);
  const site1 = str(a.site_addr_1), city = str(a.site_addr_2), zip = str(a.site_addr_3);
  const hasStreet = !!(site1 && strNum && strNum !== '0' && !/^0\b/.test(site1));
  const unit = str(a.str_unit);
  const zip5 = zip && /^\d{5}$/.test(zip) ? zip : null;
  const address = hasStreet ? {
    unnormalized_address: [site1, city, ['TX', zip5].filter(Boolean).join(' ')].filter(Boolean).join(', '),
    ...(city && /^[A-Z\s\-']+$/.test(city) ? { city_name: city } : {}),
    ...(zip5 ? { postal_code: zip5 } : {}),
    state_code: 'TX', country_code: 'US',
    ...(unit ? { unit_identifier: unit } : {}),
  } : { unnormalized_address: null };
  return { parcel: { parcel_identifier: id }, address, hasStreet, request: req };
}

// ===================================== property =====================================
// state_class (HCAD desc_r_01_state_class) -> property fields, as published.
const VACANT = { property_type: 'VacantLand', build_status: 'VacantLand' };
export const STATE_CLASS = {
  A1: { property_type: 'SingleFamily', property_usage_type: 'Residential' }, // Residential, Single-Family
  A2: { property_type: 'MobileHome', property_usage_type: 'Residential', structure_form: 'MobileHome' }, // Mobile Homes
  A3: { property_type: 'MiscellaneousResidential', property_usage_type: 'Residential' }, // Auxiliary Buildings
  A4: { property_type: 'SingleFamily', property_usage_type: 'Residential', structure_form: 'SingleFamilySemiDetached' }, // 1/2 Duplex
  B1: { property_type: 'MultipleFamily', property_usage_type: 'Residential' }, // Multi-Family
  B2: { property_type: 'Duplex', property_usage_type: 'Residential', structure_form: 'Duplex', number_of_units: 2, number_of_units_type: 'Two' },
  B3: { property_type: '3Units', property_usage_type: 'Residential', structure_form: 'Triplex', number_of_units: 3, number_of_units_type: 'Three' },
  B4: { property_type: 'MultipleFamily', property_usage_type: 'Residential' }, // Four- or More-Family
  C1: { ...VACANT }, // Vacant Lots/Tracts (In City)
  C2: { ...VACANT, property_usage_type: 'Commercial' }, // Vacant Commercial
  C3: { ...VACANT }, // Vacant Lots/Tracts (Not in City)
  '1D': { property_type: 'LandParcel', property_usage_type: 'Agricultural' }, // Qualified Agricultural Land
  '1D1': { property_type: 'LandParcel', property_usage_type: 'Agricultural' },
  TMBR: { property_type: 'LandParcel', property_usage_type: 'TimberLand' }, // Qualified Ag (timber)
  D2: { property_type: 'LandParcel', property_usage_type: 'Agricultural' }, // Unqualified Agricultural Land
  E1: { property_type: 'LandParcel', property_usage_type: 'Agricultural' }, // Farm & Ranch Improved
  F1: { property_type: 'LandParcel', property_usage_type: 'Commercial' },
  F2: { property_type: 'LandParcel', property_usage_type: 'Industrial' },
  G1: { property_type: 'LandParcel', ownership_estate_type: 'SubsurfaceRights' }, // Minerals
  G2: { property_type: 'LandParcel', ownership_estate_type: 'SubsurfaceRights' }, // Other Mineral Reserves
  HH: { property_type: 'LandParcel', property_usage_type: 'ReferenceParcel' }, // Subdivision Header
  J1: { property_type: 'LandParcel', property_usage_type: 'Utility' }, // Utility Water Systems
  J2: { property_type: 'LandParcel', property_usage_type: 'Utility' }, // Gas Companies
  J3: { property_type: 'LandParcel', property_usage_type: 'Utility' }, // Electric Companies
  J4: { property_type: 'LandParcel', property_usage_type: 'TelecommunicationsFacility' }, // Telephone Companies
  J5: { property_type: 'LandParcel', property_usage_type: 'Railroad' },
  J6: { property_type: 'LandParcel', property_usage_type: 'Utility' }, // Pipelines
  M3: { property_type: 'MobileHome', property_usage_type: 'Residential', structure_form: 'MobileHome' }, // Personal Prop. Mobile Home
  O1: { ...VACANT, property_usage_type: 'Residential' }, // Inventory Vacant (developer lots)
  O2: { property_type: 'LandParcel', property_usage_type: 'Residential' }, // Inventory Improved
  U0: { property_type: 'LandParcel', property_usage_type: 'Unknown' },
  X1: { property_type: 'LandParcel', property_usage_type: 'GovernmentProperty' }, // Exempt (Government)
  X2: { property_type: 'LandParcel', property_usage_type: 'NonProfitCharity' }, // Exempt (Charitable)
  X3: { property_type: 'LandParcel', property_usage_type: 'Church' }, // Exempt (Religious)
  X4: { property_type: 'LandParcel', property_usage_type: 'MortuaryCemetery' }, // Exempt (Cemetery)
  X7: { property_type: 'LandParcel' }, // Exempt (Historical)
  XG: { property_type: 'LandParcel', property_usage_type: 'NonProfitCharity' }, // Primarily Performing Charitable Functions
  XJ: { property_type: 'LandParcel', property_usage_type: 'PrivateSchool' }, // Private Schools
  XR: { property_type: 'LandParcel', property_usage_type: 'Utility' }, // Nonprofit Water or Wastewater Corporations
  Z0: { ...VACANT, property_type: 'Condominium', ownership_estate_type: 'Condominium' }, // Condo - Without Improvements
  Z1: { property_type: 'Condominium', property_usage_type: 'Residential', ownership_estate_type: 'Condominium' }, // Apartment Conversion
  Z2: { property_type: 'Townhouse', property_usage_type: 'Residential', structure_form: 'TownhouseRowhouse' }, // Fee Simple Townhouse
  Z3: { property_type: 'Townhouse', property_usage_type: 'Residential', structure_form: 'TownhouseRowhouse', ownership_estate_type: 'Condominium' },
  Z4: { property_type: 'Condominium', property_usage_type: 'Residential', structure_form: 'ApartmentUnit', ownership_estate_type: 'Condominium' },
  Z5: { property_type: 'Condominium', property_usage_type: 'Residential', structure_form: 'ApartmentUnit', ownership_estate_type: 'Condominium' },
};
// Other X* exemption classes (XA, XD, XE, XF, XH, XI, XL, XU, XV ...) carry no usage of their own.
const RESIDENTIAL = /^(A|B|Z[1-5]|M3|E1|O2)/;

export function classify(a) {
  const sc = str(a.state_class);
  const m = sc ? STATE_CLASS[sc] : null;
  const out = { property_type: 'LandParcel', property_usage_type: null, ...(m || {}) };
  const improved = num(a.bld_val) > 0 || num(a.bld_ar) > 0;
  if (improved && out.build_status === 'VacantLand') delete out.build_status; // a "vacant" class with a building: say nothing
  else if (improved && !out.build_status) out.build_status = 'Improved';
  // A vacant class (C1-C3, O1) with no building value or area is land: a LandParcel (lexicon #238 lists VacantLand among
  // property_type's deprecated values, and its property_has_address rule lets only a LandParcel carry a street with no
  // house number: option A below). build_status keeps VacantLand and the usage is kept. With a building it keeps its type.
  if (!improved && out.property_type === 'VacantLand') out.property_type = 'LandParcel';
  return { fields: out, unmapped: sc && !m ? sc : null };
}

const LOT_NULLS = ['lot_length_feet', 'lot_width_feet', 'landscaping_features', 'view', 'fencing_type', 'fence_height', 'fence_length', 'driveway_material', 'driveway_condition', 'lot_condition_issues'];
const nulls = (keys) => Object.fromEntries(keys.map((k) => [k, null]));

// ===================================== buildings =====================================
// hcad-building-land capture (HCAD Real_building_land.zip): building_res / building_other (one row per building),
// structural_elem1 (residential) / structural_elem2 (other) building elements, fixtures (rooms, stories) and
// extra_features (site improvements). Only values HCAD states exactly are mapped; everything else stays null.
// The lexicon requires these keys on every structure / layout / utility (null allowed except the layout booleans).
const STRUCTURE_REQUIRED = ['architectural_style_type', 'attachment_type', 'exterior_wall_material_primary', 'exterior_wall_material_secondary',
  'exterior_wall_condition', 'exterior_wall_insulation_type', 'flooring_material_primary', 'flooring_material_secondary', 'subfloor_material',
  'flooring_condition', 'interior_wall_structure_material', 'interior_wall_surface_material_primary', 'interior_wall_surface_material_secondary',
  'interior_wall_finish_primary', 'interior_wall_finish_secondary', 'interior_wall_condition', 'roof_covering_material', 'roof_underlayment_type',
  'roof_structure_material', 'roof_design_type', 'roof_condition', 'roof_age_years', 'gutters_material', 'gutters_condition', 'roof_material_type',
  'foundation_type', 'foundation_material', 'foundation_waterproofing', 'foundation_condition', 'ceiling_structure_material',
  'ceiling_surface_material', 'ceiling_insulation_type', 'ceiling_height_average', 'ceiling_condition', 'exterior_door_material',
  'interior_door_material', 'window_frame_material', 'window_glazing_type', 'window_operation_type', 'window_screen_material',
  'primary_framing_material', 'secondary_framing_material', 'structural_damage_indicators'];
const LAYOUT_REQUIRED = ['space_type', 'space_type_index', 'flooring_material_type', 'size_square_feet', 'has_windows', 'window_design_type',
  'window_material_type', 'window_treatment_type', 'is_finished', 'furnished', 'paint_condition', 'flooring_wear', 'clutter_level',
  'visible_damage', 'countertop_material', 'cabinet_style', 'fixture_finish_quality', 'design_style', 'natural_light_quality', 'decor_elements',
  'pool_type', 'pool_equipment', 'spa_type', 'safety_features', 'view_type', 'lighting_features', 'condition_issues', 'is_exterior',
  'pool_condition', 'pool_surface_type', 'pool_water_quality'];
const UTILITY_REQUIRED = ['cooling_system_type', 'heating_system_type', 'public_utility_type', 'sewer_type', 'water_source_type',
  'plumbing_system_type', 'plumbing_system_type_other_description', 'electrical_panel_capacity', 'electrical_wiring_type',
  'hvac_condensing_unit_present', 'electrical_wiring_type_other_description', 'solar_panel_type', 'solar_panel_type_other_description',
  'smart_home_features', 'smart_home_features_other_description', 'hvac_unit_condition', 'hvac_unit_issues'];

// structural element (type code + HCAD category description, desc_r_06) -> lexicon field and value
export const ELEMENT = {
  FND: { field: 'foundation_type', values: { Slab: 'Slab on Grade', 'Crawl Space': 'Crawl Space', 'Partial Basement': 'Partial Basement',
    'Full Basement': 'Full Basement', 'Piers 8 ft or Greater': 'Pier and Beam', 'Piers 8 ft or Greater with Enclosure': 'Pier and Beam' } },
  // residential exterior wall; the mixed or unnamed ones (Frame / Concrete Blk, Aluminum / Vinyl, Stone, Shake Shingle, Asbestos) stay null
  XWR: { field: 'exterior_wall_material_primary', values: { 'Brick / Veneer': 'Brick', 'Brick / Masonry': 'Brick', Stucco: 'Stucco' } },
  // commercial exterior wall
  XWC: { field: 'exterior_wall_material_primary', values: { 'Concr Block': 'Concrete Block', 'Metal, Light': 'Metal Siding', 'Metal, Sandwich': 'Metal Siding',
    'Aluminum Siding': 'Metal Siding', 'Native Stone': 'Natural Stone' } },
};
// heating / cooling elements -> utility
export const HVAC = {
  HAC: { 'Central Heat/AC': { heating_system_type: 'Central', cooling_system_type: 'CentralAir' }, 'Central Heat': { heating_system_type: 'Central' } },
  CLG: { 'Central / Forced': { cooling_system_type: 'CentralAir' } },
};
// fixtures (desc_r_05) -> room layouts, one per unit
export const ROOMS = { RMB: 'Bedroom', RMF: 'Full Bathroom', RMH: 'Half Bathroom / Powder Room' };
// extra features (desc_r_10 codes) -> site layouts: [space_type, is_exterior, extra fields]
export const EXTRA = {
  RRP5: ['Outdoor Pool', true, { pool_type: 'Concrete' }], RRP3: ['Outdoor Pool', true, { pool_type: 'Concrete' }],
  RRP4: ['Outdoor Pool', true, { pool_type: 'Fiberglass' }], RRP1: ['Outdoor Pool', true, { pool_type: 'Vinyl', pool_surface_type: 'Vinyl Liner' }],
  RRP2: ['Outdoor Pool', true, { pool_type: 'Vinyl' }], CSC1: ['Outdoor Pool', true, {}],
  RRP9: ['Hot Tub / Spa Area', true, { spa_type: 'Heated' }],
  RRG1: ['Detached Garage', true, {}], RRG2: ['Detached Garage', true, {}], RRG3: ['Detached Garage', true, {}], RRG4: ['Detached Garage', true, {}],
  CRG4: ['Detached Garage', true, {}], CRG5: ['Detached Garage', true, {}],
  CRG1: ['Attached Garage', false, {}], CRG2: ['Attached Garage', false, {}], CRG3: ['Attached Garage', false, {}],
  RRC1: ['Carport', true, {}], CRC1: ['Carport', true, {}],
  RRS1: ['Shed', true, {}], RRS2: ['Shed', true, {}], CSH1: ['Shed', true, {}], CSH2: ['Shed', true, {}], CSH3: ['Shed', true, {}], CSH4: ['Shed', true, {}],
  RAP1: ['Barn', true, {}], RAP2: ['Barn', true, {}], RAP3: ['Barn', true, {}], RAP4: ['Barn', true, {}], RAP5: ['Barn', true, {}], RAP6: ['Barn', true, {}],
  RAB1: ['Barn', true, {}], RAB2: ['Barn', true, {}], RAD1: ['Barn', true, {}],
  CRP1: ['Open Porch', true, {}], CRP3: ['Open Porch', true, {}], CSM7: ['Open Porch', true, {}], RSM7: ['Open Porch', true, {}],
  CRP2: ['Enclosed Porch', false, {}], CRP4: ['Enclosed Porch', false, {}], RSM1: ['Screened Porch', true, {}],
  RSM5: ['Deck', true, {}], CSM5: ['Deck', true, {}],
};
const SOLAR = /^(RSP1|CSP\d)$/; // Solar Photovoltaic Panel, Solar Module System
const MAX_UNITS = 30; // a room or feature count above this is not a count of spaces (none in the 2026 file for rooms)
const posInt = (v) => { const n = num(v); return n != null && Number.isInteger(n) && n > 0 ? n : null; };
const yearOf = (v) => { const n = num(v); return n != null && Number.isInteger(n) && n >= 1700 && n <= 2100 ? n : null; };

/**
 * The account's buildings from the hcad-building-land capture.
 * bcap.records: { building_res, building_other, structural_elem1, structural_elem2, fixtures, extra_features } (rows as in the file).
 * Returns { buildings: [{ n, row, structure, structureFrom, utility, utilityFrom, rooms: [{type, row}], stories }], extras: [{type, exterior, fields, row}],
 * solar: row | null }, buildings in bld_num order (residential first on a tie).
 */
export function buildingsOf(bcap, id, stats = {}) {
  const recs = bcap.records || {};
  const check = (r, file) => { if (str(r.acct) !== id) throw new Error(`${id}: ${file} row for account ${str(r.acct)}`); return r; };
  const bld = [
    ...(recs.building_res || []).map((r) => ({ kind: 'res', row: check(r, 'building_res') })),
    ...(recs.building_other || []).map((r) => ({ kind: 'other', row: check(r, 'building_other') })),
  ].sort((a, b) => (num(a.row.bld_num) - num(b.row.bld_num)) || (a.kind === 'res' ? -1 : 1));
  const byNum = new Map();
  for (const b of bld) { const k = str(b.row.bld_num); byNum.set(k, byNum.has(k) ? null : b); } // null: the number is ambiguous
  const elems = [...(recs.structural_elem1 || []).map((r) => ['res', check(r, 'structural_elem1')]), ...(recs.structural_elem2 || []).map((r) => ['other', check(r, 'structural_elem2')])];
  const buildings = bld.map((b, i) => {
    const structure = {}; const structureFrom = {}; const utility = {}; const utilityFrom = {};
    for (const [kind, e] of elems) {
      if (kind !== b.kind || str(e.bld_num) !== str(b.row.bld_num)) continue;
      const type = str(e.type), cat = str(e.category_dscr);
      const el = ELEMENT[type];
      if (el) {
        const v = el.values[cat];
        if (v && structure[el.field] == null) { structure[el.field] = v; structureFrom[el.field] = [[e, 'type'], [e, 'category_dscr']]; } else if (!v) bump(stats, `element_not_mapped_${type}`);
      }
      const hv = HVAC[type] && HVAC[type][cat];
      if (hv) for (const [f, v] of Object.entries(hv)) if (utility[f] == null) { utility[f] = v; utilityFrom[f] = [[e, 'type'], [e, 'category_dscr']]; }
    }
    return { n: i + 1, kind: b.kind, row: b.row, structure, structureFrom, utility, utilityFrom, rooms: [], stories: null };
  });
  const forNum = (k) => { const b = byNum.get(k); return b ? buildings.find((x) => x.row === b.row) : null; };
  for (const f of recs.fixtures || []) {
    check(f, 'fixtures');
    const type = str(f.type);
    if (!ROOMS[type] && type !== 'STC') continue;
    const b = forNum(str(f.bld_num));
    if (!b) { bump(stats, 'fixture_building_unknown'); continue; }
    const units = num(f.units);
    if (type === 'STC') { if (units != null && units > 0 && b.stories == null) b.stories = { value: units, row: f }; continue; }
    const k = posInt(units);
    if (k == null || k > MAX_UNITS) { if (units) bump(stats, `fixture_units_not_a_count_${type}`); continue; }
    for (let j = 0; j < k; j++) b.rooms.push({ type: ROOMS[type], row: f });
  }
  const extras = []; let solar = null;
  for (const x of recs.extra_features || []) {
    check(x, 'extra_features');
    const cd = str(x.cd);
    if (SOLAR.test(cd)) { solar = solar || x; continue; }
    const e = EXTRA[cd];
    if (!e) continue;
    // One layout per row: each extra_features row is one feature (its size is `uts`). HCAD's `count` is the number of
    // extra_features rows of the account (equal on every row of an account in the 2026 file), not a count of this
    // feature, so it is not used to repeat the row.
    extras.push({ type: e[0], exterior: e[1], fields: e[2], row: x });
  }
  bump(stats, 'buildings', buildings.length);
  return { buildings, extras, solar };
}

// ===================================== tax jurisdictions =====================================
// jurisdiction_type only where the HCAD name says it; anything else (TIRZ, ESD, PID, education department ...) null.
export function jurisdictionType(name) {
  const n = str(name) || '';
  if (/\bC?ISD\b/.test(n)) return 'Independent School District';
  if (/\bMSD\b/.test(n)) return 'School District';
  if (n === 'HARRIS COUNTY') return 'County';
  if (/^CITY OF /.test(n) || / VILLAGE$/.test(n) || n === 'MISSOURI CITY' || n === 'WEST UNIVERSITY PLACE') return 'Municipal';
  if (/\b(HOSP DIST|HOSPITAL DISTRICT)\b/.test(n)) return 'Hospital District';
  if (/\bPORT OF .* AUTHY\b/.test(n)) return 'Port Authority';
  if (/\b(COLLEGE|COM COL)\b/.test(n)) return 'Community College District';
  if (/\b(M ?U ?D|UD|PUD)\b/.test(n)) return 'Utility District';
  if (/\b(WCID|FWSD)\b/.test(n)) return 'Water District';
  if (/\b(ID|LID|MGMT DIST|MGT DIST|MMD)\b/.test(n)) return 'Improvement District';
  return null;
}

// ===================================== tax exemptions =====================================
// HCAD exemption category (jur_exemption_dscr.txt) -> lexicon tax_exemption.exemption_type. Only where the HCAD
// description is one of the lexicon's types; every other category (TOT total, ABT abatement, HIS historical, POL
// pollution control, SOL solar, PRO prorated, UND under minimum value, disaster tiers ...) is written with its value
// and a null type: the lexicon has no type for it.
export const EXEMPTION_TYPE = {
  RES: 'Homestead', PAR: 'Homestead', APR: 'Homestead', FIR: 'Homestead', // residential homestead (full, partial, apportioned, fire destroyed)
  OVR: 'Senior', POV: 'Senior', APO: 'Senior', SUR: 'Senior', // over-65 and its surviving spouse
  DIS: 'Wid/Vet/Dis', PDS: 'Wid/Vet/Dis', APD: 'Wid/Vet/Dis', // disability
  V11: 'Wid/Vet/Dis', V12: 'Wid/Vet/Dis', V13: 'Wid/Vet/Dis', V14: 'Wid/Vet/Dis', V21: 'Wid/Vet/Dis', V22: 'Wid/Vet/Dis',
  V23: 'Wid/Vet/Dis', V24: 'Wid/Vet/Dis', VS1: 'Wid/Vet/Dis', VS2: 'Wid/Vet/Dis', VS3: 'Wid/Vet/Dis', VS4: 'Wid/Vet/Dis',
  VTX: 'Wid/Vet/Dis', VCH: 'Wid/Vet/Dis', // disabled veterans and their survivors
  SSA: 'Wid/Vet/Dis', SSD: 'Wid/Vet/Dis', SSP: 'Wid/Vet/Dis', SST: 'Wid/Vet/Dis', STT: 'Wid/Vet/Dis', STX: 'Wid/Vet/Dis', // surviving spouses
  LIH: 'Affordable Housing', // low income housing
};

/**
 * The account's exemptions from the hcad-jur-exempt capture: one per jur_exempt.txt row (taxing unit, category),
 * in file order; an exact duplicate row once. ecap.records: { jur_exempt: [rows], jur_value: [rows],
 * rates: [rows of jur_tax_dist_exempt_value_rate.txt for the account's units] }.
 * Returns [{ district, obj, from }] (obj without source_http_request / tax_year).
 */
export function exemptionsOf(ecap, id, stats = {}) {
  const recs = ecap.records || {};
  const value = new Map();
  for (const v of recs.jur_value || []) {
    if (str(v.acct) !== id) throw new Error(`${id}: jur_value row for account ${str(v.acct)}`);
    const d = str(v.tax_district);
    if (value.has(d)) bump(stats, 'exemption_jur_value_duplicate_unit'); else value.set(d, v);
  }
  // jur_tax_dist_exempt_value_rate.txt rows: `curr` is the unit's current rate per $100 of value (= percent), the same on
  // every row of a unit; the row of the exemption's own category is cited when the split kept it
  const rateOf = (district, cat) => {
    const rows = (recs.rates || []).filter((r) => str(r.tax_dist) === district);
    return rows.find((r) => str(r.exempt_cd) === cat) || rows[0] || null;
  };
  const seen = new Set(); const out = [];
  for (const e of recs.jur_exempt || []) {
    if (str(e.acct) !== id) throw new Error(`${id}: jur_exempt row for account ${str(e.acct)}`);
    const district = str(e.tax_district), cat = str(e.exempt_cat), val = num(e.exempt_val);
    if (!district || !cat) { bump(stats, 'exemption_not_written_blank'); continue; }
    if (cat === 'NONE') { bump(stats, 'exemption_not_written_none'); continue; } // HCAD's row for a unit with no exemption
    const key = `${district}|${cat}|${str(e.exempt_val)}`;
    if (seen.has(key)) { bump(stats, 'exemption_not_written_duplicate'); continue; }
    seen.add(key);
    const v = value.get(district), r = rateOf(district, cat);
    const taxable = v ? num(v.taxable_val) : null, curr = r ? num(r.curr) : null;
    const type = EXEMPTION_TYPE[cat] || null;
    if (!type) bump(stats, `exemption_type_null_${cat}`);
    out.push({
      district,
      obj: {
        exemption_type: type,
        ...(val != null ? { exemption_value: val } : {}),
        ...(taxable != null ? { taxable_value_amount: taxable } : {}),
        ...(curr != null ? { tax_rate: curr } : {}),
      },
      from: { exemption_type: [[e, 'exempt_cat']], exemption_value: [[e, 'exempt_val']], taxable_value_amount: [[v, 'taxable_val']], tax_rate: [[r, 'curr']] },
    });
  }
  return out;
}

// ===================================== permits =====================================
// HCAD work category (desc_r_19_permit_code) -> [improvement_type, improvement_action | null, extra]; Permits v1 rules.
export const CATEGORY = {
  '07': ['GeneralBuilding', null],            // Extra Features (outbuildings and yard items)
  '08': ['MobileHomeRV', null],               // Tangible (PP) Mobile Home
  '10': ['ResidentialConstruction', 'New'],   // New Dwelling - permit
  '11': ['ResidentialConstruction', null],    // Additions or Remodeling
  '12': ['ResidentialConstruction', 'Repair'], // Repairs (Foundation / GM)
  '13': ['Demolition', 'Remove'],             // Residential Demolition
  '14': ['MobileHomeRV', null],               // RP Mobile Home w/ Land
  '15': ['StructureMove', null],              // Relocation / Bldg Move
  '17': ['GeneralBuilding', 'Repair', { is_disaster_recovery: true }], // Disaster Repair
  '20': ['ResidentialConstruction', null],    // New Condominium Unit
  '21': ['ResidentialConstruction', null],    // Condo addt, rmdl, combine
  '30': ['CommercialConstruction', null],     // New Building
  '31': ['CommercialConstruction', null],     // Addtns, Remodels, Lease Space
  '32': ['SiteDevelopment', null],            // Paving, Parking Lot, Slab
  '33': ['Demolition', 'Remove'],             // Commercial Demolition
  '40': ['CommercialConstruction', null],     // New Building
  '41': ['CommercialConstruction', null],     // Rep, Addtn, Rmdl, Fire Dam
  '43': ['Demolition', 'Remove'],             // Demolition
  '84': [null, null],                         // Exempt Property (the account's class, not the work)
};
// HCAD categories that are by their own name not permits, and rows with no issuing agency (HCAD field checks).
export const NOT_A_PERMIT = { '09': 'category_no_permit', '39': 'category_no_permit', '16': 'category_fire_report', '35': 'category_fire_report', '50': 'category_disaster_review', '60': 'category_mailer_field_check' };

/** Why a permits.txt row is not a permit (a reason key), or null when it is one. agencies: Map code -> name. */
export function notAPermit(p, agencies) {
  const agency = str(p.agency_id);
  if (!agency || agency === '000') return 'no_agency';
  if (!agencies.has(agency)) return 'agency_not_in_hcad_table';
  const cat = str(p.permit_type);
  if (NOT_A_PERMIT[cat]) return NOT_A_PERMIT[cat];
  if (!CATEGORY[cat]) return 'category_not_in_table';
  return null;
}

export function permitRecord(p, req) {
  const acct = str(p.acct), id = str(p.id);
  const [type, action, extra] = CATEGORY[str(p.permit_type)];
  const issued = day(p.issue_date);
  return {
    source_http_request: req,
    permit_number: /^\d{6,}$/.test(id) ? id : null,
    improvement_type: type,
    improvement_status: null,
    ...(action ? { improvement_action: action } : {}),
    completion_date: null,
    contractor_type: null,
    permit_required: true,
    ...(extra || {}),
    ...(issued ? { permit_issue_date: issued } : {}),
  };
}

// ===================================== owners =====================================
// owner() and isMask() of harris/transform/fl-statewide/transform.mjs, inlined (the handler imports nothing), and
// harrisOwner() of harris/transform/harris-tx/transform.mjs, which the published County group used. Only the
// "LAST FIRST" order without a comma is reachable from harrisOwner, so owner()'s "FIRST LAST" branch is left out.
const titleCase = (s) => s.toLowerCase().replace(/(^|[ \-',.])([a-z])/g, (_, p, c) => p + c.toUpperCase());
const MASK_WORD = /\b(CONFIDENTIAL|PROTECTED|REDACTED|WITHHELD)\b/i;
const MASK_ALLOW = /\b(L ?L ?C|INC|CORP|CORPORATION|CO|COMPANY|LTD|L ?P|LLP|TRUST|HOLDINGS?|PROPERT(Y|IES|IE)|STORAGE|HARBOR|ACCOUNTING|ASSOC|ASSOCIATES?|ASSOCIATION|ASSN|SERVICES?|GROUP|PARTNERS|SERIES|BANK|CHURCH|FUND|FOUNDATION)\b|\bA PROTECTED$/i;
export const isMask = (v) => { const t = str(v); return !!t && MASK_WORD.test(t) && !MASK_ALLOW.test(t); };
const OWNER_ORG = /(^\d)|(^THE\b)|\b(L ?L ?C|L ?L ?L ?P|INC|INCORPORATED|CORP|CORPORATION|CO|COMPANY|L ?P|LLP|LTD|LIMITED|TRUST|TRUSTEES?|TR|TRS|TRE|TTEE|TTEES|BANK|BANCORP|ASSN|ASSOC|ASSOCIATES?|ASSOCIATION|REALTY|HOLDINGS?|PROPERTIES|PROPERTY|PROP|PROPS|DEVELOPMENT|DEV|DEVELOPERS?|MANAGEMENT|MGMT|GROUP|ENTERPRISES?|PARTNERS|PARTNERSHIP|PTNRSHP|CHURCH|TEMPLE|SYNAGOGUE|CONGREGATION|SOCIETY|FOUNDATION|AUTHORITY|DISTRICT|DIST|TOWN|VILLAGE|CITY|COUNTY|CNTY|STATE|SCHOOL|UNIVERSITY|COLLEGE|HOSPITAL|CLUB|FUND|INSTITUTE|CENTER|CENTRE|RAILROAD|RAILWAY|DEPT|DEPARTMENT|ELECTRIC|GAS|WATER|TELEPHONE|CONDO|CONDOMINIUM|HOMEOWNERS|HOA|POA|ESTATE|ESTATES|EST|SERVICES?|SYSTEMS?|NATIONAL|AMERICA|AMERICAN|UNITED|USA|INTERNATIONAL|INTL|MAINTENANCE|CIVIC|COMMUNITY|HOMES|BUILDERS|CONSTRUCTION|INVESTMENTS?|INVESTORS?|CAPITAL|VENTURES?|FUNDING|MINISTRIES|MINISTRY|HEIRS|RENTALS?|LEASING|DST|UNKNOWN|FLORIDA|FL|TIITF|BOARD|BD|COMMISSION|COMMISSIONERS|PLLC|PC|PA|FAMILY|LIVING|REVOCABLE|REV|IRREVOCABLE|IRREV|BAPTIST|METHODIST|CATHOLIC|LUTHERAN|PRESBYTERIAN|EPISCOPAL|ARCHDIOCESE|DIOCESE|CEMETERY|PARK|OWNERS|REAL|LAND|LANDS|RANCH|FARMS?|GROVES?|NURSERY|AUTO|MOTORS|STORAGE|APARTMENTS?|APTS|HUD|SECRETARY|FEDERAL|MORTGAGE|FINANCIAL|FINANCE|CREDIT|UNION|LOAN|SAVINGS|INSURANCE|N ?A|FSB|PLAZA|MALL|SHOPPES?|CENTERS?|RESORT|HOTEL|MOTEL|INN|MARINA|YACHT|GOLF|COUNTRY|VILLAS?|TOWNHOMES?|ASSO|ASSC|SUBDIVISION|UTILITIES|UTILITY|COOPERATIVE|CO-?OP|TRANSPORTATION|HIGHWAY|AIRPORT|PORT|HOUSING|REDEVELOPMENT|AGENCY|GOVERNMENT|GOVT|US|U S A?|STATES|ARMY|NAVY|VETERANS|LODGE|POST|LEGION|ELKS|MOOSE|VFW|FRATERNAL|ORDER|SOLUTIONS|ENERGY|POWER|LIGHT|COMMUNICATIONS|TELECOM|WIRELESS|TOWERS?|PIPELINE|MINING|MATERIALS|INDUSTRIES|INDUSTRIAL|MANUFACTURING|MFG|PRODUCTS|SUPPLY|DISTRIBUTORS?|WHOLESALE|RETAIL|STORES?|MARKETS?|RESTAURANTS?|FOODS?|MEDICAL|HEALTH|HEALTHCARE|CLINIC|DENTAL|PHARMACY|LABORATORIES|LABS|ACADEMY|LEARNING|DAYCARE|CHILDCARE|STUDIOS?|GALLERY|MUSEUM|LIBRARY|THEATRE|THEATER|CINEMA|BROADCASTING|MEDIA|PUBLISHING|PRESS|AIRLINES|AVIATION|MARINE|SHIPPING|LOGISTICS|TRUCKING|FREIGHT|TOWING|PARKING|GARAGE|CAR WASH|LAUNDRY|CLEANERS|SALON|SPA|FITNESS|GYM|ORTHODOX|CHRISTIAN|ASSEMBLY|CHAPEL|FELLOWSHIP|MISSION|TABERNACLE|PENTECOSTAL|ADVENTIST|MOSQUE|ISLAMIC|JEWISH|HEBREW|GOD|CHRIST|PUBLIC)\b/;
const NAME_TOKEN = /^[A-Z]+(['\-][A-Z]+)*$/;
const NAME_SUFFIX = { JR: 'Jr.', SR: 'Sr.', II: 'II', III: 'III', IV: 'IV' };
const PARTICLES = ['DE LA', 'DE LOS', 'DE LAS', 'DEL', 'DE', 'VAN DER', 'VAN DEN', 'VAN', 'VON', 'MC', 'ST', 'MAC', 'LA', 'LE', 'DI', 'DA', 'DOS', 'SAN'];
const NOISE = /\b(ET ?AL|ET ?UX|ET ?VIR|H ?\/ ?W|H ?& ?W|W ?\/ ?H|JT ?RS|JTWROS|JTRS|T ?\/ ?E|TBE|TIC|L ?\/ ?E|H ?\/ ?E|LIFE EST(ATE)?)\b\.?|\(.*?\)/g;
const last = (arr) => arr[arr.length - 1];

/** fl-statewide owner() with style { comma: false, order: 'LAST FIRST' }: a person, a company or null. */
export function owner(raw) {
  const name = str(raw);
  if (!name) return null;
  const up = name.toUpperCase();
  if (/^(UNKNOWN|UNKNOWN OWNER|OWNER UNKNOWN|NONE|N\/A|NA)$/.test(up) || isMask(up)) return null; // a placeholder or a confidentiality mask, not a name
  if (OWNER_ORG.test(up)) return { kind: 'company', name };
  const parts = up.split(/\s*[&;+]\s*|\s+AND\s+/);
  const first = parts[0].replace(NOISE, ' ').replace(/[.]/g, ' ').replace(/\s+/g, ' ').trim();
  const cut = String(raw).length >= 33 && parts.length === 1; // the field is full and the first owner runs to its end
  let lastName = null, rest;
  if (first.includes(',')) {
    const [l, ...r] = first.split(',');
    if (r.length !== 1) return null;
    lastName = l.trim(); rest = r[0].trim().split(' ').filter(Boolean);
    if (cut && rest.length > 1) rest.pop(); else if (cut) return null;
    if (rest.length > 1 && last(rest) === 'LE') rest.pop();
  } else {
    let toks = first.split(' ').filter(Boolean);
    if (cut) toks.pop();
    if (toks.length > 2 && last(toks) === 'LE') toks.pop();
    if (toks.length < 2) return null;
    for (const p of PARTICLES) {
      const pt = p.split(' ');
      if (toks.length > pt.length + 1 && pt.every((x, i) => toks[i] === x)) { lastName = toks.slice(0, pt.length + 1).join(' '); toks = toks.slice(pt.length + 1); break; }
    }
    if (!lastName) { lastName = toks[0]; toks = toks.slice(1); }
    rest = toks;
  }
  let suffix = null;
  rest = rest.filter((t) => (NAME_SUFFIX[t] && !suffix ? ((suffix = NAME_SUFFIX[t]), false) : true));
  if (!lastName || !lastName.split(' ').every((x) => NAME_TOKEN.test(x))) return null;
  if (!rest.length || rest.length > 4 || !rest.every((x) => NAME_TOKEN.test(x)) || rest[0].length < 2) return null;
  return { kind: 'person', last_name: titleCase(lastName), first_name: titleCase(rest[0]), middle_name: rest.length > 1 ? titleCase(rest.slice(1).join(' ')) : null, suffix_name: suffix };
}

// HCAD writes people "LAST FIRST MIDDLE" with no comma, up to 50 characters (no 33-character cut as in the Florida
// roll), so the cut-word rule must not fire: a trailing " &" makes the name look like several owners, which leaves
// the first owner's text unchanged. Texas organisation words the Florida list lacks make a company, kept as written.
const TX_ORG = /\b(MUD|M U D|WCID|FWSD|ISD|PUD|LID|BROTHERS|BROS|PRTSP|PTNSH|PTSHP|PTNRS|PRTNRS|PARTNERSHIP|ASSOCS?|HMOWNRS|HOMEOWNER|CORPORATIO?N?|CORP|SUPPLY|INVESTMENT|LLLP)\b/;
/** An owners.txt name -> { o: person | company } or { why: 'blank' | 'mask' | 'unparsed' } (harris-tx harrisOwner). */
export function harrisOwner(name) {
  const n = str(name);
  if (!n) return { why: 'blank' };
  if (isMask(n)) return { why: 'mask' };
  if (/^(CURRENT OWNER|UNKNOWN OWNERS?|OWNER UNKNOWN|NO OWNER|OWNER|UNKNOWN)$/i.test(n)) return { why: 'unparsed' }; // a placeholder, not a name
  if (TX_ORG.test(n.toUpperCase())) return { o: { kind: 'company', name: n } };
  const o = owner(n.length >= 33 ? `${n} &` : n);
  if (o && o.kind === 'company') o.name = n; // never the " &" added above
  return o ? { o } : { why: 'unparsed' };
}

/**
 * owners.txt rows of the account (acct ln_num name aka pct_own) -> [{ o, row }]: every line in ln_num order through
 * harrisOwner, the same parsed owner written once; masks, placeholders and non-names are not written. pct_own and
 * aka have no lexicon home.
 */
export function ownersOf(rows, id, stats = {}) {
  const lines = rows.map((row, i) => {
    if (str(row.acct) !== id) throw new Error(`${id}: owner row for account ${str(row.acct)}`);
    if (!/^\d+$/.test(str(row.ln_num) || '')) throw new Error(`${id}: owner row with ln_num ${row.ln_num}`);
    return { row, ln: Number(str(row.ln_num)), i };
  }).sort((x, y) => x.ln - y.ln || x.i - y.i);
  const kept = []; const seen = new Set();
  for (const { row } of lines) {
    const r = harrisOwner(row.name);
    if (!r.o) { bump(stats, `owner_not_written_${r.why}`); continue; }
    const key = JSON.stringify(r.o);
    if (seen.has(key)) { bump(stats, 'owner_not_written_duplicate'); continue; }
    seen.add(key); kept.push({ o: r.o, row });
  }
  return kept;
}

// ===================================== deeds =====================================
// deeds.txt dos (MM/DD/YYYY) -> YYYY-MM-DD, or null when it is not a real date from 1800 on (harris-tx readDeeds).
export function deedDay(s) {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(String(s == null ? '' : s).trim());
  if (!m) return null;
  const date = `${m[3]}-${m[1]}-${m[2]}`;
  const ok = +m[1] >= 1 && +m[1] <= 12 && +m[2] >= 1 && +m[2] <= 31 && +m[3] >= 1800 && !Number.isNaN(Date.parse(date)) && new Date(date).toISOString().slice(0, 10) === date;
  return ok ? date : null;
}

// The day the capture was taken: a deed dated after it is a future date. The transform used the day it ran; the
// capture day keeps the output the same whenever the handler runs.
export function captureDay(cap) {
  const t = cap && cap.source && cap.source.captured_at;
  return t && /^\d{4}-\d{2}-\d{2}/.test(t) ? t.slice(0, 10) : null;
}

/**
 * deeds.txt rows of the account (acct dos clerk_yr clerk_id deed_id) -> [{ date, clerk_id, row }] oldest first (then
 * by deed_id): one per distinct (dos, clerk_id). Not written: unparseable dates, dates after the capture day, exact
 * duplicates. clerk_id is the Harris County Clerk's instrument / film code. Texas is a non-disclosure state: no price.
 */
export function transfersOf(rows, id, today, stats = {}) {
  if (rows.length && !today) throw new Error(`${id}: deeds without the capture's captured_at`);
  const out = [];
  rows.forEach((row, i) => {
    if (str(row.acct) !== id) throw new Error(`${id}: deed row for account ${str(row.acct)}`);
    const date = deedDay(row.dos);
    if (!date) { bump(stats, 'deed_not_written_bad_date'); return; }
    if (date > today) { bump(stats, 'deed_not_written_future_date'); return; }
    const clerk_id = str(row.clerk_id);
    if (out.some((d) => d.date === date && d.clerk_id === clerk_id)) { bump(stats, 'deed_not_written_duplicate'); return; }
    out.push({ date, clerk_id, seq: Number(row.deed_id) || 0, i, row });
  });
  return out.sort((x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : x.seq - y.seq || x.i - y.i))
    .map(({ date, clerk_id, row }) => ({ date, clerk_id, row }));
}

// ===================================== address repair =====================================
// Split the Seed's unnormalized site address into a new structured address_1 (lexicon normalized_address) linked from
// property_has_address; the Seed's address is never rewritten. An address the rules cannot repair leaves no
// property_has_address link. address_1 cites the Seed's request (`req`).
// Since lexicon #238 the County group requires property_has_address. Its property_to_normalized_address rule needs a
// street name on every address, a street number unless the property is a LandParcel, and a unit for condo-like
// properties (Unit, condo/co-op/timeshare estates, ApartmentUnit/Loft). A LandParcel with a street name but no situs
// number gets its address with street_number null (landParcelAddress, decision of 18 Dec: publish, option A). Any
// other account the rules cannot repair still gets no property_has_address, so its County group does not validate;
// no value is invented here.
export function repairSiteAddress(seedAddr, prop, stats, req) {
  if (!seedAddr || !seedAddr.unnormalized_address) { bump(stats, 'address_repair_reason_NO_ADDRESS_TEXT'); return null; }
  const needUnit = unitRequired({ propertyType: prop.property_type, ownershipEstateType: prop.ownership_estate_type, structureForm: prop.structure_form, homesAtStreetAddress: 1 });
  let parsed = parseAddress(seedAddr.unnormalized_address, { city: seedAddr.city_name, state: seedAddr.state_code });
  // HCAD's own unit (str_unit), only when the situs alone gives no usable address: see unitMarkedText.
  if (parsed.status !== 'parsed' || (needUnit && !parsed.fields.unit_identifier)) {
    const marked = unitMarkedText(seedAddr);
    const again = marked && parseAddress(marked, { city: seedAddr.city_name, state: seedAddr.state_code });
    if (again && again.status === 'parsed' && again.fields.unit_identifier === seedAddr.unit_identifier) { parsed = again; bump(stats, 'address_unit_from_str_unit'); }
  }
  if (parsed.status !== 'parsed') { bump(stats, `address_repair_reason_${parsed.reason}`); return null; }
  if (needUnit && !parsed.fields.unit_identifier) { bump(stats, 'address_repair_reason_UNIT_REQUIRED_NOT_FOUND'); return null; }
  const f = { ...parsed.fields };
  for (const k of ['city_name', 'state_code', 'postal_code']) {
    if (!f[k] && seedAddr[k] && !schemaProblem({ ...f, [k]: seedAddr[k] })) f[k] = seedAddr[k];
  }
  bump(stats, 'address_repaired');
  // normalized_address has no township, range, section or block (they moved to location)
  return {
    source_http_request: req,
    ...f,
    country_code: seedAddr.country_code || 'US',
    route_number: null,
  };
}

/**
 * HCAD writes the account's unit twice: as its own column (str_unit) and at the end of the situs line (site_addr_1),
 * with no designator ("4900 FLOYD 9", "2929 BUFFALO SPEEDWAY A611", "15240 HIGHWAY 3 202"), so the shared rules cannot
 * tell the unit from the street. When the situs ends with exactly str_unit, the same text with that unit written as
 * "UNIT <str_unit>" is given to the shared rules, which then split it (a unit list such as "1702 & 1703" or "5/41"
 * still fails their unit check). Used only when the situs as written gives no address (or none with the unit the
 * property needs), and kept only when the rules read back str_unit itself, so no address that repairs today changes.
 */
export function unitMarkedText(seedAddr) {
  const unit = seedAddr && seedAddr.unit_identifier;
  const text = seedAddr && seedAddr.unnormalized_address;
  if (!unit || !text) return null;
  const i = text.indexOf(',');
  const site1 = i < 0 ? text : text.slice(0, i), rest = i < 0 ? '' : text.slice(i);
  if (!site1.endsWith(` ${unit}`)) return null;
  const street = site1.slice(0, -unit.length - 1).trim();
  return street ? `${street} UNIT ${unit}${rest}` : null;
}

/**
 * A condo whose situs has no unit (decision of 22 Dec, as Clark #997 and Cobb #1009). HCAD's situs (site_addr_1) is the
 * account's postal address. When it parses with no unit and str_unit is blank too, the address is written
 * without one and the condo markers the lexicon's property_to_normalized_address rule ties to a unit are held:
 * ownership_estate_type (Condominium and the like) and the ApartmentUnit/Loft structure_form, which HCAD's state class
 * alone gives (Z4, Z5). property_type and usage stay as the class says; a property_type Unit still needs its unit. The
 * legal description's unit is never used. Changes `fields` (classify's own copy) and returns true when it held them.
 */
const CONDO_ESTATES = new Set(['Condominium', 'Cooperative', 'Timeshare', 'NonWarrantableCondo']);
export function holdCondoWithoutUnit(fields, seedAddr) {
  if (!CONDO_ESTATES.has(fields.ownership_estate_type) || fields.property_type === 'Unit') return false;
  if (!seedAddr || !seedAddr.unnormalized_address || seedAddr.unit_identifier) return false;
  const parsed = parseAddress(seedAddr.unnormalized_address, { city: seedAddr.city_name, state: seedAddr.state_code });
  if (parsed.status !== 'parsed' || parsed.fields.unit_identifier) return false;
  delete fields.ownership_estate_type;
  if (fields.structure_form === 'ApartmentUnit' || fields.structure_form === 'Loft') delete fields.structure_form;
  return true;
}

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

/**
 * Option A for a LandParcel whose situs has no house number (HCAD writes `0 STREET` or a bare street): the street parts
 * split by the shared rules, street_number null, city / ZIP from site_addr_2 / site_addr_3 as in seedFiles. To split
 * the street with the shared parser, which needs a house number, a placeholder number is put before it and then
 * dropped: no part of it reaches the record. Returns null (no link) when there is no street name, the rules cannot
 * split it, or the property needs a unit it does not have.
 */
export function landParcelAddress(a, prop, stats, req) {
  if (prop.property_type !== 'LandParcel') return null;
  const site1 = str(a.site_addr_1), city = str(a.site_addr_2), zip = str(a.site_addr_3);
  const street = site1 ? site1.replace(/^0+(\s+|$)/, '').trim() : '';
  if (!street || startsWithHouseNumber(street)) { bump(stats, 'address_land_parcel_no_street_name'); return null; }
  const zip5 = zip && /^\d{5}$/.test(zip) ? zip : null;
  const cityName = city && /^[A-Z\s\-']+$/.test(city) ? city : null;
  const parsed = parseAddress(`1 ${street}`, { city: cityName, state: 'TX' });
  if (parsed.status !== 'parsed') { bump(stats, `address_land_parcel_${parsed.reason}`); return null; }
  if (unitRequired({ propertyType: prop.property_type, ownershipEstateType: prop.ownership_estate_type, structureForm: prop.structure_form, homesAtStreetAddress: 1 })
    && !parsed.fields.unit_identifier) { bump(stats, 'address_land_parcel_UNIT_REQUIRED_NOT_FOUND'); return null; }
  const f = { ...parsed.fields, street_number: null };
  if (!f.city_name && cityName) f.city_name = cityName;
  if (!f.state_code) f.state_code = 'TX';
  if (!f.postal_code && zip5) f.postal_code = zip5;
  bump(stats, 'address_repaired_land_parcel_no_street_number');
  return { source_http_request: req, ...f, country_code: 'US', route_number: null };
}

// lexicon #238 moved township, range, section and block from the address to the location class, and the County group
// requires property_has_location. HCAD's real_acct gives none of them (nor coordinates): they stay null, as they were
// on the address.
export const locationRecord = (req) => ({ source_http_request: req, township: null, range: null, section: null, block: null });

// ===================================== parcel shapes =====================================
// pcap: captures/hcad-parcels.json { parcel_identifier, source: { request, ... }, records: { parcels: [{fid, hcad_num,
// polygons}] } }: the account's features of HCAD's GIS Parcels layer (HCAD_NUM_1 = the account), each a list of outer
// rings as [[lon, lat], ...] in WGS84. As the published conversion did: one geometry per outer ring of every feature
// (fid order, then ring order), the ring as written (closed: last point = first), holes dropped by the preparation (the
// geometry class has no holes); a ring of fewer than 4 points (3 corners + closing point) is no polygon and is not
// written, nor is a ring the account already has (the same shape twice would be the same geometry CID). No
// latitude/longitude: those are a point location, and the source has none.
const coordOk = (p) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite)
  && p[0] >= -180 && p[0] <= 180 && p[1] >= -90 && p[1] <= 90;
export function geometriesOf(pcap, id, stats = {}) {
  if (!pcap) return [];
  if (pcap.parcel_identifier !== id) throw new Error(`capture ${PARCELS} is for ${pcap.parcel_identifier}, not ${id}`);
  const feats = [...((pcap.records && pcap.records.parcels) || [])].sort((x, y) => x.fid - y.fid);
  const out = []; const seen = new Set();
  for (const f of feats) {
    if (str(f.hcad_num) !== id) throw new Error(`${id}: GIS feature ${f.fid} is for account ${str(f.hcad_num)}`);
    (f.polygons || []).forEach((ring, j) => {
      if (!Array.isArray(ring) || ring.length < 4) { bump(stats, 'geometry_not_written_short_ring'); return; }
      if (!ring.every(coordOk)) { bump(stats, 'geometry_not_written_bad_coordinate'); return; }
      const key = JSON.stringify(ring);
      if (seen.has(key)) { bump(stats, 'geometry_not_written_duplicate'); return; }
      seen.add(key);
      out.push({ polygon: ring.map(([lon, lat]) => ({ latitude: lat, longitude: lon })), from: [f.polygons, j] });
    });
  }
  if (feats.length > 1) bump(stats, 'geometry_multi_feature_account');
  bump(stats, out.length ? 'geometry_written' : 'geometry_none', out.length || 1);
  return out;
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
// map (ctx.map of elephant-cli, when the run records work, `package --record-work`): every field read from the capture
// is recorded once per source value it was read from. An entity's `from` names them per field as [row, column] pairs of
// the parsed capture; recorder() turns a pair into the capture's keys from its root (records.real_acct[0].acct ...)
// and calls map for each field the entity writes a value for (never null). Values are computed as before: map only
// records. Without map (older elephant-cli, the tests) recorder() returns a no-op.
export function recorder(map, capture, name = SOURCE) {
  if (!map) return () => {};
  const origin = new WeakMap(); // each object of the parsed capture -> its keys from the root
  const index = (node, keys) => {
    if (node === null || typeof node !== 'object') return;
    origin.set(node, keys);
    for (const k of Object.keys(node)) index(node[k], keys.concat(Array.isArray(node) ? Number(k) : k));
  };
  index(capture, []);
  return (entity, fields, from) => {
    for (const [field, pairs] of Object.entries(from)) {
      if (fields[field] == null) continue;
      for (const [row, column] of pairs) {
        const keys = row && origin.get(row);
        // a blank or all-space column is no source value
        if (keys && str(row[column]) != null) map(name, keys.concat(column), { entity, field, class: requestClassOf(entity) });
      }
    }
  };
}

// ===================================== County group =====================================
/**
 * One account's County group from its raw HCAD rows.
 * cap: captures/hcad-real-acct-owner.json { parcel_identifier, source: { request, captured_at, ... }, records:
 *   { real_acct: [row], permits: [row...], parcel_tieback: [row...], jurisdictions: [row...], owners: [row...],
 *   deeds: [row...] } } (owners / deeds absent in a capture without those files).
 * Returns { entities: [{name, obj}], relationships: [{type, name, from, to}], stats }; the Seed's entities are
 * "parcel" and "address" (written by the split, linked here, never rewritten). seedLink: {names, request}, the Seed's
 * entities and the input's source_http_request.json (linkRequests). map: ctx.map, to record each written field's
 * source values as mapped work (recorder). pcap: captures/hcad-parcels.json (geometriesOf), or null: no geometry.
 * ecap: captures/hcad-jur-exempt.json (exemptionsOf), or null: no tax_exemption.
 * bcap: captures/hcad-building-land.json (buildingsOf), or null: no structure, layout or utility.
 */
export function buildGroup(cap, pid, stats = {}, seedLink = null, map = null, pcap = null, ecap = null, bcap = null) {
  const recs = cap.records || {};
  const rows = recs.real_acct || [];
  if (rows.length !== 1) throw new Error(`${pid}: ${rows.length} real_acct rows (expected exactly 1)`);
  const a = rows[0];
  const id = str(a.acct);
  if (id !== pid) throw new Error(`real_acct row is for ${id}, not ${pid}`);
  const req = sourceRequest(cap.source.request.url);
  const base = { source_http_request: req };
  const entities = []; const relationships = []; const rc = {};
  const record = recorder(map, cap);
  // from: {field: [[row, column], ...]}, where each field's value was read (mapped work; nothing when map is absent)
  const ent = (name, obj, from = {}) => { entities.push({ name, obj }); record(name, obj, from); return name; };
  const rel = (type, from, to) => { rc[type] = (rc[type] || 0) + 1; relationships.push({ type, name: `relationship_${type}_${rc[type]}`, from, to }); };

  // property (the Seed's parcel and address are the split's, built by seedFiles from the same row)
  const seed = seedFiles(a, req);
  const { fields, unmapped } = classify(a);
  if (unmapped) bump(stats, `unmapped_state_class_${unmapped}`);
  if (holdCondoWithoutUnit(fields, seed.address)) bump(stats, 'condo_estate_held_no_unit');
  const yr = num(a.yr_impr);
  const bldAr = num(a.bld_ar);
  const sc = str(a.state_class) || '';
  const legal = [a.lgl_1, a.lgl_2, a.lgl_3, a.lgl_4].map(str).filter(Boolean).join(' ') || null;
  const prop = ent('property', {
    ...base, parcel_identifier: id, ...fields,
    property_legal_description_text: legal,
    ...(yr != null && yr >= 1700 && yr <= 2100 ? { property_structure_built_year: yr } : {}),
    ...(bldAr != null && bldAr >= 10 ? { area_under_air: String(Math.round(bldAr)), ...(RESIDENTIAL.test(sc) ? { livable_floor_area: String(Math.round(bldAr)) } : {}) } : {}),
  }, (() => {
    const cls = [[a, 'state_class']];
    return { parcel_identifier: [[a, 'acct']], property_type: cls, property_usage_type: cls, structure_form: cls,
      ownership_estate_type: cls, number_of_units: cls, number_of_units_type: cls,
      build_status: [...cls, [a, 'bld_val'], [a, 'bld_ar']],
      property_legal_description_text: ['lgl_1', 'lgl_2', 'lgl_3', 'lgl_4'].map((k) => [a, k]),
      property_structure_built_year: [[a, 'yr_impr']], area_under_air: [[a, 'bld_ar']], livable_floor_area: [[a, 'bld_ar'], ...cls] };
  })());
  rel('property_has_parcel', prop, 'parcel');
  const site = repairSiteAddress(seed.address, entities[0].obj, stats, seed.request)
    || (seed.hasStreet ? null : landParcelAddress(a, entities[0].obj, stats, seed.request));
  if (site) rel('property_has_address', prop, ent('address_1', site));
  rel('property_has_location', prop, ent('location', locationRecord(req)));

  // lot: total land area (sq ft) and acreage
  const sqft = num(a.land_ar), acres = num(a.acreage);
  if ((sqft != null && sqft > 0) || (acres != null && acres > 0)) {
    const ac = acres != null && acres > 0 ? acres : sqft / 43560;
    rel('property_has_lot', prop, ent('lot', {
      ...base, ...nulls(LOT_NULLS),
      lot_area_sqft: sqft != null && sqft > 0 ? Math.round(sqft) : null,
      lot_size_acre: Math.round(ac * 1e6) / 1e6,
      lot_type: ac > 0.25 ? 'GreaterThanOneQuarterAcre' : 'LessThanOrEqualToOneQuarterAcre',
    }, (() => {
      const acre = acres != null && acres > 0 ? [[a, 'acreage']] : [[a, 'land_ar']];
      return { lot_area_sqft: [[a, 'land_ar']], lot_size_acre: acre, lot_type: acre };
    })()));
  }

  // tax: the certified year's values, then the prior year's (prior_* columns of the same row)
  const ty = num(a.yr);
  const land = num(a.land_val), bld = num(a.bld_val), mkt = num(a.tot_mkt_val), asd = num(a.assessed_val), ag = num(a.ag_val), rcn = num(a.tot_rcn_val);
  let tax1 = null;
  if (ty != null && (land != null || bld != null || mkt != null || asd != null)) {
    tax1 = ent('tax_1', {
      ...base, tax_year: ty,
      property_land_amount: land, property_building_amount: bld,
      ...(mkt != null ? { property_market_value_amount: mkt } : {}),
      ...(asd != null ? { property_assessed_value_amount: asd } : {}),
      ...(ag != null && ag > 0 ? { agricultural_valuation_amount: ag } : {}),
      ...(rcn != null && rcn > 0 ? { building_replacement_cost_amount: rcn } : {}),
      monthly_tax_amount: null, period_start_date: null, period_end_date: null,
    }, { tax_year: [[a, 'yr']], property_land_amount: [[a, 'land_val']], property_building_amount: [[a, 'bld_val']],
      property_market_value_amount: [[a, 'tot_mkt_val']], property_assessed_value_amount: [[a, 'assessed_val']],
      agricultural_valuation_amount: [[a, 'ag_val']], building_replacement_cost_amount: [[a, 'tot_rcn_val']] });
    rel('property_has_tax', prop, tax1);
  }
  const pLand = num(a.prior_land_val), pBld = num(a.prior_bld_val), pMkt = num(a.prior_tot_mkt_val), pAg = num(a.prior_ag_val);
  // An account new on the roll carries zeros in every prior column: that is no prior-year record, not a $0 value.
  if (ty != null && [pLand, pBld, pMkt].some((v) => v != null && v > 0)) {
    rel('property_has_tax', prop, ent('tax_2', {
      ...base, tax_year: ty - 1,
      property_land_amount: pLand, property_building_amount: pBld,
      ...(pMkt != null ? { property_market_value_amount: pMkt } : {}),
      ...(pAg != null && pAg > 0 ? { agricultural_valuation_amount: pAg } : {}),
      monthly_tax_amount: null, period_start_date: null, period_end_date: null,
    }, { tax_year: [[a, 'yr']], property_land_amount: [[a, 'prior_land_val']], property_building_amount: [[a, 'prior_bld_val']],
      property_market_value_amount: [[a, 'prior_tot_mkt_val']], agricultural_valuation_amount: [[a, 'prior_ag_val']] }));
    bump(stats, 'prior_year_tax');
  }

  // taxing jurisdictions of the certified year (jurs codes named in HCAD's desc_r_12 table)
  const names = new Map((recs.jurisdictions || []).map((j) => [str(j.Code), str(j.Description)]));
  const jurRows = new Map((recs.jurisdictions || []).map((j) => [str(j.Code), j])); // where each name was read
  const codes = [...new Set((str(a.jurs) || '').split(' ').filter(Boolean))];
  const jurEntity = new Map(); // jurs code -> its tax_jurisdiction entity
  codes.forEach((code, i) => {
    if (!tax1) { bump(stats, 'jurisdiction_without_tax_row'); return; }
    const name = names.get(code);
    if (!name) bump(stats, 'jurisdiction_code_not_in_table');
    const j = ent(`tax_jurisdiction_${i + 1}`, {
      ...base,
      jurisdiction_name: name || null,
      jurisdiction_type: jurisdictionType(name),
    }, (() => {
      const named = [[a, 'jurs'], [jurRows.get(code), 'Description']];
      return { jurisdiction_name: named, jurisdiction_type: named };
    })());
    rel('tax_has_tax_jurisdiction', tax1, j);
    jurEntity.set(code, j);
  });

  // exemptions per taxing unit (hcad-jur-exempt capture), linked from that unit's tax_jurisdiction of the 2026 roll
  if (ecap) {
    const ereq = sourceRequest(ecap.source.request.url);
    const recordExempt = recorder(map, ecap, EXEMPT);
    let n = 0;
    for (const { district, obj, from } of exemptionsOf(ecap, id, stats)) {
      const j = jurEntity.get(district);
      if (!j) { bump(stats, tax1 ? 'exemption_unit_not_in_jurs' : 'exemption_without_tax_row'); continue; }
      const name = `tax_exemption_${++n}`;
      const fields = { tax_year: ty, ...obj };
      entities.push({ name, obj: { source_http_request: ereq, ...fields } });
      recordExempt(name, fields, from);
      rel('tax_jurisdiction_has_tax_exemption', j, name);
      bump(stats, 'exemption_written');
    }
  }

  // permits (permits.txt): HCAD's issuing-agency permits; field checks and non-permit categories are not permits
  const agencies = new Map((recs.jurisdictions || []).map((j) => [str(j.Code), str(j.Description)]));
  const permits = (recs.permits || []).filter((p) => {
    if (str(p.acct) !== id) throw new Error(`${pid}: permit row for account ${str(p.acct)}`);
    const why = notAPermit(p, agencies);
    if (why) bump(stats, `permit_not_written_${why}`);
    return !why;
  }).sort((x, y) => (str(x.id).padStart(12, '0') < str(y.id).padStart(12, '0') ? -1 : 1));
  const permitFrom = (p) => {
    const cat = [[p, 'permit_type']];
    return { permit_number: [[p, 'id']], improvement_type: cat, improvement_action: cat, is_disaster_recovery: cat, permit_issue_date: [[p, 'issue_date']] };
  };
  permits.forEach((p, i) => rel('property_has_property_improvement', prop, ent(`property_improvement_${i + 1}`, permitRecord(p, req), permitFrom(p))));
  if (permits.length) bump(stats, 'permits_written', permits.length);

  // owners of record (owners.txt) and dated transfers (deeds.txt); absent from a capture without those files
  const kept = ownersOf(recs.owners || [], id, stats);
  const transfers = transfersOf(recs.deeds || [], id, captureDay(cap), stats);
  const sales = [];
  transfers.forEach((d, i) => {
    const sh = ent(`sales_history_${i + 1}`, { ...base, ownership_transfer_date: d.date }, { ownership_transfer_date: [[d.row, 'dos']] });
    rel('property_has_sales_history', prop, sh);
    sales.push(sh);
    if (d.clerk_id) rel('sales_history_has_deed', sh, ent(`deed_${i + 1}`, { ...base, instrument_number: d.clerk_id }, { instrument_number: [[d.row, 'clerk_id']] }));
  });
  if (!transfers.length && kept.length) {
    const sh = ent('sales_history_1', { ...base, ownership_transfer_date: null });
    rel('property_has_sales_history', prop, sh);
    sales.push(sh);
    bump(stats, 'sales_history_undated');
  }
  if (transfers.length) bump(stats, 'sales_history_dated', transfers.length);
  // the owners hang on the latest dated transfer (the deed that vested them), or on the one undated sales_history
  const n = { person: 0, company: 0 };
  for (const { o, row } of kept) {
    const name = `${o.kind}_${++n[o.kind]}`;
    const who = o.kind === 'company'
      ? ent(name, { ...base, name: o.name, sunbiz_document_number: null }, { name: [[row, 'name']] })
      : ent(name, { ...base, first_name: o.first_name, last_name: o.last_name, middle_name: o.middle_name, prefix_name: null,
        suffix_name: o.suffix_name, birth_date: null, us_citizenship_status: null, veteran_status: null },
      { first_name: [[row, 'name']], last_name: [[row, 'name']], middle_name: [[row, 'name']], suffix_name: [[row, 'name']] });
    rel(`sales_history_has_${o.kind}`, sales[sales.length - 1], who);
    bump(stats, `owner_written_${o.kind}`);
  }

  // buildings (hcad-building-land capture). One building: property -> structure, utility and its room layouts. Several:
  // property -> Building layout n -> structure n, utility n and its room layouts. Site features (pools, garages, sheds,
  // porches ...) are layouts of the property; solar panels go on the property's utility (one building) or on a utility
  // of its own linked from the property when there are several buildings or none.
  if (bcap) {
    const breq = sourceRequest(bcap.source.request.url);
    const bbase = { source_http_request: breq };
    const recordB = recorder(map, bcap, BUILDINGS);
    const bent = (name, obj, from = {}) => { entities.push({ name, obj: { ...bbase, ...obj } }); recordB(name, obj, from); return name; };
    const { buildings, extras, solar } = buildingsOf(bcap, id, stats);
    const solarFields = solar ? { solar_panel_present: true, solar_panel_type: 'Photovoltaic' } : {};
    const solarFrom = solar ? { solar_panel_present: [[solar, 'cd']], solar_panel_type: [[solar, 'cd']] } : {};
    let li = 0;
    const layout = (fields, from) => bent(`layout_${++li}`, { ...nulls(LAYOUT_REQUIRED), is_finished: true, is_exterior: false, ...fields }, from);
    const rooms = (b, parent, type, prefix) => {
      const counter = {};
      for (const r of b.rooms) {
        counter[r.type] = (counter[r.type] || 0) + 1;
        rel(type, parent, layout({ space_type: r.type, space_type_index: `${prefix}${counter[r.type]}`, ...(buildings.length > 1 ? { building_number: b.n } : {}) },
          { space_type: [[r.row, 'type']], space_type_index: [[r.row, 'units']] }));
      }
    };
    const structureOf = (b) => ({ obj: { ...nulls(STRUCTURE_REQUIRED), ...b.structure, ...(b.stories ? { number_of_stories: b.stories.value } : {}) },
      from: { ...b.structureFrom, number_of_stories: b.stories ? [[b.stories.row, 'units']] : [] } });
    const hasUtility = (b) => Object.keys(b.utility).length > 0;
    if (buildings.length === 1) {
      const b = buildings[0];
      const s = structureOf(b);
      rel('property_has_structure', prop, bent('structure', { ...s.obj, number_of_buildings: 1 }, s.from));
      if (hasUtility(b) || solar) rel('property_has_utility', prop, bent('utility', { ...nulls(UTILITY_REQUIRED), ...b.utility, ...solarFields }, { ...b.utilityFrom, ...solarFrom }));
      rooms(b, prop, 'property_has_layout', '');
    } else {
      for (const b of buildings) {
        const r = b.row;
        const built = yearOf(r.date_erected), heat = posInt(r.heat_ar);
        const L = layout({ space_type: 'Building', space_type_index: String(b.n), building_number: b.n, ...(built ? { built_year: built } : {}), ...(heat ? { heated_area_sq_ft: heat } : {}) },
          { space_type: [[r, 'bld_num']], space_type_index: [[r, 'bld_num']], building_number: [[r, 'bld_num']], built_year: [[r, 'date_erected']], heated_area_sq_ft: [[r, 'heat_ar']] });
        rel('property_has_layout', prop, L);
        if (Object.keys(b.structure).length || b.stories) {
          const s = structureOf(b);
          rel('layout_has_structure', L, bent(`structure_${b.n}`, s.obj, s.from));
        }
        if (hasUtility(b)) rel('layout_has_utility', L, bent(`utility_${b.n}`, { ...nulls(UTILITY_REQUIRED), ...b.utility }, b.utilityFrom));
        rooms(b, L, 'layout_has_layout', `${b.n}.`);
      }
      if (solar) rel('property_has_utility', prop, bent('utility', { ...nulls(UTILITY_REQUIRED), ...solarFields }, solarFrom));
    }
    const counter = {};
    for (const x of extras) {
      counter[x.type] = (counter[x.type] || 0) + 1;
      rel('property_has_layout', prop, layout({ space_type: x.type, space_type_index: `${counter[x.type]}`, is_finished: false, is_exterior: x.exterior, ...x.fields },
        { space_type: [[x.row, 'cd']], space_type_index: [[x.row, 'count']], is_exterior: [[x.row, 'cd']], ...Object.fromEntries(Object.keys(x.fields).map((f) => [f, [[x.row, 'cd']]])) }));
    }
    bump(stats, 'layouts_written', li);
  }

  // parcel shapes (hcad-parcels capture): one geometry per outer ring, linked from the Seed's parcel, citing Parcels.zip
  if (pcap) {
    const greq = sourceRequest(pcap.source.request.url);
    const recordShape = recorder(map, pcap, PARCELS);
    geometriesOf(pcap, id, stats).forEach(({ polygon, from }, i) => {
      const name = `geometry_${i + 1}`;
      entities.push({ name, obj: { source_http_request: greq, polygon } });
      recordShape(name, { polygon }, { polygon: [from] });
      rel('parcel_has_geometry', 'parcel', name);
    });
  }

  return { ...linkRequests(entities, relationships, seedLink), stats };
}

export async function handler(ctx) {
  if (!ctx.input.parcel || !ctx.input.parcel.parcel_identifier) throw new Error('input has no parcel.json with a parcel_identifier');
  const pid = ctx.input.parcel && ctx.input.parcel.parcel_identifier;
  const listed = ((ctx.input.captures && ctx.input.captures.captures) || []).map((c) => c.name);
  if (!listed.includes(SOURCE)) throw new Error(`captures.json lists no ${SOURCE}`);
  const cap = JSON.parse(await ctx.readCapture(SOURCE));
  if (cap.parcel_identifier !== pid) throw new Error(`capture ${SOURCE} is for ${cap.parcel_identifier}, not ${pid}`);
  // The Seed's parcel is linked to its request. The Seed's address (unnormalized_address) is no class of the County
  // group since lexicon #238: it stays in the Seed only.
  const seedLink = { names: ['parcel'], request: ctx.input.source_http_request || null };
  let pcap = null;
  if (listed.includes(PARCELS)) {
    pcap = JSON.parse(await ctx.readCapture(PARCELS));
    if (pcap.parcel_identifier !== pid) throw new Error(`capture ${PARCELS} is for ${pcap.parcel_identifier}, not ${pid}`);
  }
  let ecap = null;
  if (listed.includes(EXEMPT)) {
    ecap = JSON.parse(await ctx.readCapture(EXEMPT));
    if (ecap.parcel_identifier !== pid) throw new Error(`capture ${EXEMPT} is for ${ecap.parcel_identifier}, not ${pid}`);
  }
  let bcap = null;
  if (listed.includes(BUILDINGS)) {
    bcap = JSON.parse(await ctx.readCapture(BUILDINGS));
    if (bcap.parcel_identifier !== pid) throw new Error(`capture ${BUILDINGS} is for ${bcap.parcel_identifier}, not ${pid}`);
  }
  const { entities, relationships, stats } = buildGroup(cap, pid, {}, seedLink, ctx.map || null, pcap, ecap, bcap);
  // `elephant-cli transform` stages no Seed: the handler writes the parcel entity the group links (the input's parcel.json,
  // unchanged), so every parcel_identifier in the group is the input's.
  await ctx.writeJson('parcel', ctx.input.parcel);
  for (const e of entities) await ctx.writeJson(e.name, e.obj);
  for (const r of relationships) await ctx.writeRelationship(r);
  if (ctx.logger && ctx.logger.info) ctx.logger.info(JSON.stringify({ parcel: pid, stats }));
}
