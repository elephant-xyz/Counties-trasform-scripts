// Offline: the clerk client starts a new session after HTTP 401 and retries once.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createSession } from "../../mortgage/acclaim-client.mjs";

function stubFetch(script) {
  const calls = [];
  globalThis.fetch = async (url, init) => {
    const path = new URL(url).pathname;
    calls.push({ path, method: init.method, cookie: init.headers.cookie });
    const [status, body, cookie] = script(path, calls);
    return new Response(body, { status, headers: cookie ? { "set-cookie": cookie } : {} });
  };
  return calls;
}
const page = (n) => `<input id="hdnInstrumentNumber" value="${n}" />`;

test("401 on a detail page: new session, disclaimer accepted again, page retried once", async () => {
  let dropped = false, sessionNo = 0;
  const calls = stubFetch((path) => {
    if (path.startsWith("/search/Disclaimer")) return [200, "", `s=${++sessionNo}; path=/`];
    if (!dropped) { dropped = true; return [401, ""]; }
    return [200, page(2026000001)];
  });
  const s = createSession({ delayMs: 0 });
  const html = await s.detailHtml(2026000001);
  assert.match(html, /2026000001/);
  assert.equal(s.reauths, 1);
  assert.equal(calls.filter((c) => c.path.startsWith("/search/Disclaimer")).length, 4);
  assert.equal(calls.at(-1).cookie, "s=4");
});

test("401 twice: the error is thrown with its status", async () => {
  stubFetch((path) => (path.startsWith("/search/Disclaimer") ? [200, ""] : [401, ""]));
  const s = createSession({ delayMs: 0 });
  await assert.rejects(s.detailHtml(1), (e) => e.status === 401);
  assert.equal(s.reauths, 1);
});

test("500 is not retried", async () => {
  const calls = stubFetch((path) => (path.startsWith("/search/Disclaimer") ? [200, ""] : [500, ""]));
  const s = createSession({ delayMs: 0 });
  await assert.rejects(s.detailHtml(1), (e) => e.status === 500);
  assert.equal(s.reauths, 0);
  assert.equal(calls.filter((c) => c.path.startsWith("/details")).length, 1);
});

test("403 still stops the run", async () => {
  stubFetch((path) => (path.startsWith("/search/Disclaimer") ? [200, ""] : [403, ""]));
  const s = createSession({ delayMs: 0 });
  await assert.rejects(s.detailHtml(1), (e) => e.constructor.name === "StopError");
});
