#!/usr/bin/env node
// One permit source end to end with Elephant CLI 2, from the permits the test host saved:
//   Seed (the permit's own parcel number + its printed site address) -> transform v2 (--embed-captures) -> validate
//   -> hash -> validate CAR. A permit that names no parcel is reported, never linked by guess.
// Usage: node _shared/permit-common/pipeline.mjs <county-dir> <source_key> <prepared-dir> <work-dir>
//   <prepared-dir>: what test-host.mjs wrote (<permit>/row.json + the saved part). ELEPHANT_CLI = Elephant CLI 2.
// Writes <work-dir>/result.json. Publishes nothing.
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync, spawnSync } from 'node:child_process'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { buildCounty } from './build.mjs'
import { makeHost } from './test-host.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const repo = path.resolve(here, '../..')
const E = process.env.ELEPHANT_CLI || 'elephant-cli'
const out = (r) => String((r.stderr || '') + (r.stdout || '') + (r.error ? r.error.message : ''))

const csvCell = (v) => {
  const s = v == null ? '' : String(v)
  return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s
}
// The lexicon schema cache is read offline first (the schema manifest fetch answers 502 now and then), online second.
// PERMIT_PIN_SCHEMAS=1 keeps every call offline, so a pinned ELEPHANT_SCHEMA_CACHE_DIR (a manifest the CLI build
// matches) is never replaced by a newer published manifest.
const sh = (args, cwd) => {
  const r = spawnSync(E, ['--offline', ...args], { cwd, encoding: 'utf8' })
  if (process.env.PERMIT_PIN_SCHEMAS === '1') return r
  return r.status === 2 && /schema|manifest/i.test(String(r.stderr)) ? spawnSync(E, args, { cwd, encoding: 'utf8' }) : r
}
const zipDir = (dir, zip) => execFileSync('zip', ['-qr', zip, '.'], { cwd: dir })

// A permit's own parcel number is used only when it is in the county's format (cfg.parcelPattern: the idPattern of
// the county's county.js). A number in another format (a city's internal parcel key, a map-lot) makes a Seed that
// validates but never joins the county data, so it is dropped and the permit falls back to the exact-address lookup.
export function countyParcel(parcel, pattern) {
  if (parcel == null || parcel === '') return { parcel: null }
  if (!pattern) return { parcel: String(parcel) }
  const re = new RegExp(pattern)
  if (re.test(String(parcel))) return { parcel: String(parcel) }
  // the same number printed with separators (San Diego's 502-201-11-00 is APN 5022011100)
  const compact = String(parcel).replace(/[\s.-]/g, '')
  if (re.test(compact)) return { parcel: compact, reformatted: String(parcel) }
  return { parcel: null, dropped: String(parcel), reason: `source parcel ${parcel} is not in the county format /${pattern}/` }
}

// The parcel ids whose site address (one field, or the listed parts joined with spaces) equals the street line,
// ignoring case and repeated spaces.
// Street types and directions are compared in their USPS Publication 28 abbreviation ("SEACLUSION LOOP" is the layer's
// "SEACLUSION LP"); both sides map the same way, so a street name is never changed, only spelled one way.
const USPS = {
  ALLEY: 'ALY', AVENUE: 'AVE', AV: 'AVE', BOULEVARD: 'BLVD', BLV: 'BLVD', CIRCLE: 'CIR', CIRCL: 'CIR', COURT: 'CT', COVE: 'CV',
  CROSSING: 'XING', DRIVE: 'DR', DRV: 'DR', EXPRESSWAY: 'EXPY', HIGHWAY: 'HWY', HWAY: 'HWY', LANE: 'LN', LOOP: 'LP', PARKWAY: 'PKWY',
  PKY: 'PKWY', PLACE: 'PL', PLAZA: 'PLZ', POINT: 'PT', ROAD: 'RD', RIDGE: 'RDG', SQUARE: 'SQ', STREET: 'ST', STR: 'ST', TERRACE: 'TER',
  TERR: 'TER', TRAIL: 'TRL', TRL: 'TRL', TRAILS: 'TRLS', WAY: 'WAY', RUN: 'RUN', PIKE: 'PIKE', PASS: 'PASS', PATH: 'PATH', BEND: 'BND',
  CREEK: 'CRK', CRESCENT: 'CRES', GLEN: 'GLN', GROVE: 'GRV', HEIGHTS: 'HTS', HOLLOW: 'HOLW', LANDING: 'LNDG', MEADOWS: 'MDWS',
  ORCHARD: 'ORCH', PARK: 'PARK', TRACE: 'TRCE', VIEW: 'VW', VILLAGE: 'VLG', VISTA: 'VIS', WALK: 'WALK',
  NORTH: 'N', SOUTH: 'S', EAST: 'E', WEST: 'W', NORTHEAST: 'NE', NORTHWEST: 'NW', SOUTHEAST: 'SE', SOUTHWEST: 'SW',
}
export const streetKey = (v) => String(v == null ? '' : v).toUpperCase().replace(/[.,]/g, ' ').split(/\s+/).filter(Boolean).map((w) => USPS[w] || w).join(' ')

