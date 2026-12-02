/**
 * Accela ACA COBBCO CapDetail mapper for permits-20261202.
 *
 * Changed from permits-20261130-b (approved by the user, 2026-12-02): a record mapped
 * from a held CapDetail page keeps the application date of its list row, as the
 * #219/#231 CapDetail-mapped records already do. Number, record type and record status
 * still come from the page (checked against the saved CapDetail HTML).
 *
 * Processing status: the page's own GetProcessingData response (saved beside the page
 * as raw/workflow/<capID>.html) is used only where the live property_improvement class
 * has a field:
 *   - task "Permit Issuance" marked "Issued" on DATE            -> permit_issue_date
 *   - task "Certificate Issuance" marked "Certificate of Occupancy" or
 *     "Certificate of Completion" on DATE                        -> completion_date
 *     (as #191's certificate rows: a certificate states the work is complete)
 * The "Inspection" task's "Complete" date is not used: it differs from the last passed
 * final inspection on 68 of 159 records, so it is not a final_inspection_date.
 * Inspections (a separate postback), fees, valuation, description, owner, applicant
 * and licensed professionals are still not written, and no contractor, company or
 * person record is built.
 *
 * The record has the key order of ./sources.mjs base() (#191/#219/#231 shape).
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { isDeepStrictEqual } from "node:util";

import { parseDetailHtml, parseProcessingHtml } from "../../capture/permits/permit-browser/accela.mjs";
import { accelaAcaType, getRequest } from "./sources.mjs";

// Same table as sources.mjs (not exported there; kept verbatim).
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
};
const text = (v) => {
  const s = String(v ?? "").replace(/\s+/g, " ").trim();
  return s || null;
};
const CERTIFICATES = new Set(["Certificate of Occupancy", "Certificate of Completion"]);

/** The saved CapDetail response for a capID, parsed; null when not saved. */
export function savedDetail(htmlDir, capId) {
  const f = path.join(htmlDir, `${capId}.html`);
  if (!existsSync(f)) return null;
  const d = parseDetailHtml(readFileSync(f, "utf8"));
  if (d.loginGate) throw new Error(`accela: saved detail ${capId} is a login page`);
  return { file: f, number: text(d.number), type: text(d.type), status: text(d.status) };
}

/**
 * Processing dates of a capID from the harvest checkpoint, checked against the saved
 * GetProcessingData HTML. null when not captured or the HTML is not held.
 */
export function processingDates(processing, workflowDir, capId) {
  if (!processing?.captured) return null;
  const f = path.join(workflowDir, `${capId}.html`);
  if (!existsSync(f)) return null;
  const parsed = parseProcessingHtml(readFileSync(f, "utf8")).tasks;
  if (!isDeepStrictEqual(parsed, processing.tasks)) throw new Error(`accela: ${capId} processing tasks differ from the saved GetProcessingData HTML`);
  const out = {};
  const issued = parsed.filter((t) => t.task === "Permit Issuance" && t.status === "Issued" && t.statusDate);
  if (issued.length > 1) throw new Error(`accela: ${capId} has ${issued.length} Permit Issuance tasks`);
  if (issued.length) out.permit_issue_date = issued[0].statusDate;
  const cert = parsed.filter((t) => t.task === "Certificate Issuance" && CERTIFICATES.has(t.status) && t.statusDate);
  if (cert.length > 1) throw new Error(`accela: ${capId} has ${cert.length} certificate tasks`);
  if (cert.length) out.completion_date = cert[0].statusDate;
  return out;
}

/**
 * Snapshot row with a held CapDetail -> record citing the CapDetail GET.
 * `saved` (savedDetail) is the page itself; the snapshot's values must agree with it.
 * `proc` (processingDates) adds permit_issue_date / completion_date.
 */
export function mapAccelaAcaDetail(r, saved, proc) {
  const url = r.sourcePayload?.detailProvenance?.url;
  if (!url || r.sourcePayload.detailProvenance.method !== "GET") throw new Error(`accela: ${r.sourceRecordId} has no CapDetail GET`);
  if (url !== r.sourceUrl) throw new Error(`accela: detail url ${url} != sourceUrl ${r.sourceUrl}`);
  if (!/^https:\/\/aca-prod\.accela\.com\/COBBCO\/Cap\/CapDetail\.aspx\?/.test(url)) throw new Error(`accela: unexpected request url ${url}`);
  const req = getRequest(url);
  const q = req.multiValueQueryString;
  const capId = [q.capID1?.[0], q.capID2?.[0], q.capID3?.[0]].join("-");
  if (capId !== r.sourceRecordId) throw new Error(`accela: capID ${capId} != ${r.sourceRecordId}`);
  const v = { number: text(r.permit_number), type: text(r.improvement_type), status: text(r.improvement_status) };
  if (saved) {
    for (const k of ["number", "type", "status"]) {
      if (saved[k] !== v[k]) throw new Error(`accela: ${capId} ${k} snapshot ${v[k]} != saved CapDetail ${saved[k]}`);
    }
  }
  if (!v.type) throw new Error(`accela: ${capId} detail has no record type`);
  const t = accelaAcaType(v.type);
  const out = { source_http_request: req, request_identifier: capId };
  if (v.number) out.permit_number = v.number;
  out.improvement_type = t.improvement_type;
  if (t.improvement_action) out.improvement_action = t.improvement_action;
  out.improvement_status = ACA_STATUS[v.status] ?? null;
  if (proc?.permit_issue_date) out.permit_issue_date = proc.permit_issue_date;
  if (r.application_received_date) out.application_received_date = r.application_received_date;
  out.completion_date = proc?.completion_date ?? null;
  out.contractor_type = null;
  out.permit_required = true;
  return out;
}
