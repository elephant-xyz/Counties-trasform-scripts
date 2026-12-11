// Load one chunk of Collin permits into the internal Query DB through elephant-query-db's
// normalized-city-permit mapper. Writes only permit-track rows (source_system
// collin_permits); county-group rows are referenced, never modified.
//
// - single writer: session advisory lock 911001
// - one transaction per permit; idempotent upserts on deterministic source keys
// - missing parcel/property references are omitted (unmatched permits are kept)
// - DATABASE_URL is read from collin/stack/.env and never printed
//
// Usage: tsx run/load-permits.mts --input <permits.jsonl> --artifact-uri <uri> --report <out.json>
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const COLLIN = path.resolve(HERE, "..");
const QDB = path.join(COLLIN, "elephant-query-db");
const require = createRequire(path.join(QDB, "package.json"));
const { Client } = require("pg");
const { mapNormalizedCityPermit, upsertPreparedRows } = await import(path.join(QDB, "src", "loader", "index.ts"));

const SOURCE_SYSTEM = "collin_permits";
const LOCK_KEY = 911001;
const a = process.argv.slice(2); const o: Record<string, string> = {};
for (let i = 0; i < a.length; i += 2) o[a[i].replace(/^--/, "")] = a[i + 1];
const env = fs.readFileSync(path.join(COLLIN, "stack", ".env"), "utf8");
const dbUrl = env.split("\n").find((l) => l.startsWith("DATABASE_URL="))!.slice(13).trim().replace(/^["']|["']$/g, "");

const records = fs.readFileSync(o.input, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l));
const client = new Client({ connectionString: dbUrl, keepAlive: true });
await client.connect();
const report = { permits: records.length, loaded: 0, skipped: {} as Record<string, number>, failed: 0, attemptedRows: 0, changedRows: 0, unchangedRows: 0, linked_to_property: 0, unlinked: 0, failures: [] as { key: string; error: string }[] };
try {
  const lock = await client.query("SELECT pg_try_advisory_lock($1) AS ok", [LOCK_KEY]);
  if (lock.rows[0]?.ok !== true) throw new Error("another Query DB writer holds the load lock");
  for (const rec of records) {
    const key = rec.raw.detail_id;
    let bundle;
    try {
      bundle = mapNormalizedCityPermit({ record: rec, artifactUri: `${o["artifact-uri"]}#${key}`, sourceSystem: SOURCE_SYSTEM });
    } catch (err) {
      report.failed++; report.failures.push({ key: "map", error: String((err as Error).message).slice(0, 200) }); continue;
    }
    if (!bundle.rows.length) {
      for (const s of bundle.skippedRecords) report.skipped[s.reason] = (report.skipped[s.reason] ?? 0) + 1;
      continue;
    }
    try {
      await client.query("BEGIN");
      const c = await upsertPreparedRows(client, bundle.rows, { missingReferenceBehavior: "omit" });
      await client.query("COMMIT");
      report.loaded++; report.attemptedRows += c.attemptedRows; report.changedRows += c.changedRows; report.unchangedRows += c.unchangedRows;
    } catch (err) {
      await client.query("ROLLBACK");
      report.failed++;
      if (report.failures.length < 20) report.failures.push({ key: "upsert", error: String((err as Error).message).slice(0, 200) });
    }
  }
  // Link outcome for this chunk's permits, read back from the store.
  const keys = records.map((r) => `${SOURCE_SYSTEM}:permit:collin_cad_permit_feed:${r.raw.detail_id}`);
  const res = await client.query(
    "SELECT count(*) FILTER (WHERE property_id IS NOT NULL) AS linked, count(*) FILTER (WHERE property_id IS NULL) AS unlinked FROM property_improvements WHERE source_system = $1 AND source_record_key = ANY($2)",
    [SOURCE_SYSTEM, keys],
  );
  report.linked_to_property = Number(res.rows[0].linked);
  report.unlinked = Number(res.rows[0].unlinked);
} finally {
  await client.query("SELECT pg_advisory_unlock($1)", [LOCK_KEY]).catch(() => {});
  await client.end();
}
fs.writeFileSync(o.report, JSON.stringify(report, null, 1));
console.log(JSON.stringify({ ...report, failures: report.failures.length }));
process.exit(report.failed ? 2 : 0);
