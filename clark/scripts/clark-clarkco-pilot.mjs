import { harvestParcel, newSession, limiterStats } from "../src/counties/clark/accela-clarkco.mjs";
const s = newSession(); const stats = { requests: 0, http429: 0, http5xx: 0, networkErrors: 0 };
for (const apn of process.argv.slice(2)) {
  const t = Date.now(); const r = await harvestParcel(s, apn, stats);
  console.log(JSON.stringify({ apn, total: r.total, permits: r.permits, csvRows: r.csvRows ?? null, csvError: r.csvError ?? null, firstRow: r.gridRows[0]?.cells?.slice(1, 4), sec: (Date.now() - t) / 1000, stats }));
}
console.log(JSON.stringify(limiterStats()));
