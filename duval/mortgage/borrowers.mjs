/**
 * Borrowers of a Duval mortgage, from the clerk's grantor list only (on a mortgage the grantor
 * is the mortgagor). Grantees (lender, MERS, trustees named by the lender) are never read here.
 * Every grantor is used; each becomes one `company` or one `person` record for that loan. A name
 * string is not a verified identity, so the same name on two loans gives two records.
 *
 * Classification (decided with the operator, 2026-12-07):
 *   company  the cleaned name carries a business or organisation marker (BUSINESS_MARKERS,
 *            BUSINESS_PHRASES, or the positional rules for CO and ESTATE below)
 *   person   otherwise: the clerk indexes people "LAST FIRST MIDDLE [SUFFIX]"
 *   skipped  nothing usable is left, the clerk's "SEALED" placeholder, a single word (the
 *            person class requires both first and last name), or a part that does not fit the
 *            person name patterns. Skipped grantors get no record; the reason is in the link file.
 * Noise dropped first: ETAL, ET AL, ETUX, ET UX, ETVIR, ET VIR, DECEASED, and AKA/FKA/NKA with
 * everything after it.
 * Person split: suffix (JR, SR, II, III, IV, 2ND, 3RD, 4TH) from the end; a leading surname
 * particle (DE, DEL, DE LA, DE LOS, VAN, VAN DER, ST, MC, ...) is joined to the next word; then
 * last = first word, first = second, middle = the rest. With more than one middle word the split
 * is recorded as "ambiguous" (double surnames such as "FIXTURA FIXTURA SALVADOR R" cannot be told
 * apart from FIRST MIDDLE MIDDLE); the record is still written with the words in that order.
 */

/** Whole-word markers: any of these words makes the grantor a company. */
export const BUSINESS_MARKERS = Object.freeze([
  "LLC", "PLLC", "INC", "INCORPORATED", "CORP", "CORPORATION", "COMPANY", "LP", "LLP", "LLLP", "LTD", "LIMITED",
  "TRUST", "TRUSTS", "TRUSTEE", "TRUSTEES",
  "BANK", "ASSOCIATION", "ASSN", "ASSOC", "HOLDINGS", "PROPERTIES", "PARTNERS", "PARTNERSHIP", "ENTERPRISES", "GROUP",
  "INVESTMENTS", "REALTY", "VENTURES",
  "CHURCH", "MINISTRIES", "AUTHORITY", "FOUNDATION", "UNIVERSITY",
]);
/** Word sequences that make the grantor a company. */
export const BUSINESS_PHRASES = Object.freeze(["L L C", "CITY OF", "COUNTY OF", "STATE OF", "ESTATE OF"]);
/** CO counts only after the first word (CO is also a surname); ESTATE only as the last word ("SMITH JOHN ESTATE"). */
const positional = (w) => w.slice(1).includes("CO") || (w.length > 1 && w[w.length - 1] === "ESTATE");

