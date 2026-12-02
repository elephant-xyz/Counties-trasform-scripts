#!/usr/bin/env node
// Build b (cli2-packed-b) derived from build a (cli2-packed) without re-running the base transform:
//   drop every permit of addition "4 address-also rule" and the county permit-history records that are not construction
//   (Onsite Wastewater Review: Notice of Transfer, PND Review, Onsite Soil Investigation, Well; Swimming Pool Permit Review: Ownership Change).
// (v5 usage, for reference) node derive-b.mjs plan    -> cli2-packed-b/{drop-ids.json, affected-parcels.txt, permit-labels.ndjson.gz, derive-plan.json}
// node derive-b.mjs apply   -> rewrites the affected parcels inside cli2-packed-b/properties (an APFS clone copy of cli2-packed/properties:
//                              permit files renumbered in the same order, group file rewritten, a parcel left with no permit removed)
import { createReadStream, readFileSync, writeFileSync, readdirSync, rmSync, existsSync } from 'node:fs';
import { createGunzip, gzipSync } from 'node:zlib';
import { createInterface } from 'node:readline';
// Oracle runtime (2026-12-01): node derive.mjs plan|apply <build-a dir> <group dir>. <build-a dir> holds the transform's properties/ and
// permit-labels.ndjson.gz; <group dir> starts as an APFS clone of <build-a dir>/properties (cp -c -R) and receives permit-labels.ndjson.gz,
// drop-ids.json, affected-parcels.txt, derive-plan.json and derive-apply.json NEXT TO it (in its parent directory).
import path from 'node:path';
const DATA = process.env.DATA_DIR ?? (() => { throw new Error('set DATA_DIR'); })();
const V5 = `${DATA}/artifacts/permits/maricopa-az/v5`;
const A = path.resolve(process.argv[3]); const GROUP = path.resolve(process.argv[4]); const B = path.dirname(GROUP);
const PI = 'bafkreicyzlp65yrmpe674iijzzpsyzfbo3rluo5ejxhv7yl36x4socq3uy';
async function* rows(f) { for await (const l of createInterface({ input: createReadStream(f).pipe(createGunzip()), crlfDelay: Infinity })) if (l) yield JSON.parse(l); }
const ADMIN = /^(Onsite Wastewater Review \/ (Notice of Transfer|PND Review|Onsite Soil Investigation|Well)|Swimming Pool Permit Review \/ Ownership Change)$/;
const s = (v) => (v == null ? null : String(v).replace(/\s+/g, ' ').trim() || null);
if (process.argv[2] === 'plan') {
  const adminNum = new Map();
  for await (const r of rows(`${V5}/source/county-permit-history-point/rows.ndjson.gz`)) { const a = r.attributes; const k = `${s(a.CaseType) ?? ''} / ${s(a.WorkClass) ?? ''}`; if (a.ModuleName === 'PermitManagement' && ADMIN.test(k) && s(a.CaseNumber)) adminNum.set(s(a.CaseNumber), k); }
  const drop = {}; const affected = new Map(); const kinds = {}; const chunks = []; let buf = []; let kept = 0, total = 0;
  for await (const d of rows(`${A}/permit-labels.ndjson.gz`)) {
    total++; let why = null;
    if (d.addition === '4 address-also rule') why = 'address-also';
    else if (d.request_identifier.startsWith('MCPH-')) { const k = adminNum.get(d.request_identifier.slice(5).split('#')[0]); if (k) why = k; }
    if (why) { drop[`${d.parcel}|${d.request_identifier}`] = why; kinds[why] = (kinds[why] ?? 0) + 1; affected.set(d.parcel, (affected.get(d.parcel) ?? 0) + 1); continue; }
    kept++; buf.push(JSON.stringify(d)); if (buf.length >= 200000) { chunks.push(gzipSync(buf.join('\n') + '\n')); buf = []; }
  }
  if (buf.length) chunks.push(gzipSync(buf.join('\n') + '\n'));
  writeFileSync(`${B}/permit-labels.ndjson.gz`, Buffer.concat(chunks)); writeFileSync(`${B}/drop-ids.json`, JSON.stringify(drop)); writeFileSync(`${B}/affected-parcels.txt`, [...affected.keys()].sort().join('\n') + '\n');
  const plan = { permits_in_a: total, permits_dropped: total - kept, permits_kept: kept, dropped_by_kind: kinds, affected_parcels: affected.size };
  writeFileSync(`${B}/derive-plan.json`, JSON.stringify(plan, null, 1)); console.log(JSON.stringify(plan, null, 1));
} else if (process.argv[2] === 'apply') {
  const drop = JSON.parse(readFileSync(`${B}/drop-ids.json`, 'utf8')); const ids = readFileSync(`${B}/affected-parcels.txt`, 'utf8').split('\n').filter(Boolean);
  let removed = 0, rewritten = 0, permitsDropped = 0;
  for (const id of ids) {
    const dir = `${GROUP}/${id}`; const fs = readdirSync(dir); const n = fs.filter((f) => /^property_improvement_\d+\.json$/.test(f)).length; const keep = [];
    for (let k = 1; k <= n; k++) { const r = JSON.parse(readFileSync(`${dir}/property_improvement_${k}.json`, 'utf8')); if (drop[`${id}|${r.request_identifier}`]) permitsDropped++; else keep.push(r); }
    if (keep.length === n) throw new Error(`${id}: nothing to drop`);
    if (!keep.length) { rmSync(dir, { recursive: true }); removed++; continue; }
    for (let k = 1; k <= n; k++) { rmSync(`${dir}/property_improvement_${k}.json`); rmSync(`${dir}/relationship_property_property_improvement_${k}.json`); }
    const rels = [];
    keep.forEach((r, i) => { const k = i + 1; writeFileSync(`${dir}/property_improvement_${k}.json`, JSON.stringify(r) + '\n'); writeFileSync(`${dir}/relationship_property_property_improvement_${k}.json`, JSON.stringify({ from: { '/': './property.json' }, to: { '/': `./property_improvement_${k}.json` } }) + '\n'); rels.push({ '/': `./relationship_property_property_improvement_${k}.json` }); });
    writeFileSync(`${dir}/${PI}.json`, JSON.stringify({ label: 'Property Improvement', relationships: { property_has_property_improvement: rels } }) + '\n'); rewritten++;
  }
  const res = { affected_parcels: ids.length, parcels_removed: removed, parcels_rewritten: rewritten, permits_dropped: permitsDropped };
  if (permitsDropped !== Object.keys(drop).length) throw new Error(`dropped ${permitsDropped}, planned ${Object.keys(drop).length}`);
  writeFileSync(`${B}/derive-apply.json`, JSON.stringify(res, null, 1)); console.log(JSON.stringify(res));
}
