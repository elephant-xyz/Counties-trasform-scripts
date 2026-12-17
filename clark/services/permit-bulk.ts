/**
 * PermitBulkHarvest (workflow): raw, issuer-wide permit capture for counties
 * whose issuers publish bulk feeds or date-searchable lists (Clark NV).
 *
 * Key: `<county>-<jobId>-<jurisdiction>-<phase>` (phase `list` or `detail`).
 * Children: `<key>-s<N>` process one segment of tasks each. The parent runs
 * up to `workers` segments at once, so `workers` is the portal concurrency.
 *
 * Every task is one ctx.run that is idempotent on disk (checkpoint file), so
 * a resumed or re-run workflow never refetches a finished task. Transient
 * failures throw, Restate retries with backoff and pauses at max attempts.
 * Writes raw artifacts only: no transform, no database, no publication.
 */
import * as restate from "@restatedev/restate-sdk";
import { RestatePromise, TerminalError } from "@restatedev/restate-sdk";

import { dataRoot } from "./lib/config.ts";
import { gate } from "./lib/limits.ts";
// @ts-ignore - plain ESM module
import { ensurePlan, readJsonIf, runTask, summarize, JURISDICTIONS } from "../src/counties/clark/permit-bulk.mjs";

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

type BulkRequest = {
  county: string;
  jobId: string;
  jurisdiction: string;
  phase: "list" | "detail" | "detail-bt" | "windows" | "addresses" | "addresses-v2";
  workers?: number;
  segmentSize?: number;
  through?: string;
  chunkSize?: number;
  thenDetail?: boolean;
  detailWorkers?: number;
  /** Walk segments from the end (a second lane group meeting a forward run). */
  reverse?: boolean;
  segment?: { index: number; start: number; end: number; planFile: string };
};

const planCache = new Map<string, any>();
async function planAt(file: string) {
  let plan = planCache.get(file);
  if (!plan) {
    plan = await readJsonIf(file);
    if (!plan) throw new Error(`plan missing: ${file}`);
    planCache.set(file, plan);
  }
  return plan;
}

function validate(req: BulkRequest) {
  if (req?.county !== "clark") throw new TerminalError("PermitBulkHarvest supports county 'clark' only");
  if (!/^[a-z0-9][a-z0-9-]{2,63}$/.test(req.jobId ?? "")) throw new TerminalError("bad jobId");
  if (!JURISDICTIONS[req.jurisdiction]) throw new TerminalError(`unknown jurisdiction ${req.jurisdiction}`);
  if (!["list", "detail", "detail-bt", "windows", "addresses", "addresses-v2"].includes(req.phase)) throw new TerminalError("phase must be list, detail, detail-bt, windows, addresses or addresses-v2");
  if (["windows", "addresses", "addresses-v2"].includes(req.phase) && req.jurisdiction !== "clark-unincorporated") throw new TerminalError(`${req.phase} phase is clark-unincorporated only`);
  if (["las-vegas", "clark-unincorporated"].includes(req.jurisdiction) && !["list", "windows", "addresses", "addresses-v2"].includes(req.phase)) throw new TerminalError(`${req.jurisdiction} has no detail phase`);
  if (req.jurisdiction === "clark-unincorporated" && (req.workers ?? 1) !== 1) throw new TerminalError("clark-unincorporated runs one lane (6 requests/min cap)");
  const workers = req.workers ?? 2;
  // Detail calls follow the measured source-access ladder (up to 12); lists stay at <= 4.
  const max = ["list", "windows", "addresses", "addresses-v2"].includes(req.phase) ? 4 : 12;
  if (!Number.isInteger(workers) || workers < 1 || workers > max) throw new TerminalError(`workers must be 1..${max}`);
}

