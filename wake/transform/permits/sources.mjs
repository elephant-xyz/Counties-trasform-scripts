// Source mappings for the new Wake County, NC permit sources (Track B). Each mapper returns
// { pin, number, id, request, type, action, status, applied, issued, finaled, fee, jurisdiction } or { skip: reason }.
// Contractor, owner and mailing fields are never read.
const fmtNY = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' });
// ArcGIS epoch ms: a date-only value is stored as UTC midnight, a timestamp as an instant (Eastern time) -- as the
// published Raleigh transform reads its layer.
export const rDay = (ms) => (!Number.isFinite(ms) ? null : ms % 86400000 === 0 ? new Date(ms).toISOString().slice(0, 10) : fmtNY.format(new Date(ms)));
export const str = (v) => (v == null ? null : String(v).replace(/\s+/g, ' ').trim() || null);
export const reqFromUrl = (url) => { const u = new URL(url); const mv = {}; for (const [k, v] of u.searchParams) (mv[k] ??= []).push(v); return { method: 'GET', url: `${u.origin}${u.pathname}`, multiValueQueryString: mv }; };

// ---------- 1. Wake County "Wake County Building Permits" (CC BY 4.0) ----------
const W_STATUS = {
  Complete: 'Completed', Issued: 'Permitted',
  'In Review': 'Planned', Submitted: 'Planned', 'Submitted - Online': 'Planned', 'Application Incomplete': 'Planned', Approved: 'Planned',
  'On Hold': 'OnHold', 'On Hold - Customer Action Required': 'OnHold', 'Stop Work Order': 'OnHold',
  Withdrawn: 'Cancelled', Void: 'Cancelled', Denied: 'Cancelled', Disapproved: 'Cancelled', Revoked: 'Cancelled', Abandoned: 'Cancelled',
  // Expired, Inactive, Under Violation: no lexicon status
};
const W_TYPE = {
  'Residential Building|New One- and Two-Family Dwelling': ['ResidentialConstruction', 'New'],
  'Residential Building|Modular Home': ['ResidentialConstruction', 'New'],
  'Residential Building|Duplex': ['ResidentialConstruction', 'New'],
  'Residential Building|House Moved On': ['StructureMove', null],
  'Residential Accessory Building Structure|Alteration': ['ResidentialConstruction', 'Alteration'],
  'Residential Accessory Building Structure|Accessory Building': ['ResidentialConstruction', null],
  'Residential Accessory Building Structure|Pool': ['PoolSpaInstallation', null],
  'Residential Accessory Building Structure|Pool, Spa & Hot Tub': ['PoolSpaInstallation', null],
  'Residential Accessory Building Structure|Addition': ['BuildingAddition', 'Addition'],
  'Residential Accessory Building Structure|Fence/Wall': ['Fencing', null],
  'Residential Accessory Building Structure|Deck': ['ResidentialConstruction', null],
  'Commercial Building|New Building or Addition': ['CommercialConstruction', null], // names two actions
  'Commercial Building|Building Renovation or Repair': ['CommercialConstruction', null],
  'Commercial Building|Multi Family': ['ResidentialConstruction', null],
  'Commercial Building|WCPSS/County Projects': ['CommercialConstruction', null],
  'Commercial Building|Public Pool': ['PoolSpaInstallation', null],
  'Commercial Building|Non-Building – Fences, Walls, Signs, Awnings': [null, null], // four kinds of work in one class
  'Manufactured Home Permit|New and Replacement': ['MobileHomeRV', null],
  'Manufactured Home Permit|Repair, Alteration, or Addition': ['MobileHomeRV', null],
  'Demolition Permit|Residential': ['Demolition', 'Remove'],
  'Demolition Permit|Commercial': ['Demolition', 'Remove'],
};
export function wakeCounty(a, requestUrl) {
  const num = str(a.PERMIT_NUMBER); if (!num) return { skip: 'no_permit_number' };
  const k = `${str(a.PERMIT_TYPE)}|${str(a.WORK_CLASS)}`; const tm = W_TYPE[k];
  return {
    pin: str(a.PIN), number: num, id: num, request: reqFromUrl(requestUrl), type: tm ? tm[0] : null, action: tm ? tm[1] : null, unmappedType: tm ? null : k,
    status: W_STATUS[str(a.PERMIT_STATUS) ?? ''] ?? null, applied: rDay(a.APPLICATION_DATE), issued: rDay(a.ISSUE_DATE), finaled: rDay(a.FINALED_DATE),
    fee: Number.isFinite(a.TOTAL_FEE_AMOUNT) ? a.TOTAL_FEE_AMOUNT : null, jurisdiction: str(a.DISTRICT) ?? 'unknown', authority: 'wake_county',
  };
}

