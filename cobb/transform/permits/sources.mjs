/**
 * Source mappers for the permits-20261128 Cobb property_improvement superset.
 *
 * Each mapper turns one frozen snapshot row into a lexicon property_improvement
 * record with the same shape bin/build-permit-group.mjs wrote for Atlas PR #191:
 * source_http_request, request_identifier, permit_number, improvement_type,
 * improvement_action (when set), improvement_status, dates, completion_date,
 * contractor_type null, permit_required true.
 *
 * No contractor, company, person, licence, owner or applicant value is read
 * into a record: there is no GA official identity baseline yet.
 */
import { runtimeModule } from "../../capture/permits/oracle-runtime.mjs";
const { accelaType } = await runtimeModule("bin/permit-group-profiles/cobb.mjs");

const T = (improvement_type, improvement_action = null) => ({ improvement_type, improvement_action });
const UNMAPPED = T(null, null);

/** URL with a query string -> lexicon request (query moved to multiValueQueryString). */
export function getRequest(urlString) {
  const u = new URL(urlString);
  const mvqs = {};
  for (const [k, v] of u.searchParams) (mvqs[k] ??= []).push(v);
  return { method: "GET", url: `${u.origin}${u.pathname}`, ...(Object.keys(mvqs).length ? { multiValueQueryString: mvqs } : {}) };
}

const base = (rec) => {
  const out = { source_http_request: rec.source_http_request, request_identifier: rec.request_identifier };
  if (rec.permit_number) out.permit_number = rec.permit_number;
  out.improvement_type = rec.improvement_type;
  if (rec.improvement_action) out.improvement_action = rec.improvement_action;
  out.improvement_status = rec.improvement_status;
  for (const f of ["permit_issue_date", "application_received_date", "final_inspection_date", "permit_close_date"]) if (rec[f]) out[f] = rec[f];
  out.completion_date = rec.completion_date ?? null;
  out.contractor_type = null;
  out.permit_required = true;
  return out;
};
const num = (v) => (v == null ? null : String(v).trim() || null);

// ---- Accela ACA COBBCO (cobb-unincorporated), browser harvest -------------------------------
// Detail (CapDetail) record types; list-only rows have no type.
export function accelaAcaType(label) {
  const raw = (label ?? "").trim();
  if (!raw) return UNMAPPED;
  let m = /^Residential - (HVAC|Plumbing|Electrical)$/.exec(raw);
  if (m) return accelaType(`Residential: ${m[1]}`);
  m = /^Building\/([^/]+)\/([^/]+)\/[^/]+$/.exec(raw);
  if (m) return accelaType(`${m[1]}: ${m[2]}`);
  if (/^COMMERCIAL - (New Tenant|Remodel|Vacant Tenant)\b/.test(raw)) return T("CommercialConstruction", "Alteration");
  if (raw === "Commercial Application") return T("CommercialConstruction");
  return UNMAPPED; // Building Plan Revision, Multi-Family Inspections
}
const ACA_STATUS = {
  Issued: "Permitted",
  Renewed: "Permitted",
  "In Review": "Planned",
  Applied: "Planned",
  "Awaiting Revisions": "Planned",
  "Additional Information": "Planned",
  "Awaiting Plans": "Planned",
  "Plans Received": "Planned",
  "Certificate of Occupancy": "Completed",
  "Certificate of Completion": "Completed",
  Complete: "Completed",
  VOID: "Cancelled",
  Cancelled: "Cancelled",
  // Expired, Denied, Rejected, ACA Rejected, Approved, INC Approved: no lexicon status, null.
};
export function mapAccelaAca(r) {
  const detail = r.sourcePayload?.detailProvenance?.url ?? null;
  const url = detail ?? r.sourceUrl;
  if (!/^https:\/\/aca-prod\.accela\.com\/COBBCO\/Cap\/CapDetail\.aspx\?/.test(url)) throw new Error(`accela: unexpected request url ${url}`);
  if (detail && detail !== r.sourceUrl) throw new Error(`accela: detail url ${detail} != sourceUrl ${r.sourceUrl}`);
  const req = getRequest(url);
  const q = req.multiValueQueryString;
  const capId = [q.capID1?.[0], q.capID2?.[0], q.capID3?.[0]].join("-");
  if (capId !== r.sourceRecordId) throw new Error(`accela: capID ${capId} != ${r.sourceRecordId}`);
  const t = accelaAcaType(r.improvement_type);
  return base({
    source_http_request: req,
    request_identifier: r.sourceRecordId,
    permit_number: num(r.permit_number),
    ...t,
    improvement_status: ACA_STATUS[r.improvement_status] ?? null,
    application_received_date: r.application_received_date,
  });
}

