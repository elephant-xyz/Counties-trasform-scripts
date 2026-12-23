"use strict";

// Replays the Bexar BCAD (HGO) fixture through data_extractor.js and pins the
// County-group records the transform must produce. Run:
//   node --test skills/use-oracle/runtime/counties/bexar/bcad/transforms/data_extractor.test.js

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { test } = require("node:test");

const SCRIPT = path.join(__dirname, "data_extractor.js");
// Conversion-run copy: the fixture is a read-only copy in bexar-convert/fixtures/.
const FIXTURE = process.env.BEXAR_BCAD_FIXTURE || path.join(__dirname, "..", "..", "fixtures", "bexar-bcad-replay");

function run(mutate) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bexar-bcad-"));
  const input = JSON.parse(fs.readFileSync(path.join(FIXTURE, "input.json"), "utf8"));
  if (mutate) mutate(input);
  fs.writeFileSync(path.join(dir, "input.json"), JSON.stringify(input));
  for (const f of ["parcel.json", "address.json"]) fs.copyFileSync(path.join(FIXTURE, f), path.join(dir, f));
  const r = spawnSync(process.execPath, [SCRIPT], { cwd: dir, encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr || r.stdout);
  const read = (n) => JSON.parse(fs.readFileSync(path.join(dir, "data", `${n}.json`), "utf8"));
  const files = fs.readdirSync(path.join(dir, "data"));
  return { dir, read, files };
}

// run() with the Seed's address rewritten by seed(dir) too; also returns the script's stderr (its warnings)
function runWith(mutate, seed) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bexar-bcad-"));
  const input = JSON.parse(fs.readFileSync(path.join(FIXTURE, "input.json"), "utf8"));
  if (mutate) mutate(input);
  fs.writeFileSync(path.join(dir, "input.json"), JSON.stringify(input));
  for (const f of ["parcel.json", "address.json"]) fs.copyFileSync(path.join(FIXTURE, f), path.join(dir, f));
  if (seed) seed(dir);
  const r = spawnSync(process.execPath, [SCRIPT], { cwd: dir, encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr || r.stdout);
  const read = (n) => JSON.parse(fs.readFileSync(path.join(dir, "data", `${n}.json`), "utf8"));
  const files = fs.readdirSync(path.join(dir, "data"));
  return { dir, read, files, stderr: r.stderr };
}

const strip = ({ source_http_request, request_identifier, ...rest }) => rest;
// lexicon #225: no entity carries its request
const noRequest = (o) => assert.ok(!("source_http_request" in o) && !("request_identifier" in o), JSON.stringify(o).slice(0, 80));

test("seed parcel passes through unchanged; the Seed's address is not written (lexicon #238)", () => {
  const { read, files, dir } = run();
  assert.deepEqual(read("parcel"), JSON.parse(fs.readFileSync(path.join(FIXTURE, "parcel.json"), "utf8")));
  assert.ok(!files.includes("address.json"));
  fs.rmSync(dir, { recursive: true, force: true });
});

test("lexicon #238: the site address is a normalized_address address_1, and the property has a location", () => {
  const { read, files, dir } = run();
  assert.deepEqual(read("address_1"), { street_number: "205", street_name: "ANTLER", street_suffix_type: "Dr",
    street_pre_directional_text: null, street_post_directional_text: null, unit_identifier: null, city_name: "CASTLE HILLS",
    state_code: "TX", postal_code: "78213", plus_four_postal_code: null, country_code: "US", route_number: null });
  assert.deepEqual(read("relationship_property_address_1"), { from: { "/": "./property.json" }, to: { "/": "./address_1.json" } });
  assert.deepEqual(read("location"), { township: null, range: null, section: null, block: null });
  // the mailing address is a normalized_address too: street parts, no one-line text
  assert.deepEqual(read("mailing_address"), { street_number: "205", street_name: "ANTLER", street_suffix_type: "Dr",
    street_pre_directional_text: null, street_post_directional_text: null, unit_identifier: null, city_name: "CASTLE HILLS",
    state_code: "TX", postal_code: "78213", plus_four_postal_code: "3302", country_code: "US", route_number: null });
  assert.ok(files.includes("relationship_person_has_mailing_address_1.json"));
  fs.rmSync(dir, { recursive: true, force: true });
});

