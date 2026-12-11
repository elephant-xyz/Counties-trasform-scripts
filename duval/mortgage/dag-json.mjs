/**
 * Minimal DAG-JSON encoder and CIDv1 (dag-json, sha2-256, base32) for verifying that a
 * record rebuilt from Atlas tables is byte-identical to the published block.
 * Links are {"/": "<cid>"} objects and are encoded as-is.
 */
import { createHash } from "node:crypto";

export function encode(value, sorter = "length-first") {
  const cmp = sorter === "length-first"
    ? (a, b) => (Buffer.byteLength(a) - Buffer.byteLength(b)) || Buffer.compare(Buffer.from(a), Buffer.from(b))
    : (a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b));
  const enc = (v) => {
    if (v === null) return "null";
    if (Array.isArray(v)) return `[${v.map(enc).join(",")}]`;
    if (typeof v === "object") return `{${Object.keys(v).filter((k) => v[k] !== undefined).sort(cmp).map((k) => `${JSON.stringify(k)}:${enc(v[k])}`).join(",")}}`;
    return JSON.stringify(v);
  };
  return Buffer.from(enc(value), "utf8");
}

const B32 = "abcdefghijklmnopqrstuvwxyz234567";
function base32(bytes) {
  let bits = 0, val = 0, out = "";
  for (const b of bytes) { val = (val << 8) | b; bits += 8; while (bits >= 5) { out += B32[(val >>> (bits - 5)) & 31]; bits -= 5; } }
  if (bits > 0) out += B32[(val << (5 - bits)) & 31];
  return out;
}
/** CIDv1, codec dag-json (0x0129), sha2-256, multibase base32 ("b"). */
export function cidOf(bytes) {
  const digest = createHash("sha256").update(bytes).digest();
  return "b" + base32(Buffer.concat([Buffer.from([0x01, 0xa9, 0x02, 0x12, 0x20]), digest]));
}
