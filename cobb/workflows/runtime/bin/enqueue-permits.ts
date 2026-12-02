#!/usr/bin/env node
/**
 * Permit-pass enqueuer: one `PermitHarvest.harvestParcel` per READY parcel of
 * an appraisal job, sent one-way through Restate's scoped ingress (default
 * scope `permits`) so Restate holds the backlog and the `permits` rule caps
 * concurrency, separately from the appraisal scope.
 *
 *   node --env-file-if-exists=.env bin/enqueue-permits.ts \
 *     --county cobb --job <jobId> --seed seeds/cobb.csv [--scope permits] \
 *     [--ingress http://localhost:18080] [--parallel 16] [--min-age 90] [--limit N] [--dry-run 1]
 *
 * Safe to re-run (a timer re-runs it for newly ready parcels):
 *   - parcels that already have `permits/<county>/<jobId>/status/<parcelKey>.json` are skipped;
 *   - every send carries `idempotency-key: permits-<county>-<jobId>-<parcel_id>`, so a
 *     parcel already queued or in flight attaches to its existing invocation.
 *
 * Fail-closed preflight: PERMIT_BULK_DIR_<COUNTY> must be set and every
 * `supported` jurisdiction must have a bulk-linked snapshot, so no parcel can
 * fall through to a live portal adapter. Blocked / custodian-only
 * jurisdictions write a blocked status without creating an adapter.
 *
 * Cobb routing: the seed carries `tax_dist`, not a city, so `eligibility.json`
 * has `routing.city: null`, which the `explicit-only` profile cannot route.
 * For cobb this fills `routing.city` from `cobbPermitRoutingToken(tax_dist)`
 * (the profile's documented routing evidence) before enqueueing.
 */
import { readdir, stat } from "node:fs/promises";
import { appendFile, mkdir } from "node:fs/promises";
import path from "node:path";

import { cobbPermitRoutingToken } from "../src/counties/cobb/permit-inputs.mjs";
import { bulkSourcesFor } from "../src/permits/bulk-linked.mjs";
import { resolveEligibilityPolicy, resolvePermitAdapterOptions } from "../services/lib/county-config.ts";
import { permitProfileFor } from "../services/lib/permit-steps.ts";
import { FILES, type Eligibility } from "../services/lib/parcel-steps.ts";
import { readSeedRange, scanSeed } from "../services/lib/seed.ts";
import {
  assertCounty,
  assertJobId,
  atomicWriteJson,
  dataPath,
  exists,
  paths,
  readJsonIfExists,
  resolveUnderData,
} from "../services/lib/storage.ts";

const SCOPE_PATTERN = /^[A-Za-z0-9_.-]{1,36}$/;

function parseArgs(argv: string[]) {
  const options: Record<string, string> = {
    scope: "permits",
    ingress: process.env.RESTATE_INGRESS_URL || "http://localhost:8080",
    parallel: "16",
    "min-age": "90",
  };
  for (let index = 0; index < argv.length; index += 1) {
    const flag = argv[index];
    if (!flag.startsWith("--") || argv[index + 1] === undefined) throw new Error(`bad argument: ${flag}`);
    options[flag.slice(2)] = argv[index + 1];
    index += 1;
  }
  return options;
}

async function sendOne(url: string, key: string, body: unknown): Promise<string> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json", "idempotency-key": key },
        body: JSON.stringify(body),
      });
      const text = await response.text();
      if (response.ok) return (JSON.parse(text) as { status?: string }).status ?? "unknown";
      if (![408, 425, 429].includes(response.status) && response.status < 500) {
        throw new Error(`HTTP ${response.status}: ${text.slice(0, 300)}`);
      }
      if (attempt >= 8) throw new Error(`HTTP ${response.status} after ${attempt} attempts`);
    } catch (error) {
      if ((error as Error).message.startsWith("HTTP")) throw error;
      if (attempt >= 8) throw error;
    }
    await new Promise((resolve) => setTimeout(resolve, Math.min(30_000, 500 * 2 ** attempt)));
  }
}

async function preflight(county: string) {
  const profile = permitProfileFor(county) as
    | { jurisdictions: Array<{ key: string; status: string; adapterRoutes?: Array<{ key: string }> }> }
    | null;
  if (!profile) throw new Error(`no permit profile for ${county}`);
  const options = resolvePermitAdapterOptions(county) as { bulkLinkedDir?: string };
  if (!options.bulkLinkedDir) throw new Error(`PERMIT_BULK_DIR_${county.toUpperCase()} is not set`);
  if (!(await exists(options.bulkLinkedDir))) throw new Error(`bulk dir missing: ${options.bulkLinkedDir}`);
  const policy = resolveEligibilityPolicy(county);
  if (policy.mode === "none") throw new Error("permit eligibility policy is __NONE__");
  const routes: Record<string, string> = {};
  for (const jurisdiction of profile.jurisdictions) {
    const sources = (await bulkSourcesFor(options.bulkLinkedDir, jurisdiction)) as Array<{ subdir: string }>;
    if (sources.length) routes[jurisdiction.key] = `bulk:${sources.map((s) => s.subdir).join("+")}`;
    else if (jurisdiction.status === "supported") {
      throw new Error(`supported jurisdiction ${jurisdiction.key} has no bulk snapshot: would hit the live portal`);
    } else routes[jurisdiction.key] = `status-only:${jurisdiction.status}`;
  }
  return { bulkDir: path.relative(dataPath(), options.bulkLinkedDir), policy: policy.mode, routes };
}

