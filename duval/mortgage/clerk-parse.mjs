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

/** Structured legal: lot, block, subdivision, unit, section-township-range, flags. */
export function parseLegal(line) {
  const s = String(line ?? "").toUpperCase().replace(/\bPIN\s*#?\s*\d{6}-?\d{4}\b/g, " ").replace(/\s+/g, " ").trim();
  const lot = /(?:^|\s)(?:L|LOT|LOTS)\s+([0-9A-Z]+(?:\s*(?:,|&|-|THRU|TO)\s*[0-9A-Z]+)*)/.exec(s)?.[1] ?? null;
  const block = /(?:^|\s)(?:B|BLK|BLOCK)\s+([0-9A-Z]+)/.exec(s)?.[1] ?? null;
  const unit = /(?:^|\s)(?:UNIT|U|APT|#)\s*([0-9A-Z-]+)/.exec(s)?.[1] ?? null;
  const str = /(?:SEC\s*)?(\d{1,2})-(\d{1,2}S)-(\d{1,2}E)/.exec(s);
  let subdivision = s
    .replace(/(?:^|\s)(?:PT\s+)?(?:GOV\s+)?(?:L|LOT|LOTS)\s+[0-9A-Z]+(?:\s*(?:,|&|-|THRU|TO)\s*[0-9A-Z]+)*/g, " ")
    .replace(/(?:^|\s)(?:B|BLK|BLOCK)\s+[0-9A-Z]+/g, " ")
    .replace(/(?:SEC\s*)?\d{1,2}-\d{1,2}S-\d{1,2}E/g, " ")
    .replace(/^\s*PT\b/, " ")
    .replace(/\s+/g, " ").trim() || null;
  return {
    lot, block, unit, subdivision,
    section: str?.[1] ?? null, township: str?.[2] ?? null, range: str?.[3] ?? null,
    partLot: /(?:^|\s)PT\b/.test(s),
    severalLots: /(?:LOTS|\bL\s+\S+\s*(?:,|&|THRU|TO|-)\s*\S+)/.test(s),
    condo: /CONDO|\bUNIT\b/.test(s),
    acreage: !!str && !lot,
  };
}
