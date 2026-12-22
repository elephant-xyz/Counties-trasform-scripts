// Synthetic, sanitized fixtures (no real owners or mailing addresses): PropertyData lines, True Prodigy
// APPRAISAL_INFO lines and OD_Parcels features in the archived layouts.
import { TP_FIELDS, TP_IMPROVEMENT_FIELDS, TP_DETAIL_FIELDS, TP_ATTR_FIELDS } from '../handler.js';

export const PD_HEADER = 'RP|Appraisal_Year|Account_Num|Record_Type|Sequence_No|PIDN|Owner_Name|Owner_Address|Owner_CityState|Owner_Zip|Owner_Zip4|Owner_CRRT|Situs_Address|Property_Class|TAD_Map|MAPSCO|Exemption_Code|State_Use_Code|LegalDescription|Notice_Date|County|City|School|Num_Special_Dist|Spec1|Spec2|Spec3|Spec4|Spec5|Deed_Date|Deed_Book|Deed_Page|Land_Value|Improvement_Value|Total_Value|Garage_Capacity|Num_Bedrooms|Num_Bathrooms|Year_Built|Living_Area|Swimming_Pool_Ind|ARB_Indicator|Ag_Code|Land_Acres|Land_SqFt|Ag_Acres|Ag_Value|Central_Heat_Ind|Central_Air_Ind|Structure_Count|From_Accts|Appraisal_Date|Appraised_Value|GIS_Link|Instrument_No|Overlap_Flag|Gross_Building_Area|Total_Net_Rentable_Area';
const COLS = PD_HEADER.split('|');
const PD_DEFAULTS = { Appraisal_Year: '2026', Owner_CityState: 'SAMPLE CITY ,  TX', Owner_Zip: '76000', Owner_Zip4: '0000', Deed_Date: '1900-12-31', Deed_Book: '0000000', Deed_Page: '0000000', Instrument_No: '00000000000000', Year_Built: '0', Living_Area: '0', Ag_Value: '0', Appraisal_Date: '2026-01-01', Swimming_Pool_Ind: 'N', Gross_Building_Area: '0.00', Total_Net_Rentable_Area: '0.00' };
export const pdLine = (o) => COLS.map((c) => (o[c] ?? PD_DEFAULTS[c] ?? '')).join('|');

export function tpLine(o) {
  const buf = Array(9923).fill(' ');
  for (const [k, v] of Object.entries(o)) {
    const [s, l] = TP_FIELDS[k];
    const t = k === 'prop_id' || k === 'sup_num' ? String(v).padStart(l, '0') : String(v);
    for (let i = 0; i < Math.min(l, t.length); i++) buf[s - 1 + i] = t[i];
  }
  return buf.join('');
}

// True Prodigy improvement lines (files #7, #8, #9): numeric id fields zero-padded, as TAD writes them
const fixed = (fields, width) => (o) => {
  const buf = Array(width).fill(' ');
  for (const [k, v] of Object.entries(o)) {
    const [s, l] = fields[k];
    const t = /(_id|prop_id|_yr|yr_built|_area)$/.test(k) ? String(v).padStart(l, '0') : String(v);
    for (let i = 0; i < Math.min(l, t.length); i++) buf[s - 1 + i] = t[i];
  }
  return buf.join('');
};
export const impLine = fixed(TP_IMPROVEMENT_FIELDS, 112);
export const detLine = fixed(TP_DETAIL_FIELDS, 622);
export const attrLine = fixed(TP_ATTR_FIELDS, 88);

const LAYER = 'https://tad.newedgeservices.com/arcgis/rest/services/OD_TAD/OD_Parcels/MapServer/0';
export const PAGE_URL = `${LAYER}/query?where=OBJECTID+%3E%3D+1+AND+OBJECTID+%3C%3D+2000&outFields=OBJECTID%2CTAXPIN&returnGeometry=true&outSR=4326&f=json`;
// clockwise square (an Esri outer ring)
export const square = (x, y, d = 0.001) => [[x, y], [x, y + d], [x + d, y + d], [x + d, y], [x, y]];
export const feature = (pin, rings, oid = 1) => ({ page: 'pages/page-0000', request: { method: 'GET', url: PAGE_URL }, attributes: { OBJECTID: oid, TAXPIN: pin }, geometry: { rings } });

export const SOURCE = {
  property_data: { request: { method: 'GET', url: 'https://www.tad.org/content/data-download/PropertyData%28Delimited%29.ZIP' }, member: 'PropertyData(Delimited).txt' },
  appraisal_info: { request: { method: 'GET', url: 'https://www.tad.org/content/data-download/000_Tarrant_All_Taxing_Units.zip' }, member: '2026-11-30_2026_APPRAISAL_INFO.TXT' },
  improvement_info: { request: { method: 'GET', url: 'https://www.tad.org/content/data-download/000_Tarrant_All_Taxing_Units.zip' }, member: '2026-11-30_2026_APPRAISAL_IMPROVEMENT_INFO.TXT' },
  improvement_detail: { request: { method: 'GET', url: 'https://www.tad.org/content/data-download/000_Tarrant_All_Taxing_Units.zip' }, member: '2026-11-30_2026_APPRAISAL_IMPROVEMENT_DETAIL.TXT' },
  improvement_detail_attr: { request: { method: 'GET', url: 'https://www.tad.org/content/data-download/000_Tarrant_All_Taxing_Units.zip' }, member: '2026-11-30_2026_APPRAISAL_IMPROVEMENT_DETAIL_ATTR.TXT' },
};
// imp: {info, detail, attr} objects for the improvement files; omitted: the input has no improvement records (older zips)
export function caps(pid, pdRows, tpRows = [], features = [], imp = null) {
  const impRecords = imp ? { improvement_info: { rows: (imp.info || []).map(impLine) }, improvement_detail: { rows: (imp.detail || []).map(detLine) }, improvement_detail_attr: { rows: (imp.attr || []).map(attrLine) } } : {};
  return {
    cama: { parcel_identifier: pid, source: SOURCE, records: { property_data: { header: PD_HEADER, rows: pdRows.map(pdLine) }, appraisal_info: { rows: tpRows.map(tpLine) }, ...impRecords } },
    'gis-parcels': { parcel_identifier: pid, source: { request: { method: 'GET', url: LAYER } }, records: features },
  };
}
