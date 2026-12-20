// Offline tests for the Sacramento capture plug-in and Transform v2 handler.
// Run: npm run test:sacramento   (node --test; no network, no installs)
//
// Fixtures: fixtures/sacramento-replay/<apn>/{public,values,building}.json are byte-preserved
// Assessor Parcel Viewer API responses captured 2026-11-30 (no owner fields: the API returns
// Owner null). The lexicon pre-check needs the live schemas and is run separately
// (tools/run-samples.mjs); these tests pin behaviour, not lexicon validity.

import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { API_BASE, createPacer, fetchParcel, isWafRejection, SourceRefusedError } from "../capture/assessor-api.mjs";
import { buildCaptureFiles } from "../capture/capture-files.mjs";
import { deedTypeFor, propertyClassFor, usageTypeFor } from "../transform/handler.js";
import { runTransformV2 } from "../tools/v2-harness.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const FIXTURES = path.resolve(here, "../fixtures");
const HANDLER = path.resolve(here, "../transform/handler.js");
const fixture = (apn, file) => readFileSync(path.join(FIXTURES, apn, file), "utf8");

/** fetch stub serving fixture bodies by URL. */
function fixtureFetch(apn, overrides = {}) {
  const bodies = {
    [`${API_BASE}/parcels/public/${apn}`]: fixture(apn, "public.json"),
    [`${API_BASE}/parcels/${apn}/assessmentvaluescurrentyear`]: fixture(apn, "values.json"),
    [`${API_BASE}/parcels/${apn}/buildingcharacteristics`]: fixture(apn, "building.json"),
    ...overrides,
  };
  const calls = [];
  const impl = async (url) => {
    calls.push(url);
    const body = bodies[url];
    if (body === undefined) throw new Error(`unexpected url ${url}`);
    const status = typeof body === "object" ? body.status : 200;
    const text = typeof body === "object" ? body.text : body;
    return { status, text: async () => text };
  };
  return { impl, calls };
}

// Minimal County group schema: cardinality of the relationship keys the handler uses
// (taken from the live County schema bafkreidtbnd4ldygaykwsaoles4u2nxqv6l7rhis7mox5uywvrrpzsjety).
const ARRAY = { type: ["array", "null"] };
const ONE = { type: ["string", "null"] };
const COUNTY = {
  properties: {
    relationships: {
      properties: {
        property_has_address: ONE, property_has_lot: ONE, property_has_structure: ONE,
        property_has_parcel: ARRAY, parcel_has_geometry: ARRAY, property_has_tax: ARRAY,
        property_has_sales_history: ARRAY, sales_history_has_deed: ARRAY,
        property_has_layout: ARRAY, layout_has_layout: ARRAY,
      },
    },
  },
};

async function transformFixture(apn) {
  const { impl } = fixtureFetch(apn);
  const result = await fetchParcel(apn, { fetchImpl: impl });
  assert.equal(result.status, "captured");
  const dir = mkdtempSync(path.join(tmpdir(), "sac-v2-"));
  for (const [name, content] of Object.entries(buildCaptureFiles({ apn, capture: result.capture, capturedAt: "test" }))) {
    mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    writeFileSync(path.join(dir, name), content);
  }
  return runTransformV2(dir, HANDLER, COUNTY, { groupCid: "county-root" });
}

test("capture: serial requests, raw bodies preserved byte for byte", async () => {
  const apn = "02301350030000";
  const { impl, calls } = fixtureFetch(apn);
  const result = await fetchParcel(apn, { fetchImpl: impl });
  assert.equal(result.status, "captured");
  assert.deepEqual(calls.map((u) => u.replace(API_BASE, "")), [
    `/parcels/public/${apn}`, `/parcels/${apn}/assessmentvaluescurrentyear`, `/parcels/${apn}/buildingcharacteristics`,
  ]);
  assert.equal(result.capture.Parcel.raw, fixture(apn, "public.json"));
  assert.deepEqual(Object.keys(result.capture.Parcel.source_http_request).sort(), ["method", "url"]);
});

test("capture: WAF rejection page (HTTP 200) is a retryable refusal, never data", async () => {
  const apn = "02301350030000";
  const waf = readFileSync(path.join(FIXTURES, "waf-rejection.html"), "utf8");
  assert.ok(isWafRejection(waf));
  const { impl } = fixtureFetch(apn, { [`${API_BASE}/parcels/${apn}/buildingcharacteristics`]: waf });
  await assert.rejects(fetchParcel(apn, { fetchImpl: impl }), (e) => e instanceof SourceRefusedError && e.retryable);
});

test("capture: 5xx/429 retry, 404 dead, null parcel dead, not-on-roll dead", async () => {
  const apn = "02301350030000";
  const pub = `${API_BASE}/parcels/public/${apn}`;
  await assert.rejects(fetchParcel(apn, { fetchImpl: fixtureFetch(apn, { [pub]: { status: 503, text: "" } }).impl }), SourceRefusedError);
  await assert.rejects(fetchParcel(apn, { fetchImpl: fixtureFetch(apn, { [pub]: { status: 429, text: "" } }).impl }), SourceRefusedError);
  assert.equal((await fetchParcel(apn, { fetchImpl: fixtureFetch(apn, { [pub]: { status: 404, text: "" } }).impl })).status, "dead");
  assert.match((await fetchParcel(apn, { fetchImpl: fixtureFetch(apn, { [pub]: "null" }).impl })).reason, /^not-on-assessor-api/);
  const pending = "13233101030000";
  const r = await fetchParcel(pending, { fetchImpl: fixtureFetch(pending).impl });
  assert.equal(r.status, "dead");
  assert.match(r.reason, /^not-on-current-roll/);
});

