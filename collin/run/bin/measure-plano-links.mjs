// Agreement of point_in_parcel vs the kit's exact-address rule (Plano scope), and new-parcel count vs the v2 build.
import { pathToFileURL } from "node:url";
import { readFileSync, readdirSync } from "node:fs";
const [kit, bulk, v2inputs] = process.argv.slice(2);
const { createParcelAddressIndex } = await import(pathToFileURL(`${kit}/src/permits/address-link.mjs`).href);
const csv = readFileSync(`${bulk}/parcel-index.csv`, "utf8").split(/\r?\n/).slice(1).filter(Boolean);
const parcels = csv.map((l) => { const m = l.match(/^([^,]*),("(?:[^"]|"")*"|[^,]*),([^,]*),(.*)$/); return { parcelIdentifier: m[1], address: m[2].replace(/^"|"$/g, "").replace(/""/g, '"'), zip: m[3], scope: m[4] || null }; });
const idx = createParcelAddressIndex(parcels);
const rows = new Map();
for (const l of readFileSync(`${bulk}/plano-rows.ndjson`, "utf8").split("\n")) if (l) { const r = JSON.parse(l); rows.set(r.id, r); }
let sample = 0, agree = 0, differ = 0; const diffEx = [];
const plano = new Set(), all = new Set();
for (const src of ["plano", "mckinney"]) for (const l of readFileSync(`${bulk}/snapshot/${src}/linked-permits.jsonl`, "utf8").split("\n")) {
  if (!l) continue; const p = JSON.parse(l); all.add(p.parcel_identifier); if (src === "plano") plano.add(p.parcel_identifier);
  if (src !== "plano" || p.sourcePayload?.link?.rule !== "point_in_parcel") continue;
  const r = rows.get(p.sourceRecordId); const hit = idx.linkScoped({ address: r?.address, scope: "plano" });
  if (hit.rule !== "address") continue; sample++;
  if (hit.parcelIdentifier === p.parcel_identifier) agree++; else { differ++; if (diffEx.length < 8) diffEx.push([r.address, p.parcel_identifier, hit.parcelIdentifier]); }
}
const have = new Set(readdirSync(v2inputs).map((f) => f.replace(/\.zip$/, "")));
const newAll = [...all].filter((x) => !have.has(x)).length;
console.log(JSON.stringify({ truthSample: { sample, agree, differ, agreeRate: +(agree / sample).toFixed(4) }, diffExamples: diffEx,
  parcelsLinked: all.size, planoParcels: plano.size, alreadyInV2: all.size - newAll, newParcels: newAll, v2Parcels: have.size,
  coverageAfter: +(((have.size + newAll) / 461216) * 100).toFixed(1) }, null, 1));
