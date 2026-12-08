/**
 * Inputs of the transform: the enriched index.json files (mortgage-transform.md §1).
 *   S3 (the documented input): s3://<MORTGAGE_DOCUMENTS_BUCKET>/documents/FL/duval/<year>/<instrument>/index.json
 *   Directory (offline replay and tests): any tree of index.json files.
 * Each entry carries the sha256 of the exact bytes read, recorded in the link files.
 */
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { join, relative } from "node:path";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { indexKey } from "./s3-keys.mjs";

const sha = (s) => createHash("sha256").update(s).digest("hex");

/** "a,b", a newline list file, or a sample.json ({ instruments: [...] }) -> instruments. */
export function instrumentList(spec) {
  if (!spec) return null;
  if (existsSync(spec)) {
    const text = readFileSync(spec, "utf8");
    try { const j = JSON.parse(text); return (Array.isArray(j) ? j : j.instruments).map(String); } catch { return text.split(/\s+/).filter(Boolean); }
  }
  return String(spec).split(",").map((s) => s.trim()).filter(Boolean);
}

function fromDir(indexDir) {
  const walk = (d) => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : f === "index.json" ? [p] : []; });
  return walk(indexDir).map((file) => { const text = readFileSync(file, "utf8"); return { source: `file:${relative(indexDir, file)}`, sha256: sha(text), index: JSON.parse(text) }; });
}

/** GET one object as text; transient network errors are retried 6 times (2 s .. 64 s apart). */
async function getText(s3, GetObjectCommand, Bucket, Key) {
  for (let attempt = 1; ; attempt++) {
    try {
      const abortSignal = AbortSignal.timeout(60_000); // a stalled connection is retried, not waited on
      const obj = await s3.send(new GetObjectCommand({ Bucket, Key }), { abortSignal });
      return await obj.Body.transformToString();
    } catch (e) {
      if (e?.name === "NoSuchKey") throw new Error(`missing input ${Key}`);
      if (attempt > 6) throw e;
      process.stderr.write(`${new Date().toISOString()} retry ${attempt} ${Key}: ${e?.code ?? e?.name ?? e}\n`);
      await new Promise((r) => setTimeout(r, 1000 * 2 ** attempt));
    }
  }
}

async function fromS3({ bucket, instruments, year, region, runtime, concurrency = 8 }) {
  if (!runtime) throw new Error("ORACLE_RUNTIME is required to read S3 (AWS SDK)");
  const require = createRequire(join(runtime, "package.json"));
  const { S3Client, GetObjectCommand, ListObjectsV2Command } = require("@aws-sdk/client-s3");
  const s3 = new S3Client({ region });
  let keys;
  // Duval instrument numbers start with the record year (2026126093), the year in the key.
  if (instruments) keys = instruments.map((i) => indexKey(year ?? i.slice(0, 4), i));
  else {
    keys = [];
    const Prefix = year ? `documents/FL/duval/${year}/` : "documents/FL/duval/";
    let ContinuationToken;
    do {
      const page = await s3.send(new ListObjectsV2Command({ Bucket: bucket, Prefix, ContinuationToken }), { abortSignal: AbortSignal.timeout(60_000) });
      for (const o of page.Contents ?? []) if (o.Key.endsWith("/index.json")) keys.push(o.Key);
      ContinuationToken = page.IsTruncated ? page.NextContinuationToken : undefined;
    } while (ContinuationToken);
  }
  const out = new Array(keys.length);
  let next = 0, done = 0;
  await Promise.all(Array.from({ length: Math.min(concurrency, keys.length) }, async () => {
    while (next < keys.length) {
      const i = next++;
      const text = await getText(s3, GetObjectCommand, bucket, keys[i]);
      out[i] = { source: `s3:${keys[i]}`, sha256: sha(text), index: JSON.parse(text) };
      if (++done % 10000 === 0) process.stderr.write(`${new Date().toISOString()} read ${done}/${keys.length} index.json\n`);
    }
  }));
  return out;
}

/** Load, keep only enriched files (with a clerk section), sorted by key. */
export async function loadIndexes({ indexDir, s3Bucket, instruments, year, region = "us-east-2", runtime = process.env.ORACLE_RUNTIME, concurrency = 8 }) {
  const all = indexDir ? fromDir(indexDir) : await fromS3({ bucket: s3Bucket, instruments, year, region, runtime, concurrency });
  const enriched = all.filter((e) => e.index?.clerk);
  if (instruments && enriched.length !== instruments.length) throw new Error(`${instruments.length - enriched.length} requested instruments have no enriched index.json`);
  const key = (e) => e.source.replace(/^(s3:documents\/|file:)/, "");
  return { entries: enriched.sort((a, b) => key(a).localeCompare(key(b))), notEnriched: all.length - enriched.length };
}
