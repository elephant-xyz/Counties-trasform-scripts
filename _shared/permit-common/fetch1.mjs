// One live request, run by test-host.mjs under `lockf -k <locks>/<host>.lock node fetch1.mjs <spec.json> <out.json>`:
// waits until the host's last request is at least `paceMs` old, sends the request, records the time. Publishes nothing.
import fs from 'node:fs'
const [specFile, outFile] = process.argv.slice(2)
const spec = JSON.parse(fs.readFileSync(specFile, 'utf8'))
const last = fs.existsSync(spec.lastFile) ? Number(fs.readFileSync(spec.lastFile, 'utf8')) || 0 : 0
const wait = last + spec.paceMs - Date.now()
if (wait > 0) await new Promise((r) => setTimeout(r, wait))
let result
try {
  const res = await fetch(spec.url, {
    method: spec.method || 'GET',
    headers: spec.headers || {},
    body: spec.body ?? undefined,
    redirect: 'manual',
    signal: AbortSignal.timeout(spec.timeoutMs || 90000),
  })
  const body = Buffer.from(await res.arrayBuffer())
  result = { status: res.status, headers: Object.fromEntries(res.headers), setCookies: res.headers.getSetCookie ? res.headers.getSetCookie() : [], body: body.toString('base64') }
} catch (e) {
  const c = e && e.cause ? ' (' + String(e.cause.code || e.cause.message || e.cause) + ')' : ''
  result = { error: String(e && e.message ? e.message : e) + c }
}
fs.writeFileSync(spec.lastFile, String(Date.now()))
fs.writeFileSync(outFile, JSON.stringify(result))
