/**
 * Step 3 (Transform) of the Duval mortgage flow: link each recorded mortgage to an Atlas
 * property and convert it into the Mortgage data group using the county per-property output
 * contract (mortgage-transform.md §1–5).
 *
 * MATCHING RULE (operator, 2026-12-04): use ONLY the parcel ID in the mortgage's own clerk
 * metadata, `clerk.parcelNumbers` (the detail page's `PIN #`, plus a PIN printed in the
 * mortgage's own legal text). Do not match against any other source: no closing deed (by
 * book/page or by the deed's parcel number), no borrower or owner names, no legal-description
 * comparison, no neighbouring documents. Atlas is read only to find the property whose
 * `parcel_identifier` is that ID (the per-property output needs its Seed and property records).
 *   linked                          the clerk's ID(s) name exactly one Atlas property
 *   no_parcel_id_in_clerk_metadata  the clerk record carries no parcel ID
 *   parcel_id_not_in_atlas          the clerk's ID is not an Atlas parcel
 *   multiple_parcels                the clerk's IDs name more than one Atlas property
 * v1-v2 also used the closing deed and owner names (P/T/N); superseded by this rule.
 *
 * Inputs: the enriched index.json files, from S3 (the documented input):
 *           --index-s3 [<bucket>] (default MORTGAGE_DOCUMENTS_BUCKET) [--instruments <csv|sample.json>] [--year YYYY]
 *         or from a directory (offline replay): --index-dir <tree of index.json>;
 *         the Atlas county tables: --tables <tables CID> --cache <dir>, or --tables-fixture <dir> (tests);
 *         --manifest <lexicon manifest json>; output --out <run dir>.
 * GROUP SHAPE (v4, lexicon PR #224): Mortgage root -[parcel_has_loan]-> one relationship per
 * loan, from ./parcel.json (the Seed's parcel) to ./loan_<n>.json. v3 linked the loan from
 * ./property.json with property_has_loan; that link and property.json are gone from the group.
 * LOAN FIELDS (v5, lexicon PR #223): loan_identifier is "<county FIPS>:<instrument>" (Duval
 * 12031) and recording_date is the clerk's record date. The other seven fields #223 added come
 * from the document itself (MIN, term, rate type, trustee, address and legal as written,
 * riders); this flow reads only the clerk index, so they are null. loan_has_deed is left out:
 * the Mortgage group holds one loan_has_deed link while a parcel can carry several loans.
 *
 * Writes  <out>/groups/mortgage/<parcel>/data/...   (one directory per linked property)
 *         <out>/links/<instrument>.json             (decision per mortgage, inputs sha256)
 *         <out>/transform-summary.json, <out>/review-sample.csv
 * Deterministic: same inputs + Atlas CID + TRANSFORM_VERSION give byte-identical output.
 */
import { readFileSync, writeFileSync, mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { loadIndexes, instrumentList } from "./index-source.mjs";
import { openFixtureTables } from "./fixture-tables.mjs";
import { rebuildProperties } from "./atlas-records.mjs";

export const TRANSFORM_VERSION = "duval-mortgage-transform-v5"; // v3: clerk parcel ID only; v4: parcel_has_loan; v5: loan_identifier, recording_date (lexicon #223)
export const MATCHING_RULE = "clerk_parcel_id_only";
const args = Object.fromEntries(process.argv.slice(2).reduce((a, v, i, all) => (v.startsWith("--") ? [...a, [v.slice(2), all[i + 1] === undefined || all[i + 1].startsWith("--") ? "true" : all[i + 1]]] : a), []));
const { out, cache } = args;
const indexDir = args["index-dir"];
const s3Bucket = args["index-s3"] === "true" ? process.env.MORTGAGE_DOCUMENTS_BUCKET : args["index-s3"];
const withPayload = args["source-payload"] !== "false"; // on by default (mortgage-transform.md §5)
if (!out || !args.manifest || !(indexDir || s3Bucket) || !(args["tables-fixture"] || (args.tables && cache))) {
  throw new Error("--out, --manifest, one of --index-s3 / --index-dir, and --tables with --cache (or --tables-fixture) are required");
}
const manifest = JSON.parse(readFileSync(args.manifest, "utf8"));
const MORTGAGE_CID = manifest.Mortgage.ipfsCid;
const SEED_CID = manifest.Seed.ipfsCid;
const sha = (s) => createHash("sha256").update(s).digest("hex");
const stable = (v) => JSON.stringify(v, (k, x) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map((key) => [key, x[key]])) : x), 2);

