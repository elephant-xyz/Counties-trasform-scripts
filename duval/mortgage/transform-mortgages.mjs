/**
 * Step 3 (Transform) of the Duval mortgage flow: link each recorded mortgage to an Atlas
 * property and convert it into the Mortgage data group using the county per-property output
 * contract (mortgage-transform.md §1–5).
 *
 * PUBLICATION RULE (operator, 2026-12-07; the only linking method): a mortgage is published only
 * when its own clerk metadata gives a parcel, taken in this order:
 *   clerk_pin         clerk.parcelIdentifier: the mortgage's PIN #, or the PIN printed in its own
 *                     clerk legal (set by the duval-detail-v3 enrichment)
 *   closing_deed_pin  else transaction.deedParcels when it holds exactly one parcel: the PIN of
 *                     the deed recorded under the same clerk TransactionId (duval-tx-v1)
 *   closing_deed_pin_clerk_pin_not_in_atlas  (operator, 2026-12-08) a clerk PIN that is not an
 *                     Atlas parcel (typos, a parent tract's PIN) falls back to that single
 *                     closing-deed parcel when it names exactly one Atlas property
 * Nothing else links: no legal-description or lot/block matching, no address matching, no Atlas
 * deed lookups, no names, no neighbouring documents. Atlas is read only to find the property
 * whose `parcel_identifier` is that parcel (the per-property output needs its Seed records).
 *   published                     the parcel names exactly one verified Atlas property
 *   no_parcel_in_metadata         no clerk PIN and not exactly one closing-deed parcel (name-only:
 *                                 not published, the county archive is keyed by property)
 *   parcel_id_not_in_atlas        the parcel is not an Atlas parcel
 *   multiple_parcels              Atlas has more than one property with that parcel number
 *   clerk_section_not_v3          the index.json has no duval-detail-v3 clerk section
 *   (held) seed_or_property_not_verified  the Atlas Seed of the property does not verify
 *
 * Inputs: the enriched index.json files, from S3 (the documented input):
 *           --index-s3 [<bucket>] (default MORTGAGE_DOCUMENTS_BUCKET) [--instruments <csv|sample.json>] [--year YYYY] [--s3-concurrency N]
 *         or from a directory (offline replay): --index-dir <tree of index.json>;
 *         the Atlas county tables: --tables <tables CID> --cache <dir>, or --tables-fixture <dir> (tests);
 *         --manifest <lexicon manifest json>; output --out <run dir>;
 *         --pdf-cids <json|jsonl> (optional): {instrument: cid}, or JSONL of {"instrument", "cid"},
 *         the UnixFS CID of each stored PDF (ipfs add --cid-version=1 --raw-leaves
 *         --chunker=size-262144), produced by the pin job. This script pins nothing.
 * GROUP SHAPE (current lexicon Mortgage group), per property directory:
 *   parcel_has_loan   ./parcel.json (the Seed's parcel) -> ./loan_<n>.json, one per loan
 *   person_has_loan   ./person_<n>_<g>.json -> ./loan_<n>.json  } every clerk grantor of the loan
 *   company_has_loan  ./company_<n>_<g>.json -> ./loan_<n>.json } (borrowers.mjs); never a grantee
 *   loan_has_file     ./loan_<n>.json -> ./file_<n>.json, the stored PDF, when --pdf-cids has it
 * LOAN FIELDS (lexicon #223): loan_identifier "<county FIPS>:<instrument>" (Duval 12031),
 * recording_date the clerk's record date; the fields that come from the document itself are null.
 * loan_has_deed is left out: the Mortgage group holds one loan_has_deed link while a parcel can
 * carry several loans.
 * BORROWERS: one record per grantor per loan (a name is not a verified identity, so the same name
 * on two loans gives two records); request_identifier "duval-or:<instrument>:grantor:<g>",
 * source_http_request the clerk detail page the names came from (clerk.detailUrl).
 *
 * Writes  <out>/groups/mortgage/<parcel>/data/...   (one directory per published property)
 *         <out>/links/<instrument>.json             (decision per mortgage, inputs sha256)
 *         <out>/unpublished.jsonl                   (instrument, year, reason; no names)
 *         <out>/transform-summary.json (counts by year), <out>/review-sample.csv
 * Deterministic: same inputs + Atlas CID + PDF map + TRANSFORM_VERSION give byte-identical output.
 */
