// Offline replay of transform-mortgages.mjs on the synthetic fixture
// (duval/fixtures/mortgage/replay, built by make-replay-fixture.mjs): one mortgage per
// decision path of the clerk-parcel-ID-only rule. No network, no ORACLE_RUNTIME.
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

test("clerk parcel ID only: one decision per path", () => {
  const link = (n) => JSON.parse(readFileSync(join(first, "links", `2099000${n}.json`), "utf8"));
  const want = {
    101: ["9900010100R", null],
    102: ["9900010200R", null],
    103: [null, "no_parcel_id_in_clerk_metadata"], // a closing deed in the index is ignored
    104: [null, "no_parcel_id_in_clerk_metadata"], // so is the deed's own parcel number
    105: ["9900010500R", null], // the deed names 9900010600R; the mortgage's ID decides
    106: ["9900070000R", null], // linked as printed, no master-parcel rule
    107: [null, "no_parcel_id_in_clerk_metadata"],
    109: [null, "no_parcel_id_in_clerk_metadata"],
    111: ["9900010100R", null],
    115: [null, "parcel_id_not_in_atlas"],
    116: ["9900011300R", null],
    117: [null, "no_parcel_id_in_clerk_metadata"],
    118: [null, "multiple_parcels"],
    119: ["9900010900R", null],
  };
  for (const [n, [parcel, reason]] of Object.entries(want)) {
    const l = link(n);
    assert.deepEqual([l.parcel, l.reason], [parcel, reason], `instrument 2099000${n}`);
    assert.equal(l.rule, "clerk_parcel_id_only");
    assert.equal(l.method, parcel ? "clerk_parcel_id" : null);
  }
  assert.deepEqual(link(118).candidates, ["9900011100R", "9900011200R"]);
  assert.deepEqual(link(119).clerkParcelIds, ["9900010900", "9900099990"]);
});

test("groups: only verified properties, one loan file per linked mortgage", () => {
  const groups = join(first, "groups", "mortgage");
  assert.deepEqual(readdirSync(groups).sort(), ["9900010100R", "9900010200R", "9900010500R", "9900010900R", "9900070000R"]);
  const a = readdirSync(join(groups, "9900010100R", "data")).sort();
  assert.ok(a.includes("loan_1.json") && a.includes("loan_2.json") && a.includes("relationship_parcel_loan_2.json"));
  assert.ok(!a.includes("property.json"), "the property record is not part of the Mortgage group");
  const manifest = JSON.parse(readFileSync(join(FX, "manifest.json"), "utf8"));
  const root = JSON.parse(readFileSync(join(groups, "9900010100R", "data", `${manifest.Mortgage.ipfsCid}.json`), "utf8"));
  assert.deepEqual(Object.keys(root.relationships), ["parcel_has_loan"]);
  assert.deepEqual(root.relationships.parcel_has_loan, [{ "/": "./relationship_parcel_loan_1.json" }, { "/": "./relationship_parcel_loan_2.json" }]);
  const edge = JSON.parse(readFileSync(join(groups, "9900010100R", "data", "relationship_parcel_loan_1.json"), "utf8"));
  assert.deepEqual(edge, { from: { "/": "./parcel.json" }, to: { "/": "./loan_1.json" } });
  const summary = JSON.parse(readFileSync(join(first, "transform-summary.json"), "utf8"));
  assert.deepEqual(summary.held.map((h) => [h.parcel, h.reason]), [["9900011300R", "seed_or_property_not_verified"]]);
  assert.equal(summary.matchingRule, "clerk_parcel_id_only");
  const loan = JSON.parse(readFileSync(join(groups, "9900010100R", "data", "loan_1.json"), "utf8"));
  assert.equal(loan.request_identifier, "duval-or:2099000101");
  assert.equal(loan.lender_name, "FIXTURE BANK NA", "first grantee that is not MERS");
  assert.equal(loan.source_http_request.url, "https://or.duvalclerk.com/Details/GetDocumentByInstrumentNumber/OR/2099000101");
  assert.deepEqual(loan.source_payload.link, { clerk_parcel_ids: ["9900010100"], method: "clerk_parcel_id", rule: "clerk_parcel_id_only" });
  // lexicon #223: county FIPS + instrument, and the clerk's record date
  assert.equal(loan.loan_identifier, "12031:2099000101");
  assert.match(loan.recording_date, /^2099-\d{2}-\d{2}$/);
  for (const f of ["mers_mortgage_identification_number", "loan_term_months", "interest_rate_type", "trustee_name", "property_address_as_written", "legal_description_as_written", "condominium_rider_indicator", "planned_unit_development_rider_indicator"]) {
    assert.ok(f in loan && loan[f] === null, `${f} is present and null (read from the document, not the clerk index)`);
  }
  assert.ok(!a.some((f) => f.startsWith("deed") || f.includes("loan_deed")), "no loan_has_deed: the group holds one such link, a parcel several loans");
});
