// node scan-fields.mjs <name> [--org <services root of a hosted org>] : for candidate layers (from source/arcgis-crawl/<name>.json, or every layer of a hosted org),
// fetch layer metadata and report fields that look like permit attributes. 1 s apart, receipts in source/arcgis-crawl/receipts.ndjson
import { createHash } from 'node:crypto';
import { readFileSync, appendFileSync, writeFileSync, mkdirSync } from 'node:fs';
const a = process.argv.slice(2); const name = a[0]; const org = a.includes('--org') ? a[a.indexOf('--org') + 1] : null;
const out = `${process.env.PERMITS_WORK_DIR}/source/arcgis-crawl/`; mkdirSync(out, { recursive: true });
const UA = 'county-repair-research/1.0 (permit coverage study; one request at a time)';
const get = async (url) => { const t0 = new Date().toISOString(); try { const r = await fetch(url, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(60000) }); const b = Buffer.from(await r.arrayBuffer());
  appendFileSync(out + 'receipts.ndjson', JSON.stringify({ url, started_at: t0, fetched_at: new Date().toISOString(), status: r.status, bytes: b.length, sha256: createHash('sha256').update(b).digest('hex') }) + '\n'); await new Promise((r) => setTimeout(r, 1000)); return JSON.parse(b.toString('utf8')); } catch (e) { return { error: { message: e.message } }; } };
let cands = [];
if (org) { const top = await get(`${org}?f=json`); if (top.error) { console.log(name, 'ORG ERROR', JSON.stringify(top.error)); process.exit(0); }
  for (const s of top.services ?? []) { if (!/FeatureServer|MapServer/.test(s.type)) continue; const j = await get(`${s.url ?? `${org}/${s.name}/${s.type}`}?f=json`); if (j.error) continue; for (const l of [...(j.layers ?? []), ...(j.tables ?? [])]) cands.push({ url: `${s.url ?? `${org}/${s.name}/${s.type}`}/${l.id}`, label: `${s.name}/${l.id} ${l.name}` }); }
  console.log(name, 'services', (top.services ?? []).length, 'layers', cands.length);
} else { const j = JSON.parse(readFileSync(out + name + '.json', 'utf8')); const re = /build|address|addr|parcel|lot|unit|meter|struct|permit|resid|subdiv|develop|construct|co\b|certif/i; const seen = new Set();
  for (const l of j.layers) { if (!re.test(l.name) || /label|anno|footprint_?line|boundary|district|zone/i.test(l.name)) continue; const k = l.service.replace(/\/(Map|Feature)Server$/, '') + '|' + l.name; if (seen.has(k)) continue; seen.add(k); cands.push({ url: `${j.root}/${l.service}/${l.id}`, label: `${l.service}/${l.id} ${l.name}` }); }
  if (cands.length > 250) cands = cands.slice(0, 250); console.log(name, 'candidate layers', cands.length); }
const fre = /permit|c_?of_?o|cofo|certif|issue|final|complet|inspect|case_?n|bldg_?p|year_?built|yr_?built/i; const hits = [];
for (const c of cands) { const j = await get(`${c.url}?f=json`); if (j.error || !j.fields) continue; const f = j.fields.map((x) => x.name).filter((x) => fre.test(x)); if (f.length) { hits.push({ ...c, fields: f }); console.log('  ', c.label, '|', f.join(',')); } }
writeFileSync(out + name + '.fieldhits.json', JSON.stringify(hits, null, 1));
