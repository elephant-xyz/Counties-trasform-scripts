import { loadCar, properties, seedFiles, piPermits, SEED, PI } from './published-pi.mjs';
import { createReadStream } from 'node:fs'; import { createGunzip } from 'node:zlib'; import { createInterface } from 'node:readline';
import { rDay } from './sources.mjs';
const m = loadCar('work/published/wake-pi-published.car'); const pub = new Map();
for (const p of properties(m, 'baguqeerabnot7s7vgbczw6roegjigb72to3u6hr7r3g3b6rhrueumbtsvpqa')) { const s = seedFiles(m, p.groups[SEED]); for (const x of piPermits(m, p.groups[PI]).permits) if (!x.record.source_http_request.url.includes('townofcary')) (pub.get(x.record.permit_number) ?? pub.set(x.record.permit_number, []).get(x.record.permit_number)).push({ pin: s.pin, issued: x.record.permit_issue_date, type: x.record.improvement_type }); }
m.clear(); const c = { samePin: 0, diffPin: 0, sameDay: 0, n: 0, pubMulti: 0 }; const ex = [];
for await (const l of createInterface({ input: createReadStream('src/raleigh-trade/rows.ndjson.gz').pipe(createGunzip()) })) {
  if (!l) continue; const a = JSON.parse(l).attributes; const ps = pub.get(a.permitnum); if (!ps) continue; c.n++;
  if (ps.length > 1) c.pubMulti++;
  if (ps.some((p) => p.pin === a.pin)) c.samePin++; else c.diffPin++;
  if (ps.some((p) => p.issued && p.issued === rDay(a.issueddate))) c.sameDay++;
  if (ex.length < 6 && ps.some((p) => p.pin === a.pin)) ex.push({ num: a.permitnum, trade: a.permittype, wc: a.workclass, tIssued: rDay(a.issueddate), pub: ps });
}
console.log(c); console.log(JSON.stringify(ex, null, 0));
