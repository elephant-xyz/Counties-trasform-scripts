#!/usr/bin/env node
/**
 * Enumerate one bulk-capable permit source (an adapter exposing
 * `bulkSnapshot`) and link its records to a parcel seed.
 *
 *   node bin/permit-bulk-snapshot.mjs --county cobb --jurisdiction mableton \
 *     --job-id <id> --seed data/seeds/cobb.csv [--output <dir>] [--route <key>]
 *
 * `--route` selects a supplemental adapter route of the jurisdiction (for
 * example a county GIS extract under a login-gated portal); the route's
 * source must be public and bulk-enumerable even when the jurisdiction's
 * primary portal is blocked.
 *
 * Writes under `<output>/bulk/<jurisdiction>/`: immutable raw pages/files,
 * `snapshot.json`, `linked-permits.jsonl` (normalized records bound to the
 * seed parcel whose identifier equals the source-printed parcel exactly),
 * `unlinked.jsonl` (with reason) and `summary.json`. Artifacts only: no DB
 * merge, no identity records, no publication.
 */
import { createWriteStream } from "node:fs";
import { mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { requirePermitProfile } from "../src/counties/permit-profiles.mjs";
import { createPermitAdapter } from "../src/permits/adapters/index.mjs";
import { buildSeedContext, linkExactParcel } from "../src/permits/seed-link.mjs";
import { atomicWriteJson } from "../src/permits/storage.mjs";

const RUNTIME_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function flags(argv) {
  const parsed = {};
  for (let index = 0; index < argv.length; index += 1) {
    const key = argv[index];
    if (!key.startsWith("--")) throw new Error(`Unexpected argument ${key}`);
    parsed[key.slice(2)] = argv[index + 1];
    index += 1;
  }
  return parsed;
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

async function main() {
  const options = flags(process.argv.slice(2));
  for (const required of ["county", "jurisdiction", "job-id", "seed"]) {
    if (!options[required]) throw new Error(`--${required} is required`);
  }
  const profile = requirePermitProfile(options.county);
  const jurisdiction = profile.jurisdictions.find(
    (candidate) => candidate.key === options.jurisdiction,
  );
  if (!jurisdiction) throw new Error(`Unknown jurisdiction ${options.jurisdiction}`);
  let sourceJurisdiction = jurisdiction;
  if (options.route) {
    const route = jurisdiction.adapterRoutes.find((candidate) => candidate.key === options.route);
    const source = jurisdiction.sources.find((candidate) => candidate.adapterRouteKey === options.route);
    if (!route || !source) throw new Error(`Unknown route ${options.route} on ${jurisdiction.key}`);
    if (source.access !== "public" || !["certified", "bounded-only"].includes(source.enumerationStatus)) {
      throw new Error(`Route ${options.route} source ${source.key} is not public and enumerable`);
    }
    sourceJurisdiction = {
      ...jurisdiction,
      adapterKey: route.adapterKey,
      adapterConfig: route.adapterConfig,
    };
  } else if (jurisdiction.status !== "supported") {
    throw new Error(`${jurisdiction.key} is ${jurisdiction.status}; bulk snapshot refused`);
  }
  const outputDir = path.resolve(
    options.output ??
      path.join(RUNTIME_DIR, "data/artifacts/permits", profile.countyKey, options["job-id"]),
  );
  const bulkDir = path.join(outputDir, "bulk");
  await mkdir(bulkDir, { recursive: true });

  const seed = buildSeedContext(profile, await readFile(options.seed, "utf8"));

  const adapter = createPermitAdapter(sourceJurisdiction, {
    countyKey: profile.countyKey,
    countyName: profile.countyName,
  });
  if (typeof adapter?.bulkSnapshot !== "function") {
    throw new Error(`${sourceJurisdiction.adapterKey} has no bulkSnapshot capability`);
  }
  const startedAt = Date.now();
  const subdir = options.route ?? jurisdiction.key;
  const bulk = await adapter.bulkSnapshot({ outputDir: bulkDir, subdir });
  const elapsedMs = Date.now() - startedAt;

  const linked = [];
  const unlinked = [];
  const reasons = {};
  const count = (reason) => {
    reasons[reason] = (reasons[reason] ?? 0) + 1;
  };
  const linkRules = {};
  for (const record of bulk.sourceRecords) {
    let link;
    if (!record.normalizable) link = { parcel: null, reason: "not-a-building-permit-type" };
    else if (bulk.resolveLink) link = bulk.resolveLink(record, seed);
    else if (record.linkBlocker) link = { parcel: null, reason: record.linkBlocker };
    else if (!record.sourceParcelNormalized) {
      link = {
        parcel: null,
        reason: record.sourceParcelPrinted
          ? "printed-parcel-not-a-parcel-identifier"
          : "no-printed-parcel",
      };
    } else link = linkExactParcel(record.sourceParcelNormalized, seed);
    if (!link.parcel) {
      count(link.reason);
      const { parcel: _parcel, reason, ...details } = link;
      unlinked.push({
        sourceRecordId: record.sourceRecordId,
        reason,
        sourceParcelPrinted: record.sourceParcelPrinted ?? null,
        sourceParcelNormalized: record.sourceParcelNormalized ?? null,
        ...details,
      });
      continue;
    }
    const rule = link.linkResolution?.rule ?? "exact-parcel";
    linkRules[rule] = (linkRules[rule] ?? 0) + 1;
    linked.push(bulk.normalize(record, link.parcel, link.linkResolution ?? null));
  }
  const dir = path.join(bulkDir, subdir);
  const extras = bulk.writeExtras ? await bulk.writeExtras({ dir, seed }) : null;
  await writeJsonl(path.join(dir, "linked-permits.jsonl"), linked);
  await writeJsonl(path.join(dir, "unlinked.jsonl"), unlinked);
  const contacts = linked.flatMap((record) => record.contractors);
  const summary = {
    schemaVersion: "elephant.permit-bulk-snapshot-summary.v1",
    countyKey: profile.countyKey,
    jobId: options["job-id"],
    jurisdictionKey: jurisdiction.key,
    routeKey: options.route ?? "primary",
    adapterKey: sourceJurisdiction.adapterKey,
    detailFingerprintVersion: sourceJurisdiction.adapterConfig.detailFingerprintVersion,
    completedAt: new Date().toISOString(),
    elapsedMs,
    snapshotSha256: bulk.snapshot.sha256,
    sourceRecordCount: bulk.sourceRecords.length,
    linkedPermitCount: linked.length,
    linkedParcelCount: new Set(linked.map((record) => record.parcel_identifier)).size,
    unlinkedCount: unlinked.length,
    linkedByRule: linkRules,
    unlinkedByReason: reasons,
    seedParcelCount: seed.parcels.size,
    contactsAsPrinted: {
      total: contacts.length,
      withLicenseNumber: contacts.filter((contact) => contact.licenseNumber).length,
      byRole: contacts.reduce((acc, contact) => {
        acc[contact.sourceRole] = (acc[contact.sourceRole] ?? 0) + 1;
        return acc;
      }, {}),
    },
    dateCoverage: Object.fromEntries(
      ["permit_issue_date", "application_received_date", "completion_date"].map((field) => {
        const values = linked.map((record) => record[field]).filter(Boolean).sort();
        return [field, { count: values.length, min: values[0] ?? null, max: values.at(-1) ?? null }];
      }),
    ),
    ...(extras ? { extras } : {}),
    ...(bulk.summaryExtras ? { sourceSummary: bulk.summaryExtras } : {}),
    identityRecordsWritten: 0,
  };
  await atomicWriteJson(path.join(dir, "summary.json"), summary);
  console.log(JSON.stringify({ event: "permit_bulk_snapshot_complete", outputDir: dir, summary }, null, 2));
}

main().catch((error) => {
  console.error(JSON.stringify({ event: "permit_bulk_snapshot_failed", code: error.code ?? null, message: error.message }));
  process.exit(1);
});