// ---------- 2. City of Raleigh "Permits Other Than Buildings" (trade permits) ----------
const R_STATUS = { Occupancy: 'Completed', 'Permit Finaled': 'Completed', 'Permit Issued': 'Permitted', 'In Review': 'Planned', 'Application Accepted': 'Planned', 'Fees/Payment': 'Planned' };
const family = (c) => (/^Residential$/i.test(c ?? '') ? 'ResidentialConstruction' : /^(Non-Residential|Commercial)$/i.test(c ?? '') ? 'CommercialConstruction' : 'GeneralBuilding');
export function raleighTradeType(a) {
  const t = (str(a.permittype) ?? '').toUpperCase(), w = str(a.workclass) ?? '';
  if (/DEMOLITION/.test(t) || str(a.permittypemapped) === 'Demolition') return ['Demolition', 'Remove'];
  if (/ELECTRICAL/.test(t)) return [/^Photovoltaic/i.test(w) ? 'Solar' : 'Electrical', null];
  if (/MECHANICAL/.test(t)) return [/^Fuel Piping/i.test(w) ? 'GasInstallation' : 'MechanicalHVAC', null];
  if (/PLUMBING/.test(t)) return ['Plumbing', null];
  if (/FIRE PROTECTION/.test(t)) return ['FireProtectionSystem', null];
  if (/RIGHT OF WAY/.test(t)) return [/^Driveway/i.test(w) ? 'DrivewayPermit' : 'RightOfWayPermit', null];
  if (/LAND DISTURB/.test(t)) return ['SiteDevelopment', null];
  if (/UTILITY WATER\/SEWER/.test(t)) return ['UtilitiesConnection', null];
  if (/^DSINSP - BUILDING/.test(t)) return [family(str(a.permitclassmapped)), null];
  return [null, null]; // zoning, sign, flood plain, stub, stormwater, watercourse buffer, urban forestry, watershed
}
export function raleighTrade(a, requestUrl) {
  const num = str(a.permitnum); if (!num) return { skip: 'no_permit_number' };
  const [type, action0] = raleighTradeType(a);
  const w = str(a.workclass) ?? '';
  const action = action0 ?? (str(a.workclassmapped) === 'New' ? 'New' : /^Change Out/i.test(w) ? 'Replacement' : null);
  let status = R_STATUS[str(a.statuscurrentmapped) ?? ''] ?? null;
  if (!status && /^(Withdrawn)$/i.test(str(a.statuscurrent) ?? '')) status = 'Cancelled';
  if (!status && /^On Hold$/i.test(str(a.statuscurrent) ?? '')) status = 'OnHold';
  // permitnum is unique only together with permittype (legacy numbers restart per trade): both form the identifier
  return {
    pin: str(a.pin), number: num, id: `${num}|${str(a.permittype)}`, request: reqFromUrl(requestUrl), type, action, status,
    applied: null, issued: rDay(a.issueddate), finaled: null, fee: null, jurisdiction: 'Raleigh', authority: 'raleigh',
  };
}

