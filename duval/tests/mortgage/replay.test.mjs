// Offline replay of transform-mortgages.mjs on the replay fixture
// (duval/fixtures/mortgage/replay, built by make-replay-fixture.mjs): one mortgage per
// decision path of the publication rule (clerk PIN, else exactly one closing-deed PIN), the
// borrower shapes, and one PDF link. No network, no ORACLE_RUNTIME.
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
const PDF_CID = "bafybeign6dzticclokhpzluukgzrhbbi2nfq25j4lx7ywl7fltmoioit44"; // UnixFS CID of Duval 2026126435's stored PDF
const tree = (dir) => Object.fromEntries(
  (function walk(d) { return readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; }); })(dir)
    .map((p) => [relative(dir, p), readFileSync(p, "utf8")]),
);
function runTransform() {
  const out = mkdtempSync(join(tmpdir(), "duval-mortgage-replay-"));
  const env = { ...process.env }; delete env.ORACLE_RUNTIME;
  execFileSync(process.execPath, [TRANSFORM, "--index-dir", join(FX, "index"), "--tables-fixture", join(FX, "atlas"), "--manifest", join(FX, "manifest.json"), "--pdf-cids", join(FX, "pdf-cids.json"), "--out", out], { env, stdio: "ignore" });
  return out;
}

const first = runTransform();
const second = runTransform();
test.after(() => { rmSync(first, { recursive: true, force: true }); rmSync(second, { recursive: true, force: true }); });
const manifest = JSON.parse(readFileSync(join(FX, "manifest.json"), "utf8"));
const groups = join(first, "groups", "mortgage");
const read = (parcel, f) => JSON.parse(readFileSync(join(groups, parcel, "data", f), "utf8"));
const files = (parcel) => readdirSync(join(groups, parcel, "data")).sort();
const link = (instrument) => JSON.parse(readFileSync(join(first, "links", `${instrument}.json`), "utf8"));

test("output equals the stored expected result, byte for byte", () => {
  assert.deepEqual(tree(first), tree(join(FX, "expected")));
});

test("deterministic: two runs give identical files", () => {
  assert.deepEqual(tree(first), tree(second));
});

