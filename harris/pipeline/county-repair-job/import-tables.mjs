#!/usr/bin/env node
// Pin a county's tables.car (the CountyTables block) on Filebase after `elephant-cli upload <tables>`
// failed on it. The CLI imports tables.car with fetch, which gives up when headers take over
// 5 minutes; pinning it makes Filebase walk the linked archive (Duval: 4.95M blocks), which takes
// longer.
//
// IMPORT_TABLES_VIA=s3 (the default) runs Atlas's transferTablesViaS3 (atlas#131): the tables block
// (from the local tables.car) and every Parquet part (exported from the gateway by its own CID) go
// into one CAR, uploaded through Filebase's S3 endpoint with the metadata import=car to
// FILEBASE_BUCKET under import/<ST>-<county>-<group>-tables-<root>.car (IMPORT_COUNTY=ST/county and
// IMPORT_GROUP, set by publish.mjs), and pin/ls must list the root. Its county_root is the archive,
// which publish.mjs has pinned in the bucket first. If that CAR does not pin within
// ATLAS_TABLES_PIN_MINUTES (default 30), it is sent again with the archive's blocks, streamed from
// the local county.car (<tables dir>/../county.car, or IMPORT_COUNTY_CAR). S3 endpoint and region:
// FILEBASE_S3_ENDPOINT or FILEBASE_ENDPOINT (default https://s3.filebase.com), FILEBASE_REGION.
// That replaced the RPC path after 2026-11-13: roots pinned by RPC dag/import were left with no pin
// record at all, while every root uploaded with import=car pinned within seconds.
//
// IMPORT_TABLES_VIA=rpc runs Atlas's own transferTables (atlas-upstream/scripts, atlas#130):
//   - every Parquet part is exported from the gateway as CAR by its own CID (the tables block is
//     served from the local tables.car, since Filebase may not hold it yet) and imported with
//     dag/import, each import required to store exactly the blocks the CAR carried;
//   - then the tables block is imported pinned, by Atlas's pinRoot: a pinned import the Filebase
//     proxy drops (504/502/reset) is not re-sent, pin/ls is polled until the pin deadline, and a
//     root pin/ls lists is the success. A root already listed is not imported again.
// Pin deadline: ATLAS_PIN_MINUTES (default 300) from the first pinned send, or ATLAS_DEADLINE
// (epoch ms, set by publish.mjs; default now + IMPORT_HOURS, default 8) when that comes first.
// Resume: every part Filebase confirmed is recorded in ATLAS_PROGRESS_DIR/<tables root>.json
// (default <dir of out json>/upload-progress) and not sent again.
//
// <out json> (the CLI's upload-tables.json shape) is written only once pin/ls lists the root, with
// pinned: true. Otherwise it is left as it was, the last stdout line is {"pinned": false, ...}
// and the exit code is 1: publish.mjs never opens a PR on a tables root that is not pinned.
// Usage: node import-tables.mjs <tables dir> <county root> <out json>
import { createReadStream, existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { Readable } from 'node:stream';
import { CarReader } from '@ipld/car';
import { decode } from '@ipld/dag-json';
import { CID } from 'multiformats/cid';
import { transferTables, transferTablesViaS3 } from './atlas-upstream/scripts/transfer-roots.mjs';
import { filebaseS3 } from './atlas-upstream/scripts/s3.mjs';

/** The path a full tables CAR asks the "gateway" for to get the local county.car. */
export const LOCAL_COUNTY_CAR = 'local-county-car';
import { gatewayList, withGatewayToken } from './atlas-upstream/scripts/gateways.mjs';

/** The CountyTables block of `<dir>/tables.car`, checked against `countyRoot`: { root, bytes, tables, parts: Map(path -> part cid) }. */
export async function readTables(dir, countyRoot) {
  const reader = await CarReader.fromBytes(readFileSync(`${dir}/tables.car`));
  const [root] = (await reader.getRoots()).map(String);
  const block = await reader.get(CID.parse(root));
  if (!block) throw new Error(`${dir}/tables.car lacks its root block ${root}`);
  const tables = decode(block.bytes);
  if (tables.label !== 'CountyTables' || !tables.tables) throw new Error(`${root} is not a CountyTables block`);
  if (String(tables.county_root) !== countyRoot) throw new Error(`county_root ${tables.county_root} != ${countyRoot}`);
  // The paths transferTables asks the gateway for, each mapped to the part's own CID.
  const parts = new Map();
  for (const name of Object.keys(tables.tables)) tables.tables[name].parts.forEach((p, i) => parts.set(`${root}/tables/${name}/parts/${i}/cid`, String(p.cid)));
  return { root, bytes: block.bytes, tables, parts };
}

/**
 * A gateway fetch for transferTables: the tables block from the local file, and each part by its
 * own CID (`<part>?format=car`) instead of by path through a tables block the gateway may not have.
 */
export function tablesFetch({ root, bytes, parts }, upstream = withGatewayToken(), countyCar) {
  return async (url, init) => {
    const u = new URL(url);
    const path = decodeURIComponent(u.pathname.replace(/^\/ipfs\//, ''));
    if (path === root && u.searchParams.get('format') === 'raw') return new Response(bytes, { status: 200 });
    if (path === LOCAL_COUNTY_CAR && countyCar) return new Response(Readable.toWeb(createReadStream(countyCar)), { status: 200, headers: { 'content-length': String(statSync(countyCar).size) } });
    const part = parts.get(path);
    return upstream(part ? `${u.origin}/ipfs/${part}${u.search}` : url, init);
  };
}

export function tablesDeps(out, { env = process.env, now = Date.now() } = {}) {
  return {
    pinMs: Number(env.ATLAS_PIN_MINUTES ?? 300) * 60_000,
    deadline: Number(env.ATLAS_DEADLINE) || now + Number(env.IMPORT_HOURS ?? 8) * 3_600_000,
    progressDir: env.ATLAS_PROGRESS_DIR || `${dirname(resolve(out))}/upload-progress`,
    gateways: gatewayList(env),
  };
}

/** The local county.car next to the tables dir (repair/<county>/convert-full/{tables,county.car}), or IMPORT_COUNTY_CAR. */
export function countyCarFor(dir, env = process.env) {
  const car = env.IMPORT_COUNTY_CAR || join(dirname(resolve(dir)), 'county.car');
  return existsSync(car) ? car : undefined;
}

/** The S3 import target for transferTablesViaS3 (it names the object import/<ST>-<county>-<group>-tables-<root>.car). */
export function s3Target(root, dir, env = process.env) {
  const slug = basename(dirname(dirname(resolve(dir)))); // repair/<slug>/convert-full/tables
  return { county: env.IMPORT_COUNTY || `repair/${slug}`, group: env.IMPORT_GROUP || 'county', key: `${env.IMPORT_GROUP || 'county'}.tables`, kind: 'tables', cid: root, ...(countyCarFor(dir, env) ? { archiveCar: LOCAL_COUNTY_CAR } : {}) };
}

/** Transfer and pin the tables root; resolves with the upload-tables.json record (pinned: true) once pin/ls lists it. */
export async function importTables(dir, countyRoot, out, { deps = {}, log = console.log, upstream, env = process.env } = {}) {
  const t = await readTables(dir, countyRoot);
  const via = env.IMPORT_TABLES_VIA || 's3';
  log(`tables ${t.root}: ${t.parts.size} part(s), county_root ${countyRoot}, via ${via}`);
  const d = { ...tablesDeps(out, { env }), ...deps };
  const fetch = tablesFetch(t, upstream, countyCarFor(dir, env));
  let how;
  if (via === 's3') {
    const target = s3Target(t.root, dir, env);
    const s3 = d.s3 ?? filebaseS3({ ...env, FILEBASE_S3_ENDPOINT: env.FILEBASE_S3_ENDPOINT || env.FILEBASE_ENDPOINT }, { log });
    await transferTablesViaS3(target, { fetch, log, bucket: env.FILEBASE_BUCKET, ...d, s3 }); // ends with requirePinned: pin/ls lists the root
    how = `import-tables.mjs (atlas transferTablesViaS3: S3 import=car, ${target.county} ${target.group})`;
  } else if (via === 'rpc') {
    await transferTables(t.root, { fetch, log, ...d }); // ends with requirePinned: pin/ls lists the root
    how = 'import-tables.mjs (atlas transferTables)';
  } else throw new Error(`IMPORT_TABLES_VIA must be s3 or rpc, not ${JSON.stringify(via)}`);
  const record = { api: 'https://rpc.filebase.io', root: t.root, countyRoot, parts: t.parts.size, gatewayUrl: `https://ipfs.filebase.io/ipfs/${t.root}`, uploadedAt: new Date().toISOString(), via: how, pinned: true };
  writeFileSync(out, JSON.stringify(record, null, 2) + '\n');
  return record;
}

if (process.argv[1] === import.meta.filename) {
  const [dir, countyRoot, out] = process.argv.slice(2);
  if (!dir || !countyRoot || !out) {
    console.error('usage: node import-tables.mjs <tables dir> <county root> <out json>');
    process.exit(2);
  }
  const stamp = (m) => console.log(`${new Date().toISOString().slice(11, 19)} ${m}`);
  try {
    const r = await importTables(dir, countyRoot, out, { log: stamp });
    stamp(`pinned ${r.root} recursively (listed by pin/ls); wrote ${out}`);
    console.log(JSON.stringify({ root: r.root, pinned: true }));
    process.exit(0);
  } catch (e) {
    console.error(e.stack ?? e.message);
    console.log(JSON.stringify({ pinned: false, error: String(e.message).slice(0, 500) }));
    process.exit(1);
  }
}
