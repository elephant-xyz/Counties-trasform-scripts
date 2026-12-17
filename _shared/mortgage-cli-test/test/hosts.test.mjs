// node --test _shared/mortgage-cli-test/test/hosts.test.mjs
// Local only: a server on 127.0.0.1 answers as "127.0.0.1" and as "localhost", two host names.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { existsSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { makeTools } from '../host.mjs'

const cheerioFrom = process.env.CS_CHECKOUT ?? resolve(process.env.HOME, 'oracle-jobs/tx/wt/cs-mortgage')
const skip = existsSync(join(cheerioFrom, 'node_modules/cheerio')) ? false : 'needs a county-scripts checkout with cheerio (CS_CHECKOUT)'

async function server() {
  const seen = []
  const srv = createServer((req, res) => {
    seen.push({ host: req.headers.host.split(':')[0], cookie: req.headers.cookie ?? null })
    res.setHeader('set-cookie', `from=${req.headers.host.split(':')[0]}; Path=/`)
    res.end('ok')
  })
  await new Promise((r) => srv.listen(0, '127.0.0.1', r))
  return { srv, seen, port: srv.address().port }
}

const tools = (opts) => makeTools({ paceMs: 1500, cheerioFrom, outDir: mkdtempSync(join(tmpdir(), 'mct-')), ...opts })

test('without --also-host only the one host is reachable (unchanged)', { skip }, async () => {
  const { srv, seen, port } = await server()
  try {
    const t = tools({ host: '127.0.0.1' })
    assert.equal((await t.http.request({ url: `http://127.0.0.1:${port}/a` })).status, 200)
    await assert.rejects(t.http.request({ url: `http://localhost:${port}/b` }), /localhost is not the locked host 127\.0\.0\.1$/)
    assert.equal(seen.length, 1)
  } finally {
    srv.close()
  }
})

test('--also-host allows the listed second host, keeps cookies per host, and refuses the rest', { skip }, async () => {
  const { srv, seen, port } = await server()
  try {
    const t = tools({ host: '127.0.0.1', alsoHosts: ['localhost'] })
    const started = Date.now()
    await t.http.request({ url: `http://127.0.0.1:${port}/a` })
    await t.http.request({ url: `http://localhost:${port}/b` })
    await t.http.request({ url: `http://127.0.0.1:${port}/c` })
    assert.ok(Date.now() - started >= 3000, 'the hosts share one paced queue')
    await assert.rejects(t.http.request({ url: `http://example.invalid:${port}/d` }), /not the locked host/)
    assert.deepEqual(seen, [
      { host: '127.0.0.1', cookie: null },
      { host: 'localhost', cookie: null },
      { host: '127.0.0.1', cookie: 'from=127.0.0.1' },
    ])
  } finally {
    srv.close()
  }
})

test('--also-host takes host names only', { skip }, () => {
  assert.throws(() => tools({ host: '127.0.0.1', alsoHosts: ['http://x/'] }), /host names/)
})
