/**
 * Bulk-snapshot writer for the browser-harvested Cobb permit portals.
 *
 * Input: the harvester's checkpointed source records
 * (`runtime/data/permit-browser/<portal>/records.jsonl`), one JSON object per
 * permit with the fields below plus `provenance` (request URL, method and the
 * form parameters needed to reproduce it).
 *
 * Output (same layout `bin/permit-bulk-snapshot.mjs` writes and
 * `src/permits/bulk-linked.mjs` reads):
 *   <runtime>/data/artifacts/permits/cobb/permits-browser-<YYYYMMDD>/bulk/<jurisdiction>/
 *     manifest.json, linked-permits.jsonl, unlinked.jsonl, summary.json
 *
 * Linking (src/permits/seed-link.mjs rules): exact PARID first (with the
 * single-account land-PIN fallback), else a unique exact situs. Ambiguous or
 * absent evidence stays unlinked with its reason.
 */
import { createHash } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import readline from "node:readline";

import { RUNTIME_DIR, runtimeModule } from "../oracle-runtime.mjs";
const { requirePermitProfile } = await runtimeModule("src/counties/permit-profiles.mjs");
const { createStablePermitId, normalizedPermitRecordSchema } = await runtimeModule("src/permits/contracts.mjs");
const { isRoofPermit, normalizeSourcePayload, tryNormalizeParcelIdentifier } = await runtimeModule("src/permits/normalization.mjs");
const { buildSeedContext, linkParcelWithPinFallback, linkUniqueSitus } = await runtimeModule("src/permits/seed-link.mjs");
const { parseSitus } = await runtimeModule("src/permits/situs-match.mjs");
const { atomicWriteJson } = await runtimeModule("src/permits/storage.mjs");

export { RUNTIME_DIR };
export const STATE_ROOT = path.join(RUNTIME_DIR, "data/permit-browser");
const SEED = path.join(RUNTIME_DIR, "data/seeds/cobb.csv");

const sha256 = (value) => createHash("sha256").update(value).digest("hex");
const text = (value) => {
  const normalized = String(value ?? "").replace(/\s+/g, " ").trim();
  return normalized || null;
};

export async function readJsonl(filePath) {
  const rows = [];
  try {
    const rl = readline.createInterface({ input: createReadStream(filePath), crlfDelay: Infinity });
    for await (const line of rl) if (line.trim()) rows.push(JSON.parse(line));
  } catch (error) {
    if (error?.code !== "ENOENT") throw error;
  }
  return rows;
}

/**
 * Stream a JSONL file into a Map keyed by `key` (last line wins) without
 * holding superseded lines: records.jsonl appends a new line per detail
 * refresh, so it grows past what an array of every line can hold.
 */
export async function readLatestJsonl(filePath, key = "sourceRecordId") {
  const out = new Map();
  try {
    const rl = readline.createInterface({ input: createReadStream(filePath), crlfDelay: Infinity });
    for await (const line of rl) {
      if (!line.trim()) continue;
      const row = JSON.parse(line);
      out.set(row[key], row);
    }
  } catch (error) {
    if (error?.code !== "ENOENT") throw error;
  }
  return out;
}

function writeJsonl(filePath, rows) {
  return new Promise((resolve, reject) => {
    const stream = createWriteStream(filePath);
    stream.on("error", reject);
    stream.on("finish", resolve);
    for (const row of rows) stream.write(`${JSON.stringify(row)}\n`);
    stream.end();
  });
}

let seedPromise = null;
export function loadSeed() {
  seedPromise ??= (async () => {
    const profile = requirePermitProfile("cobb");
    return { profile, seed: buildSeedContext(profile, await readFile(SEED, "utf8")) };
  })();
  return seedPromise;
}

/**
 * Link one source record to the seed. A printed parcel (from the detail page)
 * links by exact PARID (or a single-account land PIN) and replaces the situs
 * link; the situs result it replaced is kept in `linkResolution.situsCheck`
 * (confirmed / contradicted / situs-unlinked). Without a usable printed
 * parcel, a unique exact situs links.
 */