import { readFileSync, writeFileSync, mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { loadIndexes, instrumentList } from "./index-source.mjs";
import { openFixtureTables } from "./fixture-tables.mjs";
import { rebuildProperties } from "./atlas-records.mjs";
import { borrowersOf } from "./borrowers.mjs";

export const TRANSFORM_VERSION = "duval-mortgage-transform-v7"; // v7: closing-deed fallback for a clerk PIN not in Atlas; v3: clerk parcel ID only; v4: parcel_has_loan; v5: loan_identifier, recording_date (lexicon #223); v6: clerk PIN or closing-deed PIN, borrowers, loan_has_file
export const MATCHING_RULE = "clerk_pin_or_closing_deed_pin";
const CLERK_VERSION = "duval-detail-v3";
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
const loaded = await loadIndexes({ indexDir, s3Bucket, instruments: instrumentList(args.instruments), year: args.year, concurrency: Number(args["s3-concurrency"] ?? 8) });
const mortgages = loaded.entries; // { source, sha256 (of the bytes read), index }

/** PDF CIDs from the pin job: JSON {instrument: cid} or JSONL of {"instrument", "cid"}. */
function readPdfCids(path) {
  if (!path) return new Map();
  const text = readFileSync(path, "utf8");
  let pairs;
  try { pairs = Object.entries(JSON.parse(text)); } catch {
    pairs = text.split("\n").filter((l) => l.trim()).map((l) => { const j = JSON.parse(l); return [j.instrument, j.cid]; });
  }
  const map = new Map();
  for (const [instrument, cid] of pairs) {
    if (!/^baf[a-z2-7]{50,}$/.test(String(cid))) throw new Error(`--pdf-cids: ${instrument} has no CIDv1 (${cid})`);
    map.set(String(instrument), String(cid));
  }
  return map;
}
const pdfCids = readPdfCids(args["pdf-cids"]);

const BASE = "https://or.duvalclerk.com";
const COUNTY_FIPS = "12031"; // Duval County, FL
const documentUrl = (instrument) => `${BASE}/Details/GetDocumentByInstrumentNumber/OR/${instrument}`;
const lenderOf = (clerk) => clerk.grantees.find((g) => !/MORTGAGE ELECTRONIC REGISTRATION|\bMERS\b/i.test(g)) ?? null;
const isoDate = (v) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
const parcel10 = (v) => /^(\d{10})R?$/.exec(String(v ?? "").trim())?.[1] ?? null; // Atlas "<10 digits>R"

// ---------- the parcel in the mortgage's own clerk metadata ----------
function parcelSource(idx) {
  const c = idx.clerk;
  if (c?.parserVersion !== CLERK_VERSION) return { id: null, method: null, reason: "clerk_section_not_v3" };
  const pin = parcel10(c.parcelIdentifier);
  const deeds = [...new Set((idx.transaction?.deedParcels ?? []).map(parcel10).filter(Boolean))];
  // The single closing-deed parcel is kept as a fallback for a clerk PIN that names no Atlas parcel
  // (typos, a parent tract's PIN): decide() uses it only then.
  const deedFallback = deeds.length === 1 && deeds[0] !== pin ? { id: deeds[0], detail: `transaction ${idx.transaction.transactionId}` } : null;
  if (pin) return { id: pin, method: "clerk_pin", detail: c.parcelIdentifierSource ?? null, deedFallback };
  if (deeds.length === 1) return { id: deeds[0], method: "closing_deed_pin", detail: `transaction ${idx.transaction.transactionId}` };
  return { id: null, method: null, reason: "no_parcel_in_metadata", detail: `closing deed parcels: ${deeds.length}` };
}

// ---------- the Atlas property that carries each parcel ----------
const sources = new Map(mortgages.map((m) => [m, parcelSource(m.index)]));
const wantIds = new Set([...sources.values()].flatMap((s) => [s.id, s.deedFallback?.id]).filter(Boolean));
const t = args["tables-fixture"] ? openFixtureTables(args["tables-fixture"]) : await (await import("./atlas-tables.mjs")).openTables(args.tables, cache);
const TABLES_CID = args["tables-fixture"] ? t.tablesCid : args.tables;
const idProps = new Map(); // 10-digit RE number -> Set(property_cid)
const propInfo = new Map(); // property_cid -> { parcel, legal }
for await (const r of t.rows("property", ["parcel_identifier", "property_legal_description_text", "property_cid"])) {
  const id = String(r.parcel_identifier).slice(0, 10);
  if (!wantIds.has(id)) continue;
  if (!idProps.has(id)) idProps.set(id, new Set());
  idProps.get(id).add(r.property_cid);
  propInfo.set(r.property_cid, { parcel: r.parcel_identifier, legal: r.property_legal_description_text });
}
const situs = new Map(); // review sheet only
for await (const r of t.rows("address", ["unnormalized_address", "postal_code", "property_cid"])) if (r.postal_code && propInfo.has(r.property_cid)) situs.set(r.property_cid, r.unnormalized_address);

// ---------- decide ----------
const parcelOf = (pc) => propInfo.get(pc)?.parcel ?? null;
function decide(src) {
  if (!src.id) return { decided: null, ...src, candidates: [] };
  const props = [...(idProps.get(src.id) ?? [])];
  if (props.length === 1) return { decided: props[0], ...src, reason: null, candidates: [] };
  if (!props.length && src.deedFallback) {
    const deedProps = [...(idProps.get(src.deedFallback.id) ?? [])];
    if (deedProps.length === 1) {
      return { decided: deedProps[0], id: src.deedFallback.id, method: "closing_deed_pin_clerk_pin_not_in_atlas", detail: `clerk PIN ${src.id} is not an Atlas parcel; ${src.deedFallback.detail}`, reason: null, candidates: [] };
    }
  }
  return { decided: null, ...src, reason: props.length ? "multiple_parcels" : "parcel_id_not_in_atlas", candidates: props.map(parcelOf).sort() };
}

// ---------- convert ----------
function loanRecord(idx, link, pdfCid) {
  const c = idx.clerk;
  const rec = {
    source_http_request: { method: "GET", url: documentUrl(c.instrumentNumber) },
    request_identifier: `duval-or:${c.instrumentNumber}`,
    borrower_count: c.grantors.length || null,
    end_date: null,
    lien_priority_type: null,
    loan_amount: c.consideration ?? null,
    loan_closing_date: null,
    loan_purpose_type: null,
    lender_name: lenderOf(c),
    mortgage_type: null,
    note_amount: null,
    note_date: null,
    note_rate_percent: null,
    occupancy: null,
    prepayment_penalty_indicator: null,
    loan_identifier: `${COUNTY_FIPS}:${c.instrumentNumber}`,
    recording_date: isoDate(c.recordDate),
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
  if (withPayload) rec.source_payload = sourcePayload(idx, link, pdfCid);
  return rec;
}
// Fields without a lexicon home (mortgage-transform.md §5). No names or legal text here:
// those stay in the clerk record (index.json), not in the published loan.
const sourcePayload = (idx, link, pdfCid) => ({
  instrument: idx.clerk.instrumentNumber,
  record_date: idx.clerk.recordDate,
  book_page: idx.clerk.book && idx.clerk.page ? `${idx.clerk.book}/${idx.clerk.page}` : null,
  doc_type: idx.clerk.docTypeDescription,
  doc_type_code: idx.clerk.docTypeCode,
  execution_date: idx.clerk.executionDate,
  closing: {
    transaction_id: idx.transaction?.transactionId ?? null,
    related_documents: (idx.transaction?.documents ?? []).map((d) => ({ instrument: d.instrumentNumber, book_page: d.bookPage ?? null, doc_type: d.docType ?? null })),
  },
  link: { rule: MATCHING_RULE, method: link.method, parcel_id: link.id },
  document_pdf: pdfCid ? `ipfs://${pdfCid}` : null,
});
// The stored PDF of the mortgage; original_url is the clerk's public document page (https only).
const fileRecord = (instrument, cid) => ({
  document_type: null,
  file_format: "pdf",
  ipfs_url: `ipfs://${cid}`,
  name: `${instrument}.pdf`,
  original_url: documentUrl(instrument),
  request_identifier: `duval-or:${instrument}`,
  source_http_request: { method: "GET", url: documentUrl(instrument) },
});

const groupDir = join(out, "groups", "mortgage");
rmSync(groupDir, { recursive: true, force: true });
rmSync(join(out, "links"), { recursive: true, force: true });
mkdirSync(join(out, "links"), { recursive: true });
const byProperty = new Map();
const results = [];
for (const m of mortgages) {
  const c = m.index.clerk;
  const instrument = c.instrumentNumber ?? c.instrument;
  const link = decide(sources.get(m));
  const v3 = c.parserVersion === CLERK_VERSION;
  const borrowers = v3 ? borrowersOf({ ...c, instrument }, { sourceUrl: c.detailUrl ?? documentUrl(instrument) }) : [];
  const pdfCid = pdfCids.get(instrument) ?? null;
  const record = {
    instrument, recordDate: v3 ? c.recordDate : null, docType: v3 ? c.docTypeDescription : null,
    parcel: link.decided ? parcelOf(link.decided) : null, propertyCid: link.decided ?? null,
    rule: MATCHING_RULE, method: link.method, reason: link.reason ?? null, parcelId: link.id ?? null, detail: link.detail ?? null, candidates: link.candidates,
    borrowers: borrowers.map(({ n, kind, marker, split, reason }) => ({ grantor: n, kind, marker, split, reason })),
    pdfCid,
    inputs: { indexSource: m.source, indexSha256: m.sha256, atlasTablesCid: TABLES_CID, transformVersion: TRANSFORM_VERSION, inputsSha256: sha(`${m.sha256}|${TABLES_CID}|${pdfCid ?? ""}|${TRANSFORM_VERSION}`) },
  };
  results.push({ ...record, year: instrument.slice(0, 4), index: m.index, published: false, filed: false });
  if (link.decided) { if (!byProperty.has(link.decided)) byProperty.set(link.decided, []); byProperty.get(link.decided).push({ m, link, borrowers, pdfCid, result: results[results.length - 1] }); }
}

// Seed and property entity rebuilt from the pinned Atlas tables; every record is verified
// byte-identical to the published block by its dag-json CID (atlas-records.mjs).
const rebuilt = await rebuildProperties(t, [...byProperty.keys()]);
const held = [];
for (const [pc, loans] of [...byProperty.entries()].sort((a, b) => parcelOf(a[0]).localeCompare(parcelOf(b[0])))) {
  const r = rebuilt.get(pc);
  if (!r?.verified) {
    held.push({ parcel: parcelOf(pc), reason: "seed_or_property_not_verified", checks: r?.checks ?? null });
    for (const l of loans) l.result.reason = "seed_or_property_not_verified";
    continue;
  }
  const dir = join(groupDir, parcelOf(pc), "data");
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "address.json"), stable(r.address) + "\n");
  writeFileSync(join(dir, "parcel.json"), stable(r.parcel) + "\n");
  writeFileSync(join(dir, "relationship_address_has_parcel.json"), stable({ from: { "/": "./address.json" }, to: { "/": "./parcel.json" } }) + "\n");
  writeFileSync(join(dir, `${SEED_CID}.json`), stable({ label: "Seed", relationships: { address_has_parcel: { "/": "./relationship_address_has_parcel.json" } } }) + "\n");
  // The loan hangs off the parcel (parcel_has_loan): the parcel.json the Seed root links. The
  // property record is not part of the Mortgage group; it is verified above (the property CID).
  const rels = { parcel_has_loan: [], person_has_loan: [], company_has_loan: [], loan_has_file: [] };
  loans.sort((a, b) => a.result.instrument.localeCompare(b.result.instrument)).forEach(({ m, link, borrowers, pdfCid, result }, i) => {
    const n = i + 1;
    writeFileSync(join(dir, `loan_${n}.json`), stable(loanRecord(m.index, link, pdfCid)) + "\n");
    writeFileSync(join(dir, `relationship_parcel_loan_${n}.json`), stable({ from: { "/": "./parcel.json" }, to: { "/": `./loan_${n}.json` } }) + "\n");
    rels.parcel_has_loan.push({ "/": `./relationship_parcel_loan_${n}.json` });
    // Borrowers: <kind>_<loan>_<grantor position>.json -[<kind>_has_loan]-> loan_<loan>.json
    for (const b of borrowers) {
      if (!b.record) continue;
      const file = `${b.kind}_${n}_${b.n}.json`;
      const rel = `relationship_${b.kind}_loan_${n}_${b.n}.json`;
      writeFileSync(join(dir, file), stable(b.record) + "\n");
      writeFileSync(join(dir, rel), stable({ from: { "/": `./${file}` }, to: { "/": `./loan_${n}.json` } }) + "\n");
      rels[`${b.kind}_has_loan`].push({ "/": `./${rel}` });
    }
    if (pdfCid) {
      writeFileSync(join(dir, `file_${n}.json`), stable(fileRecord(result.instrument, pdfCid)) + "\n");
      writeFileSync(join(dir, `relationship_loan_file_${n}.json`), stable({ from: { "/": `./loan_${n}.json` }, to: { "/": `./file_${n}.json` } }) + "\n");
      rels.loan_has_file.push({ "/": `./relationship_loan_file_${n}.json` });
      result.filed = true;
    }
    result.published = true;
  });
  const relationships = Object.fromEntries(Object.entries(rels).filter(([, v]) => v.length));
  writeFileSync(join(dir, `${MORTGAGE_CID}.json`), stable({ label: "Mortgage", relationships }) + "\n");
}