// A unit printed after the street line ("11725 FOX RD #C", "3500 OLEANDER DR UNIT E22"): { street, unit } or null.
export function splitUnit(street) {
  const m = /^(.*?\d.*?\S)\s*(?:#\s*|\b(?:UNIT|APT|APARTMENT|STE|SUITE|BLDG|BUILDING|LOT|SPC|SPACE|RM|ROOM)\b\.?\s*#?\s*)([A-Z0-9][A-Z0-9 -]*)$/i.exec(String(street).trim())
  return m ? { street: m[1].trim(), unit: m[2].trim() } : null
}

const situsLine = (a, L) => {
  const parts = Array.isArray(L.situs) ? L.situs : null
  return parts ? parts.map((k) => a[k]).filter((v) => v != null && String(v).trim() !== '').join(' ') : a[L.situs]
}

// The parcel ids whose site address equals the street line, ignoring case, repeated spaces and the spelling of street
// types and directions. A street line with a unit that no parcel carries is matched on its building address only when
// exactly one parcel has that address and no parcel at that number carries a unit there (a building on one parcel,
// not per-unit condominium parcels); otherwise it matches nothing.
export function matchingParcels(features, L, street) {
  const ids = (key) => [...new Set(features.filter((f) => streetKey(situsLine(f.attributes, L)) === key).map((f) => String(f.attributes[L.idField]).trim()))]
  const exact = ids(streetKey(street))
  if (exact.length) return exact
  const u = splitUnit(street)
  if (!u) return exact
  const bare = streetKey(u.street)
  const unitParcels = features.filter((f) => { const k = streetKey(situsLine(f.attributes, L)); return k !== bare && k.startsWith(bare + ' ') })
  const one = ids(bare)
  return one.length === 1 && !unitParcels.length ? one : []
}

// The one site address the county parcel layer gives a parcel (`addressLookup`: { layer, idField, situs (a field, or
// a list of address-part fields), city?, zip?, state?, idNumeric? }). Rows that repeat the same address count once;
// no address, or two different ones, gives none rather than a guess.
export function addressFromFeatures(features, L, state) {
  const norm = (v) => String(v == null ? '' : v).toUpperCase().replace(/\s+/g, ' ').trim()
  const parts = Array.isArray(L.situs) ? L.situs : [L.situs]
  const found = new Set()
  for (const f of features) {
    const a = f.attributes || {}
    const line = norm(parts.map((k) => a[k]).filter((v) => v != null && String(v).trim() !== '').join(' '))
    // a house number and a street; a grid road name alone (Indiana '600 N' is County Road 600 North) is no site address
    if (!/^\d+[A-Z]?\s+\S/.test(line) || /^\d+[A-Z]?\s+(N|S|E|W|NE|NW|SE|SW|NORTH|SOUTH|EAST|WEST)$/.test(line)) continue
    const city = L.city ? norm(a[L.city]) : ''
    const zip = L.zip ? (String(a[L.zip] == null ? '' : a[L.zip]).match(/\d{5}/) || [''])[0] : ''
    found.add([line, city, [L.state || state, zip].filter(Boolean).join(' ')].filter(Boolean).join(', '))
  }
  return found.size === 1 ? { address: [...found][0] } : { reason: found.size ? `parcel has ${found.size} different site addresses` : 'parcel has no site address in the layer' }
}

async function lookupAddress(L, parcel, state, saveTo) {
  const id = String(parcel).replace(/'/g, "''")
  const parts = Array.isArray(L.situs) ? L.situs : [L.situs]
  const q = new URLSearchParams({ where: `${L.idField} = ${L.idNumeric ? Number(parcel) : `'${id}'`}` + (L.where ? ` AND ${L.where}` : ''), outFields: [L.idField, ...parts, L.city, L.zip].filter(Boolean).join(','), returnGeometry: 'false', f: 'json' })
  const host = makeHost({ outDir: path.dirname(saveTo) })
  try {
    const r = await host.tools.http.request({ url: L.layer + '?' + q, headers: { accept: 'application/json' } })
    fs.writeFileSync(saveTo, r.body)
    const j = JSON.parse(r.body.toString('utf8'))
    if (j.error || !Array.isArray(j.features)) return { reason: 'layer answered no features ' + JSON.stringify(j.error || '').slice(0, 120) }
    return addressFromFeatures(j.features, L, state)
  } catch (e) {
    return { reason: 'address lookup failed: ' + String(e.message).slice(0, 200) }
  } finally {
    host.cleanup()
  }
}

// A permit that prints no parcel number is linked only when its street line matches exactly one parcel's site address
// in the county parcel layer (`parcelLookup`: { layer, idField, situs (a field, or a list of address-part fields), zip?, where? }): one read-only query per permit,
// through the test host (host lock, pacing, robots.txt). The comparison ignores case and repeated spaces only.
// The longest word of the street name: not the house number, a unit, a direction or a street type.
export function nameWord(street) {
  const u = splitUnit(street)
  const words = (u ? u.street : String(street)).toUpperCase().replace(/[^A-Z0-9 ]/g, ' ').split(/\s+/).slice(1)
  const skip = new Set([...Object.keys(USPS), ...Object.values(USPS)])
  const w = words.filter((x) => /^[A-Z][A-Z0-9]{2,}$/.test(x) && !skip.has(x)).sort((a, b) => b.length - a.length)[0]
  return w || null
}

// A permit parcel number in another format than the county's that the county layer itself carries in a second field
// (`parcelLookup.byParcel`: NC OneMap altparno, the county's own PIN next to its parno): one read-only query, linked only
// when exactly one county parcel id has that number.
//
// `byParcel` is either a field name of the lookup layer itself (NC altparno) or its own layer:
// { layer, field, idField, where?, source } (St. Joseph IN: SJCGIS Parcel25 prints the key number PARCELID next to the
// state parcel number PARCELSTAT). The county id found must also fit the source's parcelPattern.
export function byParcelLayer(L) {
  const b = L.byParcel
  if (!b) return null
  if (typeof b === 'string') return { layer: L.layer, idField: L.idField, byParcel: b, where: L.where }
  if (!b.layer || !b.field || !b.idField) throw new Error('parcelLookup.byParcel needs layer, field and idField')
  return { layer: b.layer, idField: b.idField, byParcel: b.field, where: b.where }
}

export function pickByParcel(features, L, printed, pattern) {
  const ids = parcelsByNumber(features.filter((f) => String(f.attributes[L.byParcel]).trim() === String(printed).trim()), L)
  if (ids.length !== 1) return { reason: ids.length ? `${L.byParcel} ${printed} is on ${ids.length} parcels` : `no parcel has ${L.byParcel} ${printed}` }
  if (pattern && !new RegExp(pattern).test(ids[0])) return { reason: `${L.idField} ${ids[0]} for ${printed} is not in the county format` }
  return { parcel: ids[0] }
}

export function parcelsByNumber(features, L) {
  return [...new Set(features.map((f) => String(f.attributes[L.idField] == null ? '' : f.attributes[L.idField]).trim()).filter(Boolean))]
}

async function lookupByParcel(L, printed, saveTo, pattern) {
  const conds = [`${L.byParcel} = '${String(printed).replace(/'/g, "''")}'`]
  if (L.where) conds.push(L.where)
  const q = new URLSearchParams({ where: conds.join(' AND '), outFields: [L.idField, L.byParcel].join(','), returnGeometry: 'false', resultRecordCount: '50', f: 'json' })
  const host = makeHost({ outDir: path.dirname(saveTo) })
  try {
    const r = await host.tools.http.request({ url: L.layer + '?' + q, headers: { accept: 'application/json' } })
    fs.writeFileSync(saveTo, r.body)
    const j = JSON.parse(r.body.toString('utf8'))
    if (j.error || !Array.isArray(j.features)) return { reason: 'layer answered no features ' + JSON.stringify(j.error || '').slice(0, 120) }
    return pickByParcel(j.features, L, printed, pattern)
  } catch (e) {
    return { reason: 'lookup failed: ' + String(e.message).slice(0, 200) }
  } finally {
    host.cleanup()
  }
}

async function lookupParcel(L, address, saveTo) {
  const street = address.split(',')[0].trim().toUpperCase().replace(/\s+/g, ' ')
  const zipM = /(\d{5})\s*$/.exec(address)
  const num = /^(\d+)\s/.exec(street)
  if (!num) return { reason: 'no house number' }
  // situs: one field with the whole street line, or a list of parts ([number, predir, name, type, ...]) joined with spaces
  const parts = Array.isArray(L.situs) ? L.situs : null
  const conds = [parts ? `${parts[0]} = ${L.numberNumeric ? num[1] : `'${num[1]}'`}` : `${L.situs} LIKE '${num[1]} %'`]
  if (L.where) conds.push(L.where)
  if (L.zip && zipM) conds.push(L.zipNumber ? `${L.zip} = ${zipM[1]}` : `${L.zip} LIKE '${zipM[1]}%'`)
  const query = (cs) => new URLSearchParams({ where: cs.join(' AND '), outFields: [L.idField, ...(parts || [L.situs])].join(','), returnGeometry: 'false', resultRecordCount: '500', f: 'json' })
  const host = makeHost({ outDir: path.dirname(saveTo) })
  try {
    let r = await host.tools.http.request({ url: L.layer + '?' + query(conds), headers: { accept: 'application/json' } })
    fs.writeFileSync(saveTo, r.body)
    let j = JSON.parse(r.body.toString('utf8'))
    if (j.error || !Array.isArray(j.features)) return { reason: 'layer answered no features ' + JSON.stringify(j.error || '').slice(0, 120) }
    // more than one page at this house number (a whole county's "60 ..." lines): ask again for the street's longest
    // name word too. Only a narrower candidate list; the exact comparison below is unchanged.
    const word = j.exceededTransferLimit && !parts ? nameWord(street) : null
    if (word) {
      r = await host.tools.http.request({ url: L.layer + '?' + query([...conds, `UPPER(${L.situs}) LIKE '%${word}%'`]), headers: { accept: 'application/json' } })
      fs.writeFileSync(saveTo.replace(/\.json$/, '') + '-narrow.json', r.body)
      j = JSON.parse(r.body.toString('utf8'))
      if (j.error || !Array.isArray(j.features)) return { reason: 'layer answered no features ' + JSON.stringify(j.error || '').slice(0, 120) }
    }
    const ids = matchingParcels(j.features, L, street)
    if (j.exceededTransferLimit) return { reason: 'too many candidates', candidates: j.features.length }
    if (ids.length === 1) return { parcel: ids[0], candidates: j.features.length }
    return { reason: ids.length ? `address matches ${ids.length} parcels` : 'address matches no parcel', candidates: j.features.length }
  } catch (e) {
    return { reason: 'lookup failed: ' + String(e.message).slice(0, 200) }
  } finally {
    host.cleanup()
  }
}

// Seed-driven sources: the seed values (parcel numbers or street addresses) and the parcel id + site address each was
// built from live in <prepDir>/seeds.json ({ "<seed value>": { "parcel": "...", "address": "STREET, CITY, ST ZIP" } }).
// cfg.seed: { layer: <parcel layer the seeds came from>, addressPrefix?: true (keep only rows whose site address starts with the seed address),
//             skipTypes?: [..] (record types that are not improvements, e.g. rental registrations), max?: 5 }
function seedUnits(mod, text, row, cfg, prepDir) {
  const seeds = JSON.parse(fs.readFileSync(path.join(prepDir, 'seeds.json'), 'utf8'))
  const info = seeds[row.parcelId]
  if (!info) throw new Error('seeds.json has no entry for ' + row.parcelId)
  const up = (v) => String(v == null ? '' : v).toUpperCase().replace(/\s+/g, ' ').trim()
  let all = mod.extractAll(text)
  if (cfg.seed.addressPrefix) all = all.filter((n) => { const a = up(n.address && n.address.line); const s = up(row.parcelId); return a === s || a.startsWith(s + ' ') })
  if (cfg.seed.skipTypes) all = all.filter((n) => !n.types.some((t) => cfg.seed.skipTypes.includes(up(t))))
  const seen = new Set()
  all = all.filter((n) => n.permit_number && !seen.has(n.permit_number) && seen.add(n.permit_number))
  const when = (n) => String(n.issued || n.applied || n.finaled || '')
  all.sort((x, y) => when(y).localeCompare(when(x)))
  return all.slice(0, cfg.seed.max || 5).map((n) => ({ id: n.permit_number, select: n.permit_number, norm: { ...n, parcel: n.parcel || info.parcel, address: n.address && n.address.line ? n.address : info.address ? { line: info.address } : null } }))
}

// A list-driven permit (one capture per permit). By default the capture is the permit's own answer and the handler
// picks the row its request names (requestedId). cfg.listSelect: true is for portals with no request that names one
// permit: the capture is the day's (or range's) list the index row came from, and the group names the permit in
// captures.json (`permit`, as seed-driven sources do), so the handler picks the row whose permit number matches it.
// Without the option nothing changes.
export function listUnit(mod, text, row, cfg) {
  if (!cfg.listSelect) return { id: row.permitNumber, norm: mod.extract(text, row.request), select: null }
  if (!row.permitNumber) throw new Error('listSelect: the index row names no permit')
  return { id: row.permitNumber, norm: mod.extract(text, row.request, row.permitNumber), select: row.permitNumber }
}

// The data group label: 'Property Improvement' for CLI 230def2; the live manifest (and CLI >= 2.5.0) name it
// Property_Improvement. PERMIT_DATA_GROUP overrides.
const DATA_GROUP = process.env.PERMIT_DATA_GROUP || 'Property Improvement'

// A report file (cfg.capture 'pdf', Elephant CLI >= 2.4.0): the list pass runs the handler through the CLI with no
// Seed, so the OCR is the CLI's own (the same text the per-permit runs read); the handler prints one "@@ROW <json>"
// line per permit row on the first cfg.report.pages pages. Rows without a permit number are skipped; the first
// `want` distinct permits become units (each later OCRs only up to its own page).
function reportUnits(work, d, pdfPath, row, cfg, want) {
  if (want <= 0) return []
  const dir = path.join(work, 'list', d.replace(/[^A-Za-z0-9_-]/g, '_').slice(-80))
  fs.rmSync(dir, { recursive: true, force: true })
  fs.mkdirSync(path.join(dir, 'in', 'captures'), { recursive: true })
  fs.copyFileSync(pdfPath, path.join(dir, 'in', 'captures', 'document.pdf'))
  fs.writeFileSync(path.join(dir, 'in', 'captures.json'), JSON.stringify({ captures: [{ name: 'document', path: 'captures/document.pdf', sourceUrl: row.request.url, pages: cfg.report.pages || 2 }] }))
  zipDir(path.join(dir, 'in'), path.join(dir, 'input.zip'))
  const r = sh(['transform', '--input-zip', 'input.zip', '--transform-zip', path.join(work, 'handler.zip'), '--data-group', DATA_GROUP, '--output-zip', 'list.zip'], dir)
  fs.writeFileSync(path.join(dir, 'list.log'), out(r))
  if (r.status !== 0) throw new Error('list pass failed: ' + out(r).slice(-400))
  const rows = String(r.stdout + '\n' + r.stderr).split('\n').filter((l) => l.startsWith('@@ROW ')).map((l) => JSON.parse(l.slice(6)))
  fs.writeFileSync(path.join(dir, 'rows.json'), JSON.stringify(rows, null, 1))
  const seen = new Set()
  return rows
    .filter((n) => n.permit_number && !seen.has(n.permit_number) && seen.add(n.permit_number))
    .slice(0, want)
    .map((n) => ({ id: n.permit_number, select: n.permit_number, page: n.page || 1, norm: n }))
}

export async function runPipeline(countyDir, key, prepDir, work) {
  const cdir = path.resolve(repo, countyDir)
  const cfg = JSON.parse(fs.readFileSync(path.join(cdir, 'permit', key + '.config.json'), 'utf8'))
  buildCounty(countyDir)
  const handlerPath = path.join(cdir, 'permit', 'handlers', key + '.js')
  const mod = await import(pathToFileURL(handlerPath).href + '?t=' + Date.now())
  fs.rmSync(work, { recursive: true, force: true })
  fs.mkdirSync(path.join(work, 'props'), { recursive: true })
  fs.mkdirSync(path.join(work, 'p'), { recursive: true })
  fs.writeFileSync(path.join(work, 'handler.js'), fs.readFileSync(handlerPath))
  execFileSync('zip', ['-qj', path.join(work, 'handler.zip'), path.join(work, 'handler.js')])
  const res = { key, county: cfg.countyName, state: cfg.state, fips: cfg.fips, endpoint: cfg.endpoint, permits: [], prepared: 0, transformed: 0 }
  const permits = fs.existsSync(prepDir) ? fs.readdirSync(prepDir).filter((d) => fs.existsSync(path.join(prepDir, d, 'row.json'))) : []
  // report files: the newest report first (recordDate), permits taken from it until cfg.report.take (3)
  const when = (d) => String(JSON.parse(fs.readFileSync(path.join(prepDir, d, 'row.json'), 'utf8')).recordDate || '')
  const order = cfg.capture === 'pdf' ? permits.sort((x, y) => when(y).localeCompare(when(x))) : permits.sort()
  let taken = 0
  for (const d of order) {
    const pdir = path.join(prepDir, d)
    const row = JSON.parse(fs.readFileSync(path.join(pdir, 'row.json'), 'utf8'))
    const pdf = cfg.capture === 'pdf'
    const capName = pdf
      ? fs.readdirSync(pdir).find((f) => /^document\.pdf$/.test(f))
      : fs.readdirSync(pdir).find((f) => /^input\.(json|html)$/.test(f)) || (cfg.listSelect ? fs.readdirSync(pdir).find((f) => f === "document.csv") : undefined)
    if (!capName) {
      res.permits.push({ permit: row.permitNumber, status: 'no_capture' })
      continue
    }
    if (pdf && taken >= (cfg.report.take || 3)) continue
    // a report file is one capture for many permits: prepared counts the permits taken from it
    if (!pdf) res.prepared++
    const text = pdf ? null : fs.readFileSync(path.join(pdir, capName), 'utf8')
    // One unit per permit. A list-driven source saved one permit per capture; a seed-driven source (cfg.seed) saved
    // one page per parcel or address listing all its permits: each becomes its own group, named in captures.json
    // (`permit`), on the seed's parcel and site address (taken from the county parcel layer the seed was built from).
    let units
    try {
      units = pdf
        ? reportUnits(work, d, path.join(pdir, capName), row, cfg, cfg.report.take ? cfg.report.take - taken : 3 - taken)
        : cfg.seed
          ? seedUnits(mod, text, row, cfg, prepDir)
          : [listUnit(mod, text, row, cfg)]
      taken += units.length
      if (pdf) res.prepared += units.length
    } catch (e) {
      res.permits.push({ permit: row.permitNumber, capture: capName, status: 'extract_failed', error: String(e.message) })
      continue
    }
    if (!units.length) res.permits.push({ permit: row.permitNumber, capture: capName, status: 'no_permits', reason: pdf ? 'no per-permit row on the pages read (a report of counts only, or the layout does not match CONFIG.report)' : 'the page lists no permit for this seed' })
    for (const unit of units) {
    const norm = unit.norm
    const p = { permit: unit.id, capture: capName, seed: cfg.seed ? row.parcelId : undefined }
    res.permits.push(p)
    const g = mod.group(norm)
    p.classify = g.notes.classify
    p.addressParse = g.notes.address
    let address = mod.seedAddress(norm)
    p.address = address
    p.parcel = norm.parcel
    if (!cfg.seed && norm.parcel) {
      const c = countyParcel(norm.parcel, cfg.parcelPattern)
      if (c.reformatted) {
        p.sourceParcel = c.reformatted
        norm.parcel = c.parcel
        p.parcel = c.parcel
      } else if (c.dropped) {
        p.sourceParcel = c.dropped
        p.parcelFormat = c.reason
        norm.parcel = null
        p.parcel = null
      }
    }
    p.link = cfg.seed ? 'seed: ' + cfg.seed.layer : norm.parcel ? 'source parcel number' : null
    if (!norm.parcel && p.sourceParcel && cfg.parcelLookup && cfg.parcelLookup.byParcel) {
      const BL = byParcelLayer(cfg.parcelLookup)
      const found = await lookupByParcel(BL, p.sourceParcel, path.join(work, 'byparcel-' + String(unit.id).replace(/[^A-Za-z0-9_-]/g, '_') + '.json'), cfg.parcelPattern)
      p.byParcel = found
      if (found.parcel) {
        norm.parcel = found.parcel
        p.parcel = found.parcel
        p.link = `source parcel ${p.sourceParcel} = ${BL.byParcel} of county parcel ${found.parcel} in ${BL.layer}`
      }
    }
    if (!norm.parcel && address && cfg.parcelLookup) {
      const found = await lookupParcel(cfg.parcelLookup, address, path.join(work, 'lookup-' + String(unit.id).replace(/[^A-Za-z0-9_-]/g, '_') + '.json'))
      p.lookup = found
      if (found.parcel) {
        norm.parcel = found.parcel
        p.parcel = found.parcel
        p.link = 'unique exact address in ' + cfg.parcelLookup.layer
      }
    }
    if (!norm.parcel) {
      p.status = 'unlinked'
      p.reason = (p.parcelFormat || 'the permit names no parcel number') + (address ? ` (address ${address}${p.lookup ? ': ' + (p.lookup.reason || 'no match') : ''})` : ' and no address')
      continue
    }
    // a permit with a county-format parcel number but no printed address: the parcel's own site address from the
    // county parcel layer (one read-only query), never a guess
    if (!address && cfg.addressLookup) {
      const found = await lookupAddress(cfg.addressLookup, norm.parcel, cfg.state, path.join(work, 'addr-' + String(unit.id).replace(/[^A-Za-z0-9_-]/g, '_') + '.json'))
      p.addressLookup = found
      if (found.address) {
        address = found.address
        p.address = address
        p.addressFrom = 'site address of parcel ' + norm.parcel + ' in ' + cfg.addressLookup.layer
      }
    }
    if (!address) {
      p.status = 'unlinked'
      p.reason = `parcel ${norm.parcel} but no site address for the Seed` + (p.addressLookup ? ` (${p.addressLookup.reason})` : '')
      continue
    }
    const pd = path.join(work, 'p', (cfg.seed || pdf ? (pdf ? 'r' + String(d).length + '_' + String(d).slice(-24) : d) + '__' + unit.id : d).replace(/[^A-Za-z0-9_-]/g, '_'))
    fs.mkdirSync(path.join(pd, 'seed'), { recursive: true })
    const req = row.request
    // a JSON POST body is the lexicon's `json` (an object); any other body stays `body` and needs its form content-type
    // (the lexicon requires `json` for a POST without one)
    let json = ''
    let body = req.body || ''
    let headers = ''
    try {
      if (body && typeof JSON.parse(body) === 'object') [json, body] = [body, '']
    } catch {}
    if (body) {
      const given = Object.entries(req.headers || {}).find(([k]) => k.toLowerCase() === 'content-type')
      headers = JSON.stringify({ 'content-type': given ? given[1] : 'application/x-www-form-urlencoded' })
    }
    // the lexicon url pattern takes an origin without its trailing slash
    const u = new URL(req.url)
    const url = u.pathname === '/' && !u.search ? u.origin : req.url
    const hdr = ['parcel_id', 'source_identifier', 'method', 'url', 'multiValueQueryString', 'json', 'body', 'headers', 'address', 'county', 'county_fips']
    const line = [norm.parcel, unit.id, req.method, url, req.multiValueQueryString ? JSON.stringify(req.multiValueQueryString) : '', json, body, headers, address, cfg.countyName, cfg.fips]
    fs.writeFileSync(path.join(pd, 'seed', 'seed.csv'), hdr.join(',') + '\n' + line.map(csvCell).join(',') + '\n')
    zipDir(path.join(pd, 'seed'), path.join(pd, 'seed-in.zip'))
    let r = sh(['transform', '--input-zip', 'seed-in.zip', '--output-zip', 'seed.zip'], pd)
    if (r.status !== 0) r = sh(['transform', '--input-zip', 'seed-in.zip', '--output-zip', 'seed.zip'], pd) // a 502 on the schema manifest is transient
    if (r.status !== 0) {
      p.status = 'seed_failed'
      p.error = out(r).slice(-600)
      continue
    }
    const inDir = path.join(pd, 'in')
    fs.mkdirSync(path.join(inDir, 'captures'), { recursive: true })
    execFileSync('unzip', ['-qo', path.join(pd, 'seed.zip'), '-d', path.join(pd, 'seedout')])
    for (const f of fs.readdirSync(path.join(pd, 'seedout', 'data'))) fs.copyFileSync(path.join(pd, 'seedout', 'data', f), path.join(inDir, f))
    const sourceUrl = url + (req.multiValueQueryString ? '?' + new URLSearchParams(Object.entries(req.multiValueQueryString).flatMap(([k, vs]) => vs.map((v) => [k, v]))).toString() : '')
    fs.copyFileSync(path.join(pdir, capName), path.join(inDir, 'captures', capName))
    const capEntry = pdf
      ? { name: 'document', path: 'captures/' + capName, sourceUrl, permit: unit.select, pages: unit.page }
      : { name: capName, path: 'captures/' + capName, sourceUrl, ...(unit.select ? { permit: unit.select } : {}) }
    fs.writeFileSync(path.join(inDir, 'captures.json'), JSON.stringify({ captures: [capEntry] }))
    zipDir(inDir, path.join(pd, 'input.zip'))
    const tArgs = ['transform', '--input-zip', 'input.zip', '--transform-zip', path.join(work, 'handler.zip'), '--data-group', DATA_GROUP, '--embed-captures', '--output-zip', 'out.zip']
    r = sh(tArgs, pd)
    if (r.status !== 0) r = sh(tArgs, pd)
    if (r.status !== 0) {
      p.status = 'transform_failed'
      p.error = out(r).slice(-900)
      continue
    }
    const prop = path.join(work, 'props', path.basename(pd))
    fs.mkdirSync(prop, { recursive: true })
    execFileSync('unzip', ['-qo', path.join(pd, 'out.zip'), '-d', path.join(pd, 'out')])
    for (const f of fs.readdirSync(path.join(pd, 'seedout', 'data'))) fs.copyFileSync(path.join(pd, 'seedout', 'data', f), path.join(prop, f))
    for (const f of fs.readdirSync(path.join(pd, 'out', 'data'))) fs.copyFileSync(path.join(pd, 'out', 'data', f), path.join(prop, f))
    p.status = 'transformed'
    p.log = (r.stderr || '').split('\n').filter((l) => l.includes('{')).slice(-2)
    res.transformed++
    }
  }
  if (res.transformed) {
    let v = sh(['validate', 'props', '--output-csv', 'errors.csv'], work)
    if (v.status === 2) v = sh(['validate', 'props', '--output-csv', 'errors.csv'], work)
    res.validate_rc = v.status
    res.validate_out = (v.stdout + v.stderr).slice(-800)
    const errs = fs.existsSync(path.join(work, 'errors.csv')) ? fs.readFileSync(path.join(work, 'errors.csv'), 'utf8').trim().split('\n').slice(1) : []
    res.errors = errs.slice(0, 30)
    if (v.status === 0) {
      const h = sh(['hash', 'props', '--output-zip', 'hashed', '--output-csv', 'hash.csv', '--output-car', 'permits.car'], work)
      const c = sh(['validate', 'permits.car', '--output-csv', 'car-errors.csv'], work)
      res.hash_rc = h.status
      res.car_validate_rc = c.status
      res.car_out = (c.stdout + c.stderr).slice(-500)
    }
  }
  const linked = res.permits.filter((p) => p.status === 'transformed').length
  res.validated = res.validate_rc === 0 ? linked : 0
  res.status =
    res.validate_rc === 0 && res.hash_rc === 0 && res.car_validate_rc === 0 && res.validated >= 3 && res.validated === res.permits.length && res.prepared >= 3
      ? 'passed'
      : res.validate_rc === 0 && res.hash_rc === 0 && res.car_validate_rc === 0 && res.validated > 0
        ? 'passed_partial'
        : res.prepared === 0
          ? 'not_prepared'
          : res.transformed === 0 && res.permits.every((p) => p.status === 'unlinked')
            ? 'unlinked'
            : 'failed'
  fs.writeFileSync(path.join(work, 'result.json'), JSON.stringify(res, null, 1))
  return res
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [countyDir, key, prepDir, work] = process.argv.slice(2)
  const r = await runPipeline(countyDir, key, path.resolve(prepDir), path.resolve(work))
  console.log(JSON.stringify({ key: r.key, status: r.status, prepared: r.prepared, transformed: r.transformed, validated: r.validated, permits: r.permits.map((p) => [p.permit, p.status, p.parcel, p.reason || p.error || '']) }))
}