export function linkRecord(record, seed) {
  const printed = text(record.parcelPrinted);
  const normalized = printed ? tryNormalizeParcelIdentifier("digits-11", printed) : null;
  const situs = parseSitus(record.address);
  const bySitus = situs ? linkUniqueSitus(situs, seed) : { parcel: null, reason: "no-house-number-or-street" };
  if (normalized) {
    const byParcel = linkParcelWithPinFallback(normalized, seed);
    if (byParcel.parcel) {
      const agreement = !bySitus.parcel ? "situs-unlinked" : bySitus.parcel === byParcel.parcel ? "confirmed" : "contradicted";
      return {
        parcel: byParcel.parcel,
        linkResolution: {
          rule: byParcel.linkResolution?.rule ?? "exact-parid",
          ...(byParcel.linkResolution ?? {}),
          situsCheck: { agreement, situsParcel: bySitus.parcel ?? null, situsReason: bySitus.parcel ? null : bySitus.reason, situsKey: bySitus.linkResolution?.situsKey ?? bySitus.situsKey ?? null },
        },
      };
    }
  }
  if (bySitus.parcel) {
    return {
      ...bySitus,
      linkResolution: {
        ...bySitus.linkResolution,
        ...(printed ? { printedParcel: printed, printedParcelOutcome: normalized ? "parcel-not-in-seed" : "printed-parcel-not-a-parcel-identifier" } : {}),
      },
    };
  }
  if (situs) return { ...bySitus, sourceParcelPrinted: printed, sourceParcelNormalized: normalized, ...(normalized ? { printedParcelOutcome: "parcel-not-in-seed" } : {}) };
  return {
    parcel: null,
    reason: printed ? (normalized ? "parcel-not-in-seed" : "printed-parcel-not-a-parcel-identifier") : "no-printed-parcel-or-situs",
    sourceParcelPrinted: printed,
    sourceParcelNormalized: normalized,
  };
}

/** Map a harvested source record to the normalized permit record contract. */
export function normalizeRecord(record, parcel, linkResolution, { jurisdictionKey, sourceSystem, detailFingerprintVersion }) {
  const description = text(record.description);
  const contractors = (record.contractors ?? [])
    .filter((c) => text(c.businessName))
    .map((c) => ({
      businessName: text(c.businessName),
      licenseNumber: text(c.licenseNumber),
      qualifierName: text(c.qualifierName),
      sourceRole: text(c.sourceRole),
      phone: text(c.phone),
      email: text(c.email),
    }));
  return normalizedPermitRecordSchema.parse({
    schemaVersion: "elephant.normalized-permit-record.v1",
    property_improvement_id: createStablePermitId({ countyKey: "cobb", jurisdictionKey, sourceRecordId: record.sourceRecordId }),
    property_id: null,
    parcel_identifier: parcel,
    permit_number: text(record.permitNumber) ?? record.sourceRecordId,
    improvement_type: text(record.permitType),
    improvement_status: text(record.status),
    improvement_action: text(record.workClass) ?? null,
    permit_issue_date: record.dates?.issued ?? null,
    application_received_date: record.dates?.applied ?? null,
    final_inspection_date: record.dates?.finalInspection ?? null,
    permit_close_date: record.dates?.closed ?? null,
    completion_date: record.dates?.completed ?? null,
    expiration_date: record.dates?.expires ?? null,
    opened_date: record.dates?.opened ?? null,
    source_system: sourceSystem,
    county_name: "Cobb",
    project_description: description,
    description,
    estimated_job_value: Number.isFinite(record.valuation) && record.valuation >= 0 ? record.valuation : null,
    fee: Number.isFinite(record.fee) && record.fee >= 0 ? record.fee : null,
    countyKey: "cobb",
    jurisdictionKey,
    sourceRecordId: record.sourceRecordId,
    sourceUrl: record.detailUrl ?? record.provenance?.url,
    requestedParcelIdentifier: parcel,
    requestedPropertyId: null,
    workAddress: text(record.address),
    isRoofPermit: isRoofPermit(record.permitType, description),
    contractors,
    inspections: (record.inspections ?? []).filter((i) => text(i.inspectionType)).map((i) => ({
      inspectionType: text(i.inspectionType),
      inspectionDate: i.inspectionDate ?? null,
      result: text(i.result),
    })),
    relatedRecords: [],
    sourcePayload: normalizeSourcePayload({
      sourceItem: record.raw ?? null,
      sourceParcelIdentifier: text(record.parcelPrinted),
      provenance: record.provenance ?? null,
      detailProvenance: record.detailProvenance ?? null,
      linkResolution: linkResolution ?? { rule: "exact-parid" },
      harvestedAt: record.harvestedAt ?? null,
      detailFingerprintVersion,
      // Detail-page extras with no normalized field (Accela v2): owner/applicant
      // as printed, work location, ASI text, upcoming inspections, workflow.
      ...(record.detailVersion >= 2
        ? {
            sourceDetail: record.rawDetail ?? null,
            owner: record.owner ?? null,
            applicant: record.applicant ?? null,
            workLocation: record.workLocation ?? null,
            inspectionsUpcoming: record.inspectionsUpcoming ?? [],
            inspectionsLoaded: record.inspectionsLoaded ?? null,
            inspectionsCompletedCount: record.inspectionsCompletedCount ?? null,
            inspectionsTruncated: record.inspectionsTruncated ?? null,
            ...(record.workflow ? { workflow: record.workflow } : {}),
          }
        : {}),
    }),
  });
}

/**
 * Build the bulk snapshot for one portal from its checkpointed records.
 * `routeInfo` = { portal, jurisdictionKey, sourceSystem, adapterKey,
 * detailFingerprintVersion, route, historyBoundary, harvestState }.
 */
