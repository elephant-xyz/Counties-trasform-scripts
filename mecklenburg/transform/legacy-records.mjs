// recovered.tsv -> legacy-recovered.ndjson.gz: {parcel, layer, method, record}; the record is the layer's own mapping (same as the published group)
import { readFileSync, writeFileSync } from 'node:fs'; import { gunzipSync, gzipSync } from 'node:zlib';
import { accelaRecord, legacyRecord } from './accela-map.mjs';
const W = `${process.env.MECKLENBURG_WORK_DIR}/`;
const want = new Map(); for (const l of readFileSync(W + 'work/sweep/a1/recovered.tsv', 'utf8').split('\n')) if (l) { const [layer, num, parcel, method] = l.split('\t'); want.set(`${layer}|${num}`, { parcel, method }); }
const out = []; const done = new Set(); const st = {};
for (const layer of ['BuildingPermits', 'AccelaAllPermits']) { const dir = `${W}capture/${layer}`;
  for (const l of readFileSync(`${dir}/manifest.ndjson`, 'utf8').split('\n')) { if (!l) continue; const m = JSON.parse(l);
    for (const f of JSON.parse(gunzipSync(readFileSync(`${dir}/pages/${m.page}.json.gz`))).features) { const a = f.attributes; const num = String(layer === 'BuildingPermits' ? a.permitnum : a.permit_number ?? '').replace(/\s+/g, ' ').trim();
      const k = `${layer}|${num}`; const w = want.get(k); if (!w || done.has(k)) continue; done.add(k);
      const record = (layer === 'BuildingPermits' ? legacyRecord : accelaRecord)({ request_url: m.url, attributes: a });
      out.push(JSON.stringify({ parcel: w.parcel, layer, method: w.method, record })); st[`${layer}:${record.improvement_type ?? 'null'}`] = (st[`${layer}:${record.improvement_type ?? 'null'}`] ?? 0) + 1; } } }
writeFileSync(W + 'work/sweep/a1/legacy-recovered.ndjson.gz', gzipSync(out.join('\n') + '\n')); console.log(out.length, want.size, JSON.stringify(st));
