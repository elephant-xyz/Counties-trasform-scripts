#!/usr/bin/env node
// Publish stage of the repair job: a full conversion that passed every check becomes a
// draft Atlas PR. Follows the Atlas README publishing flow:
//   1. elephant-cli upload county.car   -> CountyIndex root (cid), via Filebase RPC
//   2. elephant-cli upload tables/      -> CountyTables root (tables)
//   3. add county.car as ONE file       -> car (Atlas #90: validate fetches it in one request,
//                                          avoiding the gateway timeouts seen on #97/#99/#100)
//   4. write counties/<ST>/<county>.json on branch repair/<st>-<county> from current main,
//      commit, push, open a DRAFT PR (code owners approve and merge)
// Dry run by default: prints the plan and the page with placeholder roots. --apply does it.
// PUBLISH_PR chooses who opens the pull request (step 4):
//   token (default)  as before: commit, push and `gh pr create --draft` with the GitHub token in the environment
//   connect          no commit, no push, no gh and no token: uploads, pins and checks as before, reads the page on
//                    Atlas main from the anonymous clone, and returns `pr_request`, the request_payload of Connect's
//                    github-open-draft-pull-request job (branch, base, title, body, files with their whole content).
//                    The caller (the System flow's OpenAtlasPr step) starts that job. Not with PUBLISH_BATCH.
// Filebase keys come from the file named by FILEBASE_ENV_FILE and are passed only to child
// processes; they are never printed.
//
// Time limit: PUBLISH_HOURS (default 10) for the whole --apply run. Every child process is killed
// when it runs past what is left of it, and the uploaders (import-dag.mjs, import-tables.mjs) are
// told ATLAS_DEADLINE (15 min before the end) so a pin still pending reports instead of being killed.
// Progress: each long child (uploads, pins, the S3 copy) writes its stdout and stderr to
// repair/<county>/publish-<step>.log as it runs (appended, one header per attempt).
// Resume: shards and Parquet parts Filebase confirmed are recorded in repair/<county>/upload-progress
// and not sent again by the next run.
// No PR is opened unless pin/ls lists the archive and the tables root (PUBLISH_PIN_CHECK=0 skips the
// final pin/ls check, never the `pinned: false` refusal).
//
// Pinning large archives (S3 import=car, 2026-11-13): roots pinned by RPC dag/import were left with no
// pin record at all, while every root uploaded through S3 with the metadata import=car was pinned
// within seconds (Chester: 18.5 min upload, pinned 3 s later; a server-side copy with import=car
// pinned King in 2 s). So a large archive is pinned like this:
//   a. the single-file car goes up as before to <ST>-<county>-county.car (plain object: its CID is
//      the file's, which the page's `car` must be);
//   b. it is copied server-side to import/<ST>-<county>-county-<root>.car with import=car and
//      atlas-root=<root> (an upload of the local file with that metadata if the copy fails), unless
//      that object already holds this root and has not failed to pin;
//   c. pin/ls must list the root within PUBLISH_S3_PIN_MINUTES (default 30); then import-dag is
//      skipped. Otherwise import-dag.mjs (the RPC path) runs as before. PUBLISH_S3_IMPORT=0 skips a-c.
// Tables of a large archive: import-tables.mjs, which now pins by S3 import=car too.
// AWS CLI: AWS_CLI, else ~/Library/Python/3.9/bin/aws when it exists (not on PATH in every shell),
// else `aws` on PATH.
//
// Usage: node publish.mjs <county> [--apply]
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync, statSync, mkdirSync, openSync, closeSync, appendFileSync } from 'node:fs';
import { dirname } from 'node:path';

const HERE = import.meta.dirname;
const ATLAS = 'elephant-xyz/atlas';
// Mac defaults below; the command image (bin/repair-command.mjs) sets every one of these by environment.
const ATLAS_DIR = process.env.ATLAS_DIR; // has the `upstream` remote; per-county worktrees hang off it
const ATLAS_WORKTREES = process.env.ATLAS_WORKTREES;
// repair/<county>/ (convert-full.json, upload records, publish logs) lives here
const REPAIR_DIR = process.env.REPAIR_DIR ?? `${HERE}/repair`;
const CLI = process.env.ELEPHANT_CLI ?? 'elephant-cli';
const ENV_FILE = process.env.FILEBASE_ENV_FILE; // file that exports the three FILEBASE_* variables; never committed
const LARGE_BYTES = Number(process.env.PUBLISH_LARGE_MB ?? 500) * 1024 * 1024;
const ME = process.env.ATLAS_GIT_USER, EMAIL = process.env.ATLAS_GIT_EMAIL;

