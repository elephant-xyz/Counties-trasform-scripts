import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { IndexStore, Pacer, addDays, bisectOldest, classifyStatus, countsAgainstBudget, parseUsDate, pickSiteTab, sizeWindow } from "./core.mjs";
import { inferCap, monthOf } from "./phases.mjs";

test("sizeWindow splits a capped window and halves it", () => {
  assert.deepEqual(sizeWindow({ days: 30, count: 1000, cap: 1000 }), { action: "split", nextDays: 15 });
  assert.deepEqual(sizeWindow({ days: 3, count: 1200, cap: 1000 }), { action: "split", nextDays: 1 });
});

test("sizeWindow accepts a 1-day window at the cap and flags it truncated", () => {
  const r = sizeWindow({ days: 1, count: 1000, cap: 1000 });
  assert.equal(r.action, "accept");
  assert.equal(r.truncated, true);
  assert.equal(r.nextDays, 1);
});

test("sizeWindow aims the next window at ~60% of the cap, at most doubling", () => {
  assert.equal(sizeWindow({ days: 10, count: 300, cap: 1000 }).nextDays, 20); // 20 = 10*1000*.6/300, under doubling
  assert.equal(sizeWindow({ days: 10, count: 100, cap: 1000 }).nextDays, 20); // would be 60, doubling limit
  assert.equal(sizeWindow({ days: 10, count: 900, cap: 1000 }).nextDays, 6);
  assert.equal(sizeWindow({ days: 10, count: 0, cap: 1000 }).nextDays, 20);
  assert.equal(sizeWindow({ days: 300, count: 0, cap: 1000 }).nextDays, 366);
  assert.equal(sizeWindow({ days: 2, count: 990, cap: 1000 }).nextDays, 1);
});

test("inferCap spots truncation from the narrow-window rate", () => {
  assert.equal(inferCap({ wide: 5000, wideDays: 365, narrow: 3000, narrowDays: 14 }).cap, 5000);
  assert.equal(inferCap({ wide: 3630, wideDays: 365, narrow: 420, narrowDays: 14 }).cap, null); // short history, not a cap
  assert.equal(inferCap({ wide: 70000, wideDays: 365, narrow: 3000, narrowDays: 14 }).cap, null);
  assert.equal(inferCap({ wide: 2000, wideDays: 365, narrow: 10, narrowDays: 14, flagged: true }).cap, 2000);
});

test("bisectOldest finds the first day with rows", async () => {
  const oldest = "1987-03-14";
  let calls = 0;
  const day = await bisectOldest({ lo: "1700-01-01", hi: "2026-11-29", probe: async (d) => (calls++, d >= oldest) });
  assert.equal(day, oldest);
  assert.ok(calls < 20, `calls ${calls}`);
});

test("dates", () => {
  assert.equal(parseUsDate("11/26/2026 10:01:00 AM"), "2026-11-26");
  assert.equal(parseUsDate("1/2/1999"), "1999-01-02");
  assert.equal(parseUsDate("n/a"), null);
  assert.equal(addDays("2026-03-01", -1), "2026-02-28");
  assert.equal(monthOf("2026-03-01"), "2026-03");
});

test("pacer spaces own requests by gap x requests-in-between (1..3), floor-clamped", async () => {
  let t = 1_000_000;
  const p = new Pacer({ rand: () => 1, now: () => t, gapMs: 10_000, floorMs: 15_000, jitterMs: 5_000 });
  assert.equal(p.gapMs, 15_000); // floor clamps the start gap
  await p.wait(); // first request: no wait
  p.observe(); // our request
  assert.equal(p.nextAt - t, 20_000);
  p.observe(); // a page background call
  assert.equal(p.nextAt - t, 40_000);
  for (let i = 0; i < 10; i++) p.observe(); // a chatty app page
  assert.equal(p.nextAt - t, 60_000); // saturates at 3 gaps
  t += 61_000;
  await p.wait();
  p.observe();
  assert.equal(p.nextAt - t, 20_000);
  assert.equal(p.requests, 13);
});

test("pacer pauses after three consecutive failures, ok resets", () => {
  const p = new Pacer({});
  assert.equal(p.outcome("http_429"), "backoff");
  assert.equal(p.outcome("timeout"), "backoff");
  assert.equal(p.outcome("ok"), "ok");
  assert.equal(p.outcome("http_503"), "backoff");
  assert.equal(p.outcome("http_503"), "backoff");
  assert.equal(p.outcome("http_403"), "pause");
});

test("classifyStatus", () => {
  assert.equal(classifyStatus(200), "ok");
  assert.equal(classifyStatus(302), "ok");
  assert.equal(classifyStatus(404), "ok");
  assert.equal(classifyStatus(403), "http_403");
  assert.equal(classifyStatus(429), "http_429");
  assert.equal(classifyStatus(502), "http_502");
  assert.equal(classifyStatus(null, "timeout"), "timeout");
});

test("budget counts xhr/document and document images, not static assets", () => {
  assert.equal(countsAgainstBudget("xhr", "https://x.gov/web/session/pingSession"), true);
  assert.equal(countsAgainstBudget("script", "https://x.gov/web/a.js"), false);
  assert.equal(countsAgainstBudget("image", "https://x.gov/web/resources/img/logo.png"), false);
  assert.equal(countsAgainstBudget("image", "https://x.gov/web/document-image-png/DOC1/1"), true);
});

test("pickSiteTab keeps the first tab on the host and closes only same-host duplicates", () => {
  const pages = ["https://a.gov/x", "https://rodrecords.wake.gov/web/", "https://rodrecords.wake.gov/web/user/disclaimer", "about:blank"].map((u) => ({ url: () => u }));
  const { keep, duplicates } = pickSiteTab(pages, /^https:\/\/rodrecords\.wake\.gov\//);
  assert.equal(keep.url(), "https://rodrecords.wake.gov/web/");
  assert.deepEqual(duplicates.map((d) => d.url()), ["https://rodrecords.wake.gov/web/user/disclaimer"]);
});

test("IndexStore dedupes by key across calls and reloads", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "idx-"));
  const s = new IndexStore(dir);
  const rows = [
    { key: "a", type: "DEED OF TRUST", month: "2026-11", x: 1 },
    { key: "b", type: "DEED OF TRUST", month: "2026-11", x: 2 },
    { key: "a", type: "DEED OF TRUST", month: "2026-11", x: 3 },
  ];
  assert.equal(s.add(rows), 2);
  assert.equal(s.add(rows), 0);
  assert.equal(new IndexStore(dir).add([{ key: "b", type: "DEED OF TRUST", month: "2026-11" }, { key: "c", type: "DEED OF TRUST", month: "2026-11" }]), 1);
  const lines = readFileSync(path.join(dir, "DEED_OF_TRUST", "2026-11.jsonl"), "utf8").trim().split("\n");
  assert.equal(lines.length, 3);
});

test("pacer burst: n requests sent together in one slot count as one own request", async () => {
  let t = 1_000_000;
  const p = new Pacer({ rand: () => 1, now: () => t, gapMs: 15_000, floorMs: 15_000, jitterMs: 5_000 });
  await p.wait();
  for (let i = 0; i < 3; i++) p.observe(); // three side-by-side fetches
  assert.equal(p.nextAt - t, 60_000); // without burst: looks like background traffic
  p.burst(3);
  assert.equal(p.nextAt - t, 20_000); // one slot
  p.observe(); // a real background call afterwards still counts
  assert.equal(p.nextAt - t, 40_000);
  assert.equal(p.requests, 4); // every request is still counted in the total
  p.burst(1);
  assert.equal(p.nextAt - t, 40_000);
});
