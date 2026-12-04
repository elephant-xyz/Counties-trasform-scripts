"use strict";

const assert = require("node:assert/strict");
const {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  writeFileSync,
} = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { test } = require("node:test");

const SCRIPT_PATH = path.join(__dirname, "data_extractor.js");

function runExtractor(layouts) {
  const dir = mkdtempSync(path.join(os.tmpdir(), "duval-budget-"));
  writeFileSync(
    path.join(dir, "input.html"),
    `<html><body>
      <span id="ctl00_cphBody_lblRealEstateNumber">0000010005R</span>
      <span id="ctl00_cphBody_lblPropertyUse">0000 Vacant</span>
    </body></html>`,
  );
  writeFileSync(
    path.join(dir, "unnormalized_address.json"),
    JSON.stringify({
      full_address: "N US 301 HWY, JACKSONVILLE FL 32234",
      county_jurisdiction: "Duval",
      request_identifier: "0000010005R",
    }),
  );
  writeFileSync(
    path.join(dir, "property_seed.json"),
    JSON.stringify({
      parcel_id: "0000010005",
      request_identifier: "0000010005R",
      source_http_request: { method: "GET", url: "https://example.test/" },
    }),
  );
  mkdirSync(path.join(dir, "owners"));
  writeFileSync(
    path.join(dir, "owners", "layout_data.json"),
    JSON.stringify({ property_0000010005R: { layouts } }),
  );
  const result = spawnSync(process.execPath, [SCRIPT_PATH], {
    cwd: dir,
    encoding: "utf8",
  });
  assert.equal(result.status, 0, result.stderr || result.stdout);
  return dir;
}

test("a parcel with hundreds of room layouts stays under the output file limit", () => {
  const layouts = [{ local_id: "b1", record: { space_type: "Building", building_number: 1 } }];
  for (let i = 0; i < 300; i += 1) {
    layouts.push({
      local_id: `r${i}`,
      parent_local_id: "b1",
      record: { space_type: "Full Bathroom", building_number: 1 },
    });
  }
  const dir = runExtractor(layouts);
  try {
    const names = readdirSync(path.join(dir, "data"));
    // the runner adds one property relationship per layout
    const layoutCount = names.filter((n) => /^layout_\d+\.json$/.test(n)).length;
    assert.ok(names.length + layoutCount <= 512, `${names.length} + ${layoutCount}`);
    // the building layout (first) is kept; rooms are dropped from the end
    assert.ok(existsSync(path.join(dir, "data", "layout_1.json")));
    assert.ok(!existsSync(path.join(dir, "data", "layout_301.json")));
    // no relationship points at a dropped file
    for (const n of names.filter((x) => x.startsWith("relationship_layout_"))) {
      const rel = JSON.parse(require("node:fs").readFileSync(path.join(dir, "data", n), "utf8"));
      for (const end of [rel.from["/"], rel.to["/"]]) {
        assert.ok(existsSync(path.join(dir, "data", end.replace(/^\.\//, ""))), end);
      }
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a parcel under the limit keeps every layout", () => {
  const layouts = [{ local_id: "b1", record: { space_type: "Building", building_number: 1 } }];
  for (let i = 0; i < 5; i += 1) {
    layouts.push({
      local_id: `r${i}`,
      parent_local_id: "b1",
      record: { space_type: "Full Bathroom", building_number: 1 },
    });
  }
  const dir = runExtractor(layouts);
  try {
    assert.ok(existsSync(path.join(dir, "data", "layout_6.json")));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
