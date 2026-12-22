/**
 * Generic harvest phases over a site "api" (wake/tyler.mjs, cobb/landmark.mjs):
 *
 *   api.listDocTypes(ctx)                 -> [{ id, name }]
 *   api.search(ctx, { from, to, types })  -> { count, capped, rows, pages, request, fetchPage(n) }
 *        rows: [{ key, type, recorded (iso day), ...fields, raw }]; fetchPage(n) -> rows
 *   api.fetchImages(ctx, row)             -> { files: [{ name, url, ct, buf, pages? }], pages, viewer }
 *   api.selectTypes(list)                 -> { selected: [...], primary: [...] } (mortgage-related)
 *   api.isPrimary(typeName)               -> true for deed of trust / security deed (images first)
 *
 * Phase order: doctypes -> cap -> oldest -> index. The index walks from today
 * backwards (newest windows first), one request per step; after every
 * `imageEvery` (4) index requests one image document is captured, newest
 * month first with deeds of trust / security deeds ahead of the other types
 * of that month. Everything is checkpointed in st.h.
 *
 * Opt-in (Wake since 2026-12-02; Cobb keeps the behaviour above):
 *   api.imageOnly(typeName)       -> true for the types to image (others are indexed only);
 *                                    the queue is then newest recording first across ALL indexed months
 *   api.imageConfig()             -> { concurrency, indexPerImage } re-read every image turn
 *   api.fetchImagesBatch(ctx, rows) -> [{ row, got } | { row, fail: { kind, stage, detail } }]
 *                                    one image turn = `concurrency` documents fetched side by side
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { IndexStore, addDays, bisectOldest, freeGB, isoDay, nowIso, sha256, sizeWindow, writeJsonAtomic } from "./core.mjs";
import { NeedsDev, SessionExpired, SiteFailure } from "./runner.mjs";

export const FREE_FLOOR_GB = 100;
export const IMAGE_SAMPLE = 20;
const ROUND_CAPS = [100, 200, 250, 300, 500, 1000, 1500, 2000, 2500, 3000, 4000, 5000, 10000];

/**
 * Decide the result cap from a wide and a narrow search. `wide` covers
 * `wideDays`, `narrow` covers `narrowDays` inside it. If the wide count is far
 * below the rate the narrow window implies (or the site flagged truncation),
 * the wide count is the cap.
 */
export function inferCap({ wide, wideDays, narrow, narrowDays, flagged }) {
  if (flagged) return { cap: wide, evidence: "site flagged truncation" };
  const expected = (narrow / Math.max(1, narrowDays)) * wideDays;
  // a silent cap shows up as a round number well below the rate the narrow window implies
  // (a non-round shortfall is just a short history / seasonality, not a cap)
  if (narrow > 0 && wide < expected * 0.6 && ROUND_CAPS.includes(wide)) return { cap: wide, evidence: `wide ${wide} << expected ${Math.round(expected)} and round` };
  return { cap: null, evidence: `wide ${wide} ~ expected ${Math.round(expected)} (not capped)` };
}

export function monthOf(iso) {
  return iso ? iso.slice(0, 7) : "unknown";
}

export class Phases {
  /** `now` is the clock (injected by tests; defaults to the wall clock). */
  constructor({ api, dir, typeDir = (t) => t, now = () => new Date() }) {
    this.api = api;
    this.now = now;
    this.dir = dir;
    this.index = new IndexStore(path.join(dir, "index"));
    this.typeDir = typeDir;
  }

  h(ctx) {
    ctx.st.h ??= { phase: "doctypes", windows: 0, rows: 0, added: 0, images: { docs: 0, pages: 0, bytes: 0 }, rowLog: [] };
    return ctx.st.h;
  }

  async step(ctx) {
    const h = this.h(ctx);
    const fn = { doctypes: this.doctypes, cap: this.cap, oldest: this.oldest, index: this.indexStep, done: this.done }[h.phase];
    return fn.call(this, ctx, h);
  }

