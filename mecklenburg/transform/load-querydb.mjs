#!/usr/bin/env node
// Internal reconciliation load (local Query DB only; never a publication source).
// Single writer per county (advisory lock), idempotent upserts on (source_system, source_record_key),
// folio = parcel request_identifier, content-aware watermark (path + sha256 of each capture manifest).
// Usage: DATABASE_URL=... node load-querydb.mjs <capture-root> <work-dir with permits.ndjson.gz, unjoined.ndjson.gz>
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { createHash, randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
const require = createRequire(`${process.cwd()}/`); const pg = require('pg');
const W = `${process.env.MECKLENBURG_WORK_DIR ?? (() => { throw new Error('set MECKLENBURG_WORK_DIR'); })()}/`; const [capRoot, work] = process.argv.slice(2);
const JUR = 'nc_mecklenburg'; const sha = (s) => createHash('sha256').update(s).digest('hex');
const db = new pg.Client({ connectionString: process.env.DATABASE_URL }); await db.connect();
const lock = (await db.query("select pg_try_advisory_lock(hashtext('oracle-loader:nc_mecklenburg')) as ok")).rows[0].ok;
if (!lock) { console.error('another writer holds the county lock'); process.exit(2); }
const ident = (await db.query("select current_database() as db, inet_server_addr()::text as addr, inet_server_port() as port, current_user as role")).rows[0];
const batch = async (sql, rows, size, cols) => { for (let i = 0; i < rows.length; i += size) { const part = rows.slice(i, i + size); const vals = []; const ph = part.map((r, k) => `(${r.map((v, j) => { vals.push(v); return `$${k * cols + j + 1}`; }).join(',')})`).join(','); await db.query(sql.replace('%V', ph), vals); } };
// parcels: the published county group's folios
const parcels = readFileSync(`${W}base/parcels.tsv`, 'utf8').split('\n').filter(Boolean).map((l) => l.split(' '));
await db.query('begin');
await batch(`insert into parcels (parcel_id, request_identifier, parcel_identifier, county_name, state_code, jurisdiction_key, source_payload, source_system, source_record_key, source_artifact_uri, loaded_at, created_at, updated_at)
  values %V on conflict (source_system, source_record_key) do update set updated_at = now()`,
  parcels.map(([p, , pcid]) => [randomUUID(), p, p, 'Mecklenburg', 'NC', JUR, JSON.stringify({ property_cid: pcid }), 'atlas_nc_mecklenburg_county', p, 'atlas:baguqeerauujzyet66rnrr7ebaiel5flyuzjtzet6ehddffvzirnq5tbfcgwa', new Date(), new Date(), new Date()]), 4000, 13);
await db.query('commit');
const pid = new Map((await db.query('select request_identifier, parcel_id from parcels where jurisdiction_key=$1', [JUR])).rows.map((r) => [r.request_identifier, r.parcel_id]));
// permits: published (carried) + added + valid unmatched
const lines = (f) => gunzipSync(readFileSync(f)).toString().split('\n').filter(Boolean).map((l) => JSON.parse(l));
const rows = [];
for (const r of lines(`${W}base/pi-index.ndjson.gz`)) for (const n of r.permits) rows.push({ sys: 'atlas_nc_mecklenburg_property_improvement', key: n, parcel: r.parcel, rec: { permit_number: n }, method: 'published_archive', uri: 'atlas:baguqeerawbm4c5p4enxwettb7xzhkrowxbhpeb6dekiercmd2lcqbmh5wafq' });
for (const r of lines(`${work}/permits.ndjson.gz`)) rows.push({ sys: `meckgis_${r.layer.toLowerCase()}`, key: `${r.record.permit_number}@${r.parcel}`, num: r.record.permit_number, parcel: r.parcel, rec: r.record, method: 'parcel_number_exact', uri: r.record.source_http_request.url });
for (const r of lines(`${work}/unjoined.ndjson.gz`)) rows.push({ sys: `meckgis_${r.layer.toLowerCase()}`, key: `${r.permit_number}@${r.parcel_number ?? ''}`, num: r.permit_number, parcel: null, rec: { permit_number: r.permit_number }, method: null, uri: r.request_url, payload: r });
await db.query('begin');
await batch(`insert into property_improvements (property_improvement_id, parcel_id, request_identifier, permit_number, improvement_type, improvement_status, improvement_action, permit_issue_date, completion_date, parcel_identifier, more_details, source_http_request, source_payload, source_system, source_record_key, source_record_hash, source_artifact_uri, loaded_at, created_at, updated_at, property_match_method, property_match_confidence)
  values %V on conflict (source_system, source_record_key) do update set parcel_id = excluded.parcel_id, improvement_type = excluded.improvement_type, improvement_status = excluded.improvement_status, improvement_action = excluded.improvement_action,
  permit_issue_date = excluded.permit_issue_date, completion_date = excluded.completion_date, source_record_hash = excluded.source_record_hash, property_match_method = excluded.property_match_method, updated_at = now()
  where property_improvements.source_record_hash is distinct from excluded.source_record_hash`,
  rows.map((r) => [randomUUID(), r.parcel ? pid.get(r.parcel) ?? null : null, r.num ?? r.key, r.num ?? r.key, r.rec.improvement_type ?? null, r.rec.improvement_status ?? null, r.rec.improvement_action ?? null, r.rec.permit_issue_date ?? null, r.rec.completion_date ?? null,
    r.parcel ?? r.payload?.parcel_number ?? null, '{}', r.rec.source_http_request ? JSON.stringify(r.rec.source_http_request) : null, JSON.stringify(r.payload ?? {}), r.sys, r.key, sha(JSON.stringify([r.rec, r.parcel])), r.uri, new Date(), new Date(), new Date(), r.method, r.method ? 'exact' : null]), 2500, 22);
await db.query('commit');
// watermark: every capture manifest by path + content hash
const wm = { county: JUR, track: 'permits', loaded_at: new Date().toISOString(), artifacts: [] };
for (const layer of ['AccelaAllPermits', 'BuildingPermits_Accela', 'BuildingPermits']) { const f = `${capRoot}/${layer}/manifest.ndjson`; if (existsSync(f)) wm.artifacts.push({ path: f, sha256: sha(readFileSync(f)), pages: readFileSync(f, 'utf8').split('\n').filter(Boolean).length }); }
for (const f of [`${work}/permits.ndjson.gz`, `${work}/unjoined.ndjson.gz`]) wm.artifacts.push({ path: f, sha256: sha(readFileSync(f)) });
const q = async (s) => (await db.query(s)).rows;
const counts = {
  parcels: (await q(`select count(*)::int n, count(distinct request_identifier)::int d from parcels where jurisdiction_key='${JUR}'`))[0],
  permits_by_source: await q(`select source_system, count(*)::int n, count(parcel_id)::int linked, (count(*)-count(parcel_id))::int valid_unlinked from property_improvements where source_system ~ 'mecklenburg|meckgis' group by 1 order by 1`),
  duplicate_source_keys: (await q(`select count(*)::int n from (select 1 from property_improvements where source_system ~ 'mecklenburg|meckgis' group by source_system, source_record_key having count(*)>1) x`))[0].n,
  same_permit_number_across_sources: (await q(`select count(*)::int n from (select 1 from property_improvements where source_system ~ 'mecklenburg|meckgis' group by permit_number having count(distinct source_system)>1) x`))[0].n,
};
wm.mergedCount = rows.length; wm.counts = counts;
await db.query(`insert into oracle_dataset_coverage (county, source, ingested_count, expected_count, first_loaded_at, last_loaded_at) values ($1,'permits',$2,null,now(),now()) on conflict (county, source) do update set ingested_count = excluded.ingested_count, last_loaded_at = now()`, [JUR, rows.length]);
mkdirSync(`${W}data/artifacts/permits/mecklenburg`, { recursive: true }); writeFileSync(`${W}data/artifacts/permits/mecklenburg/watermark.json`, JSON.stringify(wm, null, 1));
console.log(JSON.stringify({ destination: { database: ident.db, port: ident.port, role: ident.role, local: true }, loaded_rows: rows.length, ...counts, tombstones_consumed: 0 }, null, 1));
await db.end();
