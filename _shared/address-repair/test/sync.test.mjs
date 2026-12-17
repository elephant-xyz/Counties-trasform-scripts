import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildCopy } from '../sync.mjs';
import * as master from '../address.mjs';

test('the county copy is self-contained CommonJS that behaves like the master', () => {
  const dir = mkdtempSync(join(tmpdir(), 'addr-copy-'));
  try {
    const file = join(dir, 'address-repair.js');
    writeFileSync(file, buildCopy());
    const copy = createRequire(import.meta.url)(file);
    for (const t of ['11937 DIETZ DR 1, TAMPA, FL 33626', '31922 45TH PL SW #K-204, WA 98023', 'HUMMINGBIRD LN, TX 78732', '']) {
      assert.deepEqual(copy.parseAddress(t), master.parseAddress(t));
    }
    assert.deepEqual(copy.REASONS, master.REASONS);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('the copy is deterministic', () => {
  assert.equal(buildCopy(), buildCopy());
});
