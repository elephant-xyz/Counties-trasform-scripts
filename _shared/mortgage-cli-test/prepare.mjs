// Test tooling, not product code: turn the documents host.mjs saved (<run>/docs/<n>/row.json and
// document.pdf) into prepared inputs for the county-scripts mortgage package, the way its
// transform.ts header describes. Two receipt variants (--variant):
//   document (default, elephant-cli >= 2.4.0): each loan's PDF is a capture and the package OCRs it
//            itself with the CLI's readCaptureBytes() + ocr(), as the node does:
//     captures/receipt.json   {fips, loans: [{instrumentNumber, ..., sourceUrl, document: "<loan>-document"}]}
//     captures/<loan>-document.pdf
//   pages    (CLI builds without ocr(), e.g. 230def2): text captures the host OCR'd:
//     captures/receipt.json   {fips, loans: [{..., pages: [{vision: "<capture name>"}]}]}
//     captures/<name>.txt     one page's Vision text in the package's own reading order (orderPage)
//   captures.json           {"sourceUrl", "captures": [{"name", "path"}]}
//   parcel.json + address.json   only with a Seed (see --seed)
// One prepared input per seeded loan (property) and, as the package header says, one per loan with no
// parcel (a Seedless Mortgage group keyed by its own root CID; elephant-cli >= 2.5.0, #312).
// The host OCR (ocr.swift) still runs here, for the Seed decision and the prepare.json report only.
//
// OCR: ocr.swift (Apple Vision) on the first `pagesToRead` pages; the package's exported
// `orderPage` turns each page's boxes into text, and `record` + `seed` decide the Seed exactly as
// the node does. No county handler exports a parcelIdentifier yet, so `seed` holds every loan.
//   --seed none      (default) every loan held (no rule) -> Seedless input(s) (elephant-cli >= 2.5.0)
//   --seed county    the county handler's parcelIdentifier (--county-handler <handler.js>), as the
//                    node does: a loan with a parcel + address gets its own seeded input
//   --seed document  TEST ONLY: a loan whose document prints a parcel number and a property address
//                    gets its own input with that printed parcel (no county normalization) and
//                    address as its Seed, so a CLI that requires parcel.json/address.json can run.
//   --seed index     TEST ONLY: the parcel comes from the county index, not the page text: the county
//                    handler's indexParcel(row) (--county-handler) reads the serials its fetch saved on
//                    the row; the package's own seed() still requires the document's property address.
//                    The node does not do this today (its seed() sees only the printed parcel).
//
//   node prepare.mjs --run run/ --package dist/mortgage/handler.js --fips 12345 --source-url https://host/ [--seed document]
import { execFileSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const a = {}
for (let i = 2; i < process.argv.length; i += 2) a[process.argv[i].slice(2)] = process.argv[i + 1]
const run = resolve(a.run ?? 'run')
const pkg = await import(pathToFileURL(resolve(a.package)).href)
const seedMode = a.seed ?? 'none'
// --seed county: the county handler's own parcelIdentifier (--county-handler <handler.js>), as the node does.
const countyHandler =
  seedMode === 'county' || seedMode === 'index'
    ? await import(pathToFileURL(resolve(a['county-handler'])).href)
    : undefined
const countyRule = seedMode === 'county' ? countyHandler.parcelIdentifier : undefined
if (seedMode === 'county' && typeof countyRule !== 'function')
  throw Error('--seed county needs --county-handler exporting parcelIdentifier')
if (seedMode === 'index' && typeof countyHandler.indexParcel !== 'function')
  throw Error('--seed index needs --county-handler exporting indexParcel')
/** --seed index: the index parcel, then the package's own seed() for the address. */
function indexSeed(row, extraction) {
  const ip = countyHandler.indexParcel(row)
  if ('held' in ip) return { held: ip.held }
  return pkg.seed({ ...extraction, parcel_id: ip.parcel }, (p) => p)
}

// OCR once per document; keep the box items so a rerun does not OCR again.
const docsDir = join(run, 'docs')
const docs = readdirSync(docsDir).sort((x, y) => Number(x) - Number(y))
const loans = []
for (const d of docs) {
  const dir = join(docsDir, d)
  const row = JSON.parse(readFileSync(join(dir, 'row.json'), 'utf8'))
  const pdf = join(dir, 'document.pdf')
  if (!existsSync(pdf)) throw Error(`${dir}: no document.pdf`)
  const itemsFile = join(dir, 'vision-items.json')
  if (!existsSync(itemsFile)) {
    const out = execFileSync('swift', [join(here, 'ocr.swift'), pdf, String(pkg.pagesToRead)], {
      maxBuffer: 64 << 20,
    })
    writeFileSync(itemsFile, out)
  }
  const items = JSON.parse(readFileSync(itemsFile, 'utf8'))
  const texts = items.map((page) => pkg.orderPage(page))
  const rec = pkg.record(
    texts.map((vision) => ({ vision })),
    row.recordDate,
  )
  const extraction = { ...row, ...rec.fields }
  const decided =
    seedMode === 'document'
      ? pkg.seed(extraction, (printed) => printed.trim() || null)
      : seedMode === 'index'
        ? indexSeed(row, extraction)
        : pkg.seed(extraction, countyRule)
  loans.push({ n: Number(d), row, texts, record: rec, seed: decided })
  writeFileSync(join(dir, 'record.json'), JSON.stringify({ ...rec, seed: decided }, null, 2))
}

// One prepared input per seeded loan (one per property). Seedless loans: one input per loan with the
// document variant (the package header: "per loan with no parcel"), one input for all of them with the
// pages variant (as before).
const variant = a.variant ?? 'document'
if (variant !== 'document' && variant !== 'pages') throw Error('--variant is document or pages')
const groups = []
for (const l of loans) if ('parcel' in l.seed) groups.push({ name: `loan-${l.n}`, seed: l.seed, loans: [l] })
const seedless = loans.filter((l) => !('parcel' in l.seed))
if (variant === 'document') for (const l of seedless) groups.push({ name: `seedless-loan-${l.n}`, seed: null, loans: [l] })
else if (seedless.length) groups.push({ name: 'seedless', seed: null, loans: seedless })

const prepared = join(run, 'prepared')
rmSync(prepared, { recursive: true, force: true })
const summary = []
for (const g of groups) {
  const dir = join(prepared, g.name)
  mkdirSync(join(dir, 'captures'), { recursive: true })
  const captures = [{ name: 'receipt', path: 'captures/receipt.json' }]
  const receipt = { fips: a.fips, loans: [] }
  for (const l of g.loans) {
    const pages = []
    let document
    if (variant === 'document') {
      document = `loan-${l.n}-document`
      copyFileSync(join(docsDir, String(l.n), 'document.pdf'), join(dir, 'captures', document + '.pdf'))
      captures.push({ name: document, path: `captures/${document}.pdf` })
    } else
      l.texts.forEach((text, p) => {
        const name = `loan-${l.n}-page-${p + 1}-vision`
        writeFileSync(join(dir, 'captures', name + '.txt'), text)
        captures.push({ name, path: `captures/${name}.txt` })
        pages.push({ vision: name })
      })
    const { instrumentNumber, requestIdentifier, recordDate, state, county } = l.row
    receipt.loans.push({
      instrumentNumber,
      requestIdentifier,
      recordDate,
      state,
      county,
      sourceUrl: l.row.source?.detailUrl ?? l.row.sourceUrl ?? a['source-url'],
      ...(document ? { document } : { pages }),
    })
  }
  writeFileSync(join(dir, 'captures', 'receipt.json'), JSON.stringify(receipt, null, 2))
  writeFileSync(join(dir, 'captures.json'), JSON.stringify({ sourceUrl: a['source-url'], captures }, null, 2))
  if (g.seed) {
    writeFileSync(join(dir, 'parcel.json'), JSON.stringify({ parcel_identifier: g.seed.parcel }))
    writeFileSync(join(dir, 'address.json'), JSON.stringify({ unnormalized_address: g.seed.address }))
  }
  rmSync(dir + '.zip', { force: true })
  execFileSync('zip', ['-qrX', dir + '.zip', '.'], { cwd: dir })
  summary.push({ input: g.name, seed: g.seed ? ({ county: 'county parcelIdentifier', index: 'county index (test)' }[seedMode] ?? 'document (test)') : 'none', loans: g.loans.map((l) => l.row.instrumentNumber) })
}
const report = loans.map((l) => ({
  instrumentNumber: l.row.instrumentNumber,
  recordDate: l.row.recordDate,
  pagesOcrd: l.texts.length,
  pagesRead: l.record.pages,
  fields: l.record.fields,
  review: l.record.review,
  checks: l.record.checks,
  seed: l.seed,
}))
writeFileSync(join(run, 'prepare.json'), JSON.stringify({ package: pkg.version, variant, inputs: summary, loans: report }, null, 2))
console.log(JSON.stringify(summary))
