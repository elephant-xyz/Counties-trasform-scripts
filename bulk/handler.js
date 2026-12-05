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
// Then every entity and relationship is written (the Seed's address and parcel are linked, never rewritten).

export const config = { timeoutMs: 60000 };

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

function outerRings(geom) {
  const rings = (geom && geom.rings) || [];
  const signed = (r) => r.reduce((s, [x1, y1], i) => { const [x2, y2] = r[(i + 1) % r.length]; return s + (x2 - x1) * (y2 + y1); }, 0);
  return rings.filter((r) => r.length >= 4 && signed(r) > 0).map((r) => r.map(([lon, lat]) => ({ latitude: lat, longitude: lon })));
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
  const base = { source_http_request: rowRequest(row), request_identifier: id };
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
  const noOwner = !!masked;
  const street = masked && masked.includes('situs_address') ? null : [str(a.PHY_ADDR1), str(a.PHY_ADDR2)].filter(Boolean).join(' ') || null;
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
    const rBase = { source_http_request: geometryRequest(r), request_identifier: id };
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
  if (settings.sample_detail || settings.nal_withheld) throw new Error('fl-statewide-parcels: the sample-detail merge and the NAL withheld-owner rule are not ported');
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
  return { entities: { ...b.entities }, relationships, seed: { address: b.seed.address_cid, parcel: b.seed.parcel_cid } };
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
    const s = { source_http_request: req, request_identifier: pid, ownership_transfer_date: d };
    if (price !== null) s.purchase_price_amount = price;
    const sk = `+sale_${i + 1}`;
    ents[sk] = s; added.push(['property_has_sales_history', [prop, sk]]);
    bump(stats, 'sales_written');
    if (hasDeed) {
      const dd = { source_http_request: req, request_identifier: pid, book: norm(r.book), page: norm(r.page) };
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
      rec = { source_http_request: req, request_identifier: pid, tax_year: yr };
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
};

// The County group for one parcel: entities [{name, obj}] (not the Seed's address and parcel) and relationships
// [{type, name, from, to}] in County root order.
export function buildGroup(recipe, caps, pid, stats = {}) {
  const h = recipe.handler;
  const baseStep = BASE_STEPS[h.base.step];
  if (!baseStep) throw new Error(`unknown base step ${h.base.step}`);
  const group = baseStep(caps[h.base.source].records, pid, h.base);
  const cls0 = classes(group);
  const ek = Object.keys(group.entities);
  if (ek.length !== Object.keys(cls0).length || ek.some((c) => !(c in cls0))) throw new Error(`entity without relationship in ${pid}`);
  for (const step of h.overlays || []) {
    const run = OVERLAY_STEPS[step.step];
    if (!run) throw new Error(`unknown overlay step ${step.step}`);
    run(group, recipe, caps, step, pid, stats);
  }
  const cls = { ...cls0, ...classes(group) };
  const name = {}; const counters = {};
  const entities = [];
  for (const [k, e] of Object.entries(group.entities)) {
    if (k === group.seed.parcel) { name[k] = 'parcel'; continue; }
    if (k === group.seed.address) { name[k] = 'address'; continue; }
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
  return { entities, relationships, stats };
}

export async function handler(ctx) {
  const pid = ctx.input.request_identifier;
  const listed = ((ctx.input.captures && ctx.input.captures.captures) || []).map((c) => c.name);
  const caps = {};
  for (const n of listed) caps[n] = JSON.parse(await ctx.readCapture(n));
  const recipe = caps.recipe;
  if (!recipe) throw new Error('captures.json lists no recipe');
  for (const [n, c] of Object.entries(caps)) if (n !== 'recipe' && c.parcel_identifier !== pid) throw new Error(`capture ${n} is for ${c.parcel_identifier}, not ${pid}`);
  const { entities, relationships, stats } = buildGroup(recipe, caps, pid);
  for (const e of entities) await ctx.writeJson(e.name, e.obj);
  for (const r of relationships) await ctx.writeRelationship(r);
  if (ctx.logger && ctx.logger.info) ctx.logger.info(JSON.stringify({ parcel: pid, stats }));
}
