// Borrower classification and person-name split (duval/mortgage/borrowers.mjs). Offline.
// Run: node --test duval/tests/mortgage/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { businessMarker, splitPersonName, companyName, cleanWords, borrowersOf, BUSINESS_MARKERS, BUSINESS_PHRASES, NAME_PATTERN } from "../../mortgage/borrowers.mjs";

test("business markers: every listed word and phrase makes a company", () => {
  for (const m of BUSINESS_MARKERS) assert.equal(businessMarker(`FIXTURE ${m}`), m, m);
  for (const p of BUSINESS_PHRASES) assert.equal(businessMarker(p === "ESTATE OF" || p.endsWith(" OF") ? `${p} FIXTURE` : `FIXTURE ${p}`), p, p);
});

test("business markers: shapes seen on Duval mortgages", () => {
  const company = {
    "1112 FIXTURE STREET LLC": "LLC", "FIXTURE HOLDINGS L L C": "HOLDINGS", "FIXTURE L.L.C.": "L L C", "FIXTURE CONSTRUCTION INC": "INC",
    "FIXTURE COMMUNITY DEVELOPMENT CORPORATION": "CORPORATION", "FIXTURE NORMANDY LP": "LP",
    "THE FIXTURE REVOCABLE LIVING TRUST": "TRUST", "FIXTURE LIVING TRUST ETAL": "TRUST", "FIXTURE ROBERT W TRUSTEE": "TRUSTEE",
    "FIXTURE BUILDERS CO": "CO", "ESTATE OF FIXTURE JOHN": "ESTATE OF", "FIXTURE JOHN ESTATE": "ESTATE", "CITY OF JACKSONVILLE": "CITY OF",
    "FIXTURE CHURCH INC": "CHURCH", "FIXTURE CREDIT ASSN": "ASSN",
  };
  for (const [name, marker] of Object.entries(company)) assert.equal(businessMarker(name), marker, name);
  for (const name of ["DE LOS FIXTURA ANGEL", "BANKS FIXTURE NICOLE", "CO JOHN", "TRUSTY FIXTURE", "CORPUZ MARIA", "INCE ROBERT", "STATEN JOHN", "COUNTY FIXTURE", "GROUPER JOHN", "LIMITEDA FIXTURE", "FIXTURE TERESA ANN", "ESTATES FIXTURE"]) {
    assert.equal(businessMarker(name), null, name);
  }
});

test("noise: ETAL, ET UX, ET VIR, DECEASED dropped; AKA and what follows dropped", () => {
  assert.deepEqual(cleanWords("SMITH JOHN ETAL"), ["SMITH", "JOHN"]);
  assert.deepEqual(cleanWords("SMITH JOHN ET AL"), ["SMITH", "JOHN"]);
  assert.deepEqual(cleanWords("SMITH JOHN ET UX"), ["SMITH", "JOHN"]);
  assert.deepEqual(cleanWords("SMITH JANE ET VIR"), ["SMITH", "JANE"]);
  assert.deepEqual(cleanWords("SMITH JANE ETUX"), ["SMITH", "JANE"]);
  assert.deepEqual(cleanWords("FIXTURE ERVIN P DECEASED"), ["FIXTURE", "ERVIN", "P"]);
  assert.deepEqual(cleanWords("SMITH JOHN AKA SMITH JACK"), ["SMITH", "JOHN"]);
  assert.deepEqual(cleanWords("SMITH JOHN A/K/A SMITH JACK"), ["SMITH", "JOHN"]);
  assert.deepEqual(cleanWords("FIXTURE HOPE D."), ["FIXTURE", "HOPE", "D"]);
  assert.equal(companyName("FIXTURE LIVING TRUST ETAL"), "FIXTURE LIVING TRUST");
  assert.equal(companyName("CALIBER FIXTURE LLC ET AL"), "CALIBER FIXTURE LLC");
  assert.equal(companyName("FIXTURE HOLDINGS L L C"), "FIXTURE HOLDINGS L L C", "printed form kept");
  assert.equal(companyName("FIXTURE MARKET ALLIANCE LLC"), "FIXTURE MARKET ALLIANCE LLC");
});

