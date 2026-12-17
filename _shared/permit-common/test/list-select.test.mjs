// cfg.listSelect: a list-driven capture that lists several permits is tied to the index row's permit; without the
// option the unit is what it always was (the row the request names, no captures.json `permit`).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { listUnit } from '../pipeline.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
// the real theRecord / requestedId from common.js (a plain script inlined into handlers)
const common = fs.readFileSync(path.join(here, '..', 'common.js'), 'utf8')
const theRecord = new Function(common + '\nreturn theRecord;')()

const VENDOR = {
  rows: (text) => JSON.parse(text),
  normalize: (r) => ({ permit_number: r.no, parcel: r.ppn }),
}
const page = JSON.stringify([
  { no: 'R-02792-26', ppn: '03312B22034' },
  { no: 'R-02793-26', ppn: '01603C08045' },
  { no: 'R-02797-26', ppn: '03011A19030' },
])
const dayList = { method: 'GET', url: 'https://example.test/permitList.php', multiValueQueryString: { code: ['R'], sDate: ['12/15/26'], eDate: ['12/15/26'] } }
const mod = (CONFIG) => ({ extract: (text, req, select) => theRecord(VENDOR, text, req, CONFIG, select) })

test('without listSelect the unit is unchanged: no select, the request decides', () => {
  const cfg = {}
  const u = listUnit(mod(cfg), page, { permitNumber: 'R-02793-26', request: dayList }, cfg)
  assert.equal(u.select, null)
  assert.equal(u.id, 'R-02793-26')
  // the day list names no permit, so the first row is taken, exactly as before
  assert.equal(u.norm.permit_number, 'R-02792-26')
})

test("with listSelect the row whose permit number matches the index row's is picked and named", () => {
  const cfg = { listSelect: true }
  const u = listUnit(mod(cfg), page, { permitNumber: 'R-02797-26', request: dayList }, cfg)
  assert.deepEqual(u, { id: 'R-02797-26', select: 'R-02797-26', norm: { permit_number: 'R-02797-26', parcel: '03011A19030' } })
  // case and outer spaces do not matter, as for seed-driven selection
  assert.equal(listUnit(mod(cfg), page, { permitNumber: ' r-02793-26 ', request: dayList }, cfg).norm.parcel, '01603C08045')
})

test('with listSelect a permit missing from the list fails instead of taking another row', () => {
  const cfg = { listSelect: true }
  assert.throws(() => listUnit(mod(cfg), page, { permitNumber: 'R-09999-26', request: dayList }, cfg), /answer has no permit R-09999-26/)
  assert.throws(() => listUnit(mod(cfg), page, { permitNumber: '', request: dayList }, cfg), /names no permit/)
})

test('the handler side: theRecord with the captures.json permit picks the same row', () => {
  assert.equal(theRecord(VENDOR, page, dayList, {}, 'R-02793-26').parcel, '01603C08045')
})
