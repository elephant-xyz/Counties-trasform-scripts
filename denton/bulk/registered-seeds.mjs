// Denton's registered Seeds: the properties Atlas's County group published without an address (DCAD accounts with
// no situs). Their Seed is the lexicon's Seed without an address (property_has_parcel: property.json -> parcel.json,
// lexicon #217), whose root CID is the property ID that permits and other groups are joined on. The split writes that
// property and parcel verbatim, with no address.json, and `elephant-cli package --property-seed` rebuilds the same
// Seed. The lookup is built by registered-seeds.py and archived as <dir>/registered-seeds.ndjson.gz + <dir>/receipt.json
// (the format of _shared/registered-seeds). Node 22, built-ins only.
import { createHash } from 'node:crypto';
import { createReadStream, existsSync, readFileSync } from 'node:fs';
import { createGunzip } from 'node:zlib';
import { createInterface } from 'node:readline';
import path from 'node:path';

export const FILE = 'registered-seeds.ndjson.gz';

/** Checks <dir>/registered-seeds.ndjson.gz against <dir>/receipt.json; returns { file, receipt }. */
export function openRegisteredSeeds(dir) {
  const receiptFile = path.join(dir, 'receipt.json');
  if (!existsSync(receiptFile)) throw new Error(`${dir}: no receipt.json (registered Seeds lookup)`);
  const receipt = JSON.parse(readFileSync(receiptFile, 'utf8'));
  if (receipt.kind !== 'registered-seeds') throw new Error(`${receiptFile}: not a registered-seeds receipt`);
  if (receipt.seed !== 'property_has_parcel') throw new Error(`${receiptFile}: not a property_has_parcel Seed lookup`);
  const entry = (receipt.files || []).find((f) => f.name === FILE);
  if (!entry) throw new Error(`${receiptFile}: lists no ${FILE}`);
  const file = path.join(dir, FILE);
  const sha = createHash('sha256').update(readFileSync(file)).digest('hex');
  if (sha !== entry.sha256) throw new Error(`${file}: sha256 ${sha} is not the receipt's ${entry.sha256}`);
  return { file, receipt };
}

/** Every entry of a checked lookup, by parcel identifier; each one's Seed is checked against its property CID. */
export async function loadRegisteredSeeds(dir) {
  const { file, receipt } = openRegisteredSeeds(dir);
  const byPid = new Map();
  const lines = createInterface({ input: createReadStream(file).pipe(createGunzip()), crlfDelay: Infinity });
  for await (const line of lines) {
    if (!line) continue;
    const e = JSON.parse(line);
    if (e.seed !== 'property_has_parcel' || !e.property || !e.parcel) throw new Error(`registered Seed of ${e.parcel_identifier} is not a property_has_parcel Seed`);
    if (propertySeedCid(e.property, e.parcel) !== e.property_cid) throw new Error(`registered Seed of ${e.parcel_identifier} does not give its property CID ${e.property_cid}`);
    if (byPid.has(e.parcel_identifier)) throw new Error(`registered Seeds list ${e.parcel_identifier} twice`);
    byPid.set(e.parcel_identifier, e);
  }
  return { byPid, receipt };
}

// ---------- the property CID of a Seed, as elephant-cli computes it (src/canonical.rs, src/package.rs) ----------
const utf16 = (a, b) => (a < b ? -1 : a > b ? 1 : 0); // JS string order is UTF-16 code unit order

/** RFC 8785 canonical JSON (the records here hold no link arrays). */
export function canonical(v) {
  if (v === null || typeof v !== 'object') return JSON.stringify(v);
  if (Array.isArray(v)) return `[${v.map(canonical).join(',')}]`;
  return `{${Object.keys(v).filter((k) => k !== '__proto__').sort(utf16).map((k) => `${JSON.stringify(k)}:${canonical(v[k])}`).join(',')}}`;
}

const B32 = 'abcdefghijklmnopqrstuvwxyz234567';
function base32(bytes) {
  let out = ''; let bits = 0; let value = 0;
  for (const b of bytes) { value = (value << 8) | b; bits += 8; while (bits >= 5) { out += B32[(value >>> (bits - 5)) & 31]; bits -= 5; } }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}

/** CIDv1, dag-json, sha2-256 of a JSON block's canonical bytes. */
export function cidOf(value) {
  const digest = createHash('sha256').update(canonical(value), 'utf8').digest();
  return `b${base32(Buffer.concat([Buffer.from([0x01, 0xa9, 0x02, 0x12, 0x20]), digest]))}`;
}

/** The property CID of a Seed without an address: the CID of its root (property_has_parcel). */
export function propertySeedCid(property, parcel) {
  const rel = cidOf({ from: { '/': cidOf(property) }, to: { '/': cidOf(parcel) } });
  return cidOf({ label: 'Seed', relationships: { property_has_parcel: { '/': rel } } });
}
