// Write one property directory for the property_improvement group: Seed files (as given) +
// property.json + property_improvement_N.json + relationship files + PI root.
// Contractor / owner keys are refused (decision 2026-11-14; NC has no DBPR path).
import { mkdirSync, writeFileSync } from 'node:fs';
import { SEED, PI } from './published-pi.mjs';

const link = (f) => ({ '/': `./${f}` });
const CONTRACTOR_KEYS = /contractor|licen[sc]e|company|owner|applicant|phone|email/i;

export function writeProperty(outDir, dirName, seedFiles, property, records) {
  const files = { ...seedFiles, 'property.json': property };
  const rels = [];
  records.forEach((record, k) => {
    const n = k + 1;
    for (const key of Object.keys(record)) if (key !== 'contractor_type' && CONTRACTOR_KEYS.test(key)) throw new Error(`permit ${record.request_identifier} carries ${key}`);
    if (record.contractor_type !== null) throw new Error(`permit ${record.request_identifier} has a contractor_type`);
    files[`property_improvement_${n}.json`] = record;
    files[`relationship_property_property_improvement_${n}.json`] = { from: link('property.json'), to: link(`property_improvement_${n}.json`) };
    rels.push(link(`relationship_property_property_improvement_${n}.json`));
  });
  files[`${PI}.json`] = { label: 'Property Improvement', relationships: { property_has_property_improvement: rels } };
  if (!files[`${SEED}.json`]) throw new Error(`no Seed for ${dirName}`);
  const dir = `${outDir}/${dirName}`; mkdirSync(dir, { recursive: true });
  for (const [f, v] of Object.entries(files)) writeFileSync(`${dir}/${f}`, JSON.stringify(v) + '\n');
  return Object.keys(files).length;
}
