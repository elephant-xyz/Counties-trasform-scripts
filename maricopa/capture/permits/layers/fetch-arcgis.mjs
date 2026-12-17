// node fetch-arcgis.mjs <layerUrl> <outDir> [where] [outSR]
// Pages a public ArcGIS REST layer by OBJECTID ranges, one request at a time (>= 1.5 s apart).
// Writes <outDir>/layer.json, pages/NNNN.json (raw bodies), rows.ndjson.gz, receipts.ndjson, fetch.json
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync, appendFileSync, existsSync, readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
const [layer, out, where = '1=1', outSR = '4326'] = process.argv.slice(2);
const UA = 'county-repair-research/1.0 (permit coverage study; one request at a time)';
mkdirSync(`${out}/pages`, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function get(url, file) {
  for (let a = 1; ; a++) {
    const t0 = new Date().toISOString();
    try {
      const res = await fetch(url, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(300000) });
      const body = Buffer.from(await res.arrayBuffer());
      const rec = { url, started_at: t0, fetched_at: new Date().toISOString(), status: res.status, bytes: body.length, sha256: createHash('sha256').update(body).digest('hex'), file };
      appendFileSync(`${out}/receipts.ndjson`, JSON.stringify(rec) + '\n');
      await sleep(1500);
      if (res.status !== 200) throw new Error('HTTP ' + res.status);
      const j = JSON.parse(body.toString('utf8'));
      if (j.error) throw new Error(JSON.stringify(j.error));
      if (file) writeFileSync(`${out}/${file}`, body);
      return j;
    } catch (e) { if (a >= 4) throw e; console.log('retry', a, e.message); await sleep(15000 * a); }
  }
}
const meta = await get(`${layer}?f=json`, 'layer.json');
const oid = meta.objectIdField || meta.fields.find((f) => f.type === 'esriFieldTypeOID').name;
const idsUrl = `${layer}/query?where=${encodeURIComponent(where)}&returnIdsOnly=true&f=json`;
const ids = (await get(idsUrl, 'ids.json')).objectIds.sort((a, b) => a - b);
const per = Math.min(meta.maxRecordCount || 1000, 2000);
console.log(`${ids.length} ids, ${per} per page`);
const rows = [];
for (let i = 0, p = 0; i < ids.length; i += per, p++) {
  const lo = ids[i], hi = ids[Math.min(i + per, ids.length) - 1];
  // plain range when there is no filter (v5: some servers answer a challenge page to a '(1=1) AND ...' where clause)
  const w = where === '1=1' ? `${oid} BETWEEN ${lo} AND ${hi}` : `(${where}) AND ${oid}>=${lo} AND ${oid}<=${hi}`;
  const url = `${layer}/query?where=${encodeURIComponent(w)}&outFields=*&returnGeometry=true&outSR=${outSR}&f=json`;
  const name = `pages/${String(p).padStart(4, '0')}.json`;
  const j = existsSync(`${out}/${name}`) ? JSON.parse(readFileSync(`${out}/${name}`, 'utf8')) : await get(url, name);
  if (j.exceededTransferLimit) console.log('WARN exceededTransferLimit page', p);
  for (const f of j.features) rows.push(JSON.stringify({ request_url: url, attributes: f.attributes, geometry: f.geometry ?? null }));
  process.stdout.write(`\rpage ${p} rows ${rows.length}`);
}
writeFileSync(`${out}/rows.ndjson.gz`, gzipSync(rows.join('\n') + '\n'));
writeFileSync(`${out}/fetch.json`, JSON.stringify({ layer, where, outSR, ids: ids.length, rows: rows.length, finished_at: new Date().toISOString(), copyright: meta.copyrightText ?? null }, null, 1));
console.log(`\ndone ${rows.length}`);
