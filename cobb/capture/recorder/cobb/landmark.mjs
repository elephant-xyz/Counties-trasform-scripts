/**
 * Pioneer Landmark Web API used from inside the Cobb page (in-page fetch with
 * the page's own session). Endpoints are the ones the Landmark UI itself calls:
 *
 *   GET  /LandmarkWeb/search/index?section=searchCriteriaDocuments      search page (doc type list, record-count options)
 *   POST /LandmarkWeb/Search/DocumentTypeSearch                          run a doc-type + date search (server keeps results in session)
 *   POST /LandmarkWeb/Search/GetSearchResults                            DataTables JSON page of those results
 *   GET  /LandmarkWeb/Document/Index?Id=<id>                             document viewer (page count + the image URL it renders)
 *
 * Built from Landmark's public UI protocol while the Cobb app was down
 * (ASP.NET 500 since 11/26); every response is shape-checked and a mismatch
 * raises NeedsDev, which parks the harvester with the raw response saved in
 * discovery/ instead of guessing.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { classifyStatus, pageFetch, parseUsDate, usDate, nowIso, writeJsonAtomic } from "../wc-lib/core.mjs";
import { NeedsDev, SessionExpired, SiteFailure } from "../wc-lib/runner.mjs";
import { APP, DIR, ORIGIN, saveDiscovery } from "./common.mjs";

export { NeedsDev };

/** Landmark's ASP.NET "Session Has Expired" page (session idle/timeout, or the disclaimer not accepted in this session). */
export function isSessionExpired(text) {
  return /<title>\s*Session Has Expired\s*<\/title>|>\s*Session has Expired\s*</i.test(String(text ?? ""));
}
function checkSession(text, where) {
  if (isSessionExpired(text)) throw new SessionExpired(`${where}: Landmark session has expired`);
}

/** Images behind a login, a purchase, or a CAPTCHA: not free / not automatable. Never solved or bought. */
export class ImagesUnavailable extends Error {}

export function viewerGate(html, where) {
  const t = String(html ?? "");
  if (/data-sitekey=["'][^"']+["']|grecaptcha\.render|hcaptcha|challenges\.cloudflare|turnstile|not a robot|Invalid Captcha/i.test(t)) {
    throw new ImagesUnavailable(`${where}: CAPTCHA/challenge in the document viewer`);
  }
  if (/(must|please)\s+(log\s*on|log\s*in|sign\s*in)|purchase\s+(this|the)\s+(document|image)|subscri(be|ption)\s+(is\s+)?required|add(ed)?\s+to\s+(your\s+)?cart\s+to\s+view/i.test(t)) {
    throw new ImagesUnavailable(`${where}: images need a login or a purchase`);
  }
}

/**
 * Page-1 image URL the image section itself sets (Cobb 2026-12-02, DocumentImageCarouselImage2):
 *   CurrentDocumentImage.src = site + "/Document/GetDocumentImage/?documentId=7962647&index=0&pageNum=1&type=normal&time=...&rotate=0";
 * with site = "/LandmarkWeb". Also accepts a plain <img src="/LandmarkWeb/Document/GetDocumentImage/?...">.
 */
