#!/usr/bin/env node
/**
 * Live spot-check of a finished LA run.
 *   node bin/la-spot-check.mjs --seed <csv> --run <run dir> --out <dir> [--n 200] [--delay-ms 1000] [--exclude <ains.txt>]
 * For a fixed random sample (seeded, reproducible):
 *   1. re-fetch the parcel from the live Assessor API, one request at a time, and compare it with the saved response;
 *   2. re-run the transform on the saved response and compare it byte-for-byte with the saved transformed.zip.
 */
import { createReadStream, existsSync } from "node:fs";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { createInterface } from "node:readline";
import { isDeepStrictEqual } from "node:util";
import path from "node:path";
import AdmZipCtor from "adm-zip";
import { transformParcel, DETAIL_URL } from "../src/counties/los-angeles/adapter.mjs";

const F = {}; const a = process.argv.slice(2);
for (let i = 0; i < a.length; i += 2) F[a[i].slice(2)] = a[i + 1];
const N = Number(F.n ?? 200); const DELAY = Number(F["delay-ms"] ?? 1000);
const UA = "Mozilla/5.0 (compatible; oracle-county-ingest/1.0)";
const exclude = new Set(F.exclude ? (await readFile(F.exclude, "utf8")).split(/\s+/).filter(Boolean) : []);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Reproducible PRNG (mulberry32) for reservoir sampling.
let s = 20261118; const rand = () => { s |= 0; s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const sample = []; let header = null; let seen = 0;
for await (const line of createInterface({ input: createReadStream(F.seed) })) {
  if (!header) { header = line.split(","); continue; }
  const ain = line.slice(0, line.indexOf(","));
  if (!ain || exclude.has(ain)) continue;
  seen += 1;
  if (sample.length < N) sample.push(line); else { const j = Math.floor(rand() * seen); if (j < N) sample[j] = line; }
}
const parseCsvLine = (line) => { const out = []; let cur = ""; let q = false; for (let i = 0; i < line.length; i += 1) { const c = line[i]; if (q) { if (c === '"' && line[i + 1] === '"') { cur += '"'; i += 1; } else if (c === '"') q = false; else cur += c; } else if (c === '"') q = true; else if (c === ",") { out.push(cur); cur = ""; } else cur += c; } out.push(cur); return out; };

const manifest = await (await fetch("https://lexicon.elephant.xyz/api/manifest")).json();
await mkdir(F.out, { recursive: true });
const results = []; const tally = { liveSame: 0, liveChanged: 0, liveError: 0, retransformSame: 0, retransformDiff: 0, missing: 0 };
for (const line of sample) {
  const v = parseCsvLine(line); const row = {}; header.forEach((h, i) => { row[h] = v[i] ?? ""; });
  const ain = row.parcel_id; const dir = path.join(F.run, "parcels", ain.slice(0, 4), ain);
  const r = { ain };
  if (!existsSync(path.join(dir, "input.json"))) { tally.missing += 1; r.missing = true; results.push(r); continue; }
  const saved = JSON.parse(await readFile(path.join(dir, "input.json"), "utf8"));
  // 2. Re-transform the saved response and compare with the saved archive.
  const { files } = transformParcel({ parsed: saved, seedRow: row, manifest });
  const zip = new AdmZipCtor(path.join(dir, "transformed.zip"));
  const zipFiles = Object.fromEntries(zip.getEntries().map((e) => [e.entryName, e.getData().toString("utf8")]));
  const fresh = Object.fromEntries(Object.keys(files).sort().map((n) => [`data/${n}`, `${JSON.stringify(files[n], null, 2)}\n`]));
  r.retransformSame = isDeepStrictEqual(fresh, zipFiles);
  if (r.retransformSame) tally.retransformSame += 1; else { tally.retransformDiff += 1; r.retransformDiffFiles = Object.keys({ ...fresh, ...zipFiles }).filter((k) => fresh[k] !== zipFiles[k]); }
  // 1. Live re-fetch and compare with the saved response.
  try {
    const res = await fetch(`${DETAIL_URL}?ain=${ain}`, { headers: { "User-Agent": UA, Accept: "application/json" }, signal: AbortSignal.timeout(30000) });
    r.liveStatus = res.status;
    if (res.status !== 200) { tally.liveError += 1; }
    else {
      const live = await res.json();
      r.liveSame = isDeepStrictEqual(live, saved);
      if (r.liveSame) tally.liveSame += 1;
      else { tally.liveChanged += 1; r.changedKeys = Object.keys(live.Parcel ?? {}).filter((k) => !isDeepStrictEqual(live.Parcel[k], saved.Parcel?.[k])); }
    }
  } catch (e) { tally.liveError += 1; r.liveError = String(e.message ?? e); }
  results.push(r);
  await sleep(DELAY);
}
const summary = { sampled: sample.length, seedPool: seen, ...tally };
await writeFile(path.join(F.out, "spot-check.json"), JSON.stringify({ summary, results }, null, 2));
console.log(JSON.stringify(summary, null, 2));
for (const r of results) if (r.missing || r.retransformSame === false || r.liveSame === false || r.liveStatus !== 200) console.log(JSON.stringify(r));
