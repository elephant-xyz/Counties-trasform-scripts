// Cobb County, GA (qPublic AppID 1051) — utilityMapping.js
// The Cobb qPublic report carries no heating, cooling, water, sewer,
// electrical or plumbing facts (the residential card lists stories, walls,
// style, basement, areas, rooms, baths, fireplaces and garage only), so no
// `utility` record is emitted. Run inside data_extractor.js on the page it
// parsed once, this records that decision, and a warning if a utility-looking
// label appears in a future capture so the mapping is revisited instead of
// silently dropping it.
//
// The CLI still runs this file as the fourth of the five scripts; run that
// way it only defines `mapUtilities` and does nothing else.

const PARSER_VERSION = "cobb-qpublic-utility-v1";
const UTILITY_LABEL = /\b(heat|heating|hvac|air cond|a\/c|cooling|fuel|sewer|septic|water|electric|plumbing)\b/i;

const txt = (s) => (s == null ? "" : String(s)).replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();

// page: the parsed report from data_extractor.js ({ $, scope, ... }).
function mapUtilities(page) {
  const { $ } = page;
  const utilityLabels = [];
  page.scope.find("table.tabular-data-two-column tr").each((i, tr) => {
    const label = txt($(tr).children("th,td").first().text());
    if (label && UTILITY_LABEL.test(label)) utilityLabels.push(label);
  });
  return {
    parser_version: PARSER_VERSION,
    utilities: [],
    note: "qPublic report has no utility facts; no utility record is written",
    warnings: utilityLabels.map((l) => ({ field: l, raw: l, reason: "utility-like label present but not mapped; kept raw" })),
  };
}

module.exports = { mapUtilities, PARSER_VERSION };