  async doctypes(ctx, h) {
    const list = await this.api.listDocTypes(ctx);
    const sel = this.api.selectTypes(list);
    writeJsonAtomic(path.join(this.dir, "doctypes.json"), { capturedAt: nowIso(), all: list, selected: sel.selected, primary: sel.primary });
    ctx.log("doctypes", { all: list.length, selected: sel.selected.length, primary: sel.primary.map((t) => t.name) });
    if (!sel.selected.length) throw new Error("no mortgage doc types matched; check doctypes.json");
    h.types = sel.selected;
    h.primary = sel.primary.map((t) => t.id);
    h.phase = "cap";
    ctx.save();
    return {};
  }

  async cap(ctx, h) {
    const today = isoDay(this.now());
    h.capProbe ??= {};
    if (h.capProbe.narrow == null) {
      // exact count needs the first results page on some sites (Tyler), so not countOnly
      const r = await this.api.search(ctx, { from: addDays(today, -13), to: today, types: h.types });
      h.capProbe.narrow = r.count;
      h.capProbe.narrowDays = 14;
      ctx.log("cap_probe", { days: 14, count: r.count, capped: r.capped });
      if (r.capped) h.capProbe.narrowFlagged = true;
      ctx.save();
      return {};
    }
    if (h.capProbe.wide == null && this.api.wideProbe === false) {
      // the site cannot serve a year-wide result set in time (Wake: >90 s); the cap stays unknown
      // unless a window reports truncation, and windows are kept to api.windowTarget rows
      h.capProbe.wide = -1;
      h.capProbe.skipped = "wide probe skipped (site too slow on year-wide result sets)";
    }
    if (h.capProbe.wide == null) {
      const r = await this.api.search(ctx, { from: addDays(today, -364), to: today, types: h.types, countOnly: true });
      h.capProbe.wide = r.count;
      h.capProbe.wideDays = 365;
      h.capProbe.flagged = Boolean(r.capped);
      h.capProbe.siteCap = r.siteCap ?? null;
      ctx.log("cap_probe", { days: 365, count: r.count, capped: r.capped, siteCap: r.siteCap ?? null });
    }
    const inf = h.capProbe.wide === -1 ? { cap: null, evidence: `${h.capProbe.skipped}; 14-day window returned ${h.capProbe.narrow} rows uncapped` } : inferCap(h.capProbe);
    h.cap = h.capProbe.siteCap ?? inf.cap ?? null;
    // window sizing target when no cap was seen: keep windows to a few thousand rows
    h.sizeCap = Math.min(h.cap ?? Infinity, this.api.windowTarget ? Math.round(this.api.windowTarget / 0.6) : 5000);
    h.capEvidence = h.capProbe.siteCap ? "site states cap" : inf.evidence;
    // first window: aim for ~60% of cap from the 14-day rate
    const perDay = Math.max(1, h.capProbe.narrow / 14);
    h.cursor = { end: today, days: Math.max(1, Math.min(366, Math.floor((h.sizeCap * 0.6) / perDay))) };
    ctx.log("cap", { cap: h.cap, evidence: h.capEvidence, perDay: +perDay.toFixed(1), firstWindowDays: h.cursor.days });
    h.phase = "oldest";
    ctx.save();
    return {};
  }

