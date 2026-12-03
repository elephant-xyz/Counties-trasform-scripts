// City of Las Vegas permit transform v3: EVERY harvested permit, each linked to its parcel.
// Anchor: the County-group `property` record for the APN (Som's Clark County group, AssessorMap /
// AccelaPoints request, copied unchanged) -> property_has_property_improvement[] -> one
// property_improvement per harvested permit row (current layer + pre-2004 layer).
// Provenance per permit: the exact list-page GET that returned the row (raw kept in raw/list).
// Contractors: NSCB license detail only (same rule as v2), license class dropped (not in the live lexicon).
// APNs without a County-group property are not written here (v2 single-permit output covers them).
// Seed files are hard links from las-vegas-v2 (never edited in place); address.json is rewritten
// without county_name (live enum lacks "Clark"; the field is optional).
// Usage: node --max-old-space-size=24000 --env-file=.env scripts/clark-lv-transform-v3.mjs [--limit N] [--workers 16]
import { mkdir, writeFile, readFile, readdir, link, rename, stat, appendFile, rm } from "node:fs/promises";
import { createReadStream } from "node:fs";
import { createInterface } from "node:readline";
import { createHash } from "node:crypto";
import { gunzipSync } from "node:zlib";
import path from "node:path";
import { mapPermit } from "../src/counties/clark/transforms/las-vegas-permits.mjs";
import { permitLicenseKeys, parseNscbRecord, companyRecord, personRecord, parsePersonName } from "../src/counties/clark/transforms/nscb-license.mjs";

const DATA = process.env.DATA_DIR;
const BASE = path.join(DATA, "transforms/clark/full-20261128-permits");
const RAW = path.join(DATA, "artifacts/permits/clark/full-20261128-permits/las-vegas/raw/list");
const V2 = path.join(BASE, "las-vegas-v2");
const OUT = path.join(BASE, "las-vegas-v3-stage"); // per-APN dir, zipped then removed
const ZOUT = path.join(BASE, "las-vegas-v3"); // one <apn>.zip per parcel (disk: loose files cost ~8 KB each)
const META = path.join(BASE, "las-vegas-v3-meta");
const BLOBS = path.join(META, "blobs");
const NSCB = path.join(DATA, "artifacts/licenses/clark/nscb");
const PROPS = path.join(BASE, "som-county-property/property.ndjson");
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const LIMIT = Number(arg("--limit", 0)) || Infinity;
const WORKERS = Number(arg("--workers", 16));
const SEED_ROOT = "bafkreibhurphpjdq33ysit57jtzmdldgngepsdbsw4vm7esawth2ezgaxu";
const PI_ROOT = "bafkreicyzywzwhmguojpi2otgrwsyi37le3u4lnavljbxu76cnrudxaxfu";
const REQ_PROP = new Set(["source_http_request", "request_identifier", "parcel_identifier", "property_legal_description_text", "property_type"]);
const OLD_ROOTS = new Set(["bafkreie6gaath3j4a74vq3hrdmsye52lx5tcbgb4tebzggiu7pmpbabpoa", SEED_ROOT, PI_ROOT, "bafkreiajy3hvb7xmyxmgfh64ts4drkwqq6dix2qgc5325tkzl652vhvrlq"]);
await mkdir(BLOBS, { recursive: true }); await mkdir(OUT, { recursive: true }); await mkdir(ZOUT, { recursive: true });
const { execFile } = await import("node:child_process"); const zipRun = (cwd, dst) => new Promise((res, rej) => execFile("zip", ["-q", "-X", "-r", dst, "."], { cwd }, (e) => (e ? rej(e) : res())));
const log = (o) => console.log(JSON.stringify({ at: new Date().toISOString(), ...o }));

// --- pre-2004 mapping (same as clark-lv-transform-full.mjs mapPre) ---
const ymd = (n) => { const s = String(n ?? ""); return /^(19|20)\d{6}$/.test(s) ? `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}` : null; };
const preType = { R: "ResidentialConstruction", C: "CommercialConstruction" };
function mapPre(a, request, rid) {
  return { source_http_request: request, request_identifier: rid, permit_number: a.PERMIT_NUM != null ? String(a.PERMIT_NUM) : null,
    improvement_type: preType[a.COM_RES_AP?.trim()] ?? "GeneralBuilding", improvement_status: null, improvement_action: null,
    permit_issue_date: ymd(a.ISSUE_DT), completion_date: null, contractor_type: Number(a.CONTLICNBR) > 0 ? "Unknown" : null, permit_required: true };
}
const KEEP_CUR = ["APNO", "APTYPE", "WORKTYPE", "BLDGAPPLSTATUS", "ISSDTTM", "NSCB", "PRCLID", "ObjectId"];
const KEEP_PRE = ["PERMIT_NUM", "COM_RES_AP", "ISSUE_DT", "CONTLICNBR", "CONTLICSUB", "PARCEL", "OBJECTID"];
const reqOf = (r) => { const u = new URL(r.url); const mvq = {}; for (const [k, v] of u.searchParams) (mvq[k] ??= []).push(v); return { method: r.method, url: `${u.origin}${u.pathname}`, multiValueQueryString: mvq }; };

