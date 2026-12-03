#!/usr/bin/env node
/**
 * Read back the store/enrich step (transaction-harvest.md §4.3) for a run: for every staged
 * index.json, the stored index.json keeps every original key of its backup, carries the
 * staged clerk and transaction sections, and no parcel decision leaked into it; the backup
 * sits at index-backups/<ST>/<county>/<year>/<instrument>/index.json and is the
 * pre-enrichment original. Prints counts only.
 *
 * Usage: AWS_PROFILE=<profile> MORTGAGE_DOCUMENTS_BUCKET=<bucket> ORACLE_RUNTIME=<runtime> node verify-store.mjs --run <dir>
 */
import { createRequire } from "node:module";
import { readdirSync, statSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { backupKey } from "./s3-keys.mjs";

const args = Object.fromEntries(process.argv.slice(2).reduce((a, v, i, all) => (v.startsWith("--") ? [...a, [v.slice(2), all[i + 1]]] : a), []));
const Bucket = args.bucket ?? process.env.MORTGAGE_DOCUMENTS_BUCKET;
if (!args.run || !Bucket || !process.env.ORACLE_RUNTIME) throw new Error("--run, MORTGAGE_DOCUMENTS_BUCKET and ORACLE_RUNTIME are required");
const require = createRequire(join(process.env.ORACLE_RUNTIME, "package.json"));
const { S3Client, GetObjectCommand } = require("@aws-sdk/client-s3");
const s3 = new S3Client({ region: args.region ?? "us-east-2" });
const get = async (Key) => JSON.parse(await (await s3.send(new GetObjectCommand({ Bucket, Key }))).Body.transformToString());
const stage = join(args.run, "stage");
const walk = (d) => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : f === "index.json" ? [p] : []; });
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const c = { checked: 0, originalKeysKept: 0, sha256Kept: 0, backupIsOriginal: 0, clerkMatches: 0, transactionMatches: 0, withClosingDeed: 0, withPin: 0, problems: [] };
for (const file of walk(stage).sort()) {
  const Key = relative(stage, file);
  const instrument = Key.split("/").at(-2);
  c.checked++;
  const staged = JSON.parse(readFileSync(file, "utf8"));
  const [live, backup] = await Promise.all([get(Key), get(backupKey(Key))]);
  if (Object.keys(backup).every((k) => same(live[k], backup[k]))) c.originalKeysKept++; else c.problems.push(`${instrument}: original key changed`);
  if (live.sha256 && live.sha256 === backup.sha256) c.sha256Kept++;
  if (!backup.clerk && !backup.transaction) c.backupIsOriginal++; else c.problems.push(`${instrument}: backup already enriched`);
  if (same(live.clerk, staged.clerk)) c.clerkMatches++;
  if (same(live.transaction, staged.transaction)) c.transactionMatches++;
  if (live.transaction.documents.some((d) => d.kind === "deed")) c.withClosingDeed++;
  if (live.clerk.parcelNumbers.length) c.withPin++;
  if (/"parcel"\s*:|propertyCid|property_cid/.test(JSON.stringify(live))) c.problems.push(`${instrument}: parcel decision in index.json`);
}
console.log(JSON.stringify(c, null, 1));
