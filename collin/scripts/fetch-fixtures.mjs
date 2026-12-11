// Bounded fixture capture from the certified Collin CAD roll (data.texas.gov 5tkr-3759).
// Picks a stratified sample of propids, then GETs each propid-filtered row (the exact
// source_http_request the transform stamps) and stores body bytes + a separate receipt.
import fs from "node:fs"; import path from "node:path"; import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "fixtures", "roll");
const BASE = "https://data.texas.gov/resource/5tkr-3759.json";
fs.mkdirSync(path.join(OUT, "raw"), { recursive: true });
const strata = [
  ["proptype='Real' AND propcategorycode='A'", 140], ["proptype='Real' AND propcategorycode='F1'", 40],
  ["proptype='Real' AND propcategorycode='O'", 20], ["proptype='Real' AND propcategorycode='C1'", 20],
  ["proptype='Real' AND propcategorycode='E'", 15], ["proptype='Real' AND propcategorycode in('D1','D2')", 15],
  ["proptype='Real' AND propcategorycode='B'", 15], ["proptype='Real' AND propcategorycode='M1'", 10],
  ["proptype='Real' AND propcategorycode='F2'", 10], ["proptype='Real' AND starts_with(propcategorycode,'J')", 10],
  ["proptype='Mobile Home'", 50], ["proptype='Personal'", 50], ["proptype='Mineral'", 5],
];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function get(url) {
  for (let a = 0; a < 3; a++) {
    const r = await fetch(url, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(60000) });
    const body = Buffer.from(await r.arrayBuffer());
    if (r.ok) return { status: r.status, body };
    await sleep(1000 * (a + 1));
  }
  throw new Error(`GET failed ${url}`);
}
const sample = [];
for (const [where, n] of strata) {
  const cnt = JSON.parse((await get(`${BASE}?${new URLSearchParams({ $select: "count(*)", $where: where })}`)).body)[0].count;
  const step = Math.max(1, Math.floor(Number(cnt) / n));
  for (let i = 0; i < n && i * step < Number(cnt); i++) {
    const q = new URLSearchParams({ $select: "propid", $where: where, $order: "propid", $limit: "1", $offset: String(i * step) });
    const rows = JSON.parse((await get(`${BASE}?${q}`)).body);
    if (rows[0]) sample.push({ propid: rows[0].propid, stratum: where });
    await sleep(150);
  }
}
const receipts = [];
for (const s of sample) {
  const url = `${BASE}?propid=${encodeURIComponent(s.propid)}`;
  const t = new Date().toISOString(); const { status, body } = await get(url);
  fs.writeFileSync(path.join(OUT, "raw", `${s.propid}.json`), body);
  receipts.push({ propid: s.propid, stratum: s.stratum, url, method: "GET", fetched_at: t, status, bytes: body.length,
    sha256: crypto.createHash("sha256").update(body).digest("hex") });
  await sleep(150);
}
fs.writeFileSync(path.join(OUT, "receipts.json"), JSON.stringify(receipts, null, 1));
console.log(`fixtures: ${receipts.length} accounts`);