// ---- OpenGov (Austell austellga, Smyrna smyrnaga) ------------------------------------------
const OPENGOV_TYPE = {
  // Austell
  "Austell Electrical Permit": T("Electrical"),
  "Austell Mechanical Permit": T("MechanicalHVAC"),
  "Austell Residential Building Permit": T("ResidentialConstruction"),
  "Austell Plumbing Permit": T("Plumbing"),
  "Austell Commercial Building Permit": T("CommercialConstruction"),
  "Austell Solar Panel Permit": T("Solar"),
  "Fire Alarm System Permit": T("FireProtectionSystem"),
  "Sprinkler System Permit": T("FireProtectionSystem"),
  "Fire Suppression System NFPA 17A": T("FireProtectionSystem"),
  "Right-Of-Way Driveway Permit Only": T("DrivewayPermit"),
  "Right-Of-Way Utility Permit": T("RightOfWayPermit"),
  // Smyrna
  "Residential Building Permit": T("ResidentialConstruction"),
  "HVAC Permit (Standalone)": T("MechanicalHVAC"),
  "Commercial Building Permit": T("CommercialConstruction"),
  "Right-of-Way Utility Permit": T("RightOfWayPermit"),
  "Plumbing Permit (Standalone)": T("Plumbing"),
  "Electrical Permit (Standalone)": T("Electrical"),
  "Fire Marshal - Fire/Safety System Permit": T("FireProtectionSystem"),
  "Fire Marshal - Fire/Safety System Permit for Limited Work": T("FireProtectionSystem"),
  "Fire Marshal - Fire Safety System Removal Permit": T("FireProtectionSystem", "Remove"),
  "Tree Removal Permit": T("VegetationRemoval"),
  "Land Disturbance Permit": T("SiteDevelopment"),
  "Demolition Permit": T("Demolition", "Remove"),
  "Pool Permit": T("PoolSpaInstallation", "New"),
  "Retaining/Detention Wall Permit": T("SiteDevelopment"),
  // Sign permits (both cities): no lexicon type, null.
};
export function mapOpenGov(r, slug) {
  const p = r.sourcePayload?.provenance;
  if (p?.method !== "GET") throw new Error(`opengov: ${r.sourceRecordId} provenance method ${p?.method}`);
  const prefix = `https://api-east.viewpointcloud.com/v2/${slug}/records?`;
  if (!p.url.startsWith(prefix)) throw new Error(`opengov: ${r.sourceRecordId} url ${p.url}`);
  const row = r.sourcePayload.sourceItem;
  if (String(row.recordID) !== String(r.sourceRecordId)) throw new Error(`opengov: row ${row.recordID} != ${r.sourceRecordId}`);
  // Only values present in the cited list row: dateSubmitted, recordCompletionDate, recordNo, recordTypeName.
  if (num(r.permit_number) !== num(row.recordNo)) throw new Error(`opengov: number ${r.permit_number} != row ${row.recordNo}`);
  if (num(r.improvement_type) !== num(row.recordTypeName)) throw new Error(`opengov: type ${r.improvement_type} != row ${row.recordTypeName}`);
  return base({
    source_http_request: getRequest(p.url),
    request_identifier: String(r.sourceRecordId),
    permit_number: num(r.permit_number),
    ...(OPENGOV_TYPE[num(r.improvement_type)] ?? UNMAPPED),
    improvement_status: row.recordCompletionDate ? "Completed" : null,
    application_received_date: r.application_received_date,
    completion_date: row.recordCompletionDate ? r.completion_date : null,
  });
}

