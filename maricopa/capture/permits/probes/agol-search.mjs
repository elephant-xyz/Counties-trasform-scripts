// node agol-search.mjs : ArcGIS Online item search (public sharing API) for permit-like layers inside the Maricopa County bounding box
import { createHash } from 'node:crypto';
import { writeFileSync, appendFileSync, mkdirSync } from 'node:fs';
const out = `${process.env.PERMITS_WORK_DIR}/source/agol-search/`; mkdirSync(out + 'files', { recursive: true });
const UA = 'county-repair-research/1.0 (permit coverage study; one request at a time)';
const terms = ['permit', 'permits', 'building permit', 'certificate of occupancy', 'solar', 'photovoltaic', 'demolition', 'pool permit', 'code enforcement', 'code case', 'septic', 'onsite wastewater', 'floodplain use permit', 'right of way permit', 'dust permit', 'construction activity', 'new construction', 'development activity', 'inspection', 'accela', 'energov', 'manufactured home', 'roofing', 'encroachment'];
const bbox = '-113.34,32.50,-111.03,34.05';
const seen = new Map();
for (const t of terms) {
  for (let start = 1; start && start <= 401; ) {
    const url = `https://www.arcgis.com/sharing/rest/search?f=json&num=100&start=${start}&q=${encodeURIComponent(`title:(${t}) AND (type:"Feature Service" OR type:"Map Service" OR type:"Table")`)}&bbox=${bbox}&sortField=numviews&sortOrder=desc`;
    const t0 = new Date().toISOString(); const res = await fetch(url, { headers: { 'user-agent': UA } }); const b = Buffer.from(await res.arrayBuffer());
    const sha = createHash('sha256').update(b).digest('hex'); const file = `files/${sha.slice(0, 10)}_${t.replace(/\W+/g, '_')}_${start}.json`; writeFileSync(out + file, b);
    appendFileSync(out + 'receipts.ndjson', JSON.stringify({ url, started_at: t0, fetched_at: new Date().toISOString(), status: res.status, bytes: b.length, sha256: sha, file }) + '\n');
    const j = JSON.parse(b); for (const r of j.results ?? []) if (!seen.has(r.id)) seen.set(r.id, { term: t, id: r.id, title: r.title, owner: r.owner, type: r.type, url: r.url, extent: r.extent, modified: new Date(r.modified).toISOString().slice(0, 10), views: r.numViews, snippet: (r.snippet ?? '').slice(0, 120) });
    start = j.nextStart > 0 ? j.nextStart : 0; await new Promise((r) => setTimeout(r, 1200));
  }
  console.error(t, seen.size);
}
writeFileSync(out + 'items.json', JSON.stringify([...seen.values()], null, 1));
