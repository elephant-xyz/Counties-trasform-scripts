// Offline-capable lexicon validator for property directories (stand-in for
// `elephant-cli validate`, which needs CLI 1.58.1 here).
//
// For every property directory: find data-group roots named <schemaCid>.json, validate the
// root against the live data-group schema, follow every {"/": "./file.json"} link to the
// relationship file, validate it against the relationship schema named by the group's
// `cid`, then follow its from/to links and validate each class file against its class
// schema. Schemas come from the live lexicon manifest (lexicon.elephant.xyz/api/manifest)
// and are fetched by CID from an IPFS gateway, cached under ../lexicon/cache.
//
// Usage: node validate-groups.mjs <outputs-dir> [--report report.json]

import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { getSchema } from "./schema-fetch.mjs";

const require = createRequire("/opt/homebrew/lib/node_modules/@elephant-xyz/cli/package.json");
const Ajv = require("ajv").default ?? require("ajv");
const addFormats = require("ajv-formats").default ?? require("ajv-formats");

const ajv = new Ajv({ allErrors: true, strict: false, validateFormats: true, validateSchema: false });
addFormats(ajv);
ajv.addFormat("currency", { type: "number", validate: (n) => Number.isFinite(n) && Math.abs(n * 100 - Math.round(n * 100)) < 1e-6 });
ajv.addFormat("ipfs_uri", { type: "string", validate: (s) => /^ipfs:\/\/[A-Za-z0-9]{46,59}$/.test(s) || s.startsWith("./") });
for (const f of ["rate_percent", "decimal", "cid"]) ajv.addFormat(f, true);

const compiled = new Map();
async function validator(cid) {
  if (!compiled.has(cid)) {
    const schema = structuredClone(await getSchema(cid));
    delete schema.$schema;
    compiled.set(cid, { fn: ajv.compile(stripLinks(schema)), raw: await getSchema(cid) });
  }
  return compiled.get(cid);
}

// Link-typed slots ({cid, type: string}) hold {"/": path} objects on disk; relax their type
// here and check the linked file separately against the slot's cid schema.
function stripLinks(node) {
  if (Array.isArray(node)) return node.map(stripLinks);
  if (!node || typeof node !== "object") return node;
  if (typeof node.cid === "string") return { description: node.description };
  const out = {};
  for (const [k, v] of Object.entries(node)) out[k] = stripLinks(v);
  return out;
}

const isLink = (v) => v && typeof v === "object" && !Array.isArray(v) && typeof v["/"] === "string";

async function checkFile(dir, rel, cid, errors, seen) {
  const key = `${rel}@${cid}`;
  if (seen.has(key)) return;
  seen.add(key);
  const file = path.join(dir, rel);
  if (!fs.existsSync(file)) { errors.push({ file: rel, error: `missing linked file` }); return; }
  const data = JSON.parse(fs.readFileSync(file, "utf8"));
  const { fn, raw } = await validator(cid);
  if (!fn(data)) for (const e of fn.errors) errors.push({ file: rel, schema: raw.title, path: e.instancePath, error: e.message, params: e.params });
  await followLinks(dir, data, raw, errors, seen, rel);
}

async function followLinks(dir, data, schema, errors, seen, rel) {
  const props = schema.properties ?? {};
  const slots = props.relationships?.properties ? props.relationships.properties : props;
  const values = props.relationships?.properties ? data.relationships ?? {} : data;
  for (const [k, v] of Object.entries(values ?? {})) {
    const slot = slots[k];
    const cid = slot?.cid ?? slot?.items?.cid;
    if (!cid) continue;
    for (const item of Array.isArray(v) ? v : [v]) {
      if (item === null) continue;
      if (!isLink(item)) { errors.push({ file: rel, path: `/${k}`, error: "expected a {\"/\": \"./file.json\"} link" }); continue; }
      await checkFile(dir, item["/"].replace(/^\.\//, ""), cid, errors, seen);
    }
  }
}

const [outputs, ...rest] = process.argv.slice(2);
const reportPath = rest[rest.indexOf("--report") + 1];
const manifest = await (await fetch("https://lexicon.elephant.xyz/api/manifest", { signal: AbortSignal.timeout(30000) })).json();
const groupCids = new Map(Object.entries(manifest).filter(([, v]) => v.type === "dataGroup").map(([k, v]) => [v.ipfsCid, k]));

const summary = { directories: 0, valid: 0, invalid: 0, groups: {}, errors_by_message: {}, invalid_examples: [] };
for (const name of fs.readdirSync(outputs).sort()) {
  const dir = path.join(outputs, name);
  if (!fs.statSync(dir).isDirectory() || name.startsWith(".") || name.startsWith("__")) continue;
  summary.directories++;
  const errors = []; const seen = new Set();
  const roots = fs.readdirSync(dir).filter((f) => groupCids.has(f.replace(/\.json$/, "")));
  if (!roots.length) errors.push({ file: name, error: "no data-group root named <schemaCid>.json" });
  for (const root of roots) {
    const cid = root.replace(/\.json$/, "");
    summary.groups[groupCids.get(cid)] = (summary.groups[groupCids.get(cid)] ?? 0) + 1;
    await checkFile(dir, root, cid, errors, seen);
  }
  if (errors.length) {
    summary.invalid++;
    for (const e of errors) { const m = `${e.schema ?? ""}${e.path ?? ""} ${e.error}`.trim(); summary.errors_by_message[m] = (summary.errors_by_message[m] ?? 0) + 1; }
    if (summary.invalid_examples.length < 5) summary.invalid_examples.push({ dir: name, errors: errors.slice(0, 8) });
  } else summary.valid++;
}
summary.manifest = "https://lexicon.elephant.xyz/api/manifest";
if (reportPath) fs.writeFileSync(reportPath, JSON.stringify(summary, null, 2));
console.log(JSON.stringify({ directories: summary.directories, valid: summary.valid, invalid: summary.invalid, groups: summary.groups, errors_by_message: summary.errors_by_message }, null, 1));
process.exit(summary.invalid ? 1 : 0);
