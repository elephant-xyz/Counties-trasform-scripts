// The record mappings of permits-build.mjs (everything before its row reader), as a module: legacy-records.mjs
// maps re-joined legacy-layer rows exactly as the published permits group does. Regenerate it when permits-build.mjs changes.
const { sourceRequest } = await import(`${process.env.COUNTY_REPAIR_JOB_DIR}/transforms/mecklenburg-nc/transform.mjs`);
const { usdc, dateNY, permitRecord: legacyRecord } = await import(`${process.env.COUNTY_REPAIR_JOB_DIR}/transforms/mecklenburg-nc-permits/transform.mjs`);

const W = `${process.env.MECKLENBURG_WORK_DIR ?? (() => { throw new Error('set MECKLENBURG_WORK_DIR'); })()}/`;
const [capRoot, out, ...rest] = process.argv.slice(2);
const opt = (k) => (rest.includes(k) ? rest[rest.indexOf(k) + 1] : null);
const SEED = 'bafkreibhurphpjdq33ysit57jtzmdldgngepsdbsw4vm7esawth2ezgaxu', PI = 'bafkreicyzywzwhmguojpi2otgrwsyi37le3u4lnavljbxu76cnrudxaxfu';
const str = (v) => (v == null ? null : String(v).replace(/\s+/g, ' ').trim() || null);
const tally = (o, k) => { o[k] = (o[k] ?? 0) + 1; };

// ---------- Accela layer mapping ----------
const TYPE_BY_WORK = { Electrical: 'Electrical', Mechanical: 'MechanicalHVAC', Plumbing: 'Plumbing', Roofing: 'Roofing', PoolSpa: 'PoolSpaInstallation', SolarPV: 'Solar', Demolition: 'Demolition', 'Site Works': 'SiteDevelopment' };
const ACTION_BY_WORK = { New: 'New', Addition: 'Addition', Alteration: 'Alteration', Upfit: 'Alteration', Demolition: 'Remove', 'Equipment Changeout': 'Replacement' };
const STATUS = {
  'Closed - Complete': 'Completed', Complete: 'Completed', 'All Finaled': 'Completed', 'Building Finaled': 'Completed', 'Closed - COC Issued': 'Completed', 'COC Issued': 'Completed', 'Project Ended - Success': 'Completed',
  'Permits Issued': 'Permitted', 'Permit Issued': 'Permitted', Issued: 'Permitted', 'TCO Issued': 'Permitted',
  'Inspection Phase': 'InProgress', 'Inspection Phase- Fees Pending': 'InProgress', 'In Progress': 'InProgress', 'Pending CO - COC Issued': 'InProgress', 'Pending CO - COC': 'InProgress',
  'All Finaled - Pending OCC Cond': 'InProgress', 'Temp Utility Inspection Failed': 'InProgress', 'Pending Remaining Units': 'InProgress',
  Cancelled: 'Cancelled', 'Closed - Withdrawn': 'Cancelled', Withdrawn: 'Cancelled', Rejected: 'Cancelled', 'Closed - Denied': 'Cancelled', 'Accepted - Permit Cancelled': 'Cancelled',
  Pending: 'Planned', 'Plan Review': 'Planned', 'In Review - Waiting on Agency': 'Planned', 'Additional Info Required': 'Planned', Received: 'Planned', Submitted: 'Planned', 'In Review': 'Planned',
  'Plans Received': 'Planned', Accepted: 'Planned', 'Accepted - Plan Review Req': 'Planned', 'Interactive Review Received': 'Planned', 'Pending - Condition': 'Planned', 'Revisions Required': 'Planned',
  'Pending Permit Issuance': 'Planned', 'Ready to Issue': 'Planned', 'Ready to Issue - Fees Pending': 'Planned', 'Permits Ready': 'Planned',
  'Bond Amount Exceeded': 'OnHold', 'Missing Primary Bond Account': 'OnHold',
  // no lexicon status, left null: Acknowledged, Permit Expired, Expired, Replaced, Resigned, Accepted - Permit Resigned, Closed
};
// Accela record families that are not permits on a property: contractor resignations, engineered
// judgements, fire inspections / hydrant tests. Counted, not written.
export const NON_PERMIT = /^(BLDG-RESIGN|[CR]-EJ|FIRE-(SAFE|INSP|HZMT|HYDRANT))-/;
export function classifyAccela(a) {
  const work = str(a.type_of_work); const code = usdc(a.usdc_code_and_description);
  const prefix = str(a.permit_number)?.match(/^(RES|COM)-/)?.[1];
  const util = /^(UTIL-CON|APP-UTIL)-/.test(str(a.permit_number) ?? '') ? 'UtilitiesConnection' : null;
  const type = util ?? TYPE_BY_WORK[work] ?? code?.[0] ?? (prefix === 'RES' ? 'ResidentialConstruction' : prefix === 'COM' ? 'CommercialConstruction' : null);
  const action = ACTION_BY_WORK[work] ?? code?.[1] ?? null;
  return { type, action, status: STATUS[str(a.permit_status)] ?? null };
}
export function accelaRecord(r) {
  const a = r.attributes; const num = str(a.permit_number); const { type, action, status } = classifyAccela(a);
  const issued = dateNY(a.issue_date), completed = dateNY(a.completion_date);
  return { source_http_request: sourceRequest(r.request_url, 'GET'), request_identifier: num, permit_number: num, improvement_type: type, improvement_status: status,
    ...(action ? { improvement_action: action } : {}), completion_date: completed, contractor_type: null, permit_required: true, ...(issued ? { permit_issue_date: issued } : {}) };
}


export { legacyRecord };