// ---------- inputs ----------
const loaded = await loadIndexes({ indexDir, s3Bucket, instruments: instrumentList(args.instruments), year: args.year });
const mortgages = loaded.entries; // { source, sha256, index }

// ---------- parties: loan record and review sheet only, never used to link ----------
const LENDERISH = /MORTGAGE ELECTRONIC REGISTRATION|\bMERS\b|\bBANK\b|CREDIT UNION|LENDING|MORTGAGE|FINANCIAL|HOME ?LOANS?|FUNDING|\bFEDERAL\b|SECRETARY OF|HOUSING|\bTRUSTEE\b|SAVINGS|CAPITAL|\bFCU\b|LOAN/;
const borrowersOf = (idx) => idx.clerk.grantors.filter((g) => !LENDERISH.test(g.toUpperCase()));
const lenderOf = (idx) => idx.clerk.grantees.find((g) => !/MORTGAGE ELECTRONIC REGISTRATION|\bMERS\b/i.test(g)) ?? null;

// ---------- the clerk's parcel IDs, and the Atlas property that carries each ----------
const clerkIds = (idx) => [...new Set(idx.clerk.parcelNumbers ?? [])].sort();
const wantIds = new Set(mortgages.flatMap(({ index }) => clerkIds(index)));
const t = args["tables-fixture"] ? openFixtureTables(args["tables-fixture"]) : await (await import("./atlas-tables.mjs")).openTables(args.tables, cache);
const TABLES_CID = args["tables-fixture"] ? t.tablesCid : args.tables;
const idProps = new Map(); // 10-digit RE number -> Set(property_cid)
const propInfo = new Map(); // property_cid -> { parcel, legal }
for await (const r of t.rows("property", ["parcel_identifier", "property_legal_description_text", "property_cid"])) {
  const id = String(r.parcel_identifier).slice(0, 10); // Atlas "<10 digits>R"; the clerk prints the 10 digits
  if (!wantIds.has(id)) continue;
  if (!idProps.has(id)) idProps.set(id, new Set());
  idProps.get(id).add(r.property_cid);
  propInfo.set(r.property_cid, { parcel: r.parcel_identifier, legal: r.property_legal_description_text });
}
const situs = new Map(); // review sheet only
for await (const r of t.rows("address", ["unnormalized_address", "postal_code", "property_cid"])) if (r.postal_code && propInfo.has(r.property_cid)) situs.set(r.property_cid, r.unnormalized_address);

// ---------- decide ----------
const parcelOf = (pc) => propInfo.get(pc)?.parcel ?? null;
function decide(idx) {
  const ids = clerkIds(idx);
  const props = [...new Set(ids.flatMap((id) => [...(idProps.get(id) ?? [])]))];
  if (props.length === 1) return { decided: props[0], reason: null, method: "clerk_parcel_id", clerkParcelIds: ids };
  const reason = !ids.length ? "no_parcel_id_in_clerk_metadata" : props.length ? "multiple_parcels" : "parcel_id_not_in_atlas";
  return { decided: null, reason, method: null, clerkParcelIds: ids, candidates: props.map(parcelOf).sort() };
}

