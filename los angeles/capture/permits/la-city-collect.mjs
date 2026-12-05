#!/usr/bin/env node
/**
 * Permit list collectors for LA County cities with open public search.
 *   node la-city-collect.mjs <city> --out <dir> [--sample] [--detail]
 * cities: norwalk lynwood claremont malibu rancho-palos-verdes temple-city
 *         long-beach beverly-hills torrance west-hollywood
 * One request at a time through the kit's polite client (2.1 s gap). Stops for
 * good on 401/403, a login redirect, or a CAPTCHA/challenge page (exit 3).
 * Writes <out>/<city>/{list,detail}/<step>.ndjson (only permit number, type,
 * status, dates, address, parcel, description); a finished step is skipped on
 * rerun. --sample stops after about 100 records (<out>/<city>/sample.ndjson).
 */
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import os from "node:os";
const LA = `${os.homedir()}/oracle-jobs/ca-los-angeles/runtime/data/artifacts/permits`;
const { createBulkClient, politeFetch, BulkSourceStop } = await import(`${LA}/los-angeles-kit0217/kit-0218.1-pr492/src/permits/bulk/polite-fetch.mjs`);
const PARCELS = `${LA}/los-angeles-kit0217/parcel-index.csv`;
const argv = process.argv.slice(2), city = argv[0];
const opt = (n) => { const i = argv.indexOf(n); return i < 0 ? null : argv[i + 1]; };
const SAMPLE = argv.includes("--sample"), DETAIL = argv.includes("--detail"), LIMIT = 100;
const OUT = `${opt("--out") ?? `${LA}/los-angeles-survey`}/${city}`;
const client = createBulkClient({ minimumDelayMs: 2100, timeoutMs: 180_000 });
const form = (o) => ({ method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(o).toString() });
const json = (o) => ({ method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(o) });
const stats = { requests: 0, ms: 0, records: 0 };
async function get(url, options, retries = SAMPLE ? 1 : 4) {
  const t = Date.now();
  try { return await politeFetch(client, url, options, { maxAttempts: retries }); }
  finally { stats.requests += 1; stats.ms += Date.now() - t; }
}
class Done extends Error {}
const ENT = { amp: "&", nbsp: " ", quot: '"', "#39": "'", lt: "<", gt: ">", "#160": " " };
const clean = (s) => String(s ?? "").replace(/<!--.*?-->|<[^>]+>/gs, " ").replace(/&([a-z]+|#\d+);?/gi, (m, e) => ENT[e.toLowerCase()] ?? m).replace(/\s+/g, " ").trim() || null;
const cells = (tr) => [...tr.matchAll(/<td\b[^>]*>(.*?)<\/td>/gis)].map((m) => clean(m[1]));
const iso = (v) => { const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(v ?? ""); return m ? `${m[3]}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}` : null; };
const pick = (r) => Object.fromEntries(Object.entries({ id: r.id, permitNumber: r.no, permitType: r.type, status: r.status, applied: r.applied, issued: r.issued, finaled: r.finaled, expires: r.expires, listDate: r.date, address: r.address, zip: r.zip, parcel: r.parcel, description: r.desc, point: r.point, sourceUrl: r.url }).filter(([, v]) => v != null && v !== ""));
/** one resumable step = one output file */
async function step(kind, name, make) {
  const safe = String(name).replace(/[^\w.-]+/g, "_");
  if (SAMPLE) {
    const rows = (await make()).map(pick).slice(0, LIMIT - stats.records);
    mkdirSync(OUT, { recursive: true });
    if (rows.length) appendFileSync(`${OUT}/sample.ndjson`, rows.map((r) => JSON.stringify(r)).join("\n") + "\n");
    stats.records += rows.length;
    if (stats.records >= LIMIT || stats.requests >= 45) throw new Done();
    return;
  }
  const dir = `${OUT}/${kind}`, f = `${dir}/${safe}.ndjson`;
  if (existsSync(`${dir}/${safe}.split`)) return "split";
  if (existsSync(f)) return;
  mkdirSync(dir, { recursive: true });
  const made = await make();
  if (made === "split") { writeFileSync(`${dir}/${safe}.split`, ""); return "split"; }
  const rows = made.map(pick);
  writeFileSync(`${f}.part`, rows.map((r) => JSON.stringify(r) + "\n").join(""));
  renameSync(`${f}.part`, f);
  stats.records += rows.length;
  console.log(new Date().toISOString(), kind, name, rows.length);
}
function parcels(scope) {
  let rows = readFileSync(PARCELS, "utf8").split(/\r?\n/).filter((l) => l.endsWith(`,${scope}`)).map((l) => { const p = l.split(","); return { ain: p[0], address: p.slice(1, -2).join(",").replace(/"/g, ""), zip: p.at(-2) }; });
  if (SAMPLE) { const k = Math.floor(rows.length / 40); rows = rows.filter((_, i) => i % k === 3); }
  return rows;
}
function* listed() { // rows already collected, for the detail pass
  const seen = new Set();
  for (const f of readdirSync(`${OUT}/list`).filter((x) => x.endsWith(".ndjson")).sort()) for (const l of readFileSync(`${OUT}/list/${f}`, "utf8").split("\n")) { if (!l) continue; const r = JSON.parse(l); if (!seen.has(r.id)) { seen.add(r.id); yield r; } }
}
const chunk = function* (it, n) { let b = []; for (const x of it) { b.push(x); if (b.length === n) { yield b; b = []; } } if (b.length) yield b; };

// ---- EdgeSoft property portals -------------------------------------------------
const edgeRows = (html, base) => [...html.matchAll(/<tr\b[^>]*>((?:(?!<\/tr>).)*?actId=(\d+).*?)<\/tr>/gis)].map((m) => { const c = cells(m[1]).filter(Boolean); return { id: m[2], no: c[0], type: c[1], status: c[2], date: iso(c[3]), address: c[4], url: `${base}/jsp/frameContent.jsp?actId=${m[2]}` }; }).filter((r) => r.no);
const EDGE_LABELS = new Set(["permit #", "permit type", "permit status", "sub type", "description", "applied date", "issue date", "completed", "address", "inspections", "people information"]);
const edgeField = (html, label) => { const t = html.replace(/<!--.*?-->/gs, "").split(/<\/?(?:td|th|div|tr|table)\b[^>]*>/i).map(clean).filter(Boolean); const v = t[t.findIndex((x) => x.toLowerCase() === label.toLowerCase()) + 1]; return !v || v === "NA" || EDGE_LABELS.has(v.toLowerCase()) ? null : v; };
async function edgeDetail(base, r) {
  const h = (await get(`${base}/jsp/frameContent.jsp?actId=${r.id}`)).text();
  const d = { id: r.id, no: edgeField(h, "Permit #"), type: edgeField(h, "Permit Type"), status: edgeField(h, "Permit Status"), applied: iso(edgeField(h, "Applied Date")), issued: iso(edgeField(h, "Issue Date")), finaled: iso(edgeField(h, "Completed")), address: edgeField(h, "Address"), parcel: r.parcel, desc: edgeField(h, "Description"), url: `${base}/jsp/frameContent.jsp?actId=${r.id}` };
  if (d.no !== (r.permitNumber ?? r.no)) throw new Error(`detail ${r.id} shows ${d.no}, expected ${r.permitNumber ?? r.no}`);
  return d;
}
async function edgeDetails(base) { let i = 0; for (const b of chunk(listed(), 200)) await step("detail", `d${String(i++).padStart(5, "0")}`, async () => { const o = []; for (const r of b) o.push(await edgeDetail(base, r)); return o; }); }

const CITY = {
  // Search matches any part of a permit number, with no result cap seen (14,025 rows
  // in one answer). Numbers are BSyynnnnn (2022 on) and yymmnnnn (2002 to 2022).
  async norwalk() {
    const B = "https://norwalk.edgesoftinc.com/norwalk-pi";
    if (DETAIL) return edgeDetails(B);
    const q = SAMPLE ? ["BS26019"] : ["BS22", "BS23", "BS24", "BS25", "BS26", "BS27"];
    if (!SAMPLE) for (let y = 2; y <= 22; y += 1) for (let m = 1; m <= 12; m += 1) q.push(`${String(y).padStart(2, "0")}${String(m).padStart(2, "0")}`);
    // When some record's whole number equals the search text, the portal opens that record instead of
    // listing every match, so search the ten longer numbers instead.
    const go = async (s) => {
      const split = await step("list", s, async () => {
        const all = edgeRows((await get(`${B}/jsp/frameLeftSearch.jsp?searchfield=${s}`)).text(), B);
        if (all.length <= 1 && all.some((r) => r.no === s) && s.length < 8) return "split";
        return all.filter((r) => r.no.startsWith(s) && /^(BS\d{7}|\d{8})$/.test(r.no));
      });
      if (split === "split") for (let d = 0; d < 10; d += 1) await go(s + d);
    };
    for (const s of q) await go(s);
  },
  // Search by the 10-digit AIN returns that parcel's permits.
  async lynwood() {
    const B = "https://lynwood.edgesoftinc.com/lynwood-pi";
    if (DETAIL) return edgeDetails(B);
    for (const p of parcels("lynwood")) await step("list", p.ain, async () => {
      const rows = edgeRows((await get(`${B}/jsp/frameLeftSearchResult.jsp?searchfield=${p.ain}`)).text(), B).map((r) => ({ ...r, parcel: p.ain }));
      if (SAMPLE && rows[0]) rows[0] = { ...rows[0], ...(await edgeDetail(B, rows[0])) };
      return rows;
    });
  },
  // Search by street-name start; the server answers 500 when a list is too long, so split.
  async claremont() {
    const B = "https://www3.ci.claremont.ca.us/bldg_permits";
    const detail = async (no) => { const h = (await get(`${B}/Main.asp?PermitNo=${encodeURIComponent(no)}`)).text(); const t = clean(h.replace(/<\/td>/gi, "\u0001")); const f = (l) => t.split(`${l}:`)[1]?.split("\u0001").map((x) => x.trim()).find(Boolean); const day = (l, next) => iso(/\d{1,2}\/\d{1,2}\/\d{4}/.exec(t.slice(t.indexOf(`${l}:`), t.indexOf(`${next}:`)))?.[0]);
      const pn = /Parcel No:[^0-9]{0,12}([\d-]{8,20})/.exec(t)?.[1]; const st = /Agency Status:.*?<td[^>]*>(.*?)<\/td>/is.exec(h)?.[1].split(/<br\s*\/?>/i).map(clean).filter(Boolean);
      return { id: no, no, type: f("Type"), status: st?.[1] ?? st?.[0], applied: day("App. Date", "Issue Date"), issued: day("Issue Date", "Expire Date"), expires: day("Expire Date", "Final Date"), finaled: day("Final Date", "Parcel No"), parcel: pn?.replace(/\D/g, "").replace(/^00(?=\d{10})/, "").slice(0, 10), desc: f("Description"), url: `${B}/Main.asp?PermitNo=${no}` }; };
    if (DETAIL) { let i = 0; for (const b of chunk(listed(), 200)) await step("detail", `d${String(i++).padStart(5, "0")}`, async () => { const o = []; for (const r of b) o.push({ ...(await detail(r.permitNumber)), address: r.address }); return o; }); return; }
    const A = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");
    const go = async (p) => {
      if (p.length > 10) throw new Error(`Claremont "${p}": still failing after ten splits`);
      const split = await step("list", p, async () => {
        let h; try { h = (await get(`${B}/WhichPermit.asp`, form({ Permit_No: "", OwnerApplicant: "", AddrNo: "", Street: p, FindAllMatchingPermits: " Find " }), 1)).text(); } catch (e) { if (!/HTTP 500/.test(e.message)) throw e; return "split"; }
        const seen = new Map();
        for (const m of h.matchAll(/<tr>(.*?)<\/tr>/gis)) { const c = cells(m[1]); if (c.length === 5 && /\d/.test(c[0] ?? "")) seen.set(c[0] + c[4], { id: c[0], no: c[0], type: c[3], address: c[4], url: `${B}/Main.asp?PermitNo=${c[0]}` }); }
        const rows = [...seen.values()];
        if (!SAMPLE) return rows;
        const o = []; for (const r of rows.slice(0, 20)) o.push({ ...r, ...(await detail(r.no)), address: r.address }); return [...o, ...rows.slice(20)];
      });
      if (split === "split") for (const v of "abcdefghijklmnopqrstuvwxyz0123456789 .'-".split("")) await go(p + v);
    };
    for (const p of SAMPLE ? ["U"] : [...A, ..."123456789".split("")]) await go(p);
  },
  // OnBase document index: one entry per permit, with APN, status and dates. Small windows only.
  async malibu() {
    const U = "https://publicaccess.ci.malibu.ca.us/onbase-portal/api/CustomQuery/KeywordSearch";
    const win = []; for (let d = new Date(Date.UTC(SAMPLE ? 2026 : 1991, SAMPLE ? 9 : 0, 1)); d < new Date(); ) { const a = d.toISOString().slice(0, 10); const e = new Date(+d + 6 * 864e5); win.push([a, e.toISOString().slice(0, 10)]); d = new Date(+d + 7 * 864e5); }
    if (!SAMPLE) win.unshift(["1900-01-01", "1990-12-31"]);
    // A week with a bulk import times out on the city's server (HTTP 500): ask for it one day at a time.
    // A day that still times out is asked by permit type, then by type and street. Documents without a permit type are not permits.
    const one = (a, b, kw = []) => step("list", [`${a}_${b}`, ...kw.map((k) => k.Value)].join("__"), async () => {
      let d;
      try { d = JSON.parse((await get(U, json({ QueryID: 110, Keywords: kw, FromDate: a, ToDate: b, QueryLimit: 0 }), 1)).text()); }
      catch (e) { if (kw.length < 2 && /HTTP 50\d/.test(e.message)) return "split"; throw e; }
      if (d.Truncated) throw new Error(`window ${a} truncated`);
      return d.Data.map((x) => { const v = x.DisplayColumnValues.map((c) => clean(c.Value)); return { id: x.ID, address: [v[0], v[1]].filter(Boolean).join(" "), parcel: v[2]?.replace(/\D/g, ""), no: v[4], type: v[5], status: v[6], issued: iso(v[7]), finaled: iso(v[8]) }; }).filter((r) => r.no || r.address);
    });
    const words = async (id) => JSON.parse((await get(U.replace("CustomQuery/KeywordSearch", "Keywords"), json({ QueryID: 110 }), 1)).text()).Data.find((k) => k.ID === id).Dataset;
    const kw = (ID, Value) => ({ ID, Value, KeywordOperator: "=" });
    const day = async (x) => {
      if (await one(x, x) !== "split") return;
      const streets = await words("158");
      for (const t of await words("140")) if (await one(x, x, [kw("140", t)]) === "split") for (const s of streets) await one(x, x, [kw("140", t), kw("158", s)]);
    };
    for (const [a, b] of win) if (await one(a, b) === "split") for (let t = +new Date(a); t <= +new Date(b); t += 864e5) { const x = new Date(t).toISOString().slice(0, 10); await day(x); }
  },
  // eTRAKiT: the search prints its full total and exports at most 1,000 rows, so split by number.
  async "rancho-palos-verdes"() {
    const U = "https://rpvd.csqrcloud.com/community-etrakit/Search/permit.aspx";
    const hidden = (h) => { const o = {}; for (const m of h.matchAll(/<input[^>]*type="hidden"[^>]*>/g)) { const n = /name="([^"]+)"/.exec(m[0])?.[1]; if (n) o[n] = (/value="([^"]*)"/.exec(m[0])?.[1] ?? "").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&"); } return o; };
    const post = (h, target, q) => get(U, form({ ...hidden(h), ctl00$cplMain$ddSearchBy: "Permit_Main.PERMIT_NO", ctl00$cplMain$ddSearchOper: "CONTAINS", ctl00$cplMain$txtSearchString: q, __EVENTTARGET: target, __EVENTARGUMENT: "" }));
    const go = async (q) => {
      const split = await step("list", q, async () => {
        const r = (await post((await get(U)).text(), "ctl00$cplMain$btnSearch", q)).text();
        const m = /search returned (?:[\d,]+ of )?([\d,]+) total/.exec(r); const total = m ? Number(m[1].replace(/,/g, "")) : 0;
        if (!m && !/no results|no records|0 total|did not (?:return|match)/i.test(r)) { writeFileSync(`${OUT}/unreadable-${q}.html`, r); throw new Error(`${q}: result page has neither a total nor "no results"`); }
        if (!total) return [];
        if (total > 1000) return "split";
        const csv = (await post(r, "ctl00$cplMain$btnExportToExcel", q)).text().replace(/^\uFEFF/, "").trim().split(/\r?\n(?=(?:[^"]*"[^"]*")*[^"]*$)/).slice(1).map((l) => [...l.matchAll(/"((?:[^"]|"")*)"/g)].map((x) => x[1].replace(/\s+/g, " ")));
        if (csv.length !== total) throw new Error(`${q}: exported ${csv.length} of ${total}`);
        return csv.map((c) => ({ id: c[4], no: c[2], type: [/^[A-Z]+/.exec(c[2])?.[0], c[3]].filter(Boolean).join(" - "), address: c[0], parcel: c[1]?.replace(/\D/g, "") }));
      });
      if (split === "split") for (let d = 0; d < 10; d += 1) await go(q + d);
    };
    if (SAMPLE) return go("SOL2026-000");
    for (let y = 1973; y <= new Date().getFullYear(); y += 1) await go(`${y}-`);
  },
  // Laserfiche: the entry name carries address, type, date and permit number.
  async "temple-city"() {
    const U = "https://portal.laserfiche.com/Portal/FolderListingService.aspx/GetFolderListing2";
    const list = async (id) => { const all = []; for (let s = 0; ; s += 500) { const d = JSON.parse((await get(U, json({ repoName: "r-0825c3f0", folderId: id, getNewListing: s === 0, start: s, end: s + 500, sortColumn: "", sortAscending: true }))).text()).data; if (d.failed) throw new Error(d.errMsg); all.push(...d.results.filter(Boolean)); if (all.length >= d.totalEntries || !d.results.length || SAMPLE && all.length >= 100) return all; } };
    const letters = SAMPLE ? [{ entryId: 41577 }] : (await list(107556)).filter((x) => x.type === 0);
    for (const l of letters) for (const st of (await list(l.entryId)).filter((x) => x.type === 0)) await step("list", `${st.entryId}_${st.name}`, async () => (await list(st.entryId)).filter((x) => x.type !== 0).map((x) => { const p = x.name.split("_"); return { id: x.entryId, address: p[0], type: p[1], date: iso(p[2]), no: p[3], url: `https://portal.laserfiche.com/Portal/DocView.aspx?id=${x.entryId}&repo=r-0825c3f0` }; }));
  },
  // One request per address: the page shows archived and current projects together.
  async "long-beach"() {
    const B = "https://rose.longbeach.gov/HPLandMgmt/PB";
    const links = (h) => [...h.matchAll(/href='(SitusProjectInquiry\.asp\?Situs=[^']+)'/g)].map((m) => m[1].split("Situs=")[1]);
    const key = (p) => { const m = /^(\d+)\s+(?:([NSEW])\s+)?(.+?)\s+([A-Z]{2,6})$/.exec(p.address); if (!m) return null; const name = /^\d(ST|ND|RD|TH)$/.test(m[3]) ? `0${m[3]}` : m[3]; return { num: m[1], name: m[3], situs: `${(m[2] ?? "").padEnd(2)}${m[1].padStart(5, "0")} ${name.padEnd(22)}${m[4].padEnd(9)}${p.zip}0000` }; };
    const rows = (h, p) => { const out = []; for (const t of h.split(/<tr\b/i).slice(1)) { const c = cells(`<tr ${t}`).filter(Boolean); const no = /^(?:[A-Z]{3,5}\d{6}|\d{8})\b/.exec(c[0] ?? "")?.[0]; if (!no) continue; const fin = iso(c.at(-1)); const rest = [c[0].slice(no.length).trim(), ...c.slice(1, fin ? -1 : undefined)]; const cur = /^[A-Z]/.test(no); out.push({ id: no, no, type: cur ? rest[0] : null, desc: cur ? (rest.length > 2 ? rest[1] : null) : rest.join(" ").trim(), status: cur ? rest.at(-1) : null, finaled: fin, address: p.address, parcel: p.ain, zip: p.zip }); } return out; };
    const seen = new Set();
    const uniq = parcels("long-beach").filter((p) => key(p) && !seen.has(p.address) && seen.add(p.address));
    for (const b of chunk(uniq, SAMPLE ? 1 : 100)) await step("list", b[0].ain, async () => {
      const out = [];
      for (const p of b) {
        const k = key(p);
        let h = (await get(`${B}/SitusProjectInquiry.asp?Situs=${encodeURIComponent(k.situs)}`)).text(), r = rows(h, p);
        let how = r.length ? "direct" : "none";
        if (!r.length) { // the city's own spelling of the address
          const l = links((await get(`${B}/SitusInquiry.asp?AddNumber=${k.num}&StreetName=${encodeURIComponent(k.name)}&ProjectNumber=`)).text()).filter((x) => x.includes(p.zip));
          if (l.length === 1 && l[0].trim() !== k.situs.trim()) { r = rows((await get(`${B}/SitusProjectInquiry.asp?Situs=${encodeURIComponent(l[0])}`)).text(), p); how = r.length ? "lookup" : "none"; } else if (l.length > 1) how = "several";
        }
        stats[how] = (stats[how] ?? 0) + 1;
        out.push(...r);
      }
      return out;
    });
  },
  async "beverly-hills"() { return arcgis("https://services5.arcgis.com/7CXE3aevo18HlHBC/arcgis/rest/services/Permit_Issued_All/FeatureServer/0", "PERMIT_NUMBER,PERMIT_TYPE,PERMIT_DESCRIPTION,ADDRESS,ISSUED_MONTH,ISSUED_YEAR,Derived_APN,OBJECTID", (a) => /^20\d\d$/.test(a.ISSUED_YEAR ?? "") ? { id: a.PERMIT_NUMBER, no: a.PERMIT_NUMBER, type: a.PERMIT_TYPE, desc: clean(a.PERMIT_DESCRIPTION), address: clean(a.ADDRESS), parcel: a.Derived_APN, date: `${a.ISSUED_YEAR}-${String(a.ISSUED_MONTH).padStart(2, "0")}` } : null); },
  async torrance() { const d = (v) => v == null ? null : new Date(v).toISOString().slice(0, 10); return arcgis("https://services1.arcgis.com/38fAqAZVRCrVtPUU/arcgis/rest/services/Quarterly_Permit/FeatureServer/0", "PERMIT_NUM,TYPEOFPERM,TYPEOFWORK,STATUS_1,CURRENTSTA,SUBMITTEDD,ISSUEDDATE,FINALEDDAT,JOBADDRESS,JOBDESCRIP,OBJECTID", (a, g) => ({ id: `${a.PERMIT_NUM}:${a.STATUS_1}`, no: a.PERMIT_NUM, type: [a.TYPEOFPERM, a.TYPEOFWORK].filter(Boolean).join(" - "), status: a.CURRENTSTA ?? a.STATUS_1, applied: d(a.SUBMITTEDD), issued: d(a.ISSUEDDATE), finaled: d(a.FINALEDDAT), address: a.JOBADDRESS, desc: clean(a.JOBDESCRIP), point: g ? [g.x, g.y] : null }), "&outSR=4326&returnGeometry=true"); },
  async "west-hollywood"() {
    const U = "https://data.weho.org/resource/646y-yn7s.json?$select=permit_no,fulladdress,permit_description,permittype,permitsubtype,permit_status,applied_date,issued_date,expired_date,finaled_date&$order=permit_no";
    const n = SAMPLE ? 100 : 5000; const day = (v) => v?.slice(0, 10);
    for (let o = 0; ; o += n) { let got = 0; await step("list", `offset-${String(o).padStart(6, "0")}`, async () => { const r = JSON.parse((await get(`${U}&$limit=${n}&$offset=${o}`)).text()); got = r.length; return r.map((a) => ({ id: a.permit_no, no: a.permit_no, type: [a.permittype, a.permitsubtype].filter(Boolean).join(" - "), status: a.permit_status, applied: day(a.applied_date), issued: day(a.issued_date), expires: day(a.expired_date), finaled: day(a.finaled_date), address: a.fulladdress, desc: a.permit_description })); }); if (got < n && o > 15000) return; if (o > 60000) return; }
  },
};
async function arcgis(layer, fields, map, extra = "&returnGeometry=false") {
  const total = JSON.parse((await get(`${layer}/query?where=1%3D1&returnCountOnly=true&f=json`)).text()).count;
  const n = SAMPLE ? 100 : 1000; let dropped = 0;
  for (let o = 0; o < total; o += n) await step("list", `offset-${String(o).padStart(6, "0")}`, async () => { const d = JSON.parse((await get(`${layer}/query?where=1%3D1&outFields=${fields}&orderByFields=OBJECTID&resultOffset=${o}&resultRecordCount=${n}&f=json${extra}`)).text()); if (d.error) throw new Error(JSON.stringify(d.error)); if (!SAMPLE && d.features.length !== Math.min(n, total - o)) throw new Error(`page ${o} short`); const r = d.features.map((f) => map(f.attributes, f.geometry)); dropped += r.filter((x) => !x).length; return r.filter(Boolean); });
  console.log("total", total, "malformed rows dropped", dropped);
}
if (!CITY[city]) { console.error(`usage: la-city-collect.mjs <${Object.keys(CITY).join("|")}> --out <dir> [--sample] [--detail]`); process.exit(2); }
if (SAMPLE && existsSync(`${OUT}/sample.ndjson`)) { console.error(`${OUT}/sample.ndjson exists`); process.exit(2); }
try { await CITY[city](); if (!SAMPLE) writeFileSync(`${OUT}/DONE-${DETAIL ? "detail" : "list"}.json`, JSON.stringify({ ...stats, at: new Date().toISOString() })); }
catch (e) { if (!(e instanceof Done)) { console.error(e instanceof BulkSourceStop ? `STOP ${e.code}` : "ERROR", e.message); process.exitCode = e instanceof BulkSourceStop ? 3 : 1; } }
console.log(city, JSON.stringify({ ...stats, secPerRequestInclGap: +(stats.ms / stats.requests / 1000).toFixed(2) }));
