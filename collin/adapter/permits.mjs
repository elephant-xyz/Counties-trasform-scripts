// Collin County, TX permit adapter: Collin CAD building-permit feed (data.texas.gov
// 82ee-gbj5) -> lexicon Property Improvement data group.
//
// The feed is the appraisal district's copy of permits issued by cities and the county
// (secondary source, 2023 onward). Rules:
// - One property_improvement per (permitid, propid). Feed rows that repeat the same permit
//   on the same account differ only by owner name; they are merged and every row id kept.
// - Permits from the four excluded special districts are not collected (approved
//   permit_jurisdiction_exclusion, 2026-11-25); they are counted, never dropped silently.
// - Builder names are never turned into contractor, person or license records: no
//   official Texas license lookup backs them. contractor_type stays null.
// - Only values the feed states are mapped. No fee (the feed carries job value, not fee),
//   no completion date, no guessed action for ambiguous permit types.
// - The parcel link is the appraisal key (jurisdiction collin_appraiser, propid).

import { transformRow, SCHEMA as COUNTY_SCHEMA } from "./transform.mjs";

export const PI_SCHEMA = "bafkreicyzywzwhmguojpi2otgrwsyi37le3u4lnavljbxu76cnrudxaxfu";
export const SEED_SCHEMA = COUNTY_SCHEMA.Seed;
export const FEED_URL = "https://data.texas.gov/resource/82ee-gbj5.json";

export const EXCLUDED_ISSUERS = new Set([
  "COLLIN COUNTY WCID #3",
  "COLLIN COUNTY MUD #05",
  "COLLIN COUNTY MUD #01",
  "NORTH COLLIN COUNTY MUD #1",
]);

// permittypecode -> lexicon improvement_type / improvement_action. null = not stated.
const TYPE = {
  N: (res) => (res === "Residential" ? "ResidentialConstruction" : res === "Commercial" ? "CommercialConstruction" : null),
  M: () => "GeneralBuilding",
  ROOF: () => "Roofing",
  R: () => "GeneralBuilding",
  SO: () => "Solar",
  FO: () => "GeneralBuilding",
  PS: () => "PoolSpaInstallation",
  P: () => "PoolSpaInstallation",
  S: () => "PoolSpaInstallation",
  AB: () => "GeneralBuilding",
  A: () => "BuildingAddition",
  D: () => "Demolition",
  WN: () => null, // wind energy: no lexicon value
  E: () => null, // "Enclosed": meaning not stated by the source
};
const ACTION = { N: "New", AB: "New", A: "Addition", D: "Remove", R: "Alteration", FO: "Alteration" };

/** Group feed rows by (permitid, propid), preserving first-seen order. */
export function groupPermitRows(rows) {
  const groups = new Map();
  for (const r of rows) {
    const k = `${r.permitid ?? ""}|${r.propid ?? ""}`;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(r);
  }
  return [...groups.values()];
}

export function isExcluded(row) {
  return EXCLUDED_ISSUERS.has(String(row.permitissuedby ?? "").trim().toUpperCase());
}

function issueDate(row) {
  const d = row.permitissueddate ? String(row.permitissueddate).slice(0, 10) : null;
  const asOf = row.datadate ? String(row.datadate).slice(0, 10) : null;
  if (!d || !/^\d{4}-\d{2}-\d{2}$/.test(d)) return { date: null, quarantined: false };
  if (asOf && d > asOf) return { date: null, quarantined: true }; // after the feed's own data date
  return { date: d, quarantined: false };
}

export function permitRequestIdentifier(group) {
  return `${group[0].propid}:${group[0].permitid}`;
}

/** Map one permit group to a property_improvement record. */
export function mapImprovement(group, request) {
  const row = group[0];
  const code = String(row.permittypecode ?? "").toUpperCase();
  const { date, quarantined } = issueDate(row);
  const typeFn = TYPE[code];
  return {
    record: {
      source_http_request: request,
      request_identifier: permitRequestIdentifier(group),
      permit_number: row.permitnum ? String(row.permitnum).trim() : null,
      permit_issue_date: date,
      improvement_type: typeFn ? typeFn(row.proprescom) : null,
      improvement_action: ACTION[code] ?? null,
      improvement_status: "Permitted",
      completion_date: null,
      contractor_type: null,
    },
    quarantinedDate: quarantined,
    unmappedType: !typeFn ? code || "(blank)" : typeFn(row.proprescom) === null ? code : null,
  };
}

/**
 * Build one Property Improvement property directory for a propid that is in the roll.
 * `rollRow`/`rollRequest` regenerate the exact property/address/parcel records of the
 * County group so the property CID and Seed root match.
 */
export function buildPropertyDirectory({ propid, groups, rollRow, rollRequest, requestFor }) {
  const county = transformRow(rollRow, { rollRequest });
  if (county.status !== "ok") return { status: "skipped", reason: county.reason };
  const keep = ["address.json", "parcel.json", "property.json", "relationship_address_has_parcel.json", `${SEED_SCHEMA}.json`];
  const files = Object.fromEntries(keep.map((k) => [k, county.files[k]]));
  const link = (f) => ({ "/": `./${f}` });
  const rels = [];
  const stats = { improvements: 0, quarantinedDates: 0, unmappedTypes: {} };
  groups.forEach((g, i) => {
    const m = mapImprovement(g, requestFor(g));
    const f = `property_improvement_${i + 1}.json`;
    files[f] = m.record;
    files[`relationship_property_has_property_improvement_${i + 1}.json`] = { from: link("property.json"), to: link(f) };
    rels.push(link(`relationship_property_has_property_improvement_${i + 1}.json`));
    stats.improvements++;
    if (m.quarantinedDate) stats.quarantinedDates++;
    if (m.unmappedType) stats.unmappedTypes[m.unmappedType] = (stats.unmappedTypes[m.unmappedType] ?? 0) + 1;
  });
  files[`${PI_SCHEMA}.json`] = { label: "Property Improvement", relationships: { property_has_property_improvement: rels } };
  return { status: "ok", files, stats, propid };
}

/** Normalized record for the Query DB's normalized-city-permit mapper. */
export function normalizedForQueryDb(group, record, matched, sourceUrl) {
  const row = group[0];
  return {
    source_system: "collin_cad_permit_feed",
    permit_number: record.permit_number, // missing stays missing; the Query DB mapper then skips and we count it
    request_identifier: matched ? String(row.propid) : null,
    parcel_identifier: row.propid ? String(row.propid) : null,
    record_type: record.improvement_type,
    record_status: record.improvement_status,
    permit_issue_date: record.permit_issue_date,
    work_location: row.situsconcat ?? null,
    project_description: row.permitcomments ?? null,
    city: row.permitissuedby ?? null,
    source_url: sourceUrl ?? null,
    lexicon: record,
    raw: { detail_id: permitRequestIdentifier(group), rows: group },
  };
}