const split = (n) => { const s = splitPersonName(n); return s.ok ? [s.last_name, s.first_name, s.middle_name, s.suffix_name, s.split] : [s.reason]; };
test("person split: LAST FIRST MIDDLE [SUFFIX]", () => {
  assert.deepEqual(split("FIXTURE TERESA ANN"), ["Fixture", "Teresa", "Ann", null, "confident"]);
  assert.deepEqual(split("DE LOS FIXTURA ANGEL"), ["De Los Fixtura", "Angel", null, null, "confident"]);
  assert.deepEqual(split("DE LA CRUZ MARIA ELENA"), ["De La Cruz", "Maria", "Elena", null, "confident"]);
  assert.deepEqual(split("VAN DER BERG JAN"), ["Van Der Berg", "Jan", null, null, "confident"]);
  assert.deepEqual(split("ST CLAIR JOHN"), ["St Clair", "John", null, null, "confident"]);
  assert.deepEqual(split("NGUYEN VAN AN"), ["Nguyen", "Van", "An", null, "confident"], "particle only at the start");
  assert.deepEqual(split("FIXTURE JOHN A SR ETAL"), ["Fixture", "John", "A", "Sr.", "confident"]);
  assert.deepEqual(split("FIXTURE NORMAN ARTHUR IV ETAL"), ["Fixture", "Norman", "Arthur", "IV", "confident"]);
  assert.deepEqual(split("SMITH JOHN 3RD"), ["Smith", "John", null, "III", "confident"]);
  assert.deepEqual(split("SMITH JOHN V"), ["Smith", "John", "V", null, "confident"], "V is an initial, not a suffix");
  assert.deepEqual(split("FIXTURE-WILSON MARIA"), ["Fixture-Wilson", "Maria", null, null, "confident"]);
  assert.deepEqual(split("OBRIEN FIXTURE R"), ["Obrien", "Fixture", "R", null, "confident"]);
  assert.deepEqual(split("O'BRIEN FIXTURE"), ["O'Brien", "Fixture", null, null, "confident"]);
  assert.deepEqual(split("FIXTURE HOPE D."), ["Fixture", "Hope", "D", null, "confident"]);
  assert.deepEqual(split("FIXTURA FIXTURA SALVADOR R"), ["Fixtura", "Fixtura", "Salvador R", null, "ambiguous"]);
  assert.deepEqual(split("SEALED"), ["sealed"]);
  assert.deepEqual(split("MADONNA"), ["single_word"]);
  assert.deepEqual(split("ETAL"), ["empty"]);
  assert.deepEqual(split("SMITH 4TH ST"), ["pattern"]);
  for (const n of ["FIXTURE TERESA ANN", "DE LOS FIXTURA ANGEL", "FIXTURE-WILSON MARIA"]) {
    const s = splitPersonName(n); assert.match(s.last_name, NAME_PATTERN); assert.match(s.first_name, NAME_PATTERN);
  }
});

test("borrowersOf: every grantor in order, deterministic ids, duplicates once, grantees never read", () => {
  const clerk = { instrument: "2099000999", grantors: ["SMITH JOHN ETAL", "SMITH JANE", "FIXTURE LLC", "SMITH JOHN", "SEALED"], grantees: ["FIXTURE BANK NA", "MORTGAGE ELECTRONIC REGISTRATION SYSTEMS INC"] };
  const out = borrowersOf(clerk, { sourceUrl: "https://or.duvalclerk.com/details/JumpToInstrumentNumber/2/2099000999" });
  assert.deepEqual(out.map((b) => [b.n, b.kind, b.reason ?? null]), [[1, "person", null], [2, "person", null], [3, "company", null], [4, "skipped", "duplicate_on_loan"], [5, "skipped", "sealed"]]);
  assert.deepEqual(out.filter((b) => b.record).map((b) => b.record.request_identifier), ["duval-or:2099000999:grantor:1", "duval-or:2099000999:grantor:2", "duval-or:2099000999:grantor:3"]);
  assert.ok(out.every((b) => !b.record || b.record.source_http_request.url.endsWith("/2099000999")));
  assert.deepEqual(borrowersOf({ instrument: "1", grantors: [], grantees: ["FIXTURE BANK NA"] }, { sourceUrl: "x" }), []);
});
