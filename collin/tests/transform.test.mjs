// Unit tests for the Collin transform over the captured fixtures. Run: node --test tests/
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readFixture } from "../adapter/source.mjs";
import { transformRow, situsAddress, mailingAddress, EXEMPTION_TYPE, SCHEMA, SOURCE_URL } from "../adapter/transform.mjs";
import { loadContext } from "../adapter/context.mjs";
import { parseGeometry } from "../adapter/geometry.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const FIX = path.join(ROOT, "fixtures");
const receipts = JSON.parse(fs.readFileSync(path.join(FIX, "roll", "receipts.json"), "utf8"));
const rows = receipts.map((r) => readFixture(path.join(FIX, "roll"), r.propid));
const run = (row) => transformRow(row, loadContext(FIX, row.propid));
const results = rows.map((row) => ({ row, out: run(row) }));
const ok = results.filter((r) => r.out.status === "ok");
const isLink = (v) => v && typeof v["/"] === "string" && v["/"].startsWith("./");

test("fixture set is the bounded 400-account sample with matching receipts", () => {
  assert.equal(receipts.length, 400);
  assert.equal(new Set(receipts.map((r) => r.propid)).size, 400);
  for (const r of receipts) assert.equal(r.status, 200);
});

test("personal and mineral accounts are skipped with a reason, never forced into property", () => {
  for (const { row, out } of results) {
    if (row.proptype === "Personal") assert.deepEqual([out.status, out.reason], ["skipped", "business_personal_property_not_a_parcel"]);
    else if (row.proptype === "Mineral") assert.deepEqual([out.status, out.reason], ["skipped", "mineral_interest_not_a_parcel"]);
    else assert.equal(out.status, "ok");
  }
  assert.equal(ok.length, 345);
});

test("transform is deterministic", () => {
  for (const { row, out } of ok.slice(0, 50)) assert.deepEqual(run(row).files, out.files);
});

test("propid is the parcel key and every record carries a source request and request id", () => {
  for (const { row, out } of ok) {
    const id = String(row.propid);
    assert.equal(out.files["property.json"].parcel_identifier, id);
    assert.equal(out.files["parcel.json"].parcel_identifier, id);
    for (const [name, rec] of Object.entries(out.files)) {
      if (name.startsWith("relationship_") || name.startsWith("bafk")) continue;
      assert.ok(rec.source_http_request?.method === "GET", `${id}/${name} method`);
      assert.ok(!rec.source_http_request.url.includes("?"), `${id}/${name} url carries no query`);
      assert.ok(String(rec.request_identifier).startsWith(id), `${id}/${name} request_identifier`);
    }
    assert.equal(out.files["property.json"].source_http_request.url, SOURCE_URL);
    assert.deepEqual(out.files["property.json"].source_http_request.multiValueQueryString, { propid: [id] });
  }
});

test("both group roots exist and every link resolves to a file in the directory", () => {
  for (const { out } of ok) {
    const seed = out.files[`${SCHEMA.Seed}.json`], county = out.files[`${SCHEMA.County}.json`];
    assert.equal(seed.label, "Seed");
    assert.equal(county.label, "County");
    const links = [];
    for (const v of [...Object.values(seed.relationships), ...Object.values(county.relationships)]) links.push(...(Array.isArray(v) ? v : [v]));
    for (const l of links) {
      assert.ok(isLink(l));
      const relFile = out.files[l["/"].slice(2)];
      assert.ok(relFile, `missing ${l["/"]}`);
      assert.deepEqual(Object.keys(relFile).sort(), ["from", "to"]);
      assert.ok(out.files[relFile.from["/"].slice(2)] && out.files[relFile.to["/"].slice(2)]);
    }
  }
});

test("no sale price is ever written (Texas non-disclosure)", () => {
  for (const { out } of ok) if (out.files["sales_history_1.json"]) assert.equal(out.files["sales_history_1.json"].purchase_price_amount, undefined);
});

test("deed types come only from the explicit code map", () => {
  const allowed = new Set(["WD", "WDNL", "SWD", "SWDNL", "QCD", "CORRD", "GD", "TODD", "STD", "TD", "ROW", "ALD"]);
  for (const { row, out } of ok) {
    const deed = out.files["deed_1.json"];
    if (!deed) continue;
    const code = String(row.deedtypecd ?? "").toUpperCase();
    if (allowed.has(code)) assert.ok(deed.deed_type);
    else assert.equal(deed.deed_type, undefined, `deed code ${code} must stay unmapped`);
  }
});