test("option A: a LandParcel situs with a street but no house number keeps its address, street_number null", () => {
  const land = (input) => {
    for (const k of Object.keys(input)) if (k.startsWith("detail_")) {
      const d = input[k].response;
      d.Improvements = [];
      d.Land = d.Land.map((l) => ({ ...l, StateCode: "D1" }));
      d.Location = { ...d.Location, StreetNumber: "", FullAddress: "ANTLER DR \r\nCASTLE HILLS, TX 78213" };
    }
  };
  const seed = (dir) => fs.writeFileSync(path.join(dir, "address.json"), JSON.stringify({ unnormalized_address: "ANTLER DR CASTLE HILLS, TX 78213" }));
  let r = runWith(land, seed);
  assert.equal(r.read("property").property_type, "LandParcel");
  assert.equal(r.read("address_1").street_number, null);
  assert.equal(r.read("address_1").street_name, "ANTLER");
  assert.equal(r.read("address_1").postal_code, "78213");
  assert.match(r.stderr, /address_option_a_land_no_house_number/);
  // the same situs on a property that is not a LandParcel: no address, the reason is reported
  r = runWith((input) => { for (const k of Object.keys(input)) if (k.startsWith("detail_")) input[k].response.Location.FullAddress = "ANTLER DR \r\nCASTLE HILLS, TX 78213"; }, seed);
  assert.equal(r.read("property").property_type, "SingleFamily");
  assert.ok(!r.files.includes("address_1.json") && !r.files.includes("relationship_property_address_1.json"));
  assert.match(r.stderr, /address_repair_reason_NO_HOUSE_NUMBER/);
  assert.ok(r.files.includes("location.json"));
});

test("an unimproved parcel with no mapped state code (none, X, G3, C) is a LandParcel, so option A keeps its numberless situs", () => {
  const seed = (dir) => fs.writeFileSync(path.join(dir, "address.json"), JSON.stringify({ unnormalized_address: "ANTLER DR, CASTLE HILLS, TX 78213" }));
  for (const code of [null, "X", "G3", "C"]) {
    const r = runWith((input) => {
      for (const k of Object.keys(input)) if (k.startsWith("detail_")) {
        const d = input[k].response;
        d.Improvements = [];
        d.Land = d.Land.map((l) => ({ ...l, StateCode: code }));
        d.Values = { ...d.Values, StateCode: null };
        d.Location = { ...d.Location, StreetNumber: "", FullAddress: "ANTLER DR \r\nCASTLE HILLS, TX 78213" };
      }
    }, seed);
    assert.equal(r.read("property").property_type, "LandParcel", String(code));
    assert.equal(r.read("address_1").street_number, null, String(code));
    assert.equal(r.read("address_1").street_name, "ANTLER", String(code));
  }
});

test("a split-zip Seed (page lines joined with \", \") still gives BCAD's unit after the street the designator UNIT", () => {
  const seed = (dir) => fs.writeFileSync(path.join(dir, "address.json"), JSON.stringify({ unnormalized_address: "15370 INTERSTATE 35 S 2, VON ORMY, TX 78073" }));
  const r = runWith((input) => {
    for (const k of Object.keys(input)) if (k.startsWith("detail_")) {
      const d = input[k].response;
      d.Location = { ...d.Location, StreetNumber: "15370", StreetName: "INTERSTATE 35", StreetSuffix: "S", UnitNumber: "2", FullAddress: "15370 INTERSTATE 35 S 2\r\nVON ORMY, TX 78073" };
    }
  }, seed);
  const a = r.read("address_1");
  assert.equal(a.street_number, "15370");
  assert.equal(a.street_name, "INTERSTATE 35");
  assert.equal(a.unit_identifier, "2");
  assert.match(r.stderr, /address_unit_number_given_designator/);
});