// ---- Smyrna legacy ArcGIS Online layers (2015-05..2020-11) ---------------------------------
export const SMYRNA_ARCGIS_QUERY =
  "where=1=1&outFields=*&returnGeometry=true&outSR=4326&resultOffset=0&resultRecordCount=1000&orderByFields=OBJECTID&f=json";
export const smyrnaArcgisUrl = (layer) =>
  `https://services2.arcgis.com/hE9igMm8RoNeQRbh/arcgis/rest/services/${layer}/FeatureServer/0/query?${SMYRNA_ARCGIS_QUERY}`;

const blank = (v) => (v == null || String(v).trim() === "" ? null : String(v).trim());
export const smyrnaLegacyFields = (a) => ({
  number: blank(a.PERMIT_NUM) ?? blank(a.PERMIT_NUMBER),
  issuedMs: a.PERMIT_ISS ?? a.PERMIT_ISSUED ?? null,
  project: blank(a.PROJ_DESC) ?? blank(a.PROJECT_DESCRIPTION),
  resComm: blank(a.PROJECT_TYPE) ?? blank(a.RES_COMM) ?? blank(a.COMM_RES_TYPE),
  parcel: blank(a.PARCEL_ID),
  address: blank(a.LOCATION) ?? blank(a.LOCATION_1),
});
export function smyrnaLegacyType(project, resComm) {
  const p = (project ?? "").toUpperCase();
  const comm = /^COMM/i.test(resComm ?? "") || /^COM(M|MERCIAL)?\b/.test(p);
  if (!p) return UNMAPPED;
  if (/RE-?ROOF|ROOFING/.test(p)) return T("Roofing", "Replacement");
  if (/DEMOLITION/.test(p)) return T("Demolition", "Remove");
  if (/LAND DISTURBANCE|RETAINING WALL/.test(p)) return T("SiteDevelopment");
  if (/SWIMMING POOL/.test(p)) return T("PoolSpaInstallation", "New");
  if (/CELL TOWER MODIFICATION/.test(p)) return T("GeneralBuilding", "Alteration");
  if (/CELL TOWER NEW/.test(p)) return T("GeneralBuilding", "New");
  if (/SINGLE FAMILY|TOWNHOME|APARTMENT/.test(p)) return T("ResidentialConstruction", "New");
  if (/NEW COMMERCIAL|NEW CLUBHOUSE/.test(p)) return T("CommercialConstruction", "New");
  if (/WITH ADDITION/.test(p)) return T("BuildingAddition", "Addition");
  if (/ACCESSORY|MODULAR/.test(p)) return T("GeneralBuilding", "New");
  if (/REMODEL/.test(p)) return comm ? T("CommercialConstruction", "Alteration") : T("GeneralBuilding", "Alteration");
  return UNMAPPED; // GATE, sales/construction trailers
}
const utcDate = (ms) => (ms == null ? null : new Date(ms).toISOString().slice(0, 10));
export function mapSmyrnaLegacy(row) {
  const f = smyrnaLegacyFields(row.attributes);
  if (!f.number) throw new Error(`smyrna-arcgis: ${row.layer} OBJECTID ${row.attributes.OBJECTID} has no permit number`);
  return base({
    source_http_request: getRequest(smyrnaArcgisUrl(row.layer)),
    request_identifier: f.number,
    permit_number: f.number,
    ...smyrnaLegacyType(f.project, f.resComm),
    improvement_status: null,
    permit_issue_date: utcDate(f.issuedMs),
  });
}
