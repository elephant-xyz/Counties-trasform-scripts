#!/usr/bin/env node
/**
 * Superset check: every file of every #234 property child must be present in the new group,
 * byte-identical, except (a) the Property Improvement root of a child that gained permits and
 * (b) the record files listed in enriched.jsonl.
 *
 *   cd "$ORACLE_RUNTIME_DIR" && node "$COBB_CODE_DIR/transform/permits/superset-check-20261202.mjs"
 */
import { readFileSync, readdirSync, writeFileSync, existsSync } from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { runtimeModule } from "../../capture/permits/oracle-runtime.mjs";
const { SCHEMAS } = await runtimeModule("bin/build-permit-group.mjs");

const require = createRequire(import.meta.url);
const AdmZip = require("adm-zip");
const PUB = "data/publish/cobb/permits-20261202";
const BASE = "data/groups/cobb/permits-20261130-b/property_improvement";
const OUT = "data/groups/cobb/permits-20261202/property_improvement";
const enriched = new Set(readFileSync(`${PUB}/property_improvement/enriched.jsonl`, "utf8").split("\n").filter(Boolean).map((l) => { const e = JSON.parse(l); return `${e.parcel}|${e.file}`; }));
const added = new Map(readFileSync(`${PUB}/property_improvement/children.csv`, "utf8").trim().split("\n").slice(1).map((l) => l.split(",")).map(([p, , a]) => [p, Number(a)]));
const read = (f) => { const m = new Map(); for (const e of new AdmZip(f).getEntries()) if (!e.isDirectory) m.set(e.entryName, e.getData()); return m; };
const r = { children: 0, files: 0, identical: 0, rootsChanged: 0, enrichedChanged: 0, otherDiffs: 0, missing: 0, examples: [] };
for (const name of readdirSync(BASE).filter((n) => n.endsWith(".zip")).sort()) {
  const parcel = name.slice(0, -4);
  r.children++;
  if (!existsSync(path.join(OUT, name))) { r.missing++; r.examples.push({ parcel, missingChild: true }); continue; }
  const a = read(path.join(BASE, name));
  const b = read(path.join(OUT, name));
  for (const [f, buf] of a) {
    r.files++;
    const nb = b.get(f);
    if (!nb) { r.missing++; r.examples.length < 10 && r.examples.push({ parcel, f, missing: true }); continue; }
    if (Buffer.compare(buf, nb) === 0) { r.identical++; continue; }
    if (f.endsWith(`${SCHEMAS.propertyImprovement}.json`) && added.get(parcel) > 0) { r.rootsChanged++; continue; }
    if (enriched.has(`${parcel}|${f}`)) { r.enrichedChanged++; continue; }
    r.otherDiffs++; r.examples.length < 10 && r.examples.push({ parcel, f });
  }
}
r.enrichedListed = enriched.size;
writeFileSync(`${PUB}/property_improvement/superset-check.json`, `${JSON.stringify(r)}\n`);
console.log(JSON.stringify(r));
if (r.missing || r.otherDiffs || r.enrichedChanged !== enriched.size) process.exit(1);