// ---------- convert ----------
const BASE = "https://or.duvalclerk.com";
const COUNTY_FIPS = "12031"; // Duval County, FL
const isoDate = (v) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
function loanRecord(idx, link) {
  const rec = {
    source_http_request: { method: "GET", url: `${BASE}/Details/GetDocumentByInstrumentNumber/OR/${idx.clerk.instrument}` },
    request_identifier: `duval-or:${idx.clerk.instrument}`,
    borrower_count: idx.clerk.grantors.length || null,
    end_date: null,
    lien_priority_type: null,
    loan_amount: idx.clerk.consideration ?? null,
    loan_closing_date: null,
    loan_purpose_type: null,
    lender_name: lenderOf(idx),
    mortgage_type: null,
    note_amount: null,
    note_date: null,
    note_rate_percent: null,
    occupancy: null,
    prepayment_penalty_indicator: null,
    loan_identifier: `${COUNTY_FIPS}:${idx.clerk.instrument}`,
    recording_date: isoDate(idx.clerk.recordDateTime),
    // From the document, not the clerk index: not read by this flow.
    mers_mortgage_identification_number: null,
    loan_term_months: null,
    interest_rate_type: null,
    trustee_name: null,
    property_address_as_written: null,
    legal_description_as_written: null,
    condominium_rider_indicator: null,
    planned_unit_development_rider_indicator: null,
  };
  if (withPayload) rec.source_payload = sourcePayload(idx, link);
  return rec;
}
// Fields without a lexicon home (mortgage-transform.md §5). No names or legal text here:
// those stay in the clerk record (index.json), not in the published loan.
const sourcePayload = (idx, link) => ({
  instrument: idx.clerk.instrument,
  record_date: idx.clerk.recordDateTime,
  book_page: idx.clerk.bookPage,
  doc_type: idx.clerk.docType,
  doc_type_code: idx.clerk.docTypeCode,
  execution_date: idx.clerk.executionDate,
  closing: {
    transaction_id: idx.transaction?.transactionId ?? null,
    related_documents: (idx.transaction?.documents ?? []).map((d) => ({ instrument: d.instrument, book_page: d.bookPage, doc_type: d.docType, offset: d.offset })),
  },
  link: { rule: MATCHING_RULE, method: link.method, clerk_parcel_ids: link.clerkParcelIds },
  document_pdf: null,
});

const groupDir = join(out, "groups", "mortgage");
rmSync(groupDir, { recursive: true, force: true });
mkdirSync(join(out, "links"), { recursive: true });
const byProperty = new Map();
const results = [];
for (const m of mortgages) {
  const link = decide(m.index);
  const record = {
    instrument: m.index.clerk.instrument, recordDate: m.index.clerk.recordDateTime, docType: m.index.clerk.docType,
    parcel: link.decided ? parcelOf(link.decided) : null, propertyCid: link.decided ?? null,
    rule: MATCHING_RULE, method: link.method, reason: link.reason, clerkParcelIds: link.clerkParcelIds, candidates: link.candidates ?? [],
    inputs: { indexSource: m.source, indexSha256: m.sha256, atlasTablesCid: TABLES_CID, transformVersion: TRANSFORM_VERSION, inputsSha256: sha(`${m.sha256}|${TABLES_CID}|${TRANSFORM_VERSION}`) },
  };
  writeFileSync(join(out, "links", `${record.instrument}.json`), stable(record) + "\n");
  results.push({ ...record, index: m.index });
  if (link.decided) { if (!byProperty.has(link.decided)) byProperty.set(link.decided, []); byProperty.get(link.decided).push({ m, link }); }
}