// ---------- 3. Town of Holly Springs "Building Permits Issued by Month" (XLSX, DocumentCenter) ----------
const HS_TYPE = {
  'HVAC Changeout': ['MechanicalHVAC', 'Replacement'], 'Water Heater Changeout': ['Plumbing', 'Replacement'],
  'Electrical Single Trade': ['Electrical', null], 'Plumbing Single Trade': ['Plumbing', null], 'Mechanical Single Trade': ['MechanicalHVAC', null],
  'New Home Construction: Single Family/Duplex/Townhomes': ['ResidentialConstruction', 'New'],
  'Building Construction - Residential': ['ResidentialConstruction', null], 'Building Construction - Non-Residential': ['CommercialConstruction', null],
  'New Non-Residential Building': ['CommercialConstruction', 'New'], 'Building Single Trade': ['GeneralBuilding', null], 'Multi-Trade Permit': ['GeneralBuilding', null],
  Encroachment: ['RightOfWayPermit', null], 'Fire Alarm System': ['FireProtectionSystem', null], 'Fire Protection System': ['FireProtectionSystem', null],
  'Swimming Pool, Spa & Hot Tub': ['PoolSpaInstallation', null], 'Solar Photovoltaic Systems': ['Solar', null],
  'Civil Construction Drawings - Non-Residential/Sites': ['SiteDevelopment', null], 'Civil Construction Drawings - Residential': ['SiteDevelopment', null],
  'Civil & Stormwater Construction As-Builts': ['SiteDevelopment', null], 'Driveway Expansion': ['DrivewayPermit', null],
  'Conditional Power': ['Electrical', null], Generator: ['Electrical', null], 'Utility Permit Application': ['UtilitiesConnection', null],
  'Request to Tap Public Utilities': ['UtilitiesConnection', null], 'Irrigation - Reclaimed Water System': ['LandscapeIrrigation', null],
  'Irrigation - Potable Water System': ['LandscapeIrrigation', null], Demolition: ['Demolition', 'Remove'], 'Manufactured/Modular Home': ['MobileHomeRV', null],
};
const HS_NO_TYPE = new Set(['Sign', 'Temporary Use', 'Temporary/Stocking Certificate of Occupancy', 'UDO Permit Application (Building Permit Not Required)',
  'Fire Prevention Permit', 'Blow Off', 'Hydrant Meter Rental', 'ABC', 'Special Event', 'Change of Use/Occupancy', 'Surety', 'Small Cell Wireless Facility(s)']);
const HS_ACTION = { New: 'New', Alteration: 'Alteration', Addition: 'Addition', Demolition: 'Remove' }; // "Replacement/Repair" names two
const excelDay = (v) => (typeof v === 'number' && v > 20000 ? new Date(Math.round((Math.floor(v) - 25569) * 86400000)).toISOString().slice(0, 10) : null);
/** rows: all sheet rows of one permit number (any files). Returns one permit or a skip. */
// v3: old-format monthly files (Nov 2025 - Apr 2026) carry a Status column; the PIN-bearing files do not.
// "Closed" can mean finished or lapsed: no lexicon status.
const HS_STATUS = { 'Permit(s) Issued': 'Permitted', 'In Review': 'Planned', Pending: 'Planned', 'Returned for Correction': 'Planned', Withdrawn: 'Cancelled' };
export function hollySprings(num, rows, fileUrl, linkedPin = null) {
  const pins = [...new Set(rows.map((r) => str(r.row.Location)).filter((x) => /^\d{10}$/.test(x ?? '')))];
  const first = rows[0].row;
  const app = str(first['Permit Application Type']);
  if (!pins.length && !linkedPin) return { skip: 'no_pin' };
  let linked = false; if (!pins.length) { pins.push(linkedPin); linked = true; }
  if (pins.length > 1) return { skip: 'several_pins', pins };
  const tm = HS_TYPE[app]; const wc = str(first['Work Class']);
  const action = (tm && tm[1]) ?? HS_ACTION[wc] ?? null;
  return {
    pin: pins[0], number: num, id: num, request: { method: 'GET', url: fileUrl }, type: tm ? tm[0] : null, action,
    unmappedType: tm || HS_NO_TYPE.has(app) ? null : app, status: HS_STATUS[str(first.Status) ?? ''] ?? null, applied: null, issued: excelDay(first['Date Issued']), finaled: null, fee: null,
    jurisdiction: 'Holly Springs', authority: 'holly_springs', linked,
  };
}

