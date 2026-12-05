// Enumerate every LA County Accela city that has a public date search, one city and one request at a time.
// Newest year first; resumable (finished years are skipped). Any challenge, login or refusal stops everything.
import { createAccelaDateWindowCollector } from "./accela-date-window.mjs";
import { appendFileSync } from "node:fs";
const ROOT = `${process.env.HOME}/oracle-jobs/ca-los-angeles/runtime/data/artifacts/permits/los-angeles-accela`;
const CITIES = [
  ["downey", "DOWNEY"], ["culver-city", "CULVERCITY"], ["monterey-park", "montereypark"],
  ["hermosa-beach", "HERMOSABEACH"], ["palmdale", "PALMDALE"], ["sierra-madre", "COSM"],
];
const FIRST = 1980, NOW = new Date().getFullYear();
const log = (o) => { const l = JSON.stringify({ at: new Date().toISOString(), ...o }); console.log(l); appendFileSync(ROOT + "/logs/harvest-all.jsonl", l + "\n"); };
const only = process.argv[2] ? process.argv[2].split(",") : null;
for (const [slug, agencyCode] of CITIES) {
  if (only && !only.includes(slug)) continue;
  const c = createAccelaDateWindowCollector({ baseUrl: "https://aca-prod.accela.com", agencyCode, module: "Building", today: "2026-12-03", outDir: ROOT + "/" + slug + "/date-window", log: (x) => log({ slug, ...x }) });
  for (let year = NOW; year >= FIRST; year -= 1) {
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      try { await c.collectYear(year); break; }
      catch (e) {
        log({ slug, year, attempt, error: e.name + ": " + e.message });
        if (e.name === "BulkSourceStop") process.exit(3);
        if (attempt === 3) log({ slug, year, failed: true });
        else await new Promise((r) => setTimeout(r, 60_000 * attempt));
      }
    }
  }
  log({ slug, cityDone: true });
}
log({ allDone: true });
