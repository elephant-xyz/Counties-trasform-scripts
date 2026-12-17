// Bind CLARKCO window-mode permits to unincorporated parcels.
// - address links: exact situs-address match, exactly one parcel -> candidate link (method
//   "exact-situs-address", resolver version), never official identity.
// - issuer-detail-parcel: a single-result search redirected to the permit's detail page, which
//   prints the parcel number; recorded as the issuer's own printed parcel, kept separate.
// Everything else stays unlinked with a reason. Output is versioned and never overwritten:
//   clark-unincorporated/address-links/<resolver>/<runId>/{links,unlinked}.ndjson, summary.json
import { readFile, readdir, writeFile, mkdir } from "node:fs/promises";
import { gunzipSync } from "node:zlib";
import path from "node:path";
import * as R from "../src/counties/clark/address-resolver.mjs";
import { parseCsv } from "../src/counties/clark/accela-clarkco.mjs";
import { CLARKCO_ADMIN_TYPE_RE } from "../src/counties/clark/permit-bulk.mjs";

const B = path.join(process.env.DATA_DIR, "artifacts/permits/clark/full-20261128-permits/clark-unincorporated");
const label = process.argv[2] ? `-${process.argv[2]}` : "";
const runId = new Date().toISOString().replace(/[:.]/g, "").slice(0, 15) + "Z" + label;
const OUT = path.join(B, "address-links", R.RESOLVER_VERSION, runId);
const readGz = async (dir) => { const out = []; let files = []; try { files = (await readdir(dir)).filter((f) => f.endsWith(".ndjson.gz")).sort(); } catch {} for (const f of files) for (const l of gunzipSync(await readFile(path.join(dir, f))).toString("utf8").split("\n")) if (l) out.push(JSON.parse(l)); return out; };

const situs = (await readFile(path.join(B, "situs", "situs-index.ndjson"), "utf8")).split("\n").filter(Boolean).map(JSON.parse);
const idx = R.buildIndex(situs);
const unincApns = new Set(situs.map((r) => r.apn));

// all window permits
const permits = new Map();
for (const r of await readGz(path.join(B, "raw", "windows"))) {
  const recs = r.csv ? parseCsv(r.csv).slice(1).filter((x) => x.length > 2 && x[0]) : (r.gridRows ?? []).map((g) => [g.cells[1], g.cells[2], g.cells[3]]);
  for (const [date, permitNumber, permitType] of recs) if (permitNumber) permits.set(permitNumber, { permitNumber, date, permitType });
}
// collected addresses (grid rows / detail pages): `addresses`, then `addresses-v2` (whole-day units)
const addr = new Map(); let pagerFailures = 0;
for (const u of [...await readGz(path.join(B, "raw", "addresses")), ...await readGz(path.join(B, "raw", "addresses-v2"))]) {
  if (u.pagerFailed) pagerFailures += 1;
  for (const row of u.rows ?? []) if (row.permitNumber && !addr.has(row.permitNumber)) addr.set(row.permitNumber, row);
}

const links = [], unlinked = [], reasons = {}, bases = {};
const bump = (o, k) => { o[k] = (o[k] ?? 0) + 1; };
for (const p of permits.values()) {
  if (CLARKCO_ADMIN_TYPE_RE.test(p.permitType ?? "")) { unlinked.push({ ...p, reason: "administrative_record_type" }); bump(reasons, "administrative_record_type"); continue; }
  const a = addr.get(p.permitNumber);
  if (!a) { unlinked.push({ ...p, reason: "address_not_collected" }); bump(reasons, "address_not_collected"); continue; }
  if (a.source === "detail") {
    const apn = (a.parcelPrinted ?? "").replace(/-/g, "");
    if (/^\d{11}$/.test(apn) && unincApns.has(apn)) { links.push({ ...p, apn, basis: "issuer-detail-parcel", parcelPrinted: a.parcelPrinted, workLocation: a.workLocation, detailUrl: a.detailUrl }); bump(bases, "issuer-detail-parcel"); }
    else { const reason = apn ? "detail_parcel_not_unincorporated" : "detail_no_parcel"; unlinked.push({ ...p, reason, parcelPrinted: a.parcelPrinted ?? null }); bump(reasons, reason); }
    continue;
  }
  const res = R.resolve(a.address, idx);
  if (res.linked) { links.push({ ...p, apn: res.apn, basis: "candidate", method: res.method, resolverVersion: res.resolverVersion, matchKey: res.key, permitZip: res.permitZip, addressAsPrinted: a.address }); bump(bases, "candidate:exact-situs-address"); }
  else { unlinked.push({ ...p, reason: res.reason, detail: res.detail ?? null, candidates: res.candidates ?? null, addressAsPrinted: a.address ?? null }); bump(reasons, res.reason); }
}
await mkdir(OUT, { recursive: true });
await writeFile(path.join(OUT, "links.ndjson"), links.map((x) => JSON.stringify(x)).join("\n") + "\n");
await writeFile(path.join(OUT, "unlinked.ndjson"), unlinked.map((x) => JSON.stringify(x)).join("\n") + "\n");
const summary = { runId, yearsCovered: process.argv[2] ?? null, resolverVersion: R.RESOLVER_VERSION, method: R.METHOD, builtAt: new Date().toISOString(), permits: permits.size, addressesCollected: addr.size, pagerFailures, linked: links.length, linkedByBasis: bases, unlinked: unlinked.length, unlinkedByReason: reasons, situsParcels: situs.length, out: OUT };
await writeFile(path.join(OUT, "summary.json"), JSON.stringify(summary, null, 1));
console.log(JSON.stringify(summary));
