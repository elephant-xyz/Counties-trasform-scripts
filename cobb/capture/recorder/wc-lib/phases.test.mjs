import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { Phases } from "./phases.mjs";
import { addDays, isoDay } from "./core.mjs";
import { mkdirSync, rmSync } from "node:fs";

// on /home (not tmpfs /tmp): the image phase checks the 100 GB free floor on the harvest dir's filesystem
const TMP = path.join(path.dirname(new URL(import.meta.url).pathname), ".test-tmp");
mkdirSync(TMP, { recursive: true });
test.after(() => rmSync(TMP, { recursive: true, force: true }));

// Injected clock: the walk's first window and the "first image is from the current month" check
// depend on the day of the month (early in a month the first window starts in the previous one),
// so every test runs at a fixed late-month instant, whatever today's date is.
const NOW = new Date("2026-06-28T12:00:00Z");
const now = () => new Date(NOW);

/** Fake site: `perDay` docs/day of two types since `oldest`, results capped at `cap`. */
function fakeApi({ oldest, perDay = 30, cap = 1000, pageSize = 100 }) {
  const calls = [];
  const docsIn = (from, to, types) => {
    const out = [];
    const ids = new Set(types.map((t) => t.id));
    for (let d = from < oldest ? oldest : from; d <= to; d = addDays(d, 1)) {
      for (let i = 0; i < perDay; i++) {
        const type = i < perDay / 3 ? "SAT" : "DT"; // grouped by type within a day
        if (!ids.has(type)) continue;
        out.push({ key: `doc:${d}:${i}`, docId: `${d}:${i}`, type: type === "DT" ? "DEED OF TRUST" : "SATISFACTION", recorded: d });
      }
    }
    // like Tyler: a window's rows come grouped by type, the non-primary type first
    return out.sort((a, b) => Number(a.type === "DEED OF TRUST") - Number(b.type === "DEED OF TRUST"));
  };
  return {
    calls,
    imageEvery: 4,
    isPrimary: (n) => /^DEED.OF.TRUST$/i.test(String(n).replace(/_/g, " ")),
    selectTypes: (list) => ({ selected: list, primary: list.filter((t) => t.id === "DT") }),
    listDocTypes: async () => [
      { id: "DT", name: "DEED OF TRUST" },
      { id: "SAT", name: "SATISFACTION" },
    ],
    search: async (_ctx, { from, to, types }) => {
      calls.push(["search", from, to]);
      const all = docsIn(from.includes("/") ? "1700-01-01" : from, to, types);
      const shown = all.slice(0, cap);
      const pages = Math.ceil(shown.length / pageSize);
      return {
        count: Math.min(all.length, cap),
        capped: all.length > cap,
        rows: shown.slice(0, pageSize),
        pages,
        request: { from, to },
        fetchPage: async (n) => (calls.push(["page", n]), shown.slice((n - 1) * pageSize, n * pageSize)),
      };
    },
    fetchImages: async (_ctx, row) => {
      calls.push(["image", row.key]);
      return { files: [{ name: "doc.pdf", url: `https://x/${row.key}.pdf`, ct: "application/pdf", buf: Buffer.from(`%PDF-${row.key}`) }], pages: 3 };
    },
  };
}

