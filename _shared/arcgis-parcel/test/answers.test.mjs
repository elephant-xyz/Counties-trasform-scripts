// The engine reads ArcGIS answers, Socrata / JSON-API rows and OData {value: [...]} alike, and matches the parcel id
// without leading zeros. Each case runs the engine in a temporary folder laid out like a prepared parcel.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { arcgisParcel } = require('../engine.js');
const SKELETONS = JSON.parse(fs.readFileSync(new URL('../skeletons.json', import.meta.url), 'utf8'));
const { parseAddress } = await import('../../address-repair/address.mjs');

const row = {
  parcel_id: '4008701', owner: 'Pershadsingh, Carey O Jr', property_street_number: '2549', property_street_name: 'Hale',
  property_street_type: 'ST', property_city: 'Norfolk', property_zip: '23513', acreage: '0.1607', current_total_value: '312000',
  improvement_year_built: '1925', transfer_date: '2019-05-31T00:00:00.000', consideration: '210000',
};
const CONFIG = {
  countyName: 'Norfolk city', state: 'VA', idField: 'parcel_id',
  fields: { owner: 'owner', acres: 'acreage', market_value: 'current_total_value', year_built: 'improvement_year_built',
    sale_date: 'transfer_date', sale_price: 'consideration' },
};

function runIn(answer, seedId = '04008701', file = `${seedId}.json`) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'arcgis-parcel-'));
  const cwd = process.cwd();
  try {
    fs.writeFileSync(path.join(dir, 'parcel.json'), JSON.stringify({ parcel_identifier: seedId }));
    fs.writeFileSync(path.join(dir, 'unnormalized_address.json'), JSON.stringify({ full_address: '2549 HALE ST, NORFOLK, VA 23513' }));
    fs.writeFileSync(path.join(dir, file), JSON.stringify(answer));
    process.chdir(dir);
    arcgisParcel(CONFIG, SKELETONS, parseAddress);
    const read = (f) => JSON.parse(fs.readFileSync(path.join(dir, 'data', f), 'utf8'));
    return { property: read('property.json'), sale: read('sales_history_1.json'), files: fs.readdirSync(path.join(dir, 'data')) };
  } finally {
    process.chdir(cwd);
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test('Socrata rows (a JSON array) are read like ArcGIS features', () => {
  const r = runIn([row]);
  assert.equal(r.property.parcel_identifier, '04008701');
  assert.equal(r.sale.ownership_transfer_date, '2019-05-31');
  assert.equal(r.sale.purchase_price_amount, 210000);
});

test('OData {value: [...]} and ArcGIS {features: [...]} give the same records', () => {
  const a = runIn({ value: [row] });
  const b = runIn({ features: [{ attributes: row }] });
  assert.deepEqual(a.property, b.property);
  assert.deepEqual(a.files.sort(), b.files.sort());
});

test('the parcel id matches without leading zeros, and a different id still fails', () => {
  assert.doesNotThrow(() => runIn([row], '04008701'));
  assert.throws(() => runIn([{ ...row, parcel_id: '4008702' }], '04008701'), /no feature with parcel_id/);
});

test('a JSON answer the node saved as input.html is read too', () => {
  assert.deepEqual(runIn([row], '04008701', 'input.html').property, runIn([row]).property);
});

test('an HTML record page is read as label/value pairs', () => {
  const page = '<html><script>x="PRIMARY OWNER"</script><table>' +
    '<tr><td>Parcel NUMBER</td><td>040-08-701</td></tr><tr><td>PRIMARY OWNER</td><td>Pershadsingh, Carey O Jr</td></tr>' +
    '<tr><td>FULL CASH VALUE</td><td>$312,000.00</td></tr><tr><td>DATE OF RECORDING</td><td>2019-05-31</td></tr>' +
    '<tr><td>SALE AMOUNT</td><td>$210,000.00</td></tr></table></html>';
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'arcgis-parcel-'));
  const cwd = process.cwd();
  try {
    fs.writeFileSync(path.join(dir, 'parcel.json'), JSON.stringify({ parcel_identifier: '04008701' }));
    fs.writeFileSync(path.join(dir, 'input.html'), page);
    process.chdir(dir);
    arcgisParcel({ countyName: 'Norfolk city', state: 'VA', idField: 'Parcel NUMBER',
      fields: { owner: 'PRIMARY OWNER', market_value: 'FULL CASH VALUE', sale_date: 'DATE OF RECORDING', sale_price: 'SALE AMOUNT' } },
      SKELETONS, parseAddress);
    const sale = JSON.parse(fs.readFileSync(path.join(dir, 'data', 'sales_history_1.json'), 'utf8'));
    assert.equal(sale.purchase_price_amount, 210000);
    assert.equal(sale.ownership_transfer_date, '2019-05-31');
  } finally {
    process.chdir(cwd);
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('idDigitsOnly matches an account printed without its letter prefix', () => {
  const page = '<table><tr><td>Parcel ID</td><td>83560-84-17-39150</td></tr><tr><td>Owner</td><td>X</td></tr></table>';
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'arcgis-parcel-'));
  const cwd = process.cwd();
  try {
    fs.writeFileSync(path.join(dir, 'parcel.json'), JSON.stringify({ parcel_identifier: 'R83560841739150' }));
    fs.writeFileSync(path.join(dir, 'input.html'), page);
    process.chdir(dir);
    const cfg = { countyName: 'Tulsa', state: 'OK', idField: 'Parcel ID', fields: {} };
    assert.throws(() => arcgisParcel(cfg, SKELETONS, parseAddress), /no feature/);
    assert.doesNotThrow(() => arcgisParcel({ ...cfg, idDigitsOnly: true }, SKELETONS, parseAddress));
  } finally {
    process.chdir(cwd);
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('header-row tables give row:<header> from the first data row, past a second header row', () => {
  const page = '<table><tr><th>Parcel ID</th><th>Owner</th></tr><tr><td>83560-84-17-39150</td><td>COPELAND KELLY</td></tr></table>' +
    '<table><tr><th>Tax Year</th><th>Yr Blt</th><th>Livable</th></tr><tr><th>Imp #</th><th colspan="2">Use</th></tr>' +
    '<tr><td>2026</td><td>1983</td><td>1,533 sqft</td></tr></table>';
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'arcgis-parcel-'));
  const cwd = process.cwd();
  try {
    fs.writeFileSync(path.join(dir, 'parcel.json'), JSON.stringify({ parcel_identifier: 'R83560841739150' }));
    fs.writeFileSync(path.join(dir, 'input.html'), page);
    process.chdir(dir);
    arcgisParcel({ countyName: 'Tulsa', state: 'OK', idField: 'row:Parcel ID', idDigitsOnly: true, fields: { year_built: 'row:Yr Blt' } }, SKELETONS, parseAddress);
    const prop = JSON.parse(fs.readFileSync(path.join(dir, 'data', 'property.json'), 'utf8'));
    assert.equal(prop.property_structure_built_year, 1983);
  } finally {
    process.chdir(cwd);
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('a parcel answered as several polygon pieces is read from its fullest piece', () => {
  const empty = { parcel_id: '4008701', owner: null, acreage: ' ', transfer_date: null, consideration: null };
  const a = runIn({ features: [{ attributes: empty }, { attributes: row }] });
  const b = runIn({ features: [{ attributes: row }] });
  assert.deepEqual(a.property, b.property);
  assert.deepEqual(a.sale, b.sale);
  assert.deepEqual(a.files.sort(), b.files.sort());
});