test("owner names are never split by guess: joint or complex names produce no person or company", () => {
  for (const { row, out } of ok) {
    const name = String(row.ownername ?? "");
    if (out.ownerKind === "joint_or_complex_name" || out.ownerKind === "unparsed_person_name") {
      assert.equal(out.files["person_1.json"], undefined);
      assert.equal(out.files["company_1.json"], undefined);
      assert.equal(out.files["address_mailing_1.json"], undefined);
    }
    if (out.files["person_1.json"]) {
      assert.ok(!/[&/,%]/.test(name) && !row.ownernameaddtl);
      const p = out.files["person_1.json"];
      assert.equal(name.split(" ")[0].toUpperCase(), p.last_name.toUpperCase());
      assert.equal(name.split(" ")[1].toUpperCase(), p.first_name.toUpperCase());
    }
  }
});

test("mailing address is attached only to a mapped owner", () => {
  for (const { out } of ok) {
    const r = out.files[`${SCHEMA.County}.json`].relationships;
    if (r.person_has_mailing_address) assert.ok(out.files["person_1.json"]);
    if (r.company_has_mailing_address) assert.ok(out.files["company_1.json"]);
  }
  const base = { source_http_request: { method: "GET", url: SOURCE_URL }, request_identifier: "1" };
  assert.equal(mailingAddress({ owneraddrline1: null, owneraddrline2: null }, base), null);
  const foreign = mailingAddress({ owneraddrline1: "1 MAIN", owneraddrcity: "TORONTO", owneraddrstate: "ON", owneraddrzip: "M5V 1A1", owneraddrcountry: "CANADA" }, base);
  assert.equal(foreign.country_code, null);
  assert.equal(foreign.postal_code, null);
});

test("structured situs only when every part maps; otherwise the unnormalized address is kept", () => {
  const base = { source_http_request: { method: "GET", url: SOURCE_URL }, request_identifier: "1" };
  const good = situsAddress({ situsbldgnum: "100", situsstreetname: "MAIN", situsstreetsuffix: "ST", situsstreetprefix: "N", situscity: "PLANO", situszip: "75074", situsconcat: "100 N MAIN ST PLANO, TX 75074" }, base);
  assert.equal(good.structured, true);
  assert.equal(good.record.street_suffix_type, "St");
  assert.equal(good.record.unnormalized_address, undefined);
  const badSfx = situsAddress({ situsbldgnum: "1", situsstreetname: "OAK", situsstreetsuffix: "DRIVEWAY", situscity: "PLANO", situszip: "75074", situsconcat: "1 OAK DRIVEWAY" }, base);
  assert.deepEqual([badSfx.structured, badSfx.reason, badSfx.record.unnormalized_address], [false, "unmapped_suffix", "1 OAK DRIVEWAY"]);
  const dirName = situsAddress({ situsbldgnum: "1", situsstreetname: "E FORK", situscity: "PLANO", situszip: "75074", situsconcat: "1 E FORK" }, base);
  assert.equal(dirName.reason, "direction_inside_street_name");
  for (const { out } of ok) {
    const a = out.files["address.json"];
    assert.ok(("street_name" in a) !== ("unnormalized_address" in a), "exactly one address branch");
  }
});

test("geometry joins by propid; parcels without a GIS feature are kept without geometry", () => {
  let withGeom = 0, without = 0;
  for (const { out } of ok) {
    const rel = out.files[`${SCHEMA.County}.json`].relationships.parcel_has_geometry;
    if (rel) {
      withGeom++;
      for (const l of rel) {
        const g = out.files[out.files[l["/"].slice(2)].to["/"].slice(2)];
        assert.ok(g.polygon.length >= 3);
        for (const p of g.polygon) assert.ok(p.latitude > 32.9 && p.latitude < 33.5 && p.longitude > -97.0 && p.longitude < -96.2, "inside Collin County bbox");
      }
    } else without++;
    assert.ok(out.files["parcel.json"]);
  }
  assert.ok(withGeom > 0 && without > 0);
  assert.deepEqual(parseGeometry(JSON.stringify({ features: [] }), "1"), { rings: [], holes: 0, features: 0 });
});

test("exemptions link only to jurisdictions that offer them, with lexicon-enum types only", () => {
  const allowed = new Set(Object.values(EXEMPTION_TYPE));
  for (const { row, out } of ok) {
    const held = new Set(String(row.exemptcodes ?? "").split(/[,\s]+/).filter(Boolean));
    for (const [name, rec] of Object.entries(out.files)) {
      if (!name.startsWith("tax_exemption_")) continue;
      const [, , code, ex] = name.replace(".json", "").split("_");
      assert.ok(held.has(ex), `${name} not held by the property`);
      assert.ok(allowed.has(rec.exemption_type));
      assert.equal(rec.exemption_value, undefined, "no exemption amount is invented");
      assert.ok(out.files[`tax_jurisdiction_${code}.json`]);
    }
  }
});
