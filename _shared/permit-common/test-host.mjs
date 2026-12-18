#!/usr/bin/env node
// Local test host for county-scripts permit prepare scripts (`<county>/permit/<source_key>.js`).
// It gives a script the host tools county-scripts types.d.ts names (tools.http.request, tools.cheerio, tools.store,
// tools.session, params) and nothing more:
//   - every live request runs under the shared host lock (`lockf -k <locks>/<host>.lock`), one at a time per host,
//     at least 1.5 s apart (more when the script's crawlDelaySeconds says so), with one plain UA;
//   - robots.txt is read once per host and a disallowed path is refused (the rule is quoted);
//   - browser steps, logins, a redirect to a sign-in page and any bot check / CAPTCHA / challenge answer are refused:
//     the run stops and says why; params.disclaimerApproved stays false;
//   - store.saveDocument writes the parts the script saves, as they are, under <out>/<permit>/.
// Usage: node test-host.mjs <script.mjs> <out-dir> [--to YYYY-MM-DD] [--want 3] [--budget 14 list requests per window]
//        [--seeds seeds.json: a JSON array of seed values, for a seed-driven script]
// It lists growing windows that end at --to (default: the script's config `to`, else yesterday, the last whole day) until it has --want rows,
// then fetches --want of them. Writes <out>/result.json. Publishes nothing.
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { pathToFileURL, fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const LOCKS = process.env.PERMIT_HOST_LOCKS || path.join(os.homedir(), 'oracle-jobs/tx/work/locks')
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36 elephant-oracle open-data'
// cheerio comes from the county-scripts checkout (npm ci there): CHEERIO_FROM or COUNTY_SCRIPTS names its package.json
const require = createRequire(process.env.CHEERIO_FROM || (process.env.COUNTY_SCRIPTS ? path.join(process.env.COUNTY_SCRIPTS, 'package.json') : path.join(os.homedir(), 'oracle-jobs/tx/wt/cs-p1/package.json')))
const cheerio = require('cheerio')

export class Refused extends Error {
  constructor(kind, message) {
    super(message)
    this.kind = kind
  }
}

const CHALLENGE = [
  /cf-chl-|challenge-platform|cf_chl_opt|Just a moment\.\.\.|Attention Required! \| Cloudflare/i,
  /g-recaptcha|recaptcha\/api|hcaptcha\.com|turnstile|captcha/i,
  /Request unsuccessful\. Incapsula|_Incapsula_Resource|Access Denied.*Reference #|akamai.*denied|px-captcha|perimeterx/i,
]
const LOGIN = /(\/login|\/signin|\/sign-in|Login\.aspx|\/account\/logon|\/auth\/|oauth|saml)/i

function robotsRules(text) {
  // groups for User-agent: * only (we never claim another agent name)
  const lines = text.split(/\r?\n/).map((l) => l.replace(/#.*/, '').trim())
  const groups = []
  let cur = null
  let lastWasAgent = false
  for (const l of lines) {
    const m = /^([A-Za-z-]+)\s*:\s*(.*)$/.exec(l)
    if (!m) continue
    const k = m[1].toLowerCase()
    const v = m[2].trim()
    if (k === 'user-agent') {
      if (!lastWasAgent) groups.push((cur = { agents: [], rules: [], delay: null }))
      cur.agents.push(v.toLowerCase())
      lastWasAgent = true
      continue
    }
    lastWasAgent = false
    if (!cur) continue
    if (k === 'allow' || k === 'disallow') cur.rules.push({ allow: k === 'allow', path: v, line: l })
    if (k === 'crawl-delay') cur.delay = Number(v) || null
  }
  const star = groups.filter((g) => g.agents.includes('*'))
  return { rules: star.flatMap((g) => g.rules), delay: Math.max(0, ...star.map((g) => g.delay || 0)) }
}

function robotsMatch(rulePath, p) {
  if (!rulePath) return -1
  const anchored = rulePath.endsWith('$')
  const re = new RegExp('^' + rulePath.replace(/\$$/, '').replace(/[.+?^{}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + (anchored ? '$' : ''))
  return re.test(p) ? rulePath.length : -1
}

export function makeHost({ outDir, crawlDelaySeconds = 0, log = () => {} }) {
  fs.mkdirSync(LOCKS, { recursive: true })
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'permit-host-'))
  const robots = new Map()
  // The host contract (county-scripts README) is a persistent cookie jar: anonymous cookies a site sets (an ASP.NET
  // session, a load-balancer pin) go back to that host only. Scripts never send cookies themselves.
  const jar = new Map()
  const stats = { requests: 0, byHost: {}, refused: null, robots: {} }
  let n = 0

  function live(spec) {
    const u = new URL(spec.url)
    const host = u.host.toLowerCase()
    const delay = Math.max(crawlDelaySeconds || 0, robots.get(host)?.delay || 0)
    const paceMs = Math.max(1500, delay * 1000)
    const specFile = path.join(tmp, `req-${++n}.json`)
    const outFile = path.join(tmp, `res-${n}.json`)
    fs.writeFileSync(specFile, JSON.stringify({ ...spec, paceMs, lastFile: path.join(LOCKS, host + '.last') }))
    execFileSync('lockf', ['-k', path.join(LOCKS, host + '.lock'), process.execPath, path.join(HERE, 'fetch1.mjs'), specFile, outFile], { stdio: 'inherit' })
    const r = JSON.parse(fs.readFileSync(outFile, 'utf8'))
    stats.requests++
    stats.byHost[host] = (stats.byHost[host] || 0) + 1
    if (r.error) throw new Error('request failed: ' + r.error)
    return { status: r.status, headers: r.headers, setCookies: r.setCookies || [], body: Buffer.from(r.body, 'base64') }
  }

  async function checkRobots(u) {
    const host = u.host.toLowerCase()
    if (!robots.has(host)) {
      let text = ''
      try {
        const r = live({ url: `${u.protocol}//${u.host}/robots.txt`, headers: { 'user-agent': UA } })
        text = r.status === 200 && !/<html/i.test(r.body.toString('utf8', 0, 300)) ? r.body.toString('utf8') : ''
        stats.robots[host] = { status: r.status, bytes: r.body.length }
      } catch (e) {
        stats.robots[host] = { error: String(e.message) }
      }
      robots.set(host, robotsRules(text))
    }
    const { rules } = robots.get(host)
    const p = u.pathname + u.search
    let best = null
    for (const r of rules) {
      const len = robotsMatch(r.path, p)
      if (len < 0) continue
      if (!best || len > best.len || (len === best.len && r.allow)) best = { len, ...r }
    }
    if (best && !best.allow) throw new Refused('robots', `robots.txt of ${host} for User-agent * says "${best.line}" (path ${u.pathname})`)
  }

  async function request(spec) {
    if (host.budget != null && --host.budget < 0) throw new Refused('budget', 'the list needed more requests than the test allows (window too large)')
    let url = spec.url
    let method = spec.method || 'GET'
    let body = spec.body
    for (let hop = 0; hop < 6; hop++) {
      const u = new URL(url)
      if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new Refused('scheme', 'not http(s): ' + url)
      if (LOGIN.test(u.pathname)) throw new Refused('login', 'request goes to a sign-in page: ' + url)
      await checkRobots(u)
      const headers = { 'user-agent': UA, ...(spec.headers || {}) }
      for (const k of Object.keys(headers)) if (/^cookie$/i.test(k)) throw new Refused('session', 'script sent a cookie')
      const kept = jar.get(u.host.toLowerCase())
      if (kept && kept.size) headers.cookie = [...kept].map(([k, v]) => k + '=' + v).join('; ')
      log(`${method} ${url.slice(0, 220)}`)
      const r = live({ url, method, headers, body })
      for (const c of r.setCookies) {
        const m = /^([^=;\s]+)=([^;]*)/.exec(c)
        if (!m) continue
        const h = u.host.toLowerCase()
        if (!jar.has(h)) jar.set(h, new Map())
        if (/;\s*expires=Thu, 01 Jan 1970/i.test(c) || /;\s*max-age=0/i.test(c)) jar.get(h).delete(m[1])
        else jar.get(h).set(m[1], m[2])
      }
      const loc = r.headers.location
      if ([301, 302, 303, 307, 308].includes(r.status) && loc && method === 'POST' && spec.followPost !== true) {
        // a form POST's redirect goes back to the script as is (county-scripts README: the host exposes redirects
        // and location headers); the script decides where to go next. A sign-in target is still refused.
        if (LOGIN.test(new URL(loc, url).pathname)) throw new Refused('login', 'redirect to a sign-in page: ' + loc)
        return { status: r.status, body: r.body, headers: r.headers }
      }
      if ([301, 302, 303, 307, 308].includes(r.status) && loc) {
        url = new URL(loc, url).toString()
        if (r.status === 303 || ((r.status === 301 || r.status === 302) && method === 'POST')) {
          method = 'GET'
          body = undefined
        }
        continue
      }
      const head = r.body.toString('utf8', 0, Math.min(r.body.length, 20000))
      const ctype = String(r.headers['content-type'] || '')
      if ([401, 407].includes(r.status)) throw new Refused('login', `HTTP ${r.status} from ${u.host}`)
      if (r.status === 429) throw new Refused('throttled', `HTTP 429 from ${u.host} (retry-after ${r.headers['retry-after'] || '-'})`)
      if (r.headers['cf-mitigated'] || ((r.status === 403 || r.status === 503) && /html/i.test(ctype) && CHALLENGE.some((re) => re.test(head))))
        throw new Refused('challenge', `bot check / challenge answer (HTTP ${r.status}) from ${u.host}`)
      if (/html/i.test(ctype) && /g-recaptcha|hcaptcha|cf-turnstile/i.test(head) && !/json/i.test(ctype))
        log(`note: ${u.host} page carries a CAPTCHA widget (not touched)`)
      return { status: r.status, body: r.body, headers: r.headers }
    }
    throw new Error('too many redirects: ' + spec.url)
  }

  const saved = []
  const tools = {
    session: {},
    http: {
      request,
      login: async () => {
        throw new Refused('login', 'the script asked to sign in')
      },
    },
    cheerio: { load: cheerio.load },
    browser: {
      step: async (name) => {
        throw new Refused('browser', `the script asked for a browser step (${name})`)
      },
      hold: async () => {
        throw new Refused('browser', 'the script asked to hold a browser')
      },
    },
    store: {
      async saveDocument(row, parts) {
        const dir = path.join(outDir, String(row.permitNumber).replace(/[^A-Za-z0-9._-]/g, '_'))
        fs.mkdirSync(dir, { recursive: true })
        fs.writeFileSync(path.join(dir, 'row.json'), JSON.stringify(row, null, 1))
        for (const p of parts) fs.writeFileSync(path.join(dir, p.name), p.bytes)
        saved.push({ permit: row.permitNumber, dir, parts: parts.map((p) => ({ name: p.name, bytes: p.bytes.length })) })
      },
    },
  }
  const host = { tools, stats, saved, budget: null, cleanup: () => fs.rmSync(tmp, { recursive: true, force: true }) }
  return host
}

const addDays = (d, k) => new Date(Date.parse(d + 'T00:00:00Z') + k * 86400000).toISOString().slice(0, 10)
// The default window end is yesterday (UTC): today's UTC date is still under way, or not begun, in US time zones
// (Loudoun VA at 23:29 AKST listed 2026-12-17, three hours into the day: 1 permit, then the 7-day window ran out of budget).
export const defaultEnd = (now = new Date()) => addDays(now.toISOString().slice(0, 10), -1)

export async function runSource(scriptPath, outDir, { to, want = 3, budget = 14, seeds = null, log = console.error } = {}) {
  fs.mkdirSync(outDir, { recursive: true })
  const mod = await import(pathToFileURL(path.resolve(scriptPath)).href)
  const source = mod.source
  const cfgPath = scriptPath.replace(/\.m?js$/, '.json')
  const cfg = fs.existsSync(cfgPath) ? JSON.parse(fs.readFileSync(cfgPath, 'utf8')) : {}
  const end = to || cfg.to || defaultEnd()
  const host = makeHost({ outDir, crawlDelaySeconds: source.crawlDelaySeconds, log })
  const result = { key: source.key, kind: source.kind, county: source.county, state: source.state, config: cfg, windows: [], fetched: [], status: 'running' }
  const params = { disclaimerApproved: false, county: source.county }
  if (source.kind === 'energov') params.pageSize = 50
  try {
    let rows = []
    if (seeds) {
      // a seed-driven script (list throws by design): one row per seed value (parcel number or street address),
      // built with the script's own seedRequest, fetched in the given order
      const capturedAt = new Date().toISOString()
      rows = seeds.map((v) => ({ schemaVersion: 'elephant.permit-index.v1', state: source.state, county: source.county, sourceKey: source.key, parcelId: v, permitNumber: v, requestIdentifier: source.key + ':' + v, recordDate: null, dataGroup: 'permit', request: mod.seedRequest(v), source: { vendor: source.kind, capturedAt } }))
      result.windows.push({ seeds: seeds.length })
    }
    const spans = source.kind === 'files' ? [31, 92, 366] : [1, 7, 31, 92, 366]
    for (const span of seeds ? [] : spans) {
      const from = cfg.from && addDays(end, -(span - 1)) < cfg.from ? cfg.from : addDays(end, -(span - 1))
      const before = host.stats.requests
      host.budget = budget
      let ans
      try {
        ans = await mod.list({ tools: host.tools, window: { from, to: end }, params })
      } catch (e) {
        // a wider window that needs more list requests than the test allows: keep the narrower window's rows
        if (e instanceof Refused && e.kind === 'budget' && rows.length) {
          result.windows.push({ from, to: end, refused: 'budget', requests: host.stats.requests - before })
          break
        }
        throw e
      }
      result.windows.push({ from, to: end, rows: ans.rows.length, portalTotal: ans.portalTotal, truncated: ans.truncated, gaps: (ans.gaps || []).slice(0, 5), requests: host.stats.requests - before })
      rows = ans.rows
      if (rows.length >= want || (cfg.from && from <= cfg.from)) break
    }
    host.budget = null
    // newest first, distinct permits
    if (!seeds) rows = [...rows].sort((a, b) => String(b.recordDate || '').localeCompare(String(a.recordDate || '')))
    for (const row of rows) {
      if (result.fetched.filter((f) => f.ok).length >= want) break
      if (result.fetched.length >= want + 3) break
      const r = await mod.fetch({ row, tools: { ...host.tools, store: host.tools.store }, params })
      result.fetched.push({ permit: row.permitNumber, recordDate: row.recordDate, ok: !r.kind, ...r })
    }
    const ok = result.fetched.filter((f) => f.ok).length
    result.status = ok >= want ? 'prepared' : ok > 0 ? 'prepared_partial' : rows.length ? 'fetch_failed' : 'no_rows'
  } catch (e) {
    result.status = e instanceof Refused ? 'refused_' + e.kind : 'error'
    result.reason = String(e.message || e).slice(0, 600)
  } finally {
    result.requests = host.stats.requests
    result.byHost = host.stats.byHost
    result.robots = host.stats.robots
    result.saved = host.saved
    host.cleanup()
    fs.writeFileSync(path.join(outDir, 'result.json'), JSON.stringify(result, null, 1))
  }
  return result
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const a = process.argv.slice(2)
  const opt = (k) => (a.includes(k) ? a[a.indexOf(k) + 1] : undefined)
  const r = await runSource(a[0], a[1], { to: opt('--to'), want: Number(opt('--want') || 3), budget: Number(opt('--budget') || 14), seeds: opt('--seeds') ? JSON.parse(fs.readFileSync(opt('--seeds'), 'utf8')) : null })
  console.log(JSON.stringify({ key: r.key, status: r.status, reason: r.reason, windows: r.windows, fetched: r.fetched.map((f) => [f.permit, f.ok, f.reason]), requests: r.requests }))
}
