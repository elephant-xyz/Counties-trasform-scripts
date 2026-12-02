/**
 * Accela ACA COBBCO CapDetail-only mapper for permits-20261130-b.
 *
 * One source request per record: a record that cites the CapDetail GET and is
 * mapped from a held CapDetail page takes every value from that page's own
 * HTML (Record Details header: number, type, status). The page does not print
 * the application (file) date, so a CapDetail-mapped record has no
 * application_received_date. Inspections (the page's own inspection postback,
 * a separate POST), the processing status (GetProcessingData POST), fees,
 * valuation, owner, applicant and licensed professionals are not written:
 * they come from another request or have no field in the live class, and no
 * contractor/company/person record is built (no GA official identity baseline).
 *
 * Shape and status/type tables are the ones of ./sources.mjs (#191/#219/#231).
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

import { parseDetailHtml } from "../../capture/permits/permit-browser/accela.mjs";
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

/** The saved CapDetail response for a capID, parsed; null when not saved. */
export function savedDetail(htmlDir, capId) {
  const f = path.join(htmlDir, `${capId}.html`);
  if (!existsSync(f)) return null;
  const d = parseDetailHtml(readFileSync(f, "utf8"));
  if (d.loginGate) throw new Error(`accela: saved detail ${capId} is a login page`);
  return { file: f, number: text(d.number), type: text(d.type), status: text(d.status) };
}

/**
 * Snapshot row with a held CapDetail -> record mapped from the CapDetail GET only.
 * `saved` (savedDetail) is the page itself; the snapshot's values must agree with it.
 */
export function mapAccelaAcaDetail(r, saved) {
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
  out.completion_date = null;
  out.contractor_type = null;
  out.permit_required = true;
  return out;
}
