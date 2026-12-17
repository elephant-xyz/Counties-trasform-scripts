#!/usr/bin/env node
// Maricopa County, AZ: the Assessor's free bulk files -> lexicon per-property directories
// (Seed + County data groups; output contract: build-county-transform/reference/output-contract.md).
//
// Sources: repair/maricopa-az/source/*.zip, one GET each of the ArcGIS item data URL
// (https://www.arcgis.com/sharing/rest/content/items/<item>/data, owner MaricopaAssessorGIS, access public),
// with receipts; prepared into parquet by ./prepare.mjs (sha256 checked against the receipts there).
//   Secured Master      (936bbba5...) one row per parcel: situs, values, use code, lot, subdivision, last deed
//   Residential Master  (e22983d4...) residential components: stories, walls, roof, living area, year built
//   Sales Affidavits    (f3484c72...) the LAST recorded sale affidavit of a parcel (one row per parcel)
//   (2026-11-26) the Secured Master's last deed is a second sale when it is later than the affidavit, or the
//   only sale when there is no affidavit; see the Sales block in transformParcel.
//   Parcels shapefile   (c937f173...) one polygon per APN
//   (2026-11-30) Parcel_Data_View FeatureServer/0 (live layer, ParcelValuationYear 2026): a second tax record
//   (tax_2, tax year 2026) next to the Secured Master's 2027 one. Fetched by
//   repair/maricopa-az/scripts/fetch-pdv2026.mjs in OBJECTID pages of 2,000 into source/pdv2026/; each tax_2
//   cites the GET of the page its row came from (request_identifier: the row's APN).
// Provenance: every entity cites the GET of the file its fields came from; request_identifier is that row's
// key in the file: the APN (FolioKey / ParcelNumber / PARCELNUMBER / APN) or "<APN>:<deed number>" for a sale.
//
// Not written (see findings.md): owner and mailing names (taxpayer names; people), grantor / grantee people,
// rental registration, commercial / apartment components, valuation history (the file holds one tax year).
//
// Usage: node transform.mjs <source dir (repair/maricopa-az/source) or a file in it> <out-dir>
//          [--sample N | --pins a,b,c | --pins-file f]
import { existsSync, mkdirSync, rmSync, readFileSync, statSync, promises as fsp } from 'node:fs';
import { dirname, resolve } from 'node:path';
process.env.UV_THREADPOOL_SIZE ??= '16';
import { DuckDBInstance } from '@duckdb/node-api';
import { link, propertyCore } from '../engine.mjs';

const MANIFEST_URL = 'https://lexicon.elephant.xyz/api/manifest';
// Valuation year of the Secured Master (modified 2026-11-18). The live Parcel_Data_View layer carries
// ParcelValuationYear 2026; the file's limited property values are 5% above those (the LPV growth cap),
// so the file is the next tax year's roll (findings.md "Tax year").
export const TAX_YEAR = 2027;
// Parcel_Data_View ParcelValuationYear: the current (2026) tax year's values.
export const PDV_TAX_YEAR = 2026;

// The captured request: ArcGIS query URL -> lexicon form (url has no query string).
export function sourceRequest(sourceUrl) {
  const u = new URL(sourceUrl); const mv = {};
  for (const [k, v] of u.searchParams) (mv[k] ??= []).push(v);
  return { method: 'GET', url: `${u.origin}${u.pathname}`, multiValueQueryString: mv };
}
const reqCache = new Map();
const pageRequest = (url) => { let r = reqCache.get(url); if (!r) { r = sourceRequest(url); reqCache.set(url, r); } return r; };