test("a registered Seed with no address text: the site address is read from the page's own situs lines", () => {
  const seed = (dir) => fs.writeFileSync(path.join(dir, "address.json"), JSON.stringify({ unnormalized_address: null }));
  const r = runWith(null, seed);
  const a = r.read("address_1");
  assert.equal(a.street_number, "205");
  assert.equal(a.street_name, "ANTLER");
  assert.equal(a.city_name, "CASTLE HILLS");
  // only the street-less city line: no site address
  const r2 = runWith((input) => {
    for (const k of Object.keys(input)) if (k.startsWith("detail_")) input[k].response.Location = { ...input[k].response.Location, StreetNumber: null, StreetName: null, FullAddress: "\r\nCASTLE HILLS, TX 78213" };
  }, seed);
  assert.ok(!r2.files.includes("address_1.json"));
  assert.match(r2.stderr, /address_repair_reason_NO_ADDRESS_TEXT/);
});

test("a vacant C1/O1 lot is a LandParcel (VacantLand is deprecated), so option A keeps its numberless situs", () => {
  const seed = (dir) => fs.writeFileSync(path.join(dir, "address.json"), JSON.stringify({ unnormalized_address: "ANTLER DR CASTLE HILLS, TX 78213" }));
  for (const code of ["C1", "O1"]) {
    const r = runWith((input) => {
      for (const k of Object.keys(input)) if (k.startsWith("detail_")) {
        const d = input[k].response;
        d.Improvements = [];
        d.Land = d.Land.map((l) => ({ ...l, StateCode: code }));
        d.Location = { ...d.Location, StreetNumber: "", FullAddress: "ANTLER DR \r\nCASTLE HILLS, TX 78213" };
      }
    }, seed);
    assert.equal(r.read("property").property_type, "LandParcel", code);
    assert.equal(r.read("property").build_status, "VacantLand", code);
    assert.equal(r.read("address_1").street_number, null, code);
    assert.equal(r.read("address_1").street_name, "ANTLER", code);
    assert.match(r.stderr, /address_option_a_land_no_house_number/);
  }
  // improved C1: a Building, which needs a house number, so the numberless situs is not written
  const r = runWith((input) => {
    for (const k of Object.keys(input)) if (k.startsWith("detail_")) {
      const d = input[k].response;
      d.Improvements = d.Improvements.map((i) => ({ ...i, ImprvStateCode: { ...(i.ImprvStateCode || {}), Code: "C1" } }));
      d.Location = { ...d.Location, StreetNumber: "", FullAddress: "ANTLER DR \r\nCASTLE HILLS, TX 78213" };
    }
  }, seed);
  assert.equal(r.read("property").property_type, "Building");
  assert.ok(!r.files.includes("address_1.json"));
});

test("mailing address: a PO box keeps city, state and ZIP with no street parts, so the owner stays linked", () => {
  const r = runWith((input) => { for (const k of Object.keys(input)) if (k.startsWith("detail_")) Object.assign(input[k].response.Owner, { AddressLine2: "PO BOX 12" }); input.deeds.response = []; });
  assert.deepEqual(r.read("mailing_address"), { street_number: null, street_pre_directional_text: null, street_name: null,
    street_suffix_type: null, street_post_directional_text: null, unit_identifier: null, city_name: "CASTLE HILLS",
    state_code: "TX", postal_code: "78213", plus_four_postal_code: "3302", country_code: "US", route_number: null });
  assert.ok(r.files.some((f) => /^person_\d+\.json$/.test(f)));
  assert.ok(r.files.includes("relationship_person_has_mailing_address_1.json"));
  assert.match(r.stderr, /mailing_address_street_not_split_NO_HOUSE_NUMBER/);
  assert.doesNotMatch(r.stderr, /owner_not_written_no_mailing_address/);
});