  /**
   * Oldest indexed day, one single search per probe. Sites limit the date
   * range of a search (Wake: 85 years), so: walk forward from api.minDate in
   * chunks of api.maxRangeDays until a chunk has rows, then bisect inside that
   * chunk with the start fixed at the chunk start. Invariant while bisecting:
   * [from..lo] has no rows, [from..hi] has rows.
   */
  async oldest(ctx, h) {
    const maxRange = this.api.maxRangeDays ?? 36500;
    const today = isoDay(this.now());
    const toN = (s) => Date.parse(`${s}T00:00:00Z`) / 86_400_000;
    const toS = (n) => isoDay(new Date(n * 86_400_000));
    const min = /^\d{4}-/.test(this.api.minDate ?? "") ? this.api.minDate : "1700-01-01";
    h.bis ??= { chainFrom: min, probes: [] };
    const b = h.bis;
    if (!b.found) {
      const to = toS(Math.min(toN(today), toN(b.chainFrom) + maxRange - 1));
      const r = await this.api.search(ctx, { from: b.chainFrom, to, types: h.types, countOnly: true });
      b.probes.push({ from: b.chainFrom, to, count: r.count });
      ctx.log("oldest_probe", { from: b.chainFrom, to, count: r.count });
      if (r.count > 0) b.found = { from: b.chainFrom, lo: toS(toN(b.chainFrom) - 1), hi: to };
      else if (to >= today) {
        h.oldest = today;
        h.phase = "index";
        ctx.log("oldest", { oldest: null, note: "no rows at all" });
      } else b.chainFrom = toS(toN(to) + 1);
      ctx.save();
      return {};
    }
    const f = b.found;
    if (toN(f.hi) - toN(f.lo) > 1) {
      const mid = toS(Math.floor((toN(f.lo) + toN(f.hi)) / 2));
      const r = await this.api.search(ctx, { from: f.from, to: mid, types: h.types, countOnly: true });
      b.probes.push({ from: f.from, to: mid, count: r.count });
      if (r.count > 0) f.hi = mid;
      else f.lo = mid;
      ctx.log("oldest_probe", { from: f.from, to: mid, count: r.count, lo: f.lo, hi: f.hi });
      ctx.save();
      return {};
    }
    h.oldest = f.hi;
    ctx.log("oldest", { oldest: h.oldest, probes: b.probes.length });
    h.phase = "index";
    ctx.save();
    return {};
  }

  /**
   * One request's worth of work: newest-first index walk, ONE request per
   * step (a search, or the next page of the open window), with one image
   * document interleaved after every `imageEvery` index requests.
   */
  async indexStep(ctx, h) {
    if (this.imageDue(h)) {
      const did = await this.imageStep(ctx, h);
      h.images.idxReq = 0;
      if (did) return {};
    }
    const c = h.cursor;
    if (c.pending) return this.nextPage(ctx, h, c);
    if (Date.parse(c.end) < Date.parse(h.oldest)) {
      h.phase = "done";
      ctx.log("index_done", { windows: h.windows, rows: h.rows });
      ctx.save();
      return {};
    }
    let from = addDays(c.end, -(c.days - 1));
    if (Date.parse(from) < Date.parse(h.oldest)) from = h.oldest;
    const types = c.typeSplit ? [h.types[c.typeSplit.i]] : h.types;
    const r = await this.api.search(ctx, { from, to: c.end, types });
    h.images.idxReq = (h.images.idxReq ?? 0) + 2; // search + first results page
    const decision = sizeWindow({ days: c.days, count: r.count, cap: h.sizeCap ?? h.cap });
    if (decision.action === "split" && !c.typeSplit) {
      ctx.log("window_split", { from, to: c.end, count: r.count, cap: h.sizeCap, nextDays: decision.nextDays });
      c.days = decision.nextDays;
      ctx.save();
      return {};
    }
    if (h.cap && r.count >= h.cap && c.days === 1 && !c.typeSplit && h.types.length > 1) {
      c.typeSplit = { i: 0 };
      ctx.log("window_type_split", { day: c.end, count: r.count });
      ctx.save();
      return {};
    }
    const key = `${from}|${c.end}|${types.map((t) => t.id).join(",")}`;
    this.live = { key, fetchPage: r.fetchPage };
    c.pending = { key, from, to: c.end, count: r.count, pages: r.pages ?? 1, next: 2, got: 0, added: 0, request: r.request, nextDays: decision.nextDays };
    this.absorb(ctx, h, c.pending, r.rows);
    return this.finishIfDone(ctx, h, c);
  }

  async nextPage(ctx, h, c) {
    const p = c.pending;
    if (p.next > p.pages) return this.finishIfDone(ctx, h, c);
    if (this.live?.key !== p.key) {
      // process restarted mid-window: re-run the same search (server keeps one result set per session)
      const types = c.typeSplit ? [h.types[c.typeSplit.i]] : h.types;
      const r = await this.api.search(ctx, { from: p.from, to: p.to, types });
      h.images.idxReq = (h.images.idxReq ?? 0) + 2;
      this.live = { key: p.key, fetchPage: r.fetchPage };
      ctx.log("window_resumed", { from: p.from, to: p.to, next: p.next });
    }
    const rows = await this.live.fetchPage(p.next);
    h.images.idxReq = (h.images.idxReq ?? 0) + 1;
    p.next += 1;
    this.absorb(ctx, h, p, rows);
    return this.finishIfDone(ctx, h, c);
  }