const str = (v) => { if (v == null) return null; const t = String(v).replace(/\s+/g, ' ').trim(); return t || null; };
const int = (v) => { const s = str(v); if (s == null || !/^-?\d+(\.0+)?$/.test(s)) return null; return Number.parseInt(s, 10); };
const money = (v) => { const s = str(v); if (s == null || !/^-?\d+(\.\d+)?$/.test(s)) return null; return Math.round(Number(s) * 100) / 100; };
const mmddyyyy = (v) => { const m = str(v)?.match(/^(\d{2})(\d{2})(\d{4})$/); if (!m) return null; const d = `${m[3]}-${m[1]}-${m[2]}`; return isDate(d) ? d : null; };
const isDate = (d) => { const t = new Date(`${d}T00:00:00Z`); return !Number.isNaN(t.getTime()) && t.toISOString().slice(0, 10) === d && d >= '1850-01-01' && d <= new Date().toISOString().slice(0, 10); };

// ---------- code tables ----------
// Property Use Code (PUC): Arizona Department of Revenue Property Use Code Manual
// (https://azdor.gov/sites/default/files/2023-03/PROPERTY_useCodeManual.pdf). Digits 1-2 = use, 3 = subtype.
// 85xx (55,707 parcels, nearly all RESIDENTIAL with living area) is "unassigned" in that manual: usage only.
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

// Residential Master ExteriorWallMaterial -> [exterior_wall_material_primary, primary_framing_material].
export const WALL = {
  FS: ['Stucco', 'Wood Frame'], FW: [null, 'Wood Frame'], BP: ['Concrete Block', 'Concrete Block'], BS: ['Stucco', 'Concrete Block'],
  SB: ['Concrete Block', 'Concrete Block'], BK: ['Brick', 'Masonry'], FB: ['Brick', 'Wood Frame'], AD: ['Adobe', 'Masonry'], ST: ['Natural Stone', 'Masonry'],
};
// Residential Master RoofMaterial -> [roof_covering_material, roof_material_type]. Asphalt / asbestos shingle /
// roll roofing do not say which shingle; only the material type is written.
export const ROOF = {
  CT: ['Concrete Tile', 'Concrete'], TL: ['Clay Tile', 'Tile'], BU: ['Built-Up Roof', null], SL: ['Natural Slate', 'Stone'],
  AS: [null, 'Shingle'], AB: [null, 'Shingle'], WO: [null, 'Wood'], MT: [null, 'Metal'], GA: [null, 'Metal'], CO: [null, 'Metal'], RL: [null, null],
};
// Deed type codes in the Assessor files. Only the codes whose meaning is certain are mapped; the rest
// (JC, JD, BB, PL, D, ...) have no published code table and stay unmapped (counted).
export const DEED = { WD: 'Warranty Deed', SD: 'Special Warranty Deed', QD: 'Quitclaim Deed', QC: 'Quitclaim Deed', TD: "Trustee's Deed" };

// Grantee -> company only when clearly an organisation (as cook-il). People are not written.
const ORG = /\b(L ?L ?C|INC|CORP|CORPORATION|CO|COMPANY|L ?P|LLP|LTD|TRUST|TRUSTEES?|BANK|ASSN|ASSOC|ASSOCIATION|REALTY|HOLDINGS?|PROPERTIES|PROPERTY|DEVELOPMENT|MANAGEMENT|MGMT|GROUP|ENTERPRISES?|PARTNERS|PARTNERSHIP|CHURCH|FOUNDATION|AUTHORITY|DISTRICT|CITY OF|TOWN OF|COUNTY|STATE OF|SCHOOL|UNIVERSITY|HOSPITAL|FUND|SERVICES|NATIONAL|MORTGAGE|FEDERAL|INVESTMENTS?|CAPITAL|VENTURES?|HOMES|BUILDERS?)\b/;
export const isOrg = (s) => !!s && ORG.test(s.toUpperCase());

