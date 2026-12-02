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
import { pageFetch, parseUsDate, usDate, nowIso } from "../wc-lib/core.mjs";
import { NeedsDev, SessionExpired } from "../wc-lib/runner.mjs";
import { APP, saveDiscovery } from "./common.mjs";

export { NeedsDev };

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
const GA_EXCLUDE = [/\bUCC\b/i, /FINANCING\s+STATEMENT/i, /TRADE\s*NAME/i, /\bFI\.?\s*FA\b/i, /LIS\s+PENDENS/i, /ASSIGNMENT\s+OF\s+(LEASE|RENT)S?\s*$/i];
const GA_PRIMARY = [/SECURITY\s+DEED/i, /DEED\s+TO\s+SECURE\s+DEBT/i, /\bSEC\.?\s*DEED\b/i, /\bDSD\b/i];

export function selectTypes(list) {
  const selected = list.filter((t) => GA_INCLUDE.some((re) => re.test(t.name)) && !GA_EXCLUDE.some((re) => re.test(t.name)));
  const primary = selected.filter((t) => isPrimary(t.name) && !/ASSIGN|CANCEL|SATISF|MODIF|SUBORD|TRANSFER/i.test(t.name));
  return { selected, primary };
}
export function isPrimary(name) {
  const n = String(name).replace(/_/g, " ");
  return GA_PRIMARY.some((re) => re.test(n)) && !/ASSIGN|CANCEL|SATISF|MODIF|SUBORD|TRANSFER/i.test(n);
}

/** Pull doc types and record-count options out of the search page HTML. */
export function parseSearchPage(html) {
  const types = [];
  const seen = new Set();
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
  if (!out.key) out.key = out.instrument ? `inst:${out.instrument}` : out.book && out.page ? `bp:${out.book}/${out.page}` : null;
  return out;
}

/* ----------------------------------------------------------------- api */

export function makeApi() {
  const api = {
    minDate: "01/01/1800",
    imageEvery: 4,
    selectTypes,
    isPrimary,
    meta: null,

    async loadSearchPage(ctx) {
      await ctx.pacer.wait();
      const r = await pageFetch(ctx.page, `${APP}/search/index?theme=.blue&section=searchCriteriaDocuments&quickSearchSelection=`);
      ctx.assertOk(r.status, r.error, "search_page");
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

    /** Use the image URLs the document viewer itself renders; never construct unseen ones. */
    async fetchImages(ctx, row) {
      if (!row.docId) throw new NeedsDev(`row ${row.key} has no Landmark document id`);
      await ctx.pacer.wait();
      const v = await pageFetch(ctx.page, `${APP}/Document/Index?Id=${encodeURIComponent(row.docId)}`);
      ctx.assertOk(v.status, v.error, "Document/Index");
      const html = v.text ?? "";
      if (!ctx.st.landmark?.viewerSaved) {
        saveDiscovery("20-document-viewer.html", html);
        ctx.st.landmark = { ...(ctx.st.landmark ?? {}), viewerSaved: true };
      }
      const pages = Number(/(?:totalPages|pageCount|numberOfPages)["']?\s*[:=]\s*["']?(\d+)/i.exec(html)?.[1] ?? /of\s+(\d+)\s*<\/?/i.exec(html)?.[1] ?? 0);
      const tpl = /["'](\/?LandmarkWeb\/Document\/GetDocumentImage[^"']*)["']/i.exec(html)?.[1] ?? /["'](\/LandmarkWeb\/Document\/[^"']*Image[^"']*)["']/i.exec(html)?.[1];
      if (!tpl || !pages) throw new NeedsDev("document viewer: image URL or page count not found (see discovery/20-document-viewer.html)");
      const files = [];
      for (let p = 1; p <= pages; p++) {
        const url = new URL(tpl.startsWith("/") ? tpl : `/${tpl}`, APP).toString().replace(/pageNum=\d+/i, `pageNum=${p}`);
        if (p > 1 && !/pageNum=/i.test(tpl)) throw new NeedsDev("viewer image URL has no page parameter");
        await ctx.pacer.wait();
        const r = await pageFetch(ctx.page, url, { binary: true });
        ctx.assertOk(r.status, r.error, "document image");
        const buf = Buffer.from(r.b64, "base64");
        const ext = /png/i.test(r.ct) ? "png" : /jpe?g/i.test(r.ct) ? "jpg" : /tiff?/i.test(r.ct) ? "tif" : /pdf/i.test(r.ct) ? "pdf" : "bin";
        files.push({ name: `p${String(p).padStart(4, "0")}.${ext}`, url, ct: r.ct, buf, at: nowIso() });
      }
      return { files, pages, viewer: `${APP}/Document/Index?Id=${row.docId}`, watermark: null };
    },
  };
  return api;
}
