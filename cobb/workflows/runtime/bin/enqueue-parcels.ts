#!/usr/bin/env node
/**
 * Flow-control enqueuer: one `Parcel.process` invocation per seed row, sent
 * one-way through Restate's scoped ingress so Restate (not a feeder workflow)
 * holds the backlog and caps concurrency with the rule book.
 *
 *   node --env-file-if-exists=.env bin/enqueue-parcels.ts \
 *     --county cobb --job <jobId> --seed seeds/<file>.csv [--scope qpublic] \
 *     [--ingress http://localhost:28080] [--parallel 16]
 *
 * Every send carries `idempotency-key: <county>-<jobId>-<parcel_id>`, so a
 * re-run (or a retry after a crash) attaches to the existing invocation
 * instead of starting a second one, for as long as Restate retains it
 * (Parcel's idempotency retention, default 24h after completion).
 *
 * Requires the server to run with `experimental_enable_vqueues = true` and a
 * rule on the scope, e.g. `PUT /limits/rules [{"pattern":"qpublic","limits":{"concurrency":12}}]`.
 */
import { existsSync } from "node:fs";
import path from "node:path";

import { parcelPayload } from "../services/county-ingest.ts";
import { readSeedRange, scanSeed } from "../services/lib/seed.ts";
import { assertCounty, assertJobId, paths, resolveUnderData } from "../services/lib/storage.ts";

/** Terminal markers: a parcel with either one is finished and is not enqueued again. */
const TERMINAL_MARKERS = ["ready.json", "dead.json"] as const;

function terminalMarker(county: string, jobId: string, parcelId: string): string | null {
  const dir = paths.parcelDir(county, jobId, parcelId);
  for (const marker of TERMINAL_MARKERS) {
    if (existsSync(path.join(dir, marker))) return marker;
  }
  return null;
}

const SCOPE_PATTERN = /^[A-Za-z0-9_.-]{1,36}$/;

function parseArgs(argv: string[]) {
  const options: Record<string, string> = {
    scope: "qpublic",
    ingress: process.env.RESTATE_INGRESS_URL || "http://localhost:8080",
    parallel: "16",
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
      if (response.ok) {
        const parsed = JSON.parse(text) as { status?: string };
        return parsed.status ?? "unknown";
      }
      // Only transient statuses are retried (docs: 408, 425, 429, 5xx).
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

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const { county, job: jobId, seed, scope, ingress } = options;
  assertCounty(county);
  assertJobId(jobId);
  if (!SCOPE_PATTERN.test(scope)) throw new Error(`scope must match ${SCOPE_PATTERN}`);
  if (!seed) throw new Error("--seed is required (DATA_DIR-relative or absolute under DATA_DIR)");
  const parallel = Math.max(1, Math.min(256, Number(options.parallel) || 16));

  const seedPath = resolveUnderData(seed);
  const index = await scanSeed(seedPath, 10_000);
  const url = `${ingress.replace(/\/$/, "")}/restate/scope/${scope}/send/Parcel/process`;
  const counts: Record<string, number> = {};
  const failures: string[] = [];
  const skipped: Record<string, number> = {};
  let sent = 0;
  let seen = 0;
  const started = Date.now();

  for (const chunk of index.chunks) {
    const rows = await readSeedRange(seedPath, index.headerText, chunk.start, chunk.end);
    let next = 0;
    const worker = async () => {
      while (next < rows.length) {
        const row = rows[next++];
        seen += 1;
        const marker = terminalMarker(county, jobId, row.parcel_id);
        if (marker) {
          skipped[marker] = (skipped[marker] ?? 0) + 1;
          continue;
        }
        const key = `${county}-${jobId}-${row.parcel_id}`;
        try {
          const status = await sendOne(url, key, parcelPayload(row, county, jobId));
          counts[status] = (counts[status] ?? 0) + 1;
        } catch (error) {
          failures.push(`${row.parcel_id}: ${(error as Error).message}`);
        }
        sent += 1;
      }
    };
    await Promise.all(Array.from({ length: parallel }, worker));
    process.stderr.write(`seen ${seen}/${index.rows} sent ${sent} skipped ${seen - sent}\n`);
  }

  const summary = {
    event: "fc_enqueue_done",
    county,
    jobId,
    scope,
    seed,
    seedSha256: index.sha256,
    seedRows: index.rows,
    sent,
    skipped: Object.values(skipped).reduce((a, b) => a + b, 0),
    skippedBy: skipped,
    counts,
    failures: failures.length,
    seconds: Math.round((Date.now() - started) / 100) / 10,
  };
  process.stdout.write(`${JSON.stringify(summary)}\n`);
  if (failures.length) {
    process.stderr.write(`${failures.slice(0, 20).join("\n")}\n`);
    process.exitCode = 1;
  }
}

await main();