const STRUCT_NULLS = ['architectural_style_type', 'attachment_type', 'exterior_wall_material_primary', 'exterior_wall_material_secondary', 'exterior_wall_condition', 'exterior_wall_insulation_type', 'flooring_material_primary', 'flooring_material_secondary', 'subfloor_material', 'flooring_condition', 'interior_wall_structure_material', 'interior_wall_surface_material_primary', 'interior_wall_surface_material_secondary', 'interior_wall_finish_primary', 'interior_wall_finish_secondary', 'interior_wall_condition', 'roof_covering_material', 'roof_underlayment_type', 'roof_structure_material', 'roof_design_type', 'roof_condition', 'roof_age_years', 'gutters_material', 'gutters_condition', 'roof_material_type', 'foundation_type', 'foundation_material', 'foundation_waterproofing', 'foundation_condition', 'ceiling_structure_material', 'ceiling_surface_material', 'ceiling_insulation_type', 'ceiling_height_average', 'ceiling_condition', 'exterior_door_material', 'interior_door_material', 'window_frame_material', 'window_glazing_type', 'window_operation_type', 'window_screen_material', 'primary_framing_material', 'secondary_framing_material', 'structural_damage_indicators'];
const LOT_NULLS = ['lot_length_feet', 'lot_width_feet', 'landscaping_features', 'view', 'fencing_type', 'fence_height', 'fence_length', 'driveway_material', 'driveway_condition', 'lot_condition_issues'];

/** GeoJSON (lon/lat) -> outer rings as lexicon polygons, 7 decimals. */
export function outerRings(gj) {
  if (!gj) return [];
  const g = JSON.parse(gj);
  const polys = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
  const r7 = (x) => Math.round(x * 1e7) / 1e7;
  return polys.map((p) => p[0]).filter((ring) => ring && ring.length >= 4).map((ring) => ring.map(([lon, lat]) => ({ latitude: r7(lat), longitude: r7(lon) })));
}

// ---------- one parcel ----------
/** s: secured row; r: residential row or null; sale: affidavit row or null; geo: geom row or null;
 *  v26: Parcel_Data_View row (2026 values, with page_url) or null. */
