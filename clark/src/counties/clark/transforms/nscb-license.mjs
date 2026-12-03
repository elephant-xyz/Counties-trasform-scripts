/**
 * Nevada State Contractors Board (NSCB) license-detail records -> lexicon company, license,
 * person. NSCB is the official issuer of NV contractor licenses. Permit fields (license
 * number, contractor name) are search keys only: company, license and person are written
 * from the NSCB license-detail page, never copied from the permit. No NSCB match -> nothing.
 *
 * Input: the harvested exchanges (raw/<last2>/<license>.json.gz) whose last exchange is the
 * GET of the license-detail page. Offline only; nothing here contacts NSCB.
 */
import { createHash } from "node:crypto";

export const NSCB_DETAIL_URL = "https://app.nvcontractorsboard.com/Clients/NVSCB/Public/Shared/Details.aspx";

/** Same normalization the search-key extractor used (nscb-clark/extract_licenses.py). */
export function normLicense(tok) {
  const t = String(tok ?? "").trim().toUpperCase().replace(/ /g, "");
  const m = /^0*(\d{1,7})([A-Z]?)$/.exec(t);
  if (!m || Number(m[1]) === 0) return null;
  return m[1].padStart(7, "0") + m[2];
}

/** License numbers printed on a City of Las Vegas permit (current or pre-2004 layer). */
export function permitLicenseKeys(a) {
  if ("NSCB" in a) {
    const s = (a.NSCB ?? "") + "|";
    const keys = [...s.matchAll(/\b(\d{4,7}[A-Z]?)\s*\|/g)].map((m) => normLicense(m[1])).filter(Boolean);
    return [...new Set(keys)];
  }
  if ("CONTLICNBR" in a && a.CONTLICNBR) {
    const sub = String(a.CONTLICSUB ?? "").trim();
    const k = normLicense(`${parseInt(a.CONTLICNBR, 10)}${/^[A-Za-z]$/.test(sub) ? sub : ""}`);
    return k ? [k] : [];
  }
  return [];
}

const unesc = (s) => s.replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/\s+/g, " ").trim();
const mdy = (s) => { const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(s ?? ""); return m ? `${m[3]}-${m[1]}-${m[2]}` : null; };

/** Every ContentPlaceHolder1_* span value on the detail page. */
function spans(body) {
  const o = {};
  for (const m of body.matchAll(/id="ContentPlaceHolder1_([A-Za-z0-9_]+)"[^>]*>([^<]*)</g)) o[m[1]] = unesc(m[2]);
  return o;
}