test("mailing address: of a care-of line and a street line, the street line is the address", () => {
  const r = runWith((input) => { for (const k of Object.keys(input)) if (k.startsWith("detail_")) Object.assign(input[k].response.Owner, { AddressLine1: "C/O JANE DOE", AddressLine2: "205 ANTLER DR" }); input.deeds.response = []; });
  const m = r.read("mailing_address");
  assert.deepEqual([m.street_number, m.street_name, m.street_suffix_type, m.city_name], ["205", "ANTLER", "Dr", "CASTLE HILLS"]);
});

test("mailing address: a foreign owner address keeps only its city, and the owner stays linked", () => {
  const r = runWith((input) => { for (const k of Object.keys(input)) if (k.startsWith("detail_")) Object.assign(input[k].response.Owner, { AddressLine2: "12 RUE DE LA PAIX", AddressCity: "PARIS", AddressState: null, AddressZip: "75002", CountryCode: "FR" }); input.deeds.response = []; });
  const m = r.read("mailing_address");
  assert.deepEqual([m.street_name, m.city_name, m.state_code, m.postal_code, m.country_code], [null, "PARIS", null, null, null]);
  assert.ok(r.files.some((f) => /^person_\d+\.json$/.test(f)));
});

test("site address: BCAD's unit after the street with no designator (Location.UnitNumber) is the unit", () => {
  const line = "9342 SE LOOP 410 A9";
  const r = runWith((input) => { for (const k of Object.keys(input)) if (k.startsWith("detail_")) Object.assign(input[k].response.Location, { FullAddress: `${line} \r\nSAN ANTONIO, TX 78223`, UnitNumber: "A9" }); },
    (dir) => { const f = path.join(dir, "address.json"); const a = JSON.parse(fs.readFileSync(f, "utf8")); fs.writeFileSync(f, JSON.stringify({ ...a, unnormalized_address: `${line} SAN ANTONIO, TX 78223` })); });
  const a = r.read("address_1");
  assert.deepEqual([a.street_number, a.street_pre_directional_text, a.street_name, a.unit_identifier, a.city_name], ["9342", "SE", "LOOP 410", "A9", "SAN ANTONIO"]);
  assert.match(r.stderr, /address_unit_number_given_designator/);
});

test("property, lot and structure from the 2026 detail", () => {
  const { read, dir } = run();
  const p = read("property");
  noRequest(p);
  assert.deepEqual(p, {
    parcel_identifier: "348368",
    property_legal_description_text: "CB 5682E CHCB 100 OR BLK 1 LOT 17",
    property_type: "SingleFamily",
    property_usage_type: "Residential",
    build_status: "Improved",
    structure_form: "SingleFamilyDetached",
    property_structure_built_year: 1969,
    subdivision: null,
    zoning: "OCL",
  });
  const s = read("structure");
  assert.equal(s.finished_base_area, 1511);
  assert.equal(s.finished_upper_story_area, 822);
  assert.equal(s.number_of_buildings, 1);
  assert.equal(s.number_of_stories, 1.5);
  assert.equal(read("layout_1").livable_area_sq_ft, 2333);
  fs.rmSync(dir, { recursive: true, force: true });
});

test("yearly tax = sum of per-entity taxable x rate / 100 capped at the freeze ceiling", () => {
  const { read, files, dir } = run();
  assert.deepEqual(files.filter((f) => /^tax_\d{4}\.json$/.test(f)).sort(),
    ["tax_2021.json", "tax_2022.json", "tax_2023.json", "tax_2024.json", "tax_2025.json", "tax_2026.json"]);
  const t = read("tax_2026");
  assert.equal(t.yearly_tax_amount, 4430.19); // freezes on 06, 09, 11, 24, 55 (OV65)
  assert.equal(t.property_market_value_amount, 412710);
  assert.equal(t.property_taxable_value_amount, 280168); // BEXAR COUNTY entity
  assert.equal(t.school_taxable_value_amount, 199380);
  assert.equal(t.period_start_date, "2026-01-01");
  noRequest(t);
  const line = read("tax_exemption_2026_11");
  assert.deepEqual(strip(line), { tax_year: 2026, tax_rate: 0.285963, taxable_value_amount: 280168, exemption_value: 132542, exemption_type: null });
  fs.rmSync(dir, { recursive: true, force: true });
});

