#!/usr/bin/env node
// Small local test host for county-scripts permit scripts (elephant-xyz/county-scripts `<county>/permit/<key>.js`).
// It implements the host tools the permit scripts expect (types.d.ts `Tools` + `Store`): tools.http.request,
// tools.cheerio, tools.session, tools.store.saveDocument. It runs `list` over a small window and `fetch` for the
// first N rows, saving each permit's parts under <out>/captures/<permit>/ with the index row.
//
// Safety, by construction:
//   - host-locked: only the hosts given with --hosts (default: the script's own hosts) are reachable; run the
//     whole process under `lockf -k ~/oracle-jobs/tx/work/locks/<host>.lock` so no other lane talks to the host;
//   - paced: one request at a time, at least --gap seconds apart (default 1.5 s, more if the script's
//     crawlDelaySeconds asks for it);
//   - refuses browser steps, logins, page screenshots, and stops on a challenge (Cloudflare, CAPTCHA, 403/429);
//   - reads robots.txt once per host and refuses a disallowed path (User-agent: *);
//   - redirects are not followed (a 3xx goes back to the script as-is; one to a sign-in page is refused);
//   - one anonymous cookie jar per host (ASP.NET postback portals such as eSuite need the session cookie);
//   - pacing is shared with other test hosts through <locks>/<host>.last (the file _shared/permit-common/fetch1.mjs
//     also uses), so two processes under the same host lock never come closer than the gap.
// Nothing is published. Usage:
//   node host.mjs --script <key>.js --out <dir> [--window YYYY-MM-DD:YYYY-MM-DD ...] [--count 3] [--gap 1.5]
//                 [--hosts h1,h2] [--max-requests 60] [--page-size N] [--parcels id1,id2,id3 (per-parcel sources)]
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const args = process.argv.slice(2)
const opt = (name, dflt) => {
  const i = args.indexOf('--' + name)
  return i >= 0 ? args[i + 1] : dflt
}
const optAll = (name) => args.flatMap((a, i) => (a === '--' + name ? [args[i + 1]] : []))
const scriptPath = path.resolve(opt('script'))
const out = path.resolve(opt('out'))
const count = Number(opt('count', '3'))
const maxRequests = Number(opt('max-requests', '60'))
const pageSize = opt('page-size') ? Number(opt('page-size')) : undefined
const UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36 elephant-oracle open-data'
const cheerioPath = process.env.CHEERIO_PATH ?? path.join(process.env.COUNTY_SCRIPTS || path.join(process.env.HOME, 'oracle-jobs/county-scripts'), 'node_modules/cheerio/dist/esm/index.js')
const cheerio = await import(pathToFileURL(cheerioPath).href)

fs.mkdirSync(path.join(out, 'captures'), { recursive: true })
const log = fs.createWriteStream(path.join(out, 'requests.ndjson'), { flags: 'a' })
const mod = await import(pathToFileURL(scriptPath).href)
const source = mod.source
const scriptHosts = new Set(
  [source.root, source.url, ...(source.layers ?? []), ...(source.hosts ?? []).map((h) => 'https://' + h)]
    .filter(Boolean)
    .map((u) => new URL(u).host),
)
const hosts = new Set(opt('hosts') ? opt('hosts').split(',') : [...scriptHosts])
const gapMs = Math.max(Number(opt('gap', '1.5')), source.crawlDelaySeconds ?? 0) * 1000

class Refused extends Error {}
let requests = 0
let last = 0
const robots = new Map()
// anonymous session cookies, per host (some portals keep an anti-forgery token or a search in the session)
const jar = new Map()
const cookieHeader = (u) => { const c = jar.get(u.host); return c && c.size ? { cookie: [...c].map(([k, v]) => k + '=' + v).join('; ') } : {} }
function keepCookies(u, res) {
  const list = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : []
  for (const line of list) { const m = /^([^=;\s]+)=([^;]*)/.exec(line); if (m) { if (!jar.has(u.host)) jar.set(u.host, new Map()); jar.get(u.host).set(m[1], m[2]) } }
}

