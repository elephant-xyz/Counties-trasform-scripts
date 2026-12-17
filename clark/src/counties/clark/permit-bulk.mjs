/**
 * Clark County, NV bulk permit capture (raw only; no transform, no publication).
 *
 * Three issuers, each from its own official system:
 *   - las-vegas        City of Las Vegas ArcGIS open-data layers (current + pre-2004)
 *   - henderson        Tyler EnerGov Civic Access, tenant HendersonNVProd (list + detail + contacts)
 *   - north-las-vegas  Tyler EnerGov on-prem SelfService, tenant EnerGovProd (list + detail;
 *                      contacts require a login, so none are requested per permit)
 *
 * Every task is idempotent: it writes its raw bodies (gzip, sha256 over the
 * uncompressed bytes) plus request provenance, then a checkpoint JSON. A task
 * whose checkpoint exists returns that checkpoint and makes no requests.
 *
 * Layout under <DATA_DIR>/artifacts/permits/clark/<jobId>/<jurisdiction>/:
 *   plan/<phase>.json                     immutable task plan
 *   raw/list/<taskId>.ndjson.gz           one line per HTTP exchange (request + raw body text)
 *   raw/detail/<taskId>.ndjson.gz         one line per permit (detail + contacts exchanges)
 *   checkpoints/<phase>/<taskId>.json     per-task completion summary (resume key)
 *   index/permits.ndjson                  list index (case id, number, APN as printed, dates)
 */
import { createHash } from "node:crypto";
import { mkdir, readFile, rename, stat, writeFile, readdir } from "node:fs/promises";
import path from "node:path";
import { gzipSync, gunzipSync } from "node:zlib";

export const COUNTY = "clark";
const USER_AGENT = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";

export const JURISDICTIONS = {
  "las-vegas": {
    vendor: "arcgis-feature-service",
    layers: [
      {
        key: "current",
        url: "https://services1.arcgis.com/F1v0ufATbBQScMtY/ArcGIS/rest/services/OpenData_Building_Permits_/FeatureServer/0",
        oidField: "ObjectId",
        pageSize: 1000,
      },
      {
        key: "before-2004",
        url: "https://services1.arcgis.com/F1v0ufATbBQScMtY/ArcGIS/rest/services/Building_Permits_Before_2004/FeatureServer/8",
        oidField: "OBJECTID",
        pageSize: 1000,
      },
    ],
  },
  henderson: {
    vendor: "tyler-civic-access",
    apiBase: "https://hendersonnv-energovweb.tylerhost.net/apps/selfservice",
    tenantName: "HendersonNVProd",
    contacts: true,
  },
  "clark-unincorporated": {
    vendor: "accela",
    agency: "CLARKCO",
    mode: "per-parcel APN search (open GIS parcels outside incorporated cities)",
    maxRequestsPerMinute: 6,
  },
  "north-las-vegas": {
    vendor: "tyler-civic-access",
    apiBase: "https://eg.cityofnorthlasvegas.com/EnerGov_Prod/SelfService",
    tenantName: "EnerGovProd",
    contacts: false,
    contactsBlockedReason: "contacts tab requires a portal login (HTTP 200, Success:false, StatusCode 412, 'You must be logged in')",
  },
};

// Tyler search caps at 10,000 results per query (page 11 x 1000 or 21 x 500 returns null).
const TYLER_RESULT_WINDOW = 10_000;
const TYLER_WINDOW_TARGET = 9_500;
const TYLER_LIST_PAGE = 1000;

export function jobDir(dataDir, jobId, jurisdiction) {
  return path.join(dataDir, "artifacts", "permits", COUNTY, jobId, jurisdiction);
}

const sha256 = (buf) => createHash("sha256").update(buf).digest("hex");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function exists(p) {
  try {
    await stat(p);
    return true;
  } catch {
    return false;
  }
}

