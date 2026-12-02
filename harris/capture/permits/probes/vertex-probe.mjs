#!/usr/bin/env node
// City of Jersey Village, TX: access probe of the Vertexplans permit portal (source key harris-jersey-village-vertex).
// The city's Building Safety and Permits page (https://www.jerseyvillage.gov/387/Building-Safety-and-Permits) links only
// to https://vertexplans.com/permit, an applicant portal: "Please log in to proceed with your permit application".
// This script saves the pages that show the login wall, with receipts, and records the source as blocked. It never
// signs up or signs in. vertexplans.com/robots.txt disallows nothing; 3 s between requests.
import { writeFileSync, appendFileSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
const KEY = 'harris-jersey-village-vertex';
const DATA_DIR = process.env.DATA_DIR ?? path.resolve(import.meta.dirname, '../../../data');
const OUT = `${DATA_DIR}/artifacts/permits/harris/sources/${KEY}`; mkdirSync(`${OUT}/raw`, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const probes = [['https://vertexplans.com/robots.txt', 'robots.txt'], ['https://vertexplans.com/permit', 'permit.html'], ['https://vertexplans.com/permit/sign_in', 'permit-sign_in.html'], ['https://vertexplans.com/inspections', 'inspections.html']];
const seen = [];
for (const [url, file] of probes) {
  const r = await fetch(url, { headers: { 'User-Agent': 'permit-research-bot/1.0' }, redirect: 'manual' }); const buf = Buffer.from(await r.arrayBuffer());
  writeFileSync(`${OUT}/raw/${file}`, buf);
  const rc = { url, method: 'GET', body: null, fetched_at: new Date().toISOString(), http_status: r.status, location: r.headers.get('location'), bytes: buf.length, sha256: createHash('sha256').update(buf).digest('hex'), file: `raw/${file}` };
  appendFileSync(`${OUT}/raw/receipts.ndjson`, JSON.stringify(rc) + '\n'); seen.push(rc); console.log(rc.http_status, url, rc.location ?? '', buf.length);
  await sleep(3000);
}
const page = (f) => seen.find((s) => s.file === `raw/${f}`);
const wall = /Please log in to proceed/.test((await import('node:fs')).readFileSync(`${OUT}/raw/permit.html`, 'utf8')) && /sign_in/.test(page('inspections.html').location ?? '');
if (!wall) { console.log('login wall text not found - check by hand, progress.json not changed'); process.exit(1); }
writeFileSync(`${OUT}/progress.json`, JSON.stringify({ source_key: KEY, state: 'TX', status: 'blocked', records: 0, note: 'Login wall - Vertexplans is an applicant portal that needs an account for every page and has no public permit search. Not signed in. Options are a records request to the city or the HCAD copy', updated_at: new Date().toISOString().replace(/\.\d+Z$/, 'Z') }, null, 2) + '\n');
console.log('blocked: login wall recorded');
