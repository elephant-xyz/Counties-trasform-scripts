#!/usr/bin/env node
/**
 * One-time repair (2026-12-03): store-index.mjs first wrote its index.json backups under
 * index-backups/documents/FL/duval/... instead of index-backups/FL/duval/...
 * (transaction-harvest.md §4.3). Copy each backup of a run to the documented key,
 * byte for byte, and read it back. Never overwrites a backup already at the documented key
 * (reports whether it matches). Does not delete the misplaced copies.
 *
 * Usage: AWS_PROFILE=<profile> MORTGAGE_DOCUMENTS_BUCKET=<bucket> ORACLE_RUNTIME=<runtime> \
 *        node relocate-backups.mjs --run <dir> [--dry-run]
 */
import { createRequire } from "node:module";
import { readdirSync, statSync, appendFileSync } from "node:fs";
import { join, relative } from "node:path";
import { createHash } from "node:crypto";
import { backupKey, legacyBackupKey } from "./s3-keys.mjs";

const args = Object.fromEntries(process.argv.slice(2).reduce((a, v, i, all) => (v.startsWith("--") ? [...a, [v.slice(2), all[i + 1]?.startsWith("--") || all[i + 1] === undefined ? "true" : all[i + 1]]] : a), []));
const run = args.run;
const bucket = args.bucket ?? process.env.MORTGAGE_DOCUMENTS_BUCKET;
if (!run || !bucket || !process.env.ORACLE_RUNTIME) throw new Error("--run, MORTGAGE_DOCUMENTS_BUCKET and ORACLE_RUNTIME are required");
const dryRun = args["dry-run"] === "true";
const require = createRequire(join(process.env.ORACLE_RUNTIME, "package.json"));
const { S3Client, GetObjectCommand, PutObjectCommand } = require("@aws-sdk/client-s3");
const s3 = new S3Client({ region: args.region ?? "us-east-2" });
const sha = (b) => createHash("sha256").update(b).digest("hex");
const get = (Key) => s3.send(new GetObjectCommand({ Bucket: bucket, Key })).then(async (o) => Buffer.from(await o.Body.transformToByteArray())).catch((e) => (e?.name === "NoSuchKey" || e?.$metadata?.httpStatusCode === 404 ? null : Promise.reject(e)));
const log = (o) => { const line = JSON.stringify({ t: new Date().toISOString(), ...o }); console.log(line); appendFileSync(join(run, "relocate-backups.log.jsonl"), line + "\n"); };

const stageRoot = join(run, "stage");
const walk = (d) => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : f === "index.json" ? [p] : []; });
const counts = { copied: 0, planned: 0, already_same: 0, already_different: 0, no_legacy: 0, failed: 0 };
for (const file of walk(stageRoot).sort()) {
  const key = relative(stageRoot, file);
  const from = legacyBackupKey(key), to = backupKey(key);
  try {
    const legacy = await get(from);
    const current = await get(to);
    if (current) { const same = legacy && sha(current) === sha(legacy); counts[same ? "already_same" : "already_different"]++; log({ event: same ? "already_same" : "already_different", to }); continue; }
    if (!legacy) { counts.no_legacy++; log({ event: "no_legacy", from }); continue; }
    if (dryRun) { counts.planned++; continue; }
    const digest = sha(legacy);
    await s3.send(new PutObjectCommand({ Bucket: bucket, Key: to, Body: legacy, ContentType: "application/json", ChecksumSHA256: Buffer.from(digest, "hex").toString("base64") }));
    const back = await get(to);
    if (!back || sha(back) !== digest) throw new Error("read-back mismatch");
    counts.copied++;
  } catch (e) { counts.failed++; log({ event: "failed", key, error: String(e?.message ?? e) }); }
}
log({ event: "relocate_complete", dryRun, ...counts });