export function transformParcel(s, r, sale, geo, req, groups, v26 = null) {
  const files = {}; const county = {}; const seed = {};
  const stats = { structure: 0, sale: null, roll: null, deed_types: null, company: 0, geometry: 0, unmapped_puc: null, address: false, tax: 0, tax_2026: 0, lot: 0 };
  const rel = (name, from, to) => { files[name] = { from: link(from), to: link(to) }; return link(name); };
  const apn = s.FolioKey;
  const base = { source_http_request: req.secured, request_identifier: apn };

  const c = classify(s.PUC, str(s.PropertyType));
  if (c.property_type === 'LandParcel' && c.property_usage_type == null) stats.unmapped_puc = str(s.PUC) ?? 'blank';
  const yr = int(s.ConstrYear); const living = int(s.LivingArea); const nu = int(s.NumUnits); const impr = money(s.ImprovementValue);
  const property = {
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
  };

  const street = str(s.SitusAddress); const unit = str(s.SitusUnitNumber)?.replace(/^#\s*/, '') || null;
  const city = str(s.SitusCity)?.toUpperCase() ?? null; const zip = str(s.SitusPostalCode)?.match(/^\d{5}/)?.[0] ?? null;
  const address = street ? {
    unnormalized_address: `${street}${unit ? ` #${unit}` : ''}${city ? `, ${city}` : ''}, AZ${zip ? ` ${zip}` : ''}`,
    state_code: 'AZ', country_code: 'US',
    ...(city && /^[A-Z\s\-']+$/.test(city) ? { city_name: city } : {}), ...(zip ? { postal_code: zip } : {}), ...(unit ? { unit_identifier: unit } : {}),
  } : {};
  if (str(s.Lot)) address.lot = str(s.Lot);
  if (str(s.Parcel_Block)) address.block = str(s.Parcel_Block);
  stats.address = !!street;
  propertyCore({ files, seed, county, base, parcelId: apn, property, address });

  // Tax: the Secured Master's one valuation year.
  const land = money(s.LandValue), fcv = money(s.FCV), alpv = money(s.AssessedLPV);
  if (fcv != null || land != null || impr != null) {
    files['tax_1.json'] = {
      ...base, tax_year: TAX_YEAR, property_land_amount: land, property_building_amount: impr,
      ...(fcv != null && fcv >= 0 ? { property_market_value_amount: fcv } : {}),
      ...(alpv != null && alpv >= 0 ? { property_assessed_value_amount: alpv } : {}),
      monthly_tax_amount: null, period_start_date: null, period_end_date: null,
    };
    county.property_has_tax = [rel('relationship_property_tax_1.json', 'property.json', 'tax_1.json')];
    stats.tax = 1;
  }
  // Tax 2026: the live Parcel_Data_View row (same field meanings: FCV, assessed LPV, land and improvement FCV).
  if (v26 && Number(v26.ParcelValuationYear) === PDV_TAX_YEAR) {
    const land26 = money(v26.LandFullCashValue), impr26 = money(v26.ImprovementFullCashValue);
    const fcv26 = money(v26.FullCashValue), alpv26 = money(v26.AssessedLimitedPropertyValue);
    if (fcv26 != null || land26 != null || impr26 != null) {
      files['tax_2.json'] = {
        source_http_request: pageRequest(v26.page_url), request_identifier: v26.APN,
        tax_year: PDV_TAX_YEAR, property_land_amount: land26, property_building_amount: impr26,
        ...(fcv26 != null && fcv26 >= 0 ? { property_market_value_amount: fcv26 } : {}),
        ...(alpv26 != null && alpv26 >= 0 ? { property_assessed_value_amount: alpv26 } : {}),
        monthly_tax_amount: null, period_start_date: null, period_end_date: null,
      };
      (county.property_has_tax ??= []).push(rel('relationship_property_tax_2.json', 'property.json', 'tax_2.json'));
      stats.tax_2026 = 1;
    }
  }

  // Lot: Total_Square_Feet is the parcel's land area (matches the GIS lot size, findings.md).
  const sqft = int(s.TotalSqFt);
  if (sqft > 0) {
    const ac = sqft / 43560;
    files['lot.json'] = { ...base, ...Object.fromEntries(LOT_NULLS.map((k) => [k, null])), lot_area_sqft: sqft, lot_size_acre: Math.round(ac * 1e6) / 1e6, lot_type: ac > 0.25 ? 'GreaterThanOneQuarterAcre' : 'LessThanOrEqualToOneQuarterAcre' };
    county.property_has_lot = rel('relationship_property_lot.json', 'property.json', 'lot.json');
    stats.lot = 1;
  }

  // Structure: Residential Master.
  if (r) {
    const code = (v) => str(v)?.match(/^([A-Z]{2}) - /)?.[1] ?? null;
    const [wall, frame] = WALL[code(r.ExteriorWallMaterial)] ?? [null, null];
    const [cover, rtype] = ROOF[code(r.RoofMaterial)] ?? [null, null];
    const stories = int(r.StoryCount);
    files['structure.json'] = {
      source_http_request: req.residential, request_identifier: r.ParcelNumber,
      ...Object.fromEntries(STRUCT_NULLS.map((k) => [k, null])),
      exterior_wall_material_primary: wall, primary_framing_material: frame, roof_covering_material: cover, roof_material_type: rtype,
      ...(stories > 0 ? { number_of_stories: stories } : {}),
    };
    county.property_has_structure = [rel('relationship_property_structure.json', 'property.json', 'structure.json')];
    stats.structure = 1;
  }

  // Sales (2026-11-26, user: "add Maricopa roll deeds"): the last recorded sale affidavit, plus the Secured
  // Master's last deed (Deed_Number / Deed_Date / Deed_Type) when it is a different, later transfer, or the
  // parcel has no affidavit at all (854,939 parcels). PL (plat recordings, not transfers) is skipped. A roll
  // deed takes the roll's Sale_Price only when Sale_Date (MMYYYY) is the deed's month. Oldest sale first.
  const sales = [];
  if (sale) {
    const date = mmddyyyy(sale.DEEDDATE_MMDDYYYY);
    if (!date) stats.sale = 'no_valid_deed_date';
    else sales.push({ src: req.sales, doc: str(sale.DEEDNUMBER), date, price: money(sale.SALEPRICE), type: str(sale.DEEDTYPE), buyer: str(sale.GRANTEEOWNERNAME) });
  }
  const rdate = mmddyyyy(s.DeedDate), rdoc = str(s.DeedNumber), rtype = str(s.DeedType);
  if (!rdate) stats.roll = 'no_valid_deed_date';
  else if (rtype === 'PL') stats.roll = 'plat_skipped';
  else {
    const a = sales[0]; const nz = (x) => (x ?? '').replace(/^0+/, '');
    if (a && (a.date === rdate || (rdoc && a.doc && nz(rdoc).endsWith(nz(a.doc))))) stats.roll = 'same_as_affidavit';
    else if (a && rdate < a.date) stats.roll = 'older_than_affidavit';
    else {
      const sd = str(s.SaleDate); const sp = money(s.SalePrice);
      const price = sd && sd.length === 6 && `${sd.slice(2)}-${sd.slice(0, 2)}` === rdate.slice(0, 7) ? sp : null;
      sales.push({ src: req.secured, doc: rdoc, date: rdate, price, type: rtype, buyer: str(s.OwnerName) });
      stats.roll = a ? 'added_second' : 'added_only';
    }
  }
  sales.forEach((x, i) => {
    const n = i + 1; const sh = `sales_history_${n}.json`;
    const sreq = { source_http_request: x.src, request_identifier: `${apn}:${x.doc ?? ''}` };
    files[sh] = { ...sreq, ownership_transfer_date: x.date, ...(x.price > 0 ? { purchase_price_amount: x.price } : {}) };
    (county.property_has_sales_history ??= []).push(rel(`relationship_property_sales_history_${n}.json`, 'property.json', sh));
    const dt = DEED[x.type ?? ''];
    (stats.deed_types ??= []).push(dt ? 'mapped' : `unmapped:${x.type ?? 'blank'}`);
    if (x.doc || dt) {
      files[`deed_${n}.json`] = { ...sreq, ...(x.doc ? { instrument_number: x.doc } : {}), ...(dt ? { deed_type: dt } : {}) };
      (county.sales_history_has_deed ??= []).push(rel(`relationship_sales_history_deed_${n}.json`, sh, `deed_${n}.json`));
    }
    if (isOrg(x.buyer)) {
      files[`company_${n}.json`] = { ...sreq, name: x.buyer, sunbiz_document_number: null };
      (county.sales_history_has_company ??= []).push(rel(`relationship_sales_history_company_${n}.json`, sh, `company_${n}.json`));
      stats.company++;
    }
  });
  if (sales.length) stats.sale = `written_${sales.length}`;

  // Geometry: parcel polygon(s).
  if (geo) {
    const rings = outerRings(geo.gj);
    if (rings.length) {
      county.parcel_has_geometry = rings.map((polygon, i) => {
        files[`geometry_${i + 1}.json`] = { source_http_request: req.parcels, request_identifier: geo.APN, polygon };
        return rel(`relationship_parcel_geometry_${i + 1}.json`, 'parcel.json', `geometry_${i + 1}.json`);
      });
      stats.geometry = rings.length;
    }
  }

  files[`${groups.seed}.json`] = { label: 'Seed', relationships: seed };
  files[`${groups.county}.json`] = { label: 'County', relationships: county };
  return { files, stats };
}

// ---------- main ----------
if (process.argv[1] === import.meta.filename) {
  const [srcArg, out, ...rest] = process.argv.slice(2);
  if (!srcArg || !out) { console.error('usage: node transform.mjs <source-dir> <out-dir> [--sample N | --pins a,b]'); process.exit(1); }
  const opt = (k) => (rest.includes(k) ? rest[rest.indexOf(k) + 1] : null);
  let src = resolve(srcArg);
  if (!statSync(src).isDirectory()) src = dirname(src);
  while (!existsSync(`${src}/prepared/secured.parquet`) && dirname(src) !== src) src = dirname(src);
  const P = `${src}/prepared`;
  if (!existsSync(`${P}/secured.parquet`)) throw new Error('no prepared/secured.parquet: run counties/maricopa-az/transforms/maricopa-az/prepare.mjs');
  // 2026 values: required unless --no-2026 (so a full run cannot silently drop tax_2).
  const PDV = `${src}/pdv2026/pdv2026.parquet`;
  const use26 = !rest.includes('--no-2026');
  if (use26 && !existsSync(PDV)) throw new Error('no source/pdv2026/pdv2026.parquet: run counties/maricopa-az/scripts/county/fetch-pdv2026.mjs (then --prepare), or pass --no-2026');
  const prep = JSON.parse(readFileSync(`${P}/prepare.json`, 'utf8'));
  const get = (z) => ({ method: 'GET', url: prep.sources[z].url });
  const req = { secured: get('Secured_Master.zip'), residential: get('Residential_Master.zip'), sales: get('Sales_Affidavits.zip'), parcels: get('Parcels.zip') };

  const manifest = await (await fetch(MANIFEST_URL)).json();
  const groupCid = (name) => manifest[name]?.ipfsCid ?? (() => { throw new Error(`data group ${name} not in manifest`); })();
  const groups = { seed: groupCid('Seed'), county: groupCid('County') };

  const tmp = `${resolve(out)}.duckdb-tmp`; mkdirSync(tmp, { recursive: true });
  const db = await DuckDBInstance.create(':memory:', { memory_limit: '6GB', temp_directory: tmp, threads: '4' });
  const c = await db.connect();
  const rows = async (sql) => (await c.runAndReadAll(sql)).getRowObjectsJS();
  const pq = (t) => `read_parquet('${P}/${t}.parquet')`;
  await c.run(`create view sec as select * from ${pq('secured')}`);

  let pins;
  if (opt('--pins')) pins = opt('--pins').split(',');
  else if (opt('--pins-file')) pins = readFileSync(opt('--pins-file'), 'utf8').trim().split(',');
  else if (opt('--sample')) {
    const n = Number(opt('--sample'));
    // Varied sample: up to 2 parcels per stratum (deterministic by hash), then fill.
    const strata = [
      `PUC like '01%'`, `PUC like '07%'`, `PUC like '00%'`, `PUC like '02%'`, `PUC like '03%'`, `PUC like '08%'`, `PUC like '85%'`, `PUC like '87%'`,
      `PUC like '1%'`, `PUC like '37%'`, `PUC like '9%'`, `PUC like '4%'`, `PropertyType = 'AG'`, `SitusAddress is null`, `SitusUnitNumber is not null`,
      `FolioKey like '%A' or FolioKey like '%B'`, `FolioKey not in (select APN from ${pq('geom')})`, `FolioKey in (select ParcelNumber from ${pq('residential')})`,
      `FolioKey in (select PARCELNUMBER from ${pq('sales')} where DEEDTYPE not in ('WD','SD'))`, `FolioKey in (select PARCELNUMBER from ${pq('sales')} where regexp_matches(GRANTEEOWNERNAME, '\\bLLC\\b'))`,
      `FolioKey in (select ParcelNumber from ${pq('residential')} where StoryCount = '2')`,
    ];
    const pick = new Set();
    for (const w of strata) {
      if (pick.size >= n) break;
      for (const r of await rows(`select FolioKey from sec where (${w}) order by hash(FolioKey) limit 2`)) if (pick.size < n) pick.add(r.FolioKey);
    }
    for (const r of await rows(`select FolioKey from sec order by hash(FolioKey || 'x') limit ${n}`)) if (pick.size < n) pick.add(r.FolioKey);
    pins = [...pick].sort();
  } else pins = null;

  rmSync(out, { recursive: true, force: true }); mkdirSync(out, { recursive: true });
  const stats = { properties: 0, structures: 0, sales: {}, roll_deeds: {}, deed_type: {}, companies: 0, geometries: 0, parcels_with_geometry: 0, addressless: 0, taxes: 0, taxes_2026: 0, lots: 0, unmapped_puc: {}, ids_not_found: 0 };
  const tally = (o, k) => { o[k] = (o[k] ?? 0) + 1; };
  const write = (s, r, sale, geo, v26) => {
    const { files, stats: st } = transformParcel(s, r, sale, geo, req, groups, v26);
    stats.properties++; stats.structures += st.structure; stats.companies += st.company; stats.taxes += st.tax; stats.taxes_2026 += st.tax_2026; stats.lots += st.lot;
    if (st.sale) tally(stats.sales, st.sale); if (st.roll) tally(stats.roll_deeds, st.roll); for (const d of st.deed_types ?? []) tally(stats.deed_type, d);
    stats.geometries += st.geometry; if (st.geometry) stats.parcels_with_geometry++;
    if (!st.address) stats.addressless++; if (st.unmapped_puc) tally(stats.unmapped_puc, st.unmapped_puc);
    const dir = `${out}/${s.FolioKey}/data`;
    return fsp.mkdir(dir, { recursive: true }).then(() => Promise.all(Object.entries(files).map(([f, v]) => fsp.writeFile(`${dir}/${f}`, JSON.stringify(v)))));
  };
  const byKey = (list, key) => new Map(list.map((x) => [x[key], x]));
  const batch = async (where) => {
    const ss = await rows(`select * from sec where ${where} order by FolioKey`);
    const rr = byKey(await rows(`select * from ${pq('residential')} where ${where.replaceAll('FolioKey', 'ParcelNumber')}`), 'ParcelNumber');
    const sl = byKey(await rows(`select * from ${pq('sales')} where ${where.replaceAll('FolioKey', 'PARCELNUMBER')}`), 'PARCELNUMBER');
    const gg = byKey(await rows(`select APN, gj from ${pq('geom')} where ${where.replaceAll('FolioKey', 'APN')}`), 'APN');
    // one row per APN (the layer has one feature per APN; keep the lowest OBJECTID if it ever repeats)
    const vv = use26 ? byKey((await rows(`select * from read_parquet('${PDV}') where ${where.replaceAll('FolioKey', 'APN')} order by OBJECTID desc`)), 'APN') : new Map();
    const inflight = new Set();
    for (const s of ss) {
      const w = write(s, rr.get(s.FolioKey) ?? null, sl.get(s.FolioKey) ?? null, gg.get(s.FolioKey) ?? null, vv.get(s.FolioKey) ?? null).finally(() => inflight.delete(w));
      inflight.add(w); if (inflight.size >= 256) await Promise.race(inflight);
    }
    await Promise.all(inflight);
    return ss.length;
  };
  const q = (v) => `'${String(v).replace(/'/g, '')}'`;
  if (pins) {
    for (let i = 0; i < pins.length; i += 5000) await batch(`FolioKey in (${pins.slice(i, i + 5000).map(q).join(',')})`);
    stats.ids_not_found = pins.length - stats.properties;
  } else {
    const BATCH = 20000;
    const bounds = (await rows(`select FolioKey from (select FolioKey, row_number() over (order by FolioKey) - 1 as i from sec) where i % ${BATCH} = 0 order by FolioKey`)).map((r) => r.FolioKey);
    for (let i = 0; i < bounds.length; i++) {
      const lo = bounds[i], hi = bounds[i + 1];
      await batch(hi ? `FolioKey >= ${q(lo)} and FolioKey < ${q(hi)}` : `FolioKey >= ${q(lo)}`);
      if (i % 5 === 0) console.error(`${new Date().toISOString()} batch ${i + 1}/${bounds.length}: ${stats.properties} properties`);
    }
  }
  c.closeSync?.();
  rmSync(tmp, { recursive: true, force: true });
  console.log(JSON.stringify({
    source: src, mode: pins ? (opt('--pins') || opt('--pins-file') ? 'pins' : 'sample') : 'full', tax_year: TAX_YEAR, tax_year_2: use26 ? PDV_TAX_YEAR : null, ...stats,
    seed_group: groups.seed, county_group: groups.county,
  }));
}
