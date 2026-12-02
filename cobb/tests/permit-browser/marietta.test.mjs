// node --test capture/permits/permit-browser/marietta.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";

import { FLOOR_DATE, nextPagerLink, nextWindowDays } from "../../capture/permits/permit-browser/marietta.mjs";

const pb = (label, n) => ({ label, href: `javascript:__doPostBack('ctl00$ctl00$cphContent$cphMain$gvResults','Page$${n}')` });
const block = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => pb(String(from + i), from + i));

test("windows double until the first too-many-records", () => {
  assert.equal(nextWindowDays({ days: 365, rows: 900, tmrSeen: false, capLowerBound: 900 }), 730);
  assert.equal(nextWindowDays({ days: 2000, rows: 10, tmrSeen: false, capLowerBound: 10 }), 3660);
  assert.equal(nextWindowDays({ days: 365, rows: 0, tmrSeen: true, capLowerBound: 500 }), 730);
});

test("after too-many-records the window is sized from permits/day", () => {
  // 1000 rows in 100 days = 10/day; 90% of a 2000-row cap fits 180 days (capped at 2x).
  assert.equal(nextWindowDays({ days: 100, rows: 1000, tmrSeen: true, capLowerBound: 2000 }), 180);
  // Never shrinks by more than 25% after a clean search.
  assert.equal(nextWindowDays({ days: 100, rows: 1000, tmrSeen: true, capLowerBound: 1000 }), 90);
  assert.equal(nextWindowDays({ days: 100, rows: 2000, tmrSeen: true, capLowerBound: 2000 }), 90);
});

test("pager follows Page$N, including the trailing ... past page 10", () => {
  const first = [...block(2, 10), pb("...", 11)];
  assert.equal(nextPagerLink(first, 1).label, "2");
  assert.equal(nextPagerLink(first, 10).label, "...");
  const middle = [pb("...", 10), ...block(11, 20), pb("...", 21)];
  assert.equal(nextPagerLink(middle, 20).href.includes("Page$21"), true);
});

test("pager never follows the leading ... back from the last block", () => {
  // On page 13 of 13 the only "..." is the leading one (Page$10).
  const last = [pb("...", 10), pb("11", 11), pb("12", 12)];
  assert.equal(nextPagerLink(last, 13), undefined);
  const noHref = last.map((p) => ({ label: p.label }));
  assert.equal(nextPagerLink(noHref, 13), undefined);
  // Label-only pager: a trailing ... after the last number still advances.
  assert.equal(nextPagerLink([{ label: "9" }, { label: "10" }, { label: "..." }], 10).label, "...");
  assert.equal(nextPagerLink([...block(2, 5)], 5), undefined);
});

test("floor is the SagesGov go-live", () => {
  assert.equal(FLOOR_DATE, "2020-01-01");
});
