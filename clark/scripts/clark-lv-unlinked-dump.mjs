// City of Las Vegas permit rows NOT emitted by las-vegas-v3 (printed APN missing/invalid or not in the
// County property set) -> ndjson {address parts, record} with the record built exactly as v3 builds it
// (mapPermit / mapPre, list-page GET provenance, request_identifier = ObjectId). Offline; read-only.
import { readFile, readdir, writeFile } from "node:fs/promises";
import { createReadStream, createWriteStream } from "node:fs";
import { createInterface } from "node:readline";
import { gunzipSync } from "node:zlib";
import path from "node:path";
import { mapPermit } from "../src/counties/clark/transforms/las-vegas-permits.mjs";
const DATA = process.env.DATA_DIR;
const BASE = path.join(DATA, "transforms/clark/full-20261128-permits");
const RAW = path.join(DATA, "artifacts/permits/clark/full-20261128-permits/las-vegas/raw/list");
const OUT = path.join(BASE, "address-links/las-vegas-unlinked.ndjson");
const ymd = (n) => { const s = String(n ?? ""); return /^(19|20)\d{6}$/.test(s) ? `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}` : null; };
const preType = { R: "ResidentialConstruction", C: "CommercialConstruction" };
function mapPre(a, request, rid) {
  return { source_http_request: request, request_identifier: rid, permit_number: a.PERMIT_NUM != null ? String(a.PERMIT_NUM) : null,
    improvement_type: preType[a.COM_RES_AP?.trim()] ?? "GeneralBuilding", improvement_status: null, improvement_action: null,
    permit_issue_date: ymd(a.ISSUE_DT), completion_date: null, contractor_type: Number(a.CONTLICNBR) > 0 ? "Unknown" : null, permit_required: true };
}
const reqOf = (r) => { const u = new URL(r.url); const mvq = {}; for (const [k, v] of u.searchParams) (mvq[k] ??= []).push(v); return { method: r.method, url: `${u.origin}${u.pathname}`, multiValueQueryString: mvq }; };
const props = new Set();
for await (const line of createInterface({ input: createReadStream(path.join(BASE, "som-county-property/property.ndjson")) })) { const i = line.indexOf('"parcel_identifier":"') + 21; props.add(line.slice(i, i + 11)); }
const o = createWriteStream(OUT); const st = { rows: 0, emittedByV3: 0, unlinked: 0, noApn: 0, apnNotInCounty: 0 };
for (const f of (await readdir(RAW)).filter((x) => x.endsWith(".ndjson.gz")).sort()) {
  const pre = f.startsWith("before-2004");
  for (const line of gunzipSync(await readFile(path.join(RAW, f))).toString("utf8").split("\n")) {
    if (!line) continue;
    const page = JSON.parse(line);
    const r = typeof page.request === "string" ? JSON.parse(page.request.replace(/'/g, '"').replace(/None/g, "null")) : page.request;
    const req = reqOf(r);
    for (const ft of JSON.parse(page.bodyText).features ?? []) {
      const a = ft.attributes; st.rows += 1;
      const apn = String((pre ? a.PARCEL : a.PRCLID) ?? "").trim();
      const valid = /^\d{11}$/.test(apn);
      if (valid && props.has(apn)) { st.emittedByV3 += 1; continue; }
      st.unlinked += 1; valid ? st.apnNotInCounty += 1 : st.noApn += 1;
      const oid = String(pre ? a.OBJECTID : a.ObjectId);
      const rec = pre ? mapPre(a, req, oid) : mapPermit(a, req, oid);
      const addr = pre ? { num: a.STRNO, predir: a.STRDIR, name: a.STRNAME, suffix: a.STRTYPE, postdir: null, unit: null, full: a.ADDRESS }
                       : { num: a.STNO, predir: a.PREDIR, name: a.STNAME, suffix: a.SUFFIX, postdir: a.POSTDIR, unit: a.STSUB };
      o.write(JSON.stringify({ printedApn: apn || null, apnReason: valid ? "apn_not_in_county_property" : "no_valid_printed_apn", layer: pre ? "pre2004" : "current", addr, rec }) + "\n");
    }
  }
}
o.end(); await new Promise((r) => o.on("finish", r));
console.log(JSON.stringify(st));