// Seed and property entity rebuilt from the pinned Atlas tables; every record is verified
// byte-identical to the published block by its dag-json CID (atlas-records.mjs).
const rebuilt = await rebuildProperties(t, [...byProperty.keys()]);
const held = [];
for (const [pc, loans] of [...byProperty.entries()].sort((a, b) => parcelOf(a[0]).localeCompare(parcelOf(b[0])))) {
  const r = rebuilt.get(pc);
  if (!r?.verified) { held.push({ parcel: parcelOf(pc), reason: "seed_or_property_not_verified", checks: r?.checks ?? null }); continue; }
  const dir = join(groupDir, parcelOf(pc), "data");
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "address.json"), stable(r.address) + "\n");
  writeFileSync(join(dir, "parcel.json"), stable(r.parcel) + "\n");
  writeFileSync(join(dir, "relationship_address_has_parcel.json"), stable({ from: { "/": "./address.json" }, to: { "/": "./parcel.json" } }) + "\n");
  writeFileSync(join(dir, `${SEED_CID}.json`), stable({ label: "Seed", relationships: { address_has_parcel: { "/": "./relationship_address_has_parcel.json" } } }) + "\n");
  // The loan hangs off the parcel (parcel_has_loan, lexicon PR #224): the parcel the clerk's ID
  // names, the same parcel.json the Seed root links. The property record is no longer part of the
  // Mortgage group; it is still verified above, as the property CID comes from the Seed.
  const links = [];
  loans.sort((a, b) => a.m.index.clerk.instrument.localeCompare(b.m.index.clerk.instrument)).forEach(({ m, link }, i) => {
    const n = i + 1;
    writeFileSync(join(dir, `loan_${n}.json`), stable(loanRecord(m.index, link)) + "\n");
    writeFileSync(join(dir, `relationship_parcel_loan_${n}.json`), stable({ from: { "/": "./parcel.json" }, to: { "/": `./loan_${n}.json` } }) + "\n");
    links.push({ "/": `./relationship_parcel_loan_${n}.json` });
  });
  writeFileSync(join(dir, `${MORTGAGE_CID}.json`), stable({ label: "Mortgage", relationships: { parcel_has_loan: links } }) + "\n");
}

// ---------- summary and review sample ----------
const count = (f) => results.reduce((acc, r) => { const k = f(r); if (k != null) acc[k] = (acc[k] ?? 0) + 1; return acc; }, {});
const summary = {
  transformVersion: TRANSFORM_VERSION, matchingRule: MATCHING_RULE, atlasTablesCid: TABLES_CID, atlasCountyRootCid: t.countyRoot,
  expectedPropertyCids: Object.fromEntries([...rebuilt].map(([pc, r]) => [parcelOf(pc), r.cids])),
  manifest: { Mortgage: MORTGAGE_CID, Seed: SEED_CID }, sourcePayload: withPayload,
  indexInput: { from: indexDir ? "dir" : "s3", enriched: mortgages.length, notEnriched: loaded.notEnriched },
  mortgages: results.length, withClerkParcelId: results.filter((r) => r.clerkParcelIds.length).length,
  linked: results.filter((r) => r.parcel).length, unlinkedByReason: count((r) => (r.parcel ? null : r.reason)),
  properties: byProperty.size - held.length, held,
};
writeFileSync(join(out, "transform-summary.json"), stable(summary) + "\n");

// Review packet: 30 random linked mortgages (all of them when fewer).
const csv = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
const lines = [["instrument", "record_date", "doc_type", "borrowers", "lender", "mortgage_legal", "clerk_parcel_ids", "parcel", "atlas_legal", "atlas_situs", "clerk_detail_url", "verdict", "reviewer_note"].join(",")];
const reviewSeed = Number(args["review-seed"] ?? 30);
const pool = results.filter((r) => r.parcel).sort((a, b) => sha(`${reviewSeed}|${a.instrument}`).localeCompare(sha(`${reviewSeed}|${b.instrument}`))).slice(0, 30);
for (const r of pool) {
  lines.push([r.instrument, r.recordDate, r.docType, borrowersOf(r.index).join("; "), lenderOf(r.index), r.index.clerk.legalDescriptions.join(" | "),
    r.clerkParcelIds.join("; "), r.parcel, propInfo.get(r.propertyCid)?.legal, situs.get(r.propertyCid), `${BASE}/Details/GetDocumentByInstrumentNumber/OR/${r.instrument}`, "", ""].map(csv).join(","));
}
writeFileSync(join(out, "review-sample.csv"), lines.join("\n") + "\n");
console.log(stable(summary));
