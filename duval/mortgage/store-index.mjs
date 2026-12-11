#!/usr/bin/env node
/**
 * Step 2 (Store / enrich), S3 half: merge each staged index.json (clerk + transaction)
 * into the private document store, per transaction-harvest.md §4.3.
 *
 *   PDF already stored (index.json has sha256/files): do not download. Back up the current
 *     index.json once to index-backups/<ST>/<county>/<year>/<instrument>/index.json, then write it back with `clerk` and
 *     `transaction` added; every original key is kept.
 *   PDF absent: download the whole document from Acclaim (/Image/DocumentPdfAllPages),
 *     store document.pdf and write the full index.json (downloader keys + clerk + transaction).
 *   Skip when the stored index.json already carries this clerk.parserVersion.
 *
 * Needs MORTGAGE_DOCUMENTS_BUCKET (or --bucket), AWS credentials for it (AWS_PROFILE) and ORACLE_RUNTIME for the
 * AWS SDK and the Acclaim PDF client. --dry-run reads S3 and prints the plan without writing.
 * Does not write the shared progress/<county>-<year>.json key (fleet counts).
 *
 * Usage: AWS_PROFILE=<profile> MORTGAGE_DOCUMENTS_BUCKET=<bucket> node store-index.mjs --run <dir> [--bucket <b>] [--region us-east-2] [--dry-run] [--no-download]
 */
import { createRequire } from "node:module";
import { readFileSync, readdirSync, statSync, appendFileSync } from "node:fs";
import { join, relative } from "node:path";
import { createHash } from "node:crypto";
import { backupKey } from "./s3-keys.mjs";

const args = Object.fromEntries(process.argv.slice(2).reduce((a, v, i, all) => (v.startsWith("--") ? [...a, [v.slice(2), all[i + 1]?.startsWith("--") || all[i + 1] === undefined ? "true" : all[i + 1]]] : a), []));
const run = args.run;
if (!run || !process.env.ORACLE_RUNTIME) throw new Error("--run and ORACLE_RUNTIME are required");
const bucket = args.bucket ?? process.env.MORTGAGE_DOCUMENTS_BUCKET;
if (!bucket) throw new Error("--bucket or MORTGAGE_DOCUMENTS_BUCKET is required (the team's mortgage documents bucket)");
const dryRun = args["dry-run"] === "true";
const allowDownload = args["no-download"] !== "true";
const require = createRequire(join(process.env.ORACLE_RUNTIME, "package.json"));
const { S3Client, GetObjectCommand, PutObjectCommand, HeadObjectCommand } = require("@aws-sdk/client-s3");
const s3 = new S3Client({ region: args.region ?? "us-east-2" });
const { createAcclaimSession } = await import(join(process.env.ORACLE_RUNTIME, "src/mortgage/acclaim.mjs"));
const acclaim = createAcclaimSession({ baseUrl: "https://or.duvalclerk.com", bookType: "OR" });

const stageRoot = join(run, "stage");
const walk = (d) => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : f === "index.json" ? [p] : []; });
const getJson = (Key) => s3.send(new GetObjectCommand({ Bucket: bucket, Key })).then(async (o) => JSON.parse(await o.Body.transformToString())).catch((e) => (e?.name === "NoSuchKey" || e?.$metadata?.httpStatusCode === 404 ? null : Promise.reject(e)));
const exists = (Key) => s3.send(new HeadObjectCommand({ Bucket: bucket, Key })).then(() => true).catch((e) => (e?.$metadata?.httpStatusCode === 404 ? false : Promise.reject(e)));
const put = (Key, Body, ContentType, sha) => s3.send(new PutObjectCommand({ Bucket: bucket, Key, Body, ContentType, ...(sha ? { ChecksumSHA256: Buffer.from(sha, "hex").toString("base64") } : {}) }));
const log = (o) => { const line = JSON.stringify({ t: new Date().toISOString(), ...o }); console.log(line); appendFileSync(join(run, "store.log.jsonl"), line + "\n"); };

const counts = { enriched: 0, downloaded: 0, skipped: 0, planned_enrich: 0, planned_download: 0, failed: 0 };
for (const file of walk(stageRoot).sort()) {
  const key = relative(stageRoot, file); // documents/FL/duval/<year>/<instrument>/index.json
  const prefix = key.replace(/\/index\.json$/, "");
  const staged = JSON.parse(readFileSync(file, "utf8"));
  try {
    const existing = await getJson(key);
    if (existing?.clerk?.parserVersion === staged.clerk.parserVersion) { counts.skipped++; continue; }
    if (existing?.sha256 || existing?.files) {
      if (dryRun) { counts.planned_enrich++; log({ plan: "enrich", key }); continue; }
      const backup = backupKey(key);
      if (!(await exists(backup))) await put(backup, JSON.stringify(existing, null, 2), "application/json");
      await put(key, JSON.stringify({ ...existing, clerk: staged.clerk, transaction: staged.transaction }, null, 2), "application/json");
      counts.enriched++; log({ event: "enriched", key });
      continue;
    }
    if (dryRun || !allowDownload) { counts.planned_download++; log({ plan: "download", key }); continue; }
    const started = Date.now();
    const { facts } = await acclaim.fetchDetails(staged.clerk.instrument);
    const pdf = await acclaim.fetchDocumentPdf(facts.transactionItemId);
    const digest = createHash("sha256").update(pdf.bytes).digest("hex");
    await put(`${prefix}/document.pdf`, pdf.bytes, "application/pdf", digest);
    const index = {
      requestIdentifier: `duval-or:${staged.clerk.instrument}`, county: "duval", state: "FL",
      instrumentNumber: staged.clerk.instrument, recordDate: staged.clerk.recordDateTime, docType: staged.clerk.docType,
      sourceUrl: pdf.url.replace(/\/Image\/DocumentPdfAllPages\/.*/, "/Image/DocumentPdfAllPages/<transactionItemId>"),
      objectKey: `${prefix}/document.pdf`, contentType: "application/pdf", bytes: pdf.bytes.byteLength,
      files: [{ key: `${prefix}/document.pdf`, bytes: pdf.bytes.byteLength, sha256: digest }], sha256: digest,
      fetchSeconds: Math.round((Date.now() - started) / 100) / 10, storedAt: new Date().toISOString(),
      clerk: staged.clerk, transaction: staged.transaction,
    };
    await put(key, JSON.stringify(index, null, 2), "application/json");
    counts.downloaded++; log({ event: "downloaded", key, bytes: index.bytes, seconds: index.fetchSeconds });
  } catch (e) {
    counts.failed++; log({ event: "failed", key, error: String(e?.message ?? e) });
    if (/HTTP 40[13]|HTTP 429/.test(String(e?.message))) { log({ event: "stop", reason: "portal refused" }); break; }
  }
}
log({ event: "store_complete", dryRun, ...counts });