async function atomicWrite(file, data) {
  await mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp-${process.pid}-${Date.now()}`;
  await writeFile(tmp, data);
  await rename(tmp, file);
}

export async function readJsonIf(file) {
  try {
    return JSON.parse(await readFile(file, "utf8"));
  } catch (error) {
    if (error.code === "ENOENT") return null;
    throw error;
  }
}

/** Shared counters for one task (retries, 429s, 5xx, network errors). */
function newStats() {
  return { requests: 0, retries: 0, http429: 0, http5xx: 0, throttled202: 0, networkErrors: 0, bytes: 0 };
}

/**
 * One HTTP exchange with bounded retries. Returns the provenance record
 * including the exact response body text. Throws after maxAttempts so the
 * Restate step retries (and eventually pauses) instead of recording a gap.
 */
export async function exchange({ method, url, headers = {}, body = null, stats, maxAttempts = 6, timeoutMs = 90_000 }) {
  let lastError;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const started = Date.now();
    stats.requests += 1;
    try {
      const response = await fetch(url, {
        method,
        headers: { "user-agent": USER_AGENT, accept: "application/json, text/plain, */*", ...headers },
        body: body === null ? undefined : body,
        signal: AbortSignal.timeout(timeoutMs),
      });
      const buf = Buffer.from(await response.arrayBuffer());
      stats.bytes += buf.length;
      // Henderson (tylerhost) throttles with HTTP 202 and an empty body.
      const empty202 = response.status === 202 && buf.length === 0;
      if (response.status === 429 || response.status >= 500 || empty202) {
        if (response.status === 429) stats.http429 += 1;
        else if (empty202) stats.throttled202 += 1;
        else stats.http5xx += 1;
        const retryAfter = Number(response.headers.get("retry-after"));
        const wait = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : Math.min(300_000, (empty202 || response.status === 429 ? 30_000 : 2_000) * 2 ** (attempt - 1));
        lastError = new Error(`HTTP ${response.status} from ${url}`);
        if (attempt < maxAttempts) {
          stats.retries += 1;
          await sleep(wait);
          continue;
        }
        throw lastError;
      }
      return {
        request: { method, url, headers: { ...headers }, body },
        response: {
          status: response.status,
          contentType: response.headers.get("content-type"),
          bytes: buf.length,
          sha256: sha256(buf),
          elapsedMs: Date.now() - started,
        },
        fetchedAt: new Date(started).toISOString(),
        bodyText: buf.toString("utf8"),
      };
    } catch (error) {
      if (String(error.message).startsWith("HTTP ")) throw error;
      stats.networkErrors += 1;
      lastError = error;
      if (attempt < maxAttempts) {
        stats.retries += 1;
        await sleep(Math.min(120_000, 2_000 * 2 ** (attempt - 1)));
        continue;
      }
    }
  }
  throw new Error(`exchange failed after ${maxAttempts} attempts: ${lastError?.message}`);
}

function parseJsonBody(ex, what) {
  try {
    return JSON.parse(ex.bodyText);
  } catch {
    throw new Error(`${what}: malformed JSON (HTTP ${ex.response.status}, ${ex.response.bytes} bytes)`);
  }
}

/* ------------------------------ ArcGIS (Las Vegas) ------------------------------ */

async function arcgisJson(url, stats) {
  const ex = await exchange({ method: "GET", url, stats });
  const json = parseJsonBody(ex, url);
  if (json.error) throw new Error(`ArcGIS error ${JSON.stringify(json.error).slice(0, 300)}`);
  return { ex, json };
}

export async function planLasVegas() {
  const conf = JURISDICTIONS["las-vegas"];
  const stats = newStats();
  const tasks = [];
  const layers = [];
  for (const layer of conf.layers) {
    const meta = (await arcgisJson(`${layer.url}?f=json`, stats)).json;
    const count = (await arcgisJson(`${layer.url}/query?where=1%3D1&returnCountOnly=true&f=json`, stats)).json.count;
    const statsParam = encodeURIComponent(
      JSON.stringify([
        { statisticType: "min", onStatisticField: layer.oidField, outStatisticFieldName: "mn" },
        { statisticType: "max", onStatisticField: layer.oidField, outStatisticFieldName: "mx" },
      ]),
    );
    const mm = (await arcgisJson(`${layer.url}/query?where=1%3D1&outStatistics=${statsParam}&f=json`, stats)).json.features[0].attributes;
    layers.push({ key: layer.key, url: layer.url, count, minOid: mm.mn, maxOid: mm.mx, dataLastEditDate: meta.editingInfo?.dataLastEditDate ?? null, name: meta.name });
    for (let lo = mm.mn; lo <= mm.mx; lo += layer.pageSize) {
      tasks.push({ id: `${layer.key}-${String(lo).padStart(9, "0")}`, layer: layer.key, lo, hi: Math.min(lo + layer.pageSize - 1, mm.mx) });
    }
  }
  return { jurisdiction: "las-vegas", phase: "list", layers, expected: layers.reduce((a, l) => a + l.count, 0), tasks, planStats: stats };
}

async function runLasVegasPage(task, plan) {
  const layer = JURISDICTIONS["las-vegas"].layers.find((l) => l.key === task.layer);
  const stats = newStats();
  const where = encodeURIComponent(`${layer.oidField} >= ${task.lo} AND ${layer.oidField} <= ${task.hi}`);
  const url = `${layer.url}/query?where=${where}&outFields=*&returnGeometry=true&orderByFields=${layer.oidField}&resultRecordCount=${layer.pageSize}&f=json`;
  const { ex, json } = await arcgisJson(url, stats);
  if (json.exceededTransferLimit) throw new Error(`ArcGIS page ${task.id} exceeded transfer limit`);
  const features = json.features ?? [];
  const lic = features.filter((f) => {
    const a = f.attributes ?? {};
    return task.layer === "current" ? /\d{4,}/.test(String(a.NSCB ?? "")) : Number(a.CONTLICNBR ?? 0) > 0;
  }).length;
  const apn = features.filter((f) => {
    const a = f.attributes ?? {};
    return String((task.layer === "current" ? a.PRCLID : a.PARCEL) ?? "").trim() !== "";
  }).length;
  // current: epoch ms (ISSDTTM); before-2004: integer yyyymmdd (ISSUE_DT, 0 = blank)
  const dates = features
    .map((f) => {
      if (task.layer === "current") return typeof f.attributes?.ISSDTTM === "number" ? f.attributes.ISSDTTM : null;
      const v = Number(f.attributes?.ISSUE_DT ?? 0);
      if (!(v > 18000000 && v < 21000000)) return null;
      const s = String(v);
      const t = Date.parse(`${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}T00:00:00Z`);
      return Number.isFinite(t) ? t : null;
    })
    .filter((d) => typeof d === "number");
  return {
    lines: [ex],
    summary: {
      rows: features.length,
      withLicense: lic,
      withApn: apn,
      minIssue: dates.length ? new Date(Math.min(...dates)).toISOString().slice(0, 10) : null,
      maxIssue: dates.length ? new Date(Math.max(...dates)).toISOString().slice(0, 10) : null,
      ...stats,
    },
  };
}

/* ------------------------------ Tyler EnerGov ------------------------------ */

let tylerTemplate = null;
async function loadTylerTemplate() {
  tylerTemplate ??= JSON.parse(
    await readFile(new URL("./tyler-search-template.json", import.meta.url), "utf8"),
  );
  return tylerTemplate;
}

function tylerHeaders(conf) {
  return {
    "content-type": "application/json;charset=utf-8",
    tenantId: "1",
    tenantName: conf.tenantName,
    "Tyler-TenantUrl": conf.tenantName,
    "Tyler-Tenant-Culture": "en-US",
  };
}

const iso = (d) => `${d}T00:00:00`;

async function tylerSearchBody({ from, to, pageNumber, pageSize, ascending = true }) {
  const t = structuredClone(await loadTylerTemplate());
  Object.assign(t, { Keyword: "", ExactMatch: true, SearchModule: 2, FilterModule: 2, PageNumber: pageNumber, PageSize: pageSize, SortBy: "PermitNumber.keyword", SortAscending: ascending });
  Object.assign(t.PermitCriteria, {
    ApplyDateFrom: from ? iso(from) : null,
    ApplyDateTo: to ? iso(to) : null,
    PageNumber: pageNumber,
    PageSize: pageSize,
    SortBy: "PermitNumber.keyword",
    SortAscending: ascending,
  });
  return JSON.stringify(t);
}

async function tylerSearch(conf, { from, to, pageNumber, pageSize, ascending = true }, stats) {
  const ex = await exchange({
    method: "POST",
    url: `${conf.apiBase}/api/energov/search/search`,
    headers: tylerHeaders(conf),
    body: await tylerSearchBody({ from, to, pageNumber, pageSize, ascending }),
    stats,
  });
  const json = parseJsonBody(ex, "tyler search");
  if (json.Success !== true || !json.Result) throw new Error(`tyler search failed: ${ex.bodyText.slice(0, 300)}`);
  return { ex, result: json.Result };
}

function addDays(d, n) {
  const x = new Date(`${d}T00:00:00Z`);
  x.setUTCDate(x.getUTCDate() + n);
  return x.toISOString().slice(0, 10);
}
function daysBetween(a, b) {
  return Math.round((new Date(`${b}T00:00:00Z`) - new Date(`${a}T00:00:00Z`)) / 86_400_000);
}

/**
 * Plan apply-date windows (inclusive on both ends, day granularity) so each
 * window holds fewer than the 10,000-result search window. Counts are taken
 * with PageSize 1 and binary splitting.
 */
export async function planTylerList(jurisdiction, { from = "1800-01-01", through }) {
  const conf = JURISDICTIONS[jurisdiction];
  const stats = newStats();
  const all = (await tylerSearch(conf, { from: null, to: null, pageNumber: 1, pageSize: 1 }, stats)).result.TotalFound;
  const applyAll = (await tylerSearch(conf, { from, to: through, pageNumber: 1, pageSize: 1 }, stats)).result.TotalFound;
  const windows = [];
  const queue = [];
  // Seed: one window before 1990, then yearly.
  queue.push([from, "1989-12-31"]);
  const lastYear = Number(through.slice(0, 4));
  for (let y = 1990; y <= lastYear; y += 1) queue.push([`${y}-01-01`, y === lastYear ? through : `${y}-12-31`]);
  while (queue.length) {
    const [a, b] = queue.shift();
    const count = (await tylerSearch(conf, { from: a, to: b, pageNumber: 1, pageSize: 1 }, stats)).result.TotalFound ?? 0;
    if (count >= TYLER_WINDOW_TARGET && a !== b) {
      const mid = addDays(a, Math.floor(daysBetween(a, b) / 2));
      queue.unshift([addDays(mid, 1), b]);
      queue.unshift([a, mid]);
      continue;
    }
    if (count > 2 * TYLER_RESULT_WINDOW - 500) throw new Error(`${jurisdiction}: single day ${a} holds ${count}; needs another split facet`);
    // A single day above the 10,000 window (migration placeholder dates) is read
    // from both ends of the PermitNumber sort and de-duplicated by CaseId.
    windows.push({ id: `${a}_${b}`, from: a, to: b, plannedCount: count, ...(count >= TYLER_WINDOW_TARGET ? { twoSided: true } : {}) });
  }
  windows.sort((x, y) => x.from.localeCompare(y.from));
  const planned = windows.reduce((s, w) => s + w.plannedCount, 0);
  return {
    jurisdiction,
    phase: "list",
    dateField: "ApplyDate",
    from,
    through,
    expectedAllPermits: all,
    expectedWithApplyDate: applyAll,
    plannedSum: planned,
    tasks: windows.filter((w) => w.plannedCount > 0),
    emptyWindows: windows.filter((w) => w.plannedCount === 0).length,
    planStats: stats,
  };
}

function permitIndexRow(jurisdiction, e) {
  return {
    jurisdiction,
    case_id: e.CaseId,
    permit_number: e.CaseNumber,
    case_type: e.CaseType,
    work_class: e.CaseWorkclass,
    status: e.CaseStatus,
    apply_date: e.ApplyDate,
    issue_date: e.IssueDate,
    final_date: e.FinalDate,
    apn_as_printed: e.MainParcel ?? null,
    address: e.AddressDisplay ?? null,
    module: e.ModuleName,
  };
}

async function runTylerWindow(jurisdiction, task) {
  const conf = JURISDICTIONS[jurisdiction];
  const stats = newStats();
  const lines = [];
  const rows = [];
  const first = await tylerSearch(conf, { from: task.from, to: task.to, pageNumber: 1, pageSize: TYLER_LIST_PAGE }, stats);
  lines.push(first.ex);
  const total = first.result.TotalFound ?? 0;
  const twoSided = total > TYLER_RESULT_WINDOW;
  if (twoSided && (task.from !== task.to || total > 2 * TYLER_RESULT_WINDOW)) {
    throw new Error(`window ${task.id} now holds ${total}; re-plan`);
  }
  const ascPages = Math.ceil(Math.min(total, TYLER_RESULT_WINDOW) / TYLER_LIST_PAGE);
  let results = first.result.EntityResults ?? [];
  rows.push(...results);
  for (let p = 2; p <= ascPages; p += 1) {
    const page = await tylerSearch(conf, { from: task.from, to: task.to, pageNumber: p, pageSize: TYLER_LIST_PAGE }, stats);
    lines.push(page.ex);
    results = page.result.EntityResults ?? [];
    rows.push(...results);
  }
  if (twoSided) {
    // Remaining tail from the descending sort, plus one page of overlap.
    const descPages = Math.min(10, Math.ceil((total - TYLER_RESULT_WINDOW) / TYLER_LIST_PAGE) + 1);
    for (let p = 1; p <= descPages; p += 1) {
      const page = await tylerSearch(conf, { from: task.from, to: task.to, pageNumber: p, pageSize: TYLER_LIST_PAGE, ascending: false }, stats);
      lines.push(page.ex);
      rows.push(...(page.result.EntityResults ?? []));
    }
  }
  const permits = rows.filter((e) => e.ModuleName === 2);
  const unique = new Map(permits.map((e) => [e.CaseId, e]));
  if (unique.size !== total || permits.length !== rows.length) {
    // Live data can shift between pages; surface it rather than hide it.
    stats.countMismatch = { reported: total, fetched: rows.length, unique: unique.size };
  }
  const issueDates = permits.map((e) => e.IssueDate).filter(Boolean).sort();
  return {
    lines,
    index: [...unique.values()].map((e) => permitIndexRow(jurisdiction, e)),
    summary: {
      reported: total,
      rows: unique.size,
      twoSided,
      nonPermitRows: rows.length - permits.length,
      withApn: [...unique.values()].filter((e) => String(e.MainParcel ?? "").trim()).length,
      minIssue: issueDates[0]?.slice(0, 10) ?? null,
      maxIssue: issueDates.at(-1)?.slice(0, 10) ?? null,
      ...stats,
    },
  };
}

const NVSCB_RE = /NVSCB\s*[:#]?\s*([0-9][0-9 ,;/&-]*)/i;

async function runTylerDetailChunk(jurisdiction, task) {
  const conf = JURISDICTIONS[jurisdiction];
  const stats = newStats();
  const lines = [];
  let withLicense = 0;
  let withContractorRole = 0;
  let detailFailures = 0;
  for (const item of task.items) {
    const exchanges = [];
    const detail = await exchange({
      method: "POST",
      url: `${conf.apiBase}/api/energov/permits/permitdetail`,
      headers: tylerHeaders(conf),
      body: JSON.stringify({ EntityId: item.case_id, ModuleId: 1 }),
      stats,
    });
    exchanges.push({ kind: "permitdetail", ...detail });
    const dj = parseJsonBody(detail, "permitdetail");
    if (dj.Success !== true) detailFailures += 1;
    const contacts = [];
    if (conf.contacts) {
      for (let page = 1; page <= 20; page += 1) {
        const cx = await exchange({
          method: "POST",
          url: `${conf.apiBase}/api/energov/entity/contacts/search/search`,
          headers: tylerHeaders(conf),
          body: JSON.stringify({ PageNumber: page, PageSize: 100, SortField: "", IsSortedInAscendingOrder: true, ModuleId: 1, EntityId: item.case_id }),
          stats,
        });
        exchanges.push({ kind: "contacts", page, ...cx });
        const cj = parseJsonBody(cx, "contacts");
        const list = Array.isArray(cj.Result) ? cj.Result : [];
        contacts.push(...list);
        if (list.length < 100) break;
      }
      const text = contacts.map((c) => `${c.FirstName ?? ""} ${c.LastName ?? ""} ${c.GlobalEntityName ?? ""}`).join(" | ");
      if (NVSCB_RE.test(text)) withLicense += 1;
      if (contacts.some((c) => /contractor|prime/i.test(String(c.ContactTypeName ?? "")))) withContractorRole += 1;
    }
    lines.push({
      jurisdiction,
      case_id: item.case_id,
      permit_number: item.permit_number,
      apn_as_printed: item.apn_as_printed ?? null,
      contactsCaptured: conf.contacts,
      contactsBlockedReason: conf.contacts ? null : conf.contactsBlockedReason,
      exchanges,
    });
  }
  return { lines, summary: { permits: task.items.length, withLicense, withContractorRole, detailFailures, ...stats } };
}

/* ------------------------- Accela CLARKCO (unincorporated) ------------------------- */

let clarkcoSession = null;
async function runClarkcoChunk(task) {
  const m = await import("./accela-clarkco.mjs");
  clarkcoSession ??= m.newSession();
  const stats = newStats();
  const lines = [];
  let permits = 0, capped = 0, withPermits = 0, exportErrors = 0;
  for (const apn of task.apns) {
    const r = await m.harvestParcel(clarkcoSession, apn, stats);
    lines.push({ jurisdiction: "clark-unincorporated", apn_as_searched: apn, ...r });
    permits += r.permits;
    if (r.capped) capped += 1;
    if (r.permits > 0) withPermits += 1;
    if (r.csvError) exportErrors += 1;
  }
  return { lines, summary: { parcels: task.apns.length, rows: permits, permits, withApn: permits, withPermits, capped, exportErrors, ...stats } };
}

export async function planClarkco({ dataDir, jobId, chunkSize = 20 }) {
  const base = jobDir(dataDir, jobId, "clark-unincorporated");
  const apns = (await readFile(path.join(base, "seed-parcels", "apns.txt"), "utf8")).split("\n").map((x) => x.trim()).filter(Boolean);
  const meta = await readJsonIf(path.join(base, "seed-parcels", "summary.json"));
  const tasks = [];
  for (let i = 0; i < apns.length; i += chunkSize) tasks.push({ id: `p${String(i / chunkSize).padStart(6, "0")}`, apns: apns.slice(i, i + chunkSize) });
  return { jurisdiction: "clark-unincorporated", phase: "list", mode: "per-parcel", parcels: apns.length, expected: null, seedParcels: meta, chunkSize, tasks };
}


/* Date-window mode: one all-types Building search per calendar month + the grid's Export CSV
 * (3 requests; the export is not limited by the 100-row grid cap). The CSV carries no APN or
 * address, so APN binding still needs per-parcel mode (phase list). Every exported row's Date
 * must fall inside the window; otherwise the export is treated as stale (it can return the
 * previous search's results) and retried once on a fresh session. */
const mdY = (d) => `${String(d.getUTCMonth() + 1).padStart(2, "0")}/${String(d.getUTCDate()).padStart(2, "0")}/${d.getUTCFullYear()}`;
export async function planClarkcoWindows({ fromYear = 1990, through } = {}) {
  through = through ? new Date(through) : new Date();
  const tasks = [];
  for (let d = new Date(Date.UTC(fromYear, 0, 1)); d <= through; d = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1))) {
    const end = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0));
    tasks.push({ id: `w${d.toISOString().slice(0, 7)}`, start: mdY(d), end: mdY(end) });
  }
  return { jurisdiction: "clark-unincorporated", phase: "windows", mode: "monthly date windows, Building module, all permit types", expected: null, tasks };
}
async function runClarkcoWindow(task) {
  const m = await import("./accela-clarkco.mjs");
  const stats = newStats();
  const lines = [];
  const lo = Date.parse(task.start), hi = Date.parse(task.end);
  let r, stale = 0;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    if (attempt > 0 || !clarkcoSession) clarkcoSession = m.newSession();
    r = await m.harvestWindow(clarkcoSession, { start: task.start, end: task.end }, stats);
    const dates = (r.csv ?? "").split("\n").slice(1).map((l) => l.match(/^"(\d\d\/\d\d\/\d{4})"/)?.[1]).filter(Boolean);
    stale = dates.filter((x) => { const t = Date.parse(x); return t < lo || t > hi; }).length;
    if (!stale) break;
  }
  if (stale) throw new Error(`export rows outside window ${task.start}-${task.end}: ${stale}`);
  lines.push({ jurisdiction: "clark-unincorporated", window: { start: task.start, end: task.end }, ...r });
  const permits = r.permits ?? 0;
  return { lines, summary: { windows: 1, rows: permits, permits, withApn: 0, capped: r.csv ? 0 : r.capped ? 1 : 0, exportErrors: r.csvError ? 1 : 0, csvRows: r.csvRows ?? null, ...stats } };
}


/* Address collection for window-mode permits (user decision 2026-11-28): grid pages carry the
 * address (10 rows/page, first 100 results only). Units are planned from the window CSVs:
 * a whole day when it has <=100 records, else one unit per (day, permit type). Administrative
 * record types are not property permits and get no address collection. Runs after the window
 * harvest, on the same 2 requests/min limiter. */
export const CLARKCO_ADMIN_TYPE_RE = /^(Add People to Application|Agency Selection( Change)?|Inspection Agency.*|Inspection Item Revision|Fabricator.*|ATS Renewable|Amusement Transportation Systems New)$/;
export async function planClarkcoAddresses({ dataDir, jobId, unitsPerTask = 10 }) {
  const m = await import("./accela-clarkco.mjs");
  const base = jobDir(dataDir, jobId, "clark-unincorporated");
  const rawDir = path.join(base, "raw", "windows");
  const byDay = new Map(); // day -> Map(type -> {all, nonAdmin})
  let rows = 0, admin = 0;
  for (const f of (await readdir(rawDir)).filter((x) => x.endsWith(".ndjson.gz")).sort()) {
    for (const line of gunzipSync(await readFile(path.join(rawDir, f))).toString("utf8").split("\n")) {
      if (!line) continue;
      const r = JSON.parse(line);
      const recs = r.csv ? m.parseCsv(r.csv).slice(1).filter((x) => x.length > 2 && x[0]) : (r.gridRows ?? []).map((g) => [g.cells[1], g.cells[2], g.cells[3]]);
      for (const [day, , type] of recs) {
        rows += 1;
        const isAdmin = CLARKCO_ADMIN_TYPE_RE.test(type ?? "");
        if (isAdmin) admin += 1;
        if (!byDay.has(day)) byDay.set(day, new Map());
        const t = byDay.get(day).get(type) ?? { n: 0, admin: isAdmin };
        t.n += 1; byDay.get(day).set(type, t);
      }
    }
  }
  const session = m.newSession();
  const TF = "ctl00$PlaceHolderMain$generalSearchForm$ddlGSPermitType";
  const opts = (await m.searchFormOptions(session, newStats()))[TF] ?? [];
  const valueOf = new Map(opts.map((o) => [o.label, o.value]));
  const units = []; let overCap = 0, unmappedType = 0;
  for (const [day, types] of [...byDay].sort((a, b) => Date.parse(b[0]) - Date.parse(a[0]))) { // newest first (user decision)
    const all = [...types.values()].reduce((a, t) => a + t.n, 0);
    const nonAdmin = [...types.values()].filter((t) => !t.admin).reduce((a, t) => a + t.n, 0);
    if (!nonAdmin) continue;
    if (all <= 100) { units.push({ start: day, end: day, permitTypeField: null, permitType: "", expected: all, pages: Math.ceil(all / 10) }); continue; }
    for (const [type, t] of types) {
      if (t.admin) continue;
      const v = valueOf.get(type);
      if (v == null) { unmappedType += t.n; continue; }
      if (t.n > 100) overCap += t.n - 100;
      units.push({ start: day, end: day, permitTypeField: TF, permitType: v, typeLabel: type, expected: t.n, pages: Math.ceil(Math.min(t.n, 100) / 10) });
    }
  }
  const tasks = [];
  for (let i = 0; i < units.length; i += unitsPerTask) tasks.push({ id: `a${String(i / unitsPerTask).padStart(6, "0")}`, units: units.slice(i, i + unitsPerTask) });
  const requestsPlanned = units.reduce((a, u) => a + u.pages, 0);
  const requestsByYear = {};
  for (const u of units) { const y = u.start.slice(-4); requestsByYear[y] = (requestsByYear[y] ?? 0) + u.pages; }
  const years = Object.keys(requestsByYear).sort().reverse();
  const cum = (n) => years.slice(0, n).reduce((a, y) => a + requestsByYear[y], 0);
  const etaLastYears = { last5: { years: years.slice(0, 5), requests: cum(5), hoursAt2PerMin: +(cum(5) / 120).toFixed(1) }, last10: { years: years.slice(0, 10), requests: cum(10), hoursAt2PerMin: +(cum(10) / 120).toFixed(1) } };
  return { jurisdiction: "clark-unincorporated", phase: "addresses", requestsByYear, etaLastYears, order: "date descending (newest first)", mode: "grid pages per day / (day, type) unit", windowRows: rows, adminRows: admin, units: units.length, requestsPlanned, rowsBeyondGridCap: overCap, rowsTypeNotInDropdown: unmappedType, etaHoursAt2PerMin: +(requestsPlanned / 120).toFixed(1), expected: null, tasks };
}
/* addresses-v2 (user decision 2026-11-30, paging test 11/20/2026 passed): the grid pages past
 * result 100 through the "..." link, so every remaining day is ONE whole-day unit with
 * pages = ceil(expected / 10), newest first. Days fully covered by completed `addresses`
 * checkpoints are not re-requested; a day is covered when every `addresses` unit planned for it
 * sits in a task that has a checkpoint. Units are packed into tasks of about `pagesPerTask`
 * pages (a unit is never split). Planning reads only local files (no portal requests). */
export async function planClarkcoAddressesV2({ dataDir, jobId, pagesPerTask = 20, priorPhase = "addresses" }) {
  const m = await import("./accela-clarkco.mjs");
  const base = jobDir(dataDir, jobId, "clark-unincorporated");
  const rawDir = path.join(base, "raw", "windows");
  const byDay = new Map(); // day -> { all, nonAdmin }
  let rows = 0, admin = 0;
  for (const f of (await readdir(rawDir)).filter((x) => x.endsWith(".ndjson.gz")).sort()) {
    for (const line of gunzipSync(await readFile(path.join(rawDir, f))).toString("utf8").split("\n")) {
      if (!line) continue;
      const r = JSON.parse(line);
      const recs = r.csv ? m.parseCsv(r.csv).slice(1).filter((x) => x.length > 2 && x[0]) : (r.gridRows ?? []).map((g) => [g.cells[1], g.cells[2], g.cells[3]]);
      for (const [day, , type] of recs) {
        rows += 1;
        const isAdmin = CLARKCO_ADMIN_TYPE_RE.test(type ?? "");
        if (isAdmin) admin += 1;
        const d = byDay.get(day) ?? { all: 0, nonAdmin: 0 };
        d.all += 1; if (!isAdmin) d.nonAdmin += 1;
        byDay.set(day, d);
      }
    }
  }
  // coverage by the prior phase
  const prior = await readJsonIf(path.join(base, "plan", `${priorPhase}.json`));
  const doneIds = new Set((await readdir(path.join(base, "checkpoints", priorPhase)).catch(() => [])).filter((f) => f.endsWith(".json")).map((f) => f.slice(0, -5)));
  const dayUnits = new Map(); // day -> { total, done }
  for (const t of prior?.tasks ?? []) {
    for (const u of t.units) {
      const d = dayUnits.get(u.start) ?? { total: 0, done: 0 };
      d.total += 1; if (doneIds.has(t.id)) d.done += 1;
      dayUnits.set(u.start, d);
    }
  }
  const coveredDays = [], partialDays = [];
  for (const [day, d] of dayUnits) { if (d.done === d.total) coveredDays.push(day); else if (d.done > 0) partialDays.push(day); }
  const covered = new Set(coveredDays);
  const units = [];
  let skippedRows = 0;
  for (const [day, d] of [...byDay].sort((a, b) => Date.parse(b[0]) - Date.parse(a[0]))) { // newest first
    if (!d.nonAdmin) continue;
    if (covered.has(day)) { skippedRows += d.all; continue; }
    units.push({ start: day, end: day, permitTypeField: null, permitType: "", expected: d.all, pages: Math.ceil(d.all / 10), beyondCap: true });
  }
  const tasks = [];
  let cur = [], curPages = 0;
  for (const u of units) {
    cur.push(u); curPages += u.pages;
    if (curPages >= pagesPerTask) { tasks.push({ id: `d${String(tasks.length).padStart(6, "0")}`, units: cur }); cur = []; curPages = 0; }
  }
  if (cur.length) tasks.push({ id: `d${String(tasks.length).padStart(6, "0")}`, units: cur });
  const requestsPlanned = units.reduce((a, u) => a + u.pages, 0);
  const requestsByYear = {};
  for (const u of units) { const y = u.start.slice(-4); requestsByYear[y] = (requestsByYear[y] ?? 0) + u.pages; }
  return {
    jurisdiction: "clark-unincorporated", phase: "addresses-v2", supersedes: priorPhase,
    order: "date descending (newest first)", mode: "whole-day grid units paged past result 100 via the '...' pager link",
    windowRows: rows, adminRows: admin, units: units.length, rowsPlanned: units.reduce((a, u) => a + u.expected, 0),
    priorPhase: { phase: priorPhase, tasksPlanned: prior?.tasks?.length ?? 0, tasksDone: doneIds.size, coveredDays: coveredDays.length, partialDaysReplanned: partialDays.length, rowsInCoveredDays: skippedRows },
    pagesPerTask, requestsPlanned, requestsByYear, etaHoursAt2PerMin: +(requestsPlanned / 120).toFixed(1), expected: null, tasks,
  };
}
async function runClarkcoAddressChunk(task) {
  const m = await import("./accela-clarkco.mjs");
  clarkcoSession ??= m.newSession();
  const stats = newStats();
  const lines = [];
  let rows = 0, withAddress = 0, pagerFailures = 0, incompleteUnits = 0;
  for (const u of task.units) {
    const r = await m.harvestGridUnit(clarkcoSession, u, stats);
    lines.push({ jurisdiction: "clark-unincorporated", ...r });
    rows += r.rows.length; withAddress += r.rows.filter((x) => x.address).length;
    if (r.pagerFailed) pagerFailures += 1;
    if (r.incomplete) incompleteUnits += 1;
  }
  return { lines, summary: { units: task.units.length, rows, permits: rows, withAddress, pagerFailures, ...(task.units.some((u) => u.beyondCap) ? { incompleteUnits } : {}), ...stats } };
}

/* ------------------------------ task driver ------------------------------ */

/** Run one task idempotently; returns the checkpoint. */
export async function runTask({ dataDir, jobId, jurisdiction, phase, task, plan }) {
  const base = jobDir(dataDir, jobId, jurisdiction);
  const checkpoint = path.join(base, "checkpoints", phase, `${task.id}.json`);
  const done = await readJsonIf(checkpoint);
  if (done) return { ...done, resumed: true };
  const started = Date.now();
  let out;
  if (jurisdiction === "las-vegas") out = await runLasVegasPage(task, plan);
  else if (jurisdiction === "clark-unincorporated" && phase === "windows") out = await runClarkcoWindow(task);
  else if (jurisdiction === "clark-unincorporated" && (phase === "addresses" || phase === "addresses-v2")) out = await runClarkcoAddressChunk(task);
  else if (jurisdiction === "clark-unincorporated") out = await runClarkcoChunk(task);
  else if (phase === "list") out = await runTylerWindow(jurisdiction, task);
  else out = await runTylerDetailChunk(jurisdiction, task);
  const ndjson = Buffer.from(out.lines.map((l) => JSON.stringify(l)).join("\n") + "\n");
  const rawFile = path.join(base, "raw", phase, `${task.id}.ndjson.gz`);
  await atomicWrite(rawFile, gzipSync(ndjson));
  let indexFile = null;
  if (out.index) {
    indexFile = path.join(base, "index", "windows", `${task.id}.ndjson`);
    await atomicWrite(indexFile, out.index.map((r) => JSON.stringify(r)).join("\n") + (out.index.length ? "\n" : ""));
  }
  const cp = {
    county: COUNTY,
    jobId,
    jurisdiction,
    phase,
    taskId: task.id,
    raw: path.relative(base, rawFile),
    rawSha256: sha256(ndjson),
    rawBytes: ndjson.length,
    index: indexFile ? path.relative(base, indexFile) : null,
    startedAt: new Date(started).toISOString(),
    completedAt: new Date().toISOString(),
    elapsedMs: Date.now() - started,
    ...out.summary,
  };
  await atomicWrite(checkpoint, JSON.stringify(cp, null, 1));
  return cp;
}

/**
 * Detail scope: building and trade permits only (discovery recommendation).
 * Right-of-way, barricade/traffic control, civil/grading, utility, extension,
 * operational fire and similar records stay list-only.
 */
export const LIST_ONLY_TYPE_RE = /barricade|traffic|right of way|\bROW\b|excavation|civil|grading|fire operational|fire activity|utility|permit extension|offsite|off-site|capital improvement|street construction|special event|encroachment|banner|parade|block party|haul|dust|stormwater|drainage study|plan review only|real property services/i;
export const LIST_ONLY_REASON = "list-only: non-building/trade record type (ROW, traffic, civil, grading, utility, operational fire, extension); detail not fetched";
export function isBuildingTrade(caseType) {
  return !LIST_ONLY_TYPE_RE.test(String(caseType ?? ""));
}

/** Case ids whose detail is already captured by a finished checkpoint of an earlier detail phase. */
async function capturedCaseIds(base, phases) {
  const done = new Set();
  for (const phase of phases) {
    const plan = await readJsonIf(path.join(base, "plan", `${phase}.json`));
    if (!plan) continue;
    const byId = new Map(plan.tasks.map((t) => [t.id, t]));
    let files = [];
    try {
      files = await readdir(path.join(base, "checkpoints", phase));
    } catch {}
    for (const f of files) {
      if (!f.endsWith(".json")) continue;
      const t = byId.get(f.slice(0, -5));
      for (const item of t?.items ?? []) done.add(item.case_id);
    }
  }
  return done;
}

/** Filtered detail plan: building/trade only, minus permits already captured. */
export async function planTylerDetailBuildingTrade({ dataDir, jobId, jurisdiction, chunkSize = 250, priorPhases = ["detail"] }) {
  const base = jobDir(dataDir, jobId, jurisdiction);
  const rows = (await readFile(path.join(base, "index", "permits.ndjson"), "utf8")).split("\n").filter(Boolean).map((l) => JSON.parse(l));
  const done = await capturedCaseIds(base, priorPhases);
  const listOnly = rows.filter((r) => !isBuildingTrade(r.case_type));
  const listOnlyTypes = {};
  for (const r of listOnly) listOnlyTypes[r.case_type] = (listOnlyTypes[r.case_type] ?? 0) + 1;
  const wanted = rows.filter((r) => isBuildingTrade(r.case_type) && !done.has(r.case_id));
  await atomicWrite(path.join(base, "index", "list-only.ndjson"), listOnly.map((r) => JSON.stringify({ case_id: r.case_id, permit_number: r.permit_number, case_type: r.case_type, reason: LIST_ONLY_REASON })).join("\n") + "\n");
  const tasks = [];
  for (let i = 0; i < wanted.length; i += chunkSize) {
    tasks.push({
      id: `b${String(i / chunkSize).padStart(5, "0")}`,
      items: wanted.slice(i, i + chunkSize).map((r) => ({ case_id: r.case_id, permit_number: r.permit_number, apn_as_printed: r.apn_as_printed })),
    });
  }
  return { jurisdiction, phase: "detail-bt", uniquePermits: rows.length, buildingTrade: rows.length - listOnly.length, listOnly: listOnly.length, listOnlyReason: LIST_ONLY_REASON, listOnlyTypes, alreadyCaptured: done.size, expected: wanted.length, chunkSize, tasks };
}

/** Build detail tasks (chunks of case ids) from the list-phase window indexes. */
export async function planTylerDetail({ dataDir, jobId, jurisdiction, chunkSize = 250 }) {
  const base = jobDir(dataDir, jobId, jurisdiction);
  const dir = path.join(base, "index", "windows");
  const files = (await readdir(dir)).filter((f) => f.endsWith(".ndjson")).sort();
  const seen = new Map();
  for (const f of files) {
    for (const line of (await readFile(path.join(dir, f), "utf8")).split("\n")) {
      if (!line) continue;
      const r = JSON.parse(line);
      if (!seen.has(r.case_id)) seen.set(r.case_id, r);
    }
  }
  const items = [...seen.values()].sort((a, b) => String(a.permit_number).localeCompare(String(b.permit_number)));
  await atomicWrite(path.join(base, "index", "permits.ndjson"), items.map((r) => JSON.stringify(r)).join("\n") + "\n");
  const tasks = [];
  for (let i = 0; i < items.length; i += chunkSize) {
    tasks.push({
      id: `c${String(i / chunkSize).padStart(5, "0")}`,
      items: items.slice(i, i + chunkSize).map((r) => ({ case_id: r.case_id, permit_number: r.permit_number, apn_as_printed: r.apn_as_printed })),
    });
  }
  return { jurisdiction, phase: "detail", uniquePermits: items.length, chunkSize, tasks };
}

/** Write the plan once (immutable); return the stored plan when it exists. */
export async function ensurePlan({ dataDir, jobId, jurisdiction, phase, through, chunkSize }) {
  const base = jobDir(dataDir, jobId, jurisdiction);
  const file = path.join(base, "plan", `${phase}.json`);
  const existing = await readJsonIf(file);
  if (existing) return { file, plan: existing };
  let plan;
  if (jurisdiction === "las-vegas") plan = await planLasVegas();
  else if (jurisdiction === "clark-unincorporated" && phase === "windows") plan = await planClarkcoWindows({ through });
  else if (jurisdiction === "clark-unincorporated" && phase === "addresses") plan = await planClarkcoAddresses({ dataDir, jobId });
  else if (jurisdiction === "clark-unincorporated" && phase === "addresses-v2") plan = await planClarkcoAddressesV2({ dataDir, jobId });
  else if (jurisdiction === "clark-unincorporated") plan = await planClarkco({ dataDir, jobId, chunkSize: 20 });
  else if (phase === "list") plan = await planTylerList(jurisdiction, { through });
  else if (phase === "detail-bt") plan = await planTylerDetailBuildingTrade({ dataDir, jobId, jurisdiction, chunkSize });
  else plan = await planTylerDetail({ dataDir, jobId, jurisdiction, chunkSize });
  plan.createdAt = new Date().toISOString();
  plan.county = COUNTY;
  plan.jobId = jobId;
  await atomicWrite(file, JSON.stringify(plan));
  return { file, plan };
}

/** Aggregate checkpoints for a phase (used by status and the workflow result). */
export async function summarize({ dataDir, jobId, jurisdiction, phase }) {
  const base = jobDir(dataDir, jobId, jurisdiction);
  const plan = await readJsonIf(path.join(base, "plan", `${phase}.json`));
  const dir = path.join(base, "checkpoints", phase);
  let files = [];
  try {
    files = (await readdir(dir)).filter((f) => f.endsWith(".json"));
  } catch {}
  const agg = { parcels: 0, withPermits: 0, capped: 0, exportErrors: 0, tasksPlanned: plan?.tasks.length ?? null, tasksDone: files.length, rows: 0, permits: 0, withLicense: 0, withContractorRole: 0, withApn: 0, requests: 0, retries: 0, http429: 0, throttled202: 0, http5xx: 0, networkErrors: 0, bytes: 0, detailFailures: 0, countMismatches: 0, minIssue: null, maxIssue: null, firstCompletedAt: null, lastCompletedAt: null };
  for (const f of files) {
    const c = JSON.parse(await readFile(path.join(dir, f), "utf8"));
    for (const k of ["parcels", "withPermits", "capped", "exportErrors", "rows", "permits", "withLicense", "withContractorRole", "withApn", "requests", "retries", "http429", "http5xx", "throttled202", "networkErrors", "bytes", "detailFailures"]) agg[k] += c[k] ?? 0;
    if (c.countMismatch) agg.countMismatches += 1;
    if (c.minIssue && (!agg.minIssue || c.minIssue < agg.minIssue)) agg.minIssue = c.minIssue;
    if (c.maxIssue && (!agg.maxIssue || c.maxIssue > agg.maxIssue)) agg.maxIssue = c.maxIssue;
    if (!agg.firstCompletedAt || c.startedAt < agg.firstCompletedAt) agg.firstCompletedAt = c.startedAt;
    if (!agg.lastCompletedAt || c.completedAt > agg.lastCompletedAt) agg.lastCompletedAt = c.completedAt;
  }
  return { jurisdiction, phase, expected: plan?.expected ?? plan?.expectedAllPermits ?? plan?.uniquePermits ?? null, ...agg };
}

export { gunzipSync };
