#!/usr/bin/env node
/**
 * Bounded Cobb permit probes (no DB writes, no identity records, no publish).
 *
 * Accela adapter, driven directly so a login gate is observed rather than
 * short-circuited by the profile's `blocked` status:
 *   node scripts/probe-cobb-permits.mjs accela --module Building \
 *     --count 20 --skip 1 --concurrency 1 --label b-seq20 --job-id <id>
 *   (--parcels a,b,c overrides the seed sample)
 *
 * Per-parcel harvest through `harvestPermitProperties` (standard artifacts):
 *   node scripts/probe-cobb-permits.mjs harvest --jurisdiction mableton \
 *     --count 20 --concurrency 4 --label m-c4 --job-id <id> [--with-permits 10] \
 *     [--bulk-snapshot-dir <job>/bulk]
 *
 * Samples are deterministic (sha256 of salt + parcel), alternate residential
 * (class R*) and commercial (class C*) parcels, and never repeat a parcel
 * already used by an earlier label of the same job.
 */
import { createHash } from "node:crypto";
import { mkdir, readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  cobbPermitRoutingToken,
  cobbSeedRowToPermitInput,
  readCobbSeedRows,
} from "../src/counties/cobb/permit-inputs.mjs";
import { requirePermitProfile } from "../src/counties/permit-profiles.mjs";
import { createPermitAdapter } from "../src/permits/adapters/index.mjs";
import { classifyPermitError } from "../src/permits/errors.mjs";
import { harvestPermitProperties } from "../src/permits/harvest.mjs";
import { atomicWriteJson } from "../src/permits/storage.mjs";

const RUNTIME_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SEED = path.join(RUNTIME_DIR, "data/seeds/cobb.csv");

function parseArgs(argv) {
  const [mode, ...rest] = argv;
  const flags = {};
  for (let index = 0; index < rest.length; index += 2) {
    flags[rest[index].replace(/^--/, "")] = rest[index + 1];
  }
  return { mode, flags };
}

function rank(salt, parcel) {
  return createHash("sha256").update(`${salt}\u0000${parcel}`).digest("hex");
}

async function usedParcels(probeDir) {
  const used = new Set();
  try {
    for (const name of await readdir(probeDir)) {
      if (!name.endsWith(".json")) continue;
      const value = JSON.parse(await readFile(path.join(probeDir, name), "utf8"));
      for (const parcel of value.parcels ?? []) used.add(parcel.parcel);
    }
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  return used;
}

function sampleRows(rows, { token, count, salt, exclude, preferred = new Set(), preferredCount = 0 }) {
  const eligible = rows
    .filter((row) => cobbPermitRoutingToken(row.tax_dist) === token && !exclude.has(row.parcel_id))
    .sort((left, right) => rank(salt, left.parcel_id).localeCompare(rank(salt, right.parcel_id)));
  const chosen = [];
  const take = (predicate, limit) => {
    for (const row of eligible) {
      if (chosen.length >= limit) return;
      if (!chosen.includes(row) && predicate(row)) chosen.push(row);
    }
  };
  take((row) => preferred.has(row.parcel_id), preferredCount);
  // Alternate residential and commercial for the remainder.
  const target = count;
  let wantCommercial = false;
  while (chosen.length < target) {
    const before = chosen.length;
    take(
      (row) => (wantCommercial ? /^C/ : /^R/).test(row.class ?? ""),
      chosen.length + 1,
    );
    if (chosen.length === before) take(() => true, chosen.length + 1);
    if (chosen.length === before) break;
    wantCommercial = !wantCommercial;
  }
  return chosen;
}

async function mapConcurrent(values, concurrency, worker) {
  const results = new Array(values.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(concurrency, values.length) }, async (_, slot) => {
      while (next < values.length) {
        const index = next;
        next += 1;
        results[index] = await worker(values[index], slot);
      }
    }),
  );
  return results;
}