/** Who opens the Atlas pull request: this script with a GitHub token, or the caller through Connect's GitHub App flow. */
export const PR_ROUTES = ['token', 'connect'];
export function prRoute(env = process.env) {
  const route = env.PUBLISH_PR || 'token';
  if (!PR_ROUTES.includes(route)) throw new Error(`PUBLISH_PR must be one of ${PR_ROUTES.join(', ')}, got ${JSON.stringify(route)}`);
  return route;
}

// What Connect's github-open-draft-pull-request flow accepts (prismteam-ai/connect-atlas, the flow's `parameters`).
const CONNECT_BRANCH = /^repair\/[A-Za-z0-9]+([._-][A-Za-z0-9]+)*$/;
const CONNECT_PATH = /^counties\/[A-Za-z0-9_-][A-Za-z0-9._-]*(\/[A-Za-z0-9_-][A-Za-z0-9._-]*)*$/;
// The request travels in the command's result.json, which Transform caps at 60 KiB; the rest of the result is under 2 KiB.
export const PR_REQUEST_MAX_BYTES = 48 * 1024;

/** The pull request's title and body, the same on both routes. */
export function prText({ state, county, conv, root, tablesRoot, carCid }) {
  return {
    title: `Publish ${state} ${county} county`,
    body: `County archive built by the county repair job from candidate submission ${conv.submission}.\n\n- properties: ${conv.stages.transform.properties}\n- archive root: \`${root}\`\n- tables root: \`${tablesRoot}\`\n${carCid ? `- single-file car: \`${carCid}\`\n` : '- archive DAG imported shard by shard into Filebase and pinned (no single-file car: too large for one request)\n'}- every record carries its source request (\`source_http_request\` + \`request_identifier\`)\n- local checks: sample validate against the live lexicon, export-tables, one property ID per property row (full archive validated by Atlas)\n\n🤖 Generated with [Claude Code](https://claude.com/claude-code)`,
  };
}

/**
 * The request_payload of Connect's github-open-draft-pull-request job for one page: Connect rebuilds the branch as
 * main plus exactly these files, so the page is sent whole (pretty JSON and a newline, as Atlas keeps it). Throws
 * when Connect would refuse it, or when it is too large to return in the command result.
 */
export function prRequest({ branch, title, body, page, json }) {
  const content = JSON.stringify(json, null, 2) + '\n';
  const request = { branch, base: 'main', title, body, files: [{ path: page, mode: '100644', type: 'blob', content }] };
  const problems = [
    ...(CONNECT_BRANCH.test(branch) && branch.length <= 100 ? [] : [`branch ${branch} is not repair/<letters, digits, single . _ ->`]),
    ...(CONNECT_PATH.test(page) && page.length <= 200 ? [] : [`page ${page} is not a plain path under counties/`]),
    ...(title.length >= 1 && title.length <= 256 ? [] : [`title has ${title.length} characters (1-256)`]),
    ...(body.length <= 60_000 ? [] : [`body has ${body.length} characters (at most 60,000)`]),
    ...(content.length <= 100_000 ? [] : [`${page} has ${content.length} characters (at most 100,000)`]),
  ];
  const bytes = Buffer.byteLength(JSON.stringify(request));
  if (bytes > PR_REQUEST_MAX_BYTES) problems.push(`the request is ${bytes} bytes, more than the ${PR_REQUEST_MAX_BYTES} that fit the command result`);
  if (problems.length) throw new Error(`Connect would not open this pull request: ${problems.join('; ')}`);
  return request;
}

const HOUR = 3_600_000;
const BUDGET_MS = Number(process.env.PUBLISH_HOURS ?? 10) * HOUR;
const DEADLINE_MARGIN_MS = 15 * 60_000;
const STARTED = Date.now();
/** What is left of the run's time limit, for a child's execFileSync timeout; none left is an error. */
export function remainingMs(now = Date.now(), started = STARTED, budget = BUDGET_MS) {
  const left = started + budget - now;
  if (left <= 0) throw new Error(`publish time limit of ${budget / HOUR} h (PUBLISH_HOURS) used up`);
  return left;
}
/** The AWS CLI: AWS_CLI, else the user-site install (~/Library/Python/3.9/bin/aws) when present, else `aws` on PATH. */
export function awsCli(env = process.env, exists = existsSync) {
  if (env.AWS_CLI) return env.AWS_CLI;
  const user = `${env.HOME}/Library/Python/3.9/bin/aws`;
  return exists(user) ? user : 'aws';
}

