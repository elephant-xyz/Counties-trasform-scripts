// node --test capture/permits/permit-browser/pacer.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";

import { Pacer } from "../../capture/permits/permit-browser/common.mjs";

const ACCELA = { startMs: 45_000, floorMs: 40_000, stepMs: 1_000, cleanStep: 25, resetMs: 50_000, jitterMs: 5_000 };
const mk = (state) => new Pacer({ ...ACCELA, log: () => {}, portal: "accela", state });

test("adaptive speed-up stops at the 40 s floor", () => {
  const p = mk();
  for (let i = 0; i < 10_000; i++) p.ok();
  assert.equal(p.gapMs, 40_000);
});

test("a faster gap restored from a checkpoint is clamped up to the floor", () => {
  assert.equal(mk({ gapMs: 14_000, ops: 5 }).gapMs, 40_000);
  assert.equal(mk({ gapMs: 30_000, ops: 4146 }).gapMs, 40_000); // the 2026-11-28 checkpoint
  assert.equal(mk({ gapMs: 60_000 }).gapMs, 60_000);
  assert.equal(mk().gapMs, 45_000);
});

test("every planned gap is >= floor and <= floor + jitter", () => {
  const p = mk({ gapMs: 1 });
  p.gapMs = 1; // even if forced below the floor
  for (let i = 0; i < 5_000; i++) {
    const g = p.nextGapMs();
    assert.ok(g >= 40_000 && g <= 45_000, `gap ${g}`);
  }
});

test("an anomaly resets to 50 s, never faster", () => {
  const p = mk();
  for (let i = 0; i < 10_000; i++) p.ok();
  p.anomaly("hard_block");
  assert.equal(p.gapMs, 50_000);
  p.gapMs = 70_000;
  p.anomaly("hard_block");
  assert.equal(p.gapMs, 70_000);
});

test("after a block it speeds back up only to 40 s", () => {
  const p = mk();
  p.anomaly("hard_block");
  for (let i = 0; i < 25; i++) p.ok();
  assert.equal(p.gapMs, 49_000);
  for (let i = 0; i < 10_000; i++) p.ok();
  assert.equal(p.gapMs, 40_000);
  assert.ok(p.nextGapMs() >= 40_000);
});

test("the harvester's Accela config matches these numbers", async () => {
  const { readFileSync } = await import("node:fs");
  const src = readFileSync(new URL("../../capture/permits/permit-browser-harvest.mjs", import.meta.url), "utf8");
  const m = src.match(/accela: \{[\s\S]*?pace: \{([^}]*)\}/);
  assert.ok(m, "accela pace block");
  for (const [k, v] of Object.entries(ACCELA)) {
    const hit = m[1].match(new RegExp(`${k}: ([\\d_]+)`));
    assert.ok(hit, k);
    assert.equal(Number(hit[1].replace(/_/g, "")), v, k);
  }
});

test("a 2-slot op (Accela detail) makes the next op wait >= 80 s; a 1-slot op >= 40 s", async () => {
  const p = mk();
  for (let i = 0; i < 10_000; i++) p.ok();
  for (let i = 0; i < 2_000; i++) {
    const g2 = p.nextGapMs(2);
    assert.ok(g2 >= 80_000 && g2 <= 85_000, `gap after detail ${g2}`);
    const g1 = p.nextGapMs(1);
    assert.ok(g1 >= 40_000 && g1 <= 45_000, `gap after list ${g1}`);
  }
  // wait() remembers the slots of the op it admitted, for the next wait
  const logs = [];
  const q = new Pacer({ ...ACCELA, floorMs: 10, startMs: 10, resetMs: 10, jitterMs: 0, logAll: true, log: (e, f) => logs.push(f), portal: "t" });
  await q.wait("list");
  await q.wait("detail", { slots: 2 });
  const t0 = Date.now();
  await q.wait("list");
  assert.ok(Date.now() - t0 >= 15, "second wait after a 2-slot op is ~2x the gap");
  assert.equal(logs.at(-1).afterKind, "detail");
  assert.equal(logs.at(-1).afterSlots, 2);
  assert.equal(logs.at(-1).plannedMs, 20);
});