export function parseImageUrls(html) {
  const out = [];
  const seen = new Set();
  const re = /["']((?:\/LandmarkWeb)?\/Document\/GetDocumentImage\/?\?[^"']+)["']/gi;
  for (const m of String(html ?? "").matchAll(re)) {
    let u = m[1].replace(/&amp;/g, "&");
    if (!/^\/LandmarkWeb\//i.test(u)) u = `/LandmarkWeb${u}`;
    if (seen.has(u)) continue;
    seen.add(u);
    out.push(u);
  }
  return out;
}

/** Page count of the document: the viewer's own `var imageCount = N;` (its Go To Page range check). */
export function parseImageCount(html) {
  const m = /var\s+imageCount\s*=\s*(\d+)\s*;/.exec(String(html ?? ""));
  return m ? Number(m[1]) : null;
}

/* ------------------------------------------------------------ doc types */

// Georgia mortgage-related instruments (security deed state).
const GA_INCLUDE = [
  /SECURITY\s+DEED/i,
  /DEED\s+TO\s+SECURE\s+DEBT/i,
  /\bSEC\.?\s*DEED\b/i,
  /\bDSD\b/i,
  /ASSIGN/i,
  /CANCEL/i,
  /SATISF/i,
  /MODIF/i,
  /SUBORD/i,
  /FORECLOS/i,
  /DEED\s+UNDER\s+POWER/i,
  /TRANSFER\s+(OF|AND)\s+(SECURITY|ASSIGN)/i,
];
const GA_EXCLUDE = [
  /\bUCC/i,
  /FINANCING\s+STATEMENT/i,
  /TRADE\s*NAME/i,
  /\bFI\.?\s*FA\b/i,
  /LIS\s+PENDENS/i,
  /ASSIGNMENT\s+OF\s+(LEASE|RENT)S?\s*$/i,
  // Cobb Landmark list (2026-12-02): lien / judgment / filing cancellations that are not mortgage instruments
  /TAX\s+LIEN/i,
  /HOSPITAL/i,
  /\bG\.?E\.?D\b/i,
  /(ATTORNEY|BROKERS?|MATERIAL|HOMEOWNERS?|HOME\s+OWNERS)\s+(LIEN|LN)/i,
  /^LIEN\b/i,
  /ABSTRACT\s+JUDG/i,
  /BUSINESS\s+AFFIDAVIT/i,
  /NOTICE\s+OF\s+COMMENCEMENT/i,
  /PERSONAL\s+PROPERTY/i,
  /LANDLORD/i,
];
const GA_PRIMARY = [/SECURITY\s+DEED/i, /DEED\s+TO\s+SECURE\s+DEBT/i, /\bSEC\.?\s*DEED\b/i, /\bDSD\b/i];

export function selectTypes(list) {
  const selected = list.filter((t) => GA_INCLUDE.some((re) => re.test(t.name)) && !GA_EXCLUDE.some((re) => re.test(t.name)));
  const primary = selected.filter((t) => isPrimary(t.name) && !/ASSIGN|CANCEL|SATISF|MODIF|SUBORD|TRANSFER/i.test(t.name));
  return { selected, primary };
}
export function isPrimary(name) {
  const n = String(name).replace(/_/g, " ");
  return GA_PRIMARY.some((re) => re.test(n)) && !/ASSIGN|CANCEL|SATISF|MODIF|SUBORD|TRANSFER|\bQCD\b|QUIT\s*CLAIM/i.test(n);
}

/**
 * Imaged type (2026-12-02): SECURITY DEED only, newest recording first with no lower date limit (the
 * 100 GB disk floor stops images). The other 11 selected types (assignments, cancellations,
 * foreclosure deeds, QCD attachments, subordinations) are indexed only. Generic RELEASE is not a
 * mortgage type here and is not selected at all.
 */
export function isImageType(name) {
  return /^SECURITY DEED$/i.test(String(name ?? "").replace(/_/g, " ").replace(/\s+/g, " ").trim());
}

/**
 * recorder/cobb/image-config.json, re-read every image turn (no restart needed):
 *   concurrency    page images fetched side by side (ONE paced slot carries `concurrency`
 *                  parallel in-page GetDocumentImage fetches in the same tab and session)
 *   indexPerImage  index requests between image turns (4, unchanged: index pace stays as it was)
 *   docsPerTurn    documents per image turn (1)
 * On trouble at concurrency > 1 (403/429/5xx/timeout/network error) the harvester rewrites
 * concurrency one step lower (lastStepDown); a session/challenge/login/purchase answer sets it to 1.
 */
export const IMAGE_CONFIG = path.join(DIR, "image-config.json");
export const IMAGE_DEFAULTS = { concurrency: 1, indexPerImage: 4, docsPerTurn: 1 };
export function readImageConfig(file = IMAGE_CONFIG) {
  try {
    return { ...IMAGE_DEFAULTS, ...JSON.parse(readFileSync(file, "utf8")) };
  } catch {
    return { ...IMAGE_DEFAULTS };
  }
}
export function pageConcurrency(cfg) {
  return Math.max(1, Math.min(8, Math.floor(Number(cfg?.concurrency) || 1)));
}

/** A page-image fetch failure that is the site's (status / timeout / network), kept per document. */
export class ImageSiteError extends Error {
  constructor(kind, stage, detail) {
    super(`${stage} ${kind} ${detail ?? ""}`.trim());
    this.kind = kind;
    this.stage = stage;
    this.detail = detail;
  }
}

/** Pull doc types and record-count options out of the search page HTML. */
export function parseSearchPage(html) {
  const types = [];
  const seen = new Set();
  // Cobb Landmark 1.5 (seen 2026-12-02): the Document Type modal lists
  //   <input type="checkbox" class="selectDocument-DocumentType" id="dt-DocumentType-3" value="3" />
  //   <input type="hidden" id="h-DocumentType-3" value="ABSTJDG" /> ABSTRACT JUDGEMENT<br />
  // (the page's other selects are categories / "last N days" / record counts, not doc types).
  const lmRe = /<input[^>]*class="selectDocument-DocumentType"[^>]*value="([^"]+)"[^>]*>\s*<input[^>]*type="hidden"[^>]*value="([^"]*)"[^>]*>\s*([^<]{2,120})/gi;
  for (const m of html.matchAll(lmRe)) {
    const name = strip(m[3]);
    if (!name || seen.has(m[1])) continue;
    seen.add(m[1]);
    types.push({ id: m[1], name, code: m[2], via: "landmark-modal" });
  }
  if (types.length) {
    const rcLm = /<select[^>]*id="numberOfRecords-DocumentType"[^>]*>([\s\S]*?)<\/select>/i.exec(html);
    const counts = rcLm ? [...rcLm[1].matchAll(/<option[^>]*value=['"](\d+)['"]/gi)].map((o) => Number(o[1])) : [];
    return { types, recordCounts: counts };
  }
  // <option value="123">SECURITY DEED</option> inside a doc-type select
  const selRe = /<select[^>]*(?:id|name)="([^"]*doc[^"]*type[^"]*)"[^>]*>([\s\S]*?)<\/select>/gi;
  for (const m of html.matchAll(selRe)) {
    if (/record|count|number/i.test(m[1])) continue;
    for (const o of m[2].matchAll(/<option[^>]*value="([^"]*)"[^>]*>([\s\S]*?)<\/option>/gi)) {
      const name = strip(o[2]);
      if (!o[1] || !name || seen.has(o[1])) continue;
      seen.add(o[1]);
      types.push({ id: o[1], name, via: `select#${m[1]}` });
    }
  }
  // checkbox lists: <input type="checkbox" value="123" ...> <label>SECURITY DEED</label> / <td>
  const cbRe = /<input[^>]*type="checkbox"[^>]*value="([^"]+)"[^>]*>\s*(?:<\/td>\s*<td[^>]*>|<label[^>]*>)?\s*([^<]{2,80})/gi;
  for (const m of html.matchAll(cbRe)) {
    const name = strip(m[2]);
    if (!name || seen.has(m[1])) continue;
    seen.add(m[1]);
    types.push({ id: m[1], name, via: "checkbox" });
  }
  const counts = [];
  const rc = /<select[^>]*(?:id|name)="([^"]*record[^"]*count[^"]*|[^"]*numberOfRecords[^"]*)"[^>]*>([\s\S]*?)<\/select>/i.exec(html);
  if (rc) for (const o of rc[2].matchAll(/<option[^>]*value="(\d+)"/gi)) counts.push(Number(o[1]));
  return { types, recordCounts: counts };
}

