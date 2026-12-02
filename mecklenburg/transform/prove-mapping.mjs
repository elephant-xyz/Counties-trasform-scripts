// Mapping proof: regenerate EXISTING properties from today's layer rows with the published transform and
// compare every generated entity's CID with the entities of the published packed County block.
import { readFileSync, readdirSync } from 'node:fs'; import { gunzipSync } from 'node:zlib'; import { createHash } from 'node:crypto';
const { transformParcel } = await import(`${process.env.COUNTY_REPAIR_JOB_DIR}/transforms/mecklenburg-nc/transform.mjs`);
const W = `${process.env.MECKLENBURG_WORK_DIR ?? (() => { throw new Error('set MECKLENBURG_WORK_DIR'); })()}/`; const SEED = 'bafkreibhurphpjdq33ysit57jtzmdldgngepsdbsw4vm7esawth2ezgaxu', COUNTY = 'bafkreia6tjziby3upxmidymud5iusd32urrztslgrudkwysc7ydmxoekuq';
const canon = (v) => (v === null || typeof v !== 'object' ? JSON.stringify(v) : Array.isArray(v) ? `[${v.map(canon).join(',')}]` : `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canon(v[k])}`).join(',')}}`);
const A32 = 'abcdefghijklmnopqrstuvwxyz234567';
const cidOf = (text) => { const b = Buffer.concat([Buffer.from([0x01, 0xa9, 0x02, 0x12, 0x20]), createHash('sha256').update(Buffer.from(text)).digest()]); let out = 'b', bits = 0, v = 0; for (const x of b) { v = (v << 8) | x; bits += 8; while (bits >= 5) { bits -= 5; out += A32[(v >> bits) & 31]; } v &= (1 << bits) - 1; } if (bits) out += A32[(v << (5 - bits)) & 31]; return out; };
const rows = new Map();
for (const f of readdirSync(`${W}capture/proof-existing/pages`)) for (const x of JSON.parse(gunzipSync(readFileSync(`${W}capture/proof-existing/pages/${f}`))).features) { const id = String(x.attributes.parcelid).trim(); (rows.get(id) ?? rows.set(id, []).get(id)).push(x); }
const st = {}; let props = 0, allEqual = 0; const firstDiff = {};
for (const [id, rs] of rows) {
  let pub; try { pub = JSON.parse(readFileSync(`${W}base/packed/${id}.json`, 'utf8')); } catch { continue; }
  const ents = pub.entities; const anyReq = Object.values(ents).find((e) => e.parcel_identifier && e.source_http_request)?.source_http_request; if (!anyReq) continue;
  const u = new URL(anyReq.url); for (const [k, vs] of Object.entries(anyReq.multiValueQueryString)) for (const v of vs) u.searchParams.append(k, v);
  rs.sort((a, b) => a.attributes.objectid_1 - b.attributes.objectid_1);
  const files = transformParcel(rs.map((r) => ({ request_url: u.toString(), request_method: 'GET', attributes: r.attributes, geometry: r.geometry })), id, { seed: SEED, county: COUNTY }).files;
  props++; let ok = true;
  for (const [name, obj] of Object.entries(files)) { if (name.startsWith('relationship_') || name.startsWith('baf')) continue; const cls = name.replace(/(_\d+)?\.json$/, ''); const s = (st[cls] ??= { generated: 0, cid_in_published: 0 }); s.generated++;
    if (ents[cidOf(canon(obj))]) s.cid_in_published++; else { ok = false; firstDiff[cls] ??= { parcel: id, generated: canon(obj).slice(0, 600) }; } }
  if (ok) allEqual++;
}
console.log(JSON.stringify({ properties_regenerated: props, every_entity_equal: allEqual, by_class: st }, null, 1)); console.log(JSON.stringify(firstDiff).slice(0, 2500));