test("publication rule: clerk PIN, else exactly one closing-deed PIN (also when the clerk PIN is not in Atlas), nothing else", () => {
  const want = {
    101: ["9900010100R", "clerk_pin", null], // the closing deed's PIN is not needed
    102: ["9900010200R", "clerk_pin", null],
    103: [null, null, "no_parcel_in_metadata"], // deed without a PIN; the legal names an Atlas lot and is not read
    104: ["9900010400R", "closing_deed_pin", null],
    105: ["9900010500R", "clerk_pin", null], // the deed names 9900010600R; the clerk PIN comes first
    106: ["9900070000R", "clerk_pin", null], // linked as printed, no master-parcel rule
    107: [null, null, "no_parcel_in_metadata"], // two closing-deed parcels
    109: [null, null, "no_parcel_in_metadata"], // legal only
    111: ["9900010100R", "clerk_pin", null],
    115: [null, "clerk_pin", "parcel_id_not_in_atlas"],
    116: [null, "clerk_pin", "seed_or_property_not_verified"],
    117: [null, null, "no_parcel_in_metadata"],
    118: [null, "closing_deed_pin", "parcel_id_not_in_atlas"],
    119: ["9900010900R", "clerk_pin", null], // PIN printed in the clerk legal (parcelIdentifier)
    120: ["9900010300R", "clerk_pin", null],
    121: ["9900010400R", "closing_deed_pin", null],
    122: ["9900010600R", "clerk_pin", null],
    123: ["9900011000R", "clerk_pin", null],
    124: [null, "clerk_pin", "multiple_parcels"],
    125: ["9900010200R", "closing_deed_pin_clerk_pin_not_in_atlas", null], // clerk PIN not in Atlas; the deed's parcel is
    126: [null, "clerk_pin", "parcel_id_not_in_atlas"], // neither is an Atlas parcel
  };
  for (const [n, [parcel, method, reason]] of Object.entries(want)) {
    const l = link(`2099000${n}`);
    assert.deepEqual([l.published ? l.parcel : null, l.method, l.reason], [parcel, method, reason], `instrument 2099000${n}`);
    assert.equal(l.rule, "clerk_pin_or_closing_deed_pin");
  }
  assert.deepEqual(link("2099000124").candidates, ["9900012000A", "9900012000R"]);
  assert.equal(link("2099000125").parcelId, "9900010200");
  assert.match(link("2099000125").detail, /^clerk PIN 9900099991 is not an Atlas parcel; transaction 990125$/);
  const unpublished = readFileSync(join(first, "unpublished.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
  assert.deepEqual(unpublished.filter((u) => u.reason === "no_parcel_in_metadata").map((u) => u.instrument), ["2099000103", "2099000107", "2099000109", "2099000117"]);
  assert.ok(unpublished.every((u) => !("grantorNames" in u) && Object.keys(u).every((k) => ["instrument", "year", "reason", "detail", "grantors"].includes(k))), "no names in the unpublished list");
  const summary = JSON.parse(readFileSync(join(first, "transform-summary.json"), "utf8"));
  assert.deepEqual(summary.byYear["2099"], {
    mortgages: 21, publishedClerkPin: 9, publishedClosingDeedPin: 2, publishedClosingDeedPinClerkPinNotInAtlas: 1, heldNameOnly: 4,
    notPublishedOther: { multiple_parcels: 1, parcel_id_not_in_atlas: 3, seed_or_property_not_verified: 1 },
    withPersonLinks: 11, withCompanyLinks: 2, withFileLink: 0, publishedWithoutFile: 12,
  });
  assert.deepEqual(summary.held.map((h) => [h.parcel, h.reason]), [["9900011300R", "seed_or_property_not_verified"]]);
});

test("groups: only verified properties, parcel_has_loan from the Seed parcel", () => {
  assert.deepEqual(readdirSync(groups).sort(), ["1728510000R", "9900010100R", "9900010200R", "9900010300R", "9900010400R", "9900010500R", "9900010600R", "9900010900R", "9900011000R", "9900070000R"]);
  const a = files("9900010100R");
  assert.ok(a.includes("loan_1.json") && a.includes("loan_2.json") && a.includes("relationship_parcel_loan_2.json"));
  assert.ok(!a.includes("property.json"), "the property record is not part of the Mortgage group");
  const root = read("9900010100R", `${manifest.Mortgage.ipfsCid}.json`);
  assert.deepEqual(Object.keys(root.relationships), ["parcel_has_loan", "person_has_loan"]);
  assert.deepEqual(root.relationships.parcel_has_loan, [{ "/": "./relationship_parcel_loan_1.json" }, { "/": "./relationship_parcel_loan_2.json" }]);
  assert.deepEqual(read("9900010100R", "relationship_parcel_loan_1.json"), { from: { "/": "./parcel.json" }, to: { "/": "./loan_1.json" } });
  const loan = read("9900010100R", "loan_1.json");
  assert.equal(loan.request_identifier, "duval-or:2099000101");
  assert.equal(loan.lender_name, "FIXTURE BANK NA", "first grantee that is not MERS");
  assert.equal(loan.source_http_request.url, "https://or.duvalclerk.com/Details/GetDocumentByInstrumentNumber/OR/2099000101");
  assert.deepEqual(loan.source_payload.link, { method: "clerk_pin", parcel_id: "9900010100", rule: "clerk_pin_or_closing_deed_pin" });
  assert.equal(loan.loan_identifier, "12031:2099000101");
  assert.equal(loan.recording_date, "2099-03-02");
  for (const f of ["mers_mortgage_identification_number", "loan_term_months", "interest_rate_type", "trustee_name", "property_address_as_written", "legal_description_as_written", "condominium_rider_indicator", "planned_unit_development_rider_indicator"]) {
    assert.ok(f in loan && loan[f] === null, `${f} is present and null (read from the document, not the clerk index)`);
  }
  assert.ok(!a.some((f) => f.startsWith("deed") || f.includes("loan_deed")), "no loan_has_deed: the group holds one such link, a parcel several loans");
});

test("borrowers: every grantor, person_has_loan / company_has_loan, never a grantee", () => {
  // two loans on one parcel: one person per loan, not merged although the name is the same
  assert.deepEqual(files("9900010100R").filter((f) => /^(person|company)_/.test(f)), ["person_1_1.json", "person_2_1.json"]);
  assert.deepEqual(read("9900010100R", `${manifest.Mortgage.ipfsCid}.json`).relationships.person_has_loan,
    [{ "/": "./relationship_person_loan_1_1.json" }, { "/": "./relationship_person_loan_2_1.json" }]);
  assert.deepEqual(read("9900010100R", "relationship_person_loan_2_1.json"), { from: { "/": "./person_2_1.json" }, to: { "/": "./loan_2.json" } });
  assert.equal(read("9900010100R", "person_2_1.json").request_identifier, "duval-or:2099000111:grantor:1");

  // one person with a surname particle; the source is clerk.detailUrl
  const angel = read("9900010300R", "person_1_1.json");
  assert.deepEqual([angel.last_name, angel.first_name, angel.middle_name, angel.suffix_name], ["De Los Fixtura", "Angel", null, null]);
  assert.deepEqual(angel.source_http_request, { method: "GET", url: "https://or.duvalclerk.com/details/JumpToInstrumentNumber/2/2099000120" });
  assert.equal(read("9900010300R", "loan_1.json").lender_name, "FIXTURE HOME LOANS INC ETAL", "lender unchanged");

  // a person loan and an LLC loan on the parcel of their closing deed
  assert.deepEqual(Object.keys(read("9900010400R", `${manifest.Mortgage.ipfsCid}.json`).relationships), ["company_has_loan", "parcel_has_loan", "person_has_loan"]);
  assert.deepEqual(read("9900010400R", "company_2_1.json"), {
    name: "1112 FIXTURE STREET LLC", request_identifier: "duval-or:2099000121:grantor:1",
    source_http_request: { method: "GET", url: "https://or.duvalclerk.com/details/JumpToInstrumentNumber/2/2099000121" }, sunbiz_document_number: null,
  });
  assert.deepEqual(read("9900010400R", "relationship_company_loan_2_1.json"), { from: { "/": "./company_2_1.json" }, to: { "/": "./loan_2.json" } });

  // two people, ETAL dropped, suffix
  const [p1, p2] = [read("9900010600R", "person_1_1.json"), read("9900010600R", "person_1_2.json")];
  assert.deepEqual([p1.last_name, p1.first_name, p1.middle_name, p1.suffix_name], ["Fixture", "John", "A", "Jr."]);
  assert.deepEqual([p2.last_name, p2.first_name, p2.middle_name, p2.suffix_name], ["Fixture", "Mary", "Ann", null]);

  // trust and trustee -> company; SEALED -> no record; double surname -> person, recorded as ambiguous
  assert.deepEqual(files("9900011000R").filter((f) => /^(person|company)_/.test(f)), ["company_1_1.json", "company_1_2.json", "person_1_4.json"]);
  assert.equal(read("9900011000R", "company_1_1.json").name, "THE FIXTURE FAMILY REVOCABLE TRUST");
  assert.deepEqual(link("2099000123").borrowers.map((b) => [b.grantor, b.kind, b.marker ?? b.split ?? b.reason]),
    [[1, "company", "TRUST"], [2, "company", "TRUSTEE"], [3, "skipped", "sealed"], [4, "person", "ambiguous"]]);

  // no grantee anywhere: neither the lender nor MERS becomes a person or company
  for (const parcel of readdirSync(groups)) {
    for (const f of files(parcel).filter((x) => /^(person|company)_/.test(x))) {
      const r = read(parcel, f);
      assert.doesNotMatch(JSON.stringify(r), /MORTGAGE ELECTRONIC|FIXTURE BANK|HOME LOANS|CAPITAL BANK|Bank/);
      assert.match(r.request_identifier, /^duval-or:20\d{8}:grantor:\d+$/);
    }
  }
});

test("loan_has_file: the stored PDF by its UnixFS CID, only for loans in the map", () => {
  assert.deepEqual(read("1728510000R", `${manifest.Mortgage.ipfsCid}.json`).relationships.loan_has_file, [{ "/": "./relationship_loan_file_1.json" }]);
  assert.deepEqual(read("1728510000R", "relationship_loan_file_1.json"), { from: { "/": "./loan_1.json" }, to: { "/": "./file_1.json" } });
  assert.deepEqual(read("1728510000R", "file_1.json"), {
    document_type: null, file_format: "pdf", ipfs_url: `ipfs://${PDF_CID}`, name: "2026126435.pdf",
    original_url: "https://or.duvalclerk.com/Details/GetDocumentByInstrumentNumber/OR/2026126435",
    request_identifier: "duval-or:2026126435",
    source_http_request: { method: "GET", url: "https://or.duvalclerk.com/Details/GetDocumentByInstrumentNumber/OR/2026126435" },
  });
  assert.equal(read("1728510000R", "company_1_1.json").name, "1112 THIRD STREET LLC");
  for (const parcel of readdirSync(groups).filter((p) => p !== "1728510000R")) {
    assert.ok(!files(parcel).some((f) => f.startsWith("file_")), `${parcel}: no PDF CID in the map, no file link`);
  }
  const summary = JSON.parse(readFileSync(join(first, "transform-summary.json"), "utf8"));
  assert.deepEqual([summary.total.withFileLink, summary.total.publishedWithoutFile], [1, 12]);
});