test("phases: doctypes -> cap -> oldest -> full index walk with images, no gaps, no dupes", async () => {
  const dir = mkdtempSync(path.join(TMP, "ph-"));
  const today = isoDay(now());
  const oldest = addDays(today, -120);
  const api = fakeApi({ oldest, perDay: 30, cap: 1000 });
  const ph = new Phases({ api, dir, now });
  const ctx = { st: {}, log: () => {}, save: () => {} };
  for (let i = 0; i < 2000 && ph.h(ctx).phase !== "done"; i++) await ph.step(ctx);
  const h = ctx.st.h;
  assert.equal(h.phase, "done");
  assert.equal(h.oldest, oldest);
  assert.equal(h.cap, 1000); // 365-day search capped vs 14-day rate
  // every doc indexed exactly once
  let rows = 0;
  const keys = new Set();
  for (const t of readdirSync(path.join(dir, "index"))) {
    for (const f of readdirSync(path.join(dir, "index", t))) {
      for (const l of readFileSync(path.join(dir, "index", t, f), "utf8").trim().split("\n")) {
        const r = JSON.parse(l);
        keys.add(r.key);
        rows++;
        assert.ok(r.request && r.window && r.capturedAt);
        assert.equal(r.month, r.recorded.slice(0, 7));
      }
    }
  }
  assert.equal(rows, keys.size);
  assert.equal(rows, 121 * 30);
  // windows never exceeded the cap
  assert.ok(h.windows > 3);
  // images: newest deeds of trust first, with receipts
  // interleaved: one image document per 4 index requests, while the index is still walking
  const idxCalls = api.calls.filter((c) => c[0] === "search").length;
  assert.ok(h.images.docs >= 5, `docs ${h.images.docs}`);
  const indexCalls = api.calls.filter((c) => c[0] !== "image");
  const firstImageAt = api.calls.findIndex((c) => c[0] === "image");
  const indexBeforeFirstImage = api.calls.slice(0, firstImageAt).filter((c) => c[0] !== "image").length;
  assert.ok(indexBeforeFirstImage < indexCalls.length / 2, `first image after ${indexBeforeFirstImage}/${indexCalls.length} index calls`);
  void idxCalls;
  // newest first, deeds of trust ahead of satisfactions in the same month
  assert.ok(h.images.first.every((x) => x.type === "DEED OF TRUST"));
  // other types are imaged too, but only for fully indexed periods
  const imaged = api.calls.filter((c) => c[0] === "image").map((c) => c[1]);
  assert.ok(imaged.length > 5);
  assert.equal(h.images.first[0].recorded.slice(0, 7), today.slice(0, 7)); // newest indexed so far
  const firstImage = api.calls.find((c) => c[0] === "image")[1];
  assert.match(firstImage, new RegExp(`^doc:${today.slice(0, 7)}`));
  const rp = path.join(dir, "images", "DEED_OF_TRUST", today.slice(0, 7), firstImage.replace(/[^A-Za-z0-9._-]+/g, "_"), "receipt.json");
  assert.ok(existsSync(rp));
  const receipt = JSON.parse(readFileSync(rp, "utf8"));
  assert.equal(receipt.pages, 3);
  assert.equal(receipt.files[0].sha256.length, 64);
  const s = ph.summary(ctx);
  assert.equal(s.images.pagesPerDoc, 3);
  assert.ok(s.images.bytesPerPage > 0);
});

test("phases: a 1-day window over the cap is split by doc type", async () => {
  const dir = mkdtempSync(path.join(TMP, "ph-"));
  const today = isoDay(now());
  const api = fakeApi({ oldest: addDays(today, -3), perDay: 1500, cap: 1000, pageSize: 500 });
  const ph = new Phases({ api, dir, now });
  const ctx = { st: {}, log: () => {}, save: () => {} };
  for (let i = 0; i < 500 && ph.h(ctx).phase !== "done"; i++) await ph.step(ctx);
  assert.equal(ctx.st.h.phase, "done");
  // per type per day: DT 1000 (capped), SAT 500 -> 1500/day stored, 4 days
  assert.ok(ctx.st.h.added >= 4 * 1500 - 4 * 0);
});

test("phases imageOnly: only the imaged types, newest first across months, N per turn, 1:1 with index requests", async () => {
  const dir = mkdtempSync(path.join(TMP, "ph-"));
  const today = isoDay(now());
  const oldest = addDays(today, -90);
  const api = fakeApi({ oldest, perDay: 30, cap: 1000 });
  const batches = [];
  api.imageOnly = (n) => /^DEED.OF.TRUST$/i.test(String(n).replace(/_/g, " "));
  api.imageConfig = () => ({ concurrency: 3, indexPerImage: 1 });
  api.fetchImagesBatch = async (_ctx, rows) => {
    batches.push(rows.map((r) => r.key));
    api.calls.push(["batch", rows.length]);
    return rows.map((row) => ({ row, got: { files: [{ name: "doc.pdf", url: `https://x/${row.key}.pdf`, ct: "application/pdf", buf: Buffer.from(`%PDF-${row.key}`) }], pages: 2 } }));
  };
  const ph = new Phases({ api, dir, now });
  const ctx = { st: {}, log: () => {}, save: () => {} };
  for (let i = 0; i < 400 && ph.h(ctx).phase !== "done"; i++) await ph.step(ctx);
  const h = ctx.st.h;
  assert.equal(h.phase, "done");
  const imaged = batches.flat();
  assert.ok(imaged.length > 30);
  assert.ok(batches.every((b) => b.length <= 3) && batches.filter((b) => b.length === 3).length > 5);
  assert.ok(!existsSync(path.join(dir, "images", "SATISFACTION")), "satisfactions are indexed, never imaged");
  assert.equal(new Set(imaged).size, imaged.length);
  // index request, image turn, index request, image turn ... (search = 2 index requests)
  const seq = api.calls.map((c) => c[0]).filter((c) => c !== "image");
  for (let i = 1; i < seq.length; i++) if (seq[i] === "batch") assert.notEqual(seq[i - 1], "batch");
  // once the index is complete the queue is strictly newest first across months
  const tail = batches.slice(-5).flat().map((k) => k.slice(4, 14));
  for (let i = 1; i < tail.length; i++) assert.ok(tail[i] <= tail[i - 1], `${tail[i]} after ${tail[i - 1]}`);
  const s = ph.summary(ctx);
  assert.equal(s.images.every, 1);
  assert.equal(s.images.concurrency, 3);
  assert.equal(s.images.only.imaged, imaged.length);
  assert.equal(s.images.only.indexed, 91 * 20);
  assert.equal(s.images.only.backlog, 91 * 20 - imaged.length);
});

