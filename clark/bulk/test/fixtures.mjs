// Synthetic fixtures for the Clark raw-source tests: made-up APNs (999xxxxxxxx), streets, legal text and amounts, shaped
// like the Clark County ArcGIS layers (AssessorMapv2 polygons, AccelaPoints roll) and the Assessor parcel detail page.
// No real records.
export const BASE = 'https://maps.example.test/arcgis/rest/services';
export const POLY_LAYER = `${BASE}/GISMO/AssessorMapv2/FeatureServer/1`;
export const ROLL_LAYER = `${BASE}/Accela/AccelaPoints/MapServer/0`;
export const pageUrl = (layer, offset) => `${layer}/query?where=1%3D1&outFields=*&returnGeometry=false&orderByFields=OID&resultOffset=${offset}&resultRecordCount=2000&f=json`;
export const detailUrl = (apn) => `https://maps.example.test/assessor/AssessorParcelDetail/ParcelDetail.aspx?hdnParcel=${apn}&hdnInstance=pcl7`;

/** A clockwise (Esri outer) square ring around (lon, lat). */
export const cwSquare = (lon, lat, d = 0.001) => [[lon, lat], [lon, lat + d], [lon + d, lat + d], [lon + d, lat], [lon, lat]];

export function polygonRow(apn, oid, v = {}) {
  return {
    attributes: { OID: oid, CALC_ACRES: null, ASSR_ACRES: 0.17, Txt_Angle: null, Label_Class: 703, APN: apn, PARCELTYPE: 0, TAX_DIST: '200', Shape__Area: 1, Shape__Length: 1, ...v },
    geometry: { rings: [cwSquare(-115.1, 36.1)] },
  };
}

export function rollRow(apn, oid, v = {}) {
  return {
    attributes: {
      OBJECTID: oid, sourceSeqNumber: 1, parcelNumber: apn, parcelStatus: 'A', legalDesc: 'TEST SUB PLAT BOOK 1 PAGE 2 LOT 3    ',
      primaryParcelFlag: 'Y', isPrimary: 'Y', ownerStatus: 'A', ownerFullName: 'TEST OWNER', improvedValue: 50000, landValue: 20000, exemptValue: 0,
      address: '123 EXAMPLE ST', city: 'LAS VEGAS', state: 'NV', zip: '89101', mailAddress1: '1 MAIL ST', mailCity: 'LAS VEGAS', mailState: 'NV', mailZip: '89101',
      TAX_DIST: '200', ...v,
    },
  };
}

/** A parcel detail page reduced to the spans the handler reads. */
export function detailPage({ apn = '999-00-000-001', price = '250000', month = '3/2021', type = 'R - Recorded Value', rec = 'Mar 15 2021' } = {}) {
  return `<html><body><span id="lblParcel">${apn}</span>
<span id="lblRecDate">${rec}</span>
<span id="lblSalePrice">${price}</span><br />
<span id="lblSaleDate">${month}</span><br />
<span id="lblSaleType">${type}</span></body></html>`;
}
export const NO_RECORD_PAGE = '<html><body> Search By Parcel Number *** No record found for your selection. *** </body></html>';