const NOISE_WORDS = new Set(["ETAL", "ETUX", "ETVIR", "DECEASED"]);
const NOISE_PAIRS = [["ET", "AL"], ["ET", "UX"], ["ET", "VIR"]];
const ALIAS = new Set(["AKA", "FKA", "NKA"]);
const SUFFIX = Object.freeze({ JR: "Jr.", SR: "Sr.", II: "II", III: "III", IV: "IV", "2ND": "II", "3RD": "III", "4TH": "IV" });
const PARTICLE = new Set(["DE", "DEL", "DELA", "DELLA", "DA", "DAS", "DOS", "DI", "VAN", "VON", "ST", "STE", "MC", "MAC"]);
const PARTICLE_LINK = new Set(["LA", "LAS", "LOS", "DER", "DEN", "DEL"]);
// person class (lexicon): first_name / last_name required, middle_name nullable
export const NAME_PATTERN = /^[A-Z][a-z]*([ \-',.][A-Za-z][a-z]*)*$/;
export const MIDDLE_PATTERN = /^[A-Z][a-zA-Z\s\-',.]*$/;

/** Words of a grantor with punctuation (other than - and ') removed and the noise dropped. */
export function cleanWords(name) {
  const raw = String(name ?? "").toUpperCase().replace(/[^A-Z0-9'\- ]+/g, " ").split(/\s+/).filter(Boolean);
  const words = [];
  for (let i = 0; i < raw.length; i++) {
    const w = raw[i];
    if (ALIAS.has(w) || (w === "A" && raw[i + 1] === "K" && raw[i + 2] === "A")) break; // alias: everything after is another name
    if (NOISE_WORDS.has(w)) continue;
    const pair = NOISE_PAIRS.find(([a, b]) => w === a && raw[i + 1] === b);
    if (pair) { i++; continue; }
    words.push(w);
  }
  return words;
}

/** The marker that makes this grantor a company, or null. */
export function businessMarker(name) {
  const w = cleanWords(name);
  const hit = w.find((x) => BUSINESS_MARKERS.includes(x));
  if (hit) return hit;
  const s = ` ${w.join(" ")} `;
  const phrase = BUSINESS_PHRASES.find((p) => s.includes(` ${p} `));
  if (phrase) return phrase;
  if (positional(w)) return w.slice(1).includes("CO") ? "CO" : "ESTATE";
  return null;
}

const titleCase = (s) => s.toLowerCase().replace(/(^|[ \-'])([a-z])/g, (_, p, c) => p + c.toUpperCase());

/** Split a clerk-indexed person name. Returns { ok, split, reason, last_name, first_name, middle_name, suffix_name }. */
export function splitPersonName(name) {
  let w = cleanWords(name);
  if (!w.length) return { ok: false, reason: "empty" };
  if (w.length === 1 && w[0] === "SEALED") return { ok: false, reason: "sealed" };
  let suffix = null;
  if (w.length >= 3 && SUFFIX[w[w.length - 1]]) { suffix = SUFFIX[w[w.length - 1]]; w = w.slice(0, -1); }
  let k = 0;
  if (PARTICLE.has(w[0]) && w.length >= 3) {
    k = 1;
    while (k < w.length - 2 && PARTICLE_LINK.has(w[k])) k++;
  }
  const last = w.slice(0, k + 1).join(" ");
  const rest = w.slice(k + 1);
  if (!rest.length) return { ok: false, reason: "single_word" };
  const out = {
    last_name: titleCase(last),
    first_name: titleCase(rest[0]),
    middle_name: rest.length > 1 ? titleCase(rest.slice(1).join(" ")) : null,
    suffix_name: suffix,
  };
  if (!NAME_PATTERN.test(out.last_name) || !NAME_PATTERN.test(out.first_name) || (out.middle_name && !MIDDLE_PATTERN.test(out.middle_name))) {
    return { ok: false, reason: "pattern" };
  }
  return { ok: true, split: rest.length > 2 ? "ambiguous" : "confident", reason: null, ...out };
}

/** Company name as printed, with only the noise words removed. */
export function companyName(name) {
  return String(name ?? "")
    .replace(/\s+(?:A\/?K\/?A|F\/?K\/?A|N\/?K\/?A)\b.*$/i, "")
    .replace(/\b(?:ET\s*AL|ET\s*UX|ET\s*VIR|DECEASED)\b\.?/gi, " ")
    .replace(/\s+/g, " ").trim();
}

/**
 * One entry per grantor, in clerk order (n = 1-based position in clerk.grantors).
 *   { n, kind: "person"|"company"|"skipped", marker?, split?, reason?, record? }
 * Duplicate grantor strings on the same loan give one record (the first position).
 */
export function borrowersOf(clerk, { sourceUrl }) {
  const source_http_request = { method: "GET", url: sourceUrl };
  const seen = new Set();
  return (clerk.grantors ?? []).map((g, i) => {
    const n = i + 1;
    const request_identifier = `duval-or:${clerk.instrument}:grantor:${n}`;
    const key = cleanWords(g).join(" ");
    if (key && seen.has(key)) return { n, kind: "skipped", reason: "duplicate_on_loan" };
    seen.add(key);
    const marker = businessMarker(g);
    if (marker) {
      const name = companyName(g);
      if (!name) return { n, kind: "skipped", reason: "empty" };
      return { n, kind: "company", marker, record: { source_http_request, request_identifier, name, sunbiz_document_number: null } };
    }
    const s = splitPersonName(g);
    if (!s.ok) return { n, kind: "skipped", reason: s.reason };
    return {
      n, kind: "person", split: s.split,
      record: {
        source_http_request, request_identifier,
        birth_date: null, first_name: s.first_name, last_name: s.last_name, middle_name: s.middle_name,
        prefix_name: null, suffix_name: s.suffix_name, us_citizenship_status: null, veteran_status: null,
      },
    };
  });
}