async function accelaProbe(flags, jobDir, rows) {
  const profile = requirePermitProfile("cobb");
  const base = profile.jurisdictions.find((item) => item.key === "cobb-unincorporated");
  const module = flags.module ?? "Building";
  const concurrency = Number(flags.concurrency ?? 1);
  if (concurrency > 4) throw new Error("Accela concurrency is capped at 4");
  const jurisdiction = {
    ...base,
    adapterConfig: {
      ...base.adapterConfig,
      module,
      baseUrl: `https://aca-prod.accela.com/COBBCO/Cap/CapHome.aspx?module=${module}&TabName=${module}`,
    },
  };
  const probeDir = path.join(jobDir, "probe");
  const exclude = await usedParcels(probeDir);
  const selected = flags.parcels
    ? flags.parcels.split(",").map((parcel) => rows.find((row) => row.parcel_id === parcel))
    : sampleRows(rows, {
        token: "UNINCORPORATED COBB",
        count: Number(flags.count ?? 1),
        salt: `accela-${flags.label}`,
        exclude,
      });
  const adapters = Array.from({ length: concurrency }, () =>
    createPermitAdapter(jurisdiction, { countyKey: "cobb", countyName: "Cobb" }),
  );
  const startedAt = Date.now();
  // Circuit breaker: the first edge denial stops the whole probe.
  let edgeBlockedAt = null;
  const parcels = await mapConcurrent(selected, concurrency, async (row, slot) => {
    const adapter = adapters[slot];
    const entry = { parcel: row.parcel_id, class: row.class, taxDist: row.tax_dist, slot };
    if (edgeBlockedAt) {
      entry.outcome = "not-attempted";
      entry.errorCode = "skipped_after_edge_block";
      entry.totalMs = 0;
      return entry;
    }
    const searchStart = Date.now();
    try {
      const references = await adapter.searchParcel(row.parcel_id);
      entry.searchMs = Date.now() - searchStart;
      entry.reported = references.reconciliation?.reported ?? null;
      entry.records = [];
      for (const reference of references) {
        const detailStart = Date.now();
        try {
          const record = await adapter.fetchPermitDetail(reference);
          entry.records.push({
            recordNumber: record.permit_number,
            type: record.improvement_type,
            status: record.improvement_status,
            detailMs: Date.now() - detailStart,
            contractors: record.contractors.length,
            licensePrinted: record.contractors.some((contact) => contact.licenseNumber),
          });
        } catch (error) {
          const classified = classifyPermitError(error);
          entry.records.push({
            recordNumber: reference.recordNumber,
            detailMs: Date.now() - detailStart,
            error: classified.code,
            classification: classified.classification,
          });
        }
      }
      entry.outcome = references.length === 0 ? "zero-records" : "records";
    } catch (error) {
      const classified = classifyPermitError(error);
      entry.searchMs = Date.now() - searchStart;
      entry.outcome = classified.classification;
      entry.errorCode = classified.code;
      entry.message = classified.message;
      if (classified.code === "accela_edge_access_denied") {
        edgeBlockedAt ??= new Date().toISOString();
      }
    }
    entry.totalMs = Date.now() - searchStart;
    process.stderr.write(`${JSON.stringify(entry)}\n`);
    return entry;
  });
  await Promise.all(adapters.map((adapter) => adapter.close?.()));
  const wallMs = Date.now() - startedAt;
  const outcomes = parcels.reduce((acc, entry) => {
    acc[entry.errorCode ?? entry.outcome] = (acc[entry.errorCode ?? entry.outcome] ?? 0) + 1;
    return acc;
  }, {});
  const perParcel = parcels.map((entry) => entry.totalMs).sort((a, b) => a - b);
  const result = {
    mode: "accela",
    module,
    label: flags.label,
    concurrency,
    startedAt: new Date(startedAt).toISOString(),
    wallMs,
    parcelCount: parcels.length,
    outcomes,
    perParcelMs: {
      min: perParcel[0],
      median: perParcel[Math.floor(perParcel.length / 2)],
      max: perParcel.at(-1),
    },
    throughputPerHour: Math.round((parcels.length / wallMs) * 3_600_000),
    edgeBlockedAt,
    parcels,
  };
  await atomicWriteJson(path.join(probeDir, `${flags.label}.json`), result);
  const { parcels: _parcels, ...summary } = result;
  console.log(JSON.stringify(summary, null, 2));
}

