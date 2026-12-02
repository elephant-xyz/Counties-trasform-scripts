// Checks tax vertex ids against Persist in chunks (read-only Gremlin through System's product call Lambda).
// Prints each chunk whose counts fall short, then narrows it to the exact ids.
import { execFile } from "node:child_process";
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const [tsv, pub, chunk = "4000", concurrency = "8"] = process.argv.slice(2);
const FUNCTION = process.env.PERSIST_GREMLIN_FUNCTION;
if (!FUNCTION) throw new Error("Set PERSIST_GREMLIN_FUNCTION to the System product-call Lambda name");
const ids = [...new Set(readFileSync(tsv, "utf8").split("\n").filter(Boolean).map((l) => l.split("\t")[0]))];
const dir = mkdtempSync(path.join(tmpdir(), "fm-"));
let n = 0;

function gremlin(query) {
  const file = path.join(dir, `p${n++}.json`);
  const out = `${file}.out`;
  writeFileSync(file, JSON.stringify({ method: "POST", path: "/persist/gremlin", body: { gremlin: query } }));
  return new Promise((resolve, reject) =>
    execFile("aws", ["lambda", "invoke", "--region", process.env.PERSIST_REGION || "us-east-2", "--function-name", FUNCTION, "--cli-binary-format", "raw-in-base64-out", "--payload", `file://${file}`, out], (err) => {
      if (err) return reject(err);
      const body = JSON.parse(readFileSync(out, "utf8"));
      if (!body.ok) return reject(new Error(JSON.stringify(body).slice(0, 400)));
      resolve(body.data.results);
    }),
  );
}
async function retry(fn) {
  for (let a = 1; ; a++) {
    try { return await fn(); } catch (e) { if (a >= 4) throw e; await new Promise((r) => setTimeout(r, 2000 * a)); }
  }
}
const list = (xs) => xs.map((x) => JSON.stringify(x)).join(",");
// [vertices present, vertices with this publication's membership edge]
const counts = async (xs) => {
  const r = await retry(() => gremlin(`g.V(${list(xs)}).fold().project("v","m").by(unfold().count()).by(unfold().where(inE("county_publication_has_tax").outV().hasId(${JSON.stringify(pub)})).count())`));
  return [r[0].v, r[0].m];
};

const size = Number(chunk);
const chunks = [];
for (let i = 0; i < ids.length; i += size) chunks.push(ids.slice(i, i + size));
const short = [];
let next = 0, done = 0;
await Promise.all(Array.from({ length: Number(concurrency) }, async () => {
  while (next < chunks.length) {
    const c = chunks[next++];
    const [v, m] = await counts(c);
    if (v < c.length || m < c.length) { short.push(c); console.log(`SHORT chunk: ${c.length} ids, ${v} vertices, ${m} with membership`); }
    if (++done % 100 === 0) process.stderr.write(`${done}/${chunks.length}\n`);
  }
}));
for (const c of short) {
  let pending = [c];
  while (pending.length) {
    const xs = pending.pop();
    if (xs.length <= 50) {
      const r = await retry(() => gremlin(`g.V(${list(xs)}).project("id","m").by(id()).by(inE("county_publication_has_tax").outV().hasId(${JSON.stringify(pub)}).count())`));
      const seen = new Map(r.map((x) => [x.id, x.m]));
      for (const id of xs) if (!seen.has(id)) console.log(`MISSING_VERTEX ${id}`); else if (seen.get(id) === 0) console.log(`MISSING_MEMBERSHIP ${id}`);
      continue;
    }
    const half = xs.length >> 1;
    for (const part of [xs.slice(0, half), xs.slice(half)]) {
      const [v, m] = await counts(part);
      if (v < part.length || m < part.length) pending.push(part);
    }
  }
}
console.log(`checked ${ids.length} ids in ${chunks.length} chunks`);
