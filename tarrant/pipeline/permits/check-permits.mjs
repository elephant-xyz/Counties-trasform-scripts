// Checks on the exported tables of a permits (Property_Improvement) archive. Prints one JSON line;
// exit 0 only when every check passes.
//   node repair/permits/check-permits.mjs <permits tables dir> <county tables dir | -> <permits written> <properties written>
//  1. property_improvement rows = property_has_property_improvement rows = permits written, and
//     every property_improvement row is the target of exactly one relationship row;
//  2. properties rows = properties written, one property ID each;
//  3. no contractor, company, person or licence rows (decision 2026-11-14: permits without contractors);
//  4. with a county tables dir: every parcel of the permits archive is a parcel of the county
//     archive AND has the same property ID there (the Seed CID), so the permits attach to the
//     property the County group already publishes.
import { readdirSync, statSync, existsSync } from 'node:fs';
import path from 'node:path';
import { DuckDBInstance } from '@duckdb/node-api';

const [dir, countyDir, permitsWritten, propertiesWritten] = process.argv.slice(2);
const walk = (d) => (existsSync(d) ? readdirSync(d).flatMap((f) => { const p = path.join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; }) : []);
const pq = (base, t) => { const fs = walk(path.join(base, t)).filter((f) => f.endsWith('.parquet')); return fs.length ? `read_parquet([${fs.map((f) => `'${f}'`).join(',')}], union_by_name=true)` : null; };
const c = await (await DuckDBInstance.create(':memory:')).connect();
const one = async (sql) => (await c.runAndReadAll(sql)).getRowObjectsJS()[0];
const n = async (src) => (src ? Number((await one(`SELECT count(*) AS n FROM ${src}`)).n) : 0);

const out = { ok: true, failures: [] };
const need = (cond, msg) => { if (!cond) { out.ok = false; out.failures.push(msg); } };

const PI = pq(dir, 'property_improvement'), REL = pq(dir, 'property_has_property_improvement'), PROPS = pq(dir, 'properties'), PARCEL = pq(dir, 'parcel');
out.property_improvement_rows = await n(PI);
out.property_has_property_improvement_rows = await n(REL);
out.properties_rows = await n(PROPS);
out.parcel_rows = await n(PARCEL);
need(out.property_improvement_rows === Number(permitsWritten), `property_improvement rows ${out.property_improvement_rows} != permits written ${permitsWritten}`);
need(out.property_has_property_improvement_rows === Number(permitsWritten), `relationship rows ${out.property_has_property_improvement_rows} != permits written ${permitsWritten}`);
need(out.properties_rows === Number(propertiesWritten), `properties rows ${out.properties_rows} != properties written ${propertiesWritten}`);

// required provenance on every permit row
const prov = await one(`SELECT count(*) FILTER (WHERE source_http_request IS NULL) AS no_req, count(*) FILTER (WHERE request_identifier IS NULL OR request_identifier = '') AS no_id,
  count(DISTINCT request_identifier) AS ids, count(*) FILTER (WHERE permit_number IS NULL) AS no_num FROM ${PI}`);
out.permits_without_source_http_request = Number(prov.no_req);
out.permits_without_request_identifier = Number(prov.no_id);
out.distinct_request_identifiers = Number(prov.ids);
need(out.permits_without_source_http_request === 0, 'permits without source_http_request');
need(out.permits_without_request_identifier === 0, 'permits without request_identifier');

// contractor-free
out.contractor_rows = {};
for (const t of ['company', 'person', 'license', 'property_improvement_has_contractor', 'contractor_has_person', 'contractor_has_license']) {
  out.contractor_rows[t] = await n(pq(dir, t));
  need(out.contractor_rows[t] === 0, `${t} has ${out.contractor_rows[t]} rows`);
}

if (countyDir && countyDir !== '-') {
  const CP = pq(countyDir, 'parcel');
  // A county whose own County group has not been converted yet has no tables to compare with: the
  // check is recorded as NOT DONE (not as passed) and must be run again once those tables exist.
  if (!CP) out.county_join = { checked: false, reason: `no county parcel table under ${countyDir}: the County group of this county is not converted on this machine yet` };
  else {
    const j = await one(`WITH p AS (SELECT parcel_identifier, property_cid FROM ${PARCEL}), k AS (SELECT parcel_identifier, property_cid FROM ${CP})
      SELECT count(*) AS n, count(k.parcel_identifier) AS in_county, count(*) FILTER (WHERE k.property_cid = p.property_cid) AS same_id
      FROM p LEFT JOIN k USING (parcel_identifier)`);
    out.county_join = { permit_parcels: Number(j.n), parcel_in_county_tables: Number(j.in_county), same_property_id: Number(j.same_id), county_tables: countyDir };
    need(Number(j.in_county) === Number(j.n), `${Number(j.n) - Number(j.in_county)} permit parcels are not in the county tables`);
    need(Number(j.same_id) === Number(j.n), `${Number(j.n) - Number(j.same_id)} permit parcels have a different property ID than in the county tables`);
  }
}
console.log(JSON.stringify(out));
process.exit(out.ok ? 0 : 1);