  absorb(ctx, h, p, rows) {
    const added = this.store(rows, { from: p.from, to: p.to, request: { ...p.request, page: p.next - 1 }, count: p.count });
    p.got += rows.length;
    p.added += added;
    h.primaryRows = (h.primaryRows ?? 0) + rows.filter((x) => this.api.isPrimary(x.type)).length;
    h.rows += rows.length;
    h.added += added;
    h.rowLog.push([Date.now(), added]);
    h.rowLog = h.rowLog.filter(([t]) => Date.now() - t < 6 * 3600_000);
    if (!h.firstRows && rows.length) h.firstRows = rows.slice(0, 5).map((r) => ({ key: r.key, type: r.type, recorded: r.recorded }));
    ctx.save();
  }

  finishIfDone(ctx, h, c) {
    const p = c.pending;
    if (p.next <= p.pages) return {};
    h.windows += 1;
    h.lastWindow = { from: p.from, to: p.to, count: p.count, got: p.got, added: p.added, pages: p.pages, truncated: p.count > p.got };
    ctx.log("window", h.lastWindow);
    delete c.pending;
    this.live = null;
    if (c.typeSplit) {
      c.typeSplit.i += 1;
      if (c.typeSplit.i < h.types.length) {
        ctx.save();
        return {};
      }
      delete c.typeSplit;
    }
    c.end = addDays(p.from, -1);
    c.days = p.nextDays;
    ctx.save();
    return {};
  }

  store(rows, { from, to, request, count }) {
    const t = nowIso();
    const out = rows.map((r) => ({
        ...r,
        type: this.typeDir(r.type),
        month: monthOf(r.recorded),
        window: { from, to, count },
        request,
        capturedAt: t,
      }));
    const added = this.index.add(out);
    return added;
  }

  imageEvery() {
    const v = Number(this.api.imageConfig?.()?.indexPerImage ?? this.api.imageEvery ?? 4);
    return Number.isFinite(v) && v >= 1 ? v : 4;
  }

  imageDue(h) {
    if (h.images.stopped) return false;
    return (h.images.idxReq ?? 0) >= this.imageEvery();
  }

  /**
   * imageOnly queue: the next `n` documents of the imaged types, newest
   * recording first across every indexed month (no other types in between).
   * Months newer than the index cursor cannot gain rows any more; once such a
   * month has nothing left to image it is not read again (in-memory cache).
   */
  nextImageRowsOnly(h, n) {
    const s = h.images;
    const root = path.join(this.dir, "index");
    if (!existsSync(root)) return [];
    const byMonth = new Map();
    for (const t of readdirSync(root)) {
      if (!this.api.imageOnly(t)) continue;
      for (const f of readdirSync(path.join(root, t))) {
        if (!/^\d{4}-\d{2}\.jsonl$/.test(f)) continue;
        const m = f.slice(0, 7);
        if (!byMonth.has(m)) byMonth.set(m, []);
        byMonth.get(m).push(path.join(root, t, f));
      }
    }
    const c = h.cursor ?? {};
    const liveMonth = h.phase === "done" ? "0000-00" : String((c.pending ? c.pending.to : c.end) ?? "9999-99").slice(0, 7);
    this.imgDoneMonths ??= new Set();
    const done = new Set(s.doneKeys ?? []);
    const out = [];
    for (const m of [...byMonth.keys()].sort().reverse()) {
      if (this.imgDoneMonths.has(m)) continue;
      const rows = [];
      for (const file of byMonth.get(m)) for (const l of readFileSync(file, "utf8").split("\n")) if (l) rows.push(JSON.parse(l));
      rows.sort((a, b) => String(b.recorded ?? "").localeCompare(String(a.recorded ?? "")) || String(b.docNumber ?? b.key).localeCompare(String(a.docNumber ?? a.key), "en", { numeric: true }));
      let left = 0;
      for (const r of rows) {
        if (!this.api.imageOnly(r.type)) continue;
        if (done.has(r.key) || (s.tries?.[r.key] ?? 0) >= 2 || existsSync(this.receiptPath(r))) continue;
        left += 1;
        if (out.length < n) out.push(r);
      }
      if (!left && m > liveMonth) this.imgDoneMonths.add(m);
      if (out.length >= n) break;
    }
    return out;
  }

