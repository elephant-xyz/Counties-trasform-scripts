// node --test wake/bulk/test/*.test.mjs
// The County prepare workflow (../prepare/handler.js) against a stubbed layer: synthetic PINs only, no network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { list, fetch } from '../prepare/handler.js';

const reply = (body) => ({ status: 200, json: () => body });
function tools(answer) {
  const calls = []; const saved = [];
  return {
    calls, saved,
    http: { request: async (spec) => { calls.push(spec); return reply(answer(spec.multiValueQueryString)); } },
    capture: { save: async (name, res) => { saved.push([name, res]); } },
    logger: { info: () => {} },
  };
}

test('list: parcels sold or deeded in the inclusive window, paged, deduplicated, sorted', async () => {
  const pins = Array.from({ length: 2500 }, (_, i) => String(1000000000 + (i % 2400)));
  const t = tools((q) => {
    if (q.returnCountOnly) return { count: pins.length };
    const at = Number(q.resultOffset[0]);
    return { features: pins.slice(at, at + Number(q.resultRecordCount[0])).map((p) => ({ attributes: { PIN_NUM: p } })) };
  });
  const out = await list({ from: '2026-12-01', to: '2026-12-05', params: {}, tools: t });
  assert.equal(out.rows.length, 2400);
  assert.deepEqual(out.rows[0], { request_identifier: '1000000000', parcel_identifier: '1000000000' });
  assert.deepEqual([out.portal_total, out.listed_count, out.truncated], [2500, 2500, false]);
  const where = t.calls[0].multiValueQueryString.where[0];
  assert.match(where, /SALE_DATE >= DATE '2026-12-01' AND SALE_DATE < DATE '2026-12-06'/);
  assert.match(where, /DEED_DATE >= DATE '2026-12-01' AND DEED_DATE < DATE '2026-12-06'/);
  assert.deepEqual(t.calls.slice(1).map((c) => c.multiValueQueryString.resultOffset[0]), ['0', '2000']);
});

test('fetch: saves the one parcel feature as the capture `parcel`; refuses a bad PIN and a missing parcel', async () => {
  const t = tools((q) => ({ features: q.where[0] === "PIN_NUM='1000000001'" ? [{ attributes: { PIN_NUM: '1000000001' } }] : [] }));
  await fetch({ input: { request_identifier: '1000000001' }, params: {}, tools: t });
  assert.deepEqual(t.saved.map(([n]) => n), ['parcel']);
  assert.deepEqual(t.calls[0].multiValueQueryString.outSR, ['4326']);
  await assert.rejects(fetch({ input: { request_identifier: "1' OR '1'='1" }, params: {}, tools: t }), /10-digit Wake PIN/);
  await assert.rejects(fetch({ input: { request_identifier: '1000000002' }, params: {}, tools: t }), /No Wake parcel/);
});
