/**
 * Parsers for Duval Clerk (Acclaim) detail pages and legal descriptions.
 * Pure functions; no network.
 */
const decode = (v) => v.replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">");

function fragmentLines(fragment) {
  const visible = fragment.replace(/<div class="expandDown"[\s\S]*?<\/div>/g, "");
  const spans = [...visible.matchAll(/<span>([\s\S]*?)<\/span>/g)].map((m) => decode(m[1].replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim()).filter(Boolean);
  if (spans.length) return spans;
  const text = decode(visible.replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim();
  return text ? [text] : [];
}

const usDate = (v) => { const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(v ?? ""); return m ? `${m[3]}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}` : null; };
const amount = (v) => { const c = String(v ?? "").replace(/[$,\s]/g, ""); return /^\d+(\.\d+)?$/.test(c) ? Number(c) : null; };

/** Every labelled row of the detail page, raw, plus the normalized facts. */
export function parseDetail(html) {
  const instrumentNumber = /id="hdnInstrumentNumber"\s+value="([^"]+)"/.exec(html)?.[1];
  if (!instrumentNumber) throw new Error("detail page has no instrument number (session lost or not found)");
  const rows = {};
  const pattern = /<div class="detailLabel"[^>]*>((?:(?!<div)[\s\S])*?)<\/div>\s*<div class="(?:formInput|listDocDetails)"[^>]*>([\s\S]*?)<hr/g;
  for (const m of html.matchAll(pattern)) {
    const label = decode(m[1].replace(/<[^>]*>/g, "")).replace(/\s+/g, " ").replace(/:\s*$/, "").trim();
    if (!(label in rows)) rows[label] = fragmentLines(m[2]);
  }
  const first = (l) => rows[l]?.[0];
  const docType = /^([A-Z0-9/ ]+?)\s*-\s*(.+)$/.exec(first("Doc Type") ?? "");
  return {
    instrumentNumber,
    recordDate: usDate(first("Record Date")),
    bookPage: first("Book / Page") ?? null,
    docTypeCode: docType?.[1]?.trim() ?? null,
    docType: docType?.[2]?.trim() ?? first("Doc Type") ?? null,
    pageCount: Number.parseInt(first("Number Of Pages") ?? "", 10) || null,
    grantors: rows["Grantor"] ?? [],
    grantees: rows["Grantee"] ?? [],
    consideration: amount(first("Consideration")),
    executionDate: usDate(first("Execution Date")),
    legalDescriptions: rows["DocLegals"] ?? [],
    pins: (rows["PIN #"] ?? []).map((v) => /(\d{6})-?(\d{4})/.exec(v)).filter(Boolean).map((m) => `${m[1]}${m[2]}`),
    relatedDocLinks: rows["Related DocLink"] ?? [],
    rows,
  };
}

/** Printed Duval RE numbers in legal lines, normalized to 10 digits ("0200071350"). */
export function printedPins(legals) {
  const out = [];
  for (const l of legals ?? []) {
    for (const m of String(l).matchAll(/\b(?:PIN|RE)\s*#?\s*:?\s*(\d{6})-?(\d{4})\b/gi)) {
      const pin = `${m[1]}${m[2]}`;
      if (!out.includes(pin)) out.push(pin);
    }
  }
  return out;
}

/** Structured legal: lot, block, subdivision, unit, section-township-range, flags.
 * Duval writes the lot and block letter against the number ("L31 B2", "U806") as well as
 * spaced ("LOT 31", "BLK 2", "UNIT 806"); without a space a digit must follow, so words
 * such as LAKE or BAY are not read as lots or blocks. */
const LIST = "(?:\\s*[,&-]\\s*|\\s+(?:THRU|TO)\\s+)[0-9A-Z]+";
const LOT = new RegExp(`(?:^|\\s)(?:PT\\s+)?(?:GOV\\s+)?(?:(?:LOTS?|L)\\s+|L(?=\\d))([0-9A-Z]+(?:${LIST})*)`);
const BLOCK = /(?:^|\s)(?:(?:BLK|BLOCK|B)\s+|B(?=\d))([0-9A-Z]+)/;
const UNIT = /(?:^|\s)(?:(?:UNIT|APT|U)\s+|(?:UNIT|APT|U|#)(?=\d))([0-9A-Z-]+)/;
const STR = /(?:SEC\s*)?(\d{1,2})-(\d{1,2}S)-(\d{1,2}E)/;
export function parseLegal(line) {
  const s = String(line ?? "").toUpperCase().replace(/\bPIN\s*#?\s*\d{6}-?\d{4}\b/g, " ").replace(/\s+/g, " ").trim();
  const lot = LOT.exec(s)?.[1] ?? null;
  const block = BLOCK.exec(s)?.[1] ?? null;
  const unit = UNIT.exec(s)?.[1] ?? null;
  const str = STR.exec(s);
  const subdivision = s
    .replace(new RegExp(LOT.source, "g"), " ")
    .replace(new RegExp(BLOCK.source, "g"), " ")
    .replace(new RegExp(UNIT.source, "g"), " ")
    .replace(new RegExp(STR.source, "g"), " ")
    .replace(/^\s*PT\b/, " ")
    .replace(/\s+/g, " ").trim() || null;
  return {
    lot, block, unit, subdivision,
    section: str?.[1] ?? null, township: str?.[2] ?? null, range: str?.[3] ?? null,
    partLot: /(?:^|\s)PT\b/.test(s),
    severalLots: /(?:^|\s)LOTS\b/.test(s) || new RegExp(`(?:^|\\s)(?:LOT\\s+|L\\s*(?=\\d))[0-9A-Z]+${LIST}`).test(s),
    condo: /CONDO|\bUNIT\b/.test(s),
    acreage: !!str && !lot,
  };
}