/** An object's metadata value by key, ignoring case (Filebase returns `Cid`, `Import`, `Pinning-Status`). */
export const metaOf = (head, key) => {
  const m = head?.Metadata ?? {};
  const hit = Object.keys(m).find((k) => k.toLowerCase() === key.toLowerCase());
  return hit === undefined ? undefined : m[hit];
};

/**
 * What to do about the import=car object for archive `root` (size `size`), given its head-object
 * answer (or null): 'reuse' when Filebase imported it as this root and has not failed to pin it,
 * else 'send'.
 */
export function importAction(head, size, root) {
  if (head?.ContentLength === size && metaOf(head, 'cid') === root && metaOf(head, 'import') === 'car' && metaOf(head, 'pinning-status') !== 'failed') return 'reuse';
  return 'send';
}

const run = (cmd, args, opts = {}) => execFileSync(cmd, args, { encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['pipe', 'pipe', 'pipe'], timeout: remainingMs(), ...opts }).trim();

/**
 * Run a long child with its stdout and stderr appended to `file` as it runs (tail -f shows progress),
 * killed after `timeout` ms. Returns what the child wrote. The header names the program only:
 * arguments can carry tokens.
 */
export function logged(file, cmd, args, { timeout = remainingMs(), env, name = cmd === 'node' ? args[0].split('/').pop() : cmd.split('/').pop() } = {}) {
  const from = existsSync(file) ? statSync(file).size : 0;
  appendFileSync(file, `=== ${new Date().toISOString()} ${name} (time limit ${Math.round(timeout / 60_000)} min)\n`);
  const fd = openSync(file, 'a');
  let failure;
  try {
    execFileSync(cmd, args, { stdio: ['ignore', fd, fd], timeout, killSignal: 'SIGTERM', env });
  } catch (e) {
    failure = e.code === 'ETIMEDOUT' ? `killed at its time limit of ${Math.round(timeout / 60_000)} min` : e.status != null ? `exit code ${e.status}` : `${e.signal ?? e.message}`;
  } finally {
    closeSync(fd);
  }
  const out = readFileSync(file, 'utf8').slice(from);
  appendFileSync(file, `=== ${new Date().toISOString()} ${name} ${failure ?? 'done'}\n`);
  if (failure) {
    const err = new Error(`${name} failed (${failure}); last lines of ${file}:\n${out.trimEnd().split('\n').slice(-8).join('\n')}`);
    err.output = out;
    throw err;
  }
  return out;
}

/** The last JSON object line a child printed (import-dag / import-tables end with one), or null. */
export const lastJson = (out) => {
  for (const line of out.trimEnd().split('\n').reverse()) {
    try { const j = JSON.parse(line); if (j && typeof j === 'object') return j; } catch {}
  }
  return null;
};

/** Whether a finished upload record can be reused: it names the root this conversion produced (and, for tables, a pin). */
export function reusable(file, want) {
  let j;
  try { j = JSON.parse(readFileSync(file, 'utf8')); } catch { return false; }
  return Object.entries(want).every(([k, v]) => j[k] === v) && j.pinned !== false;
}

function filebaseEnv() {
  // The command image gets the keys as environment variables (Secrets Manager references); no file there.
  const keys = ['FILEBASE_ACCESS_KEY', 'FILEBASE_SECRET_KEY', 'FILEBASE_BUCKET'];
  if (keys.every((k) => process.env[k])) return Object.fromEntries(keys.map((k) => [k, process.env[k]]));
  const env = {};
  for (const line of readFileSync(ENV_FILE, 'utf8').split('\n')) {
    const m = line.match(/^\s*(FILEBASE_[A-Z_]+)\s*=\s*"?([^"\n]*)"?\s*$/);
    if (m) env[m[1]] = m[2];
  }
  for (const k of ['FILEBASE_ACCESS_KEY', 'FILEBASE_SECRET_KEY', 'FILEBASE_BUCKET']) if (!env[k]) throw new Error(`${k} missing from ${ENV_FILE}`);
  return env;
}