test("RequestCounter counts document/xhr to the host per clock hour and logs a finished hour", async () => {
  const { RequestCounter } = await import("../../capture/permits/permit-browser/common.mjs");
  const logs = [];
  const c = new RequestCounter({ hostRe: /(^|\.)accela\.com$/i, log: (e, f) => logs.push([e, f]), portal: "accela", event: "portal_request_rate" });
  const handlers = [];
  c.attach({ on: (ev, fn) => handlers.push(fn) });
  const req = (url, type, method = "GET") => ({ url: () => url, resourceType: () => type, method: () => method });
  const realNow = Date.now;
  try {
    Date.now = () => Date.parse("2026-12-01T10:10:00Z");
    c.roll();
    handlers[0](req("https://aca-prod.accela.com/COBBCO/Cap/CapHome.aspx", "document", "POST"));
    handlers[0](req("https://aca-prod.accela.com/COBBCO/Cap/CapDetail.aspx", "xhr", "POST"));
    handlers[0](req("https://aca-prod.accela.com/COBBCO/x.js", "script"));
    handlers[0](req("https://cdn.walkme.com/x", "xhr"));
    handlers[0](req("https://evilaccela.com.example/x", "document"));
    assert.deepEqual(c.hours["2026-12-01T10"], { document: 1, xhr: 1, get: 0, post: 2, total: 2, endpoints: { "POST document /COBBCO/Cap/CapHome.aspx": 1, "POST xhr /COBBCO/Cap/CapDetail.aspx": 1 } });
    Date.now = () => Date.parse("2026-12-01T11:00:30Z");
    handlers[0](req("https://aca-prod.accela.com/COBBCO/Cap/CapDetail.aspx?x", "document"));
    const done = logs.find(([e, f]) => e === "portal_request_rate" && f.complete);
    assert.equal(done[1].hour, "2026-12-01T10:00Z");
    assert.equal(done[1].total, 2);
    assert.equal(c.snapshot().last60min, 3);
  } finally {
    Date.now = realNow;
    c.flush();
  }
});

// ---- request counter: endpoint tally + trimmed requests (2026-12-01) ----
import { RequestCounter } from "../../capture/permits/permit-browser/common.mjs";

test("request counter tallies endpoints and keeps trimmed requests out of total", () => {
  const blockedPaths = /DisplayFee|AttachmentsList/;
  const c = new RequestCounter({ hostRe: /(^|\.)accela\.com$/i, log: () => {}, portal: "accela", classify: (r) => (blockedPaths.test(r.url) ? "x" : null) });
  let handler;
  c.attach({ on: (ev, fn) => { if (ev === "request") handler = fn; } });
  const req = (url, method, type) => ({ url: () => url, method: () => method, resourceType: () => type });
  handler(req("https://aca-prod.accela.com/COBBCO/Cap/CapDetail.aspx?capID1=1", "GET", "document"));
  handler(req("https://aca-prod.accela.com/COBBCO/Cap/CapDetail.aspx?capID1=1", "POST", "xhr"));
  handler(req("https://aca-prod.accela.com/COBBCO/Cap/CapDetail.aspx/DisplayFeePaid", "POST", "xhr"));
  handler(req("https://aca-prod.accela.com/COBBCO/FileUpload/AttachmentsList.aspx?a=1", "GET", "document"));
  handler(req("https://aca-prod.accela.com/COBBCO/Scripts/x.js", "GET", "script")); // not counted at all
  handler(req("https://www.sagesgov.com/marietta-ga/x", "GET", "document")); // other host
  const h = Object.values(c.snapshot().hours)[0];
  assert.equal(h.total, 2);
  assert.equal(h.document, 1);
  assert.equal(h.post, 1);
  assert.deepEqual(h.endpoints, { "GET document /COBBCO/Cap/CapDetail.aspx": 1, "POST xhr /COBBCO/Cap/CapDetail.aspx": 1 });
  assert.deepEqual(h.blocked, { x: 2 });
  c.flush();
});