const BUSINESS = /\b(LLC|L\.L\.C|INC|INCORPORATED|CORP|CORPORATION|CO|COMPANY|LTD|LP|LLP|PLLC|TRUST|TRUSTEE|HOLDINGS?|PARTNERS(HIP)?|GROUP|ENTERPRISES?|ASSOCIATES|FUND|BANK|SERVICES?)\b/i;
const NAME_RE = /^[A-Z][a-z]*([ \-',.][A-Za-z][a-z]*)*$/;
const MIDDLE_RE = /^[A-Z][a-zA-Z\s\-',.]*$/;
const SUFFIX = { JR: "Jr.", SR: "Sr.", II: "II", III: "III", IV: "IV" };
const title = (s) => s.toLowerCase().replace(/(^|[ \-'.,])([a-z])/g, (_, p, c) => p + c.toUpperCase());

/** "LAST, FIRST MIDDLE" -> {first_name,last_name,middle_name,suffix_name} or {reject}. */
export function parsePersonName(raw) {
  const s = String(raw ?? "").replace(/\s+/g, " ").trim();
  if (!s) return { reject: "empty" };
  if (BUSINESS.test(s)) return { reject: "business_entity" };
  const parts = s.split(",").map((x) => x.trim()).filter(Boolean);
  if (parts.length < 2) return { reject: "not_last_comma_first" };
  let lastTok = parts[0].split(" ");
  let rest = parts.slice(1).join(" ").replace(/\./g, "").split(" ").filter(Boolean);
  let suffix = null;
  const lastWord = lastTok.at(-1).replace(/\./g, "").toUpperCase();
  if (SUFFIX[lastWord] && lastTok.length > 1) { suffix = SUFFIX[lastWord]; lastTok = lastTok.slice(0, -1); }
  if (rest.length > 1 && SUFFIX[rest.at(-1).toUpperCase()]) { suffix = suffix ?? SUFFIX[rest.at(-1).toUpperCase()]; rest = rest.slice(0, -1); }
  if (!rest.length) return { reject: "no_first_name" };
  const last = title(lastTok.join(" "));
  const first = title(rest[0]);
  let middle = rest.length > 1 ? title(rest.slice(1).join(" ")) : null;
  if (!NAME_RE.test(last) || !NAME_RE.test(first)) return { reject: "name_pattern" };
  if (middle && !MIDDLE_RE.test(middle)) middle = null;
  return { first_name: first, last_name: last, middle_name: middle, suffix_name: suffix };
}

/**
 * Parse one harvested NSCB record. Returns null-with-reason unless the last exchange is a
 * 200 GET of the detail page, its body digest matches the receipt, and the page prints the
 * searched license number.
 */
export function parseNscbRecord(rec, receipt) {
  const ex = rec.exchanges?.at(-1);
  if (!ex || ex.request?.method !== "GET" || ex.response?.status !== 200 || !ex.bodyText) return { reject: "no_detail_exchange" };
  const u = new URL(ex.request.url);
  const entId = u.searchParams.get("EntID"), licNum = u.searchParams.get("LicNum");
  if (!/Details\.aspx$/.test(u.pathname) || !entId || !licNum) return { reject: "not_detail_url" };
  const sha = createHash("sha256").update(ex.bodyText).digest("hex");
  if (receipt && receipt.response?.sha256 && receipt.response.sha256 !== sha) return { reject: "body_digest_mismatch" };
  const sp = spans(ex.bodyText);
  const printed = normLicense(sp.lblLicNum);
  if (!printed || printed !== rec.license_number) return { reject: "license_number_mismatch", printed: sp.lblLicNum ?? null };
  const name = sp.lblLegalName1 || null;
  if (!name) return { reject: "no_business_name" };
  // Reproducible request: GET of the detail page. The harvest fetched it with a doubled slash
  // after the host ("...com//Clients/..."); the lexicon URL pattern forbids empty path
  // segments, so the single-slash form of the same resource is recorded.
  const request = { method: "GET", url: NSCB_DETAIL_URL, multiValueQueryString: { EntID: [entId], LicNum: [licNum] } };
  const people = [];
  for (const [k, v] of Object.entries(sp)) {
    let m = /^dtgPrincipalBroker_lblPrincipalName_(\d+)$/.exec(k);
    if (m) { people.push({ role: "principal", idx: Number(m[1]), raw: v, relation: sp[`dtgPrincipalBroker_lblPrincipalRelation_${m[1]}`] ?? null }); continue; }
    m = /^dtgQualInd_lblQualIndName_(\d+)$/.exec(k);
    if (m) people.push({ role: "qualifier", idx: Number(m[1]), raw: v, relation: sp[`dtgQualInd_lblQaulType_${m[1]}`] ?? null });
  }
  return {
    license: rec.license_number, entId, licNum, request, bodySha256: sha, fetchedAt: ex.fetchedAt ?? null,
    name, dba: sp.lblDBAName1 || null, status: sp.lblStatusOne || null, statusDate: mdy(sp.lblStatusDateOne),
    originDate: mdy(sp.lblOrginDate1), expirationDate: mdy(sp.lblExpireDate), businessType: sp.lblBusTypeOne || null,
    classifications: sp.lblClassifications || null, limitation: sp.lblLimitation || null, monetaryLimit: sp.lblMonetaryLimit1 || null,
    people,
  };
}

export function companyRecord(r) {
  return { source_http_request: r.request, request_identifier: `nscb:${r.entId}:company`, name: r.name, sunbiz_document_number: null };
}

export function licenseRecord(r) {
  const o = {
    source_http_request: r.request, request_identifier: `nscb:${r.license}:license`, license_identifier: r.license,
    license_authority_level_type: "PublicState", license_issuing_authority_name: "Nevada State Contractors Board",
    license_issuing_state_code: "NV", license_issuing_state_name: "Nevada",
  };
  if (r.originDate) o.license_issue_date = r.originDate;
  if (r.expirationDate) o.license_expiration_date = r.expirationDate;
  return o;
}

export function personRecord(r, p, n) {
  return {
    source_http_request: r.request, request_identifier: `nscb:${r.license}:${p.role}:${p.idx}`,
    birth_date: null, first_name: n.first_name, last_name: n.last_name, middle_name: n.middle_name,
    prefix_name: null, suffix_name: n.suffix_name, us_citizenship_status: null, veteran_status: null,
  };
}
