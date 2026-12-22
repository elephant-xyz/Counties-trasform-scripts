// Run the Collin transform over the captured fixtures (roll + GIS + entity list) and write
// property directories plus a coverage report.
//
// Usage: node run-transform.mjs [fixturesRoot] [outputsDir]

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readFixture } from "../adapter/source.mjs";
import { transformRow, writeProperty, mappedColumns } from "../adapter/transform.mjs";
import { loadContext } from "../adapter/context.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const fixturesRoot = process.argv[2] ?? path.join(ROOT, "fixtures");
const outputs = process.argv[3] ?? path.join(ROOT, "output", "county");
fs.rmSync(outputs, { recursive: true, force: true });
fs.mkdirSync(outputs, { recursive: true });

const rollDir = path.join(fixturesRoot, "roll");
const receipts = JSON.parse(fs.readFileSync(path.join(rollDir, "receipts.json"), "utf8"));
const report = {
  accounts: receipts.length, transformed: 0, skipped: {}, by_proptype: {}, property_type: {}, owner: {},
  address: {}, geometry: {}, holes_dropped: 0, jurisdictions_linked: 0, unknown_entity_codes: {},
  exemptions_linked: 0, exemptions_unmapped: {}, exemptions_unattached: {}, mailing_addresses: 0,
};
const bump = (o, k, n = 1) => (o[k] = (o[k] ?? 0) + n);
const allColumns = new Set();
for (const r of receipts) {
  const row = readFixture(rollDir, r.propid);
  Object.keys(row).forEach((k) => allColumns.add(k));
  bump(report.by_proptype, row.proptype);
  const out = transformRow(row, loadContext(fixturesRoot, r.propid));
  if (out.status !== "ok") { bump(report.skipped, out.reason); continue; }
  writeProperty(outputs, r.propid, out.files);
  report.transformed++;
  const s = out.stats;
  bump(report.property_type, out.files["property.json"].property_type);
  bump(report.owner, out.ownerKind);
  bump(report.address, s.address);
  bump(report.geometry, s.geometry ?? "not_captured");
  report.holes_dropped += s.holes_dropped ?? 0;
  report.jurisdictions_linked += s.jurisdictions;
  s.unknown_entities.forEach((c) => bump(report.unknown_entity_codes, c));
  report.exemptions_linked += s.exemptions_linked;
  s.exemptions_unmapped.forEach((c) => bump(report.exemptions_unmapped, c));
  s.exemptions_unattached.forEach((c) => bump(report.exemptions_unattached, c));
  if (s.mailing) report.mailing_addresses++;
}
const mapped = mappedColumns();
report.columns_seen = allColumns.size;
report.unmapped_columns = [...allColumns].filter((c) => !mapped.has(c)).sort();
fs.writeFileSync(path.join(ROOT, "output", "transform-report.json"), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 1));
