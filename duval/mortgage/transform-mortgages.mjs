#!/usr/bin/env node
/**
 * Step 3 (Transform) of the Duval mortgage flow: match each recorded mortgage to an Atlas
 * parcel from clerk metadata only, and convert it into the Mortgage data group using the
 * county per-property output contract (mortgage-transform.md §1–5).
 *
 * Evidence available in Duval (field inventory, docs/duval-mortgage-findings.md):
 *   P  printed RE number ("PIN 020007-1350") in the mortgage's own detail-page legal
 *   T  the deed sharing the clerk TransactionId -> Atlas deed (book/page) -> property;
 *      if that deed is not in Atlas, the deed's own printed PIN
 *   N  a borrower is an Atlas owner of the parcel (confirms only)
 *   D1 plain neighbouring deed (instrument +-1) outside the closing (candidate only)
 * Atlas Duval has no subdivision/lot text and the clerk no address: no L or A evidence.
 *
 * Inputs: the enriched index.json files, from S3 (the documented input):
 *           --index-s3 [<bucket>] (default MORTGAGE_DOCUMENTS_BUCKET) [--instruments <csv|sample.json>] [--year YYYY]
 *         or from a directory (offline replay): --index-dir <tree of index.json>;
 *         the Atlas county tables: --tables <tables CID> --cache <dir>, or --tables-fixture <dir> (tests);
 *         --manifest <lexicon manifest json>; output --out <run dir>.
 * Writes  <out>/groups/mortgage/<parcel>/data/...   (one directory per linked property)
 *         <out>/links/<instrument>.json             (decision per mortgage, inputs sha256)
 *         <out>/transform-summary.json, <out>/review-sample.csv
 * Deterministic: same inputs + Atlas CID + TRANSFORM_VERSION give byte-identical output.
 */