  /**
   * Next document to image: newest month first; within a month deeds of
   * trust / security deeds (primary) first, then the other mortgage types;
   * newest recording first inside each group.
   */
  nextImageRow(h) {
    const s = h.images;
    const root = path.join(this.dir, "index");
    const files = [];
    if (existsSync(root)) {
      for (const t of readdirSync(root)) {
        const primary = this.api.isPrimary(t);
        for (const f of readdirSync(path.join(root, t))) if (/^\d{4}-\d{2}\.jsonl$/.test(f)) files.push({ file: path.join(root, t, f), month: f.slice(0, 7), primary });
      }
    }
    files.sort((a, b) => b.month.localeCompare(a.month) || Number(b.primary) - Number(a.primary));
    // Sites return a window's rows grouped by type (Tyler: alphabetical, so ASSIGNMENT before
    // DEED OF TRUST). Other types of a period become eligible only once that period is fully
    // indexed, so the deeds of trust / security deeds of the same period always go first.
    const c = h.cursor ?? {};
    const cutoff = h.phase === "done" ? "0000-00-00" : c.pending ? c.pending.to : c.end ?? "9999-99-99";
    const done = new Set(s.doneKeys ?? []);
    for (const { file, primary } of files) {
      const rows = readFileSync(file, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
      rows.sort((a, b) => String(b.recorded ?? "").localeCompare(String(a.recorded ?? "")));
      for (const r of rows) {
        if (!primary && !(String(r.recorded ?? "") > cutoff)) continue;
        if (done.has(r.key)) continue;
        if ((s.tries?.[r.key] ?? 0) >= 2) continue; // failed twice (e.g. PDF timeouts): skipped, listed in s.skipped
        if (existsSync(this.receiptPath(r))) continue;
        return r;
      }
    }
    return null;
  }

  receiptPath(r) {
    const safe = String(r.key).replace(/[^A-Za-z0-9._-]+/g, "_");
    const t = String(r.type || "UNKNOWN").replace(/[^A-Za-z0-9._-]+/g, "_").slice(0, 80);
    return path.join(this.dir, "images", t, r.month, safe, "receipt.json");
  }

  checkDisk(ctx, h) {
    const s = h.images;
    const gb = freeGB(this.dir);
    if (gb < FREE_FLOOR_GB) {
      s.stopped = `free ${gb.toFixed(1)} GB < floor ${FREE_FLOOR_GB} GB at ${nowIso()}`;
      ctx.log("images_stopped_disk_floor", { freeGB: +gb.toFixed(1) });
      ctx.save();
      return null;
    }
    return gb;
  }

  markTry(s, row) {
    s.tries ??= {};
    s.tries[row.key] = (s.tries[row.key] ?? 0) + 1;
    if (s.tries[row.key] >= 2) (s.skipped ??= []).push(row.key);
  }

  saveImage(ctx, h, row, got, gb) {
    const s = h.images;
    delete s.tries[row.key];
    if (s.skipped?.includes(row.key)) s.skipped = s.skipped.filter((k) => k !== row.key);
    const rp = this.receiptPath(row);
    mkdirSync(path.dirname(rp), { recursive: true });
    const files = [];
    for (const f of got.files) {
      writeFileSync(path.join(path.dirname(rp), f.name), f.buf);
      files.push({ name: f.name, url: f.url, ct: f.ct, bytes: f.buf.length, sha256: sha256(f.buf), at: f.at ?? nowIso(), pages: f.pages ?? 1 });
    }
    const bytes = files.reduce((a, f) => a + f.bytes, 0);
    const receipt = { key: row.key, type: row.type, recorded: row.recorded, pages: got.pages, bytes, viewer: got.viewer ?? null, watermark: got.watermark ?? null, files, capturedAt: nowIso() };
    writeFileSync(rp, `${JSON.stringify(receipt, null, 1)}\n`);
    s.docs += 1;
    s.pages += got.pages;
    s.bytes += bytes;
    s.doneKeys = [...(s.doneKeys ?? []), row.key].slice(-500);
    if (!s.first) s.first = [];
    if (s.first.length < 5) s.first.push({ key: row.key, type: row.type, recorded: row.recorded });
    if (s.docs <= IMAGE_SAMPLE) (s.sample ??= []).push({ key: row.key, pages: got.pages, bytes });
    ctx.log("image_doc", { key: row.key, type: row.type, recorded: row.recorded, pages: got.pages, bytes, freeGB: +gb.toFixed(1), ...(got.ms ? { ms: got.ms } : {}) });
  }

  async imageStep(ctx, h) {
    if (this.api.fetchImagesBatch) return this.imageBatchStep(ctx, h);
    const s = h.images;
    const gb = this.checkDisk(ctx, h);
    if (gb == null) return false;
    const row = this.nextImageRow(h);
    if (!row) return false;
    this.markTry(s, row);
    ctx.save();
    const got = await this.api.fetchImages(ctx, row);
    this.saveImage(ctx, h, row, got, gb);
    ctx.save();
    return true;
  }

  /**
   * One image turn of `concurrency` documents fetched side by side by the
   * site api. Successful documents are stored first; then the first failure
   * is raised the usual way (disclaimer -> SessionExpired, site failure ->
   * backoff, unknown shape -> NeedsDev).
   */
  async imageBatchStep(ctx, h) {
    const s = h.images;
    const gb = this.checkDisk(ctx, h);
    if (gb == null) return false;
    const cfg = this.api.imageConfig?.() ?? {};
    // concurrency = what runs side by side (Wake: documents; Cobb: page images of one document);
    // docsPerTurn (Cobb: 1) overrides the number of documents per turn, else it is the concurrency
    const conc = Math.max(1, Math.min(8, Math.floor(Number(cfg.concurrency) || 1)));
    const n = cfg.docsPerTurn != null ? Math.max(1, Math.min(8, Math.floor(Number(cfg.docsPerTurn) || 1))) : conc;
    const rows = this.api.imageOnly ? this.nextImageRowsOnly(h, n) : [this.nextImageRow(h)].filter(Boolean);
    if (!rows.length) return false;
    for (const row of rows) this.markTry(s, row);
    ctx.save();
    const t0 = Date.now();
    const results = await this.api.fetchImagesBatch(ctx, rows);
    const fails = [];
    for (const r of results) {
      if (r.got) this.saveImage(ctx, h, r.row, r.got, gb);
      else fails.push(r);
    }
    s.batches = (s.batches ?? 0) + 1;
    ctx.log("image_batch", {
      conc,
      n: rows.length,
      ok: results.length - fails.length,
      failed: fails.length,
      ms: Date.now() - t0,
      head: rows[0].recorded,
      ...(fails.length ? { fails: fails.map((f) => ({ key: f.row.key, stage: f.fail.stage, kind: f.fail.kind, detail: String(f.fail.detail ?? "").slice(0, 160) })) } : {}),
    });
    ctx.save();
    if (!fails.length) return true;
    await this.api.onImageTrouble?.(ctx, { conc, fails });
    const bounce = fails.find((f) => f.fail.kind === "disclaimer" || f.fail.kind === "challenge");
    if (bounce) throw new SessionExpired(`image ${bounce.fail.stage} -> ${bounce.fail.kind}`);
    const site = fails.find((f) => f.fail.kind !== "needs_dev");
    if (site) throw new SiteFailure(site.fail.kind, `${site.fail.stage} ${site.fail.detail ?? ""}`.trim());
    throw new NeedsDev(String(fails[0].fail.detail ?? "image needs_dev"));
  }

  /**
   * imageOnly backlog: indexed rows of the imaged types (line count of their
   * month files), documents with a receipt, skipped ones. Cached 15 min.
   */
  imageBacklog(h) {
    if (!this.api.imageOnly) return null;
    if (this.backlogCache && Date.now() - this.backlogCache.at < 15 * 60_000) return this.backlogCache.v;
    const byType = {};
    let indexed = 0;
    let imaged = 0;
    const root = path.join(this.dir, "index");
    for (const t of existsSync(root) ? readdirSync(root) : []) {
      if (!this.api.imageOnly(t)) continue;
      let n = 0;
      for (const f of readdirSync(path.join(root, t))) {
        if (!f.endsWith(".jsonl")) continue;
        const b = readFileSync(path.join(root, t, f));
        for (let i = 0; i < b.length; i++) if (b[i] === 10) n += 1;
      }
      let got = 0;
      const idir = path.join(this.dir, "images", t);
      for (const m of existsSync(idir) ? readdirSync(idir) : []) {
        for (const d of readdirSync(path.join(idir, m))) if (existsSync(path.join(idir, m, d, "receipt.json"))) got += 1;
      }
      byType[t] = { indexed: n, imaged: got };
      indexed += n;
      imaged += got;
    }
    const skipped = (h.images.skipped ?? []).length;
    const v = { indexed, imaged, skipped, backlog: Math.max(0, indexed - imaged - skipped), byType, at: nowIso() };
    this.backlogCache = { at: Date.now(), v };
    return v;
  }

  /** Index complete: keep imaging (oldest-indexed periods last) until the disk floor or nothing left. */
  async done(ctx, h) {
    if (!h.images.stopped && (await this.imageStep(ctx, h))) return {};
    return { idleMs: 3600_000 };
  }

  summary(ctx) {
    const h = this.h(ctx);
    const rate = h.rowLog.length >= 2 ? h.rowLog.reduce((a, [, n]) => a + n, 0) / Math.max(1 / 60, (Date.now() - h.rowLog[0][0]) / 3600_000) : null;
    const s = h.images;
    const samp = s.sample ?? [];
    const pagesPerDoc = samp.length ? samp.reduce((a, x) => a + x.pages, 0) / samp.length : null;
    const bytesPerPage = s.pages ? s.bytes / s.pages : null;
    const daysLeft = h.cursor && h.oldest ? (Date.parse(h.cursor.end) - Date.parse(h.oldest)) / 86_400_000 : null;
    const daysDone = h.cursor ? (this.now().getTime() - Date.parse(h.cursor.end)) / 86_400_000 : null;
    const etaHours = rate && daysDone > 0 && daysLeft != null ? ((h.added / daysDone) * daysLeft) / rate : null;
    const primaryRows = h.primaryRows ?? 0;
    return {
      phase: h.phase,
      oldest: h.oldest ?? null,
      oldestProbes: h.bis?.probes ?? [],
      types: (h.types ?? []).map((t) => t.name),
      primaryTypes: (h.types ?? []).filter((t) => (h.primary ?? []).includes(t.id)).map((t) => t.name),
      cap: h.cap ?? null,
      capEvidence: h.capEvidence ?? null,
      capProbe: h.capProbe ?? null,
      window: h.cursor ?? null,
      lastWindow: h.lastWindow ?? null,
      firstRows: h.firstRows ?? null,
      windows: h.windows,
      rowsSeen: h.rows,
      rowsStored: h.added,
      rowsPerHour: rate ? Math.round(rate) : null,
      indexEtaHours: etaHours ? Math.round(etaHours) : null,
      images: {
        docs: s.docs,
        pages: s.pages,
        bytes: s.bytes,
        pagesPerDoc: pagesPerDoc && +pagesPerDoc.toFixed(2),
        bytesPerPage: bytesPerPage && Math.round(bytesPerPage),
        bytesPerDoc: s.docs ? Math.round(s.bytes / s.docs) : null,
        primaryRowsIndexed: primaryRows,
        projectedBytesIndexedSoFar: pagesPerDoc && bytesPerPage ? Math.round(primaryRows * pagesPerDoc * bytesPerPage) : null,
        stopped: s.stopped ?? null,
        skipped: s.skipped ?? [],
        first: s.first ?? null,
        every: this.imageEvery(),
        ...(this.api.imageConfig ? { concurrency: this.api.imageConfig()?.concurrency ?? 1, config: this.api.imageConfig() } : {}),
        ...(this.api.imageOnly ? { only: this.imageBacklog(h) } : {}),
      },
    };
  }
}