test("phases imageOnly: a failed document is retried once, successes are kept, the failure raises a site failure", async () => {
  const dir = mkdtempSync(path.join(TMP, "ph-"));
  const today = isoDay(now());
  const api = fakeApi({ oldest: addDays(today, -20), perDay: 30, cap: 1000 });
  let trouble = null;
  const seen = {};
  api.imageOnly = (n) => /^DEED.OF.TRUST$/i.test(String(n).replace(/_/g, " "));
  api.imageConfig = () => ({ concurrency: 2, indexPerImage: 1 });
  api.onImageTrouble = async (_ctx, t) => {
    trouble = t;
  };
  api.fetchImagesBatch = async (_ctx, rows) =>
    rows.map((row) => {
      seen[row.key] = (seen[row.key] ?? 0) + 1;
      return Number(row.key.split(":")[2]) % 7 === 3 ? { row, fail: { stage: "pdf", kind: "http_429", detail: "status=429" } } : { row, got: { files: [{ name: "d.pdf", url: "u", ct: "application/pdf", buf: Buffer.from("%PDF") }], pages: 1 } };
    });
  const ph = new Phases({ api, dir, now });
  const ctx = { st: {}, log: () => {}, save: () => {} };
  let failures = 0;
  for (let i = 0; i < 60; i++) {
    try {
      await ph.step(ctx);
    } catch (e) {
      assert.equal(e.constructor.name, "SiteFailure");
      assert.equal(e.kind, "http_429");
      failures += 1;
    }
  }
  assert.ok(failures > 0);
  assert.equal(trouble.conc, 2);
  assert.ok(ctx.st.h.images.docs >= failures);
  assert.ok(Object.values(seen).every((n) => n <= 2), "a failing document gets two tries, then it is skipped");
  assert.ok(ctx.st.h.images.skipped.length > 0);
});

test("phases imageOnly queue: newest recording first across months and types, other types skipped", () => {
  const dir = mkdtempSync(path.join(TMP, "ph-"));
  const api = { imageOnly: (n) => /^(DEED.OF.TRUST|MORTGAGE)$/i.test(String(n).replace(/_/g, " ")), isPrimary: () => true };
  const ph = new Phases({ api, dir, now });
  const row = (type, recorded, n) => ({ key: `doc:${type}:${recorded}:${n}`, type, recorded, month: recorded.slice(0, 7), docNumber: `${recorded.replace(/-/g, "")}${String(n).padStart(3, "0")}` });
  ph.index.add([row("DEED OF TRUST", "2026-10-30", 1), row("DEED OF TRUST", "2026-11-02", 5), row("DEED OF TRUST", "2026-11-02", 40), row("SATISFACTION", "2026-11-03", 1), row("MORTGAGE", "2026-11-01", 2), row("MORTGAGE", "2026-10-31", 9)]);
  const h = { phase: "done", images: { docs: 0, pages: 0, bytes: 0 } };
  assert.deepEqual(
    ph.nextImageRowsOnly(h, 10).map((r) => r.key),
    ["doc:DEED OF TRUST:2026-11-02:40", "doc:DEED OF TRUST:2026-11-02:5", "doc:MORTGAGE:2026-11-01:2", "doc:MORTGAGE:2026-10-31:9", "doc:DEED OF TRUST:2026-10-30:1"],
  );
  assert.deepEqual(ph.nextImageRowsOnly(h, 2).map((r) => r.recorded), ["2026-11-02", "2026-11-02"]);
  h.images.tries = { "doc:DEED OF TRUST:2026-11-02:40": 2 }; // failed twice: skipped
  assert.equal(ph.nextImageRowsOnly(h, 1)[0].key, "doc:DEED OF TRUST:2026-11-02:5");
});