// ---------- 4. Holly Springs "Solar Permits Issued" yearly workbooks (address only; linked by address) ----------
// Only permit number, Date Issued and the fixed type are read; the Name/Type/Status columns hold contractor details
// in many sheets and are never read.
// Several solar sheets (Jul, Aug, Sep 2025, part of Jun 2025, Jan 2026) have their data rows shifted one column right of the
// header, so "Date Issued" can hold another value. The issue date is the one cell that is an Excel date serial between
// 2023-01-01 and 2026-12-31 (44927..46387): the header column when it holds one, else the only such cell in the row.
const inRange = (v) => typeof v === 'number' && v >= 44927 && v < 46388;
export function solarDay(row) {
  if (inRange(row['Date Issued'])) return excelDay(row['Date Issued']);
  const c = Object.values(row).filter(inRange); return c.length === 1 ? excelDay(c[0]) : null;
}
export function hollySpringsSolar(num, rows, fileUrl, linkedPin) {
  if (!linkedPin) return { skip: 'no_pin' };
  return { pin: linkedPin, number: num, id: num, request: { method: 'GET', url: fileUrl }, type: 'Solar', action: null, status: null,
    applied: null, issued: solarDay(rows[0].row), finaled: null, fee: null, jurisdiction: 'Holly Springs', authority: 'holly_springs', linked: true };
}

// ---------- 5. Town of Apex "Certificates of Occupancy by Fiscal Year by Month" (CO_Layer_FY2122) ----------
// A certificate of occupancy closes a new-dwelling building permit (PermitNumb): written as that permit, completed,
// with the CO date as completion_date; the permit's own issue date is not in the layer.
const APEX_RES = new Set(['Single-Family', 'Multi-Family', 'Residential']);
export function apexCO(a, requestUrl, linkedPin) {
  const num = str(a.PermitNumb); if (!num) return { skip: 'no_permit_number' };
  if (!linkedPin) return { skip: 'no_pin' };
  return { pin: linkedPin, number: num, id: num, request: reqFromUrl(requestUrl), type: APEX_RES.has(str(a.Type)) ? 'ResidentialConstruction' : null,
    action: 'New', status: 'Completed', applied: null, issued: null, finaled: null, completed: rDay(a.Date_Issue), fee: null, jurisdiction: 'Apex', authority: 'apex', linked: true };
}

