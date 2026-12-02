#!/usr/bin/env node
/**
 * Build the Cobb pilot seed: ~25 parcels from the county seed chosen for
 * variety (residential R3/R4/R5, condo units, commercial C3/C4/C5, exempt,
 * vacant, permit-linked parcels per permit jurisdiction, and parcels with no
 * permit), each with an `address_city` permit-routing token derived from the
 * official tax district (`cobbPermitRoutingToken`). `PermitHarvest` routes on
 * that column (`eligibility.json` → `routing.city`).
 *
 *   node scripts/cobb-pilot-seed.mjs --seed data/seeds/cobb.csv \
 *     --bulk data/artifacts/permits/cobb/<job>/bulk --out data/seeds/cobb-pilot.csv
 *
 * Deterministic: candidates are ordered by sha256(parcel_id). Pass
 * `--routing-only` to write the whole seed with the routing column instead.
 */
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";

import { parseCsvRecords, renderCsv } from "../src/core/csv.mjs";
import { cobbPermitRoutingToken, cobbTaxDistrictCode } from "../src/counties/cobb/permit-inputs.mjs";

function flags(argv) {
  const parsed = {};
  for (let index = 0; index < argv.length; index += 1) {
    const key = argv[index];
    if (!key.startsWith("--")) throw new Error(`Unexpected argument ${key}`);
    const next = argv[index + 1];
    if (next === undefined || next.startsWith("--")) parsed[key.slice(2)] = true;
    else {
      parsed[key.slice(2)] = next;
      index += 1;
    }
  }
  return parsed;
}

async function linkedRules(bulkDir, subdir) {
  const rules = new Map();
  let text = "";
  try {
    text = await readFile(path.join(bulkDir, subdir, "linked-permits.jsonl"), "utf8");
  } catch (error) {
    if (error.code === "ENOENT") return rules;
    throw error;
  }
  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    const record = JSON.parse(line);
    const rule = record.sourcePayload?.linkResolution?.rule ?? "exact-parcel";
    const set = rules.get(record.parcel_identifier) ?? new Set();
    set.add(rule);
    rules.set(record.parcel_identifier, set);
  }
  return rules;
}

const order = (id) => createHash("sha256").update(id).digest("hex");

// Known vacant parcels from the transform samples (LUC 100 and LUC 300).
const KNOWN_VACANT = [
  ["16009500510", "vacant residential (LUC 100)"],
  ["17071000220", "vacant commercial (LUC 300)"],
];

