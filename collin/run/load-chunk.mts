// Load one validated chunk of Collin County transform output into the internal Query DB
// through elephant-query-db's own appraisal mappers and idempotent upserts.
//
// - single writer: session advisory lock 911001 (the Query DB incremental-load lock)
// - key: (jurisdiction_key = "collin_appraiser", request_identifier = propid)
// - one transaction per property; re-runs are no-ops when source hashes are unchanged
// - raw roll row is preserved once, as the parcel's source_payload
// - DATABASE_URL is read from collin/stack/.env and never printed
//
// Usage (via the Query DB's tsx):
//   tsx run/load-chunk.ts --chunk-dir <dir> --valid <valid.json> --raw <rows.json> --artifact-uri <uri> --report <out.json>
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const COLLIN = path.resolve(HERE, "..");
const QDB = path.join(COLLIN, "elephant-query-db");
const require = createRequire(path.join(QDB, "package.json"));
const { Client } = require("pg");
const loader = await import(path.join(QDB, "src", "loader", "index.ts"));
const { mapAppraisalTransformedFile, upsertPreparedRows } = loader;

const SOURCE_SYSTEM = "collin_appraiser";
const LOCK_KEY = 911001;
// Transform file name -> the Query DB mapper's file-name convention.
function alias(name: string): string | null {
  if (name === "parcel.json") return "property_seed.json";
  let m = name.match(/^geometry_parcel_(\d+)\.json$/);
  if (m) return `geometry_${m[1]}.json`;
  m = name.match(/^address_mailing_(\d+)\.json$/);
  if (m) return `mailing_address_${m[1]}.json`;
  return name;
}
const ORDER = [/^property_seed\.json$/, /^address\.json$/, /^property\.json$/, /^lot\.json$/, /^tax_\d+\.json$/, /^sales_history_/, /^deed_/, /^(person|company)_\d+\.json$/, /^mailing_address_/, /^geometry_\d+\.json$/];
const rank = (n: string) => { const i = ORDER.findIndex((r) => r.test(n)); return i === -1 ? 99 : i; };

function args() {
  const a = process.argv.slice(2); const o: Record<string, string> = {};
  for (let i = 0; i < a.length; i += 2) o[a[i].replace(/^--/, "")] = a[i + 1];
  return o;
}
function databaseUrl(): string {
  const env = fs.readFileSync(path.join(COLLIN, "stack", ".env"), "utf8");
  const line = env.split("\n").find((l) => l.startsWith("DATABASE_URL="));
  if (!line) throw new Error("DATABASE_URL missing from collin/stack/.env");
  return line.slice("DATABASE_URL=".length).trim().replace(/^["']|["']$/g, "");
}

const o = args();
const valid: string[] = JSON.parse(fs.readFileSync(o.valid, "utf8"));
const raw: Record<string, unknown> = JSON.parse(fs.readFileSync(o.raw, "utf8"));
const client = new Client({ connectionString: databaseUrl(), keepAlive: true });
await client.connect();
const report = { properties: 0, loaded: 0, failed: 0, attemptedRows: 0, changedRows: 0, unchangedRows: 0, skippedFiles: {} as Record<string, number>, failures: [] as { propid: string; error: string }[] };
try {
  const lock = await client.query("SELECT pg_try_advisory_lock($1) AS ok", [LOCK_KEY]);
  if (lock.rows[0]?.ok !== true) throw new Error("another Query DB writer holds the load lock");
  for (const propid of valid) {
    report.properties++;
    const dir = path.join(o["chunk-dir"], propid);
    const names = fs.readdirSync(dir).filter((n) => n.endsWith(".json") && !n.startsWith("relationship_") && !n.startsWith("bafk"));
    const rows: unknown[] = [];
    try {
    for (const name of names.map((n) => [n, alias(n)] as const).sort((x, y) => rank(x[1]!) - rank(y[1]!))) {
      const [file, mapped] = name;
      const record = JSON.parse(fs.readFileSync(path.join(dir, file), "utf8"));
      const bundle = mapAppraisalTransformedFile({
        filePath: mapped!, record, artifactUri: `${o["artifact-uri"]}#${propid}`, requestIdentifier: propid,
        sourceSystem: SOURCE_SYSTEM, countyName: "Collin", stateCode: "TX", situsAddressContext: null,
        ...(mapped === "property_seed.json" ? { artifactSourcePayload: raw[propid] } : {}),
      });
      for (const s of bundle.skippedRecords) {
        const k = file.replace(/_[A-Z0-9]+(_[A-Z0-9]+)?\.json$|_\d+\.json$/, "_*.json");
        report.skippedFiles[k] = (report.skippedFiles[k] ?? 0) + 1;
        void s;
      }
      rows.push(...bundle.rows);
    }
    } catch (err) {
      report.failed++;
      if (report.failures.length < 20) report.failures.push({ propid, error: `map: ${String((err as Error).message).slice(0, 300)}` });
      continue;
    }
    try {
      await client.query("BEGIN");
      const c = await upsertPreparedRows(client, rows);
      await client.query("COMMIT");
      report.loaded++; report.attemptedRows += c.attemptedRows; report.changedRows += c.changedRows; report.unchangedRows += c.unchangedRows;
    } catch (err) {
      await client.query("ROLLBACK");
      report.failed++;
      if (report.failures.length < 20) report.failures.push({ propid, error: String((err as Error).message).slice(0, 300) });
    }
  }
} finally {
  await client.query("SELECT pg_advisory_unlock($1)", [LOCK_KEY]).catch(() => {});
  await client.end();
}
fs.writeFileSync(o.report, JSON.stringify(report, null, 1));
console.log(JSON.stringify({ ...report, failures: report.failures.length }));
process.exit(report.failed ? 2 : 0);
