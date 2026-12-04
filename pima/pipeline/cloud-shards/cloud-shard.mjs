// One cloud task: mine one shard of an approved permit plan, keeping its
// ledger in S3 so a stopped task resumes where it left off.
// Env: BUCKET, RUN (S3 prefix), PLAN_DIGEST, SHARD "<i>/<n>".
import { spawn } from "node:child_process";
import { createReadStream } from "node:fs";
import { mkdir, readdir, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { GetObjectCommand, ListObjectsV2Command, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";

const { BUCKET, RUN, PLAN_DIGEST, SHARD } = process.env;
const index = SHARD.split("/")[0];
const s3 = new S3Client({});
const inputs = "/work/in", runDir = "/work/run", shardPrefix = `${RUN}/shards/${index}/`;

async function download(key, file) {
  const { Body } = await s3.send(new GetObjectCommand({ Bucket: BUCKET, Key: key }));
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, Buffer.from(await Body.transformToByteArray()));
}

async function* keys(prefix) {
  let ContinuationToken;
  do {
    const page = await s3.send(new ListObjectsV2Command({ Bucket: BUCKET, Prefix: prefix, ContinuationToken }));
    for (const item of page.Contents ?? []) yield item.Key;
    ContinuationToken = page.NextContinuationToken;
  } while (ContinuationToken);
}

for (const name of ["plan.json", "properties.jsonl", "checkpoints.json"]) {
  await download(`${RUN}/inputs/${name}`, path.join(inputs, name));
}
// Earlier work for this shard (local receipts, or this task's last attempt).
let restored = 0;
for await (const key of keys(`${shardPrefix}_ledger/`)) {
  await download(key, path.join(runDir, key.slice(shardPrefix.length)));
  restored += 1;
}
console.log(JSON.stringify({ event: "shard_restored", shard: SHARD, restored }));

const sent = new Map();
async function push() {
  const walk = async (dir) => {
    for (const entry of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
      const file = path.join(dir, entry.name);
      if (entry.isDirectory()) { await walk(file); continue; }
      // The lease guard appears and vanishes between commits; never upload it.
      if (entry.name.includes(".tmp") || file.includes("lease-guard")) continue;
      const { mtimeMs, size } = await stat(file);
      const relative = path.relative(runDir, file);
      if (sent.get(relative) === `${mtimeMs}:${size}`) continue;
      await s3.send(new PutObjectCommand({ Bucket: BUCKET, Key: shardPrefix + relative, Body: createReadStream(file), ContentLength: size }));
      sent.set(relative, `${mtimeMs}:${size}`);
    }
  };
  await walk(runDir);
}
// Everything restored is already in S3.
await push();

const run = () => new Promise((resolve) => spawn("node", [
  "/app/bin/permit-backfill.mjs", "execute",
  "--plan", `${inputs}/plan.json`, "--approved-plan-sha256", PLAN_DIGEST,
  "--output", runDir, "--owner", `cloud-shard-${index}`,
  "--properties", `${inputs}/properties.jsonl`, "--checkpoints", `${inputs}/checkpoints.json`,
  "--approve-initial-backfill", "--concurrency", "1", "--lease-seconds", "900", "--shard", SHARD,
], { cwd: "/app", stdio: "inherit" }).on("exit", resolve));
let pushing = Promise.resolve();
const timer = setInterval(() => { pushing = pushing.then(push).catch((error) => console.error("push failed", error.message)); }, 300_000);
let code;
// A killed run resumes in place, so recovery does not depend on the watcher.
for (let attempt = 1; attempt <= 5 && (code = await run()) !== 0; attempt += 1) {
  console.log(JSON.stringify({ event: "shard_run_failed", shard: SHARD, attempt, exitCode: code }));
}
clearInterval(timer);
await pushing;
await push();
console.log(JSON.stringify({ event: "shard_finished", shard: SHARD, exitCode: code, files: sent.size }));
process.exit(code ?? 1);
