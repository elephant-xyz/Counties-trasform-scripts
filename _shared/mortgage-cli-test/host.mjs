// Test tooling, not product code: a small local host for one county-scripts mortgage handler
// (`<county>/handler.js` exporting open/list/fetch, see county-scripts types.d.ts). It gives the
// handler only what this test may use:
//
//   tools.http.request  one host (--host), one request at a time, paced (--pace-ms, >= 1500), a
//                       plain browser-like User-Agent naming "elephant-oracle open-data"; redirects
//                       are not followed (the handlers follow same-origin ones themselves); the only
//                       cookies sent are the ones that host set during this run.
//                       --also-host a,b adds further hosts the same run may reach (a recorder whose
//                       document images live on a second host); each keeps its own cookie jar and
//                       all of them share the one queue and pacing. Without it, one host only.
//   tools.cheerio       cheerio from the county-scripts checkout (--cheerio)
//   tools.session       {}
//   tools.store         saveDocument() writes <out>/docs/<n>/row.json and its parts to disk
//   tools.browser       refuses: a handler that needs the operator's browser is not run here
//   params              { county, disclaimerApproved: false } — never true in this host
//
// Run every live command under the host lock the county runner uses:
//   lockf -k ~/oracle-jobs/tx/work/locks/<host>.lock node host.mjs list  --handler h.js --host <host> --from 2026-12-01 --to 2026-12-01 --out run/
//   lockf -k ~/oracle-jobs/tx/work/locks/<host>.lock node host.mjs fetch --handler h.js --host <host> --rows run/rows.json --take 3 --out run/
// With --also-host, hold every listed host's lock too (nest the lockf calls).
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36 elephant-oracle open-data'

function args(argv) {
  const out = { _: [] }
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith('--')) out[argv[i].slice(2)] = argv[i + 1] === undefined || argv[i + 1].startsWith('--') ? true : argv[++i]
    else out._.push(argv[i])
  }
  return out
}

export function makeTools({ host, alsoHosts = [], paceMs = 1500, cheerioFrom, outDir, log = () => {}, dump = false }) {
  let n = 0
  if (!host) throw Error('--host is required (the one recorder host this run may reach)')
  if (paceMs < 1500) throw Error('--pace-ms must be at least 1500')
  if (!Array.isArray(alsoHosts) || alsoHosts.some((h) => typeof h !== 'string' || !/^[a-z0-9.-]+$/i.test(h)))
    throw Error('--also-host takes host names, comma-separated')
  const allowed = new Set([host, ...alsoHosts].map((h) => h.toLowerCase()))
  // host -> (cookie name -> value), each only from that host's own Set-Cookie answers
  const jars = new Map([...allowed].map((h) => [h, new Map()]))
  let last = 0
  let queue = Promise.resolve()
  const require = createRequire(join(resolve(cheerioFrom), 'package.json'))
  const cheerio = require('cheerio')
  let saved = 0
  async function request(spec) {
    const url = new URL(spec.url)
    if (!allowed.has(url.hostname)) throw Error(`test host: ${url.hostname} is not the locked host ${[...allowed].join(', ')}`)
    const jar = jars.get(url.hostname)
    if (!/^https?:$/.test(url.protocol)) throw Error('test host: http(s) only')
    const run = async () => {
      const wait = last + paceMs - Date.now()
      if (wait > 0) await new Promise((r) => setTimeout(r, wait))
      const headers = { 'user-agent': UA, ...(spec.headers ?? {}) }
      for (const k of Object.keys(headers)) if (k.toLowerCase() === 'cookie') delete headers[k]
      if (jar.size) headers.cookie = [...jar].map(([k, v]) => `${k}=${v}`).join('; ')
      const started = Date.now()
      let res
      try {
        res = await fetch(url, {
          method: spec.method ?? 'GET',
          headers,
          body: spec.body,
          redirect: 'manual',
          signal: AbortSignal.timeout(60000),
        })
      } finally {
        last = Date.now()
      }
      for (const c of res.headers.getSetCookie?.() ?? []) {
        const [pair] = c.split(';')
        const eq = pair.indexOf('=')
        if (eq > 0) jar.set(pair.slice(0, eq).trim(), pair.slice(eq + 1).trim())
      }
      const body = Buffer.from(await res.arrayBuffer())
      const out = {}
      res.headers.forEach((v, k) => (out[k] = v))
      log({ t: new Date(started).toISOString(), method: spec.method ?? 'GET', url: url.origin + url.pathname, status: res.status, bytes: body.length })
      // --dump keeps each answer (debugging a handler; never commit these).
      if (dump) {
        mkdirSync(join(outDir, 'responses'), { recursive: true })
        writeFileSync(join(outDir, 'responses', String(++n).padStart(3, '0') + '.txt'), `${spec.method ?? 'GET'} ${url.href}\n${spec.body ?? ''}\n${res.status} ${JSON.stringify(out)}\n\n`)
        writeFileSync(join(outDir, 'responses', String(n).padStart(3, '0') + '.body'), body)
      }
      return { status: res.status, body, headers: out }
    }
    const p = queue.then(run, run)
    queue = p.catch(() => {})
    return p
  }
  const browser = {
    async step(name) {
      throw Error(`test host: "${name}" needs the operator's browser; this host has none (needs operator browser / approval)`)
    },
  }
  const store = {
    async saveDocument(row, files) {
      const dir = join(outDir, 'docs', String(++saved))
      mkdirSync(dir, { recursive: true })
      writeFileSync(join(dir, 'row.json'), JSON.stringify(row, null, 2))
      for (const f of files) writeFileSync(join(dir, f.name), f.bytes)
    },
  }
  return { http: { request }, cheerio: { load: cheerio.load }, session: {}, browser, store }
}

