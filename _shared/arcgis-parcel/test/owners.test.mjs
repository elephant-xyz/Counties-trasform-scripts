// Owner lines: a company name never ends in a bare connector (AND, &), and a line that is a company only because of a
// trustee marker (TR / TRE) names people acting as trustees: they are written as people, unless the line mixes name orders.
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

const CONFIG = {
  countyName: 'Adams', state: 'CO', idField: 'PARCELNB',
  fields: { owner: ['OWNERNAME1', 'OWNERNAME2'], mail_street: 'MAIL1', mail_city: 'MCITY', mail_state: 'MST', mail_zip: 'MZIP' },
};

function owners(attrs) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'arcgis-owner-'));
  const cwd = process.cwd();
  const err = console.error; console.error = () => {};
  try {
    fs.writeFileSync(path.join(dir, 'parcel.json'), JSON.stringify({ parcel_identifier: '1' }));
    fs.writeFileSync(path.join(dir, 'unnormalized_address.json'), JSON.stringify({ full_address: '1 MAIN ST, DENVER, CO 80202' }));
    const a = { PARCELNB: '1', MAIL1: '1 MAIN ST', MCITY: 'DENVER', MST: 'CO', MZIP: '80202', ...attrs };
    fs.writeFileSync(path.join(dir, '1.json'), JSON.stringify({ features: [{ attributes: a }] }));
    process.chdir(dir);
    arcgisParcel(CONFIG, SKELETONS, parseAddress);
    const files = fs.readdirSync(path.join(dir, 'data'));
    const read = (f) => JSON.parse(fs.readFileSync(path.join(dir, 'data', f), 'utf8'));
    return {
      companies: files.filter((f) => /^company_\d+\.json$/.test(f)).map((f) => read(f).name),
      people: files.filter((f) => /^person_\d+\.json$/.test(f)).map((f) => read(f).last_name),
    };
  } finally {
    console.error = err;
    process.chdir(cwd);
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test('two trusts joined by a trailing AND stay two companies, without the AND', () => {
  const r = owners({ OWNERNAME1: 'GONZALEZ ROBERTO M REVOCABLE TRUST AND', OWNERNAME2: 'GONZALEZ HILDA M REVOCABLE TRUST' });
  assert.deepEqual(r.companies.sort(), ['GONZALEZ HILDA M REVOCABLE TRUST', 'GONZALEZ ROBERTO M REVOCABLE TRUST']);
});

test('a condominium trust (CONDO TR) is a company, not a trustee line', () => {
  const r = owners({ OWNERNAME1: 'ONE ACHORN CIRCLE CONDO TR', OWNERNAME2: null });
  assert.deepEqual(r.companies, ['ONE ACHORN CIRCLE CONDO TR']);
});

test('a company name never ends in a bare connector', () => {
  const r = owners({ OWNERNAME1: 'SMITH FAMILY TRUST AND', OWNERNAME2: null });
  assert.deepEqual(r.companies, ['SMITH FAMILY TRUST']);
});

test('a trustee line names people: the TR / TRUSTEE label is dropped and the names are written as people', () => {
  const r = owners({ OWNERNAME1: 'HADGIS JOHN S TRUSTEE', OWNERNAME2: 'CAVOSSA ANTHONY A & JOYCE M TR' });
  assert.deepEqual(r.companies, []);
  assert.deepEqual(r.people.sort(), ['Cavossa', 'Cavossa', 'Hadgis']);
});

test('a trustee line mixing name orders is not written (it cannot be read without guessing)', () => {
  const r = owners({ OWNERNAME1: 'EVELYN K GALLONI TR & GALLONI,EVELYN K TRE', OWNERNAME2: null });
  assert.deepEqual(r.companies, []);
  assert.deepEqual(r.people, []);
});

test('a trustee line with only initials for a first name is not written', () => {
  const r = owners({ OWNERNAME1: 'GOMBERT TE LJ TR ET AL', OWNERNAME2: null });
  assert.deepEqual(r.companies, []);
  assert.deepEqual(r.people, []);
});

test('a real trust or company with a trustee marker is still a company', () => {
  const r = owners({ OWNERNAME1: 'JONES FAMILY TRUST TR', OWNERNAME2: null });
  assert.deepEqual(r.companies, ['JONES FAMILY TRUST TR']);
});
