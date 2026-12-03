// Offline replay of transform-mortgages.mjs on the synthetic fixture
// (duval/fixtures/mortgage/replay, built by make-replay-fixture.mjs): one mortgage per
// decision path of mortgage-transform.md §4. No network, no ORACLE_RUNTIME.
// Run: node --test duval/tests/mortgage/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync, statSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname, relative } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const FX = join(HERE, "..", "..", "fixtures", "mortgage", "replay");
const TRANSFORM = join(HERE, "..", "..", "mortgage", "transform-mortgages.mjs");
const tree = (dir) => Object.fromEntries(
  (function walk(d) { return readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; }); })(dir)
    .map((p) => [relative(dir, p), readFileSync(p, "utf8")]),
);
function runTransform() {
  const out = mkdtempSync(join(tmpdir(), "duval-mortgage-replay-"));
  const env = { ...process.env }; delete env.ORACLE_RUNTIME;
  execFileSync(process.execPath, [TRANSFORM, "--index-dir", join(FX, "index"), "--tables-fixture", join(FX, "atlas"), "--manifest", join(FX, "manifest.json"), "--out", out], { env, stdio: "ignore" });
  return out;
}

const first = runTransform();
const second = runTransform();
test.after(() => { rmSync(first, { recursive: true, force: true }); rmSync(second, { recursive: true, force: true }); });

test("output equals the stored expected result, byte for byte", () => {
  assert.deepEqual(tree(first), tree(join(FX, "expected")));
});

test("deterministic: two runs give identical files", () => {
  assert.deepEqual(tree(first), tree(second));
});

test("one decision per path of the evidence ladder", () => {
  const link = (n) => JSON.parse(readFileSync(join(first, "links", `2099000${n}.json`), "utf8"));
  const want = {
    101: ["9900010100R", "P+T", null], // printed PIN and closing deed agree
    102: ["9900010200R", "P", null], // refinance: printed PIN only
    103: ["9900010300R", "T", null], // closing deed in Atlas
    104: ["9900010400R", "T", null], // closing deed not in Atlas: the deed's printed PIN
    105: ["9900010500R", "P", null], // P and T disagree: P wins, conflict recorded
    106: ["9900070010R", "T", null], // master parcel P (…0000) with a child T: T wins
    107: ["9900010900R", "T", null], // two deeds: the one whose buyer is the borrower
    108: [null, null, "ambiguous"], // one deed on two properties, nothing to pick one
    109: [null, null, "no_closing_deed_and_no_property_field"],
    110: [null, null, "acreage_or_survey"],
    111: ["9900010100R", "P", null], // second mortgage on the same property
    112: [null, null, "deed_not_in_atlas"],
    113: [null, null, "recorded_after_atlas_roll"],
    114: [null, null, "condo_unit"],
    115: [null, null, "no_closing_deed_and_no_property_field"], // printed PIN not in Atlas
    116: ["9900011300R", "P", null], // links, but its Seed does not verify (held below)
    117: [null, null, "no_legal"],
  };
  for (const [n, [parcel, tier, reason]] of Object.entries(want)) {
    const l = link(n);
    assert.deepEqual([l.parcel, l.tier, l.reason], [parcel, tier, reason], `instrument 2099000${n}`);
  }
  assert.ok(link(105).conflict && link(106).conflict, "conflicts are recorded");
  assert.equal(link(102).nameConfirmed, true, "borrower = Atlas owner confirms the P link");
  assert.equal(link(107).closingRule, "transactionId+buyer=borrower");
  assert.deepEqual(link(115).notes, ["printed_pin_not_in_atlas"]);
});

test("groups: only verified properties, one loan file per linked mortgage", () => {
  const groups = join(first, "groups", "mortgage");
  assert.deepEqual(readdirSync(groups).sort(), ["9900010100R", "9900010200R", "9900010300R", "9900010400R", "9900010500R", "9900010900R", "9900070010R"]);
  const a = readdirSync(join(groups, "9900010100R", "data")).sort();
  assert.ok(a.includes("loan_1.json") && a.includes("loan_2.json") && a.includes("relationship_property_loan_2.json"));
  const summary = JSON.parse(readFileSync(join(first, "transform-summary.json"), "utf8"));
  assert.deepEqual(summary.held.map((h) => [h.parcel, h.reason]), [["9900011300R", "seed_or_property_not_verified"]]);
  const loan = JSON.parse(readFileSync(join(groups, "9900010100R", "data", "loan_1.json"), "utf8"));
  assert.equal(loan.request_identifier, "duval-or:2099000101");
  assert.equal(loan.lender_name, "FIXTURE BANK NA", "first grantee that is not MERS");
  assert.equal(loan.source_http_request.url, "https://or.duvalclerk.com/Details/GetDocumentByInstrumentNumber/OR/2099000101");
});