test("capture: echoed APN mismatch is refused; malformed APN fails loud", async () => {
  const apn = "02301350030000";
  const other = fixture("06908200010001", "public.json");
  await assert.rejects(fetchParcel(apn, { fetchImpl: fixtureFetch(apn, { [`${API_BASE}/parcels/public/${apn}`]: other }).impl }), SourceRefusedError);
  await assert.rejects(fetchParcel("2301350030000", { fetchImpl: async () => assert.fail("no request") }), /14 digits/);
});

test("capture: pacer spaces requests process-wide", async () => {
  const pace = createPacer(40);
  const start = Date.now();
  await Promise.all([pace(), pace(), pace()]);
  assert.ok(Date.now() - start >= 75);
});

test("transform: single-family parcel", async () => {
  const { files, warnings } = await transformFixture("02301350030000");
  const p = files["property.json"];
  assert.equal(p.parcel_identifier, "023-0135-003-0000");
  assert.equal(p.request_identifier, "02301350030000");
  assert.equal(p.property_type, "SingleFamily");
  assert.equal(p.property_usage_type, "Residential");
  assert.equal(p.livable_floor_area, "1039");
  assert.equal(p.property_effective_built_year, 1950);
  assert.equal(files["address.json"].unnormalized_address, "5120 61ST ST, SACRAMENTO, CA 95820");
  assert.equal(files["address.json"].county_name, "Sacramento");
  const tax = files["tax_2026.json"];
  assert.deepEqual([tax.property_land_amount, tax.property_building_amount, tax.property_taxable_value_amount], [52532, 72233, 124765]);
  assert.match(tax.source_http_request.url, /assessmentvaluescurrentyear$/);
  assert.equal(files["deed_1.json"].deed_type, "Grant Deed");
  assert.equal(files["sales_history_1.json"].ownership_transfer_date, "2009-07-28");
  const rooms = Object.keys(files).filter((f) => /^layout_building_1_room_\d+\.json$/.test(f)).map((f) => files[f].space_type);
  assert.deepEqual(rooms.sort(), ["Bedroom", "Bedroom", "Bedroom", "Full Bathroom"]);
  assert.equal(files["geometry_1.json"].polygon.length, 5);
  assert.deepEqual(warnings, []);
  for (const [name, obj] of Object.entries(files)) {
    if (name.startsWith("relationship_") || name === "county-root.json") assert.deepEqual(Object.keys(obj).sort(), name === "county-root.json" ? ["label", "relationships"] : ["from", "to"]);
    else assert.deepEqual(Object.keys(obj.source_http_request).sort(), ["method", "url"], `${name} carries only method+url`);
  }
  assert.ok(!Object.values(files).some((o) => JSON.stringify(o).includes("Owner")), "no owner data leaks");
});

test("transform: condo with exemption, half bath, two stories", async () => {
  const { files } = await transformFixture("06908200010001");
  const p = files["property.json"];
  assert.equal(p.property_type, "Condominium");
  assert.equal(p.ownership_estate_type, "Condominium");
  const tax = files["tax_2026.json"];
  assert.equal(tax.property_exemption_amount, 7000);
  assert.equal(tax.property_taxable_value_amount, 403534);
  assert.equal(tax.property_assessed_value_amount, 410534);
  assert.equal(files["structure.json"].number_of_stories, 2);
  const rooms = Object.keys(files).filter((f) => /_room_/.test(f) && !f.startsWith("relationship")).map((f) => files[f].space_type);
  assert.ok(rooms.includes("Half Bathroom / Powder Room"));
});

test("transform: commercial building and mobile home", async () => {
  const office = await transformFixture("07700500670000");
  assert.equal(office.files["property.json"].property_type, "Building");
  assert.equal(office.files["property.json"].property_usage_type, "OfficeBuilding");
  assert.equal(office.files["layout_building_1.json"].total_area_sq_ft, 14788);
  const mh = await transformFixture("80200060920000");
  assert.equal(mh.files["property.json"].property_type, "MobileHome");
  assert.ok(!mh.files["sales_history_1.json"], "HCD mobilehome record is not a deed transfer");
  assert.match(mh.warnings.join("\n"), /MHOM is not a deed/);
});

test("mappings: usage, class, deed codes", () => {
  assert.equal(usageTypeFor("A1A00A"), "Residential");
  assert.equal(usageTypeFor("BCE00A"), "Restaurant");
  assert.equal(usageTypeFor("GCA000"), "Warehouse");
  assert.equal(usageTypeFor("IGA000"), "Industrial");
  assert.equal(usageTypeFor("MSMALA"), null); // too small/odd-shaped: deliberately unmapped
  assert.equal(propertyClassFor("AE012A", "LND", true).property_type, "MultiFamilyMoreThan10");
  assert.equal(propertyClassFor("IAEDFA", "LND", false).property_type, "VacantLand");
  assert.equal(propertyClassFor("CAX00A", "SUB", true).property_type, "Unit");
  assert.deepEqual(deedTypeFor("QC"), { isDeed: true, deedType: "Quitclaim Deed" });
  assert.deepEqual(deedTypeFor("DE"), { isDeed: true, deedType: null });
  assert.deepEqual(deedTypeFor("DETH"), { isDeed: false, deedType: null });
});
