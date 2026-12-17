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
