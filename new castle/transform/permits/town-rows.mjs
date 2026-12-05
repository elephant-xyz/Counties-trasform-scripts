#!/usr/bin/env node
// New Castle County, DE, town permits: captures -> inputs of the team kit's `permit-bulk snapshot`.
// Writes parcel-index.csv, de-ospc.ndjson, smyrna.ndjson and plan.json to <out>.
//
// de-ospc: Delaware Office of State Planning Coordination building permits, for the seven towns with no
// public permit search. It prints a parcel and a year; no permit number, date or status, so it is an
// optional source (left out of the snapshot unless `--include de-ospc`).
// smyrna: the town's CivicGov list (capture/smyrna.py parse). Contractor names are not read.
// Usage: node town-rows.mjs <county source dir> <de-ospc dir> <smyrna dir> <out>
import { createReadStream, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createGunzip } from 'node:zlib';
import { createInterface } from 'node:readline';

const [src, ospc, smyrna, out] = process.argv.slice(2);
if (!out) { console.error('usage: node town-rows.mjs <county source dir> <de-ospc dir> <smyrna dir> <out>'); process.exit(1); }

// Parcels layer INCORP and state layer JURISDICTION -> jurisdiction key of docs/new-castle-sources.yaml
const SCOPE = {
  'WILMINGTON PROPERTY TAX AREA': 'wilmington', 'NEWARK PROPERTY TAX AREA': 'newark', 'MIDDLETOWN PROPERTY TAX AREA': 'middletown',
  'NEWCASTLE PROPERTY TAX AREA': 'new-castle-city', 'ELSMERE PROPERTY TAX AREA': 'elsmere', 'TOWNSEND PROPERTY TAX AREA': 'townsend',
  'DEL.CITY PROPERTY TAX AREA': 'delaware-city', 'BELLEFONTE PROPERTY TAX AREA': 'bellefonte', 'NEWPORT PROPERTY TAX AREA': 'newport',
  'ODESSA PROPERTY TAX AREA': 'odessa', 'ARDEN PROPERTY TAX AREA': 'arden', 'ARDENTOWN PROPERTY TAX AREA': 'ardentown',
  'SMYRNA PROPERTY TAX AREA': 'smyrna', 'ARDENCROFT PROPERTY TAX AREA': 'ardencroft', 'CLAYTON PROPERTY TAX AREA': 'clayton',
};
const TOWN = { 'Delaware City': 'delaware-city', 'New Castle': 'new-castle-city', Middletown: 'middletown', Elsmere: 'elsmere', Townsend: 'townsend', Odessa: 'odessa', Clayton: 'clayton' };
const OSPC_TYPE = { R: 'ResidentialConstruction', NR: 'CommercialConstruction', Mixed: 'GeneralBuilding' };
// Smyrna: permits on New Castle County parcels (10-digit PRCLID); the rest are Kent County's.
const SMYRNA_TYPE = {
  'Building Permit- Commercial': 'CommercialConstruction', 'Building Permit- Residential': 'ResidentialConstruction',
  'Category A Site Plan - Permit': 'SiteDevelopment', 'Zoning Compliance - Permit': 'AdministrativeApproval',
  // scope not stated by one trade or structure type: the general type
  'Sign Permit': 'GeneralBuilding', 'Accessory Permit- Residential': 'GeneralBuilding',
  'Accessory Permit- Residential (Demo/Relocating)': 'GeneralBuilding', 'M.E.P Permit (Mechanical/Electric/Plumbing)': 'GeneralBuilding',
};
const SMYRNA_STATUS = { Approved: 'Permitted', Pending: 'Planned' };
// County permit types for a new building: the state copy of one of these, same parcel, within a year, is a duplicate.
const NEW_BUILDING = new Set(['SINGLE FAMILY DWELLING', 'SINGLE FAMILY BY HOMEOWNER', 'MULTI-FAMILY RESIDENTIAL', 'MODULAR HOME', 'COMMERCIAL BUILDING PERMIT']);
const CAVEAT = 'State planning-office copy: parcel and year only, no permit number, date or status.';
const str = (v) => String(v ?? '').replace(/\s+/g, ' ').trim() || null;
const lines = (file) => readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
const ndjson = (file, rows) => writeFileSync(`${out}/${file}`, rows.map((r) => `${JSON.stringify(r)}\n`).join(''));