// pacing shared with other lanes' hosts: <locks>/<host>.last holds the time of the host's last request
const LOCKS = process.env.PERMIT_HOST_LOCKS || path.join(process.env.HOME, 'oracle-jobs/tx/work/locks')
const lastFile = (url) => path.join(LOCKS, new URL(url).host.toLowerCase() + '.last')
async function rawRequest(url, init) {
  let shared = 0
  try { shared = Number(fs.readFileSync(lastFile(url), 'utf8')) || 0 } catch {}
  const wait = Math.max(last, shared) + gapMs - Date.now()
  if (wait > 0) await new Promise((r) => setTimeout(r, wait))
  if (++requests > maxRequests) throw new Refused(`request budget of ${maxRequests} spent`)
  last = Date.now()
  const started = Date.now()
  let res
  try {
    res = await globalThis.fetch(url, { ...init, headers: { ...cookieHeader(new URL(url)), ...(init.headers ?? {}) }, redirect: 'manual', signal: AbortSignal.timeout(60000) })
    keepCookies(new URL(url), res)
  } catch (e) {
    log.write(JSON.stringify({ at: new Date().toISOString(), method: init.method ?? 'GET', url, error: String(e) }) + '\n')
    throw e
  }
  const body = Buffer.from(await res.arrayBuffer())
  last = Date.now()
  try { fs.writeFileSync(lastFile(url), String(last)) } catch {}
  const headers = {}
  res.headers.forEach((v, k) => (headers[k] = v))
  log.write(JSON.stringify({ at: new Date().toISOString(), method: init.method ?? 'GET', url, status: res.status, bytes: body.length, ms: Date.now() - started, type: headers['content-type'] ?? null }) + '\n')
  return { status: res.status, body, headers }
}

function disallowed(rules, p) {
  let best = null
  for (const [kind, prefix] of rules) {
    if (!prefix) continue
    const re = new RegExp('^' + prefix.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\\\$$/, '$'))
    if (re.test(p) && (!best || prefix.length > best[1].length || (prefix.length === best[1].length && kind === 'allow'))) best = [kind, prefix]
  }
  return best && best[0] === 'disallow' ? best[1] : null
}

