// GENERATED from _shared/registered-seeds/seeds.mjs by _shared/registered-seeds/sync.mjs: do not edit.
// Registered Seeds: the Seed (parcel.json, address.json) each property of a published Atlas County group was
// registered with. The Seed root's CID is the property CID, so a split that rebuilds a parcel's Seed from a newer raw
// read gives the parcel a new property ID, and everything joined on the old one (permits, mortgages, HOA) is cut off.
// A split that reads this lookup writes the registered Seed verbatim for every parcel already published and builds a
// new Seed only for a parcel that is not.
//
// The lookup is built by build.py from the group's tables (every object checked against its CID, every Seed root
// against its property CID) and archived as <dir>/registered-seeds.ndjson.gz + <dir>/receipt.json. No dependencies
// beyond Node 22.
import { createHash } from 'node:crypto';
import { createReadStream, existsSync, readFileSync } from 'node:fs';
import { createGunzip } from 'node:zlib';
import { createInterface } from 'node:readline';
import { pipeline } from 'node:stream/promises';
import path from 'node:path';

export const FILE = 'registered-seeds.ndjson.gz';

/**
 * Checks <dir>/registered-seeds.ndjson.gz against <dir>/receipt.json; returns { file, receipt }.
 * `county` (e.g. 'tarrant-tx') must equal receipt.county; `groupCid`, when given, must equal receipt.source.cid (the
 * Atlas County group the lookup was built from).
 */
export function openRegisteredSeeds(dir, { county, groupCid } = {}) {
  const receiptFile = path.join(dir, 'receipt.json');
  if (!existsSync(receiptFile)) throw new Error(`${dir}: no receipt.json (registered Seeds lookup)`);
  const receipt = JSON.parse(readFileSync(receiptFile, 'utf8'));
  if (receipt.kind !== 'registered-seeds') throw new Error(`${receiptFile}: not a registered-seeds receipt`);
  if (county !== undefined && receipt.county !== county) throw new Error(`${receiptFile}: county ${receipt.county}, expected ${county}`);
  if (groupCid !== undefined && (receipt.source || {}).cid !== groupCid) throw new Error(`${receiptFile}: built from group ${(receipt.source || {}).cid}, expected ${groupCid}`);
  const entry = (receipt.files || []).find((f) => f.name === FILE);
  if (!entry) throw new Error(`${receiptFile}: lists no ${FILE}`);
  const file = path.join(dir, FILE);
  const sha = createHash('sha256').update(readFileSync(file)).digest('hex');
  if (sha !== entry.sha256) throw new Error(`${file}: sha256 ${sha} is not the receipt's ${entry.sha256}`);
  return { file, receipt };
}

/**
 * Every line of a checked lookup: { parcel_identifier, request_identifier, property_cid, parcel, address[, geometry] }.
 * `lines` (receipt.properties), when given, must equal the number of lines read; a gzip error fails the read.
 */
export async function* registeredSeeds(file, lines = null) {
  const gunzip = createGunzip();
  const read = pipeline(createReadStream(file), gunzip);
  read.catch(() => {}); // awaited below; a consumer that stops early must not leave an unhandled rejection
  let n = 0, done = false;
  try {
    for await (const line of createInterface({ input: gunzip, crlfDelay: Infinity })) if (line) { n++; yield JSON.parse(line); }
    await read;
    done = true;
  } finally {
    if (!done) gunzip.destroy();
  }
  if (lines != null && n !== lines) throw new Error(`${file}: ${n} lines, the receipt lists ${lines}`);
}

// ---------- the property CID of a Seed, as elephant-cli computes it (src/canonical.rs, src/hash.rs) ----------
const utf16 = (a, b) => (a < b ? -1 : a > b ? 1 : 0); // JS string order is UTF-16 code unit order
const isLink = (v) => v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length === 1 && typeof v['/'] === 'string';

/** RFC 8785 canonical JSON with elephant's link-first array order. */
export function canonical(v) {
  if (v === null || typeof v !== 'object') return JSON.stringify(v);
  if (Array.isArray(v)) {
    const items = v.some(isLink) ? [...v.filter(isLink).sort((a, b) => utf16(a['/'], b['/'])), ...v.filter((x) => !isLink(x))] : v;
    return `[${items.map(canonical).join(',')}]`;
  }
  return `{${Object.keys(v).filter((k) => k !== '__proto__').sort(utf16).map((k) => `${JSON.stringify(k)}:${canonical(v[k])}`).join(',')}}`;
}

const B32 = 'abcdefghijklmnopqrstuvwxyz234567';
function base32(bytes) {
  let out = '', bits = 0, value = 0;
  for (const b of bytes) { value = (value << 8) | b; bits += 8; while (bits >= 5) { out += B32[(value >>> (bits - 5)) & 31]; bits -= 5; } }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}

/** CIDv1, dag-json, sha2-256 of a JSON block's canonical bytes. */
export function cidOf(value) {
  const digest = createHash('sha256').update(canonical(value), 'utf8').digest();
  return `b${base32(Buffer.concat([Buffer.from([0x01, 0xa9, 0x02, 0x12, 0x20]), digest]))}`;
}

/** The property CID a Seed (parcel.json, address.json) gives: the CID of its root. */
export function seedCid(parcel, address) {
  const rel = cidOf({ from: { '/': cidOf(address) }, to: { '/': cidOf(parcel) } });
  return cidOf({ label: 'Seed', relationships: { address_has_parcel: { '/': rel } } });
}

/**
 * The Seed to write for one parcel: the registered one when the lookup has it (checked against its property CID),
 * else the Seed built from the raw rows. Returns { parcel, address, registered: entry|null }.
 */
export function chooseSeed(entry, built) {
  if (!entry) return { ...built, registered: null };
  if (seedCid(entry.parcel, entry.address) !== entry.property_cid) throw new Error(`registered Seed of ${entry.parcel_identifier} does not give its property CID ${entry.property_cid}`);
  return { parcel: entry.parcel, address: entry.address, registered: entry };
}
