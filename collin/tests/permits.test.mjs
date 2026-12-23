// Unit tests for the Collin permit adapter. Run: node --test tests/permits.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { groupPermitRows, isExcluded, mapImprovement, buildPropertyDirectory, normalizedForQueryDb, PI_SCHEMA, SEED_SCHEMA, EXCLUDED_ISSUERS } from "../adapter/permits.mjs";
import { transformRow } from "../adapter/transform.mjs";

const FIX = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "fixtures", "permits");
const rows = JSON.parse(fs.readFileSync(path.join(FIX, "permit-rows.json"), "utf8"));
const roll = JSON.parse(fs.readFileSync(path.join(FIX, "roll-rows.json"), "utf8"));
const reqs = JSON.parse(fs.readFileSync(path.join(FIX, "page-requests.json"), "utf8"));
const requestFor = (g) => reqs[g[0].__page];
const groups = groupPermitRows(rows);
const IMPROVEMENT_TYPES = new Set(["ResidentialConstruction", "CommercialConstruction", "GeneralBuilding", "Roofing", "Solar", "PoolSpaInstallation", "BuildingAddition", "Demolition", null]);

test("rows repeating a permit on the same account merge into one group, keeping every row", () => {
  const multi = groups.filter((g) => g.length > 1);
  assert.ok(multi.length >= 1);
  for (const g of multi) {
    assert.equal(new Set(g.map((r) => `${r.permitid}|${r.propid}`)).size, 1);
    const n = normalizedForQueryDb(g, mapImprovement(g, requestFor(g)).record, true, "https://x");
    assert.equal(n.raw.rows.length, g.length);
  }
  assert.equal(groups.reduce((s, g) => s + g.length, 0), rows.length);
});

test("the four excluded special districts are recognized and nothing else is", () => {
  assert.equal(EXCLUDED_ISSUERS.size, 4);
  const ex = rows.filter(isExcluded);
  assert.ok(ex.length >= 1);
  for (const r of rows) assert.equal(isExcluded(r), EXCLUDED_ISSUERS.has(String(r.permitissuedby ?? "").trim().toUpperCase()));
  assert.equal(isExcluded({ permitissuedby: "MCKINNEY CITY" }), false);
});

test("improvement mapping uses lexicon enums, never contractor data, never a fee", () => {
  for (const g of groups) {
    const { record } = mapImprovement(g, requestFor(g));
    assert.ok(IMPROVEMENT_TYPES.has(record.improvement_type));
    assert.equal(record.improvement_status, "Permitted");
    assert.equal(record.contractor_type, null);
    assert.equal(record.completion_date, null);
    assert.equal(record.fee, undefined);
    assert.ok(!JSON.stringify(record).includes(String(g[0].permitbuildername ?? "\u0000")), "builder name never copied");
    assert.equal(record.request_identifier, `${g[0].propid}:${g[0].permitid}`);
    assert.ok(!record.source_http_request.url.includes("?"));
  }
});

test("dates after the feed's data date are quarantined, missing permit numbers stay missing", () => {
  const future = groups.filter((g) => (g[0].permitissueddate ?? "") > "2027");
  assert.ok(future.length >= 1);
  for (const g of future) {
    const m = mapImprovement(g, requestFor(g));
    assert.equal(m.record.permit_issue_date, null);
    assert.equal(m.quarantinedDate, true);
  }
  for (const g of groups.filter((x) => !x[0].permitnum)) {
    const m = mapImprovement(g, requestFor(g));
    assert.equal(m.record.permit_number, null);
    assert.equal(normalizedForQueryDb(g, m.record, true, "https://x").permit_number, null);
  }
});

test("ambiguous permit types are left unmapped and reported", () => {
  for (const g of groups.filter((x) => ["WN", "E"].includes(x[0].permittypecode))) {
    const m = mapImprovement(g, requestFor(g));
    assert.equal(m.record.improvement_type, null);
    assert.equal(m.unmappedType, g[0].permittypecode);
  }
});

test("property directory reuses the exact County property, address, parcel and Seed root", () => {
  const byPid = new Map();
  for (const g of groups) if (roll[g[0].propid] && !isExcluded(g[0]) && ["Real", "Mobile Home"].includes(roll[g[0].propid].row.proptype)) byPid.set(g[0].propid, [...(byPid.get(g[0].propid) ?? []), g]);
  assert.ok(byPid.size > 10);
  for (const [pid, gs] of byPid) {
    const { row, request } = roll[pid];
    const b = buildPropertyDirectory({ propid: pid, groups: gs, rollRow: row, rollRequest: request, requestFor });
    assert.equal(b.status, "ok");
    const county = transformRow(row, { rollRequest: request });
    for (const f of ["property.json", "address.json", "parcel.json", `${SEED_SCHEMA}.json`]) assert.deepEqual(b.files[f], county.files[f], f);
    const root = b.files[`${PI_SCHEMA}.json`];
    assert.equal(root.label, "Property Improvement");
    assert.equal(root.relationships.property_has_property_improvement.length, gs.length);
    for (const l of root.relationships.property_has_property_improvement) {
      const rel = b.files[l["/"].slice(2)];
      assert.deepEqual(Object.keys(rel).sort(), ["from", "to"]);
      assert.ok(b.files[rel.to["/"].slice(2)].request_identifier.startsWith(`${pid}:`));
    }
    assert.ok(!Object.keys(b.files).some((f) => /company|person|license/.test(f)), "no contractor records");
  }
});

test("unmatched permits keep a Query DB record with no appraisal reference", () => {
  const g = groups[0];
  const n = normalizedForQueryDb(g, mapImprovement(g, requestFor(g)).record, false, "https://x");
  assert.equal(n.request_identifier, null);
  assert.equal(n.parcel_identifier, String(g[0].propid));
});
