// qPublic capture benchmark behind the "Capture concurrency" table in docs/cobb-county-findings.md.
// usage: node qpublic-capture-bench.mjs "$ORACLE_RUNTIME_DIR/src/counties/cobb/capture.mjs" <seed-batch.csv> <workers> <out-dir>
import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os';
const [,, modPath, csvPath, workers, outDir] = process.argv;
const { capture, closeBrowser } = await import(modPath);
const lines = fs.readFileSync(csvPath, 'utf8').trim().split('\n'); const hdr = lines.shift().split(',');
const queue = lines.map(l => Object.fromEntries(l.split(',').map((v, i) => [hdr[i], v])));
const cpu = () => { let idle = 0, total = 0; for (const c of os.cpus()) { const t = c.times; idle += t.idle; total += t.user + t.nice + t.sys + t.idle + t.irq; } return { idle, total }; };
const samples = []; let prev = cpu();
const timer = setInterval(() => { const c = cpu(); samples.push(1 - (c.idle - prev.idle) / (c.total - prev.total)); prev = c; }, 1000);
const res = []; const T0 = Date.now();
async function worker() { while (queue.length) { const r = queue.shift(); const t = Date.now(); let out;
  try { out = await capture({ county: 'cobb', jobId: 'capbench', parcel_id: r.parcel_id, source_identifier: r.parcel_id, situs_address: r.situs_address, parcelDir: path.join(outDir, r.parcel_id), dest: path.join(outDir, r.parcel_id, 'capture.zip') }); }
  catch (e) { out = { status: 'error', reason: String(e.message).slice(0, 120) }; }
  let attempts = null; try { attempts = JSON.parse(fs.readFileSync(path.join(outDir, r.parcel_id, 'capture-receipt.json'))).attempts?.length; } catch {}
  res.push({ parid: r.parcel_id, status: out?.status, reason: out?.reason, attempts, secs: (Date.now() - t) / 1000 }); } }
await Promise.all(Array.from({ length: +workers }, worker)); clearInterval(timer); await closeBrowser();
const wall = (Date.now() - T0) / 1000; const by = s => res.filter(r => r.status === s).length;
const avgCpu = samples.reduce((a, b) => a + b, 0) / samples.length; const p95 = [...samples].sort((a, b) => a - b)[Math.floor(samples.length * 0.95)];
const secs = res.map(r => r.secs).sort((a, b) => a - b);
console.log(JSON.stringify({ workers: +workers, n: res.length, captured: by('captured'), dead: by('dead'), error: by('error'), retriedAttempts: res.filter(r => r.attempts > 1).length,
  wall: +wall.toFixed(1), perParcel: +(wall / res.length).toFixed(2), perHour: Math.round(res.length / wall * 3600), cpuAvg: +(avgCpu * 100).toFixed(0), cpuP95: +(p95 * 100).toFixed(0),
  secsMedian: secs[Math.floor(secs.length / 2)], secsMax: secs.at(-1), odd: res.filter(r => r.status !== 'captured').map(r => `${r.parid}:${r.status}:${r.reason}`) }));
