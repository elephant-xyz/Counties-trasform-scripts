import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { gunzipSync } from "node:zlib";

import AdmZip from "adm-zip";
import { afterEach, describe, expect, it } from "vitest";

import {
  ATTEMPTS,
  captureWith,
  FULL_PAGE_FILE,
  NOT_READY_PAGE_FILE,
  READY_TIMEOUT_MS,
  retryDelayMs,
} from "../src/counties/cobb/capture.mjs";

// Synthetic pages only: no captured county page or real address.
const PARID = "01234567890";
const module = (n, title) =>
  `<section id="ctlBodyPane_ctl${n}_mSection" class="module"><header><div class="title">${title}</div></header>` +
  `<div class="module-content">Assessed Values</div></section>`;
const reportPage = (summary = true) =>
  `<!DOCTYPE html><html><head><title>qPublic - Cobb County, GA - Report: ${PARID}</title></head><body>` +
  `<main id="maincontent" role="main">${summary ? module("03", "Composite Summary") : ""}${module("07", "Valuation")}` +
  `<p>${"x".repeat(30_000)}</p></main></body></html>`;
// What `full-20261126` saw for the 298: 403 then 200, still the generic page at the end of the wait.
const slowPage = `<!DOCTYPE html><html><head><title>qPublic - Cobb County, GA - Report</title></head><body><div>${"y".repeat(5_000)}</div></body></html>`;

const ready = (html) => ({ ready: true, html, title: `qPublic - Cobb County, GA - Report: ${PARID}`, firstStatus: 403, finalStatus: 200, elapsedMs: 2500 });
const notReady = () => ({ ready: false, html: slowPage, title: "qPublic - Cobb County, GA - Report", firstStatus: 403, finalStatus: 200, elapsedMs: READY_TIMEOUT_MS });

const seedFiles = async () =>
  Object.fromEntries(["parcel.json", "address.json", "property_seed.json", "unnormalized_address.json"].map((name) => [name, Buffer.from("{}")]));

const dirs = [];
async function harness(pages) {
  const parcelDir = await mkdtemp(path.join(os.tmpdir(), "cobb-capture-"));
  dirs.push(parcelDir);
  const waits = [];
  const loads = [];
  const deps = {
    loadPage: async (parid) => {
      loads.push(parid);
      const next = pages.shift();
      if (!next) throw new Error("unexpected extra load");
      return next();
    },
    sleep: async (ms) => {
      waits.push(ms);
    },
    buildSeedFiles: seedFiles,
  };
  const input = { parcel_id: PARID, parcelDir, dest: path.join(parcelDir, "capture.zip.tmp") };
  const receipt = async () => JSON.parse(await readFile(path.join(parcelDir, "capture-receipt.json"), "utf8"));
  return { parcelDir, input, deps, waits, loads, receipt };
}

afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe("Cobb qPublic capture retries", () => {
  it("retries a slow page with backoff and captures it once it is ready", async () => {
    const h = await harness([notReady, notReady, () => ready(reportPage())]);
    await expect(captureWith(h.input, h.deps)).resolves.toEqual({ status: "captured" });
    expect(h.loads).toHaveLength(3);
    expect(h.waits).toHaveLength(2);
    expect(h.waits[0]).toBeGreaterThanOrEqual(5_000);
    expect(h.waits[1]).toBeGreaterThanOrEqual(15_000);
    const receipt = await h.receipt();
    expect(receipt.outcome).toBe("captured");
    expect(receipt.attempts.map((a) => [a.ready, a.outcome])).toEqual([
      [false, "not-ready"],
      [false, "not-ready"],
      [true, undefined],
    ]);
    const zip = new AdmZip(h.input.dest);
    expect(zip.getEntry(`${PARID}.html`)).toBeTruthy();
    expect((await stat(path.join(h.parcelDir, FULL_PAGE_FILE))).size).toBeGreaterThan(0);
  });

  it("never files a page that stays unready as dead: it keeps the page and throws (retryable)", async () => {
    const h = await harness(Array.from({ length: ATTEMPTS }, () => notReady));
    await expect(captureWith(h.input, h.deps)).rejects.toThrow(/^qpublic-not-ready: .*retryable, not dead$/);
    expect(h.loads).toHaveLength(ATTEMPTS);
    expect(h.waits).toHaveLength(ATTEMPTS - 1);
    const receipt = await h.receipt();
    expect(receipt).toMatchObject({ outcome: "not-ready", retryable: true, title: "qPublic - Cobb County, GA - Report" });
    expect(receipt.attempts).toHaveLength(ATTEMPTS);
    expect(receipt.notReadyPage).toMatchObject({ file: NOT_READY_PAGE_FILE, attempt: ATTEMPTS, bytes: Buffer.byteLength(slowPage) });
    const kept = gunzipSync(await readFile(path.join(h.parcelDir, NOT_READY_PAGE_FILE))).toString("utf8");
    expect(kept).toBe(slowPage);
    await expect(stat(h.input.dest)).rejects.toThrow();
  });

  it("still throws (not dead) for a challenge that never clears", async () => {
    const challenge = () => ({ ready: false, html: "<div id=cf-chl-widget></div>", title: "Just a moment...", firstStatus: 403, finalStatus: 403, elapsedMs: 1000 });
    const h = await harness(Array.from({ length: ATTEMPTS }, () => challenge));
    await expect(captureWith(h.input, h.deps)).rejects.toThrow(/^qpublic-challenge-not-cleared/);
    expect((await h.receipt()).outcome).toBe("challenge");
  });

  it("files a ready report with no Composite Summary section as dead, without retrying", async () => {
    const h = await harness([() => ready(reportPage(false))]);
    await expect(captureWith(h.input, h.deps)).resolves.toEqual({
      status: "dead",
      reason: "qpublic-blank-report: no Composite Summary section",
    });
    expect(h.loads).toHaveLength(1);
    expect(h.waits).toHaveLength(0);
    expect((await h.receipt()).outcome).toBe("blank-report");
  });

  it("backs off 5 s then 15 s, plus under 1 s of jitter", () => {
    expect(retryDelayMs(2, () => 0)).toBe(5_000);
    expect(retryDelayMs(3, () => 0.999)).toBe(15_999);
    expect(retryDelayMs(9, () => 0)).toBe(15_000);
  });
});
