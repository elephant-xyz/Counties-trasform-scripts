// Spot-check N random CLARKCO address links against the Accela detail page (GET by altId),
// which prints the issuer's parcel number. Same module limiter (30 s spacing, 429 -> 600 s).
// Usage: node --env-file=.env scripts/clark-clarkco-spotcheck.mjs <links-run-dir> [N=20]
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
const m = await import("../src/counties/clark/accela-clarkco.mjs");
const [dir, nArg] = process.argv.slice(2);
const N = Number(nArg ?? 20);
const links = (await readFile(path.join(dir, "links.ndjson"), "utf8")).split("\n").filter(Boolean).map(JSON.parse).filter((l) => l.basis === "candidate");
// deterministic sample (seeded LCG) so the check is reproducible
let seed = 20261128; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
const pool = [...links]; const sample = [];
while (sample.length < Math.min(N, pool.length)) sample.push(pool.splice(Math.floor(rnd() * pool.length), 1)[0]);
const stats = { requests: 0, retries: 0, http429: 0, http5xx: 0, networkErrors: 0 };
const results = [];
for (const l of sample) {
  const url = `https://aca-prod.accela.com/CLARKCO/Cap/CapDetail.aspx?Module=Building&TabName=Building&altId=${encodeURIComponent(l.permitNumber)}&agencyCode=CLARKCO`;
  const d = await m.fetchDetail(m.newSession(), url, stats); // fresh session per permit: ACA sessions stick to the first record viewed
  const p = d.status === 200 ? m.parseDetailAddress(d.text) : {};
  const printed = (p.parcelPrinted ?? "").replace(/-/g, "");
  results.push({ permitNumber: l.permitNumber, linkedApn: l.apn, parcelPrinted: p.parcelPrinted ?? null, agrees: printed ? printed === l.apn : null, status: d.status, sha256: d.sha256, workLocation: p.workLocation ?? null });
  console.log(JSON.stringify(results.at(-1)));
}
const s = { checked: results.length, agree: results.filter((r) => r.agrees === true).length, disagree: results.filter((r) => r.agrees === false).length, noParcelOnDetail: results.filter((r) => r.agrees === null).length, limiter: m.limiterStats(), at: new Date().toISOString() };
await writeFile(path.join(dir, "spotcheck.json"), JSON.stringify({ summary: s, results }, null, 1));
console.log(JSON.stringify(s));
