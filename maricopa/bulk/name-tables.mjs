#!/usr/bin/env node
// Writes the GENERATED name tables block of maricopa/bulk/handler.js from the Assessor's own owner names.
//   node maricopa/bulk/name-tables.mjs <Secured_Master.zip>
//
// A co-owner after "/" written in two or more full words is either "LAST FIRST" ("/MORENO CARLA") or "FIRST MIDDLE"
// with the previous owner's last name ("/CLARE MARIE"); the text alone does not say which. The Assessor's first owner
// of a parcel is always "LAST FIRST ...", so its 1.1 million person names show which words this county uses as first
// names and which as last names. A word is a first name here when it is the first owner's first word (after the last
// name) in at least MIN_SHARE of at least MIN_SEEN such names, and a last name when it is the first owner's last name
// that often. handler.js coOwnerName reads a co-owner whose first word is a first name as "FIRST MIDDLE", and one whose
// first word is a last name as "LAST FIRST"; any other co-owner of two or more full words is not written.
// Same file in, same block out.
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createInterface } from 'node:readline';
import { join } from 'node:path';
import { zipEntries, zipMemberStream } from './zip.mjs';
import { COMPANY } from './handler.js';

export const MIN_SEEN = 20;
export const MIN_SHARE = 0.9;
const START = '// === BEGIN GENERATED name tables (name-tables.mjs) ===';
const END = '// === END GENERATED name tables ===';
const HANDLER = join(import.meta.dirname, 'handler.js');
const WORD = /^[A-Z][A-Z'-]*[A-Z]$/;
const SKIP = /\s+(TR|TRS|TRUSTEE|TRUSTEES|TTEE|TTEES)$|\bET\s?AL\b|\bAND\b|&/;

/** Counts, over the first owner of each row, the words used as last name and as first name. */
export function countNames(ownerNames) {
  const first = new Map(); const last = new Map();
  const add = (m, w) => m.set(w, (m.get(w) || 0) + 1);
  for (const v of ownerNames) {
    const seg = String(v || '').split('/')[0].replace(/\s+/g, ' ').trim();
    if (!seg || COMPANY.test(seg) || SKIP.test(seg)) continue;
    const t = seg.split(' ');
    if (t.length < 2 || !WORD.test(t[0]) || !WORD.test(t[1])) continue;
    add(last, t[0]); add(first, t[1]);
  }
  return { first, last };
}

export function tables({ first, last }) {
  const words = new Set([...first.keys(), ...last.keys()]);
  const F = []; const L = [];
  for (const w of words) {
    const f = first.get(w) || 0, l = last.get(w) || 0;
    if (f + l < MIN_SEEN) continue;
    if (f / (f + l) >= MIN_SHARE) F.push(w);
    else if (l / (f + l) >= MIN_SHARE) L.push(w);
  }
  return { F: F.sort(), L: L.sort() };
}

const wrap = (words) => {
  const lines = []; let cur = '';
  for (const w of words) { if (cur && cur.length + w.length + 1 > 116) { lines.push(cur); cur = ''; } cur = cur ? `${cur} ${w}` : w; }
  if (cur) lines.push(cur);
  return lines.map((l) => `  ${l}`).join('\n');
};

export function block({ F, L }, sha) {
  return `${START}
// From Secured_Master.zip sha256 ${sha}: words seen at least ${MIN_SEEN} times as a first owner's first or last name,
// at least ${MIN_SHARE * 100}% of them in that role. ${F.length} first names, ${L.length} last names. Never edit by hand.
const FIRST_NAMES = new Set(\`
${wrap(F)}
\`.split(/\\s+/).filter(Boolean));
const LAST_NAMES = new Set(\`
${wrap(L)}
\`.split(/\\s+/).filter(Boolean));
${END}`;
}

export function withBlock(text, b) {
  const s = text.indexOf(START), e = text.indexOf(END);
  if (s < 0 || e < s) throw new Error('maricopa/bulk/handler.js is missing the GENERATED name tables markers');
  return `${text.slice(0, s)}${b}${text.slice(e + END.length)}`;
}

async function* ownerColumn(zip) {
  for (const name of (await zipEntries(zip)).map((e) => e.name).filter((n) => /^Data\/Secured_Master_BK\d+\.txt$/.test(n)).sort()) {
    const stream = await zipMemberStream(zip, name);
    stream.setEncoding('latin1');
    let col = -1;
    for await (const l of createInterface({ input: stream, crlfDelay: Infinity })) {
      const v = l.split('|');
      if (col < 0) { col = v.indexOf('OwnerName'); if (col < 0) throw new Error(`${name}: no OwnerName column`); continue; }
      if (v.length > col) yield v[col];
    }
  }
}

if (process.argv[1] === import.meta.filename) {
  const zip = process.argv[2];
  if (!zip) { console.error('usage: node maricopa/bulk/name-tables.mjs <Secured_Master.zip>'); process.exit(2); }
  const names = [];
  for await (const v of ownerColumn(zip)) names.push(v);
  const sha = createHash('sha256').update(readFileSync(zip)).digest('hex');
  const t = tables(countNames(names));
  writeFileSync(HANDLER, withBlock(readFileSync(HANDLER, 'utf8'), block(t, sha)));
  console.log(`updated maricopa/bulk/handler.js: ${t.F.length} first names, ${t.L.length} last names from ${names.length} rows`);
}
