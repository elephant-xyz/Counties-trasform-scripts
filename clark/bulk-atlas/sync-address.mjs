#!/usr/bin/env node
// Writes (or with --check, verifies) the GENERATED _shared/address-repair block of clark/bulk-atlas/handler.js from the
// master rules, with the same builder _shared/address-repair/sync.mjs uses for bulk/handler.js. Never edit the block.
//   node clark/bulk-atlas/sync-address.mjs [--check]
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildEmbedded } from '../../_shared/address-repair/sync.mjs';

const START = '// === BEGIN GENERATED _shared/address-repair (sync.mjs) ===';
const END = '// === END GENERATED _shared/address-repair ===';
const HANDLER = join(import.meta.dirname, 'handler.js');

export function withBlock(text) {
  const s = text.indexOf(START), e = text.indexOf(END);
  if (s < 0 || e < s) throw new Error('clark/bulk-atlas/handler.js is missing the GENERATED _shared/address-repair markers');
  return `${text.slice(0, s)}${buildEmbedded()}${text.slice(e + END.length)}`;
}

if (process.argv[1] === import.meta.filename) {
  const text = readFileSync(HANDLER, 'utf8');
  const next = withBlock(text);
  if (process.argv.includes('--check')) {
    if (next !== text) { console.error('clark/bulk-atlas/handler.js: address-repair block differs from the master; run node clark/bulk-atlas/sync-address.mjs'); process.exit(1); }
    console.log('clark/bulk-atlas/handler.js address-repair block is current');
  } else { writeFileSync(HANDLER, next); console.log('updated clark/bulk-atlas/handler.js'); }
}