async function robotsFor(u) {
  if (robots.has(u.host)) return robots.get(u.host)
  let rules = []
  try {
    const r = await rawRequest(u.origin + '/robots.txt', { headers: { 'user-agent': UA } })
    if (r.status === 200 && !/<html/i.test(r.body.toString('utf8', 0, 500))) {
      let applies = false
      let inGroup = false
      for (const line of r.body.toString('utf8').split(/\r?\n/)) {
        const m = /^\s*([A-Za-z-]+)\s*:\s*(.*?)\s*(#.*)?$/.exec(line)
        if (!m) continue
        const k = m[1].toLowerCase()
        if (k === 'user-agent') {
          if (!inGroup) applies = false
          inGroup = true
          if (m[2] === '*') applies = true
        } else {
          inGroup = false
          if (applies && (k === 'disallow' || k === 'allow')) rules.push([k, m[2]])
        }
      }
    }
  } catch {}
  robots.set(u.host, rules)
  return rules
}

const challenge = (r) => {
  const text = r.body.toString('utf8', 0, 4000)
  if (r.headers['cf-mitigated'] || /Just a moment\.\.\.|cf-chl|challenge-platform|captcha|Attention Required/i.test(text)) return 'challenge page (' + r.status + ')'
  if (r.status === 403 || r.status === 429) return 'HTTP ' + r.status
  return null
}

const tools = {
  session: {},
  cheerio: { load: cheerio.load },
  http: {
    async request(spec) {
      const u = new URL(spec.url)
      if (!hosts.has(u.host)) throw new Refused('host not allowed by this test host: ' + u.host)
      if (/login|signin|sign-in|logon/i.test(u.pathname)) throw new Refused('login path refused: ' + u.pathname)
      const hit = disallowed(await robotsFor(u), u.pathname + u.search)
      if (hit) throw new Refused(`robots.txt disallows ${u.pathname}${u.search} (Disallow: ${hit})`)
      let r = await rawRequest(spec.url, { method: spec.method ?? 'GET', headers: { 'user-agent': UA, ...(spec.headers ?? {}) }, body: spec.body })
      // redirects are answered as they are (the scripts read Location themselves); a redirect to a login page stops
      if (r.status >= 300 && r.status < 400 && /login|signin|logon/i.test(r.headers.location ?? '')) throw new Refused('redirect to a login page refused: ' + r.headers.location)
      const why = challenge(r)
      if (why) throw new Refused('stopped: ' + why + ' at ' + spec.url)
      return r
    },
    async login() {
      throw new Refused('login refused by the test host')
    },
  },
  browser: {
    async step(name) {
      throw new Refused('browser step refused by the test host: ' + name)
    },
    async hold() {
      throw new Refused('browser hold refused by the test host')
    },
  },
}

const safe = (s) => String(s).replace(/[^A-Za-z0-9._-]/g, '_')
const saved = []
const store = {
  async saveDocument(row, parts) {
    const d = path.join(out, 'captures', safe(row.permitNumber))
    fs.mkdirSync(d, { recursive: true })
    fs.writeFileSync(path.join(d, 'row.json'), JSON.stringify(row, null, 1))
    for (const p of parts) fs.writeFileSync(path.join(d, p.name), p.bytes)
    saved.push(row.permitNumber)
  },
  async page() {
    throw new Refused('page rendering refused by the test host')
  },
}

const params = { county: source.county, disclaimerApproved: false, ...(pageSize ? { pageSize } : {}) }
const result = { key: source.key, kind: source.kind, hosts: [...hosts], windows: [], listed: 0, fetched: [], failed: [], status: 'running' }
const finish = (status, extra = {}) => {
  Object.assign(result, { status, requests, ...extra })
  fs.writeFileSync(path.join(out, 'result.json'), JSON.stringify(result, null, 1))
  console.log(JSON.stringify(result))
}
try {
  await mod.open?.({ tools, params })
  let rows = []
  const windows = optAll('window')
  // per-parcel sources (list not available): rows from parcel ids given with --parcels
  if (opt('parcels')) {
    rows = opt('parcels').split(',').map((p) => ({ schemaVersion: 'elephant.permit-index.v1', state: source.state, county: source.county, sourceKey: source.key, permitNumber: p, parcelId: p, requestIdentifier: source.key + ':' + p, recordDate: null, dataGroup: 'permit', request: mod.seedRequest(p), source: { vendor: source.kind, capturedAt: new Date().toISOString() } }))
    windows.length = 0
  }
  for (const w of windows) {
    const [from, to] = w.split(':')
    const r = await mod.list({ tools, window: { from, to }, params })
    result.windows.push({ from, to, rows: r.rows.length, portalTotal: r.portalTotal, truncated: r.truncated, gaps: r.gaps?.slice(0, 5) })
    rows = r.rows
    if (rows.length >= count) break
  }
  result.listed = rows.length
  fs.writeFileSync(path.join(out, 'list.json'), JSON.stringify(rows.slice(0, 50), null, 1))
  for (const row of rows) {
    if (result.fetched.length >= count) break
    const r = await mod.fetch({ row, tools: { ...tools, store }, params })
    if (r.kind) result.failed.push({ permit: row.permitNumber, ...r })
    else result.fetched.push({ permit: row.permitNumber, sourceUrl: r.sourceUrl, parts: r.expectedParts })
    if (result.failed.length >= count + 2) break
  }
  finish(result.fetched.length >= count ? 'prepared' : result.listed === 0 ? 'no_rows' : 'partial')
} catch (e) {
  finish(e instanceof Refused ? 'blocked' : 'error', { error: String(e && e.stack ? e.stack.split('\n').slice(0, 3).join(' | ') : e) })
}
log.end()
