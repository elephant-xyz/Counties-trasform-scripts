#!/usr/bin/env node
// v7 preparation: every published Harris permit linked by the no-ZIP rule, with the linked parcel's street parts,
// its taxing units and whether the parcel street has two or more trailing suffix-like words (the only rows where a
// "first word only" match is possible). Output: data/runs/harris/permits-v7/nozip-rows.tsv
import { createReadStream, writeFileSync, readFileSync } from 'node:fs';
import { createGunzip } from 'node:zlib';
import { createInterface } from 'node:readline';
import path from 'node:path';
import { addressParts } from './harris-published-rules.mjs';
const DATA = process.env.DATA_DIR ?? path.resolve(import.meta.dirname, '../../../data');
const IN = `${DATA}/artifacts/permits/harris/published-v5-inputs`, OUT = `${DATA}/runs/harris/permits-v7`;
const katy = new Set(readFileSync(`${DATA}/runs/harris/permits-v6b/katy-drops.tsv`, 'utf8').split('\n').filter(Boolean));
const rl = (f) => createInterface({ input: createReadStream(f).pipe(createGunzip()).setEncoding('latin1'), crlfDelay: Infinity });
const rows = []; for await (const l of rl(`${IN}/labels.tsv.gz`)) { if (!l.endsWith('joined_by_address_unique_without_zip')) continue; const [acct, , id, src] = l.split('\t'); if (!katy.has(`${acct}\t${id}`)) rows.push({ acct, id, src: src.replace(/^v\d:/, '') }); }
const accts = new Set(rows.map((r) => r.acct)); const site = new Map(); let head = null;
for await (const l of rl(`${IN}/real_acct.txt.gz`)) { const c = l.split('\t'); if (!head) { head = Object.fromEntries(c.map((h, i) => [h.trim(), i])); continue; } const a = c[head.acct].trim(); if (accts.has(a)) site.set(a, { line: c[head.site_addr_1].trim(), zip: c[head.site_addr_3].trim().slice(0, 5), jurs: (c[head.jurs] ?? '').trim() }); }
const by = {}; const out = ['acct\tid\tsource\tsitus\tsitus_zip\tjurs\tparcel_extra_words'];
for (const r of rows) { const s = site.get(r.acct); const p = s && addressParts(s.line, s.zip); const extra = p ? p.base.split(' ').length - p.stem.split(' ').length : -1;
  const b = (by[r.src] ??= { rows: 0, parcel_has_2_or_more_suffix_words: 0, no_roll_row: 0 }); b.rows++; if (extra >= 2) b.parcel_has_2_or_more_suffix_words++; if (!s) b.no_roll_row++;
  out.push([r.acct, r.id, r.src, s?.line ?? '', s?.zip ?? '', s?.jurs ?? '', extra].join('\t')); }
writeFileSync(`${OUT}/nozip-rows.tsv`, out.join('\n') + '\n'); console.log(JSON.stringify({ total: rows.length, by }, null, 1));
