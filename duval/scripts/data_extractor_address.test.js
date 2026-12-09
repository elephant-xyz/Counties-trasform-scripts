"use strict";

const assert = require("node:assert/strict");
const { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { test } = require("node:test");

const SCRIPT_PATH = path.join(__dirname, "data_extractor.js");

/** Runs data_extractor.js on one page; returns a reader for data/<name>.json (null when not written). */
function extract({ fullAddress, propertyUse = "0000 Vacant" }) {
  const tempDirectory = mkdtempSync(path.join(os.tmpdir(), "duval-address-"));
  try {
    writeFileSync(
      path.join(tempDirectory, "input.html"),
      `<html><body>
        <span id="ctl00_cphBody_lblRealEstateNumber">0000010005R</span>
        <span id="ctl00_cphBody_lblPropertyUse">${propertyUse}</span>
      </body></html>`,
      "utf8",
    );
    writeFileSync(
      path.join(tempDirectory, "unnormalized_address.json"),
      JSON.stringify({
        full_address: fullAddress,
        county_jurisdiction: "Duval",
        request_identifier: "0000010005R",
      }),
      "utf8",
    );
    writeFileSync(
      path.join(tempDirectory, "property_seed.json"),
      JSON.stringify({
        parcel_id: "0000010005",
        request_identifier: "0000010005R",
        source_http_request: {
          method: "GET",
          url: "https://paopropertysearch.coj.net/Basic/Detail.aspx?RE=0000010005R",
        },
      }),
      "utf8",
    );
    const result = spawnSync(process.execPath, [SCRIPT_PATH], { cwd: tempDirectory, encoding: "utf8" });
    assert.equal(result.status, 0, result.stderr || result.stdout);
    const files = {};
    for (const name of ["address", "address_1", "relationship_property_address_1"]) {
      const file = path.join(tempDirectory, "data", `${name}.json`);
      files[name] = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : null;
    }
    return files;
  } finally {
    rmSync(tempDirectory, { recursive: true, force: true });
  }
}

test("a parseable site address becomes a structured address_1 linked from property", () => {
  const out = extract({ fullAddress: "9712 S WATERSHED DR, JACKSONVILLE, FL 32220" });

  // address.json keeps its provenance so the unnormalized oneOf branch can match.
  assert.equal(out.address.unnormalized_address, "9712 S WATERSHED DR, JACKSONVILLE, FL 32220");
  assert.equal(out.address.request_identifier, "0000010005R");
  assert.equal(out.address.source_http_request.url, "https://paopropertysearch.coj.net/Basic/Detail.aspx");
  assert.deepEqual(out.address.source_http_request.multiValueQueryString, { RE: ["0000010005R"] });
  assert.equal(out.address.county_name, "Duval");

  const a = out.address_1;
  assert.equal(a.unnormalized_address, undefined);
  assert.equal(a.street_number, "9712");
  assert.equal(a.street_pre_directional_text, "S");
  assert.equal(a.street_name, "WATERSHED");
  assert.equal(a.street_suffix_type, "Dr");
  assert.equal(a.city_name, "JACKSONVILLE");
  assert.equal(a.state_code, "FL");
  assert.equal(a.postal_code, "32220");
  assert.equal(a.county_name, "Duval");
  assert.equal(a.country_code, "US");
  assert.equal(a.request_identifier, "0000010005R");
  assert.equal(a.source_http_request.url, "https://paopropertysearch.coj.net/Basic/Detail.aspx");
  assert.deepEqual(out.relationship_property_address_1, {
    from: { "/": "./property.json" },
    to: { "/": "./address_1.json" },
  });
});

test("a site address with no house number links no address (no unnormalized Seed link)", () => {
  const out = extract({ fullAddress: "N US 301 HWY, JACKSONVILLE FL 32234" });
  assert.equal(out.address, null, "no data/address.json, so the County group does not link the Seed address");
  assert.equal(out.address_1, null);
  assert.equal(out.relationship_property_address_1, null);
});

test("a condo unit whose site address has no unit links no address", () => {
  const out = extract({ fullAddress: "100 MAIN ST, JACKSONVILLE, FL 32202", propertyUse: "0041 Condo" });
  assert.equal(out.address, null);
  assert.equal(out.address_1, null);
  const withUnit = extract({ fullAddress: "100 MAIN ST UNIT 5, JACKSONVILLE, FL 32202", propertyUse: "0041 Condo" });
  assert.equal(withUnit.address_1.unit_identifier, "5");
  assert.equal(withUnit.address_1.street_name, "MAIN");
});
