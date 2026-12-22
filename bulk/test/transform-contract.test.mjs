// Every per-parcel County handler Transform runs with `elephant-cli transform` (no Seed is staged) writes the parcel
// entity its relationships name, from the input's parcel.json, and leaves the timeout to Transform (no config export).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '../..');
const HANDLERS = ['dallas/bulk', 'denton/bulk', 'mecklenburg/bulk', 'duval/bulk', 'fulton/bulk', 'wake/bulk', 'gwinnett/bulk',
  'maricopa/bulk', 'tarrant/bulk', 'collin/bulk', 'harris/bulk', 'clark/bulk-atlas', 'hillsborough/bulk'];

for (const dir of HANDLERS) {
  test(`${dir}/handler.js: writes the input's parcel, no config export`, () => {
    const src = readFileSync(path.join(ROOT, dir, 'handler.js'), 'utf8');
    assert.equal((src.match(/^export async function handler\(ctx\) \{$/gm) || []).length, 1);
    assert.doesNotMatch(src, /^export const config\b/m);
    const body = src.slice(src.indexOf('export async function handler(ctx) {'));
    const parcel = body.indexOf("await ctx.writeJson('parcel', ctx.input.parcel);");
    assert.ok(parcel > 0, 'writes the parcel entity');
    assert.ok(parcel < body.indexOf('for (const e of entities) await ctx.writeJson(e.name, e.obj);'), 'before the other entities');
    assert.ok(body.startsWith("export async function handler(ctx) {\n  if (!ctx.input.parcel || !ctx.input.parcel.parcel_identifier) throw"), 'refuses an input without a parcel first');
  });
}