export async function writeBulkSnapshot({ jobId, routeInfo, recordsPath }) {
  const { seed } = await loadSeed();
  // Last write wins per source record (detail refreshes append).
  const bySource = await readLatestJsonl(recordsPath);
  const records = [...bySource.values()].sort((a, b) => a.sourceRecordId.localeCompare(b.sourceRecordId));
  const linked = [];
  const unlinked = [];
  const reasons = {};
  const rules = {};
  const situsVsParid = { confirmed: 0, contradicted: 0, "situs-unlinked": 0 };
  for (const record of records) {
    const link = linkRecord(record, seed);
    if (!link.parcel) {
      reasons[link.reason] = (reasons[link.reason] ?? 0) + 1;
      const { parcel: _p, reason, ...details } = link;
      unlinked.push({
        sourceRecordId: record.sourceRecordId,
        reason,
        permitNumber: record.permitNumber ?? null,
        address: record.address ?? null,
        sourceParcelPrinted: record.parcelPrinted ?? null,
        ...details,
        provenance: record.provenance ?? null,
      });
      continue;
    }
    const rule = link.linkResolution?.rule ?? "exact-parid";
    rules[rule] = (rules[rule] ?? 0) + 1;
    const agreement = link.linkResolution?.situsCheck?.agreement;
    if (agreement) situsVsParid[agreement] += 1;
    linked.push(normalizeRecord(record, link.parcel, link.linkResolution, routeInfo));
  }
  const dir = path.join(RUNTIME_DIR, "data/artifacts/permits/cobb", jobId, "bulk", routeInfo.jurisdictionKey);
  await mkdir(dir, { recursive: true });
  await writeJsonl(path.join(dir, "linked-permits.jsonl"), linked);
  await writeJsonl(path.join(dir, "unlinked.jsonl"), unlinked);
  const recordsBuffer = await readFile(recordsPath).catch(() => Buffer.from(""));
  const snapshotSha256 = sha256(JSON.stringify(records));
  const contacts = linked.flatMap((r) => r.contractors);
  const manifest = {
    schemaVersion: "elephant.permit-browser-bulk-manifest.v1",
    countyKey: "cobb",
    jobId,
    jurisdictionKey: routeInfo.jurisdictionKey,
    portal: routeInfo.portal,
    adapterKey: routeInfo.adapterKey,
    route: routeInfo.route,
    historyBoundary: routeInfo.historyBoundary ?? null,
    detailScope: routeInfo.detailScope ?? null,
    egress: "US SOCKS tunnel (cobb-us-socks.service) via Cobb permit browser over CDP",
    challengePolicy: "human-solved only (no solver service); hard blocks back off 15 min, pause after 3",
    sourceRecordsPath: path.relative(RUNTIME_DIR, recordsPath),
    sourceRecordsSha256: sha256(recordsBuffer),
    harvestState: routeInfo.harvestState ?? null,
    files: ["linked-permits.jsonl", "unlinked.jsonl", "summary.json"],
    writtenAt: new Date().toISOString(),
  };
  await atomicWriteJson(path.join(dir, "manifest.json"), manifest);
  const summary = {
    schemaVersion: "elephant.permit-bulk-snapshot-summary.v1",
    countyKey: "cobb",
    jobId,
    jurisdictionKey: routeInfo.jurisdictionKey,
    routeKey: "primary",
    adapterKey: routeInfo.adapterKey,
    detailFingerprintVersion: routeInfo.detailFingerprintVersion,
    completedAt: new Date().toISOString(),
    snapshotSha256,
    sourceRecordCount: records.length,
    linkedPermitCount: linked.length,
    linkedParcelCount: new Set(linked.map((r) => r.parcel_identifier)).size,
    unlinkedCount: unlinked.length,
    linkedByRule: rules,
    // Records whose detail page printed a PARID that linked: how the address-only
    // (unique situs) rule would have done on the same records.
    situsVsParid,
    detailRecords: records.filter((r) => r.detailDone).length,
    unlinkedByReason: reasons,
    seedParcelCount: seed.parcels.size,
    contactsAsPrinted: {
      total: contacts.length,
      withLicenseNumber: contacts.filter((c) => c.licenseNumber).length,
      byRole: contacts.reduce((acc, c) => {
        acc[c.sourceRole] = (acc[c.sourceRole] ?? 0) + 1;
        return acc;
      }, {}),
    },
    dateCoverage: Object.fromEntries(
      ["permit_issue_date", "application_received_date", "completion_date"].map((field) => {
        const values = linked.map((r) => r[field]).filter(Boolean).sort();
        return [field, { count: values.length, min: values[0] ?? null, max: values.at(-1) ?? null }];
      }),
    ),
    harvestComplete: routeInfo.harvestState?.complete ?? false,
    identityRecordsWritten: 0,
  };
  await atomicWriteJson(path.join(dir, "summary.json"), summary);
  return { dir, summary };
}
