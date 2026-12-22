#!/usr/bin/env node
// Maricopa County, AZ: turn the Assessor's free bulk files into the parquet tables transform.mjs reads.
//
// Inputs (repair/maricopa-az/source/, fetched by repair/maricopa-az/scripts/fetch-bulk.sh, one GET each of
// https://www.arcgis.com/sharing/rest/content/items/<item>/data with a receipt holding url + sha256):
//   Secured_Master.zip      Data/Secured_Master_BK{100..500}.txt  one row per parcel (FolioKey), pipe-delimited
//   Residential_Master.zip  Data/Residential_Master.txt           residential components, one row per parcel
//   Sales_Affidavits.zip    (a ZIP inside a ZIP) Data/Sales_Affidavits.txt: the LAST recorded sale affidavit per parcel
//   Parcels.zip             Parcels_All.shp (NAD83 HARN State Plane AZ Central, international feet), one polygon per APN
// Each ZIP's sha256 is checked against its receipt first.
//
// Cleaning (counted, nothing dropped silently): a record whose owner / grantee name holds a line break arrives
// as two physical lines; lines are joined while the field count is short of the header's. A record still of
// the wrong width is counted and skipped.
//
// Output: repair/maricopa-az/source/prepared/{secured,residential,sales,geom}.parquet + prepare.json.
// Usage: node transforms/maricopa-az/prepare.mjs <repair/maricopa-az dir>
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { once } from 'node:events';
import path from 'node:path';
import { DuckDBInstance } from '@duckdb/node-api';

const DIR = path.resolve(process.argv[2] ?? 'repair/maricopa-az');
const SRC = `${DIR}/source`, WORK = `${DIR}/work`, OUT = `${SRC}/prepared`;
mkdirSync(WORK, { recursive: true }); mkdirSync(OUT, { recursive: true });

const sha256File = async (f) => { const h = createHash('sha256'); for await (const b of createReadStream(f)) h.update(b); return h.digest('hex'); };
const receipts = {};
for (const z of ['Secured_Master.zip', 'Residential_Master.zip', 'Sales_Affidavits.zip', 'Parcels.zip']) {
  const r = JSON.parse(readFileSync(`${SRC}/${z}.receipt.json`, 'utf8'));
  const sha = await sha256File(`${SRC}/${z}`);
  if (sha !== r.sha256) throw new Error(`${z}: sha256 ${sha} does not match receipt ${r.sha256}`);
  const item = JSON.parse(readFileSync(`${SRC}/${z}.item.json`, 'utf8'));
  receipts[z] = { url: r.url, sha256: sha, bytes: r.bytes, fetched_at: r.fetched_at, item_modified: new Date(item.modified).toISOString() };
}

/** Stream members of a zip (or a zip inside a zip) and write one clean pipe file. */
async function clean(zip, members, outFile, inner = null) {
  const out = createWriteStream(outFile, { encoding: 'utf8' });
  const st = { files: members.length, rows: 0, joined_lines: 0, bad_width_skipped: 0, bad_examples: [] };
  let head = null;
  for (const m of members) {
    let src = zip;
    if (inner) { // nested zip: extract the inner zip once into work/
      const innerPath = `${WORK}/${inner}`;
      if (!existsSync(innerPath)) { const p = spawn('unzip', ['-o', '-q', zip, inner, '-d', WORK], { stdio: 'inherit' }); await once(p, 'close'); }
      src = innerPath;
    }
    const p = spawn('unzip', ['-p', src, m], { stdio: ['ignore', 'pipe', 'inherit'] });
    let fileHead = null; let pend = null;
    const emit = (v) => {
      if (v.length !== head.length) { st.bad_width_skipped++; if (st.bad_examples.length < 5) st.bad_examples.push(`${m}: ${v.length} fields: ${v.slice(0, 2).join('|').slice(0, 40)}`); return; }
      st.rows++; out.write(v.join('|') + '\n');
    };
    for await (const l of createInterface({ input: p.stdout.setEncoding('latin1'), crlfDelay: Infinity })) {
      if (fileHead === null) {
        fileHead = l.split('|');
        if (!head) { head = fileHead; out.write(head.join('|') + '\n'); }
        else if (fileHead.join('|') !== head.join('|')) throw new Error(`${m}: header differs from the first file`);
        continue;
      }
      if (!l && !pend) continue;
      const v = l.replace(/\t/g, ' ').split('|');
      if (pend) { // continuation of a record broken by a line break inside a field
        const merged = [...pend.slice(0, -1), `${pend[pend.length - 1]} ${v[0]}`, ...v.slice(1)];
        st.joined_lines++;
        if (merged.length < head.length) { pend = merged; continue; }
        pend = null; emit(merged); continue;
      }
      if (v.length < head.length) { pend = v; continue; }
      emit(v);
    }
    if (pend) emit(pend);
  }
  out.end(); await once(out, 'finish');
  return { header: head, ...st };
}

