// Parser tests on a captured Duval Clerk detail page (names replaced, tokens removed).
// Run: node --test duval/tests/mortgage/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { parseDetail, parseLegal, printedPins } from "../../mortgage/clerk-parse.mjs";

const FX = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "fixtures", "mortgage");

test("detail page: every field the transform uses", () => {
  const d = parseDetail(readFileSync(join(FX, "detail-2026127494.html"), "utf8"));
  assert.equal(d.instrumentNumber, "2026127494");
  assert.equal(d.recordDate, "2026-06-02");
  assert.equal(d.bookPage, "21927/1480");
  assert.equal(d.docTypeCode, "MTG");
  assert.equal(d.docType, "MORTGAGE");
  assert.equal(d.pageCount, 25);
  assert.equal(d.consideration, 323635);
  assert.equal(d.executionDate, "2025-12-22");
  assert.deepEqual(d.grantors, ["BORROWER 1", "BORROWER 2"]);
  assert.deepEqual(d.grantees, ["LENDER 1", "MORTGAGE ELECTRONIC REGISTRATION SYSTEMS INC"]);
  assert.deepEqual(d.legalDescriptions, ["L31 VICTORIA PRESERVE PHASE 2"]);
  assert.deepEqual(d.pins, ["0441390820"], "PIN # field, inner <span> stripped");
  assert.deepEqual(d.relatedDocLinks, ["21029/19"]);
});

test("detail page without an instrument number is refused", () => {
  assert.throws(() => parseDetail("<html>session expired</html>"), /no instrument number/);
});

test("printed RE numbers in legal text", () => {
  assert.deepEqual(printedPins(["L1 B2 SUB PIN 044139-0820", "RE# 0441390820"]), ["0441390820"]);
  assert.deepEqual(printedPins(["L31 VICTORIA PRESERVE PHASE 2"]), []);
});

test("legal parser flags", () => {
  assert.deepEqual(
    (({ lot, block, condo, acreage }) => ({ lot, block, condo, acreage }))(parseLegal("L5 B2 FIXTURE ESTATES")),
    { lot: "5", block: "2", condo: false, acreage: false },
  );
  assert.deepEqual(
    (({ lot, block, subdivision }) => ({ lot, block, subdivision }))(parseLegal("LOT 7 BLK 3 FIXTURE ESTATES")),
    { lot: "7", block: "3", subdivision: "FIXTURE ESTATES" },
  );
  assert.equal(parseLegal("L40I SUMMERLIN").lot, "40I");
  assert.equal(parseLegal("L5-6 B2 FIXTURE ESTATES").severalLots, true);
  assert.equal(parseLegal("FIXTURE TOWERS CONDO U806").unit, "806");
  assert.equal(parseLegal("LAKE BAY ESTATES").lot, null, "LAKE is not lot AKE");
  assert.equal(parseLegal("LAKE BAY ESTATES").block, null, "BAY is not block AY");
  assert.equal(parseLegal("PT SEC 12-2S-26E").acreage, true);
  assert.equal(parseLegal("L5 B2 FIXTURE 12-2S-26E").acreage, false, "a lot with a section is not acreage");
  assert.equal(parseLegal("UNIT 204 FIXTURE TOWERS CONDO").condo, true);
  assert.equal(parseLegal("PT L7 B3 FIXTURE ESTATES").partLot, true);
});
