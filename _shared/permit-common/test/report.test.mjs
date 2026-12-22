// The report-file reader (_shared/permit-report): blocks cut at the start line, header/footer lines dropped, a field
// joined from two regexes, the page each block starts on. Synthetic text (made-up permits), not a county report.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { handlerSource } from '../build.mjs'

const cfg = {
  key: 'test-report', name: 'Test report', vendor: 'report', state: 'GA', county: 'test', countyName: 'Fayette', fips: '13113',
  endpoint: 'https://example.gov/reports', capture: 'pdf', addressClass: 'normalized_address',
  report: {
    start: '^P[A-Z]{3}-\\d{6}-', drop: ['^Page \\d+ of', '^Permit # Address'],
    fields: { PERMIT: ['^(P[A-Z]{3}-\\d{6}-)', '\\n(\\d{4})\\b'], ADDR: '^P[A-Z]{3}-\\d{6}-\\s+(\\d+ [A-Z ]+? (?:RD|ST|DR))\\b', ISSUED: '(\\d{2}/\\d{2}/\\d{4})' },
  },
  fields: { permit_number: 'PERMIT', address: 'ADDR', issued: 'ISSUED' },
}
const text = [
  '@@PAGE 1', 'Permit # Address Issued', 'PRES-000001- 12 SAMPLE RD 01/05/2026', '2026', 'PRES-000002- 34 EXAMPLE ST 01/06/2026', '2026', 'Page 1 of 2',
  '@@PAGE 2', 'Permit # Address Issued', 'PCOM-000003- 56 TEST DR 01/07/2026', '2026',
].join('\n')

test('report reader: one row per block, joined permit number, page', async () => {
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'report-')), 'h.mjs')
  fs.writeFileSync(f, handlerSource(cfg))
  const m = await import(pathToFileURL(f).href)
  const rows = m.extractAll(text)
  assert.deepEqual(rows.map((r) => [r.permit_number, r.address.line, r.issued, r.page]), [
    ['PRES-000001-2026', '12 SAMPLE RD', '01/05/2026', 1],
    ['PRES-000002-2026', '34 EXAMPLE ST', '01/06/2026', 1],
    ['PCOM-000003-2026', '56 TEST DR', '01/07/2026', 2],
  ])
})

test('report reader: a page of counts only gives no row', async () => {
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'report-')), 'h.mjs')
  fs.writeFileSync(f, handlerSource(cfg))
  const m = await import(pathToFileURL(f).href)
  assert.deepEqual(m.extractAll('@@PAGE 1\nTotal permits issued: 41\nResidential: 30'), [])
})