import { readFileSync, writeFileSync, mkdirSync, readdirSync, statSync, rmSync, existsSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { loadIndexes, instrumentList } from "./index-source.mjs";
import { openFixtureTables } from "./fixture-tables.mjs";
import { rebuildProperties } from "./atlas-records.mjs";
import { parseLegal } from "./clerk-parse.mjs";

export const TRANSFORM_VERSION = "duval-mortgage-transform-v2"; // v2: legal parser reads L31/B2/U806 (unlinked reasons only)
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

// ---------- normalization ----------
const LENDERISH = /MORTGAGE ELECTRONIC REGISTRATION|\bMERS\b|\bBANK\b|CREDIT UNION|LENDING|MORTGAGE|FINANCIAL|HOME ?LOANS?|FUNDING|\bFEDERAL\b|SECRETARY OF|HOUSING|\bTRUSTEE\b|SAVINGS|CAPITAL|\bFCU\b|LOAN/;
const ORG = /\b(LLC|L L C|INC|INCORPORATED|CORP|CORPORATION|CO|COMPANY|LP|LTD|TRUST|TRUSTEE|TR|THE|PA|PLLC|LLLP|ASSOCIATION|ASSN|HOMES|PROPERTIES|HOLDINGS|GROUP|PARTNERS|FUND|BUILDERS|DEVELOPMENT|INVESTMENTS?)\b/;
const isOrg = (n) => ORG.test(n);
function nameKey(raw) {
  const n = String(raw ?? "").toUpperCase().replace(/[^A-Z0-9 &]/g, " ").replace(/\s+/g, " ").trim();
  if (!n) return null;
  if (isOrg(n)) return "O:" + n.replace(/\b(LLC|L L C|INC|INCORPORATED|CORP|CORPORATION|CO|COMPANY|LP|LTD|TRUST|TRUSTEE|TR|THE|PA|PLLC|LLLP)\b/g, "").replace(/\bI\b/g, "1").replace(/\s+/g, "");
  const [last, first] = n.split(" "); // clerk indexes people LAST FIRST MIDDLE
  return first ? `P:${last}|${first}` : `P:${last}`;
}
const personKey = (first, last) => (first && last ? `P:${String(last).toUpperCase().replace(/[^A-Z0-9]/g, "")}|${String(first).toUpperCase().split(/\s+/)[0].replace(/[^A-Z0-9]/g, "")}` : null);
const normBookPage = (bp) => { const m = /^\s*0*(\d+)\s*\/\s*0*(\d+)\s*$/.exec(String(bp ?? "")); return m ? `${m[1]}/${m[2]}` : null; };
const legalTokens = (l) => new Set(String(l ?? "").toUpperCase().replace(/\bPIN\s*#?\s*\d{6}-?\d{4}\b/g, " ").replace(/[^A-Z0-9 ]/g, " ").split(/\s+/).filter(Boolean).map((w) => w.replace(/S$/, "")));
function legalSimilarity(a, b) { const A = legalTokens(a), B = legalTokens(b); if (!A.size || !B.size) return null; let i = 0; for (const x of A) if (B.has(x)) i++; return i / (A.size + B.size - i); }
const borrowersOf = (idx) => idx.clerk.grantors.filter((g) => !LENDERISH.test(g.toUpperCase()));
const lenderOf = (idx) => idx.clerk.grantees.find((g) => !/MORTGAGE ELECTRONIC REGISTRATION|\bMERS\b/i.test(g)) ?? null;

// ---------- closing deed (rule chosen by measurement: same TransactionId; 2+ deeds -> buyer = borrower, then nearest) ----------
function closingDeeds(idx) {
  const deeds = (idx.transaction?.documents ?? []).filter((d) => d.kind === "deed");
  if (deeds.length <= 1) return { deeds, rule: deeds.length ? "transactionId" : "none" };
  const borrowers = new Set(borrowersOf(idx).map(nameKey));
  const buyerMatch = deeds.filter((d) => d.grantees.some((g) => borrowers.has(nameKey(g))));
  if (buyerMatch.length === 1) return { deeds: buyerMatch, rule: "transactionId+buyer=borrower" };
  const pool = buyerMatch.length ? buyerMatch : deeds;
  const nearest = [...pool].sort((a, b) => Math.abs(a.offset) - Math.abs(b.offset) || a.offset - b.offset)[0];
  return { deeds: [nearest], rule: buyerMatch.length ? "transactionId+buyer=borrower+nearest" : "transactionId+nearest" };
}

// ---------- Atlas spine (only the keys this run needs) ----------
const wantBookPages = new Set();
const wantPins = new Set();
for (const { index } of mortgages) {
  for (const p of index.clerk.parcelNumbers ?? []) wantPins.add(p);
  for (const d of index.transaction?.documents ?? []) {
    if (d.kind === "deed") { const bp = normBookPage(d.bookPage); if (bp) wantBookPages.add(bp); for (const p of d.printedParcelNumbers ?? []) wantPins.add(p); }
  }
}
const t = args["tables-fixture"] ? openFixtureTables(args["tables-fixture"]) : await (await import("./atlas-tables.mjs")).openTables(args.tables, cache);
const TABLES_CID = args["tables-fixture"] ? t.tablesCid : args.tables;
const deedProps = new Map(); // book/page -> Set(property_cid)
for await (const r of t.rows("deed", ["book", "page", "property_cid"])) {
  const bp = normBookPage(`${r.book}/${r.page}`);
  if (bp && wantBookPages.has(bp)) { if (!deedProps.has(bp)) deedProps.set(bp, new Set()); deedProps.get(bp).add(r.property_cid); }
}
const pinProps = new Map(); // 10-digit RE -> Set(property_cid)
const propInfo = new Map(); // property_cid -> { parcel, legal }
const wantProps = new Set([...deedProps.values()].flatMap((s) => [...s]));
for await (const r of t.rows("property", ["parcel_identifier", "property_legal_description_text", "property_cid"])) {
  const pin = String(r.parcel_identifier).slice(0, 10);
  if (wantPins.has(pin)) { if (!pinProps.has(pin)) pinProps.set(pin, new Set()); pinProps.get(pin).add(r.property_cid); wantProps.add(r.property_cid); }
  if (wantProps.has(r.property_cid) || wantPins.has(pin)) propInfo.set(r.property_cid, { parcel: r.parcel_identifier, legal: r.property_legal_description_text });
}
// second pass for deed properties seen before their row
for await (const r of t.rows("property", ["parcel_identifier", "property_legal_description_text", "property_cid"])) if (wantProps.has(r.property_cid) && !propInfo.has(r.property_cid)) propInfo.set(r.property_cid, { parcel: r.parcel_identifier, legal: r.property_legal_description_text });
const owners = new Map(); // property_cid -> Set(nameKey)
const addOwner = (pc, k) => { if (!k || !wantProps.has(pc)) return; if (!owners.has(pc)) owners.set(pc, new Set()); owners.get(pc).add(k); };
for await (const r of t.rows("person", ["first_name", "last_name", "property_cid"])) addOwner(r.property_cid, personKey(r.first_name, r.last_name));
for await (const r of t.rows("company", ["name", "property_cid"])) addOwner(r.property_cid, nameKey(r.name));
const situs = new Map();
for await (const r of t.rows("address", ["unnormalized_address", "postal_code", "property_cid"])) if (r.postal_code && wantProps.has(r.property_cid)) situs.set(r.property_cid, r.unnormalized_address);
let lastSale = "";
for await (const r of t.rows("sales_history", ["ownership_transfer_date"])) if ((r.ownership_transfer_date ?? "") > lastSale) lastSale = r.ownership_transfer_date;

// ---------- decide ----------
const parcelOf = (pc) => propInfo.get(pc)?.parcel ?? null;
const isMaster = (pc) => /0000[A-Z]?$/.test(parcelOf(pc) ?? "");
function decide(idx) {
  const ev = { P: [], T: [], N: [], D1: [] };
  const notes = [];
  for (const pin of idx.clerk.parcelNumbers ?? []) for (const pc of pinProps.get(pin) ?? []) ev.P.push(pc);
  if ((idx.clerk.parcelNumbers ?? []).length && !ev.P.length) notes.push("printed_pin_not_in_atlas");
  const closing = closingDeeds(idx);
  let deedInAtlas = null;
  for (const d of closing.deeds) {
    const bp = normBookPage(d.bookPage);
    const viaDeed = [...(deedProps.get(bp) ?? [])];
    deedInAtlas = viaDeed.length > 0;
    if (viaDeed.length) ev.T.push(...viaDeed.map((pc) => ({ pc, via: "atlas_deed", bookPage: d.bookPage, instrument: d.instrument })));
    else for (const pin of d.printedParcelNumbers ?? []) for (const pc of pinProps.get(pin) ?? []) ev.T.push({ pc, via: "deed_printed_pin", bookPage: d.bookPage, instrument: d.instrument });
  }
  const borrowers = new Set(borrowersOf(idx).map(nameKey).filter(Boolean));
  const strong = new Map(); // pc -> methods
  for (const pc of ev.P) strong.set(pc, new Set([...(strong.get(pc) ?? []), "P"]));
  for (const { pc } of ev.T) strong.set(pc, new Set([...(strong.get(pc) ?? []), "T"]));
  for (const pc of strong.keys()) if ([...(owners.get(pc) ?? [])].some((k) => borrowers.has(k))) ev.N.push(pc);
  const pSet = new Set(ev.P), tSet = new Set(ev.T.map((x) => x.pc));
  let decided = null, reason = null, conflict = null;
  if (strong.size === 1) decided = [...strong.keys()][0];
  else if (strong.size > 1) {
    if (pSet.size && tSet.size && [...pSet].every((p) => !tSet.has(p))) {
      // P and T disagree: prefer P, except a master/parent P with a child T.
      conflict = { P: [...pSet].map(parcelOf), T: [...tSet].map(parcelOf) };
      const pOnly = [...pSet].filter((p) => !isMaster(p));
      if (pOnly.length === 1) decided = pOnly[0];
      else if (pOnly.length === 0 && tSet.size === 1) decided = [...tSet][0];
      else reason = "conflict";
    } else {
      // one evidence names several parcels: let the other strong evidence or N pick one
      const both = [...strong.entries()].filter(([, m]) => m.size > 1).map(([pc]) => pc);
      const byN = [...strong.keys()].filter((pc) => ev.N.includes(pc));
      if (both.length === 1) decided = both[0];
      else if (byN.length === 1) decided = byN[0];
      else reason = "ambiguous";
    }
  } else {
    const legal = (idx.clerk.legalDescriptions ?? []).join(" ").trim();
    const flags = parseLegal(legal);
    if (closing.deeds.length && deedInAtlas === false) reason = idx.clerk.recordDateTime > lastSale ? "recorded_after_atlas_roll" : "deed_not_in_atlas";
    else if (!legal) reason = "no_legal";
    else if (flags.condo) reason = "condo_unit";
    else if (flags.acreage) reason = "acreage_or_survey";
    else reason = "no_closing_deed_and_no_property_field";
  }
  const methods = decided ? [...strong.get(decided)].sort() : [];
  return {
    decided, reason, conflict, methods, closingRule: closing.rule,
    tier: !decided ? null : methods.length > 1 ? "P+T" : methods[0],
    nameConfirmed: decided ? ev.N.includes(decided) : false,
    legalSimilarity: closing.deeds.length ? legalSimilarity((idx.clerk.legalDescriptions ?? []).join(" "), closing.deeds[0].legal) : null,
    evidence: {
      P: [...pSet].map(parcelOf), T: ev.T.map((x) => ({ ...x, parcel: parcelOf(x.pc), pc: undefined })),
      N: ev.N.map(parcelOf), closingDeeds: closing.deeds.map((d) => ({ instrument: d.instrument, bookPage: d.bookPage, grantees: d.grantees })),
    },
    notes,
  };
}

// ---------- convert ----------
const BASE = "https://or.duvalclerk.com";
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
    rule: link.closingRule,
    related_documents: (idx.transaction?.documents ?? []).map((d) => ({ instrument: d.instrument, book_page: d.bookPage, doc_type: d.docType, offset: d.offset })),
  },
  link: {
    methods: link.methods,
    evidence: { P: link.evidence.P, T: link.evidence.T.map((x) => ({ parcel: x.parcel, via: x.via, instrument: x.instrument, book_page: x.bookPage })) },
  },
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
    reason: link.reason, methods: link.methods, tier: link.tier, nameConfirmed: link.nameConfirmed, legalSimilarity: link.legalSimilarity, conflict: link.conflict,
    closingRule: link.closingRule, evidence: link.evidence, notes: link.notes,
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
  writeFileSync(join(dir, "property.json"), stable(r.property) + "\n");
  const links = [];
  loans.sort((a, b) => a.m.index.clerk.instrument.localeCompare(b.m.index.clerk.instrument)).forEach(({ m, link }, i) => {
    const n = i + 1;
    writeFileSync(join(dir, `loan_${n}.json`), stable(loanRecord(m.index, link)) + "\n");
    writeFileSync(join(dir, `relationship_property_loan_${n}.json`), stable({ from: { "/": "./property.json" }, to: { "/": `./loan_${n}.json` } }) + "\n");
    links.push({ "/": `./relationship_property_loan_${n}.json` });
  });
  writeFileSync(join(dir, `${MORTGAGE_CID}.json`), stable({ label: "Mortgage", relationships: { property_has_loan: links } }) + "\n");
}

// ---------- summary, measurement, review sample ----------
const count = (f) => results.reduce((acc, r) => { const k = f(r); if (k != null) acc[k] = (acc[k] ?? 0) + 1; return acc; }, {});
const bothPT = results.filter((r) => r.evidence.P.length && r.evidence.T.length);
const agreePT = bothPT.filter((r) => r.evidence.T.some((t) => r.evidence.P.includes(t.parcel)));
const summary = {
  transformVersion: TRANSFORM_VERSION, atlasTablesCid: TABLES_CID, atlasCountyRootCid: t.countyRoot, expectedPropertyCids: Object.fromEntries([...rebuilt].map(([pc, r]) => [parcelOf(pc), r.cids])), atlasLastSaleDate: lastSale,
  manifest: { Mortgage: MORTGAGE_CID, Seed: SEED_CID }, sourcePayload: withPayload,
  indexInput: { from: indexDir ? "dir" : "s3", enriched: mortgages.length, notEnriched: loaded.notEnriched },
  mortgages: results.length, linked: results.filter((r) => r.parcel).length,
  linkedByTier: count((r) => r.tier), nameConfirmedLinked: results.filter((r) => r.parcel && r.nameConfirmed).length,
  unlinkedByReason: count((r) => (r.parcel ? null : r.reason)), conflicts: results.filter((r) => r.conflict).length,
  closingRule: count((r) => r.closingRule),
  agreement: (() => {
    const tl = results.filter((r) => r.parcel && r.methods.includes("T"));
    const withLegal = tl.filter((r) => r.legalSimilarity != null);
    const legalAgree = withLegal.filter((r) => r.legalSimilarity >= 0.8);
    const eitherAgree = tl.filter((r) => (r.legalSimilarity ?? 0) >= 0.8 || r.nameConfirmed);
    return { P_and_T_both: bothPT.length, P_T_agree: agreePT.length, T_linked: tl.length, T_vs_clerk_legal: { compared: withLegal.length, agree: legalAgree.length }, T_vs_owner_name: { agree: tl.filter((r) => r.nameConfirmed).length }, T_vs_legal_or_name: { agree: eitherAgree.length }, T_disagreeing: tl.filter((r) => !((r.legalSimilarity ?? 0) >= 0.8 || r.nameConfirmed)).map((r) => r.instrument) };
  })(),
  properties: byProperty.size - held.length, held,
};
writeFileSync(join(out, "transform-summary.json"), stable(summary) + "\n");

// Review packet: a random 30 linked mortgages per evidence tier (all of them when fewer).
const csv = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
const lines = [["tier", "instrument", "record_date", "doc_type", "borrowers", "lender", "mortgage_legal", "closing_deed", "deed_legal", "deed_grantees", "parcel", "atlas_legal", "atlas_situs", "legal_similarity", "name_confirmed", "clerk_detail_url", "verdict", "reviewer_note"].join(",")];
const reviewSeed = Number(args["review-seed"] ?? 30);
for (const tier of Object.keys(summary.linkedByTier).sort()) {
  const pool = results.filter((r) => r.tier === tier).sort((a, b) => sha(`${reviewSeed}|${a.instrument}`).localeCompare(sha(`${reviewSeed}|${b.instrument}`))).slice(0, 30);
  for (const r of pool) {
    const deed = (r.index.transaction?.documents ?? []).find((d) => r.evidence.closingDeeds.some((c) => c.instrument === d.instrument));
    lines.push([tier, r.instrument, r.recordDate, r.docType, borrowersOf(r.index).join("; "), lenderOf(r.index), r.index.clerk.legalDescriptions.join(" | "),
      deed ? `${deed.instrument} (${deed.bookPage})` : "", deed?.legal ?? "", deed?.grantees.join("; ") ?? "", r.parcel, propInfo.get(r.propertyCid)?.legal, situs.get(r.propertyCid), r.legalSimilarity?.toFixed(2),
      r.nameConfirmed ? "yes" : "no", `${BASE}/Details/GetDocumentByInstrumentNumber/OR/${r.instrument}`, "", ""].map(csv).join(","));
  }
}
writeFileSync(join(out, "review-sample.csv"), lines.join("\n") + "\n");
console.log(stable(summary));
