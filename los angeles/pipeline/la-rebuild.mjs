#!/usr/bin/env node
// Rebuild every LA County property from saved captures only (no network except the lexicon manifest):
//   November parcel captures + the parcels the November seed left out + the ownership history.
// Usage: node bin/la-rebuild.mjs --out <abs dir> [--workers 6] [--parts N]   Resumable per ownership-history part.
import fs from "node:fs"; import path from "node:path"; import zlib from "node:zlib"; import { fork } from "node:child_process";
import AdmZip from "adm-zip";
import { transformParcel } from "../src/counties/los-angeles/adapter.mjs";
import { addSales } from "../src/counties/los-angeles/sales.mjs";
const F = Object.fromEntries(process.argv.slice(2).join(" ").split("--").filter(Boolean).map((x) => { const [k, ...v] = x.trim().split(" "); return [k, v.join(" ")]; }));
const OUT = F.out, RUN = "/Users/quinlen.schachle/oracle-jobs/ca-los-angeles/runs/full-2026-11/parcels", H = "/Users/quinlen.schachle/oracle-jobs/ca-los-angeles/runtime/data/artifacts/sales-history";
if (!path.isAbsolute(OUT ?? "")) throw new Error("--out must be absolute");
const MAN = path.join(OUT, "manifest.json"), REP = path.join(OUT, "reports");
const parts = () => fs.readdirSync(`${H}/ownership-history`).filter((f) => /^part-\d+\.ndjson\.gz$/.test(f)).sort().slice(0, Number(F.parts) || undefined);
const lines = (f) => zlib.gunzipSync(fs.readFileSync(f)).toString("utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));

if (F.shard === undefined) {
  fs.mkdirSync(`${OUT}/group`, { recursive: true }); fs.mkdirSync(REP, { recursive: true });
  if (!fs.existsSync(MAN)) { const r = await fetch("https://lexicon.elephant.xyz/api/manifest"); if (!r.ok) throw new Error("manifest HTTP " + r.status); fs.writeFileSync(MAN, await r.text()); }
  const W = Number(F.workers) || 6; let bad = 0;
  await Promise.all(Array.from({ length: W }, (_, i) => new Promise((res) => fork(process.argv[1], [...process.argv.slice(2), "--shard", `${i}/${W}`]).on("exit", (c) => { bad += c ? 1 : 0; res(); }))));
  const sum = {}; const add = (o, p = "") => { for (const [k, v] of Object.entries(o)) typeof v === "number" ? (sum[p + k] = (sum[p + k] ?? 0) + v) : add(v, k + ": "); };
  const reps = fs.readdirSync(REP); for (const f of reps) add(JSON.parse(fs.readFileSync(`${REP}/${f}`, "utf8")));
  fs.writeFileSync(`${OUT}/summary.json`, JSON.stringify(sum, null, 1)); console.log(JSON.stringify(sum, null, 1), { parts: reps.length, of: parts().length, failedWorkers: bad });
  process.exit(bad ? 1 : 0);
}
const [shard, of] = F.shard.split("/").map(Number), manifest = JSON.parse(fs.readFileSync(MAN, "utf8"));
const missing = new Map(); // ain -> compressed assessor answer, only for parcels this shard may need
const mine = parts().filter((_, i) => i % of === shard).filter((f) => !fs.existsSync(`${REP}/${f}.json`));
const need = new Set(); for (const f of mine) for (const r of lines(`${H}/ownership-history/${f}`)) if (!fs.existsSync(`${RUN}/${r.ain.slice(0, 4)}/${r.ain}/input.json`)) need.add(r.ain);
for (const f of fs.readdirSync(`${H}/parcel-detail`).filter((x) => x.startsWith("part-"))) for (const r of lines(`${H}/parcel-detail/${f}`)) if (need.has(r.ain) && r.body) missing.set(r.ain, zlib.deflateRawSync(r.body));
for (const f of mine) {
  const st = { properties: 0, withSales: 0, sales: 0, left_out: {}, warnings: {}, history_rows_skipped: {} }; const up = (o, k, n = 1) => { o[k] = (o[k] ?? 0) + n; };
  for (const r of lines(`${H}/ownership-history/${f}`)) {
    const file = `${RUN}/${r.ain.slice(0, 4)}/${r.ain}/input.json`; let body;
    if (missing.has(r.ain)) body = zlib.inflateRawSync(missing.get(r.ain)).toString("utf8"); else if (fs.existsSync(file)) body = fs.readFileSync(file, "utf8");
    let j = null; try { j = JSON.parse(body); } catch {}
    if (!j?.Parcel) { up(st.left_out, "no parcel record at the assessor"); continue; }
    if (j.Parcel.ParcelStatus !== "ACTIVE") { up(st.left_out, "parcel status " + j.Parcel.ParcelStatus); continue; }
    let t; try { t = transformParcel({ parsed: j, seedRow: { parcel_id: r.ain }, manifest }); } catch (e) { up(st.left_out, "ERROR " + e.message.replace(/\d{6,}/g, "#")); continue; }
    for (const w of t.warnings) if (w.startsWith("County address")) up(st.warnings, w);
    let rows = null; try { rows = JSON.parse(r.body).Parcel_OwnershipHistory; } catch {}
    if (rows) {
      const c = t.files[`${manifest.County.ipfsCid}.json`];
      const s = addSales({ files: t.files, relationships: c.relationships, ain: r.ain, rows, readOn: r.retrieved_at.slice(0, 10) });
      if (s.count) { st.withSales += 1; st.sales += s.count; } for (const [k, v] of Object.entries(s.skipped)) up(st.history_rows_skipped, k, v);
    }
    const zip = new AdmZip(); for (const n of Object.keys(t.files).sort()) zip.addFile(`data/${n}`, Buffer.from(JSON.stringify(t.files[n]) + "\n"));
    zip.writeZip(`${OUT}/group/${r.ain}.zip.tmp`); fs.renameSync(`${OUT}/group/${r.ain}.zip.tmp`, `${OUT}/group/${r.ain}.zip`); st.properties += 1;
  }
  fs.writeFileSync(`${REP}/${f}.json`, JSON.stringify(st));
}