async function main() {
  const a = args(process.argv.slice(2))
  const cmd = a._[0]
  const outDir = resolve(a.out ?? 'run')
  mkdirSync(outDir, { recursive: true })
  const logFile = join(outDir, 'requests.jsonl')
  const log = (e) => writeFileSync(logFile, JSON.stringify(e) + '\n', { flag: 'a' })
  const tools = makeTools({
    host: a.host,
    alsoHosts: typeof a['also-host'] === 'string' ? a['also-host'].split(',').filter(Boolean) : [],
    paceMs: Number(a['pace-ms'] ?? 1500),
    cheerioFrom: a.cheerio ?? resolve(process.env.HOME, 'oracle-jobs/tx/wt/cs-mortgage'),
    outDir,
    log,
    dump: Boolean(a.dump),
  })
  const handler = await import(pathToFileURL(resolve(a.handler)).href)
  const params = { county: a.county, disclaimerApproved: false }
  if (handler.open) await handler.open({ params, tools })
  if (cmd === 'list') {
    const types = a.types ? String(a.types).split(',') : undefined
    const result = await handler.list({ params, tools, window: { from: a.from, to: a.to }, docTypes: types })
    writeFileSync(join(outDir, 'rows.json'), JSON.stringify(result, null, 2))
    console.log(JSON.stringify({ rows: result.rows?.length ?? 0, portalTotal: result.portalTotal, truncated: result.truncated }))
  } else if (cmd === 'fetch') {
    const listed = JSON.parse(readFileSync(resolve(a.rows), 'utf8'))
    const rows = (listed.rows ?? listed).slice(0, Number(a.take ?? 3))
    const results = []
    for (const row of rows) {
      const r = await handler.fetch({ params, tools, row })
      results.push({ instrumentNumber: row.instrumentNumber, ...r })
      console.log(JSON.stringify(results.at(-1)))
    }
    writeFileSync(join(outDir, 'fetch.json'), JSON.stringify(results, null, 2))
  } else throw Error('usage: host.mjs list|fetch ...')
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => {
    console.error(String(e?.stack ?? e))
    process.exit(1)
  })
}
