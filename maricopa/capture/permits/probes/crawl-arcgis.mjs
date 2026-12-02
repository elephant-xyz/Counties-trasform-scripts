// node crawl-arcgis.mjs <rest services root> <name> : list every public folder/service/layer name on an ArcGIS REST server (f=json, 1 s apart); writes source/arcgis-crawl/<name>.json
import { createHash } from 'node:crypto';
import { writeFileSync, appendFileSync, mkdirSync } from 'node:fs';
const [root, name] = process.argv.slice(2);
const out = `${process.env.PERMITS_WORK_DIR}/source/arcgis-crawl/`; mkdirSync(out, { recursive: true });
const UA = 'county-repair-research/1.0 (permit coverage study; one request at a time)';
const get = async (url) => { const t0 = new Date().toISOString(); try { const r = await fetch(url, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(60000) }); const b = Buffer.from(await r.arrayBuffer());
  appendFileSync(out + 'receipts.ndjson', JSON.stringify({ url, started_at: t0, fetched_at: new Date().toISOString(), status: r.status, bytes: b.length, sha256: createHash('sha256').update(b).digest('hex') }) + '\n'); await new Promise((r) => setTimeout(r, 1000)); return JSON.parse(b.toString('utf8')); } catch (e) { appendFileSync(out + 'receipts.ndjson', JSON.stringify({ url, started_at: t0, error: e.message }) + '\n'); return { error: { message: e.message } }; } };
const res = { root, layers: [], errors: [] };
const top = await get(`${root}?f=json`); if (top.error) { console.log('ROOT ERROR', JSON.stringify(top.error)); process.exit(0); }
const svcs = [...(top.services ?? [])];
for (const f of top.folders ?? []) { const j = await get(`${root}/${f}?f=json`); if (j.error) { res.errors.push([f, j.error.code ?? j.error.message]); continue; } svcs.push(...(j.services ?? [])); }
for (const s of svcs) { if (!/MapServer|FeatureServer/.test(s.type)) continue; const j = await get(`${root}/${s.name}/${s.type}?f=json`); if (j.error) { res.errors.push([s.name, j.error.code ?? j.error.message]); continue; }
  for (const l of [...(j.layers ?? []), ...(j.tables ?? [])]) res.layers.push({ service: `${s.name}/${s.type}`, id: l.id, name: l.name }); }
writeFileSync(out + name + '.json', JSON.stringify(res, null, 1));
const re = /permit|certif|c of o|inspect|case|solar|pool|demol|construct|building|accela|energov|develop|violation|septic|well/i;
console.log(name, 'services', svcs.length, 'layers', res.layers.length, 'token/err', res.errors.length, JSON.stringify(res.errors.slice(0, 12)));
for (const l of res.layers) if (re.test(l.name) || /permit|accela|energov|lis\b/i.test(l.service)) console.log('  ', l.service, l.id, l.name);
