#!/usr/bin/env node
/**
 * Kennesaw building permits from the Cobb qPublic parcel pages we already
 * captured (appraisal job full-20261126, page.full.html.gz per parcel). No
 * source traffic.
 *
 * Why: Kennesaw's building permits are in iWorQ module 600, which needs a
 * contractor access code. The county assessor's qPublic page prints a
 * "Permits" table (Date, Number, Amount, Purpose) for every parcel, and on
 * parcels in tax district 3 (City of Kennesaw) those are the city's permits:
 * 6-digit YYNNNN numbers from 2018 (260780), 5-digit 2017 numbers, the legacy
 * RP-/CP-/OP-<month>-<yy>-<seq> scheme (2006-2017) and older RP2003-272 / 01-00273
 * forms. Cobb County formats on the same pages (7-digit 2000-2008, YYYY-NNNN[NN])
 * are pre-annexation county permits and are excluded (kept in excluded.jsonl).
 *
 * No contractor, status or inspection data; the date is the assessor's permit
 * date (mapped to permit_issue_date). Linked by the parcel id of the page itself.
 *
 *   node capture/permits/permit-browser/kennesaw-qpublic.mjs [--job permits-browser-20261127] [--appraisal-job full-20261126]
 *
 * Output: runtime/data/artifacts/permits/cobb/<job>/bulk/kennesaw-qpublic/
 *   (summary.jurisdictionKey = "kennesaw": a supplemental route dir for bulk-linked.mjs)
 * Raw: runtime/data/permit-browser/kennesaw-qpublic/records.jsonl
 */
