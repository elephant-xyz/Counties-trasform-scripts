#!/usr/bin/env node
// Compare the v6 group's permit labels with the published v5 build b (Atlas PR 243) labels: per source, permits before/after,
// published (parcel, request_identifier) pairs kept / lost, new pairs. Proves the update only adds the new harvest rows.
//   node compare-published.mjs <published permit-labels.ndjson.gz> <v6 permit-labels.ndjson.gz> > compare.json
import { createReadStream } from 'node:fs'; import { createGunzip } from 'node:zlib'; import { createInterface } from 'node:readline';
const rows = async function* (f) { for await (const l of createInterface({ input: createReadStream(f).pipe(createGunzip()), crlfDelay: Infinity })) if (l) yield JSON.parse(l); };
const [pubF, newF] = process.argv.slice(2);
const pub = new Map(); const before = {}; const parcelsBefore = new Set();
for await (const r of rows(pubF)) { pub.set(`${r.parcel}|${r.request_identifier}`, r.source); before[r.source] = (before[r.source] ?? 0) + 1; parcelsBefore.add(r.parcel); }
const after = {}, added = {}, ids = new Set(); const parcelsAfter = new Set(); let kept = 0, dupId = 0;
for await (const r of rows(newF)) { const k = `${r.parcel}|${r.request_identifier}`; after[r.source] = (after[r.source] ?? 0) + 1; parcelsAfter.add(r.parcel);
  if (ids.has(r.request_identifier)) dupId++; ids.add(r.request_identifier);
  if (pub.has(k)) { kept++; pub.delete(k); } else added[r.source] = (added[r.source] ?? 0) + 1; }
const lost = {}; for (const s of pub.values()) lost[s] = (lost[s] ?? 0) + 1;
const sum = (o) => Object.values(o).reduce((a, b) => a + b, 0);
console.log(JSON.stringify({ permits_before: sum(before), permits_after: sum(after), properties_before: parcelsBefore.size, properties_after: parcelsAfter.size,
  published_pairs_kept: kept, published_pairs_not_in_v6: sum(lost), new_pairs: sum(added), duplicate_request_identifiers_in_v6: dupId,
  by_source: Object.fromEntries([...new Set([...Object.keys(before), ...Object.keys(after)])].sort().map((s) => [s, { before: before[s] ?? 0, after: after[s] ?? 0, new: added[s] ?? 0, published_not_in_v6: lost[s] ?? 0 }])) }, null, 1));
