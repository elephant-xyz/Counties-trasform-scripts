#!/usr/bin/env node
// Owner 1 and Mailing Address 1-3 of the added roll accounts, parsed with transform.mjs's own owner()
// (imported unchanged from ../src). Writes one NDJSON line per added account (card 1):
// { reid, kind: person|company|unparsed|none, owner: <owner() result>, mail: <ADDR1, ADDR2, ADDR3 joined as transform.mjs does> }
// usage: node parse-owners.mjs <extract.zip> <added-reids.txt> > owners.ndjson
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { owner } from '../src/transforms/wake-nc/transform.mjs';

const [zip, idsFile] = process.argv.slice(2);
const want = new Set(readFileSync(idsFile, 'utf8').split('\n').filter(Boolean));
const str = (v) => (v == null ? null : String(v).replace(/\s+/g, ' ').trim() || null); // as transform.mjs
const fld = (l, s, w) => l.slice(s - 1, s - 1 + w);
const best = new Map();
const member = zip.split('/').pop().replace(/\.zip$/, '.txt');
const p = spawn('unzip', ['-p', zip, member], { stdio: ['ignore', 'pipe', 'inherit'] });
for await (const l of createInterface({ input: p.stdout.setEncoding('latin1'), crlfDelay: Infinity })) {
  if (!l) continue;
  const reid = str(fld(l, 176, 7));
  if (!want.has(reid)) continue;
  const card = Number(str(fld(l, 183, 3)));
  if (!best.has(reid) || card < best.get(reid).card) best.set(reid, { card, l });
}
const counts = {};
for (const reid of [...want].sort()) {
  const { l } = best.get(reid);
  const raw = fld(l, 1, 35);
  const o = owner(raw);
  const kind = o?.kind ?? (str(raw) ? 'unparsed' : 'none');
  counts[kind] = (counts[kind] ?? 0) + 1;
  const mail = [str(fld(l, 71, 35)), str(fld(l, 106, 35)), str(fld(l, 141, 35))].filter(Boolean).join(', ');
  process.stdout.write(JSON.stringify({ reid, kind, owner: o, mail }) + '\n');
}
console.error(JSON.stringify({ accounts: want.size, kinds: counts }));