async function harvestProbe(flags, jobDir, rows) {
  const profile = requirePermitProfile("cobb");
  const jurisdiction = profile.jurisdictions.find((item) => item.key === flags.jurisdiction);
  const token = jurisdiction.routingCities[0];
  const probeDir = path.join(jobDir, "probe");
  const exclude = await usedParcels(probeDir);
  let preferred = new Set();
  if (flags["with-permits"]) {
    const linked = path.join(jobDir, "bulk", jurisdiction.key, "linked-permits.jsonl");
    preferred = new Set(
      (await readFile(linked, "utf8"))
        .trim()
        .split("\n")
        .map((line) => JSON.parse(line).parcel_identifier),
    );
  }
  const selected = flags.parcels
    ? flags.parcels.split(",").map((parcel) => rows.find((row) => row.parcel_id === parcel))
    : sampleRows(rows, {
        token,
        count: Number(flags.count ?? 1),
        salt: `${jurisdiction.key}-${flags.label}`,
        exclude,
        preferred,
        preferredCount: Number(flags["with-permits"] ?? 0),
      });
  const outputDir = path.join(jobDir, "harvest");
  const startedAt = Date.now();
  const harvest = await harvestPermitProperties({
    properties: selected.map(cobbSeedRowToPermitInput),
    profile,
    outputDir,
    jobId: path.basename(jobDir),
    concurrency: Number(flags.concurrency ?? 1),
    adapterOptions: {
      countyKey: "cobb",
      countyName: "Cobb",
      ...(flags["bulk-snapshot-dir"] ? { bulkSnapshotDir: flags["bulk-snapshot-dir"] } : {}),
    },
  });
  const wallMs = Date.now() - startedAt;
  const parcels = harvest.results.map((result) => ({
    parcel: result.status.parcelIdentifier,
    jurisdictionKey: result.status.jurisdictionKey,
    status: result.status.status,
    permitCount: result.status.permitCount,
    failures: result.failures.map((failure) => failure.errorCode),
    class: selected.find((row) => row.parcel_id === result.status.parcelIdentifier)?.class ?? null,
  }));
  const result = {
    mode: "harvest",
    jurisdictionKey: jurisdiction.key,
    label: flags.label,
    concurrency: Number(flags.concurrency ?? 1),
    snapshotSource: flags["bulk-snapshot-dir"] ? "bulk-snapshot-file" : "live-enumeration",
    wallMs,
    summary: harvest.summary,
    parcels,
  };
  await atomicWriteJson(path.join(probeDir, `${flags.label}.json`), result);
  const { parcels: _parcels, ...summary } = result;
  console.log(JSON.stringify({ ...summary, permitsPerParcel: parcels.map((p) => p.permitCount) }, null, 2));
}

async function main() {
  const { mode, flags } = parseArgs(process.argv.slice(2));
  if (!flags["job-id"] || !flags.label) throw new Error("--job-id and --label are required");
  const jobDir = path.join(RUNTIME_DIR, "data/artifacts/permits/cobb", flags["job-id"]);
  await mkdir(path.join(jobDir, "probe"), { recursive: true });
  const rows = await readCobbSeedRows(SEED);
  if (mode === "accela") return accelaProbe(flags, jobDir, rows);
  if (mode === "harvest") return harvestProbe(flags, jobDir, rows);
  throw new Error("mode must be accela or harvest");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
