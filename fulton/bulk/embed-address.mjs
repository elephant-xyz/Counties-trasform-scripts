#!/usr/bin/env node
// Writes (or, with --check, checks) the generated _shared/address-repair block in fulton/bulk/handler.js.
// The block is _shared/address-repair/sync.mjs's buildEmbedded() output, byte for byte: never edit it by hand.
//   node fulton/bulk/embed-address.mjs [--check]
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildEmbedded } from '../../_shared/address-repair/sync.mjs';

const START = '// === BEGIN GENERATED _shared/address-repair (sync.mjs) ===';
const END = '// === END GENERATED _shared/address-repair ===';
const PLACEHOLDER = '// @@ADDRESS_REPAIR@@';
const file = join(import.meta.dirname, 'handler.js');

export function embed(src) {
  const block = buildEmbedded();
  if (src.includes(PLACEHOLDER)) return src.replace(PLACEHOLDER, () => block);
  const a = src.indexOf(START); const b = src.indexOf(END);
  if (a < 0 || b < a) throw new Error('handler.js has no generated address-repair block');
  return src.slice(0, a) + block + src.slice(b + END.length);
}

if (process.argv[1] && import.meta.filename === process.argv[1]) {
  const src = readFileSync(file, 'utf8');
  const out = embed(src);
  if (process.argv.includes('--check')) {
    if (out !== src) { console.error('fulton/bulk/handler.js: address-repair block differs from _shared/address-repair'); process.exit(1); }
    console.log('fulton/bulk/handler.js: address-repair block matches _shared/address-repair');
  } else { writeFileSync(file, out); console.log('wrote', file); }
}
