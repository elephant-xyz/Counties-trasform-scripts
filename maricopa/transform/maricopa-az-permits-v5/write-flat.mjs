// v5: writeProperties of ../permits-common.mjs, with the property's JSON files written directly in the property directory
// (no data/ subfolder, no symlinks): Elephant CLI 2 (2.0.0-alpha.0) validates / hashes that layout only. Everything else is the same
// (the county transform is run for the parcels with permits and its five identity files are taken; they are read from its data/ folder).
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync, rmSync, readdirSync, existsSync } from 'node:fs';
import { dirname } from 'node:path';
import { link } from '../engine.mjs';

const CONTRACTOR_KEYS = /contractor|licen[sc]e|company|owner|applicant|phone|email/i;

export function writePropertiesFlat({ out, byParcel, county, groups, sample = null, features = () => [] }) {
  rmSync(out, { recursive: true, force: true }); mkdirSync(out, { recursive: true });
  const tmpRoot = `${dirname(out)}/county-identity.tmp`;
  rmSync(tmpRoot, { recursive: true, force: true });
  const SEED_FILES = ['parcel.json', 'address.json', 'relationship_address_parcel.json', 'property.json', `${groups.seed}.json`];
  let wanted = [...byParcel.keys()].sort();
  if (sample) {
    const cand = wanted.filter((id) => byParcel.get(id).length <= 40).map((id) => [id, new Set(features(id, byParcel.get(id)))]);
    const seen = new Set(); const pick = [];
    while (pick.length < sample * 3 && cand.length) {
      let best = 0, bestScore = -1;
      for (let i = 0; i < cand.length && i < 200000; i++) { let s = 0; for (const f of cand[i][1]) if (!seen.has(f)) s++; if (s > bestScore) { best = i; bestScore = s; } }
      const [id, f] = cand.splice(best, 1)[0]; f.forEach((x) => seen.add(x)); pick.push(id);
    }
    wanted = pick;
  }
  const res = { properties: 0, permits: 0, files: 0, addressless: 0, max_permits_on_a_parcel: 0, unjoined: [], written: [] };
  const CHUNK = 20000;
  for (let i = 0; i < wanted.length; i += CHUNK) {
    const ids = wanted.slice(i, i + CHUNK);
    const tmp = `${tmpRoot}/c${i}`;
    execFileSync('node', [`--max-old-space-size=${(county.heapGb ?? 8) * 1024}`, county.transform, county.source, tmp, county.flag ?? '--pins', ids.join(',')],
      { stdio: ['ignore', 'ignore', 'inherit'], maxBuffer: 1 << 28 });
    const made = new Set(existsSync(tmp) ? readdirSync(tmp) : []);
    for (const id of ids) {
      const ps = byParcel.get(id);
      if (!made.has(id)) { if (!sample) res.unjoined.push({ id, n: ps.length }); continue; }
      if (sample && res.properties >= sample) continue;
      const files = {};
      for (const f of SEED_FILES) {
        let p = `${tmp}/${id}/data/${f}`;
        // The county transform reads the lexicon manifest on every run. On 2026-11-30 the manifest served another lexicon version for a few
        // minutes mid-build, so its Seed file had another name: the Seed group is then found by its label and written under the group CID
        // this build started with (the file's content does not depend on the schema CID).
        if (!existsSync(p) && f === `${groups.seed}.json`) {
          const alt = readdirSync(`${tmp}/${id}/data`).filter((x) => /^baf[a-z0-9]+\.json$/.test(x)).find((x) => JSON.parse(readFileSync(`${tmp}/${id}/data/${x}`, 'utf8')).label === 'Seed');
          if (alt) { p = `${tmp}/${id}/data/${alt}`; res.seed_group_found_by_label = (res.seed_group_found_by_label ?? 0) + 1; }
        }
        if (!existsSync(p)) throw new Error(`county transform wrote no ${f} for ${id}`);
        files[f] = JSON.parse(readFileSync(p, 'utf8'));
      }
      if (files['address.json'].unnormalized_address == null) res.addressless++;
      const rels = [];
      ps.sort((x, y) => (x.sort < y.sort ? -1 : x.sort > y.sort ? 1 : 0)).forEach(({ record }, k) => {
        const n = k + 1;
        for (const key of Object.keys(record)) if (key !== 'contractor_type' && CONTRACTOR_KEYS.test(key)) throw new Error(`permit ${record.request_identifier} carries ${key}: contractor / owner data is not written`);
        files[`property_improvement_${n}.json`] = record;
        files[`relationship_property_property_improvement_${n}.json`] = { from: link('property.json'), to: link(`property_improvement_${n}.json`) };
        rels.push(link(`relationship_property_property_improvement_${n}.json`));
      });
      files[`${groups.pi}.json`] = { label: 'Property Improvement', relationships: { property_has_property_improvement: rels } };
      const dir = `${out}/${id}`; mkdirSync(dir, { recursive: true });
      for (const [f, v] of Object.entries(files)) { writeFileSync(`${dir}/${f}`, JSON.stringify(v) + '\n'); res.files++; }
      res.properties++; res.permits += ps.length; res.max_permits_on_a_parcel = Math.max(res.max_permits_on_a_parcel, ps.length); res.written.push(id);
    }
    rmSync(tmp, { recursive: true, force: true });
  }
  rmSync(tmpRoot, { recursive: true, force: true });
  return res;
}
