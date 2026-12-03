/**
 * City of Mesquite NV permits (MagnetGov onlinegovt.com public Case Status grid) -> lexicon
 * property_improvement + contractor companies. Row columns (aaData, 17 cells), as served:
 *  0 location  1 APN  2 permit #  3 owner  4 case #  5 owner mailing  6 site address
 *  7 description  8 application date  9 lot  10 issue date  11 fees  12 status  13 (blank)
 *  14 contacts (names + e-mails)  15 contractors  16 grid row id
 * Owner (3, 5) and contacts (14) carry private contact data and are never read into output.
 */
const sub = {
  P3: "Plumbing", M4: "MechanicalHVAC", E2: "Electrical", WF: "Fencing", SW: "PoolSpaInstallation",
  GE: "SiteDevelopment", DM: "Demolition", MB: "MobileHomeRV", SS: "GeneralBuilding", GB: "GeneralBuilding",
  AB: "GeneralBuilding", NB: "GeneralBuilding", FD: "GeneralBuilding",
};
const byClass = { R: "ResidentialConstruction", C: "CommercialConstruction" };
const resCom = { DR: "R", MR: "R", MF: "R", MC: "C" };
export function improvementType(permitNumber) {
  const p = String(permitNumber ?? "").split("-")[0].toUpperCase();
  if (p === "OSI") return "SiteDevelopment"; // off-site improvements
  if (p === "FD") return "GeneralBuilding"; // foundation only
  if (p === "WEB" || !p) return null; // web-submitted / legacy numbering: type not stated
  const cls = p[0], rest = p.slice(1);
  if (sub[rest]) return sub[rest];
  if (resCom[rest]) return byClass[cls] ?? null;
  return byClass[cls] ?? null;
}
const statusMap = {
  Finaled: "Completed", Closed: "Completed", Issued: "Permitted", Approved: "Permitted",
  "Final Pending": "InProgress", "Red Tagged": "OnHold", "On Hold": "OnHold",
  Expired: "Cancelled", Withdrawn: "Cancelled", Rejected: "Cancelled", "Web Rejected": "Cancelled", Denied: "Cancelled", Revoked: "Cancelled",
  "Under Review": "Planned", Pending: "Planned", "Web Created": "Planned",
};
export const mdy = (s) => { const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(String(s ?? "").trim()); return m ? `${m[3]}-${m[1]}-${m[2]}` : null; };
const fee = (s) => { const t = String(s ?? "").replace(/[$,\s]/g, ""); return /^\d+(\.\d{1,2})?$/.test(t) ? Number(t) : null; };

const SUFFIX = /^(the|inc\.?|llc\.?|l\.l\.c\.?|lc|co\.?|corp\.?|corporation|ltd\.?|llp|lp|pllc|pc|company)$/i;
/** Contractor column -> distinct business names (comma list; legal suffixes rejoin their name). */
export function contractorNames(cell) {
  const out = [];
  for (const raw of String(cell ?? "").split(",")) {
    const t = raw.replace(/\s+/g, " ").trim();
    if (!t) continue;
    if (SUFFIX.test(t) && out.length) out[out.length - 1] += `, ${t}`; else out.push(t);
  }
  const seen = new Set();
  return out.filter((n) => !/@/.test(n) && !/\d{3}[-.)\s]\d{3}[-.\s]\d{4}/.test(n)).filter((n) => { const k = n.toUpperCase(); if (seen.has(k)) return false; seen.add(k); return true; });
}

export function mapPermit(r, request, id) {
  const permitNumber = (r[2] || r[4] || "").trim() || null;
  return {
    source_http_request: request,
    request_identifier: id,
    permit_number: permitNumber,
    improvement_type: improvementType(permitNumber),
    improvement_status: statusMap[String(r[12] ?? "").trim()] ?? null,
    improvement_action: null,
    application_received_date: mdy(r[8]),
    permit_issue_date: mdy(r[10]),
    completion_date: null, // finaled date not published on the grid; never synthesized
    contractor_type: contractorNames(r[15]).length ? "Unknown" : null, // named; trade role not stated
    ...(fee(r[11]) != null ? { fee: fee(r[11]) } : {}),
    permit_required: true,
  };
}
