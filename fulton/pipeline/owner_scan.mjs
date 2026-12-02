import fs from 'node:fs';
import { carBlocks } from '../transform/cidlib.mjs';
const [car, owners, V4] = process.argv.slice(2);
const v4c = new Set(); for (const l of fs.readFileSync(V4, 'utf8').split('\n')) { if (l) for (const c of Object.keys(JSON.parse(l).pi.entities)) v4c.add(c); }
const names = new Set();
for (const l of fs.readFileSync(owners, 'utf8').split('\n')) { if (!l) continue; const o = JSON.parse(l).Owner; if (o && o.trim().length >= 4) names.add(o.trim().toUpperCase()); }
const BADKEY = /owner|applicant|contact|inspector|builder|email|phone|person|first_name|last_name|contractor_name/i;
const keyHits = {}; let exact = 0; const exactFields = {}; let strings = 0;
const newStrings = new Set();
function walk(o, k, isNew) {
  if (o === null) return;
  if (Array.isArray(o)) return o.forEach(x => walk(x, k, isNew));
  if (typeof o === 'object') { for (const [kk, v] of Object.entries(o)) { if (BADKEY.test(kk) && kk !== 'contractor_type' && kk !== 'is_owner_builder') keyHits[kk] = (keyHits[kk] || 0) + 1; walk(v, kk, isNew); } return; }
  if (typeof o === 'string') { strings++; const u = o.trim().toUpperCase(); if (names.has(u)) { exact++; exactFields[k] = (exactFields[k] || 0) + 1; } if (isNew) newStrings.add(u); }
}
let blocks = 0, newEnt = 0;
for (const [cid, bytes] of carBlocks(car)) {
  blocks++; const j = JSON.parse(bytes.toString());
  if (j.entities) for (const [ec, e] of Object.entries(j.entities)) { const isNew = !v4c.has(ec); if (isNew) newEnt++; walk(e, null, isNew); }
  else walk(j, null, false);
}
// substring scan: every new-record string against a 5,000-name sample
const sample = [...names].filter(n => n.length >= 8).sort().filter((_, i) => i % Math.max(1, Math.floor(names.size / 5000)) === 0).slice(0, 5000);
let sub = 0; const subHits = {}; for (const s of newStrings) for (const n of sample) if (s.includes(n)) { sub++; subHits[s.slice(0,0)+'len'+s.length] = 1; }
console.log(JSON.stringify({ blocks, strings, owner_names: names.size, forbidden_keys: keyHits, exact_value_matches: exact, exact_match_fields: exactFields, new_records: newEnt, new_distinct_strings: newStrings.size, substring_sample: sample.length, substring_matches_new: sub }));