async function main() {
  const options = flags(process.argv.slice(2));
  for (const required of ["seed", "out"]) {
    if (!options[required]) throw new Error(`--${required} is required`);
  }
  const header = ["parcel_id", "source_identifier", "situs_address", "pin", "unit_num", "class", "tax_dist"];
  const rows = parseCsvRecords(await readFile(options.seed, "utf8"));
  const withRouting = (row, reason) => ({
    ...Object.fromEntries(header.map((column) => [column, row[column] ?? ""])),
    address_city: cobbPermitRoutingToken(row.tax_dist) ?? "",
    ...(reason === undefined ? {} : { pilot_reason: reason }),
  });
  if (options["routing-only"]) {
    await writeFile(options.out, renderCsv([...header, "address_city"], rows.map((row) => withRouting(row))));
    console.log(JSON.stringify({ rows: rows.length, out: options.out }));
    return;
  }
  if (!options.bulk) throw new Error("--bulk is required");
  const byId = new Map(rows.map((row) => [row.parcel_id, row]));
  const permits = {
    mableton: await linkedRules(options.bulk, "mableton"),
    "powder-springs": await linkedRules(options.bulk, "powder-springs"),
    gis: await linkedRules(options.bulk, "county-gis-extract"),
  };
  const anyPermit = (id) => permits.mableton.has(id) || permits["powder-springs"].has(id) || permits.gis.has(id);
  const sorted = [...rows].sort((left, right) => order(left.parcel_id).localeCompare(order(right.parcel_id)));
  const picked = new Map();
  const take = (reason, predicate, count = 1) => {
    let taken = 0;
    for (const row of sorted) {
      if (taken >= count) break;
      if (picked.has(row.parcel_id) || !predicate(row)) continue;
      picked.set(row.parcel_id, withRouting(row, reason));
      taken += 1;
    }
    if (taken < count) console.error(`warning: only ${taken}/${count} for ${reason}`);
  };
  const dist = (row) => cobbTaxDistrictCode(row.tax_dist);
  const unit = (row) => row.pin && row.pin !== row.parcel_id;
  const has = (source, rule) => (row) =>
    permits[source].has(row.parcel_id) && (!rule || permits[source].get(row.parcel_id).has(rule));

  for (const [id, reason] of KNOWN_VACANT) {
    if (byId.has(id)) picked.set(id, withRouting(byId.get(id), reason));
  }
  // Unincorporated (tax district 9) with county GIS Accela extract permits.
  take("dist 9 R3, GIS extract permit (exact parcel)", (r) => dist(r) === "9" && r.class === "R3" && !unit(r) && has("gis", "exact-parcel")(r), 2);
  take("dist 9 R4, GIS extract permit", (r) => dist(r) === "9" && r.class === "R4" && has("gis")(r));
  take("R5, GIS extract permit", (r) => r.class === "R5" && has("gis")(r));
  take("GIS extract permit linked by unique situs", (r) => has("gis", "unique-situs")(r));
  take("dist 9 C4, GIS extract permit", (r) => dist(r) === "9" && r.class === "C4" && has("gis")(r));
  // Mableton (M) with Cloudpermit permits.
  take("dist M R3, Mableton Cloudpermit permit", (r) => dist(r) === "M" && r.class === "R3" && !unit(r) && has("mableton")(r), 2);
  take("dist M condo unit, Mableton Cloudpermit permit", (r) => dist(r) === "M" && unit(r) && has("mableton")(r));
  // Powder Springs (5) with monthly-report permits.
  take("dist 5 R3, Powder Springs report permit (exact parcel)", (r) => dist(r) === "5" && r.class === "R3" && has("powder-springs", "exact-parcel")(r), 2);
  take("dist 5, Powder Springs certificate new-lot link", (r) => dist(r) === "5" && has("powder-springs", "certificate-new-lot-parcel")(r));
  // Condo units elsewhere, commercial, exempt.
  take("condo unit (pin != parcel_id), unincorporated", (r) => dist(r) === "9" && unit(r) && r.class === "R3");
  take("C3 commercial", (r) => r.class === "C3" && !unit(r));
  take("C5 commercial", (r) => r.class === "C5");
  take("C4 commercial in a CID (tax district 7/8)", (r) => ["7", "7Y", "8"].includes(dist(r)) && r.class === "C4");
  take("E1 exempt", (r) => r.class === "E1");
  take("E3 exempt", (r) => r.class === "E3");
  // No permit in any bulk source.
  take("dist 9 R3, no bulk permit", (r) => dist(r) === "9" && r.class === "R3" && !unit(r) && !anyPermit(r.parcel_id));
  take("dist M R3, no bulk permit", (r) => dist(r) === "M" && r.class === "R3" && !unit(r) && !anyPermit(r.parcel_id));
  take("dist 5 R3, no bulk permit", (r) => dist(r) === "5" && r.class === "R3" && !anyPermit(r.parcel_id));
  // Jurisdictions without a harvestable source.
  take("Marietta (blocked portal)", (r) => dist(r) === "4" && r.class === "R3");
  take("Smyrna (custodian-only)", (r) => dist(r) === "6" && r.class === "R4");

  const out = [...picked.values()];
  await writeFile(options.out, renderCsv([...header, "address_city", "pilot_reason"], out));
  console.log(JSON.stringify({ rows: out.length, out: options.out }));
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