export function publish(slug, { apply = false } = {}) {
  const dir = `${REPAIR_DIR}/${slug}`;
  const conv = existsSync(`${dir}/convert-full.json`) ? JSON.parse(readFileSync(`${dir}/convert-full.json`, 'utf8')) : null;
  if (!conv?.ok) throw new Error(`no passing full conversion for ${slug} (run: node convert.mjs ${slug} --full)`);
  const hold = JSON.parse(readFileSync(`${HERE}/config/transforms.json`, 'utf8'))[slug]?.publish_hold;
  if (hold && apply) throw new Error(`publish hold on ${slug}: ${hold}`);
  const facts = JSON.parse(readFileSync(`${HERE}/config/counties.json`, 'utf8'))[slug];
  if (!facts) throw new Error(`${slug} missing from config/counties.json`);
  const { state, county, fips } = facts;
  const car = conv.stages.car.file, tables = car.replace(/county\.car$/, 'tables');
  // The Atlas group is the archive's own data group: County, or Property_Improvement for a permits-only
  // archive (Lake 2026-11-10). Its schema must be a key of the properties' data_groups (Atlas verify).
  const groupKey = conv.stages.transform.county_group ? 'county' : conv.stages.transform.property_improvement_group ? 'property_improvement' : null;
  if (!groupKey) throw new Error(`${slug}: conversion names no county_group or property_improvement_group`);
  const schema = conv.stages.transform.county_group ?? conv.stages.transform.property_improvement_group;
  const page = `counties/${state}/${county}.json`, branch = `repair/${state.toLowerCase()}-${county}`;
  const route = prRoute();
  if (route === 'connect' && process.env.PUBLISH_BATCH) throw new Error('PUBLISH_BATCH cannot be used with PUBLISH_PR=connect: Connect rebuilds the branch from main plus the files of one job, so a job per county would drop the earlier pages of the batch');
  const plan = { county: slug, page, branch, pr_route: route, car_file: car, car_bytes: statSync(car).size, expected_root: conv.stages.car.root, expected_tables: conv.stages.tables.root, schema };
  if (!apply) {
    const draft = { county, state, fips, groups: { [groupKey]: { cid: conv.stages.car.root, schema, tables: conv.stages.tables.root, car: '<single-file car CID after upload>' } } };
    return { dry_run: true, plan, page_json: draft };
  }

  const env = { ...process.env, ...filebaseEnv() };
  const say = (m) => console.error(`${new Date().toISOString().slice(11, 19)} [publish ${slug}] ${m}`);
  /** The page with this archive's group beside the groups Atlas main already has (read from the clone, no token). */
  const pageOnMain = (group) => {
    run('git', ['-C', ATLAS_DIR, 'fetch', '-q', 'upstream', 'main']);
    const listed = run('git', ['-C', ATLAS_DIR, 'ls-tree', '--name-only', 'upstream/main', '--', page]);
    const existing = listed ? JSON.parse(run('git', ['-C', ATLAS_DIR, 'show', `upstream/main:${page}`])) : null;
    return { county, state, fips, groups: { ...(existing?.groups ?? {}), [groupKey]: group } };
  };
  const connectRequest = (root, tablesRoot, carCid) => prRequest({ branch, page, ...prText({ state, county, conv, root, tablesRoot, carCid }),
    json: pageOnMain({ cid: root, schema, tables: tablesRoot, ...(carCid ? { car: carCid } : {}) }) });
  // Before any upload: a request Connect would refuse (branch, path, size) stops here, not hours later.
  if (route === 'connect') connectRequest(conv.stages.car.root, conv.stages.tables.root, conv.stages.car.root);
  const step = (name, cmd, args, opts = {}) => {
    const file = `${dir}/publish-${name}.log`;
    say(`${name}: running, progress in ${file}`);
    const out = logged(file, cmd, args, opts);
    say(`${name}: done`);
    return out;
  };
  // The uploaders' own deadline and resume record (see import-dag.mjs, import-tables.mjs).
  const uploaderEnv = { ...env, ATLAS_DEADLINE: String(STARTED + BUDGET_MS - DEADLINE_MARGIN_MS), ATLAS_PROGRESS_DIR: `${dir}/upload-progress` };
  const api = ['--api', 'https://rpc.filebase.io', '--gateway', 'https://ipfs.filebase.io', '--timeout', '1800'];
  // 1 + 2. DAG uploads (the CLI composes the Filebase token from the env). A finished upload
  // for this same archive is reused; transient network errors get one retry.
  const upload = (name, input, out) => { try { step(name, CLI, ['upload', input, ...api, '--output-json', out], { env }); } catch { step(name, CLI, ['upload', input, ...api, '--output-json', out], { env }); } };
  // Large archives (Duval, 1.76 GB, 2026-11-08): Filebase drops a single dag/import after ~6 min
  // ("fetch failed"). Atlas validates and publishes a group with `car` from that one file
  // (verify-roots.mjs, transfer-roots.mjs), so the DAG import is skipped and the file goes up by
  // S3 multipart instead; the root is the one the local CAR validate checked.
  const large = statSync(car).size > LARGE_BYTES;
  const AWS = awsCli();
  const s3env = { ...process.env, AWS_ACCESS_KEY_ID: env.FILEBASE_ACCESS_KEY, AWS_SECRET_ACCESS_KEY: env.FILEBASE_SECRET_KEY, AWS_DEFAULT_REGION: env.FILEBASE_REGION ?? 'auto' };
  const s3 = ['--endpoint-url', env.FILEBASE_ENDPOINT ?? 'https://s3.filebase.io']; // org config 2026-11-10 (SigV4 is the CLI default)
  const headOf = (key) => { try { return JSON.parse(run(AWS, ['s3api', 'head-object', '--bucket', env.FILEBASE_BUCKET, '--key', key, ...s3], { env: s3env })); } catch { return null; } };
  /** pin/ls for each cid: { cid: { pinned, why } } (a read). */
  const pinMap = (cids, tries = 3) => JSON.parse(run('node', ['--input-type=module', '-e', `import { pinStatus } from './atlas-upstream/scripts/filebase.mjs';
      const out = {}; for (const cid of process.argv.slice(1)) out[cid] = await pinStatus(cid, { tries: ${tries} }); console.log(JSON.stringify(out));`, ...cids], { cwd: HERE, env }).split('\n').pop());
  // One object per data group: a permits archive beside a county archive must not overwrite its file.
  const carKey = groupKey === 'county' ? `${state}-${county}-county.car` : `${state}-${county}-${groupKey}.car`;
  const carSize = statSync(car).size;
  // The single-file car (reused only for this conversion's root and this exact file size).
  const carDone = () => { try { const j = JSON.parse(readFileSync(`${dir}/upload-carfile.json`, 'utf8')); return j.root === conv.stages.car.root && j.bytes === carSize && j.cid ? j.cid : null; } catch { return null; } };
  /** Upload the large single-file car as a plain object, read its file CID and read it back; writes upload-carfile.json. */
  const sendCarFile = () => {
    const root = conv.stages.car.root;
    let carCid = null;
    // Skip the re-upload when this archive is already there (a retry after a failed readback, 2026-11-11):
    // same size AND the atlas-root metadata this script sets on upload. Size alone could be an older
    // archive under the same key; an object without the metadata is uploaded again.
    const have = headOf(carKey) ?? {};
    if (have.ContentLength !== carSize || metaOf(have, 'atlas-root') !== root) {
      step('s3-car', AWS, ['s3', 'cp', car, `s3://${env.FILEBASE_BUCKET}/${carKey}`, ...s3, '--metadata', `atlas-root=${root}`, '--cli-read-timeout', '0', '--only-show-errors'], { env: s3env });
    }
    // The CID metadata key is `cid` or `Cid` depending on the account, and can lag the upload: poll up to 10 min.
    for (let i = 0; i < 60 && !carCid; i++) {
      carCid = metaOf(headOf(carKey), 'cid');
      // Atlas validate-entry requires CIDv1 base32 (^b[a-z2-7]{50,}$); Filebase may return CIDv0.
      if (carCid?.startsWith('Qm')) carCid = run('node', ['--input-type=module', '-e', `import {CID} from 'multiformats/cid'; console.log(CID.parse('${carCid}').toV1().toString())`], { cwd: HERE });
      if (!carCid) run('sleep', ['10']);
    }
    if (!carCid) throw new Error('S3 upload of the car returned no cid metadata');
    // Readback retried over HTTP/1.1: the gateway reset HTTP/2 streams mid-download when several multi-GB
    // archives were read at once (curl 92, 2026-11-11).
    let got = '';
    for (let i = 0; i < 4 && Number(got) !== carSize; i++) {
      try { got = run('curl', ['-sS', '--http1.1', '-m', '3600', '-o', '/dev/null', '-w', '%{size_download}', `https://ipfs.filebase.io/ipfs/${carCid}`]); }
      catch (e) { console.error(`car readback attempt ${i + 1} failed: ${String(e.message).slice(0, 200)}`); run('sleep', ['60']); }
    }
    if (Number(got) !== carSize) throw new Error(`car readback ${got} bytes != ${carSize}`);
    writeFileSync(`${dir}/upload-carfile.json`, JSON.stringify({ cid: carCid, root, bytes: carSize, read_back: Number(got), via: 's3-multipart' }) + '\n');
    return carCid;
  };
  /**
   * Pin the archive root by S3 import=car (see the header): copy the plain car object server-side to
   * import/<ST>-<county>-county-<root>.car with import=car (or upload the local file so), then wait
   * for pin/ls. Returns whether pin/ls lists the root.
   */
  const pinViaS3Import = () => {
    const root = conv.stages.car.root;
    const key = `import/${state}-${county}-county-${root}.car`;
    const meta = ['--metadata', `import=car,atlas-root=${root}`];
    if (importAction(headOf(key), carSize, root) === 'reuse') say(`s3-import: ${key} already holds ${root}; watching pin/ls`);
    else {
      try {
        step('s3-import', AWS, ['s3api', 'copy-object', '--copy-source', `${env.FILEBASE_BUCKET}/${carKey}`, '--bucket', env.FILEBASE_BUCKET, '--key', key, ...meta, '--metadata-directive', 'REPLACE', '--content-type', 'application/vnd.ipld.car', ...s3, '--cli-read-timeout', '0'], { env: s3env });
        // Clark permits 2026-11-29: the copy kept atlas-root but dropped import=car, so Filebase stored a
        // plain file (Cid = the file's CID, Pinning-Status pinned) and never pinned the archive root.
        const cid = metaOf(headOf(key), 'cid');
        if (cid !== root) throw new Error(`the copy was not imported as a car (Cid ${cid ?? 'none'}, want ${root})`);
      } catch (e) {
        say(`s3-import: server-side copy failed (${String(e.message).split('\n')[0]}); uploading the local car with import=car`);
        step('s3-import-upload', AWS, ['s3', 'cp', car, `s3://${env.FILEBASE_BUCKET}/${key}`, ...s3, ...meta, '--cli-read-timeout', '0', '--only-show-errors'], { env: s3env });
      }
    }
    const until = Date.now() + Math.min(Number(process.env.PUBLISH_S3_PIN_MINUTES ?? 30) * 60_000, remainingMs() - DEADLINE_MARGIN_MS);
    const pollSec = String(Number(process.env.PUBLISH_S3_PIN_POLL_SECONDS ?? 30));
    for (;;) {
      if (pinMap([root], 1)[root].pinned) { say(`s3-import: pin/ls lists ${root}`); return true; }
      const status = metaOf(headOf(key), 'pinning-status');
      if (status === 'failed') { say(`s3-import: Filebase could not pin ${root} from ${key} (Pinning-Status failed)`); return false; }
      if (Date.now() >= until) { say(`s3-import: ${root} not pinned by the deadline (Pinning-Status ${status ?? 'unknown'})`); return false; }
      run('sleep', [pollSec]);
    }
  };
  if (!reusable(`${dir}/upload-car.json`, { root: conv.stages.car.root })) {
    if (!large) upload('upload-car', car, `${dir}/upload-car.json`);
    else if (process.env.PUBLISH_S3_IMPORT !== '0' && (carDone() || sendCarFile()) && pinViaS3Import()) {
      writeFileSync(`${dir}/upload-car.json`, JSON.stringify({ root: conv.stages.car.root, via: 's3 import=car (server-side copy of the single-file car, pin/ls verified)', pinned: true }) + '\n');
    } else {
      // Atlas's own piece-by-piece import (import-dag.mjs); the tables index links the archive,
      // so its pinned import only returns once the whole archive DAG is in the bucket.
      const out = step('import-dag', 'node', [`${HERE}/import-dag.mjs`, car, conv.stages.car.root], { env: { ...uploaderEnv, NODE_OPTIONS: '--max-old-space-size=6144' } });
      const last = lastJson(out);
      if (last?.pinned !== true || last.root !== conv.stages.car.root) throw new Error(`import-dag did not report ${conv.stages.car.root} pinned: ${JSON.stringify(last)}`);
      writeFileSync(`${dir}/upload-car.json`, JSON.stringify({ root: conv.stages.car.root, via: 'import-dag (atlas transferArchiveFromCar, pin/ls verified)', pinned: true }) + '\n');
    }
  }
  // Reused only for this conversion's tables root and county root, and never one recorded as not pinned.
  if (!reusable(`${dir}/upload-tables.json`, { root: conv.stages.tables.root, countyRoot: conv.stages.car.root })) {
    // Large: the CLI adds the parts, then its pinned import of tables.car hits fetch's 5-minute
    // header cap while Filebase walks the linked archive; import-tables.mjs finishes that step
    // (exit 1, upload-tables.json untouched, unless pin/ls lists the tables root).
    // PUBLISH_TABLES_VIA_S3=1 (2026-11-18, Baker): skip the CLI's tables upload, whose single long request Filebase drops
    // after ~5 minutes, and pin the tables by S3 import=car (import-tables.mjs) at any archive size.
    const viaS3 = process.env.PUBLISH_TABLES_VIA_S3 === '1';
    // The CLI upload still runs first: it adds the Parquet parts, which import-tables.mjs then fetches by CID from the
    // gateway (Hardee 2026-11-18 failed when the CLI step was skipped: parts not on any gateway). Only its final pinned
    // import is expected to fail; with PUBLISH_TABLES_VIA_S3=1 that falls back to import-tables.mjs at any size.
    try { upload('upload-tables', tables, `${dir}/upload-tables.json`); }
    catch (e) { if (!large && !viaS3) throw e; step('import-tables', 'node', [`${HERE}/import-tables.mjs`, tables, conv.stages.car.root, `${dir}/upload-tables.json`], { env: { ...uploaderEnv, IMPORT_COUNTY: `${state}/${county}`, IMPORT_GROUP: groupKey } }); }
  }
  const root = JSON.parse(readFileSync(`${dir}/upload-car.json`, 'utf8')).root;
  const tablesRec = JSON.parse(readFileSync(`${dir}/upload-tables.json`, 'utf8'));
  const tablesRoot = tablesRec.root;
  if (root !== conv.stages.car.root) throw new Error(`uploaded root ${root} != converted root ${conv.stages.car.root}`);
  if (tablesRoot !== conv.stages.tables.root) throw new Error(`uploaded tables root ${tablesRoot} != converted tables root ${conv.stages.tables.root}`);
  if (tablesRec.pinned === false) throw new Error(`tables root ${tablesRoot} is recorded as not pinned (upload-tables.json); not opening a PR`);
  // 3. single-file car. Large: already sent by the S3 pin step above (or sent now, when the archive was
  // pinned another way). Atlas validate times out pulling ~1.8 GB block by block from gateways (#102,
  // 60 min abort, 2026-11-08); S3 multipart takes one file of any size.
  let carCid = carDone();
  if (!carCid && large) carCid = sendCarFile();
  if (!carCid && !large) {
  const token = Buffer.from(`${env.FILEBASE_ACCESS_KEY}:${env.FILEBASE_SECRET_KEY}:${env.FILEBASE_BUCKET}`).toString('base64');
  const resp = run('curl', ['-sS', '-m', '3600', '-X', 'POST', '-H', `Authorization: Bearer ${token}`,
    '-F', `file=@${car};filename=${state}-${county}-county.car`, 'https://rpc.filebase.io/api/v0/add?cid-version=1&pin=true']);
  carCid = resp.split('\n').map((l) => { try { return JSON.parse(l).Hash; } catch { return null; } }).filter(Boolean).pop();
  if (!carCid) throw new Error('single-file car upload returned no CID');
  const got = run('curl', ['-sS', '-m', '3600', '-o', '/dev/null', '-w', '%{size_download}', `https://ipfs.filebase.io/ipfs/${carCid}`]);
  if (Number(got) !== statSync(car).size) throw new Error(`car readback ${got} bytes != ${statSync(car).size}`);
  writeFileSync(`${dir}/upload-carfile.json`, JSON.stringify({ cid: carCid, root, bytes: statSync(car).size, read_back: Number(got) }) + '\n');
  }

  // Last check before the PR: Filebase lists both roots as pinned recursively (a read: pin/ls).
  if (process.env.PUBLISH_PIN_CHECK !== '0') {
    const status = pinMap([root, tablesRoot]);
    const unpinned = Object.entries(status).filter(([, s]) => !s.pinned).map(([cid, s]) => `${cid} (${s.why})`);
    if (unpinned.length) throw new Error(`pin/ls does not list ${unpinned.join(', ')}; not opening a PR`);
    say(`pin/ls lists the archive and tables roots`);
  }

  // 4. page, branch, draft PR
  if (route === 'connect') {
    // No commit, push or gh: the caller opens the draft PR as the GitHub App, through Connect.
    const pr_request = connectRequest(root, tablesRoot, carCid);
    const out = { dry_run: false, plan, page_json: JSON.parse(pr_request.files[0].content), pr: null, pr_request, published_at: new Date().toISOString() };
    writeFileSync(`${dir}/publish.json`, JSON.stringify(out, null, 2) + '\n');
    return out;
  }
  const group = { cid: root, schema, tables: tablesRoot, ...(carCid ? { car: carCid } : {}) };
  // A worktree of its own per county (2026-11-10), so counties publish in parallel without switching
  // branches under each other in one shared checkout. Removed again once the PR is open.
  // PUBLISH_BATCH=<name> (2026-11-18): several counties share one branch and one draft PR, each adding its page on
  // top of the last. Without it, one branch and PR per county as before.
  const batch = process.env.PUBLISH_BATCH;
  const prBranch = batch ? `repair/batch-${batch}` : branch;
  const WT = `${ATLAS_WORKTREES}/${batch ? `batch-${batch}` : slug}`;
  run('git', ['-C', ATLAS_DIR, 'fetch', '-q', 'upstream', 'main']);
  let batchBase = 'upstream/main';
  if (batch) { try { run('git', ['-C', ATLAS_DIR, 'fetch', '-q', 'upstream', prBranch]); batchBase = `upstream/${prBranch}`; } catch {} }
  if (existsSync(WT)) run('git', ['-C', ATLAS_DIR, 'worktree', 'remove', '--force', WT]);
  run('git', ['-C', ATLAS_DIR, 'worktree', 'add', '-q', '-f', '-B', prBranch, WT, batchBase]);
  // Keep the page's other data groups (a permits group added beside a county group, or the reverse).
  const existing = existsSync(`${WT}/${page}`) ? JSON.parse(readFileSync(`${WT}/${page}`, 'utf8')) : null;
  const json = { county, state, fips, groups: { ...(existing?.groups ?? {}), [groupKey]: group } };
  mkdirSync(dirname(`${WT}/${page}`), { recursive: true });
  writeFileSync(`${WT}/${page}`, JSON.stringify(json, null, 2) + '\n');
  run('git', ['-C', WT, 'add', page]);
  run('git', ['-C', WT, '-c', `user.name=${ME}`, '-c', `user.email=${EMAIL}`, 'commit', '-q', '-F', '-'], {
    input: `Publish ${state} ${county} county\n\nConverted by the county repair job from candidate submission ${conv.submission}: ${conv.stages.transform.properties} properties, validated, hashed and exported with elephant-cli.\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n` });
  run('git', ['-C', WT, 'push', '-q', '--force-with-lease', 'upstream', prBranch]);
  const text = prText({ state, county, conv, root, tablesRoot, carCid });
  const openPr = batch ? (() => { try { return run('gh', ['pr', 'view', prBranch, '-R', ATLAS, '--json', 'url,state', '-q', 'select(.state=="OPEN").url']); } catch { return ''; } })() : '';
  const url = openPr ? openPr : batch ? run('gh', ['pr', 'create', '-R', ATLAS, '--draft', '--base', 'main', '--head', prBranch, '--title', `Publish a batch of counties (${batch})`, '--body',
    `Several county archives built by the county repair job, one commit per county; each commit message lists its properties and roots.\n\n- every archive is pinned on Filebase before its page is committed\n- local checks per county: sample validate against the live lexicon, export-tables, one property ID per property row (full archives validated by Atlas)\n\n🤖 Generated with [Claude Code](https://claude.com/claude-code)`]) : run('gh', ['pr', 'create', '-R', ATLAS, '--draft', '--base', 'main', '--head', branch, '--title', text.title, '--body', text.body]);
  run('git', ['-C', ATLAS_DIR, 'worktree', 'remove', '--force', WT]);
  const out = { dry_run: false, plan, page_json: json, pr: url, published_at: new Date().toISOString() };
  writeFileSync(`${dir}/publish.json`, JSON.stringify(out, null, 2) + '\n');
  return out;
}

if (process.argv[1] === import.meta.filename) {
  try { console.log(JSON.stringify(publish(process.argv[2], { apply: process.argv.includes('--apply') }), null, 2)); }
  catch (e) { console.error(e.message); process.exit(1); }
}