const stats = { sources: receipts };
stats.secured = await clean(`${SRC}/Secured_Master.zip`, [100, 200, 300, 400, 500].map((b) => `Data/Secured_Master_BK${b}.txt`), `${WORK}/secured.psv`);
stats.residential = await clean(`${SRC}/Residential_Master.zip`, ['Data/Residential_Master.txt'], `${WORK}/residential.psv`);
stats.sales = await clean(`${SRC}/Sales_Affidavits.zip`, ['Data/Sales_Affidavits.txt'], `${WORK}/sales.psv`, 'Sales_Affidavits.zip');
if (!existsSync(`${WORK}/parcels/Parcels_All.shp`)) { const p = spawn('unzip', ['-o', '-q', `${SRC}/Parcels.zip`, '-d', `${WORK}/parcels`], { stdio: 'inherit' }); await once(p, 'close'); }

const tmp = `${WORK}/duckdb-tmp`; mkdirSync(tmp, { recursive: true });
const db = await DuckDBInstance.create(':memory:', { memory_limit: '8GB', temp_directory: tmp, threads: '6' });
const c = await db.connect();
const run = (s) => c.run(s);
const one = async (s) => { const r = (await c.runAndReadAll(s)).getRowObjectsJS()[0]; for (const k in r) if (typeof r[k] === 'bigint') r[k] = Number(r[k]); return r; };
await run('LOAD spatial;');
const psv = (f) => `read_csv('${WORK}/${f}', delim='|', header=true, quote='', escape='', all_varchar=true, strict_mode=false)`;

// Secured: one row per parcel. A FolioKey on two rows keeps its first row (file order); counted.
await run(`create table s0 as select *, row_number() over () as rn from ${psv('secured.psv')}`);
await run(`create table secured as select * exclude (k) from (select *, row_number() over (partition by FolioKey order by rn) k from s0) where k = 1`);
stats.secured.distinct_parcels = (await one('select count(*) n from secured')).n;
stats.secured.repeated_keys_rows_not_used = stats.secured.rows - stats.secured.distinct_parcels;
await run(`copy (select * exclude (rn) from secured order by FolioKey) to '${OUT}/secured.parquet' (format parquet)`);

await run(`create table r0 as select *, row_number() over () as rn from ${psv('residential.psv')}`);
await run(`create table res as select * exclude (k) from (select *, row_number() over (partition by ParcelNumber order by rn) k from r0) where k = 1`);
stats.residential.distinct_parcels = (await one('select count(*) n from res')).n;
stats.residential.not_in_secured = (await one('select count(*) n from res where ParcelNumber not in (select FolioKey from secured)')).n;
await run(`copy (select * exclude (rn) from res order by ParcelNumber) to '${OUT}/residential.parquet' (format parquet)`);

await run(`create table sales as select *, row_number() over () as rn from ${psv('sales.psv')}`);
stats.sales.distinct_parcels = (await one('select count(distinct PARCELNUMBER) n from sales')).n;
stats.sales.not_in_secured = (await one('select count(*) n from sales where PARCELNUMBER not in (select FolioKey from secured)')).n;
const yr = await one(`select min(try_strptime(DEEDDATE_MMDDYYYY, '%m%d%Y'))::varchar lo, max(try_strptime(DEEDDATE_MMDDYYYY, '%m%d%Y'))::varchar hi from sales`);
stats.sales.deed_date_range = yr;
await run(`copy (select * from sales order by PARCELNUMBER, rn) to '${OUT}/sales.parquet' (format parquet)`);

// Geometry: polygons transformed to WGS84 (lon/lat order), as GeoJSON text.
await run(`create table geom as select APN, Floor, ST_AsGeoJSON(ST_Transform(geom, 'EPSG:2868', 'EPSG:4326', always_xy := true)) gj from ST_Read('${WORK}/parcels/Parcels_All.shp')`);
stats.geometry = await one(`select count(*) polygons, count(distinct APN) distinct_apn, count(*) filter (where APN in (select FolioKey from secured)) in_secured from geom`);
stats.geometry.secured_without_polygon = (await one('select count(*) n from secured where FolioKey not in (select APN from geom)')).n;
await run(`copy (select * from geom order by APN) to '${OUT}/geom.parquet' (format parquet)`);
c.closeSync?.();
rmSync(tmp, { recursive: true, force: true });
for (const f of ['secured.psv', 'residential.psv', 'sales.psv']) rmSync(`${WORK}/${f}`, { force: true });
stats.finished_at = new Date().toISOString();
writeFileSync(`${OUT}/prepare.json`, JSON.stringify(stats, null, 2) + '\n');
console.log(JSON.stringify(stats));