test("sales history from deed history without a price", () => {
  const { read, files, dir } = run();
  assert.equal(files.filter((f) => /^sales_history_\d+\.json$/.test(f)).length, 7);
  const latest = read("sales_history_7");
  assert.deepEqual(latest, { ownership_transfer_date: "2015-01-28" });
  assert.ok(!files.some((f) => f.startsWith("sales_history") && "purchase_price_amount" in read(f.slice(0, -5))));
  assert.deepEqual(strip(read("deed_7")), { deed_type: "Warranty Deed", book: "17066", page: "235", instrument_number: "20150015498" });
  for (const f of files.filter((f) => !f.startsWith("relationship"))) noRequest(read(f.slice(0, -5)));
  fs.rmSync(dir, { recursive: true, force: true });
});

test("owner names: joint owners, continuation line, FIRST M LAST, companies, confidential", () => {
  const people = (r) => r.files.filter((f) => /^person_\d+\.json$/.test(f)).map((f) => r.read(f.slice(0, -5)))
    .map((p) => [p.first_name, p.middle_name, p.last_name, p.suffix_name].join("|")).sort();
  const withOwner = (owner, grantees) => (input) => {
    for (const k of Object.keys(input)) if (k.startsWith("detail_")) Object.assign(input[k].response.Owner, owner);
    input.deeds.response = grantees.map((g, i) => ({ ...input.deeds.response[0], seq_num: i, grantee: g }));
  };
  let r = run(withOwner({ FullName: "MANSELL STANLEY W &", AddressLine1: "DORVAN-MANSELL PAULINE" },
    ["ROBERT D ROWANSON JR", "VALDO, ALBERTO A & OPAL S"]));
  assert.deepEqual(people(r), ["Alberto|A|Valdo|", "Opal|S|Valdo|", "Pauline||Dorvan-Mansell|", "Robert|D|Rowanson|Jr.", "Stanley|W|Mansell|"]);
  assert.equal(r.read("mailing_address").street_name, "ANTLER"); // the continuation line is a name, not a street line
  r = run(withOwner({ FullName: "CITY OF SAN ANTONIO" }, ["BHOOMI INVESTMENTS LLC"]));
  assert.deepEqual(people(r), []);
  assert.ok(r.files.includes("company_1.json") && r.files.includes("company_2.json"));
  // an owner with no mailing address has no County-group edge: not written (validate rejects unused files)
  r = run(withOwner({ FullName: "DOE JUNE", AddressLine1: null, AddressLine2: null, AddressLine3: null, AddressCity: null }, []));
  assert.ok(!r.files.includes("mailing_address.json"));
  assert.deepEqual(people(r), []);
  r = run(withOwner({ FullName: "DOE JUNE", ConfidentialFlag: "T" }, []));
  assert.ok(!r.files.includes("mailing_address.json"));
  assert.deepEqual(people(r), []);
});

// Conversion-run change: the 17 name strings (raw BCAD text) whose middle_name failed the lexicon
// pattern ^[A-Z][a-zA-Z\s\-',.]*$ in the full run (2026-11-26). Each must give valid names and
// keep the person.
const RAW_17 = {
  "106337": "MOUNT OLIVE (NON-DEN) TEMPLE",
  "110102": "GILL SAVINGS (S CURT FENDSA",
  "110894": "OLANO MAE JUNE (NEE GALVANEZ)",
  "113459": "MOTTA, MAE / RONALD G (SON)",
  "113635": "BRAVO EDNA NADINE & BRAVO ELODIE ANDREA (MINOR)",
  "115228": "GARZOLA, EDMUND (EDDY)",
  "115423": "STARR, R A (RUBY)",
  "117096": "GODINEZ ABEL J (MINOR)",
  "118941": "PENA, ESTRELLA (HOPE) O",
  "119869": "TALAVERA MAE H (DECD)",
  "122896": "LOREDO, SANTIAGO (LOREDO)",
  "123936": "LOREDO, SANTIAGO (LOREDO)",
  "124082": "KAO, HOM \u0002 RAM",
  "124120": "GAMEZ FELICIA & GAMEZ NOELLE IRIS (MINOR)",
  "125540": "GALVANEZ JOSE (GALVANEZ)",
  "132781": "JASSO FERN SIERRA (MINOR)",
  "135265": "PERALTO, JASPER C (DECD) &",
};
const EXPECTED_17 = require("./name-cleanup-cases.json");

