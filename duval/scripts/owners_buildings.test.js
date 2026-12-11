"use strict";

// Regression tests for the 2026-12-04 integrity check on Duval page captures: owner type and name, and buildings
// the page repeats once per unit address.

const assert = require("node:assert/strict");
const { mkdtempSync, readFileSync, rmSync, writeFileSync } = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { test } = require("node:test");

function runScript(script, html, outFile) {
  const dir = mkdtempSync(path.join(os.tmpdir(), "duval-ob-"));
  try {
    writeFileSync(path.join(dir, "input.html"), html, "utf8");
    const result = spawnSync(process.execPath, [path.join(__dirname, script)], {
      cwd: dir,
      encoding: "utf8",
      env: process.env,
    });
    assert.equal(result.status, 0, result.stderr || result.stdout);
    return JSON.parse(readFileSync(path.join(dir, "owners", outFile), "utf8"));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

// The owner block as the live page has it: one repeater item per owner, the mailing address on the first.
function ownerPage(names, mailing) {
  const items = names
    .map((name, i) => {
      const n = String(i).padStart(2, "0");
      const lines = (i === 0 ? mailing : ["", "", ""])
        .map((line, j) => `<li><span id="ctl00_cphBody_repeaterOwnerInformation_ctl${n}_lblMailingAddressLine${j + 1}">${line}</span></li>`)
        .join("");
      const owner = `<span id="ctl00_cphBody_repeaterOwnerInformation_ctl${n}_lblOwnerName" class="longTip">${name}</span>`;
      return i === 0 ? `<h2>${owner}</h2><div class="data"><ol>${lines}</ol></div>` : `${owner}<div class="data"><ol>${lines}</ol></div>`;
    })
    .join("");
  return `<html><body>
    <span id="ctl00_cphBody_lblRealEstateNumber">090626-2400</span>
    <div id="ownerName">${items}</div>
  </body></html>`;
}

// "company NAME" or "person LAST FIRST MIDDLE [SUFFIX]" (data_extractor.js sets the final casing of person names).
function owners(html) {
  return runScript("ownerMapping.js", html, "owner_data.json")["property_090626-2400"].owners_by_date.current.map((o) =>
    o.type === "company"
      ? `company ${o.name}`
      : `person ${[o.last_name, o.first_name, o.middle_name, o.suffix].filter(Boolean).join(" ").toUpperCase()}`,
  );
}

test("a housing authority is a company, not a person", () => {
  assert.deepEqual(owners(ownerPage(["JACKSONVILLE HOUSING AUTHORITY"], ["1300 BROAD ST", "", "JACKSONVILLE, FL 32202-3996"])), ["company JACKSONVILLE HOUSING AUTHORITY"]);
  assert.deepEqual(owners(ownerPage(["CITY OF JACKSONVILLE"], ["117 W DUVAL ST", "", "JACKSONVILLE, FL 32202"])), ["company CITY OF JACKSONVILLE"]);
  // A surname that is also an organisation word stays a person when it comes first (LAST FIRST).
  assert.deepEqual(owners(ownerPage(["CHURCH JOHN A"], ["1 MAIN ST", "", "JACKSONVILLE, FL 32202"])), ["person CHURCH JOHN A"]);
});

test("the owner is the owner name, not the ATTN line of the mailing address", () => {
  assert.deepEqual(
    owners(ownerPage(["AMH 2014 1 BORROWER LLC"], ["ATTN PROPERTY TAX DEPARTMENT", "23975 PARK SORRENTO STE 300", "CALABASAS, CA 91302"])),
    ["company AMH 2014 1 BORROWER LLC"],
  );
  assert.deepEqual(owners(ownerPage(["SMITH JOHN"], ["C/O JANE DOE", "1 MAIN ST", "JACKSONVILLE, FL 32202"])), ["person SMITH JOHN"]);
});

test("owner names with street-like words and numbers are kept", () => {
  assert.deepEqual(owners(ownerPage(["1509 PARK STREET LLC"], ["1835 E HALLANDALE BEACH BLVD UNIT 834", "", "HALLANDALE BEACH, FL 33009"])), ["company 1509 PARK STREET LLC"]);
  assert.deepEqual(
    owners(ownerPage(["LAND TRUST NO 5648 BAGNAL ROAD", "DELGADO KYLE A ESQ"], ["3118 GULF TO BAY BLVD SUITE 210", "", "CLEARWATER, FL 33759"])),
    ["company LAND TRUST NO 5648 BAGNAL ROAD", "person DELGADO KYLE A ESQ."],
  );
});

// A building section as the live page has it: the "Building N" header in an h3 before the section, then the site
// address, type and area table inside it. `unit` changes only the site address.
function section(item, number, unit, type, gross) {
  const id = `ctl00_cphBody_repeaterBuilding_ctl${String(item).padStart(2, "0")}`;
  return `
    <h3><span id="${id}_lblBuildingNumber">Building ${number}</span></h3>
    <div class="actualBuildingData">
      <span id="${id}_lblHeaderBuildingSiteAddress">Building ${number} Site Address</span>
      <span id="${id}_lblBuildingSiteAddressLine1">8299 W BEAVER ST Unit ${unit}</span>
      <span id="${id}_lblBuildingSiteAddressLine2">Jacksonville FL  32220-</span>
      <span id="${id}_lblBuildingType">${type}</span>
      <span id="${id}_lblYearBuilt">1985</span>
      <table id="${id}_gridBuildingArea">
        <tr><th>Type</th><th>Gross Area</th><th>Heated Area</th><th>Effective Area</th></tr>
        <tr><td>Base Area</td><td>${gross}</td><td>${gross}</td><td>${gross}</td></tr>
        <tr><td>Total</td><td>${gross}</td><td>${gross}</td><td>${gross}</td></tr>
      </table>
      <table id="${id}_gridBuildingElements">
        <tr><th>Element</th><th>Code</th><th>Detail</th></tr>
        <tr><td>Exterior Wall</td><td>15</td><td>15 Concrete Blk</td></tr>
      </table>
    </div>`;
}

const repeatedBuildingsPage = `<html><body>
  <span id="ctl00_cphBody_lblRealEstateNumber">006217-0400</span>
  <span id="ctl00_cphBody_lblNumberOfBuildings">3</span>
  <div id="details_buildings"><div id="buildingsDetailWrapper">
    ${section(0, 1, "", "1401 - SUPERMARKET", 41956)}
    ${section(1, 1, "21", "1401 - SUPERMARKET", 41956)}
    ${section(2, 2, "11", "1101 - STORE RETAIL", 15580)}
    ${section(3, 2, "10", "1101 - STORE RETAIL", 15580)}
    ${section(4, 2, "7", "1101 - STORE RETAIL", 15580)}
    ${section(5, 3, "6", "1601 - SHOP CTR COMMTY", 9050)}
    ${section(6, 3, "5", "1601 - SHOP CTR COMMTY", 7975)}
  </div></div>
</body></html>`;

test("a building repeated once per unit address is one building; different buildings under one number stay", () => {
  const structures = runScript("structureMapping.js", repeatedBuildingsPage, "structure_data.json")["property_006217-0400"];
  assert.deepEqual(structures.map((s) => s.building_number), [1, 2, 3, 3]);
  const utilities = runScript("utilityMapping.js", repeatedBuildingsPage, "utilities_data.json")["property_006217-0400"];
  assert.deepEqual(utilities.map((u) => u.building_number), [1, 2, 3, 3]);
});

test("building layouts take the page's building number and keep their own areas", () => {
  const { layouts } = runScript("layoutMapping.js", repeatedBuildingsPage, "layout_data.json")["property_006217-0400"];
  const buildings = layouts.filter((l) => l.record.space_type === "Building");
  assert.deepEqual(
    buildings.map((b) => [b.record.building_number, b.record.total_area_sq_ft]),
    [[1, 41956], [2, 15580], [3, 9050], [3, 7975]],
  );
  // Every room hangs off a building layout with its own building number.
  const byId = new Map(layouts.map((l) => [l.local_id, l.record]));
  for (const l of layouts.filter((x) => x.parent_local_id)) {
    assert.equal(l.record.building_number, byId.get(l.parent_local_id).building_number);
  }

  // Numbers the page skips (0075010000R lists Building 17 then Building 19) are kept, not renumbered.
  const skipped = `<html><body>
    <span id="ctl00_cphBody_lblRealEstateNumber">006217-0400</span>
    <div id="details_buildings"><div id="buildingsDetailWrapper">
      ${section(0, 17, "", "0801 - DUPLEX", 1000)}
      ${section(1, 19, "", "0801 - DUPLEX", 1200)}
    </div></div>
  </body></html>`;
  const numbers = runScript("layoutMapping.js", skipped, "layout_data.json")["property_006217-0400"].layouts
    .filter((l) => l.record.space_type === "Building")
    .map((l) => l.record.building_number);
  assert.deepEqual(numbers, [17, 19]);
});