export function strip(s) {
  return String(s ?? "")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, " ")
    .trim();
}

/* -------------------------------------------------------------- results */

/**
 * One DataTables row -> index row. Cells are HTML; the row id carries the
 * Landmark document id. Column meaning comes from `columns` (header texts
 * captured from the results grid) when known, else from value patterns.
 */
export function parseResultRow(raw, columns = []) {
  const cells = {};
  for (const [k, v] of Object.entries(raw)) if (/^\d+$/.test(k)) cells[k] = strip(v);
  const rowId = raw.DT_RowId ?? raw.id ?? null;
  const idFromRow = /(\d{3,})/.exec(String(rowId ?? ""))?.[1] ?? null;
  const idFromCell = Object.values(raw)
    .map((v) => /(?:documentId|Document\/Index\?Id|id=|data-documentid=")["=]?\s*(\d{3,})/i.exec(String(v))?.[1])
    .find(Boolean);
  const docId = idFromCell ?? idFromRow;
  // DT_RowId "doc_<id>_<row>": the UI posts that row number to /Document/Index with the id
  const rowNum = /_(\d+)$/.exec(String(rowId ?? ""))?.[1] ?? null;
  const named = {};
  columns.forEach((c, i) => {
    if (c && cells[i] != null) named[c] = cells[i];
  });
  const pick = (re) => Object.entries(named).find(([k]) => re.test(k))?.[1] ?? null;
  const values = Object.values(cells);
  const recordedRaw = pick(/record(ed)?\s*date|rec\.?\s*date|date/i) ?? values.find((v) => /\d{1,2}\/\d{1,2}\/\d{4}/.test(v)) ?? null;
  const out = {
    key: docId ? `doc:${docId}` : null,
    docId,
    rowNum,
    type: pick(/doc(ument)?\s*type|type/i),
    recorded: parseUsDate(recordedRaw),
    recordedRaw,
    grantor: pick(/grantor|party\s*1|from/i),
    grantee: pick(/grantee|party\s*2|to\b/i),
    book: pick(/^book$|book\s*#?$/i),
    page: pick(/^page$|page\s*#?$/i),
    instrument: pick(/instrument|clerk\s*file|doc(ument)?\s*(number|#)|cfn/i),
    legal: pick(/legal/i),
    cells,
    raw,
  };
  // Cobb Landmark 1.5 (2026-12-02): DataTables rows are positional and carry 2 hidden cells (3, 4) the <th>
  // headers do not, so the header names cannot be zipped. Positions checked on the first live result rows.
  if (!columns.length && /^hidden_\d+/.test(String(raw["24"] ?? ""))) {
    const c = (i) => {
      const v = String(raw[String(i)] ?? "").replace(/^(nobreak_|hidden_|legalfield_|unclickable_)/i, "");
      const t = v.split(/<div class=['"]nameSeperator['"]><\/div>/i).map((x) => strip(x)).filter(Boolean).join("; ");
      return t || null;
    };
    Object.assign(out, {
      grantor: c(5),
      grantee: c(6),
      recordedRaw: c(7),
      recorded: parseUsDate(c(7)),
      type: c(8),
      bookType: c(9),
      book: c(10),
      page: c(11),
      instrument: c(12),
      crossRefs: c(13),
      legal: c(15),
      fieldsVia: "cobb-landmark-positional-2026-12-02",
    });
  }
  if (!out.key) out.key = out.instrument ? `inst:${out.instrument}` : out.book && out.page ? `bp:${out.book}/${out.page}` : null;
  return out;
}

/* ----------------------------------------------------------------- api */

export function makeApi({ imageConfigFile = IMAGE_CONFIG } = {}) {
  const api = {
    // ISO on purpose: phases.oldest() only honours an ISO minDate (anything else fell back to 1700-01-01,
    // and Landmark's SQL backend answers DocumentTypeSearch with HTTP 500 for dates before 1753: 2026-12-02 14:36Z).
    minDate: "1800-01-01",
    imageEvery: 4,
    selectTypes,
    isPrimary,
    meta: null,

    async loadSearchPage(ctx) {
      await ctx.pacer.wait();
      const r = await pageFetch(ctx.page, `${APP}/search/index?theme=.blue&section=searchCriteriaDocuments&quickSearchSelection=`);
      ctx.assertOk(r.status, r.error, "search_page");
      checkSession(r.text, "search_page");
      saveDiscovery("10-search-page.html", r.text ?? "");
      const parsed = parseSearchPage(r.text ?? "");
      const columns = [...(r.text ?? "").matchAll(/<th[^>]*>([\s\S]*?)<\/th>/gi)].map((m) => strip(m[1]));
      api.meta = { ...parsed, columns, at: nowIso() };
      saveDiscovery("11-search-meta.json", api.meta);
      return api.meta;
    },

    async listDocTypes(ctx) {
      const m = api.meta ?? (await api.loadSearchPage(ctx));
      if (!m.types.length) throw new NeedsDev("no doc types parsed from search page (see discovery/10-search-page.html)");
      ctx.st.landmark = { recordCounts: m.recordCounts, columns: m.columns };
      return m.types.map(({ id, name }) => ({ id, name }));
    },

    recordCount(ctx) {
      const opts = ctx.st.landmark?.recordCounts ?? [];
      return opts.length ? Math.max(...opts) : 5000;
    },

    async search(ctx, { from, to, types, countOnly = false }) {
      const fromUs = /^\d{4}-/.test(from) ? usDate(from) : from;
      const toUs = usDate(to);
      const recordCount = api.recordCount(ctx);
      const form = {
        doctype: types.map((t) => t.id).join(","),
        beginDate: fromUs,
        endDate: toUs,
        recordCount: String(recordCount),
        exclude: "false",
        ReturnIndexGroups: "false",
        townName: "",
        mobileHomesOnly: "false",
      };
      const body = new URLSearchParams(form).toString();
      await ctx.pacer.wait();
      const s = await pageFetch(ctx.page, `${APP}/Search/DocumentTypeSearch`, {
        method: "POST",
        body,
        headers: { "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8", "X-Requested-With": "XMLHttpRequest" },
      });
      ctx.assertOk(s.status, s.error, "DocumentTypeSearch");
      checkSession(s.text, "DocumentTypeSearch");
      if (/disclaimer/i.test(s.text ?? "") && (s.text ?? "").length < 3000) throw new SessionExpired("search answered with disclaimer");
      if (!ctx.st.landmark?.searchSaved) {
        saveDiscovery("12-documenttypesearch-response.html", s.text ?? "");
        ctx.st.landmark = { ...(ctx.st.landmark ?? {}), searchSaved: true };
      }
      const length = countOnly ? 1 : Math.min(recordCount, 500);
      const page = async (n) => {
        const dt = new URLSearchParams({ draw: String(n), start: String((n - 1) * length), length: String(length), "search[value]": "", "search[regex]": "false" });
        await ctx.pacer.wait();
        const r = await pageFetch(ctx.page, `${APP}/Search/GetSearchResults`, {
          method: "POST",
          body: dt.toString(),
          headers: { "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8", "X-Requested-With": "XMLHttpRequest" },
        });
        ctx.assertOk(r.status, r.error, "GetSearchResults");
        checkSession(r.text, "GetSearchResults");
        let j;
        try {
          j = JSON.parse(r.text);
        } catch {
          saveDiscovery("13-getsearchresults-nonjson.html", r.text ?? "");
          throw new NeedsDev("GetSearchResults not JSON");
        }
        const data = j.data ?? j.aaData;
        const total = j.recordsTotal ?? j.iTotalRecords;
        if (!Array.isArray(data) || total == null) {
          saveDiscovery("13-getsearchresults-shape.json", j);
          throw new NeedsDev("GetSearchResults unexpected shape");
        }
        if (!ctx.st.landmark?.resultsSaved) {
          saveDiscovery("14-getsearchresults-sample.json", { ...j, data: data.slice(0, 5) });
          ctx.st.landmark = { ...(ctx.st.landmark ?? {}), resultsSaved: true };
        }
        return { total: Number(total), rows: data.map((d) => parseResultRow(d, ctx.st.landmark?.columns ?? [])) };
      };
      const first = await page(1);
      return {
        count: first.total,
        capped: first.total >= recordCount,
        siteCap: recordCount,
        rows: countOnly ? [] : first.rows,
        pages: countOnly ? 1 : Math.max(1, Math.ceil(Math.min(first.total, recordCount) / length)),
        request: { endpoint: "POST /LandmarkWeb/Search/DocumentTypeSearch + /Search/GetSearchResults", form, length },
        fetchPage: async (n) => (await page(n)).rows,
      };
    },

    /**
     * Use the image URLs the document viewer itself renders; never construct unseen ones.
     * The UI does: POST /Document/Index {id, row, time, navigationType} (detail section), then
     * GET /Document/DocumentImageCarouselImage2?documentId= (image section). A login / purchase
     * wall or any CAPTCHA -> ImagesUnavailable (images stop, the index keeps going).
     */
    async fetchImages(ctx, row) {
      try {
        return await fetchDocument(ctx, row, { conc: 1 });
      } catch (e) {
        if (e instanceof ImageSiteError) throw new SiteFailure(e.kind, e.message);
        throw e;
      }
    },

    imageOnly: isImageType,
    imageConfig: () => readImageConfig(imageConfigFile),
    imageConfigFile,

    /**
     * One image turn: each document's viewer + image section are one paced slot each, then its
     * pages go `concurrency` at a time, each group ONE paced slot (Pacer.burst) of parallel in-page
     * fetches in the same tab and session. A site failure (status / timeout / network) is returned
     * per document so onImageTrouble can step concurrency down; a session expiry, CAPTCHA, login or
     * purchase wall or an unknown shape is thrown as before (harvest-steps stops images on those).
     */
    async fetchImagesBatch(ctx, rows) {
      const conc = pageConcurrency(readImageConfig(imageConfigFile));
      const out = [];
      for (const row of rows) {
        try {
          out.push({ row, got: await fetchDocument(ctx, row, { conc }) });
        } catch (e) {
          if (!(e instanceof ImageSiteError)) throw e;
          out.push({ row, fail: { stage: e.stage, kind: e.kind, detail: e.detail } });
        }
      }
      return out;
    },

    /** Ramp safety: step page concurrency down one on the first site error at concurrency > 1. */
    async onImageTrouble(ctx, { fails }) {
      const kinds = [...new Set(fails.map((f) => f.fail.kind))];
      if (!kinds.some((k) => /^http_|^timeout$|^error$/.test(k))) return;
      const cfg = readImageConfig(imageConfigFile);
      const conc = pageConcurrency(cfg);
      if (conc <= 1) return;
      const stepDown = { at: nowIso(), from: conc, to: conc - 1, kinds, stages: [...new Set(fails.map((f) => f.fail.stage))] };
      writeJsonAtomic(imageConfigFile, { ...cfg, concurrency: conc - 1, lastStepDown: stepDown });
      ctx.log("ramp_stop", stepDown);
      await ctx.notify?.(`Cobb images: ${kinds.join(", ")} at page concurrency ${conc}; stepped down to ${conc - 1}`);
    },
  };
  return api;
}

/** Raise an ImageSiteError for a non-ok status / timeout / network error (kept per document). */
function siteCheck(r, stage) {
  const kind = classifyStatus(r.status, r.error);
  if (kind !== "ok") throw new ImageSiteError(kind, stage, `status=${r.status} ${r.error ?? ""}`.trim());
}

/**
 * One document: POST Document/Index (page count), GET DocumentImageCarouselImage2 (page-1 URL),
 * then pages 1..N with only pageNum changed (as the viewer's own Go To Page does), `conc` per slot.
 * Every request is logged as img_req (stage, conc, status, ms, bytes) for the ramp measurements.
 */
export async function fetchDocument(ctx, row, { conc = 1 } = {}) {
  if (!row.docId) throw new NeedsDev(`row ${row.key} has no Landmark document id`);
  const ms = {};
  const timed = async (stage, url, opts, extra = {}) => {
    const t0 = Date.now();
    const r = await pageFetch(ctx.page, url, opts);
    const dt = Date.now() - t0;
    ms[stage] = (ms[stage] ?? 0) + dt;
    ctx.log("img_req", { stage, conc, key: row.key, ...extra, s: r.status, ms: dt, ...(r.bytes != null ? { bytes: r.bytes } : {}), ...(r.error ? { err: String(r.error).slice(0, 120) } : {}) });
    return r;
  };
  await ctx.pacer.wait();
  const form = new URLSearchParams({ id: row.docId, row: String(row.rowNum ?? 1), time: new Date().toString(), navigationType: "" }).toString();
  const v = await timed("viewer", `${APP}/Document/Index`, {
    method: "POST",
    body: form,
    headers: { "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8", "X-Requested-With": "XMLHttpRequest" },
  });
  siteCheck(v, "viewer");
  checkSession(v.text, "Document/Index");
  const html = v.text ?? "";
  if (!ctx.st.landmark?.viewerSaved) {
    saveDiscovery("20-document-viewer.html", html);
    ctx.st.landmark = { ...(ctx.st.landmark ?? {}), viewerSaved: true };
  }
  viewerGate(html, "Document/Index");
  await ctx.pacer.wait();
  const c = await timed("carousel", `${APP}/Document/DocumentImageCarouselImage2?documentId=${encodeURIComponent(row.docId)}&time=${encodeURIComponent(new Date().toString())}`, {
    headers: { "X-Requested-With": "XMLHttpRequest" },
  });
  siteCheck(c, "carousel");
  checkSession(c.text, "DocumentImageCarouselImage2");
  const car = c.text ?? "";
  if (!ctx.st.landmark?.carouselSaved) {
    saveDiscovery("21-image-carousel.html", car);
    ctx.st.landmark = { ...(ctx.st.landmark ?? {}), carouselSaved: true };
  }
  viewerGate(car, "DocumentImageCarouselImage2");
  const urls = parseImageUrls(car);
  const pages = parseImageCount(html);
  if (!urls.length || !pages) throw new NeedsDev(`document viewer: image URL (${urls.length}) or imageCount (${pages}) not found (see discovery/20-document-viewer.html, 21-image-carousel.html)`);
  if (!/[?&]pageNum=1(&|$)/i.test(urls[0])) throw new NeedsDev("viewer image URL has no pageNum=1 parameter");
  const pageUrl = (p) => new URL(urls[0].replace(/([?&]pageNum=)1(?=&|$)/i, `$1${p}`), ORIGIN).toString();
  const files = new Array(pages);
  for (let first = 1; first <= pages; first += conc) {
    const group = [];
    for (let p = first; p < first + conc && p <= pages; p++) group.push(p);
    await ctx.pacer.wait();
    const got = await Promise.all(group.map((p) => timed("page", pageUrl(p), { binary: true }, { p, of: pages }).then((r) => ({ p, r }))));
    ctx.pacer.burst?.(group.length);
    for (const { p, r } of got) {
      siteCheck(r, "page");
      const buf = Buffer.from(r.b64 ?? "", "base64");
      if (/text\/html/i.test(r.ct ?? "") || !buf.length) {
        const t = buf.toString("utf8");
        saveDiscovery("22-image-html-answer.html", t);
        viewerGate(t, "document image");
        checkSession(t, "document image");
        throw new NeedsDev(`document image answered ${r.ct} (${buf.length} bytes), not an image (${pageUrl(p).slice(0, 120)})`);
      }
      const ext = /png/i.test(r.ct) ? "png" : /jpe?g/i.test(r.ct) ? "jpg" : /tiff?/i.test(r.ct) ? "tif" : /pdf/i.test(r.ct) ? "pdf" : /gif/i.test(r.ct) ? "gif" : "bin";
      files[p - 1] = { name: `p${String(p).padStart(4, "0")}.${ext}`, url: pageUrl(p), ct: r.ct, buf, at: nowIso() };
    }
  }
  let watermark = null;
  if (/Unofficial Copy/i.test(car)) watermark = "viewer overlays an HTML 'Unofficial Copy' layer";
  else if (/watermark|unofficial|not\s+an?\s+official/i.test(`${html} ${car}`)) watermark = "viewer mentions watermark/unofficial";
  return { files, pages: files.length, viewer: `POST ${APP}/Document/Index id=${row.docId}`, watermark, ms, conc };
}
