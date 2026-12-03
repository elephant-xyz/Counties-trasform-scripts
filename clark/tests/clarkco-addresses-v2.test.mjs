// CLARKCO addresses-v2: grid paging past result 100 ("..." pager link) and the whole-day re-plan.
// Offline only: a synthetic in-process ACA grid stands in for the portal (no network), and the
// optional real-pager check reads saved responses from CLARKCO_PAGETEST_DIR when present.
import { existsSync, readFileSync } from "node:fs";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { gzipSync } from "node:zlib";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

process.env.CLARKCO_MIN_INTERVAL_MS = "0"; // module limiter reads this at import
let aca;
let bulk;
beforeAll(async () => {
  aca = await import("../src/counties/clark/accela-clarkco.mjs");
  bulk = await import("../src/counties/clark/permit-bulk.mjs");
});
afterEach(() => vi.unstubAllGlobals());

const T = "ctl00$PlaceHolderMain$dgvPermitList$gdvPermitList$ctl13$";
const ent = (s) => s.replace(/'/g, "&#39;");
const link = (target, text, title = "") => `<a ${title ? `title="${title}" ` : ""}href="javascript:__doPostBack(${ent(`'${T}${target}',''`)})">${text}</a>`;

/** Synthetic ACA results page: 10 rows per page, results loaded in blocks of 100 ("100+" until the last block). */
function page({ n, total, loaded, rows }) {
  const from = (n - 1) * 10 + 1, to = Math.min(n * 10, total);
  const shownTotal = loaded >= total ? `${total}` : `${loaded}+`;
  const blockStart = Math.floor((n - 1) / 10) * 10 + 1, blockEnd = Math.min(blockStart + 9, Math.ceil(Math.min(loaded, total) / 10));
  const tds = [`<td class="aca_pagination_td aca_pagination_PrevNext">${n > 1 ? link("ctl01", "&lt; Prev") : "<span>&lt; Prev</span>"}</td>`];
  if (blockStart > 1) tds.push(`<td class="aca_pagination_td">${link("ctl02", "...", "Click here to show more pages.")}</td>`);
  for (let p = blockStart; p <= blockEnd; p += 1) tds.push(`<td class="aca_pagination_td">${p === n ? `<span class="SelectedPageButton font11px">${p}</span>` : link(`p${p}`, String(p))}</td>`);
  const moreLeft = total > blockEnd * 10;
  if (moreLeft && blockEnd === blockStart + 9) tds.push(`<td class="aca_pagination_td">${link("ctl12", "...", "Click here to show more pages.")} </td>`);
  tds.push(`<td class="aca_pagination_td aca_pagination_PrevNext">${to < total ? `<a class="aca_simple_text font11px" href="javascript:__doPostBack(${ent(`'${T}ctl14',''`)})">Next &gt;</a>` : "<span>Next &gt;</span>"}</td>`);
  const trs = rows.slice(from - 1, to).map((r, i) => `<tr class="ACA_TabRow_${i % 2 ? "Even" : "Odd"}"><td></td><td>11/20/2026</td><td><a href="/CLARKCO/Cap/CapDetail.aspx?capID3=${r.id}">${r.num}</a></td><td>Residential Simple Plumbing</td><td></td><td></td><td>Permit Issued</td><td></td><td></td><td>${r.addr}</td></tr>`).join("");
  return `<html><form><input type="hidden" name="__VIEWSTATE" value="vs${n}" /><input type="hidden" name="${"ctl00$PlaceHolderMain$generalSearchForm$"}txtGSStartDate" value="" />
<div id="ctl00_PlaceHolderMain_dgvPermitList_updatePanel"><span>Showing ${from}-${to} of ${shownTotal}</span><table>${trs}
<tr class="ACA_Table_Pages"><td><table class="aca_pagination" align="Center" role="presentation" border="0"><tr>${tds.join("")}</tr></table></td></tr></table></div>
<div id="ctl00_PlaceHolderMain_after"></div></form></html>`;
}

/** Stateful fake portal: GET form, POST search -> page 1, "Next" -> n+1 (within loaded), "..." -> loads the next 100. */
function fakePortal(total, { mutate } = {}) {
  const rows = Array.from({ length: total }, (_, i) => ({ id: `X${i}`, num: `BD26-${String(10000 + i)}`, addr: `${100 + i} TEST ST LAS VEGAS, NV 89100` }));
  const st = { n: 1, loaded: Math.min(total, 100), requests: [] };
  const fetchImpl = async (url, init = {}) => {
    const body = new URLSearchParams(init.body ?? "");
    const target = body.get("__EVENTTARGET") ?? "";
    st.requests.push(init.method ?? "GET");
    if ((init.method ?? "GET") === "GET") return new Response(page({ n: 1, total: 0, loaded: 0, rows: [] }), { status: 200 });
    if (target.endsWith("btnNewSearch")) { st.n = 1; st.loaded = Math.min(total, 100); }
    else if (target === `${T}ctl14`) { if (st.n * 10 >= st.loaded) return new Response("", { status: 500 }); st.n += 1; }
    else if (target === `${T}ctl12`) { st.loaded = Math.min(total, st.loaded + 100); st.n += 1; }
    else return new Response("unexpected target", { status: 400 });
    let html = page({ n: st.n, total, loaded: st.loaded, rows });
    if (mutate) html = mutate(st.n, html, rows) ?? html;
    return new Response(html, { status: 200 });
  };
  return { st, fetchImpl, rows };
}
const stats = () => ({ requests: 0, retries: 0, http429: 0, http5xx: 0, networkErrors: 0 });

describe("grid pager parsing", () => {
  const dir = process.env.CLARKCO_PAGETEST_DIR ?? "fixtures/clarkco-pagetest";
  it.skipIf(!existsSync(path.join(dir, "r4.html")))("reads the saved 11/20/2026 responses (page 1, page 10, page 11 after '...')", () => {
    const r = (f) => readFileSync(path.join(dir, f), "utf8");
    expect(aca.parseShowing(r("r2.html"))).toEqual({ from: 1, to: 10, total: 100, more: true });
    const p10 = aca.pagerTargets(r("r3.html"));
    expect(p10.selected).toBe(10);
    expect(p10.more).toMatch(/\$ctl12$/);
    expect(aca.parseShowing(r("r3.html"))).toEqual({ from: 91, to: 100, total: 100, more: true });
    const p11 = aca.pagerTargets(r("r4.html"));
    expect(p11).toMatchObject({ selected: 11, more: null });
    expect(p11.next).toMatch(/\$ctl10$/);
    expect(aca.parseShowing(r("r4.html"))).toEqual({ from: 101, to: 110, total: 158, more: false });
    expect(aca.parseGrid(r("r4.html")).rows).toHaveLength(10);
  });
  it("picks the forward '...' only after the selected page", () => {
    const rows = Array.from({ length: 300 }, (_, i) => ({ id: i, num: `N${i}`, addr: "x" }));
    expect(aca.pagerTargets(page({ n: 10, total: 300, loaded: 100, rows })).more).toBe(`${T}ctl12`);
    expect(aca.pagerTargets(page({ n: 11, total: 158, loaded: 158, rows })).more).toBeNull(); // only the backward "..."
    expect(aca.pagerTargets(page({ n: 11, total: 300, loaded: 200, rows })).more).toBe(`${T}ctl12`); // forward, not ctl02
    expect(aca.pagerTargets(page({ n: 20, total: 300, loaded: 200, rows })).more).toBe(`${T}ctl12`);
  });
});

describe("harvestGridUnit beyondCap", () => {
  it("collects all 158 rows of a capped day with addresses, using '...' at page 10", async () => {
    const fp = fakePortal(158);
    vi.stubGlobal("fetch", fp.fetchImpl);
    const s = stats();
    const r = await aca.harvestGridUnit(aca.newSession(), { start: "11/20/2026", end: "11/20/2026", pages: 16, beyondCap: true }, s);
    expect(r.pagerFailed).toBe(false);
    expect(r.incomplete).toBe(false);
    expect(r.total).toBe("158");
    expect(r.rows.map((x) => x.permitNumber)).toEqual(fp.rows.map((x) => x.num));
    expect(r.rows.every((x) => x.address)).toBe(true);
    expect(r.receipts.filter((x) => x.request.form?.via === "more").map((x) => x.request.form.page)).toEqual([11]);
    expect(s.requests).toBe(1 + 16); // form GET + search + 15 page postbacks
  });
  it("crosses several blocks (350 rows, '...' at pages 10, 20, 30)", async () => {
    const fp = fakePortal(350);
    vi.stubGlobal("fetch", fp.fetchImpl);
    const r = await aca.harvestGridUnit(aca.newSession(), { start: "d", end: "d", pages: 35, beyondCap: true }, stats());
    expect(r.pagerFailed).toBe(false);
    expect(new Set(r.rows.map((x) => x.permitNumber)).size).toBe(350);
    expect(r.receipts.filter((x) => x.request.form?.via === "more").map((x) => x.request.form.page)).toEqual([11, 21, 31]);
  });
  it("flags and stops when '...' returns the same page again", async () => {
    const fp = fakePortal(158, { mutate: (n, html, rows) => (n === 11 ? page({ n: 10, total: 158, loaded: 100, rows }) : null) });
    vi.stubGlobal("fetch", fp.fetchImpl);
    const r = await aca.harvestGridUnit(aca.newSession(), { start: "d", end: "d", pages: 16, beyondCap: true }, stats());
    expect(r.pagerFailed).toMatch(/page 11/);
    expect(r.rows).toHaveLength(100);
    expect(r.incomplete).toBe(true);
  });
  it("flags a repeated permit even when the range advances", async () => {
    const fp = fakePortal(158, { mutate: (n, html, rows) => (n === 12 ? html.replace(rows[115].num, rows[5].num) : null) });
    vi.stubGlobal("fetch", fp.fetchImpl);
    const r = await aca.harvestGridUnit(aca.newSession(), { start: "d", end: "d", pages: 16, beyondCap: true }, stats());
    expect(r.pagerFailed).toMatch(/page 12: repeated permit BD26-10005/);
    expect(r.rows).toHaveLength(110);
  });
  it("flags a range gap", async () => {
    const fp = fakePortal(158, { mutate: (n, html) => (n === 13 ? html.replace("Showing 121-130", "Showing 131-140") : null) });
    vi.stubGlobal("fetch", fp.fetchImpl);
    const r = await aca.harvestGridUnit(aca.newSession(), { start: "d", end: "d", pages: 16, beyondCap: true }, stats());
    expect(r.pagerFailed).toMatch(/page 13: range 131-140 after 111-120/);
  });
  it("stops at the page budget and says so", async () => {
    const fp = fakePortal(158);
    vi.stubGlobal("fetch", fp.fetchImpl);
    const r = await aca.harvestGridUnit(aca.newSession(), { start: "d", end: "d", pages: 5, beyondCap: true }, stats());
    expect(r.pagerFailed).toMatch(/page budget 10 exhausted/);
    expect(r.rows).toHaveLength(100);
  });
  it("leaves the old path unchanged: no beyondCap stops at page 10 without '...'", async () => {
    const fp = fakePortal(158);
    vi.stubGlobal("fetch", fp.fetchImpl);
    const r = await aca.harvestGridUnit(aca.newSession(), { start: "d", end: "d", pages: 10 }, stats());
    expect(r.rows).toHaveLength(100);
    expect(r.pagerFailed).toBe(false);
    expect(r.incomplete).toBeUndefined();
    expect(fp.st.requests.length).toBe(1 + 10);
  });
});

describe("planClarkcoAddressesV2", () => {
  let dir;
  afterEach(async () => { if (dir) await rm(dir, { recursive: true, force: true }); });
  it("plans whole-day units newest first, skips covered days, replans partial days", async () => {
    dir = await mkdtemp(path.join(tmpdir(), "clarkco-v2-"));
    const base = path.join(dir, "artifacts/permits/clark/job/clark-unincorporated");
    for (const d of ["raw/windows", "plan", "checkpoints/addresses"]) await mkdir(path.join(base, d), { recursive: true });
    const csvRows = [];
    const add = (day, n, type = "Residential Simple Plumbing") => { for (let i = 0; i < n; i += 1) csvRows.push(`"${day}","P-${day}-${type}-${i}","${type}","","","Issued",`); };
    add("11/03/2026", 5); add("11/02/2026", 150); add("11/02/2026", 2, "Agency Selection"); add("11/01/2026", 120); add("10/31/2026", 40); add("10/30/2026", 3, "Agency Selection");
    const csv = `"Date","Permit Number","Permit Type","Description","Project Name","Status","Short Notes",\n${csvRows.join("\n")}\n`;
    await writeFile(path.join(base, "raw/windows/w2026-11.ndjson.gz"), gzipSync(JSON.stringify({ csv }) + "\n"));
    // old plan: 11/03 whole day (task a0, done); 11/01 split in two type units across a0 (done) and a1 (not done)
    const old = { tasks: [
      { id: "a000000", units: [{ start: "11/03/2026", expected: 5, pages: 1 }, { start: "11/01/2026", expected: 60, pages: 6, permitType: "x" }] },
      { id: "a000001", units: [{ start: "11/01/2026", expected: 60, pages: 6, permitType: "y" }, { start: "11/02/2026", expected: 100, pages: 10, permitType: "z" }] },
    ] };
    await writeFile(path.join(base, "plan/addresses.json"), JSON.stringify(old));
    await writeFile(path.join(base, "checkpoints/addresses/a000000.json"), "{}");
    const p = await bulk.planClarkcoAddressesV2({ dataDir: dir, jobId: "job", pagesPerTask: 20 });
    const units = p.tasks.flatMap((t) => t.units);
    expect(units.map((u) => [u.start, u.expected, u.pages, u.beyondCap])).toEqual([
      ["11/02/2026", 152, 16, true],
      ["11/01/2026", 120, 12, true],
      ["10/31/2026", 40, 4, true],
    ]); // 11/03 covered (skipped), 10/30 admin-only (skipped), 11/01 partial (replanned whole)
    expect(p.tasks.map((t) => [t.id, t.units.length])).toEqual([["d000000", 2], ["d000001", 1]]);
    expect(p.priorPhase).toMatchObject({ tasksDone: 1, coveredDays: 1, partialDaysReplanned: 1, rowsInCoveredDays: 5 });
    expect(p.requestsPlanned).toBe(32);
  });
});

describe("transform address rows (addresses, then addresses-v2; first wins)", () => {
  let rows_;
  beforeAll(async () => { rows_ = await import("../src/counties/clark/clarkco-address-rows.mjs"); });
  const grid = (num, addr, status = "Issued") => ({ permitNumber: num, source: "grid", address: addr, cells: ["", "11/20/2026", num, "Type", "Desc", "Proj", status, "", "", addr] });
  it("reads phases in order and keeps the first address per permit", () => {
    expect(rows_.ADDRESS_PHASES).toEqual(["addresses", "addresses-v2"]);
    const want = new Set(["A", "B", "C"]);
    const rows = new Map([["A", { num: "A", date: "11/20/2026", src: "raw/windows/w" }]]);
    expect(rows_.applyAddressRow(rows, want, grid("A", "1 OLD ST LAS VEGAS, NV 89100"), "raw/addresses/a1")).toBe(true);
    expect(rows_.applyAddressRow(rows, want, grid("A", "2 NEW ST LAS VEGAS, NV 89100", "Final"), "raw/addresses-v2/d1")).toBe(false);
    expect(rows_.applyAddressRow(rows, want, grid("B", "3 V2 ST LAS VEGAS, NV 89100"), "raw/addresses-v2/d1")).toBe(true);
    expect(rows_.applyAddressRow(rows, want, grid("B", "4 LATER ST LAS VEGAS, NV 89100"), "raw/addresses-v2/d2")).toBe(false);
    expect(rows_.applyAddressRow(rows, want, { permitNumber: "C", source: "detail", workLocation: "5 DETAIL ST" }, "raw/addresses-v2/d3")).toBe(true);
    expect(rows_.applyAddressRow(rows, want, grid("Z", "9 X ST LAS VEGAS, NV 89100"), "raw/addresses/a1")).toBe(false);
    expect(rows.get("A")).toMatchObject({ address: "1 OLD ST LAS VEGAS, NV 89100", addrSrc: "raw/addresses/a1", status: "Issued", src: "raw/windows/w" });
    expect(rows.get("B")).toMatchObject({ address: "3 V2 ST LAS VEGAS, NV 89100", addrSrc: "raw/addresses-v2/d1" });
    expect(rows.get("C")).toMatchObject({ address: "5 DETAIL ST", addrSrc: "raw/addresses-v2/d3" });
    expect(rows.has("Z")).toBe(false);
  });
});