// --- County-group property per APN ---
const props = new Map();
for await (const line of createInterface({ input: createReadStream(PROPS) })) { if (line) props.set(line.slice(line.indexOf('"parcel_identifier":"') + 21, line.indexOf('"parcel_identifier":"') + 32), line); }
log({ event: "props", n: props.size });

// --- permit index from raw list pages ---
const idx = new Map(); const reqs = []; let rows = 0;
for (const f of (await readdir(RAW)).filter((x) => x.endsWith(".ndjson.gz")).sort()) {
  const pre = f.startsWith("before-2004");
  for (const line of gunzipSync(await readFile(path.join(RAW, f))).toString("utf8").split("\n")) {
    if (!line) continue;
    const page = JSON.parse(line);
    const r = typeof page.request === "string" ? JSON.parse(page.request.replace(/'/g, '"').replace(/None/g, "null")) : page.request;
    const ri = reqs.push(reqOf(r)) - 1;
    for (const ft of JSON.parse(page.bodyText).features ?? []) {
      const a = ft.attributes; const apn = String((pre ? a.PARCEL : a.PRCLID) ?? "").trim();
      if (!/^\d{11}$/.test(apn) || !props.has(apn)) continue;
      const k = {}; for (const f2 of pre ? KEEP_PRE : KEEP_CUR) if (f2 in a) k[f2] = a[f2];
      (idx.get(apn) ?? idx.set(apn, []).get(apn)).push({ pre, a: k, ri }); rows += 1;
    }
  }
}
log({ event: "index", apns: idx.size, rows });

// --- NSCB (frozen snapshot, same as v2) ---
const nscb = new Map();
for (const line of (await readFile(path.join(BASE, "las-vegas-v2-meta/nscb-done-snapshot.ndjson"), "utf8")).split("\n")) {
  if (!line) continue; const d = JSON.parse(line);
  if (d.result !== "found") { nscb.set(d.license_number, null); continue; }
  try { const p = parseNscbRecord(JSON.parse(gunzipSync(await readFile(path.join(NSCB, d.raw))).toString("utf8")), d.receipts?.at(-1)); nscb.set(d.license_number, p.reject ? null : p); } catch { nscb.set(d.license_number, null); }
}

async function shared(content, dst) {
  const sha = createHash("sha256").update(content).digest("hex"); const blob = path.join(BLOBS, `${sha}.json`);
  try { await stat(blob); } catch { const tmp = `${blob}.${process.pid}.${Math.random().toString(36).slice(2)}`; await writeFile(tmp, content); await rename(tmp, blob); }
  await link(blob, dst);
}

async function buildOne(apn) {
  const src = path.join(V2, apn); const dir = path.join(OUT, apn);
  let files; try { files = await readdir(src); } catch { return { apn, skipped: "no_v2_seed" }; }
  await mkdir(dir, { recursive: true });
  for (const f of ["parcel.json", "address_has_parcel.json", "property_seed.json", "unnormalized_address.json"]) if (files.includes(f)) await link(path.join(src, f), path.join(dir, f));
  let seedFile = null;
  for (const f of files.filter((x) => x.startsWith("bafkrei"))) if (JSON.parse(await readFile(path.join(src, f), "utf8")).label === "Seed") seedFile = f;
  if (!seedFile) throw new Error("no seed root in v2 dir");
  await link(path.join(src, seedFile), path.join(dir, `${SEED_ROOT}.json`));
  const ad = JSON.parse(await readFile(path.join(src, "address.json"), "utf8")); delete ad.county_name;
  await writeFile(path.join(dir, "address.json"), JSON.stringify(ad));
  const pr = JSON.parse(props.get(apn)); // parquet nulls = fields absent in the County record, except required ones
  for (const k of Object.keys(pr)) if (pr[k] === null && !REQ_PROP.has(k)) delete pr[k];
  await writeFile(path.join(dir, "property.json"), JSON.stringify(pr));
  const seen = new Set(); const hasPI = [], hasC = [], hasP = []; const companyIdx = new Map(); let n = 0, pn = 0, withC = 0;
  const list = idx.get(apn).sort((x, y) => (x.pre - y.pre) || ((x.a.ObjectId ?? x.a.OBJECTID) - (y.a.ObjectId ?? y.a.OBJECTID)));
  for (const p of list) {
    const oid = String(p.pre ? p.a.OBJECTID : p.a.ObjectId);
    const rec = p.pre ? mapPre(p.a, reqs[p.ri], oid) : mapPermit(p.a, reqs[p.ri], oid);
    const body = JSON.stringify(rec); if (seen.has(body)) continue; seen.add(body);
    n += 1; await writeFile(path.join(dir, `property_improvement_${n}.json`), body);
    await shared(JSON.stringify({ from: { "/": "./property.json" }, to: { "/": `./property_improvement_${n}.json` } }), path.join(dir, `relationship_property_property_improvement_${n}.json`));
    hasPI.push({ "/": `./relationship_property_property_improvement_${n}.json` });
    const ents = new Map();
    for (const k of permitLicenseKeys(p.a)) { const r = nscb.get(k); if (!r) continue; if (r.originDate && rec.permit_issue_date && r.originDate > rec.permit_issue_date) continue; if (!ents.has(r.entId)) ents.set(r.entId, r); }
    if (ents.size) withC += 1;
    for (const [entId, r] of ents) {
      let ci = companyIdx.get(entId);
      if (!ci) {
        ci = companyIdx.size + 1; companyIdx.set(entId, ci);
        await shared(JSON.stringify(companyRecord(r)), path.join(dir, `company_${ci}.json`));
        const names = new Set();
        for (const pp of r.people) {
          const nm = parsePersonName(pp.raw); if (nm.reject) continue;
          const key = `${nm.last_name}|${nm.first_name}|${nm.middle_name ?? ""}|${nm.suffix_name ?? ""}`; if (names.has(key)) continue; names.add(key);
          pn += 1; await shared(JSON.stringify(personRecord(r, pp, nm)), path.join(dir, `person_${pn}.json`));
          await shared(JSON.stringify({ from: { "/": `./company_${ci}.json` }, to: { "/": `./person_${pn}.json` } }), path.join(dir, `relationship_company_person_${pn}.json`));
          hasP.push({ "/": `./relationship_company_person_${pn}.json` });
        }
      }
      await shared(JSON.stringify({ from: { "/": `./property_improvement_${n}.json` }, to: { "/": `./company_${ci}.json` } }), path.join(dir, `relationship_property_improvement_${n}_company_${ci}.json`));
      hasC.push({ "/": `./relationship_property_improvement_${n}_company_${ci}.json` });
    }
  }
  const rel = { property_has_property_improvement: hasPI };
  if (hasC.length) rel.property_improvement_has_contractor = hasC;
  if (hasP.length) rel.contractor_has_person = hasP;
  await writeFile(path.join(dir, `${PI_ROOT}.json`), JSON.stringify({ label: "Property Improvement", relationships: rel }));
  const z = path.join(ZOUT, `${apn}.zip`); await rm(`${z}.tmp`, { force: true }); await zipRun(dir, `${z}.tmp`); await rename(`${z}.tmp`, z);
  await rm(dir, { recursive: true, force: true });
  return { apn, permits: n, rows: list.length, withContractor: withC, companies: companyIdx.size, persons: pn };
}

const apns = [...idx.keys()].sort().slice(0, LIMIT);
const ledger = path.join(META, "ledger.ndjson"), fails = path.join(META, "failures.ndjson");
const st = { ok: 0, exists: 0, skipped: 0, failed: 0, permits: 0 }; let next = 0, buf = [];
const tick = setInterval(() => log({ event: "progress", ...st, of: apns.length }), 30_000);
await Promise.all(Array.from({ length: WORKERS }, async () => {
  while (next < apns.length) {
    const apn = apns[next++];
    try { await stat(path.join(ZOUT, `${apn}.zip`)); st.exists += 1; continue; } catch {}
    try { await rm(path.join(OUT, apn), { recursive: true, force: true }); const r = await buildOne(apn); buf.push(JSON.stringify(r) + "\n"); if (r.skipped) st.skipped += 1; else { st.ok += 1; st.permits += r.permits; } if (buf.length > 500) { const b = buf.join(""); buf = []; await appendFile(ledger, b); } }
    catch (e) { st.failed += 1; await rm(path.join(OUT, apn), { recursive: true, force: true }); await appendFile(fails, JSON.stringify({ apn, error: String(e.message ?? e).slice(0, 300) }) + "\n"); }
  }
}));
if (buf.length) await appendFile(ledger, buf.join("")); clearInterval(tick);
log({ event: "done", ...st, of: apns.length });