// ---------- link files, unpublished list, summary, review sample ----------
for (const r of results) {
  const { index, year, published, filed, ...record } = r;
  writeFileSync(join(out, "links", `${r.instrument}.json`), stable({ ...record, published, fileLinked: filed }) + "\n");
}
writeFileSync(join(out, "unpublished.jsonl"), results.filter((r) => !r.published).map((r) => JSON.stringify({ instrument: r.instrument, year: r.year, reason: r.reason, detail: r.detail, grantors: r.borrowers.length })).join("\n") + (results.some((r) => !r.published) ? "\n" : ""));
const tally = (xs, f) => xs.reduce((acc, x) => { const k = f(x); if (k != null) acc[k] = (acc[k] ?? 0) + 1; return acc; }, {});
function borrowerCounts(rs) {
  const all = rs.flatMap((r) => r.borrowers);
  return {
    loans: rs.length, grantors: all.length,
    loansByGrantorCount: tally(rs, (r) => r.borrowers.length),
    loansWithTwoOrMoreRecords: rs.filter((r) => r.borrowers.filter((b) => b.kind !== "skipped").length >= 2).length,
    person: all.filter((b) => b.kind === "person").length, company: all.filter((b) => b.kind === "company").length,
    personSplit: tally(all.filter((b) => b.kind === "person"), (b) => b.split),
    companyMarker: tally(all.filter((b) => b.kind === "company"), (b) => b.marker),
    skipped: tally(all.filter((b) => b.kind === "skipped"), (b) => b.reason),
  };
}
const yearCounts = (rs) => {
  const pub = rs.filter((r) => r.published);
  return {
    mortgages: rs.length,
    publishedClerkPin: pub.filter((r) => r.method === "clerk_pin").length,
    publishedClosingDeedPin: pub.filter((r) => r.method === "closing_deed_pin").length,
    publishedClosingDeedPinClerkPinNotInAtlas: pub.filter((r) => r.method === "closing_deed_pin_clerk_pin_not_in_atlas").length,
    heldNameOnly: rs.filter((r) => r.reason === "no_parcel_in_metadata").length,
    notPublishedOther: tally(rs.filter((r) => !r.published && r.reason !== "no_parcel_in_metadata"), (r) => r.reason),
    withPersonLinks: pub.filter((r) => r.borrowers.some((b) => b.kind === "person")).length,
    withCompanyLinks: pub.filter((r) => r.borrowers.some((b) => b.kind === "company")).length,
    withFileLink: pub.filter((r) => r.filed).length,
    publishedWithoutFile: pub.filter((r) => !r.filed).length,
  };
};
const years = [...new Set(results.map((r) => r.year))].sort();
const summary = {
  transformVersion: TRANSFORM_VERSION, matchingRule: MATCHING_RULE, atlasTablesCid: TABLES_CID, atlasCountyRootCid: t.countyRoot,
  expectedPropertyCids: Object.fromEntries([...rebuilt].filter(([, r]) => r.verified).map(([pc, r]) => [parcelOf(pc), r.cids])),
  manifest: { Mortgage: MORTGAGE_CID, Seed: SEED_CID }, sourcePayload: withPayload, pdfCidsInMap: pdfCids.size,
  indexInput: { from: indexDir ? "dir" : "s3", enriched: mortgages.length, notEnriched: loaded.notEnriched },
  mortgages: results.length, published: results.filter((r) => r.published).length,
  publishedByMethod: tally(results.filter((r) => r.published), (r) => r.method),
  notPublishedByReason: tally(results.filter((r) => !r.published), (r) => r.reason),
  properties: byProperty.size - held.length, held,
  total: yearCounts(results), byYear: Object.fromEntries(years.map((y) => [y, yearCounts(results.filter((r) => r.year === y))])),
  borrowers: { all: borrowerCounts(results), published: borrowerCounts(results.filter((r) => r.published)) },
};
writeFileSync(join(out, "transform-summary.json"), stable(summary) + "\n");

// Review packet: 30 random published mortgages (all of them when fewer).
const csv = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
const lines = [["instrument", "record_date", "doc_type", "borrowers", "lender", "mortgage_legal", "method", "parcel_id", "parcel", "atlas_legal", "atlas_situs", "clerk_detail_url", "verdict", "reviewer_note"].join(",")];
const reviewSeed = Number(args["review-seed"] ?? 30);
const pool = results.filter((r) => r.published).sort((a, b) => sha(`${reviewSeed}|${a.instrument}`).localeCompare(sha(`${reviewSeed}|${b.instrument}`))).slice(0, 30);
for (const r of pool) {
  const c = r.index.clerk;
  lines.push([r.instrument, r.recordDate, r.docType, c.grantors.join("; "), lenderOf(c), (c.legalDescriptions ?? []).join(" | "),
    r.method, r.parcelId, r.parcel, propInfo.get(r.propertyCid)?.legal, situs.get(r.propertyCid), c.detailUrl ?? documentUrl(r.instrument), "", ""].map(csv).join(","));
}
writeFileSync(join(out, "review-sample.csv"), lines.join("\n") + "\n");
console.log(stable(summary));
