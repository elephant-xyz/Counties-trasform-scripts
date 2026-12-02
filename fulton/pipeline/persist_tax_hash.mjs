// Streams staged batches from S3 and prints one line per tax vertex:
// <persist hashVertexId>\t<stager-style content key sha256>\t<batch>\t<record_cid>
// Persist's hash follows lambda/services/GraphSONHash.ts (prismteam-ai/persist) for int/float/string/bool values.
import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { readFileSync } from "node:fs";

const [manifestPath, from, to, concurrency = "16"] = process.argv.slice(2);
const batches = JSON.parse(readFileSync(manifestPath, "utf8")).batches.slice(Number(from), Number(to));

const INT = new Set(["g:Int16", "g:Int32", "g:Int64", "g:Byte", "g:Short", "g:Long"]);
const FLOAT = new Set(["g:Float", "g:Double"]);
const isTyped = (v) => v && typeof v === "object" && "@type" in v && "@value" in v;
function norm(v) {
  if (isTyped(v)) {
    if (INT.has(v["@type"])) return { type: "csv:Int", value: Number.isInteger(v["@value"]) ? v["@value"] : norm(v["@value"]) };
    if (v["@type"] === "g:Boolean" && typeof v["@value"] === "boolean") return v["@value"];
    if (FLOAT.has(v["@type"]) && typeof v["@value"] === "number") return norm(v["@value"]);
    if (v["@type"] === "g:String" && typeof v["@value"] === "string") return v["@value"];
    return { type: v["@type"], value: norm(v["@value"]) };
  }
  if (Array.isArray(v)) return v.map(norm);
  if (typeof v === "number" && Number.isInteger(v)) return { type: "csv:Int", value: v };
  if (v === null || ["string", "number", "boolean"].includes(typeof v)) return v;
  if (typeof v === "object") return Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b)).map(([k, e]) => [k, norm(e)]));
  return String(v);
}
function stable(v) {
  if (v === null || ["string", "number", "boolean"].includes(typeof v)) return JSON.stringify(v);
  if (Array.isArray(v)) return `[${v.map(stable).join(",")}]`;
  return `{${Object.entries(v).sort(([a], [b]) => a.localeCompare(b)).map(([k, e]) => `${JSON.stringify(k)}:${stable(e)}`).join(",")}}`;
}
const plain = (v) => (isTyped(v) ? plain(v["@value"]) : v);
const sha = (s, enc) => createHash("sha256").update(s).digest(enc);

function handle(name, text) {
  const out = [];
  for (const vertex of JSON.parse(text)["@value"].vertices) {
    const { label, properties = {} } = vertex["@value"];
    if (label !== "tax") continue;
    const values = {};
    for (const [key, list] of Object.entries(properties)) {
      const extracted = list.map((p) => (p && typeof p === "object" && p["@value"] && "value" in p["@value"] ? p["@value"].value : p));
      if (extracted.length) values[key] = extracted;
    }
    const props = Object.fromEntries(
      Object.entries(values).sort(([a], [b]) => a.localeCompare(b)).map(([k, vs]) => [k, vs.map(norm).sort((l, r) => stable(l).localeCompare(stable(r)))]),
    );
    const persist = sha(stable({ label, properties: props }), "hex");
    const entries = Object.entries(values)
      .map(([k, vs]) => [k, plain(vs[0])])
      .filter(([, v]) => v !== null && v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    const stager = sha(JSON.stringify([label, entries]), "base64");
    out.push(`${persist}\t${stager}\t${name}\t${plain(values.record_cid?.[0]) ?? ""}`);
  }
  if (out.length) process.stdout.write(out.join("\n") + "\n");
}

const fetchBatch = (uri) =>
  new Promise((resolve, reject) =>
    execFile("aws", ["s3", "cp", uri, "-", "--region", process.env.PERSIST_REGION || "us-east-2"], { maxBuffer: 64 << 20 }, (err, stdout) => (err ? reject(err) : resolve(stdout))),
  );

let next = 0;
let done = 0;
async function worker() {
  while (next < batches.length) {
    const b = batches[next++];
    const name = b.uri.split("/").pop();
    for (let attempt = 1; ; attempt++) {
      try {
        handle(name, await fetchBatch(b.uri));
        break;
      } catch (e) {
        if (attempt >= 4) { process.stderr.write(`FAILED ${name} ${e.message}\n`); process.exitCode = 1; break; }
      }
    }
    if (++done % 250 === 0) process.stderr.write(`${done}/${batches.length}\n`);
  }
}
await Promise.all(Array.from({ length: Number(concurrency) }, worker));
process.stderr.write(`done ${done}/${batches.length}\n`);