export const permitBulkHarvest = restate.workflow({
  name: "PermitBulkHarvest",
  options: {
    workflowRetention: 14 * DAY,
    inactivityTimeout: 30 * MINUTE,
    abortTimeout: 60 * MINUTE,
  },
  handlers: {
    run: async (ctx: restate.WorkflowContext, req: BulkRequest) => {
      validate(req);
      const dataDir = dataRoot();
      const workers = req.workers ?? 2;
      if (req.segment) {
        const seg = req.segment;
        const portal = gate(`PERMIT_BULK_${req.jurisdiction}`, 12);
        let rows = 0;
        let requests = 0;
        for (let i = seg.start; i < seg.end; i += 1) {
          const cp = await ctx.run(`task-${i}`, () =>
            portal(async () => {
              const plan = await planAt(seg.planFile);
              const c = await runTask({ dataDir, jobId: req.jobId, jurisdiction: req.jurisdiction, phase: req.phase, task: plan.tasks[i], plan });
              return { taskId: c.taskId, rows: c.rows ?? c.permits ?? 0, requests: c.requests ?? 0, http429: c.http429 ?? 0, retries: c.retries ?? 0 };
            }),
          );
          rows += cp.rows;
          requests += cp.requests;
          ctx.set("done", i - seg.start + 1);
          ctx.set("rows", rows);
        }
        return { segment: seg.index, tasks: seg.end - seg.start, rows, requests };
      }

      ctx.set("phase", "planning");
      const planned = await ctx.run("plan", async () => {
        const { file, plan } = await ensurePlan({
          dataDir,
          jobId: req.jobId,
          jurisdiction: req.jurisdiction,
          phase: req.phase,
          through: req.through ?? new Date().toISOString().slice(0, 10),
          chunkSize: req.chunkSize ?? 250,
        });
        planCache.set(file, plan);
        return {
          file,
          tasks: plan.tasks.length,
          expected: plan.expected ?? plan.expectedAllPermits ?? plan.uniquePermits ?? null,
          expectedWithApplyDate: plan.expectedWithApplyDate ?? null,
          plannedSum: plan.plannedSum ?? null,
        };
      });
      ctx.set("plan", planned);
      const segmentSize = req.segmentSize ?? (req.phase === "list" ? 50 : 20);
      const segments: Array<{ index: number; start: number; end: number; planFile: string }> = [];
      for (let s = 0; s < planned.tasks; s += segmentSize) {
        segments.push({ index: segments.length, start: s, end: Math.min(s + segmentSize, planned.tasks), planFile: planned.file });
      }
      if (req.reverse) segments.reverse();
      ctx.set("segments", segments.length);
      ctx.set("segmentsDone", 0);
      ctx.set("phase", "harvesting");
      let rows = 0;
      for (let w = 0; w < segments.length; w += workers) {
        const batch = segments.slice(w, w + workers);
        const results = await RestatePromise.all(
          batch.map((segment) =>
            ctx
              .workflowClient(permitBulkHarvest, `${ctx.key}-s${segment.index}`)
              .run({ ...req, segment, thenDetail: false }),
          ),
        );
        for (const r of results) rows += (r as { rows: number }).rows;
        ctx.set("segmentsDone", Math.min(w + workers, segments.length));
        ctx.set("rows", rows);
      }
      const summary = await ctx.run("summarize", () =>
        summarize({ dataDir, jobId: req.jobId, jurisdiction: req.jurisdiction, phase: req.phase }),
      );
      ctx.set("summary", summary);
      ctx.set("phase", "done");
      if (req.thenDetail && req.phase === "list" && !["las-vegas", "clark-unincorporated"].includes(req.jurisdiction)) {
        const detailKey = `${req.county}-${req.jobId}-${req.jurisdiction}-detail`;
        ctx.workflowSendClient(permitBulkHarvest, detailKey).run({
          county: req.county,
          jobId: req.jobId,
          jurisdiction: req.jurisdiction,
          phase: "detail",
          workers: req.detailWorkers ?? workers,
          chunkSize: req.chunkSize ?? 250,
        });
        ctx.set("detailStarted", detailKey);
      }
      return summary;
    },
    status: async (ctx: restate.WorkflowSharedContext) => ({
      phase: (await ctx.get<string>("phase")) ?? null,
      plan: (await ctx.get<unknown>("plan")) ?? null,
      segments: (await ctx.get<number>("segments")) ?? null,
      segmentsDone: (await ctx.get<number>("segmentsDone")) ?? 0,
      done: (await ctx.get<number>("done")) ?? null,
      rows: (await ctx.get<number>("rows")) ?? 0,
      summary: (await ctx.get<unknown>("summary")) ?? null,
      detailStarted: (await ctx.get<string>("detailStarted")) ?? null,
    }),
  },
});
