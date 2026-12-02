#!/usr/bin/env node
// The 104 new parcels: run transform.mjs's transformRow() (unchanged, ../src) on each GIS row, with the PIN
// as identifier as for every GIS row, and keep only what item 5 adds: the geometry files and the current
// owner + mailing address (transform.mjs's owner() on OWNER, ADDR1-3 joined). Output NDJSON per REID.
// usage: node gis104.mjs <rows.ndjson> <new104.tsv (reid\tpin)> > gis104.ndjson
import { readFileSync } from 'node:fs';
import { transformRow, owner } from '../src/transforms/wake-nc/transform.mjs';

const [rowsFile, mapFile] = process.argv.slice(2);
const pin2reid = new Map(readFileSync(mapFile, 'utf8').split('\n').filter(Boolean).map((l) => l.split('\t').reverse()));
const manifest = await (await fetch('https://lexicon.elephant.xyz/api/manifest')).json();
const groups = { seed: manifest.Seed.ipfsCid, county: manifest.County.ipfsCid };
const str = (v) => (v == null ? null : String(v).replace(/\s+/g, ' ').trim() || null);
for (const line of readFileSync(rowsFile, 'utf8').split('\n').filter(Boolean)) {
  const row = JSON.parse(line);
  const p = row.feature.properties; const pin = str(p.PIN_NUM);
  const reid = pin2reid.get(pin);
  if (!reid || str(p.REID) !== reid) throw new Error(`PIN ${pin}: REID ${p.REID} is not the expected account ${reid}`);
  const { files } = transformRow([row], pin, groups);
  const geoms = Object.keys(files).filter((f) => /^geometry_\d+\.json$/.test(f)).sort().map((f) => files[f]);
  const o = owner(p.OWNER);
  const ownerFile = o ? files[`${o.kind}_1.json`] ?? null : null;
  const mail = [str(p.ADDR1), str(p.ADDR2), str(p.ADDR3)].filter(Boolean).join(', ');
  process.stdout.write(JSON.stringify({ reid, pin, geoms, kind: o?.kind ?? (str(p.OWNER) ? 'unparsed' : 'none'), owner_record: ownerFile, mail_record: ownerFile && mail ? files['address_2.json'] : null }) + '\n');
}