// ---------- 6. Town of Cary "permit-applications" (v5: numbers not yet published) ----------
// Mapping copied UNCHANGED from the published Cary transform (county-repair-job transforms/wake-nc-permits/transform.mjs,
// cary() and caryStatus()); only the field names differ (the XLSX export's column titles instead of the JSON API's keys).
const cFamily = (c) => (/^Residential$/i.test(c ?? '') ? 'ResidentialConstruction' : /^(Non-Residential|Commercial)$/i.test(c ?? '') ? 'CommercialConstruction' : 'GeneralBuilding');
export function caryType(r) {
  const t = str(r['Permit Type Mapped']) ?? '', code = str(r['Permit Type']) ?? '', c = str(r['Permit Class Mapped']);
  const action = str(r['Work Class Mapped']) === 'New' ? 'New' : null;
  if (code === 'PVRS') return ['Solar', action];
  if (/^Mechanical/i.test(t)) return ['MechanicalHVAC', action];
  if (/^Electrical/i.test(t)) return ['Electrical', action];
  if (/^Plumbing/i.test(t)) return ['Plumbing', action];
  if (/^Demolition/i.test(t)) return ['Demolition', 'Remove'];
  if (/^Roof/i.test(t)) return ['Roofing', action];
  if (/^Pool/i.test(t)) return ['PoolSpaInstallation', action];
  if (/^Fence/i.test(t)) return ['Fencing', action];
  if (/^Building/i.test(t)) return [cFamily(c), action];
  return [null, null];
}
export function caryStatus(s) {
  const code = str(s)?.match(/\(([A-Z]{2})\)\s*$/)?.[1];
  return { CC: 'Completed', CO: 'Completed', PI: 'Permitted', PW: 'Cancelled', RJ: 'Cancelled', PR: 'Cancelled', PC: 'Planned', AP: 'Planned', PA: 'Planned', HD: 'OnHold' }[code] ?? null;
}
export const CARY_EXPORT_URL = 'https://data.townofcary.org/api/explore/v2.1/catalog/datasets/permit-applications/exports/xlsx';
const cDay = (s) => { const d = str(s)?.slice(0, 10); return d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : null; };
export function caryRow(c) {
  const r = c.row; const [type, action] = caryType(r);
  return { pin: c.pin, number: c.number, id: c.number, request: { method: 'GET', url: CARY_EXPORT_URL }, type, action, status: caryStatus(r['Status Current']),
    applied: cDay(r['Applied Date']), issued: cDay(r['Issue Date']), finaled: null, completed: cDay(r['Completed Date']), fee: null,
    jurisdiction: 'Cary', authority: 'cary', linked: c.method !== 'pin_in_source', method: c.method };
}

// ---------- 7. City of Raleigh "Building Permits" (v5: numbers not yet published) ----------
// Mapping copied UNCHANGED from the published Raleigh transform (county-repair-job transforms/wake-nc-permits/transform.mjs,
// raleigh() and R_STATUS); field names are the export's column titles. Each record cites the layer by its OBJECTID (the
// export's OBJECTIDs fall inside the published records' cited ranges for all 154,935 overlapping permits).
const RB_STATUS = { Occupancy: 'Completed', 'Permit Finaled': 'Completed', 'Permit Issued': 'Permitted', 'In Review': 'Planned', 'Application Accepted': 'Planned', 'Fees/Payment': 'Planned' };
function raleighBuildingType(c) {
  const t = str(c.type_mapped), w = str(c.workclass) ?? '', cl = str(c.class_mapped);
  if (t === 'Demolition' || /^Demolition/i.test(w)) return ['Demolition', 'Remove'];
  if (/^Pool\/Spa/i.test(w)) return ['PoolSpaInstallation', null];
  if (/^Photovoltaic/i.test(w)) return ['Solar', null];
  if (/^Manufactured Home/i.test(w)) return ['MobileHomeRV', null];
  const action = /^New/i.test(w) || /^Townhouse$/i.test(w) ? 'New' : /^Addition/i.test(w) ? 'Addition' : null;
  return [/^Addition/i.test(w) ? 'BuildingAddition' : family(cl), action];
}
export function raleighBuildingRow(c) {
  const [type, action] = raleighBuildingType(c); const oid = String(Math.round(Number(c.oid)));
  const fee = c.fee == null ? null : Number(c.fee);
  return { pin: c.pin, number: c.number, id: c.number, type, action, status: RB_STATUS[str(c.status_mapped) ?? ''] ?? null,
    request: { method: 'GET', url: 'https://services.arcgis.com/v400IkDOw1ad7Yad/arcgis/rest/services/Building_Permits/FeatureServer/0/query',
      multiValueQueryString: { f: ['json'], outFields: ['*'], returnGeometry: ['false'], where: [`OBJECTID=${oid}`] } },
    applied: c.applied, issued: c.issued, finaled: null, fee: Number.isFinite(fee) ? fee : null, jurisdiction: 'Raleigh', authority: 'raleigh_building',
    linked: c.method !== 'pin_in_source', method: c.method };
}
