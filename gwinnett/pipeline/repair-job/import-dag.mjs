#!/usr/bin/env node
// Import a local county CAR into our Filebase bucket as a pinned DAG, in bounded pieces, using
// Atlas's own transferArchiveFromCar (atlas-upstream/scripts, copied from elephant-xyz/atlas main,
// commit in atlas-upstream/UPSTREAM_COMMIT). A single dag/import of a large CAR is dropped by
// Filebase after ~6 min (Duval, 1.76 GB, 2026-11-08); pieces of 8 MB are not. The "gateway" here
// is the local file: the car path is served to transferArchiveFromCar instead of a download.
// Filebase keys come from the env (FILEBASE_ACCESS_KEY / _SECRET_KEY / _BUCKET), never printed.
//
// The pin is Atlas's pinRoot (atlas#130): a pinned import the Filebase proxy drops (504 after
// 60 min, 502, a reset) is not re-sent; pin/ls is polled until the pin deadline, and a root pin/ls
// lists is the success. A root already listed at the start is not imported again. Pin deadline:
//   ATLAS_PIN_MINUTES   from the first pinned send (default 360 here: an 8.9M-block archive's pin
//                       outlives the proxy's 60 minutes by hours)
//   ATLAS_DEADLINE      epoch ms by which this process must report (publish.mjs sets it from its own
//                       time limit); default now + IMPORT_HOURS (default 8)
// Resume: every shard Filebase confirmed is recorded in ATLAS_PROGRESS_DIR/<root>.json (default
// repair/<county>/upload-progress, from the car path) and is not sent again by the next attempt.
//
// Usage: node import-dag.mjs <county.car> <root cid>
// Last stdout line: {"root", "pinned": true, "bytes"} on success; {"root", "pinned": false, "error"}
// and exit 1 otherwise.
import { createReadStream, statSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { basename, dirname, resolve } from 'node:path';
import { Readable } from 'node:stream';
import { transferArchiveFromCar } from './atlas-upstream/scripts/transfer-roots.mjs';

/** Where shard progress for `car` is kept: repair/<county>/upload-progress for repair/<county>/convert-full/county.car. */
export function progressDirFor(car) {
  const d = dirname(resolve(car));
  return `${basename(d) === 'convert-full' ? dirname(d) : d}/upload-progress`;
}

/** The deps import-dag gives transferArchiveFromCar, from the env (tests pass their own `env` and `now`). */
export function importDeps(car, { env = process.env, now = Date.now() } = {}) {
  const hours = Number(env.IMPORT_HOURS ?? 8);
  return {
    parallel: Number(env.IMPORT_PARALLEL ?? 16),
    pinMs: Number(env.ATLAS_PIN_MINUTES ?? 360) * 60_000,
    deadline: Number(env.ATLAS_DEADLINE) || now + hours * 3_600_000,
    progressDir: env.ATLAS_PROGRESS_DIR || progressDirFor(car),
  };
}

/** Serve `car` as the one "gateway" response transferArchiveFromCar downloads. */
export const localCarFetch = (car) => {
  const size = statSync(car).size;
  return async () => new Response(Readable.toWeb(createReadStream(car)), { status: 200, headers: { 'content-length': String(size) } });
};

export async function importDag(car, root, { deps = {}, tmpParent = import.meta.dirname, log = console.log } = {}) {
  const tmp = await mkdtemp(`${tmpParent}/.import-dag-`);
  const d = { ...importDeps(car), ...deps };
  log(`pin deadline ${new Date(Math.min(d.deadline, Date.now() + d.pinMs)).toISOString()} at the latest; progress in ${d.progressDir}`);
  try {
    await transferArchiveFromCar(root, 'local-car-file', { gateways: ['http://local.invalid'], fetch: localCarFetch(car), tmp, log, ...d });
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
}

if (process.argv[1] === import.meta.filename) {
  const [car, root] = process.argv.slice(2);
  if (!car || !root) {
    console.error('usage: node import-dag.mjs <county.car> <root cid>');
    process.exit(2);
  }
  const stamp = (m) => console.log(`${new Date().toISOString().slice(11, 19)} ${m}`);
  try {
    await importDag(car, root, { log: stamp }); // ends with requirePinned: pin/ls lists the root
    stamp(`root ${root} pinned (listed by pin/ls recursive)`);
    console.log(JSON.stringify({ root, pinned: true, bytes: statSync(car).size }));
    process.exit(0); // an abandoned pinned import may still hold a socket
  } catch (e) {
    console.error(e.stack ?? e.message);
    console.log(JSON.stringify({ root, pinned: false, error: String(e.message).slice(0, 500) }));
    process.exit(1);
  }
}