import { createHash } from "node:crypto";
import { createReadStream, existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import readline from "node:readline";
import { gunzipSync } from "node:zlib";

import { runtimeModule } from "../oracle-runtime.mjs";
const { atomicWriteJson } = await runtimeModule("src/permits/storage.mjs");
import { linkRecord, loadSeed, normalizeRecord, RUNTIME_DIR, STATE_ROOT } from "./snapshot.mjs";
import { money, text, usDate } from "./common.mjs";

export const QPUBLIC_ROUTE = {
  portal: "kennesaw-qpublic",
  jurisdictionKey: "kennesaw",
  sourceSystem: "cobb_qpublic_parcel_permits",
  adapterKey: "qpublic-capture-permits",
  detailFingerprintVersion: "qpublic-kennesaw-permits-v1",
  route: "Cobb qPublic parcel report Permits table (already-captured appraisal pages), parcels in tax district 3 (City of Kennesaw)",
};

const decode = (s) => String(s ?? "").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&#39;/g, "'");

/** qPublic page HTML -> [{date, number, amount, purpose}] from the Permits table. */
export function parseQpublicPermits(html) {
  const table = (/id="[^"]*gvwPermits"[^>]*>([\s\S]*?)<\/table>/.exec(html) ?? [])[1];
  if (!table) return [];
  const header = [...((/<thead>([\s\S]*?)<\/thead>/.exec(table) ?? [])[1] ?? "").matchAll(/<th[^>]*>([\s\S]*?)<\/th>/g)].map((m) => text(decode(m[1])));
  const body = (/<tbody>([\s\S]*?)<\/tbody>/.exec(table) ?? [])[1] ?? "";
  const out = [];
  for (const tr of body.match(/<tr>[\s\S]*?<\/tr>/g) ?? []) {
    const cells = [...tr.matchAll(/<t[hd]\b[^>]*>([\s\S]*?)<\/t[hd]>/g)].map((m) => text(decode(m[1])));
    if (!cells.length) continue;
    const o = {};
    header.forEach((h, i) => {
      o[h ?? `col${i}`] = cells[i] ?? null;
    });
    out.push({ date: o.Date ?? null, number: o.Number ?? null, amount: o.Amount ?? null, purpose: o.Purpose ?? null, cells });
  }
  return out;
}

/** Permit-number format -> "kennesaw" | "cobb-county" | "unknown". */
export function classifyNumber(number) {
  const n = String(number ?? "").replace(/^`/, "").trim();
  if (!n) return { owner: "unknown", format: "empty" };
  const format = n.replace(/\d/g, "9");
  if (/^\d{7,8}$/.test(n) || /^\d{4}-\d{4,7}$/.test(n)) return { owner: "cobb-county", format };
  if (/^\d{6}$/.test(n) || /^\d{5}$/.test(n)) return { owner: "kennesaw", format };
  if (/^[A-Z]{1,5}-\d{1,2}-\d{2}-\d{3,6}$/.test(n)) return { owner: "kennesaw", format };
  if (/^[A-Z]{2}\d{4}-\d{1,4}$/.test(n) || /^[A-Z]{2}\d{7}$/.test(n)) return { owner: "kennesaw", format };
  if (/^\d{2}-\d{5}$/.test(n) || /^\d{4}-\d{1,3}$/.test(n)) return { owner: "kennesaw", format };
  return { owner: "unknown", format };
}

export function toSourceRecord(parcel, situs, p, captureRequest) {
  const number = String(p.number ?? "").replace(/^`/, "").trim() || null;
  const date = usDate(p.date);
  return {
    sourceRecordId: `${parcel}:${number}:${date ?? "nodate"}`,
    permitNumber: number,
    address: situs,
    parcelPrinted: parcel,
    permitType: text(p.purpose),
    status: null,
    workClass: null,
    description: text(p.purpose),
    dates: { issued: date },
    valuation: money(p.amount),
    fee: null,
    contractors: [],
    inspections: [],
    detailUrl: captureRequest?.url ?? null,
    detailDone: true,
    provenance: captureRequest,
    raw: { cells: p.cells, numberFormat: classifyNumber(number).format },
    harvestedAt: null,
  };
}

const sha256 = (v) => createHash("sha256").update(v).digest("hex");

async function main() {
  const argv = process.argv.slice(2);
  const arg = (k, d) => {
    const i = argv.indexOf(`--${k}`);
    return i >= 0 ? argv[i + 1] : d;
  };
  const jobId = arg("job", "permits-browser-20261127");
  const appraisalJob = arg("appraisal-job", "full-20261126");
  const appraisalDir = path.join(RUNTIME_DIR, "data/artifacts/appraisal/cobb", appraisalJob);
  const seedCsv = path.join(RUNTIME_DIR, "data/seeds/cobb.csv");
  const rl = readline.createInterface({ input: createReadStream(seedCsv), crlfDelay: Infinity });
  let header = null;
  const parcels = [];
  for await (const line of rl) {
    const cols = line.split(",");
    if (!header) {
      header = cols;
      continue;
    }
    const r = Object.fromEntries(header.map((h, i) => [h, cols[i]]));
    if (/^3\b/.test(String(r.tax_dist).trim())) parcels.push(r);
  }
  const { seed } = await loadSeed();
  const records = [];
  const excluded = [];
  let pages = 0;
  let missing = 0;
  let withTable = 0;
  const seen = new Set();
  for (const r of parcels) {
    const file = path.join(appraisalDir, r.parcel_id, "page.full.html.gz");
    if (!existsSync(file)) {
      missing += 1;
      continue;
    }
    pages += 1;
    const html = gunzipSync(readFileSync(file)).toString("utf8");
    const permits = parseQpublicPermits(html);
    if (!permits.length) continue;
    withTable += 1;
    let request = null;
    try {
      const receipt = JSON.parse(readFileSync(path.join(appraisalDir, r.parcel_id, "capture-receipt.json"), "utf8"));
      const q = receipt.request?.multiValueQueryString ?? {};
      const qs = Object.entries(q).map(([k, v]) => `${k}=${encodeURIComponent(v[0])}`).join("&");
      request = { url: `${receipt.request.url}?${qs}`, method: receipt.request.method ?? "GET", capture: path.relative(RUNTIME_DIR, file), appraisalJob };
    } catch {
      request = { url: null, method: "GET", capture: path.relative(RUNTIME_DIR, file), appraisalJob };
    }
    for (const p of permits) {
      const rec = toSourceRecord(r.parcel_id, r.situs_address || null, p, request);
      if (seen.has(rec.sourceRecordId)) continue;
      seen.add(rec.sourceRecordId);
      const cls = classifyNumber(rec.permitNumber);
      rec.raw.numberOwner = cls.owner;
      if (cls.owner === "cobb-county") excluded.push({ ...rec, reason: "cobb-county-number-format" });
      else records.push(rec);
    }
  }
  const stateDir = path.join(STATE_ROOT, "kennesaw-qpublic");
  mkdirSync(stateDir, { recursive: true });
  const recordsPath = path.join(stateDir, "records.jsonl");
  writeFileSync(recordsPath, records.map((x) => `${JSON.stringify(x)}\n`).join(""));

  const linked = [];
  const unlinked = [];
  const reasons = {};
  for (const rec of records) {
    const link = linkRecord(rec, seed);
    if (!link.parcel) {
      reasons[link.reason] = (reasons[link.reason] ?? 0) + 1;
      unlinked.push({ sourceRecordId: rec.sourceRecordId, reason: link.reason, permitNumber: rec.permitNumber, address: rec.address, sourceParcelPrinted: rec.parcelPrinted, provenance: rec.provenance });
      continue;
    }
    linked.push(normalizeRecord(rec, link.parcel, link.linkResolution, QPUBLIC_ROUTE));
  }
  const dir = path.join(RUNTIME_DIR, "data/artifacts/permits/cobb", jobId, "bulk", "kennesaw-qpublic");
  mkdirSync(dir, { recursive: true });
  const jsonl = (rows) => rows.map((x) => `${JSON.stringify(x)}\n`).join("");
  writeFileSync(path.join(dir, "linked-permits.jsonl"), jsonl(linked));
  writeFileSync(path.join(dir, "unlinked.jsonl"), jsonl(unlinked));
  writeFileSync(path.join(dir, "excluded.jsonl"), jsonl(excluded));
  const count = (rows, f) => rows.reduce((a, x) => ((a[f(x)] = (a[f(x)] ?? 0) + 1), a), {});
  const years = count(records, (x) => (x.dates.issued ?? "none").slice(0, 4));
  const formats = Object.entries(count(records, (x) => x.raw.numberFormat)).sort((a, b) => b[1] - a[1]);
  const dates = linked.map((x) => x.permit_issue_date).filter(Boolean).sort();
  const summary = {
    schemaVersion: "elephant.permit-bulk-snapshot-summary.v1",
    countyKey: "cobb",
    jobId,
    jurisdictionKey: "kennesaw",
    routeKey: "kennesaw-qpublic",
    adapterKey: QPUBLIC_ROUTE.adapterKey,
    detailFingerprintVersion: QPUBLIC_ROUTE.detailFingerprintVersion,
    completedAt: new Date().toISOString(),
    snapshotSha256: sha256(JSON.stringify(records)),
    sourceRecordCount: records.length,
    linkedPermitCount: linked.length,
    linkedParcelCount: new Set(linked.map((x) => x.parcel_identifier)).size,
    unlinkedCount: unlinked.length,
    unlinkedByReason: reasons,
    excludedCobbCountyFormat: excluded.length,
    seedParcelCount: seed.parcels.size,
    kennesawParcels: parcels.length,
    pagesRead: pages,
    pagesMissing: missing,
    parcelsWithPermitTable: withTable,
    numberFormats: Object.fromEntries(formats),
    byYear: Object.fromEntries(Object.entries(years).sort()),
    dateCoverage: { permit_issue_date: { count: dates.length, min: dates[0] ?? null, max: dates.at(-1) ?? null } },
    harvestComplete: true,
    identityRecordsWritten: 0,
  };
  await atomicWriteJson(path.join(dir, "summary.json"), summary);
  await atomicWriteJson(path.join(dir, "manifest.json"), {
    schemaVersion: "elephant.permit-browser-bulk-manifest.v1",
    countyKey: "cobb",
    jobId,
    jurisdictionKey: "kennesaw",
    portal: QPUBLIC_ROUTE.portal,
    adapterKey: QPUBLIC_ROUTE.adapterKey,
    route: QPUBLIC_ROUTE.route,
    sourceRecordsPath: path.relative(RUNTIME_DIR, recordsPath),
    sourceRecordsSha256: sha256(readFileSync(recordsPath)),
    appraisalJob,
    egress: "none (offline parse of already-captured qPublic pages)",
    files: ["linked-permits.jsonl", "unlinked.jsonl", "excluded.jsonl", "summary.json", "README.md"],
    writtenAt: new Date().toISOString(),
  });
  writeFileSync(
    path.join(dir, "README.md"),
    `# Kennesaw building permits from captured qPublic pages — ${jobId}

Source: the Cobb Tax Assessor qPublic parcel report "Permits" table (Date, Number, Amount, Purpose), read from the
pages already captured by appraisal job \`${appraisalJob}\` (\`runtime/data/artifacts/appraisal/cobb/${appraisalJob}/<parcel>/page.full.html.gz\`).
No new source requests. Built by \`capture/permits/permit-browser/kennesaw-qpublic.mjs\`.

Scope: parcels whose seed \`tax_dist\` is 3 (City of Kennesaw): ${parcels.length} parcels, ${pages} pages read, ${withTable} with a Permits table.

Why this route: Kennesaw's building permits are in iWorQ module 600, which needs a contractor access code; module 601
(searchable) is the Planning & Zoning register (see \`../kennesaw/\`). The assessor's table carries the city's permit numbers.

Attribution by number format: 6-digit YYNNNN (2018+), 5-digit (2017), RP-/CP-/OP-/SIGN-/DEMO-<m>-<yy>-<seq> (2006-2017),
RP2003-272 / BP2002-10 / 01-00273 / 2005-21 (2000-2006) are kept as Kennesaw permits; Cobb County formats (7-8 digits,
YYYY-NNNN..) are pre-annexation county permits and go to \`excluded.jsonl\` (${excluded.length}).

Fields: permit_number, permit_issue_date (assessor's permit date), estimated_job_value (Amount), improvement_type and
description (Purpose). No contractor, status, inspections or application dates. Linked by the page's own PARID (exact).

NOTE: the appraisal transform already emits these rows as property_improvement on the same parcels; publishing this
dir in the permits group as well would double them unless the publisher dedupes by permit number.

Counts: source ${records.length}, linked ${linked.length} (${summary.linkedParcelCount} parcels), unlinked ${unlinked.length}.
Issue dates ${summary.dateCoverage.permit_issue_date.min} .. ${summary.dateCoverage.permit_issue_date.max}.
`,
  );
  console.log(JSON.stringify({ dir: path.relative(RUNTIME_DIR, dir), ...summary, numberFormats: formats.slice(0, 12) }, null, 1));
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