async function* features(file) {
  for await (const l of createInterface({ input: createReadStream(file).pipe(createGunzip()), crlfDelay: Infinity })) {
    const f = JSON.parse(l).feature; yield f.properties ?? f.attributes;
  }
}

mkdirSync(out, { recursive: true });
const csv = ['parcel_id,address,zip,scope'];
for await (const a of features(`${src}/rows.ndjson.gz`)) {
  if (a.PRCLID) csv.push([a.PRCLID, str(a.ADDRESS)?.replaceAll(',', ' ') ?? '', str(a.PROPZIP)?.slice(0, 5) ?? '', SCOPE[a.INCORP] ?? 'unincorporated-new-castle'].join(','));
}
writeFileSync(`${out}/parcel-index.csv`, `${csv.join('\n')}\n`);

const built = new Map(); // parcel -> years of its county new-building permits
for await (const a of features(`${src}/permits-3/rows.ndjson.gz`)) {
  const ms = a.ISSDTTM ?? a.APDTTM;
  if (NEW_BUILDING.has(str(a.APDESC)) && ms) (built.get(a.PRCLID) ?? built.set(a.PRCLID, []).get(a.PRCLID)).push(new Date(ms).getUTCFullYear());
}

const layer = 'https://enterprise.firstmap.delaware.gov/arcgis/rest/services/PlanningCadastre/DE_Planning_Development/FeatureServer/3';
let duplicates = 0;
const state = Object.fromEntries(Object.values(TOWN).map((k) => [k, []]));
for (const r of lines(`${ospc}/receipts.ndjson`)) for (const { attributes: a } of JSON.parse(readFileSync(`${ospc}/${r.file}`, 'utf8')).features) {
  const town = TOWN[a.JURISDICTION];
  if (!town || a.COUNTY !== 'New Castle County') continue;
  if (built.get(str(a.PARCEL_ID))?.some((y) => Math.abs(y - Number(a.P_YEAR)) <= 1)) { duplicates++; continue; }
  state[town].push({
    id: a.GLOBALID, parcel: str(a.PARCEL_ID), permitType: OSPC_TYPE[a.R_NR] ? `${a.R_NR} ${a.RECTYPE}` : null, sourceUrl: `${layer}/${a.OBJECTID}`,
    request: { method: 'GET', url: r.url }, sourceRole: 'secondary', lexicon: { improvement_type: OSPC_TYPE[a.R_NR] ?? null },
  });
}
const sources = Object.entries(state).filter(([, rows]) => rows.length).map(([town, rows]) => {
  ndjson(`de-ospc-${town}.ndjson`, rows);
  return { sourceKey: `de-ospc-${town}`, sourceSystem: 'de_ospc_building_permits', jurisdictionKey: town, rows: `de-ospc-${town}.ndjson`, optional: true, caveat: CAVEAT };
});
ndjson('smyrna.ndjson', lines(`${smyrna}/permits.ndjson`).filter((r) => /^\d{10}$/.test(r['Parcel #'] ?? '')).map((r) => ({
  id: String(r.id), permitNumber: r['Permit #'], permitType: r['Permit Type'], status: r.Status, applied: r['File Date'], address: r.Location, zip: r.Zip,
  parcel: r['Parcel #'], sourceUrl: r.source_url, lexicon: { improvement_type: SMYRNA_TYPE[r['Permit Type']] ?? null, improvement_status: SMYRNA_STATUS[r.Status] ?? null },
})));
sources.unshift({ sourceKey: 'smyrna', sourceSystem: 'smyrna_civicgov', jurisdictionKey: 'smyrna', rows: 'smyrna.ndjson' });
writeFileSync(`${out}/plan.json`, `${JSON.stringify({ countyKey: 'new-castle', countyName: 'New Castle', parcelIndex: 'parcel-index.csv', sources }, null, 2)}\n`);
console.log(JSON.stringify({ duplicates_of_county_permits: duplicates }), JSON.stringify(Object.fromEntries(Object.entries(state).map(([k, v]) => [k, v.length]))));
