// Self-heal invalid Pima parcels in a full run.
// - The Assessor answers "invalid" for tax year 2027 on some parcels while 2026 loads: re-fetch
//   with capture/flow-taxyear2026.json (the 2027 capture is kept as capture-taxyear2027.zip).
// - Anything else (a transform fix since): re-send as is; a changed transform re-transforms.
// Each parcel gets at most 2 attempts; state in $PIMA_HEAL_STATE (default ./heal-state.json).
// usage: ORACLE_RUNTIME=<runtime dir> PIMA_JOB=<job id> node pima/pipeline/heal_invalid.mjs
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync, renameSync, readdirSync } from 'node:fs';

const RUNTIME = process.env.ORACLE_RUNTIME;
const JOB = process.env.PIMA_JOB;
if (!RUNTIME || !JOB) throw new Error('set ORACLE_RUNTIME and PIMA_JOB');
const ART = `${RUNTIME}/data/artifacts/appraisal/pima/${JOB}`;
const FLOW_2026 = new URL('../capture/flow-taxyear2026.json', import.meta.url).pathname;
const SEND = 'http://localhost:8080/restate/scope/pima-appraisal/send/Parcel/process';
const STATE = process.env.PIMA_HEAL_STATE ?? 'heal-state.json';
const env = Object.fromEntries(
  readFileSync(`${RUNTIME}/.env`, 'utf8').split('\n').map((l) => l.match(/^([A-Z0-9_]+)=(.*)$/)).filter(Boolean).map((m) => [m[1], m[2]]),
);

export async function heal() {
  const state = existsSync(STATE) ? JSON.parse(readFileSync(STATE, 'utf8')) : {};
  const todo = readdirSync(ART).filter((p) => existsSync(`${ART}/${p}/invalid.json`) && (state[p] ?? 0) < 2);
  if (!todo.length) return { healed: 0, refetched: 0, left: 0 };
  const seed = seedRows(new Set(todo));
  let sent = 0, refetched = 0;
  for (const p of todo) {
    const dir = `${ART}/${p}`;
    const capture = execFileSync('unzip', ['-p', `${dir}/capture.zip`, `${p}.json`], { encoding: 'utf8' });
    if (capture.includes('"response": "\\"invalid\\""')) {
      const tmp = `${dir}/capture-taxyear2026.tmp.zip`;
      execFileSync(env.ELEPHANT_CLI, ['prepare', `${dir}/seed.zip`, '--output-zip', tmp, '--multi-request-flow-file', FLOW_2026],
        { cwd: dir, env: { ...process.env, ...env } });
      renameSync(`${dir}/capture.zip`, `${dir}/capture-taxyear2027.zip`);
      renameSync(tmp, `${dir}/capture.zip`);
      refetched++;
    }
    const { parcel_id, source_identifier, situs_address, ...extra } = seed.get(p);
    state[p] = (state[p] ?? 0) + 1;
    const res = await fetch(SEND, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'idempotency-key': `pima-${JOB}-${p}-heal${state[p]}` },
      body: JSON.stringify({ county: 'pima', jobId: JOB, parcel_id, source_identifier, situs_address, extra }),
    });
    if (!res.ok) throw new Error(`send ${p}: HTTP ${res.status} ${await res.text()}`);
    sent++;
  }
  writeFileSync(STATE, JSON.stringify(state));
  return { healed: sent, refetched, left: todo.length - sent };
}

function seedRows(ids) {
  const [header, ...lines] = readFileSync(`${RUNTIME}/data/seeds/pima.csv`, 'utf8').trimEnd().split('\n');
  const cols = parseCsv(header);
  const rows = new Map();
  for (const line of lines) {
    if (!ids.has(line.slice(0, line.indexOf(',')))) continue;
    const v = parseCsv(line);
    rows.set(v[0], Object.fromEntries(cols.map((c, i) => [c, v[i] ?? ''])));
  }
  return rows;
}

function parseCsv(line) {
  const out = [];
  let cur = '', q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (q) { if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch; }
    else if (ch === '"') q = true; else if (ch === ',') { out.push(cur); cur = ''; } else cur += ch;
  }
  out.push(cur);
  return out;
}

if (import.meta.url === `file://${process.argv[1]}`) console.log(JSON.stringify(await heal()));