test("name cleanup: parenthetical notes, unclosed '(', control characters (the 17 full-run cases)", () => {
  const MIDDLE_RE = /^[A-Z][a-zA-Z\s\-',.]*$/;
  const NAME_RE = /^[A-Z][a-z]*([ \-',.][A-Za-z][a-z]*)*$/;
  for (const [id, raw] of Object.entries(RAW_17)) {
    const r = run((input) => {
      for (const k of Object.keys(input)) if (k.startsWith("detail_")) Object.assign(input[k].response.Owner, { FullName: raw });
      input.deeds.response = [{ ...input.deeds.response[0], seq_num: 0, grantee: raw }];
    });
    const people = r.files.filter((f) => /^person_\d+\.json$/.test(f)).map((f) => r.read(f.slice(0, -5)));
    const companies = r.files.filter((f) => /^company_\d+\.json$/.test(f)).map((f) => r.read(f.slice(0, -5)).name);
    assert.ok(people.length >= 1, `${id}: person kept`);
    for (const p of people) {
      assert.ok(NAME_RE.test(p.first_name) && NAME_RE.test(p.last_name), `${id}: ${p.first_name} ${p.last_name}`);
      assert.ok(p.middle_name === null || MIDDLE_RE.test(p.middle_name), `${id}: middle ${JSON.stringify(p.middle_name)}`);
    }
    const got = people.map((p) => [p.first_name, p.middle_name, p.last_name, p.suffix_name].join("|")).sort();
    assert.deepEqual({ people: got, companies }, EXPECTED_17[id], id);
    fs.rmSync(r.dir, { recursive: true, force: true });
  }
});

// Conversion-run change: entity words added to COMPANY (2026-11-26). 102933 must be a company,
// not a person "Jv Vista Verde Plaza"; 123409 is a person once its note is removed.
test("company words: JV and other entity abbreviations make a company; names with notes stay people", () => {
  const parties = (raw) => {
    const r = run((input) => {
      for (const k of Object.keys(input)) if (k.startsWith("detail_")) Object.assign(input[k].response.Owner, { FullName: raw });
      input.deeds.response = [{ ...input.deeds.response[0], seq_num: 0, grantee: raw }];
    });
    const out = {
      people: r.files.filter((f) => /^person_\d+\.json$/.test(f)).map((f) => r.read(f.slice(0, -5)))
        .map((p) => [p.first_name, p.middle_name, p.last_name, p.suffix_name].join("|")).sort(),
      companies: r.files.filter((f) => /^company_\d+\.json$/.test(f)).map((f) => r.read(f.slice(0, -5)).name).sort(),
    };
    fs.rmSync(r.dir, { recursive: true, force: true });
    return out;
  };
  assert.deepEqual(parties("VISTA VERDE PLAZA,JV(LENNY G"), { people: [], companies: ["VISTA VERDE PLAZA,JV(LENNY G"] });
  assert.deepEqual(parties("CANTU, (HINOJOSA) YVONNE"), { people: ["Yvonne||Cantu|"], companies: [] });
  for (const raw of ["K & N JV", "ESTES & GANDHI PC", "TIOA MASTERS LIMITED PTSHP", "COUNTRY OAKS MHC LLLP",
    "HOLD OR FLIP LLLC", "HOME SAVINGS OF AMERICA FSB", "WOODLAWN TRST", "HOLTZ JOLENE M TRSTE", "WILDWOOD MGMT",
    "ASSOCIATES FINANCIAL SVCS", "GUADALUPE CULTURAL ARTS CTR", "SAN ANTONIO INTL HOTELS", "CAMINO DEL REY BAPTIST CHRCH"]) {
    const p = parties(raw);
    assert.deepEqual(p, { people: [], companies: [raw] }, raw);
  }
  // Not company words: initials "LC", given name "PA", surname "NA" stay people.
  assert.deepEqual(parties("GRAHAM LC MARCEL III").companies, []);
  assert.deepEqual(parties("FUENTES, JOSE JR & PA").companies, []);
});

// Registered-Seeds re-prepare: the published boundary rides in the page under registered_geometry and is written as
// published (same CID as Atlas), linked from the Seed parcel. Without it no geometry is written.
test("published geometry under registered_geometry is written verbatim and linked from the parcel", () => {
  const { createHash } = require("node:crypto");
  const canonical = (v) => (v === null || typeof v !== "object" ? JSON.stringify(v)
    : Array.isArray(v) ? `[${v.map(canonical).join(",")}]`
      : `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canonical(v[k])}`).join(",")}}`);
  const cid = (v) => {
    const bytes = Buffer.concat([Buffer.from([0x01, 0xa9, 0x02, 0x12, 0x20]), createHash("sha256").update(canonical(v)).digest()]);
    let out = "b", bits = 0, value = 0;
    for (const b of bytes) { value = (value << 8) | b; bits += 8; while (bits >= 5) { out += "abcdefghijklmnopqrstuvwxyz234567"[(value >>> (bits - 5)) & 31]; bits -= 5; } }
    return bits ? out + "abcdefghijklmnopqrstuvwxyz234567"[(value << (5 - bits)) & 31] : out;
  };
  const published = JSON.parse(fs.readFileSync(path.join(FIXTURE, "published-geometry.jsonl"), "utf8").split("\n")[0]);
  const r = run((input) => { input.registered_geometry = { source: { atlas_file: "counties/TX/bexar.json" }, geometry: [published.geometry] }; });
  // as published but for request_identifier and source_http_request (lexicon #225), so its CID is a new one
  assert.equal(cid(published.geometry), published.geometry_cid);
  assert.deepEqual(r.read("geometry_1"), strip(published.geometry));
  assert.notDeepEqual(r.read("geometry_1"), published.geometry);
  assert.deepEqual(r.read("relationship_parcel_has_geometry_1"), { from: { "/": "./parcel.json" }, to: { "/": "./geometry_1.json" } });
  assert.ok(!r.files.includes("geometry_2.json"));
  fs.rmSync(r.dir, { recursive: true, force: true });
  const plain = run();
  assert.ok(!plain.files.some((f) => f.startsWith("geometry") || f.includes("has_geometry")));
  fs.rmSync(plain.dir, { recursive: true, force: true });
});

test("an undivided-interest account (a taxing unit once per owner) gets one exemption line per owner", () => {
  const { read, files, dir } = run((input) => {
    const rows = input.detail_2026.response.TaxingJurisdictions.Details;
    const county = rows.find((t) => t.entity_cd.trim() === "11");
    rows.push({ ...county, owner_id: 999, taxable_val: 1000 });
  });
  assert.ok(!files.includes("tax_exemption_2026_11.json"));
  assert.equal(read("tax_exemption_2026_11_owner_381530").taxable_value_amount, 280168);
  assert.equal(read("tax_exemption_2026_11_owner_999").taxable_value_amount, 1000);
  assert.ok(files.includes("tax_exemption_2026_55.json")); // units listed once keep their name
  fs.rmSync(dir, { recursive: true, force: true });
});

test("a GIS-layer Seed (request_identifier BCAD<account>-OID<n>) checks the page against the account", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bexar-bcad-"));
  fs.copyFileSync(path.join(FIXTURE, "input.json"), path.join(dir, "input.json"));
  fs.copyFileSync(path.join(FIXTURE, "address.json"), path.join(dir, "address.json"));
  const parcel = JSON.parse(fs.readFileSync(path.join(FIXTURE, "parcel.json"), "utf8"));
  fs.writeFileSync(path.join(dir, "parcel.json"), JSON.stringify({ ...parcel, request_identifier: `BCAD${parcel.parcel_identifier}-OID1` }));
  const r = spawnSync(process.execPath, [SCRIPT], { cwd: dir, encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  const property = JSON.parse(fs.readFileSync(path.join(dir, "data", "property.json"), "utf8"));
  assert.equal(property.parcel_identifier, parcel.parcel_identifier);
  fs.rmSync(dir, { recursive: true, force: true });
});

// Mapped work: the glued handler offers elephant-cli's map as require("elephant-map") (package --record-work). Here a
// stand-in module (found through NODE_PATH) records each call; without it the script writes the same files.
test("mapped work: each written field maps to the page paths it was read from; output unchanged", () => {
  const mods = fs.mkdtempSync(path.join(os.tmpdir(), "bexar-map-"));
  const log = path.join(mods, "calls.jsonl");
  fs.mkdirSync(path.join(mods, "elephant-map"));
  fs.writeFileSync(path.join(mods, "elephant-map", "index.js"),
    `const fs = require("fs"); module.exports = (keys, target) => { fs.appendFileSync(${JSON.stringify(log)}, JSON.stringify({ keys, ...target }) + "\\n"); };`);
  const plain = run();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bexar-bcad-"));
  for (const f of ["input.json", "parcel.json", "address.json"]) fs.copyFileSync(path.join(FIXTURE, f), path.join(dir, f));
  const r = spawnSync(process.execPath, [SCRIPT], { cwd: dir, encoding: "utf8", env: { ...process.env, NODE_PATH: mods } });
  assert.equal(r.status, 0, r.stderr);
  const files = fs.readdirSync(path.join(dir, "data")).sort();
  assert.deepEqual(files, plain.files.slice().sort());
  for (const f of files) assert.equal(fs.readFileSync(path.join(dir, "data", f), "utf8"), fs.readFileSync(path.join(plain.dir, "data", f), "utf8"), f);
  const input = JSON.parse(fs.readFileSync(path.join(FIXTURE, "input.json"), "utf8"));
  const at = (keys) => keys.reduce((v, k) => (v == null ? undefined : v[k]), input);
  const calls = fs.readFileSync(log, "utf8").trim().split("\n").map((l) => JSON.parse(l));
  assert.ok(calls.length > 50);
  for (const c of calls) {
    const out = JSON.parse(fs.readFileSync(path.join(dir, "data", `${c.entity}.json`), "utf8"));
    assert.ok(out[c.field] != null, `${c.entity}.${c.field} has a value`);
    assert.notEqual(at(c.keys), undefined, `${c.keys.join(".")} is on the page`);
    assert.ok(!["parcel", "address", "location"].includes(c.entity) && !c.entity.startsWith("geometry"), c.entity);
  }
  const from = (e, f) => calls.filter((c) => c.entity === e && c.field === f).map((c) => c.keys.slice(2).join("."));
  assert.deepEqual(from("property", "zoning"), ["ZoningCode"]);
  assert.deepEqual(from("property", "parcel_identifier"), []); // the Seed's
  assert.deepEqual(from("tax_2026", "property_market_value_amount"), ["Values.Market"]);
  assert.deepEqual(from("tax_2026", "tax_year"), []);
  assert.ok(calls.filter((c) => c.entity.startsWith("tax_exemption_")).every((c) => c.class === "tax_exemption"));
  assert.ok(calls.filter((c) => c.entity === "mailing_address").every((c) => c.class === "normalized_address"));
  assert.ok(calls.filter((c) => c.entity === "address_1").every((c) => c.class === "normalized_address"));
  assert.deepEqual(from("mailing_address", "street_name"), ["Owner.AddressLine2"]);
  // the fixture's Seed text is the page's two situs lines joined with ", " (as Transform's bulk split writes it): read from the page
  assert.deepEqual(from("address_1", "street_name"), ["Location.FullAddress"]);
  for (const d of [dir, plain.dir, mods]) fs.rmSync(d, { recursive: true, force: true });
});
