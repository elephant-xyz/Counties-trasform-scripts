// Definition of done for a county address repair. Exits 1 if any check fails.
//   node lib/address/scripts/check-county.mjs <input.json> <outDir>
// <outDir> holds the repaired.jsonl, reasons.csv and report.json the agent produced with repair-county.mjs.
//
// (i)   coverage: repaired + reason rows == site rows; every input id appears exactly once across both files.
// (ii)  lexicon rules the module knows: schemaProblem() clean, suffix and directionals in the lexicon enums,
//       structured branch fields only (exactly the 10 lexicon fields, street_number and street_name present).
// (iii) determinism: repair-county.mjs run twice from the input gives byte-identical files (sha256),
//       and the same bytes as the files in <outDir>.
// (iv)  property ids: the set of property cids in the outputs equals the set in the input, and each
//       address keeps the property cid it came with.
import { readFileSync, mkdtempSync, rmSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { schemaProblem, REASONS } from '../address.mjs';

const [inputPath, outDir] = process.argv.slice(2);
if (!inputPath || !outDir) { console.error('usage: node lib/address/scripts/check-county.mjs <input.json> <outDir>'); process.exit(2); }

const here = dirname(fileURLToPath(import.meta.url));
const enums = JSON.parse(readFileSync(join(here, '../lexicon-address-enums.json'), 'utf8'));
const SUFFIXES = new Set(enums.street_suffix_type), DIRS = new Set(enums.directional);
const FIELDS = ['street_number', 'street_pre_directional_text', 'street_name', 'street_suffix_type', 'street_post_directional_text',
  'unit_identifier', 'city_name', 'state_code', 'postal_code', 'plus_four_postal_code'];
const FILES = ['repaired.jsonl', 'reasons.csv', 'report.json'];

const results = [];
const check = (name, problems) => {
  results.push({ name, ok: problems.length === 0 });
  console.log(`${problems.length ? 'FAIL' : 'PASS'}  ${name}`);
  for (const p of problems.slice(0, 10)) console.log(`      - ${p}`);
  if (problems.length > 10) console.log(`      ... and ${problems.length - 10} more`);
};

const input = JSON.parse(readFileSync(inputPath, 'utf8'));
for (const f of FILES) if (!existsSync(join(outDir, f))) { console.log(`FAIL  ${f} is missing from ${outDir}`); process.exit(1); }

const repaired = readFileSync(join(outDir, 'repaired.jsonl'), 'utf8').split('\n').filter(Boolean).map((l, i) => {
  try { return JSON.parse(l); } catch { return { __bad: `repaired.jsonl line ${i + 1} is not JSON` }; }
});
// reasons.csv: address_cid,property_cid,reason (cids and reason codes never contain commas or quotes).
const reasonLines = readFileSync(join(outDir, 'reasons.csv'), 'utf8').split('\n').filter(Boolean);
const header = reasonLines.shift();
const reasons = reasonLines.map((l) => { const [address_cid, property_cid, reason, ...extra] = l.split(','); return { address_cid, property_cid, reason, extra }; });

// (i) coverage
{
  const p = [];
  if (header !== 'address_cid,property_cid,reason') p.push(`reasons.csv header is "${header}", expected "address_cid,property_cid,reason"`);
  const inputIds = new Map();
  for (const r of input) inputIds.set(r.id, (inputIds.get(r.id) ?? 0) + 1);
  for (const [id, n] of inputIds) if (n > 1) p.push(`input has address ${id} ${n} times`);
  const seen = new Map();
  for (const r of repaired) if (r.__bad) p.push(r.__bad); else seen.set(r.address_cid, (seen.get(r.address_cid) ?? 0) + 1);
  for (const r of reasons) {
    if (r.extra.length) p.push(`reasons.csv row for ${r.address_cid} has extra columns`);
    if (!REASONS.includes(r.reason)) p.push(`address ${r.address_cid} has unknown reason "${r.reason}"`);
    seen.set(r.address_cid, (seen.get(r.address_cid) ?? 0) + 1);
  }
  const total = repaired.length + reasons.length;
  if (total !== input.length) p.push(`${repaired.length} repaired + ${reasons.length} reason rows = ${total}, but there are ${input.length} site rows`);
  for (const id of inputIds.keys()) {
    const n = seen.get(id) ?? 0;
    if (n === 0) p.push(`address ${id} is in the input but in neither output (dropped)`);
    else if (n > 1) p.push(`address ${id} appears ${n} times in the outputs (duplicated)`);
  }
  for (const id of seen.keys()) if (!inputIds.has(id)) p.push(`address ${id} is in the outputs but not in the input`);
  check(`(i) every site row ends exactly once: ${repaired.length} repaired + ${reasons.length} reasons vs ${input.length} site rows`, p);
}

// (ii) lexicon address rules the module knows
{
  const p = [];
  for (const r of repaired) {
    if (r.__bad) continue;
    const id = r.address_cid;
    const extra = Object.keys(r).filter((k) => k !== 'address_cid' && k !== 'property_cid' && !FIELDS.includes(k));
    if (extra.length) p.push(`address ${id} has fields outside the structured branch: ${extra.join(', ')}`);
    const missing = FIELDS.filter((k) => !(k in r));
    if (missing.length) p.push(`address ${id} is missing structured fields: ${missing.join(', ')}`);
    for (const k of FIELDS) if (r[k] != null && (typeof r[k] !== 'string' || r[k] === '')) p.push(`address ${id} ${k} is not a non-empty string or null`);
    if (!r.street_number) p.push(`address ${id} has no street_number`);
    if (!r.street_name) p.push(`address ${id} has no street_name`);
    if (r.street_suffix_type != null && !SUFFIXES.has(r.street_suffix_type)) p.push(`address ${id} street_suffix_type "${r.street_suffix_type}" is not a lexicon value`);
    for (const k of ['street_pre_directional_text', 'street_post_directional_text'])
      if (r[k] != null && !DIRS.has(r[k])) p.push(`address ${id} ${k} "${r[k]}" is not a lexicon value`);
    const bad = schemaProblem(r);
    if (bad) p.push(`address ${id} breaks the lexicon pattern for ${bad} ("${r[bad]}")`);
  }
  check(`(ii) all ${repaired.length} repaired rows pass the lexicon address rules`, p);
}

// (iii) determinism
{
  const p = [];
  const script = join(here, 'repair-county.mjs');
  const sha = (f) => createHash('sha256').update(readFileSync(f)).digest('hex');
  const tmp = mkdtempSync(join(tmpdir(), 'check-county-'));
  try {
    const runs = [1, 2].map((n) => {
      const d = join(tmp, `run${n}`);
      execFileSync(process.execPath, [script, inputPath, d], { stdio: ['ignore', 'ignore', 'inherit'] });
      return Object.fromEntries(FILES.map((f) => [f, sha(join(d, f))]));
    });
    const given = Object.fromEntries(FILES.map((f) => [f, sha(join(outDir, f))]));
    for (const f of FILES) {
      if (runs[0][f] !== runs[1][f]) p.push(`${f} differs between two runs (${runs[0][f].slice(0, 12)} vs ${runs[1][f].slice(0, 12)})`);
      if (given[f] !== runs[0][f]) p.push(`${f} in ${outDir} is not what the current code produces (${given[f].slice(0, 12)} vs ${runs[0][f].slice(0, 12)}); rerun repair-county.mjs`);
    }
    if (!p.length) for (const f of FILES) console.log(`      ${f} sha256 ${runs[0][f]}`);
  } catch (e) {
    p.push(`repair-county.mjs failed: ${e.message.split('\n')[0]}`);
  } finally { rmSync(tmp, { recursive: true, force: true }); }
  check('(iii) two runs give byte-identical outputs, equal to the files checked', p);
}

// (iv) property ids unchanged
{
  const p = [];
  const byId = new Map(input.map((r) => [r.id, r.propertyId]));
  const inSet = new Set(input.map((r) => r.propertyId));
  const outSet = new Set();
  for (const r of [...repaired.filter((x) => !x.__bad), ...reasons]) {
    outSet.add(r.property_cid);
    if (byId.has(r.address_cid) && byId.get(r.address_cid) !== r.property_cid)
      p.push(`address ${r.address_cid} has property ${r.property_cid} in the output but ${byId.get(r.address_cid)} in the input`);
  }
  for (const c of inSet) if (!outSet.has(c)) p.push(`property ${c} is in the input but not in the outputs`);
  for (const c of outSet) if (!inSet.has(c)) p.push(`property ${c} is in the outputs but not in the input`);
  check(`(iv) property cids unchanged: ${outSet.size} in outputs vs ${inSet.size} in input`, p);
}

const failed = results.filter((r) => !r.ok).length;
console.log(failed ? `\n${failed} of ${results.length} checks FAILED` : `\nall ${results.length} checks passed`);
console.log('Not covered here: full elephant-cli validate, CAR repack and CID equality, Persist presence (see README).');
process.exit(failed ? 1 : 0);