async function loadRoutingTokens(county: string, seed: string): Promise<Map<string, string | null>> {
  const tokens = new Map<string, string | null>();
  if (county !== "cobb") return tokens;
  const seedPath = resolveUnderData(seed);
  const index = await scanSeed(seedPath, 50_000);
  for (const chunk of index.chunks) {
    for (const row of await readSeedRange(seedPath, index.headerText, chunk.start, chunk.end)) {
      tokens.set(row.parcel_id, cobbPermitRoutingToken(row.tax_dist) ?? null);
    }
  }
  return tokens;
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const { county, job: jobId, seed, scope, ingress } = options;
  assertCounty(county);
  assertJobId(jobId);
  if (!SCOPE_PATTERN.test(scope)) throw new Error(`scope must match ${SCOPE_PATTERN}`);
  if (scope === "qpublic") throw new Error("permits must not share the qpublic scope");
  if (!seed) throw new Error("--seed is required");
  const parallel = Math.max(1, Math.min(64, Number(options.parallel) || 16));
  const minAgeMs = Math.max(0, Number(options["min-age"]) || 0) * 1000;
  const limit = options.limit ? Number(options.limit) : Infinity;
  const dryRun = options["dry-run"] === "1";
  const started = Date.now();

  const pre = await preflight(county);
  const tokens = await loadRoutingTokens(county, seed);
  const jobDir = paths.appraisalJob(county, jobId);
  const entries = (await readdir(jobDir)).sort();
  const url = `${ingress.replace(/\/$/, "")}/restate/scope/${scope}/send/PermitHarvest/harvestParcel`;

  const skipped: Record<string, number> = {};
  const skip = (why: string) => {
    skipped[why] = (skipped[why] ?? 0) + 1;
  };
  const counts: Record<string, number> = {};
  const failures: string[] = [];
  let routingPatched = 0;
  let sent = 0;
  let next = 0;
  const now = Date.now();

  const worker = async () => {
    while (next < entries.length && sent < limit) {
      const parcelKey = entries[next++];
      const dir = path.join(jobDir, parcelKey);
      let readyStat;
      try {
        readyStat = await stat(path.join(dir, FILES.ready));
      } catch {
        skip("not_ready");
        continue;
      }
      let eligibility: Eligibility | null = null;
      let eligibilityStat;
      try {
        eligibilityStat = await stat(path.join(dir, FILES.eligibility));
        eligibility = await readJsonIfExists<Eligibility>(path.join(dir, FILES.eligibility));
      } catch {
        eligibility = null;
      }
      if (!eligibility || !eligibilityStat) {
        skip("no_eligibility_yet");
        continue;
      }
      // Parcel.process writes ready -> ledger -> eligibility; give it time to finish.
      if (now - readyStat.mtimeMs < minAgeMs || eligibilityStat.mtimeMs + 1000 < readyStat.mtimeMs) {
        skip("too_fresh");
        continue;
      }
      if (!eligibility.eligible) {
        skip("not_eligible");
        continue;
      }
      if (await exists(paths.permitStatus(county, jobId, eligibility.parcel_id))) {
        skip("already_harvested");
        continue;
      }
      if (county === "cobb" && !eligibility.routing?.city) {
        const token = tokens.get(eligibility.parcel_id) ?? null;
        if (token) {
          eligibility = { ...eligibility, routing: { ...eligibility.routing, city: token } };
          if (!dryRun) await atomicWriteJson(path.join(dir, FILES.eligibility), eligibility);
          routingPatched += 1;
        }
      }
      if (sent >= limit) break;
      sent += 1;
      if (dryRun) {
        counts.dry_run = (counts.dry_run ?? 0) + 1;
        continue;
      }
      const key = `permits-${county}-${jobId}-${eligibility.parcel_id}`;
      try {
        const status = await sendOne(url, key, { county, jobId, parcel_id: eligibility.parcel_id });
        counts[status] = (counts[status] ?? 0) + 1;
      } catch (error) {
        failures.push(`${eligibility.parcel_id}: ${(error as Error).message}`);
      }
    }
  };
  await Promise.all(Array.from({ length: parallel }, worker));

  const summary = {
    event: "permit_enqueue_done",
    at: new Date().toISOString(),
    county,
    jobId,
    scope,
    dryRun,
    preflight: pre,
    parcelDirs: entries.length,
    sent,
    routingPatched,
    skippedBy: skipped,
    counts,
    failures: failures.length,
    seconds: Math.round((Date.now() - started) / 100) / 10,
  };
  const line = `${JSON.stringify(summary)}\n`;
  process.stdout.write(line);
  if (!dryRun) {
    const log = path.join(paths.run(county, jobId), "permits-enqueue.jsonl");
    await mkdir(path.dirname(log), { recursive: true });
    await appendFile(log, line);
  }
  if (failures.length) {
    process.stderr.write(`${failures.slice(0, 20).join("\n")}\n`);
    process.exitCode = 1;
  }
}

await main();
